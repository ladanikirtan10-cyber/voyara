import { route } from '@/lib/api'
import { AppError } from '@/lib/errors'
import { landmark } from '@/lib/landmarks'
import { photos, wikipedia } from '@/lib/providers/wiki'
export const GET = route(async (_req, { slug }) => {
  const l = landmark(slug)
  if (!l) throw new AppError('not_found', 'Unknown landmark.', 404)
  // Missing photos should not take the article away with them.
  const [article, pics] = await Promise.all([wikipedia(l.wiki), photos(l.wiki).catch(() => [])])
  return { article, photos: pics }
})
