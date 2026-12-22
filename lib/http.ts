import { AppError } from './errors'

/** All outbound provider calls go through here: timeout, identified client, uniform errors. */
export async function getJson<T = any>(url: string, init: RequestInit = {}, provider = new URL(url).hostname): Promise<T> {
  // Wikimedia and OSM ask API clients to be contactable; the operator supplies that address.
  const agent = `VoyaraTravel/0.1${process.env.CONTACT_URL ? ` (${process.env.CONTACT_URL})` : ''}`
  const send = () => fetch(url, {
    ...init,
    cache: 'no-store',
    signal: init.signal ?? AbortSignal.timeout(25_000),
    headers: { 'User-Agent': agent, Accept: 'application/json', ...init.headers },
  }).catch(() => { throw new AppError('unreachable', `${provider} could not be reached.`, 502) })
  let res = await send()
  if (res.status === 429 || res.status === 503) {
    // Honour a short Retry-After once; longer waits are reported to the user instead.
    const wait = Number(res.headers.get('retry-after'))
    if (wait > 0 && wait <= 15) { await new Promise((r) => setTimeout(r, wait * 1000 + 250)); res = await send() }
  }
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 300)
    console.error(`[${provider}] HTTP ${res.status} ${detail}`)
    throw res.status === 429
      ? new AppError('rate_limited', `${provider} is limiting requests right now. Try again in a minute.`, 502)
      : new AppError('provider_error', `${provider} returned an error (HTTP ${res.status}).`, 502)
  }
  // Some servers report their own failures as an HTML page with status 200.
  return res.json().catch(() => { throw new AppError('provider_error', `${provider} sent an unreadable reply.`, 502) }) as Promise<T>
}
