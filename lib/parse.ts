import { citiesOf, COUNTRIES, exactCity, findCity, haversineKm, norm } from './geo'
import { LANDMARKS, type Landmark } from './landmarks'
import type { City, Pace, Style } from './types'

// Reads a travel request without a language model. It recognises places we hold data for, dates, party, money and
// preferences, and leaves out anything it is not sure about so the companion can ask.

const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const digits = (s: string) => s.replace(new RegExp(`\\b(${NUMBERS.join('|')})\\b`, 'gi'), (w) => String(NUMBERS.indexOf(w.toLowerCase())))

const COUNTRY_ALIAS: Record<string, string> = { usa: 'US', america: 'US', uk: 'GB', england: 'GB', scotland: 'GB', britain: 'GB', uae: 'AE', emirates: 'AE', holland: 'NL', korea: 'KR', czechia: 'CZ' }
const CITY_ALIAS: Record<string, [string, string]> = {
  'new york': ['New York City', 'US'], nyc: ['New York City', 'US'], bangalore: ['Bengaluru', 'IN'], bombay: ['Mumbai', 'IN'], calcutta: ['Kolkata', 'IN'], madras: ['Chennai', 'IN'], 'new delhi': ['New Delhi', 'IN'],
  saigon: ['Ho Chi Minh City', 'VN'], hcmc: ['Ho Chi Minh City', 'VN'], goa: ['Panaji', 'IN'], bali: ['Denpasar', 'ID'], hawaii: ['Honolulu', 'US'], kashmir: ['Srinagar', 'IN'], kerala: ['Kochi', 'IN'], lucerne: ['Luzern', 'CH'], geneva: ['Genève', 'CH'],
}
const NOT_A_CITY = new Set([...MONTHS, ...'total travel spend keep the my our a an it this that day days trip food hotel hotels shopping family budget premium luxury best local want plan go do see and with for of all more some places history nature explore'.split(' ')])

const countryByName = new Map(COUNTRIES.map((c) => [norm(c.name), c.code]))
type Word = { raw: string; n: string; comma: boolean }
const words = (s: string): Word[] => s.replace(/['’]s\b/g, '').split(/\s+/).filter(Boolean).map((w) => ({ raw: w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''), n: norm(w).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''), comma: /[,;.!?:]$/.test(w) })).filter((w) => w.raw)

export type Found = { countries: string[]; cities: { city: City; nights?: number }[]; landmarks: Landmark[]; origin?: City }
export function findPlaces(text: string): Found {
  const w = words(digits(text)), out: Found = { countries: [], cities: [], landmarks: [] }
  const taken = new Set<number>(), hits: { i: number; len: number; name: string }[] = []
  const phrase = (i: number, len: number) => w.slice(i, i + len).map((x) => x.n).join(' ')
  const breaks = (i: number, len: number) => w.slice(i, i + len - 1).some((x) => x.comma)
  const scan = (f: (p: string, i: number, len: number) => boolean) => {
    for (let len = 5; len > 0; len--) for (let i = 0; i + len <= w.length; i++) {
      if (breaks(i, len) || Array.from({ length: len }, (_, k) => taken.has(i + k)).some(Boolean)) continue
      if (f(phrase(i, len), i, len)) for (let k = 0; k < len; k++) taken.add(i + k)
    }
  }
  const from = (i: number) => w[i - 1]?.n === 'from'
  scan((p) => { const l = LANDMARKS.find((x) => norm(x.name) === p || (p.length > 4 && norm(x.name).replace(/ (ancient town|museum|de paris|taisha|at .*|of .*)$/, '') === p)); if (l && !out.landmarks.includes(l)) out.landmarks.push(l); return !!l })
  scan((p, i) => { const code = countryByName.get(p) ?? COUNTRY_ALIAS[p]; if (code && !from(i) && !out.countries.includes(code)) out.countries.push(code); return !!code })
  const isCity = (i: number) => hits.some((h) => h.i + h.len === i)
  const placed = (i: number) => {
    const b = w[i - 1]?.n
    if (/^(in|to|visit|visiting|explore|exploring|from|around|via|through|then|near)$/.test(b ?? '')) return true
    if (isCity(i)) return true // "Tokyo, Kyoto"
    return b === 'and' && isCity(i - 1)
  }
  // Left to right, so that lists like "tokyo, kyoto and osaka" chain.
  for (let i = 0; i < w.length; i++) for (let len = Math.min(4, w.length - i); len > 0; len--) {
    if (breaks(i, len) || Array.from({ length: len }, (_, k) => taken.has(i + k)).some(Boolean)) continue
    const p = phrase(i, len), proper = i > 0 && !w[i - 1].comma && w.slice(i, i + len).every((x) => /^\p{Lu}/u.test(x.raw)), ok = placed(i)
    if (p.length < 3 || NOT_A_CITY.has(p) || /^\d/.test(p) || !(ok || proper || w.length === len || (i === 0 && /^\p{Lu}/u.test(w[0].raw)))) continue
    const a = CITY_ALIAS[p]
    const c = a ? findCity(a[0], a[1]) : (out.countries.map((k) => exactCity(p, k)).find(Boolean) ?? exactCity(p))
    if (!c || (c.population < 60_000 && !a && !out.countries.includes(c.country) && !proper)) continue
    for (let k = 0; k < len; k++) taken.add(i + k)
    hits.push({ i, len, name: p })
    if (from(i)) out.origin ??= c
    else if (!out.cities.some((x) => x.city.id === c.id)) {
      const before = w.slice(Math.max(0, i - 3), i).map((x) => x.n).join(' ').match(/(\d+) (?:nights?|days?) (?:in|at)$/) ?? w.slice(Math.max(0, i - 2), i).map((x) => x.n).join(' ').match(/^(\d+) in$/)
      const after = w.slice(i + len, i + len + 3).map((x) => x.n).join(' ').match(/^(?:for )?(\d+) (?:nights?|days?)/)
      out.cities.push({ city: c, nights: before ? +before[1] : after && !w[i + len - 1].comma ? +after[1] : undefined })
    }
    break
  }
  return out
}

const SYMBOL: Record<string, string> = { '₹': 'INR', rs: 'INR', inr: 'INR', rupee: 'INR', rupees: 'INR', $: 'USD', usd: 'USD', dollar: 'USD', dollars: 'USD', '€': 'EUR', eur: 'EUR', euro: 'EUR', euros: 'EUR', '£': 'GBP', gbp: 'GBP', pound: 'GBP', pounds: 'GBP', '¥': 'JPY', jpy: 'JPY', yen: 'JPY', aed: 'AED', dirhams: 'AED', sgd: 'SGD', aud: 'AUD', cad: 'CAD', chf: 'CHF', francs: 'CHF', cny: 'CNY', yuan: 'CNY', vnd: 'VND', dong: 'VND' }
const CODES = 'rs|inr|rupees?|usd|dollars?|eur|euros?|gbp|pounds?|jpy|yen|aed|dirhams|sgd|aud|cad|chf|francs|cny|yuan|vnd|dong'
export function parseMoney(text: string): { amount: number; currency?: string } | undefined {
  const re = new RegExp(`(?:([₹$€£¥])|\\b(${CODES})\\b\\.?)?\\s*(\\d[\\d,]*(?:\\.\\d+)?)\\s*(lakhs?|lacs?|crores?|thousand|million|k|m)?\\b\\s*(${CODES})?\\b`, 'gi')
  for (const m of digits(text).matchAll(re)) {
    const scale = m[4]?.toLowerCase() ?? '', unit = (m[1] ?? m[2] ?? m[5])?.toLowerCase()
    const near = /\b(budget|under|below|within|spend|to|at|of|allowance|cost|max|maximum)\s*(is|of|to|at|than)?\s*$/i.test(digits(text).slice(0, m.index).replace(/\s*$/, ' ').trimEnd())
    const amount = +m[3].replaceAll(',', '') * (/^(la)/.test(scale) ? 1e5 : /^cr/.test(scale) ? 1e7 : /^(k|thousand)/.test(scale) ? 1e3 : /^m/.test(scale) ? 1e6 : 1)
    if (!(amount > 0)) continue
    if (unit || scale || (near && amount >= 100 && !/^\s*(days?|nights?|people|adults?|-)/i.test(digits(text).slice(m.index + m[0].length)) && !(amount >= 2024 && amount <= 2100)))
      return { amount, currency: unit ? SYMBOL[unit] : /^(la|cr)/.test(scale) ? 'INR' : undefined }
  }
}
export const parseCurrency = (text: string) => { const m = text.toLowerCase().match(new RegExp(`\\b(${CODES})\\b|[₹$€£¥]`)); return m ? SYMBOL[m[0]] : undefined }

export function parseDate(text: string, today: string): { date: string; assumed?: boolean } | undefined {
  const iso = text.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/)
  const ok = (y: number, m: number, d: number) => { const x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? x.toISOString().slice(0, 10) : undefined }
  if (iso) { const date = ok(+iso[1], +iso[2], +iso[3]); return date ? { date } : undefined }
  const names = MONTHS.map((m) => `${m}|${m.slice(0, 3)}`).join('|') + '|sept'
  const dm = text.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${names})\\b\\.?,?\\s*(20\\d\\d)?`, 'i')), md = text.match(new RegExp(`\\b(${names})\\b\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\s*(?:days|nights))(?:,?\\s*(20\\d\\d))?`, 'i'))
  const only = text.match(new RegExp(`\\b(?:in|during|next|this|early|mid|late)[\\s-]+(${names})\\b\\s*(20\\d\\d)?`, 'i'))
  const hit = dm ? [dm[2], dm[1], dm[3]] : md ? [md[1], md[2], md[3]] : only ? [only[1], '10', only[2]] : undefined
  if (!hit) return
  const month = MONTHS.findIndex((m) => m.startsWith(hit[0].toLowerCase().slice(0, 3))) + 1, y = +today.slice(0, 4)
  let date = ok(hit[2] ? +hit[2] : y, month, +hit[1])
  if (!hit[2] && (!date || date < today)) date = ok(y + 1, month, +hit[1])
  return date ? { date, assumed: !dm && !md } : undefined
}

export type Request = {
  places: Found; nights?: number; date?: { date: string; assumed?: boolean }; adults?: number; children?: number; ages?: number[]; family?: boolean
  money?: { amount: number; currency?: string }; style?: Style; pace?: Pace; interests: string[]; food?: 'vegetarian' | 'vegan' | 'halal'; transport?: 'public' | 'taxi' | 'car'
}
export const parseStyle = (t: string): Style | undefined => (/\b(luxury|luxurious|five.star|5.star)\b/i.test(t) ? 'luxury' : /\b(premium|comfortable|4.star|nice hotels?|good hotels?)\b/i.test(t) ? 'premium' : /\b(cheap|backpack\w*|hostels?|low.cost|budget (hotels?|trip|travel|stay)|on a budget)\b/i.test(t) ? 'budget' : undefined)
export const parsePace = (t: string): Pace | undefined => (/\b(relax\w*|slow(er)?|less (hectic|busy|packed|tiring)|calm(er)?|easy|easier|lighter|leisurely|not (too )?(hectic|busy|packed))\b/i.test(t) ? 'relaxed' : /\b(packed|busier|fuller|more (hectic|busy|packed|activities)|fast.paced|see everything)\b/i.test(t) ? 'packed' : /\bbalanced\b/i.test(t) ? 'balanced' : undefined)
const INTEREST: [RegExp, string][] = [[/histor|heritage|ancient|fort|castle/i, 'history'], [/museum|art\b|galler/i, 'museum'], [/scen|nature|mountain|view|beach|landscape/i, 'scenic'], [/architect|building/i, 'architecture'], [/temple|church|religio|shrine|mosque|pilgrim|spiritual/i, 'religious'], [/shop|market/i, 'shopping'], [/theme park|zoo|kid.friendly|family (days|activities|fun)/i, 'family'], [/local experience|sightsee|culture|local life/i, 'sightseeing']]

export function parseRequest(text: string, today: string): Request {
  const t = digits(text), n = (re: RegExp) => { const m = t.match(re); return m ? +m[1] : undefined }
  const nights = n(/\b(\d+)[\s-]*nights?\b/i), days = n(/\b(\d+)[\s-]*days?\b/i), weeks = /\b(a|1) week\b/i.test(t) ? 1 : n(/\b(\d+)[\s-]*weeks?\b/i)
  const kids = /\b(a|my) (child|kid|son|daughter|baby)\b/i.test(t) ? 1 : n(/\b(\d+)\s*(?:small |young )?(?:kids?|child(?:ren)?)\b/i)
  const people = n(/\b(\d+)\s*(?:people|travell?ers|persons?|pax|of us)\b/i) ?? n(/\b(?:family|group|party) of (\d+)\b/i), friends = n(/\bwith (?:my )?(\d+) (?:\w+ )?friends\b/i)
  const adults = n(/\b(\d+)\s*adults?\b/i) ?? (people ? Math.max(1, people - (kids ?? 0)) : friends ? friends + 1 : /\b(solo|alone|myself|just me|only me)\b/i.test(t) ? 1 : /\b(couple|honeymoon|wife|husband|partner|girlfriend|boyfriend|fianc)/i.test(t) ? 2 : undefined)
  const agePart = t.match(/\b(?:aged?|ages)\s*((?:\d+(?:\s*(?:,|and|&)\s*)?)+)/i) ?? t.match(/\b(\d+(?:\s*(?:,|and|&)\s*\d+)*)\s*(?:years?|yrs?)(?:[\s-]*old)?\b/i)
  return {
    places: findPlaces(text), nights: nights ?? (weeks ? weeks * 7 : days && Math.max(1, days - 1)), date: parseDate(t, today), adults, children: kids, ages: agePart?.[1].match(/\d+/g)?.map(Number).filter((a) => a < 18),
    family: /\b(family|parents)\b/i.test(t), money: parseMoney(text), style: parseStyle(text), pace: parsePace(text), interests: INTEREST.filter(([re]) => re.test(text)).map((x) => x[1]),
    food: /\bvegan\b/i.test(t) ? 'vegan' : /\b(vegetarian|veg food|jain)\b/i.test(t) ? 'vegetarian' : /\bhalal\b/i.test(t) ? 'halal' : undefined,
    transport: /\b(rent(al)? (a )?car|self.drive|by car)\b/i.test(t) ? 'car' : /\btaxis?\b/i.test(t) ? 'taxi' : /\b(public transport|metro|trains?)\b/i.test(t) ? 'public' : undefined,
  }
}

/** Later messages win; places add up only when the newer message names none. */
export function mergeRequests(list: Request[]): Request {
  return list.reduce((a, b) => {
    const named = b.places.cities.length + b.places.countries.length + b.places.landmarks.length > 0
    const set = Object.fromEntries(Object.entries(b).filter(([k, v]) => v !== undefined && !(k === 'family' && !v) && !['places', 'interests'].includes(k)))
    return { ...a, ...set, places: { ...(named ? b.places : a.places), origin: b.places.origin ?? a.places.origin }, interests: [...new Set([...a.interests, ...b.interests])] }
  })
}

const total = (s: { nights: number }[]) => s.reduce((n, x) => n + x.nights, 0)
/** Turns named places into stops. For a whole country it starts from cities that anchor landmarks, then the largest. */
export function chooseStops(p: Found, wanted?: number): { city: City; nights: number }[] {
  let cities = p.cities.map((c) => ({ ...c }))
  for (const l of p.landmarks) { const c = findCity(l.city, l.country); if (c && !cities.some((x) => x.city.id === c.id)) cities.push({ city: c }) }
  if (!cities.length && p.countries.length) {
    const n = Math.max(1, Math.min(4, Math.round((wanted ?? 7) / 3))), counts = new Map<number, { c: City; n: number }>()
    for (const code of p.countries) {
      for (const l of LANDMARKS.filter((x) => x.country === code && !x.viewOnly)) { const c = findCity(l.city, l.country); if (c) counts.set(c.id, { c, n: (counts.get(c.id)?.n ?? 0) + 1 }) }
      for (const c of citiesOf(code, 6)) if (!counts.has(c.id)) counts.set(c.id, { c, n: 0 })
    }
    const pick: City[] = []
    for (const { c } of [...counts.values()].sort((a, b) => b.n - a.n || b.c.population - a.c.population)) if (pick.length < Math.max(n, p.countries.length) && pick.every((x) => haversineKm(x, c) > 60)) pick.push(c)
    // Visit in a sensible line: from the first pick's farthest neighbour, always on to the nearest one left.
    const start = pick.length > 2 ? [...pick].sort((a, b) => Math.max(...pick.map((x) => haversineKm(x, b))) - Math.max(...pick.map((x) => haversineKm(x, a))) || b.lat - a.lat)[0] : pick[0]
    const line = [start], left = pick.filter((x) => x !== start)
    while (left.length) { left.sort((a, b) => haversineKm(line.at(-1)!, a) - haversineKm(line.at(-1)!, b)); line.push(left.shift()!) }
    cities = line.map((city) => ({ city }))
  }
  if (wanted) cities = cities.slice(0, Math.max(1, wanted))
  if (wanted && cities.length === 1) cities[0].nights = wanted // “5 days in Bali” is the whole trip: 4 nights
  const fixed = cities.reduce((s, c) => s + (c.nights ?? 0), 0), open = cities.filter((c) => !c.nights).length
  const spare = Math.max(open, (wanted ?? open * 3 + fixed) - fixed)
  let k = 0
  const stops = cities.slice(0, 8).map((c) => ({ city: c.city, nights: Math.min(30, c.nights ?? Math.floor(spare / open) + (k++ < spare % open ? 1 : 0)) }))
  return total(stops) ? stops : []
}
