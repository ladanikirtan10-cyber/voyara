import { route } from '@/lib/api'
import { AppError } from '@/lib/errors'
import { landmark } from '@/lib/landmarks'
import { about } from '@/lib/providers/wiki'
export const GET = route(async (_req, { slug }) => {
  const l = landmark(slug)
  if (!l) throw new AppError('not_found', 'Unknown landmark.', 404)
  return (await about({ ...l, title: l.wiki })) ?? { article: null, photos: [] }
})
