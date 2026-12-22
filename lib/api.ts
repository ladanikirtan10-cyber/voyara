import { NextResponse } from 'next/server'
import { z } from 'zod'
import { AppError } from './errors'
import { caller, limit } from './limit'

type Ctx = { params: Promise<Record<string, string>> }

/** Wraps a route handler: same-origin check on writes, uniform JSON errors. */
export function route(fn: (req: Request, params: Record<string, string>) => Promise<unknown>, max?: [what: string, times: number, seconds: number]) {
  return async (req: Request, ctx: Ctx) => {
    try {
      if (req.method !== 'GET') {
        const origin = req.headers.get('origin')
        if (origin && new URL(origin).host !== req.headers.get('host'))
          throw new AppError('forbidden', 'Cross-origin request refused.', 403)
      }
      if (max) await limit(max[0], caller(req), max[1], max[2])
      return NextResponse.json(await fn(req, await ctx.params))
    } catch (e) {
      if (e instanceof AppError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status })
      if (e instanceof z.ZodError)
        return NextResponse.json({ error: e.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '), code: 'invalid' }, { status: 400 })
      console.error(e)
      return NextResponse.json({ error: 'Something went wrong on our side.', code: 'internal' }, { status: 500 })
    }
  }
}

export const body = async <S extends z.ZodType>(req: Request, schema: S): Promise<z.infer<S>> =>
  schema.parse(await req.json().catch(() => ({})))
