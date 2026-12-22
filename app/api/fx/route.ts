import { z } from 'zod'
import { route } from '@/lib/api'
import { rates } from '@/lib/providers/fx'
export const GET = route(async (req) => rates(z.string().regex(/^[A-Z]{3}$/).parse(new URL(req.url).searchParams.get('base'))))
