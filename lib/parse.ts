import { citiesOf, countryCode, exactCity, findCity, haversineKm, norm } from './geo'
import { line, rivals, share } from './places'
import { LANDMARKS, type Landmark } from './landmarks'
import type { City, Pace, Style } from './types'

// Reads a travel request without a language model: dates, party, money, preferences and places. Places in the built-in
// list are recognised at once; any other name is kept as `unknown` for the worldwide search in reader.ts.

const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const digits = (s: string) => s.replace(new RegExp(`\\b(${NUMBERS.join('|')})\\b`, 'gi'), (w) => String(NUMBERS.indexOf(w.toLowerCase())))

const CITY_ALIAS: Record<string, [string, string]> = {
  'new york': ['New York City', 'US'], nyc: ['New York City', 'US'], bangalore: ['Bengaluru', 'IN'], bombay: ['Mumbai', 'IN'], calcutta: ['Kolkata', 'IN'], madras: ['Chennai', 'IN'], 'new delhi': ['New Delhi', 'IN'],
  saigon: ['Ho Chi Minh City', 'VN'], hcmc: ['Ho Chi Minh City', 'VN'], goa: ['Panaji', 'IN'], bali: ['Denpasar', 'ID'], hawaii: ['Honolulu', 'US'], kashmir: ['Srinagar', 'IN'], kerala: ['Kochi', 'IN'], lucerne: ['Luzern', 'CH'], geneva: ['Genève', 'CH'],
}
const NOT_A_CITY = new Set([...MONTHS, ...'total travel spend keep the my our a an it this that day days trip food hotel hotels shopping family budget premium luxury best local want plan go do see and with for of all more some places history nature explore'.split(' ')])

// Words that can follow "to" or "in", or start a sentence with a capital, without naming a place.
const NOT_A_PLACE = new Set([...NOT_A_CITY, "we're", "i'm", ...'i we us me you please hi hello hey thanks travel travelling traveling visit visiting exploring show find book help create make give build take get have be is are am was will would could should relax relaxing enjoy enjoying swim hike hiking ski skiing eat celebrate honeymoon winter summer spring autumn fall monsoon christmas easter diwali eid general advance vacation holiday holidays tour journey nights night week weeks weekend month months year people person adult adults child children kid kids couple solo friend friends wife husband parents starting leaving departing arriving from at on by during between next around about under below within over near across along only just also then after before including covering plus maybe possibly flights flight room rooms scenic historical nature adventure beach beaches mountains temples museums attractions sights monday tuesday wednesday thursday friday saturday sunday add remove replace swap change set put use keep move extend shorten make our what which when where who why how best time good season weather somewhere anywhere quiet nice good cheap warm cold sunny'.split(' ')])
const JOIN = /^(of|da|das|de|del|della|di|do|dos|du|la|las|le|les|el|al|the|and|am|an|der|den|och|og|i)$/
type Word = { raw: string; n: string; comma: boolean }
const words = (s: string): Word[] => s.replace(/['’]s\b/g, '').split(/\s+/).filter(Boolean).map((w) => ({ raw: w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''), n: norm(w).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''), comma: /[,;.!?:]$/.test(w) })).filter((w) => w.raw)

export type Named = { name: string; at: number; nights?: number; after?: string; maybe?: City; guess?: number } // guess: how prominent a match must be to count; after: what follows the comma, "Austria" in "Hallstatt, Austria"
export type Found = { countries: string[]; cities: { city: City; nights?: number; at?: number }[]; landmarks: Landmark[]; origin?: City; unknown?: Named[]; countryAt?: Record<string, number>; countryNights?: Record<string, number> }
export function findPlaces(text: string): Found {
  const w = words(digits(text)), out: Required<Omit<Found, 'origin'>> & Pick<Found, 'origin'> = { countries: [], cities: [], landmarks: [], unknown: [], countryAt: {}, countryNights: {} }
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
  // "Hoi An" is a town to stay in as well as the short name of a landmark; the town is what a traveller means.
  const short = (x: Landmark, p: string) => p.length > 4 && norm(x.name).replace(/ (ancient town|museum|de paris|taisha|at .*|of .*)$/, '') === p && !exactCity(p, x.country)
  scan((p) => { const l = LANDMARKS.find((x) => norm(x.name) === p || short(x, p)); if (l && !out.landmarks.includes(l)) out.landmarks.push(l); return !!l })
  scan((p, i) => { const code = countryCode(p); if (code && !from(i) && !out.countries.includes(code)) { out.countries.push(code); out.countryAt[code] = i } return !!code })
  const isCity = (i: number) => hits.some((h) => h.i + h.len === i)
  const placed = (i: number) => {
    if (w[i - 1]?.n === 'the') i--
    const b = w[i - 1]?.n
    if (/^(in|to|visit|visiting|explore|exploring|from|around|via|through|then|near|see|covering|cover|including|include|on|at|across)$/.test(b ?? '')) return true
    if (isCity(i)) return true // "Tokyo, Kyoto"
    return b === 'and' && isCity(i - 1)
  }
  const isTaken = (i: number, len: number) => Array.from({ length: len }, (_, k) => taken.has(i + k)).some(Boolean)
  const nightsAt = (i: number, len: number) => {
    if (w[i - 1]?.n === 'the') { i--; len++ } // "4 days in the Maldives"
    const before = w.slice(Math.max(0, i - 3), i).map((x) => x.n).join(' ').match(/(\d+) (?:nights?|days?) (?:in|at)$/) ?? w.slice(Math.max(0, i - 2), i).map((x) => x.n).join(' ').match(/^(\d+) in$/)
    const after = w.slice(i + len, i + len + 3).map((x) => x.n).join(' ').match(/^(?:for )?(\d+) (?:nights?|days?)/)
    return before ? +before[1] : after && !w[i + len - 1].comma ? +after[1] : undefined
  }
  for (const code of out.countries) {
    const i = out.countryAt[code], len = [4, 3, 2, 1].find((n) => countryCode(phrase(i, n)) === code) ?? 1, n = nightsAt(i, len)
    if (n) out.countryNights[code] = n
  }
  const local = (p: string) => { const a = CITY_ALIAS[p]; return a ? findCity(a[0], a[1]) : (out.countries.map((k) => exactCity(p, k)).find(Boolean) ?? exactCity(p)) }
  const raw = (i: number, len: number) => w.slice(i, i + len).map((x) => x.raw).join(' ')
  const unknown = (i: number, len: number, more: Partial<Named> = {}) => {
    for (let k = 0; k < len; k++) taken.add(i + k)
    hits.push({ i, len, name: phrase(i, len) })
    // "Hallstatt, Austria": the part after the comma says which one.
    let n = 0
    if (w[i + len - 1].comma) while (n < 3 && w[i + len + n] && /^\p{Lu}/u.test(w[i + len + n].raw)) if (w[i + len + n++].comma) break
    out.unknown.push({ name: raw(i, len), at: i, nights: nightsAt(i, len), after: n ? raw(i + len, n) : undefined, ...more })
  }
  /** Length of the capitalised name starting at i: "Isle of Skye", "Tristan da Cunha". */
  const run = (i: number) => {
    const cap = (k: number) => !!w[k] && !taken.has(k) && /^\p{Lu}/u.test(w[k].raw) && !NOT_A_PLACE.has(w[k].n)
    if (!cap(i)) return 0
    let end = i + 1
    while (end - i < 6 && !w[end - 1].comma) { if (cap(end)) end++; else if (w[end] && JOIN.test(w[end].n) && w[end].n !== 'and' && !w[end].comma && cap(end + 1)) end += 2; else break }
    return end - i
  }
  const allLocal = (i: number, len: number) => { let k = i; while (k < i + len) { let n = i + len - k; while (n > 0 && (!local(phrase(k, n)) || JOIN.test(phrase(k, n)))) n--; if (!n) return false; k += n } return true }
  // Left to right, so that lists like "tokyo, kyoto and osaka" chain.
  for (let i = 0; i < w.length; i++) {
    const size = taken.has(i) ? 0 : run(i), starts = i === 0 || w[i - 1].comma || placed(i)
    // A longer name must not be cut down to a town that shares one word with it ("Big Sur" is not Sur in Oman).
    if (size > 1 && !allLocal(i, size) && !from(i)) { if (starts || size === w.length) unknown(i, size, { maybe: local(phrase(i, size)) }); else unknown(i, size, { guess: 0.3 }); continue }
    for (let len = Math.min(4, w.length - i); len > 0; len--) {
      if (breaks(i, len) || isTaken(i, len)) continue
      const p = phrase(i, len), proper = i > 0 && !w[i - 1].comma && w.slice(i, i + len).every((x) => /^\p{Lu}/u.test(x.raw)), ok = placed(i)
      if (p.length < 3 || NOT_A_CITY.has(p) || /^\d/.test(p) || !(ok || proper || w.length === len || (i === 0 && /^\p{Lu}/u.test(w[0].raw)))) continue
      const c = local(p)
      if (!c || (c.population < 60_000 && !CITY_ALIAS[p] && !out.countries.includes(c.country) && !proper)) continue
      if (from(i)) { for (let k = 0; k < len; k++) taken.add(i + k); out.origin ??= c; break }
      const inside = out.countries.includes(c.country) ? c.country : undefined
      // Small towns share names with famous regions (Cappadocia is also a village in Italy), so those are looked up too.
      if (!CITY_ALIAS[p] && (rivals(p, inside).length || (!inside && c.population < 60_000))) { unknown(i, len, { maybe: c }); break }
      for (let k = 0; k < len; k++) taken.add(i + k)
      hits.push({ i, len, name: p })
      if (!out.cities.some((x) => x.city.id === c.id)) out.cities.push({ city: c, nights: nightsAt(i, len), at: i })
      break
    }
    if (!taken.has(i) && size && starts && !from(i)) unknown(i, size)
  }
  // "Portland, Maine": a known city followed by a name that is not one. The second part may be saying which Portland.
  for (const u of [...out.unknown]) {
    const h = hits.find((x) => x.i + x.len === u.at && w[u.at - 1].comma), c = h && out.cities.find((x) => x.at === h.i)
    if (h && c) { out.cities = out.cities.filter((x) => x !== c); out.unknown.push({ name: raw(h.i, h.len), at: h.i, nights: c.nights, after: u.name, maybe: c.city }) }
  }
  // Typed in lower case: only when nothing else names a destination, or as "2 nights in hampi". Only a confident match counts.
  const none = !out.cities.length && !out.landmarks.length && !out.unknown.length
  for (let i = 0; i < w.length; i++) {
    const counted = /^\d+ (days?|nights?) (in|at)$/.test(w.slice(Math.max(0, i - 3), i).map((x) => x.n).join(' '))
    if (!counted && !(none && (i === 0 || placed(i) || /^(days?|nights?|weeks?)$/.test(w[i - 1].n)))) continue
    let len = 0
    while (len < 4 && w[i + len] && !taken.has(i + len) && !NOT_A_PLACE.has(w[i + len].n) && !/^\d/.test(w[i + len].n)) if (w[i + len++].comma) break
    if (len && phrase(i, len).length > 3 && !from(i)) { unknown(i, len, { guess: counted || /^(to|visit|visiting|explore|exploring)$/.test(w[i - 1]?.n ?? '') || w.length <= 6 ? 0.05 : 0.25, after: w[i + len] && taken.has(i + len) ? raw(i + len, 1) : undefined }); i += len - 1 }
  }
  out.unknown.sort((a, b) => a.at - b.at)
  // "Bali, Singapore and Hanoi for 15 days" is the length of the trip, not of the last stop.
  const all: { at?: number; nights?: number; code?: string }[] = [...out.cities, ...out.unknown, ...out.countries.filter((k) => out.countryAt[k] != null && w[out.countryAt[k] - 1] && !w[out.countryAt[k] - 1].comma && (out.countryNights[k] || w[out.countryAt[k] - 1].n === 'and')).map((k) => ({ at: out.countryAt[k], nights: out.countryNights[k], code: k }))].sort((a, b) => (a.at ?? 0) - (b.at ?? 0)), last = all.at(-1)
  if (all.length > 1 && last?.nights && !all.slice(0, -1).some((x) => x.nights) && w[(last.at ?? 0) - 1]?.n === 'and') last.nights = undefined
  // Likewise "10 days in Tokyo, Kyoto and Osaka".
  if (all.length > 1 && all[0].nights && !all.slice(1).some((x) => x.nights) && (w[(all[1].at ?? 1) - 1]?.comma || w[(all[1].at ?? 1) - 1]?.n === 'and')) all[0].nights = undefined
  for (const x of all) if (x.code && !x.nights) delete out.countryNights[x.code]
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
// "5 relaxed days": words that may stand between the number and what it counts.
const MOOD = '(?:(?:relax\\w*|full|whole|busy|easy|slow|short|long|sunny|lovely|quiet|packed|balanced|leisurely|calm|family|romantic|wonderful|great|nice)[\\s-]+){0,2}'
export const INTEREST: [RegExp, string][] = [[/histor|heritage|ancient|fort|castle/i, 'history'], [/museum|art\b|galler/i, 'museum'], [/scen|nature|mountain|view|beach|landscape/i, 'scenic'], [/architect|building/i, 'architecture'], [/temple|church|religio|shrine|mosque|pilgrim|spiritual/i, 'religious'], [/shop|market/i, 'shopping'], [/theme park|zoo|kid.friendly|family (days|activities|fun)/i, 'family'], [/local experience|sightsee|culture|local life/i, 'sightseeing']]

export function parseRequest(text: string, today: string): Request {
  const t = digits(text), n = (re: RegExp) => { const m = t.match(re); return m ? +m[1] : undefined }
  const nights = n(new RegExp(`\\b(\\d+)[\\s-]*${MOOD}nights?\\b`, 'i')), days = n(new RegExp(`\\b(\\d+)[\\s-]*${MOOD}days?\\b`, 'i')), weeks = /\b(a|1) week\b/i.test(t) ? 1 : n(/\b(\d+)[\s-]*weeks?\b/i)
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
    const sure = (b.places.unknown ?? []).filter((u) => !u.guess).length, had = a.places.cities.length + a.places.countries.length + a.places.landmarks.length + (a.places.unknown?.length ?? 0)
    const named = b.places.cities.length + b.places.countries.length + b.places.landmarks.length + sure > 0 || !had
    const set = Object.fromEntries(Object.entries(b).filter(([k, v]) => v !== undefined && !(k === 'family' && !v) && !['places', 'interests'].includes(k)))
    return { ...a, ...set, places: { ...(named ? b.places : a.places), origin: b.places.origin ?? a.places.origin }, interests: [...new Set([...a.interests, ...b.interests])] }
  })
}

const total = (s: { nights: number }[]) => s.reduce((n, x) => n + x.nights, 0)
/** Turns named places into stops. For a whole country it starts from cities that anchor landmarks, then the largest. */
export function chooseStops(p: Found, wanted?: number, guide: { city: City; weight: number }[] = []): { city: City; nights: number }[] {
  let cities: { city: City; nights?: number }[] = p.cities.map((c) => ({ city: c.city, nights: c.nights }))
  for (const l of p.landmarks) { const c = findCity(l.city, l.country); if (c && !cities.some((x) => x.city.id === c.id)) cities.push({ city: c }) }
  if (!cities.length && p.countries.length > 1) { // one country after the other, in the order they were named
    const own = p.countryNights ?? {}, open = p.countries.filter((k) => !own[k]), told = p.countries.length - open.length
    const rest = share(open, told ? open.length * 3 : wanted ?? open.length * 4)
    const each = p.countries.flatMap((k) => (own[k] ? [{ item: k, nights: own[k] }] : rest.filter((x) => x.item === k)))
    return each.flatMap((x) => chooseStops({ countries: [x.item], cities: [], landmarks: [] }, x.nights, guide.filter((g) => g.city.country === x.item))).slice(0, 8)
  }
  if (!cities.length && p.countries.length) {
    const n = Math.max(1, Math.min(4, Math.round((wanted ?? 7) / 3))), counts = new Map<number, { c: City; n: number }>()
    for (const code of p.countries) {
      for (const l of LANDMARKS.filter((x) => x.country === code && !x.viewOnly)) { const c = findCity(l.city, l.country); if (c) counts.set(c.id, { c, n: (counts.get(c.id)?.n ?? 0) + 1 }) }
    }
    // Then the towns the travel guide lists (weight below 1, so landmarks still lead), then the largest cities.
    for (const g of guide) if (!counts.has(g.city.id)) counts.set(g.city.id, { c: g.city, n: g.weight })
    for (const code of p.countries) for (const c of citiesOf(code, 6)) if (!counts.has(c.id)) counts.set(c.id, { c, n: 0 })
    const pick: City[] = [], landmarked = (c: City) => counts.get(c.id)!.n >= 1
    const capital = new Set(p.countries.flatMap((code) => citiesOf(code, 1).map((c) => c.id))) // the largest city, near enough
    // A short stay does not cross the country for a town that is merely listed, nor visit one only because it is large.
    const tooFar = (c: City) => (wanted ?? 7) < 10 && pick.length > 0 && Math.min(...pick.map((x) => haversineKm(x, c))) > 350
    for (const { c, n: weight } of [...counts.values()].sort((a, b) => b.n - a.n || b.c.population - a.c.population)) if (pick.length < Math.max(n, p.countries.length) && pick.every((x) => haversineKm(x, c) > 45) && !(tooFar(c) && !landmarked(c)) && !(weight === 0 && pick.length && (wanted ?? 7) < 10 && !(!guide.length && capital.has(c.id)))) pick.push(c)
    cities = line(pick).map((city) => ({ city }))
  }
  if (wanted) cities = cities.slice(0, Math.max(1, wanted))
  if (wanted && cities.length === 1) cities[0] = { ...cities[0], nights: wanted } // “5 days in Bali” is the whole trip: 4 nights
  const fixed = cities.reduce((s, c) => s + (c.nights ?? 0), 0), open = cities.filter((c) => !c.nights).length
  const spare = Math.max(open, (wanted ?? open * 3 + fixed) - fixed)
  let k = 0
  const stops = cities.slice(0, 8).map((c) => ({ city: c.city, nights: Math.min(30, c.nights ?? Math.floor(spare / open) + (k++ < spare % open ? 1 : 0)) }))
  return total(stops) ? stops : []
}
