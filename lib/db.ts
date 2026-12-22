import { mkdirSync } from 'node:fs'
import { AppError } from './errors'

type Q = <T = any>(sql: string, params?: unknown[]) => Promise<T[]>

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY, email text UNIQUE, password_hash text, name text,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS user_preferences (
  user_id uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS destinations (code char(2) PRIMARY KEY, name text NOT NULL);
CREATE TABLE IF NOT EXISTS cities (
  id bigint PRIMARY KEY, country_code char(2) NOT NULL REFERENCES destinations, name text NOT NULL,
  lat double precision NOT NULL, lng double precision NOT NULL);
CREATE TABLE IF NOT EXISTS landmarks (
  id text PRIMARY KEY, name text NOT NULL, lat double precision NOT NULL, lng double precision NOT NULL,
  source text NOT NULL, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS trips (
  id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, title text NOT NULL,
  config jsonb NOT NULL, places jsonb NOT NULL, allowances jsonb NOT NULL DEFAULT '{}',
  selections jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS itinerary_days (
  trip_id uuid NOT NULL REFERENCES trips ON DELETE CASCADE, idx integer NOT NULL, date date NOT NULL,
  city_id bigint NOT NULL, city_name text NOT NULL, kind text NOT NULL, PRIMARY KEY (trip_id, idx));
CREATE TABLE IF NOT EXISTS activities (
  trip_id uuid NOT NULL, day_idx integer NOT NULL, position integer NOT NULL, data jsonb NOT NULL,
  PRIMARY KEY (trip_id, day_idx, position),
  FOREIGN KEY (trip_id, day_idx) REFERENCES itinerary_days ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS hotels (
  provider text NOT NULL, provider_id text NOT NULL, name text NOT NULL, data jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (provider, provider_id));
CREATE TABLE IF NOT EXISTS hotel_searches (
  id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, params jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS flight_searches (
  id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, params jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS price_records (
  id uuid PRIMARY KEY, search_id uuid NOT NULL, kind text NOT NULL, provider text NOT NULL,
  provider_ref text NOT NULL, amount numeric NOT NULL, currency char(3) NOT NULL, status text NOT NULL,
  data jsonb NOT NULL, retrieved_at timestamptz NOT NULL, expires_at timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS price_records_search ON price_records (search_id);
CREATE TABLE IF NOT EXISTS budget_breakdowns (
  trip_id uuid NOT NULL REFERENCES trips ON DELETE CASCADE, computed_at timestamptz NOT NULL DEFAULT now(),
  currency char(3) NOT NULL, total numeric NOT NULL, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS saved_locations (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, place_id text NOT NULL, data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, place_id));
CREATE TABLE IF NOT EXISTS ai_messages (
  id serial PRIMARY KEY, user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, trip_id uuid,
  role text NOT NULL, content text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS provider_cache (
  key text PRIMARY KEY, value jsonb NOT NULL, fetched_at timestamptz NOT NULL, expires_at timestamptz NOT NULL);
ALTER TABLE users ADD COLUMN IF NOT EXISTS recovery_hash text;
CREATE TABLE IF NOT EXISTS rate_limits (key text PRIMARY KEY, n integer NOT NULL, until timestamptz NOT NULL);
DO $$ BEGIN -- places outside the built-in city list have ids beyond 32 bits
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'cities' AND column_name = 'id' AND data_type = 'integer') THEN
    ALTER TABLE cities ALTER COLUMN id TYPE bigint;
    ALTER TABLE itinerary_days ALTER COLUMN city_id TYPE bigint;
  END IF;
END $$;
`

/** False on hosts without a lasting disk (Vercel) until a Postgres database is connected. */
export const hasDatabase = () => !!process.env.DATABASE_URL || !process.env.VERCEL

async function connect(): Promise<Q> {
  if (!hasDatabase()) throw new AppError('no_database', 'Trips and accounts are not available yet: this site has no database connected.', 503)
  if (process.env.DATABASE_URL) {
    const { default: pg } = await import('pg')
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 })
    pool.on('error', (e) => console.error('idle database connection lost', e.message))
    // One implicit transaction; the lock stops servers that start together from creating the same table twice.
    try { await pool.query(`SELECT pg_advisory_xact_lock(836721);${SCHEMA}`) } catch (e) { await pool.end(); throw e }
    return async (sql, params) => (await pool.query(sql, params as any[])).rows
  }
  const { PGlite } = await import('@electric-sql/pglite')
  const dir = process.env.PGLITE_DIR ?? '.data/pg'
  if (!dir.startsWith('memory://')) mkdirSync(dir, { recursive: true })
  const db = new PGlite(dir)
  await db.exec(SCHEMA)
  return async (sql, params) => (await db.query(sql, params as any[])).rows as any[]
}

const g = globalThis as unknown as { __db?: Promise<Q> }
const db = () => (g.__db ??= connect().catch((e) => { g.__db = undefined; throw e })) // retry after a failed start
export const query: Q = async (sql, params) => (await db())(sql, params)
