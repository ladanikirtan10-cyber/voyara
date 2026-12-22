import { z } from 'zod'
import { route } from '@/lib/api'
import { about } from '@/lib/providers/wiki'
const S = z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180), item: z.string().regex(/^Q\d{1,12}$/).optional(), title: z.string().min(1).max(250).optional() })
/** The article and photographs of any mapped place that names its Wikidata item. */
export const GET = route(async (req) => (await about(S.parse(Object.fromEntries(new URL(req.url).searchParams)))) ?? { article: null, photos: [] }, ['article', 200, 600])
