# Voyara

Fly over the real Earth, explore places in 3D, and build a trip whose prices are traced to their source.

**Live site: [voyara-ashy.vercel.app](https://voyara-ashy.vercel.app)**

```bash
npm install
cp .env.example .env.local   # everything in it is optional
npm run dev                  # http://localhost:3000
npm test
```

With no `DATABASE_URL`, an embedded Postgres (PGlite) is stored in `.data/`. Set it to a real Postgres for deployment; serverless hosts such as Vercel need it because their disk is not kept.

On Vercel, add a Postgres database to the project (Storage tab, for example Neon) so that `DATABASE_URL` is set, then redeploy. Tables are created on first use. Until then the globe, places and search work, and trips and accounts say that no database is connected.

## No API key is required

| Feature | With no key | With an optional key |
|---|---|---|
| Hotels | Real hotels from OpenStreetMap, each linking to its live rate on Booking.com; the rate you type in goes into the budget | `LITEAPI_KEY`: rates inside the app |
| Flights | Airports, distance, estimated time in the air, links to Google Flights and Kayak; the fare you type in goes into the budget | `DUFFEL_ACCESS_TOKEN`: fares inside the app |
| Companion | Built-in: understands trip requests and edits by rule (`lib/parse.ts`, `lib/companion.ts`), not open conversation | `OPENAI_API_KEY` + `OPENAI_MODEL`: a language model |
| Walking routes | OSRM foot routing by FOSSGIS | `GOOGLE_ROUTES_API_KEY` |
| Public transport | Link to Google Maps for each leg | `GOOGLE_ROUTES_API_KEY`: times inside the app |
| 3D | Real terrain, OSM building heights, satellite imagery everywhere and government aerial photographs in Austria, Switzerland, France, Spain, the Netherlands, Japan and the United States (`lib/aerial.ts`) | `GOOGLE_MAP_TILES_BROWSER_KEY` or `CESIUM_ION_TOKEN`: Google's photorealistic 3D cities |

Amadeus closed its self-service APIs in July 2026, so it is not used. The Google tiles key reaches the browser by design: restrict it by referrer and to the Map Tiles API.

Any place on Earth can be planned: `lib/places.ts` searches the built-in list, GeoNames (through Open-Meteo), OpenStreetMap (Nominatim, submitted searches only) and Wikivoyage, with Wikipedia as the backup for regions. It asks when a name fits several places. A country or region becomes towns to stay in; sights with no road to them are left out unless the traveller picks them.

Keyless by default: Wikipedia, Wikivoyage, OpenStreetMap (Postpass, Overpass, OSRM driving and walking, OpenFreeMap), Open-Meteo, Frankfurter, EOX Sentinel-2, AWS Terrain Tiles.

## Design

White throughout: ivory and light grey surfaces, charcoal text, ocean blue for actions, sage as a second accent. Headlines are Instrument Serif and everything else is Manrope; both ship with the app. Colours, type and shared controls live in `app/globals.css`, icons in `components/Icon.tsx`.

- `components/Home.tsx` and `Globe.tsx`: the daylight Earth, its photo cards, and "Spin the globe".
- `components/Explorer.tsx`, `MapView.tsx` and `Story.tsx`: the full-screen 3D explorer, its floating panel, and the guided flight.
- `components/Gallery.tsx`: the destination gallery, as pictures or as a list.

Destination photographs come from Wikimedia Commons and are stored in `public/photos`. `lib/photos.json` holds the author, licence and source page of each, and `/credits` lists them. Adding a photograph means adding all of those; `tests/shots.test.ts` checks it.

## Rules the code enforces

- Selected hotel and flight prices are read from our own record of the provider's reply, never from the browser or the model.
- Sandbox quotes are labelled test data. Expired quotes drop to "estimate".
- Hotel and flight prices are never served from cache.
- Money is computed in `lib/budget.ts`. Unknown costs stay unknown and are listed next to the total.
- Food, transport, insurance and SIM figures are planning assumptions (`ASSUMPTIONS` in the same file), shown as estimates and editable. Daily costs follow each country's price level (`lib/prices.ts`): World Bank purchasing power parities for 2025 over market exchange rates, United States = 1.
- Reading a page never starts a guest session; saving something does.

## How a trip fits together

One trip record feeds every page. `lib/trips.ts` holds the actions, and the itinerary, map, companion, hotels, flights and budget all go through them.

- `lib/planner.ts` picks sights by how widely they are written about (OpenStreetMap's Wikidata and language tags), then schedules around distance, opening hours and the clock on arrival.
- `lib/journeys.ts` works out the flights or crossings a trip needs from its stops and home city, with the airports in reach. Each has its own fare in the budget, which lapses when dates or travellers change.
- `components/PlanForm.tsx` both creates a trip and edits one. `components/DayFlight.tsx` flies a planned day in 3D.
- `lib/wikiread.ts` reads articles and photographs. When Wikimedia refuses the server, `lib/about.ts` asks from the visitor's browser instead.

## Before launch

- The public OSRM, Postpass, Overpass and Open-Meteo endpoints are not meant for commercial traffic. Host them or buy a plan, then set `OSRM_URL`, `OSRM_FOOT_URL` and `OVERPASS_URL`.
- Set `CONTACT_URL`, or Wikimedia will rate-limit the server.
- Requests are limited per address in the database (`lib/limit.ts`). That stops scripts and password guessing, not a distributed attack: add the host's firewall for that.
- A forgotten password is reset with the recovery code shown at sign-up, because no email is sent. Email verification needs an email provider and is not built.

## Adaptive 3D environments

Every destination opens in one of six environments: coast, mountain, urban, heritage, nature or desert. Each uses the same real data (AWS terrain, Sentinel-2 imagery, OpenStreetMap geometry through OpenFreeMap) and changes the light, colours, drawn features and the kinds of place offered. Heights are never exaggerated and no geography is invented.

- `lib/environments.ts`: 27 listed destinations with real coordinates, cameras and characteristics, plus `classify()`, which works out the characteristics of any other place from counts measured in OpenStreetMap (`/api/environment`). The first characteristic picks the environment; the others add their own places to look for.
- `lib/scenes.ts`: how each environment is drawn. `lib/themes.ts`: beaches, peaks, cable cars, dunes and so on, as OpenStreetMap tags.
- `components/MapView.tsx`: the one map used everywhere. Only the open destination's tiles load, with coarser tiles towards the horizon, a lower pixel ratio and smaller cache on phones, and full clean-up on leaving. Without WebGL it falls back to the standard OpenStreetMap map.
- Places reached only by a multi-day trek have a visit time of 0 in `lib/landmarks.ts`: they can be explored but never scheduled.
- Photorealistic city meshes need `GOOGLE_MAP_TILES_BROWSER_KEY` (Google Map Tiles API, billing account required) or `CESIUM_ION_TOKEN` (free Community plan, non-commercial, monthly limit). The integration has not been run against either live service. Without it the app uses mapped building heights and says so.
- Satellite imagery is the 2016 cloudless mosaic at about 10 m, so newer reclaimed land or buildings may be missing from it.
