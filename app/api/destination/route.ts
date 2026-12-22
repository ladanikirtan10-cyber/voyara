import { z } from 'zod'
import { route } from '@/lib/api'
import { AppError } from '@/lib/errors'
import { destination } from '@/lib/environments'
import { country } from '@/lib/geo'
import { place } from '@/lib/places'
import { articleFor, wikipedia, wikivoyage } from '@/lib/providers/wiki'
const S = z.object({ type: z.enum(['country', 'city', 'destination']), id: z.string().max(40) })
export const GET = route(async (req) => {
  const { type, id } = S.parse(Object.fromEntries(new URL(req.url).searchParams))
  const d = type === 'destination' ? destination(id) : undefined
  const c = type === 'city' ? await place(+id) : undefined
  const name = d ? d.name : type === 'country' ? country(id)?.name : c?.name
  if (!name) throw new AppError('not_found', 'Unknown destination.', 404)
  const title = d?.wiki ?? name
  const [w, v] = await Promise.allSettled(c ? [articleFor('wikipedia', c), articleFor('wikivoyage', c)] : [wikipedia(title), wikivoyage(name)])
  // The browser asks for these itself (lib/about.ts) instead of the page going without.
  const failed = [...(w.status === 'rejected' ? [{ site: 'en.wikipedia.org', title, city: c }] : []), ...(v.status === 'rejected' ? [{ site: 'en.wikivoyage.org', title: name, city: c }] : [])]
  return { wikipedia: w.status === 'fulfilled' ? w.value : null, guide: v.status === 'fulfilled' ? v.value : null, failed }
})
