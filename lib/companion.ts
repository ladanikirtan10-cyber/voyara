import { CATEGORIES, type Category, isStay } from './budget'
import { AppError } from './errors'
import { country, haversineKm, norm } from './geo'
import { LANDMARKS, VISA_LINKS } from './landmarks'
import { mapsLink } from './links'
import { findPlaces, INTEREST, mergeRequests, parseCurrency, parseDate, parseMoney, parsePace, parseRequest, parseStyle } from './parse'
import { place } from './places'
import { readPlaces, stopsFor } from './reader'
import { nearby } from './providers/osm'
import { route } from './providers/routing'
import { forecast, season } from './providers/weather'
import { articleFor, wikipedia, wikivoyage } from './providers/wiki'
import { act, actionSchema, createTrip, getTrip, hotelSearch, hotelSearchSchema, type Trip } from './trips'
import type { Place } from './types'
import type { z } from 'zod'

// The companion that needs no account anywhere. It matches requests to the same actions the buttons use, answers only
// from trip data and live sources, and asks when a request is unclear.

export type Turn = { userId: string; tripId?: string; changed: boolean; earlier: string[]; prefs: { currency?: string; style?: any; pace?: any; food?: any; interests?: string[]; homeCity?: string } }

const cash = (n: number, c: string) => new Intl.NumberFormat(c === 'INR' ? 'en-IN' : 'en', { style: 'currency', currency: c, maximumFractionDigits: 0 }).format(n)
const when = (d: string) => new Intl.DateTimeFormat('en', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z'))
const list = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`)
const bullets = (a: string[]) => a.map((x) => `• ${x}`).join('\n')
const s = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
const cut = (t: string, n: number) => { if (t.length <= n) return t; const x = t.slice(0, n), i = x.lastIndexOf('. '); return i > n / 3 ? x.slice(0, i + 1) : x.replace(/\s+\S*$/, '') + '…' }

export function money(t: Trip) {
  const b = t.budget
  const left = b.missing.length ? ` That leaves out costs not known yet: ${list(b.missing.map((x) => (/^Hotel in |^[A-Z]{2}/.test(x) ? x : x[0].toLowerCase() + x.slice(1))))}.` : ''
  return `The total so far is ${cash(b.total, b.currency)}${b.remaining == null ? '' : b.remaining < 0 ? `, ${cash(-b.remaining, b.currency)} over your ${cash(b.cap!, b.currency)} budget` : `, with ${cash(b.remaining, b.currency)} of your ${cash(b.cap!, b.currency)} budget left`}.${left}`
}
const trims = (t: Trip) => t.savings.filter((x) => x.action?.type === 'allowance')
const savingsText = (t: Trip) => (t.savings.length ? `Ways to spend less:\n${bullets(t.savings.slice(0, 4).map((x) => `${x.label}: saves ${cash(x.saves, t.budget.currency)}. ${x.how}.`))}${trims(t).length ? '\nSay “apply savings” and I will trim those allowances.' : ''}` : 'I have no further savings to suggest from what is priced so far.')

const HELP_TRIP = `I can change this trip directly. Try:\n${bullets(['Add another day in Kyoto', 'Make day 2 less hectic', 'Remove a place, or add one by name', 'Find a better hotel, or a cheaper one', 'Keep the total below ₹2 lakh', 'Restaurants near day 3', 'Set shopping to $300', 'How far is it from one place to another'])}`
const HELP_NEW = 'Tell me where you want to go, when, for how long and who is coming. For example: “10 days in Vietnam from 12 March, 2 adults and 2 children, budget ₹3 lakh, history and shopping.” You can also ask about a place: “Tell me about Kyoto.”'

const isQuestion = (t: string) => /^\s*(tell me|what|where|when|which|how|is|are|do|does|can|should|weather|visa)\b/i.test(t) || /\b(tell me about|weather|visa|best (time|season)|is it safe)\b/i.test(t)

async function answer(text: string, t?: Trip): Promise<string | undefined> {
  const f = findPlaces(text), stop = t && t.stops[0]
  const read = f.unknown?.length ? await readPlaces(f) : undefined
  if (read?.ask) return read.ask
  if (read) f.cities = read.cities
  const c = f.cities[0]?.city ?? (!f.countries.length && !f.landmarks.length && stop ? await place(stop.cityId) : undefined)
  const code = f.countries[0] ?? f.landmarks[0]?.country ?? c?.country
  const name = f.landmarks[0]?.wiki ?? c?.name ?? (code && country(code)?.name)
  if (!code || !name) return
  if (/\bvisa|passport|entry (rule|requirement)/i.test(text)) {
    const k = country(code)!
    return `Entry rules for ${k.name} depend on your passport and change often, so I do not state them. Check ${VISA_LINKS[code] ? `the official site: ${VISA_LINKS[code]}` : `${k.name}'s government site, which the ${k.name} page here helps you find`}.`
  }
  if (/\b(weather|rain|temperature|forecast)\b/i.test(text)) {
    const at = c ?? f.landmarks[0] ?? country(code)!
    const { value: w } = await forecast(at)
    return `In ${c?.name ?? country(code)!.name} it is ${Math.round(w.now.temp)}°C now. Next days:\n${bullets(w.days.slice(0, 5).map((d) => `${when(d.date)}: ${Math.round(d.min)} to ${Math.round(d.max)}°C${d.rain == null ? '' : `, ${d.rain}% chance of rain`}`))}\nFrom Open-Meteo. A forecast only reaches a week ahead; the place's page shows its usual seasons.`
  }
  if (/\b(best|good|right|ideal) (time|season|months?)\b|\bwhen (should|to|is it best)\b/i.test(text)) {
    const at = c ?? f.landmarks[0] ?? country(code)!, { value: x } = await season(at), M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
    return `The most comfortable months in ${c?.name ?? f.landmarks[0]?.name ?? country(code)!.name} are usually ${list(x.best.map((m) => M[m - 1]))}:\n${bullets(x.best.map((m) => `${M[m - 1]}: highs near ${Math.round(x.months[m - 1].high)}°C, ${Math.round(x.months[m - 1].rain)} mm of rain`))}\nWorked out from three years of Open-Meteo records, favouring mild and dry weather. It does not know about crowds or holidays.`
  }
  const topic: [RegExp, RegExp, string][] = [[/\b(eat|food|cuisine|dish|restaurant)/i, /^eat/i, 'food'], [/\b(shop|buy|market)/i, /^buy/i, 'shopping'], [/\b(safe|safety|danger|scam)/i, /safe|healthy/i, 'staying safe'], [/\b(get around|transport|metro|train|taxi)/i, /^get around/i, 'getting around'], [/\b(drink|nightlife|bar)\b/i, /^drink/i, 'nightlife'], [/\b(do|see|visit|attraction)/i, /^(see|do)$/i, 'what to see'], [/\bhistor/i, /^history/i, 'history']]
  const want = topic.find(([re]) => re.test(text))
  if (!f.cities.length && !f.countries.length && !f.landmarks.length && !want) return
  // A town's article is matched by its location, because many places share a name.
  const read2 = (site: 'wikipedia' | 'wikivoyage') => (c && !f.landmarks.length ? articleFor(site, c) : site === 'wikipedia' ? wikipedia(name) : wikivoyage(name))
  const [v, w] = await Promise.allSettled([want ? read2('wikivoyage') : Promise.resolve(null), read2('wikipedia')])
  const voyage = v.status === 'fulfilled' ? v.value : null, wiki = w.status === 'fulfilled' ? w.value : null
  if (want) for (const a of [voyage, wiki]) {
    const hit = a && Object.entries(a.sections).find(([k, x]) => want[1].test(k) && x.length > 40)
    if (hit) return `${a.title}, ${want[2]}:\n${cut(hit[1], 900)}\n\nFrom ${a.source}: ${a.url}`
  }
  if (wiki) return `${want ? `I found no section on ${want[2]}. Here is the overview.\n` : ''}${cut(wiki.intro, 800)}\n\nFrom ${wiki.source}: ${wiki.url}`
  return `Wikipedia did not answer about ${name.replaceAll('_', ' ')} just now. Try again in a minute.`
}

async function startTrip(text: string, c: Turn): Promise<string> {
  const today = new Date().toISOString().slice(0, 10)
  const since = c.earlier.findLastIndex((x) => /\b(start over|new trip|forget (it|that))\b/i.test(x))
  const r = mergeRequests([...c.earlier.slice(Math.max(0, since)).filter((x) => !isQuestion(x) || parseRequest(x, today).nights), text].map((x) => parseRequest(x, today)))
  const { stops, ask: which, missing, chosen } = await stopsFor(r.places, r.nights)
  if (which) return which
  if (missing.length) return `I could not find ${list(missing)} on the map${stops.length ? `, though I did find ${list(stops.map((x) => x.city.name))}` : ''}. Check the spelling, or add the country, for example “Hallstatt, Austria”.`
  if (!stops.length && !r.nights && !r.date) return HELP_NEW
  const named = [...r.places.cities, ...(r.places.unknown ?? [])], fixed = named.length > 0 && named.every((x) => x.nights)
  const adults = r.adults
  const ask = [
    !stops.length && 'where you want to go', !r.nights && !fixed && 'how many days', !r.date && 'the date you arrive',
    !adults && (r.family ? 'how many adults and children are in the family' : 'how many adults and children are travelling'),
  ].filter(Boolean) as string[]
  if (ask.length) return `${stops.length ? `${list(stops.map((x) => `${x.city.name} (${country(x.city.country)?.name})`))}, good. ` : ''}Tell me ${list(ask)}, and I will build it.`
  const children = Math.min(6, r.children ?? 0), ages = Array.from({ length: children }, (_, i) => r.ages?.[i] ?? 8)
  const currency = r.money?.currency ?? c.prefs.currency ?? 'USD', party = Math.min(9, adults!)
  const wanted = r.places.landmarks.map((l) => l.id)
  const { id, warnings } = await createTrip(c.userId, {
    startDate: r.date!.date, stops: stops.map((x) => ({ cityId: x.city.id, nights: x.nights })), adults: party, childrenAges: ages, rooms: Math.min(5, Math.ceil((party + children) / 3), party), currency, budget: r.money?.amount,
    style: r.style ?? c.prefs.style ?? 'premium', pace: r.pace ?? c.prefs.pace ?? 'balanced', food: r.food ?? c.prefs.food ?? 'any', transport: r.transport ?? 'public',
    interests: r.interests.length ? r.interests : c.prefs.interests ?? ['history', 'scenic'], originCity: r.places.origin?.name ?? c.prefs.homeCity, include: wanted,
  })
  c.tripId = id; c.changed = true
  const t = await getTrip(c.userId, id)
  const assumed = [
    r.date!.assumed && `arrival on ${when(r.date!.date)}, since you gave only a month`,
    children > 0 && (r.ages?.length ?? 0) < children && 'age 8 for each child whose age you did not give',
    chosen.length > 0 && `where to stay in ${list(chosen)}`,
  ].filter(Boolean) as string[]
  const abroad = new Set(t.stops.map((x) => x.country)).size > 1
  return `Your trip is ready: ${list(t.stops.map((x) => `${s(x.nights, 'night')} in ${x.name}${abroad ? ` (${country(x.country)?.name})` : ''}`))}${abroad ? '' : `, ${country(t.stops[0].country)?.name}`}, from ${when(r.date!.date)}.${assumed.length ? ` I assumed ${list(assumed)}; tell me if that is wrong.` : ''}\n\n${money(t)}${warnings.length ? `\n\n${warnings.join(' ')}` : ''}`
}

const daysOf = (t: Trip, text: string) => {
  const m = text.match(/\bday (\d+)\b/i) ?? text.match(/\b(\d+)(?:st|nd|rd|th) day\b/i)
  if (m) return +m[1] - 1
  if (/\b(first) day\b/i.test(text)) return 0
  if (/\b(last) day\b/i.test(text)) return t.days.length - 1
  const rel = /\btomorrow\b/i.test(text) ? 1 : /\btoday\b/i.test(text) ? 0 : undefined
  if (rel != null) { const d = new Date(Date.now() + rel * 864e5).toISOString().slice(0, 10), i = t.days.findIndex((x) => x.date === d); return i < 0 ? undefined : i }
  const date = parseDate(text, t.days[0].date)?.date
  const i = date ? t.days.findIndex((x) => x.date === date) : -1
  return i < 0 ? undefined : i
}
const showDay = (t: Trip, i: number) => { const d = t.days[i]; return `Day ${i + 1}, ${when(d.date)}, ${d.cityName}:\n${bullets(d.activities.map((a) => `${a.start} ${a.title}`))}` }

/** The place a message names: its full name first, then an unambiguous distinctive part of it. */
export function mentioned<T extends { name: string }>(text: string, pool: T[]): T | undefined {
  const q = ` ${norm(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `, key = (p: T) => norm(p.name).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const full = pool.filter((p) => key(p).length > 2 && q.includes(` ${key(p)} `)).sort((a, b) => b.name.length - a.name.length)[0]
  if (full) return full
  const rest = q.trim().replace(/^(please |can you |could you |i want to |lets )*/, '').replace(/\b(add|remove|delete|drop|skip|cancel|include|visit|see|replace|swap|use|choose|book|pick|select|stay at|with|the|my|a|an|to|from|in|on|at|for|trip|itinerary|day \d+|hotel|please|also|this|that|me|i|and)\b/g, ' ').replace(/\s+/g, ' ').trim()
  if (rest.length < 4) return
  const part = pool.filter((p) => ` ${key(p)} `.includes(` ${rest} `) || ` ${key(p)}`.includes(` ${rest}`))
  return part.length === 1 || (part.length && new Set(part.map(key)).size === 1) ? part[0] : undefined
}

export async function respond(text: string, c: Turn): Promise<string> {
  if (!c.tripId) {
    if (/^\s*(hi|hello|hey|help|what can you do)\b[^a-z]*$/i.test(text) || /what can you do/i.test(text)) return HELP_NEW
    const r = parseRequest(text, new Date().toISOString().slice(0, 10))
    if (isQuestion(text) && !r.nights && !r.date && !/\b(plan|trip to|travel to|go to)\b/i.test(text)) return (await answer(text)) ?? HELP_NEW
    return startTrip(text, c)
  }
  const id = c.tripId, t = await getTrip(c.userId, id)
  const asks = isQuestion(text) && !/^\s*(can|could) you\b/i.test(text)
  const change = async (a: z.infer<typeof actionSchema>) => { const x = await act(c.userId, id, a); c.changed = true; return x }
  const has = (re: RegExp) => re.test(text)
  const adding = has(/\b(add|include|extra|another|extend|longer|more|visit|insert)\b/i), removing = has(/\b(remove|delete|drop|skip|cancel|take out|shorten|shorter|fewer|cut|don'?t want)\b/i), swapping = has(/\b(replace|swap|change|different|instead of|alternative)\b/i)
  const cheaper = has(/\b(cheap(er|est)?|less expensive|save money|savings?|cut costs?|lower (the )?(cost|price)|spend less|affordable)\b/i)
  const placed = t.days.flatMap((d) => d.activities.flatMap((a) => (a.place ? [a.place] : [])))
  const stopNamed = () => { const f = findPlaces(text).cities.map((x) => x.city.id); const i = t.stops.findIndex((x) => f.includes(x.cityId) || norm(text).includes(norm(x.name))); return i < 0 ? undefined : i }
  const day = daysOf(t, text), named = stopNamed()
  const stopOfDay = (i: number) => Math.max(0, t.stops.findLastIndex((x) => x.checkin <= t.days[i].date))
  const stop = named ?? (day != null && t.days[day] ? stopOfDay(day) : t.stops.length === 1 ? 0 : undefined)
  if (day != null && !t.days[day]) return `This trip has ${s(t.days.length, 'day')}, so there is no day ${day + 1}.`

  if (has(/^\s*(hi|hello|hey|help|thanks?|thank you)\b[^a-z]*$/i) || has(/what can you do/i)) return HELP_TRIP
  if (has(/\bapply\b.*\bsaving|\bapply (them|those|it|all)\b/i)) {
    const todo = trims(t)
    if (!todo.length) return savingsText(t)
    let now = t
    const did: string[] = []
    for (const x of todo) {
      if (now.budget.remaining != null && now.budget.remaining >= 0 && did.length) break
      if (x.action?.type === 'allowance') { now = await change({ type: 'setAllowance', category: x.action.category, amount: x.action.amount }); did.push(x.label.toLowerCase()) }
    }
    return `Done: ${list(did)}. The itinerary itself is unchanged.\n\n${money(now)}${(now.budget.remaining ?? 0) < 0 ? '\n\nIt is still over. A shorter stay or a cheaper hotel would make the biggest difference.' : ''}`
  }

  // Allowances: "set shopping to 500"
  const CATS: [RegExp, Category][] = [[/\b(international )?flights?\b/i, 'international_flights'], [/\bfood|meals|dining\b/i, 'food'], [/\bvisas?\b/i, 'visa'], [/\binsurance\b/i, 'insurance'], [/\be?sim\b/i, 'sim'], [/\bshopping\b/i, 'shopping'], [/\b(tickets?|attractions?|entry fees?)\b/i, 'attractions'], [/\bactivities|experiences\b/i, 'activities'], [/\b(local )?transport(ation)?\b/i, 'local_transport'], [/\bmisc\w*\b/i, 'misc'], [/\bhotels?\b/i, 'hotels']]
  const cash1 = parseMoney(text), cat = CATS.find(([re]) => re.test(text))?.[1]
  const budgetWords = has(/\b(budget|total|expenditure|spend(ing)?|overall|trip cost)\b/i) || (has(/\b(below|under|within|max(imum)?|no more than|at most)\b/i) && !cat)
  if (cash1 && cat && !has(/\b(total|overall|whole trip)\b/i) && has(/\b(set|allow|put|budget|spend|for|is|cost|costs|add)\b/i) && cat !== 'hotels') {
    if (cash1.currency && cash1.currency !== t.config.currency) return `This trip is priced in ${t.config.currency}. Give the amount in ${t.config.currency}, or say “show it in ${cash1.currency}” first.`
    return `${CATEGORIES[cat]} is now ${cash(cash1.amount, t.config.currency)} for everyone.\n\n${money(await change({ type: 'setAllowance', category: cat, amount: cash1.amount }))}`
  }
  if (cash1 && budgetWords) {
    const x = await change({ type: 'update', patch: { budget: cash1.amount, ...(cash1.currency && cash1.currency !== t.config.currency && { currency: cash1.currency }) } })
    return `Your limit is now ${cash(cash1.amount, x.config.currency)}. ${money(x)}${(x.budget.remaining ?? 0) < 0 ? `\n\n${savingsText(x)}` : ''}`
  }
  const cur = parseCurrency(text)
  if (cur && !cash1 && has(/\b(in|to|currency|show|convert|switch)\b/i)) return cur === t.config.currency ? `It is already shown in ${cur}.` : money(await change({ type: 'update', patch: { currency: cur } }))

  // Hotels
  if (has(/\b(hotels?|stay at|accommodation|resort|hostel)\b/i) || has(/^\s*(use|choose|pick|book|select)\b/i)) {
    const order = stop != null ? [stop] : t.stops.map((_, i) => i)
    if (removing && !swapping) { if (stop == null) return `Which stop: ${list(t.stops.map((x) => x.name))}?`; await change({ type: 'clearHotel', stop }); return `Hotel removed for ${t.stops[stop].name}.` }
    const search = (i: number) => hotelSearch(c.userId, hotelSearchSchema.parse({ cityId: t.stops[i].cityId, checkin: t.stops[i].checkin, checkout: t.stops[i].checkout, adults: t.config.adults, childrenAges: t.config.childrenAges, rooms: t.config.rooms, currency: t.config.currency, tripId: id, key: String(i) }))
    if (has(/\b(use|choose|pick|book|select|stay at)\b/i)) for (const i of order) {
      const r = await search(i)
      const hit = r.priced ? mentioned(text, r.offers) : mentioned(text, r.places)
      if (!hit) continue
      const x = 'offerId' in hit ? await change({ type: 'selectHotel', stop: i, offerId: hit.offerId }) : await change({ type: 'chooseStay', stop: i, place: { ...hit, website: undefined } as any, perNight: null })
      return `${hit.name} is now your hotel in ${t.stops[i].name}. ${'offerId' in hit ? money(x) : 'This does not book it. Open Hotels to see its live rate on a booking site, then enter that rate so the budget counts it.'}`
    }
    if (stop == null && t.stops.length > 1) return `Which stop do you want hotels for: ${list(t.stops.map((x) => x.name))}?`
    const i = stop ?? 0, r = await search(i), at = t.stops[i], now = t.selections.hotels?.[i]
    if (r.priced) {
      const best = [...r.offers].filter((o) => !now || isStay(now) || (cheaper ? o.total < now.total : (o.rating ?? 0) >= (now.rating ?? 0) && o.offerId !== now.offerId)).sort((a, b) => (cheaper ? a.total - b.total : (b.rating ?? 0) - (a.rating ?? 0) || a.total - b.total)).slice(0, 5)
      return best.length ? `${cheaper ? 'Cheapest' : 'Best rated'} in ${at.name} for your dates${best[0].status === 'test_quote' ? ' (test data, not real prices)' : ''}:\n${bullets(best.map((o) => `${o.name}: ${cash(o.total, o.currency)} total${o.rating ? `, rated ${o.rating}` : ''}`))}\nSay “use” and the name to choose one.` : 'I found nothing that beats your current hotel for these dates.'
    }
    const floor = cheaper ? 0 : now?.stars ? now.stars + (has(/\bbetter|upgrade|nicer\b/i) ? 1 : 0) : { budget: 0, premium: 4, luxury: 5 }[parseStyle(text) ?? t.config.style]
    const near = r.places.filter((p) => p.id !== (now && isStay(now) ? now.placeId : '')), rated = near.filter((p) => p.stars && p.stars >= floor && (!cheaper || p.stars <= (now?.stars ? now.stars - 1 : 3))).sort((a, b) => (cheaper ? a.stars! - b.stars! : b.stars! - a.stars!))
    const show = (rated.length ? rated : near).slice(0, 5)
    if (r.mapDown) return `OpenStreetMap is not answering right now, so I cannot list hotels. Live prices for your dates in ${at.name}: ${r.cityUrl}`
    if (!show.length) return `OpenStreetMap lists nowhere to stay within ${r.km} km of ${at.name}. ${r.nearTown ? `The nearest town is ${r.nearTown.name}, ${r.nearTown.km} km away. ` : ''}Live prices for your dates: ${r.cityUrl}`
    return `${rated.length ? `Hotels in ${at.name}${cheaper ? ' with fewer stars, which usually cost less' : ''}` : `No hotel in ${at.name} has a matching star rating on the map, so here are some central ones`}:\n${bullets(show.map((p) => `${p.name}${p.stars ? `, ${s(p.stars, 'star')}` : ''}`))}\nSay “use” and the name to choose one. I cannot see room rates; the Hotels page links each one to its live price for your dates.`
  }

  if (has(/\b(restaurants?|where (to|can (we|i)) eat|dinner|lunch|cafe)\b/i) && !removing && !swapping) {
    const d = day != null ? t.days[day] : undefined, at = d?.activities.findLast((a) => a.type === 'sight')?.place ?? t.stops[stop ?? 0]
    const all = await nearby(at, 'restaurant', 2500, 80), food = t.config.food
    const fit = food && food !== 'any' ? all.filter((p) => p.diet?.includes(food) || p.cuisine?.includes(food)) : all
    if (!fit.length) return `No ${food && food !== 'any' ? `${food} ` : ''}restaurant is mapped near ${at.name}.`
    return `Close to ${at.name}${food && food !== 'any' ? `, tagged ${food}` : ''}:\n${bullets(fit.slice(0, 6).map((p) => `${p.name}${p.cuisine ? `, ${p.cuisine.split(',')[0]}` : ''}${p.openingHours ? `. Hours: ${p.openingHours}` : ''}`))}\nFrom OpenStreetMap, nearest first. Say “add” and a name to put it on the trip.`
  }

  if (has(/\b(train|bus|ferry|boat|metro)\b/i) && asks) {
    const ends = t.stops.filter((x) => norm(text).includes(norm(x.name)))
    if (ends.length > 1) { const r = await route(ends.slice(0, 2), 'drive').catch(() => null); return `I have no timetables, so I cannot promise a ${text.match(/\b(train|bus|ferry|boat|metro)\b/i)![0].toLowerCase()}. ${r ? `By road, ${ends[0].name} to ${ends[1].name} is ${Math.round(r.km)} km, about ${Math.round(r.minutes / 5) * 5} minutes. ` : ''}Google Maps shows the connections: ${mapsLink(ends.slice(0, 2), 'transit')}` }
  }

  if (has(/\b(how far|distance|how (do|can) (i|we) get|how long (does it take|to get)|route)\b/i)) {
    const pool: { name: string; lat: number; lng: number }[] = [...placed, ...LANDMARKS.filter((l) => t.stops.some((x) => haversineKm(l, x) < 160)), ...t.stops]
    const q = norm(text), two = [...new Map(pool.filter((p) => q.includes(norm(p.name))).map((p) => [norm(p.name), p])).values()].sort((a, b) => q.indexOf(norm(a.name)) - q.indexOf(norm(b.name)))
    if (two.length < 2) return 'Name both places as they appear on your trip, for example “How far is it from Tokyo Tower to Shibuya Crossing?”'
    const mode = has(/\b(walk|on foot)\b/i) ? 'walk' : 'drive', r = await route(two.slice(0, 2), mode)
    return `${two[0].name} to ${two[1].name}: ${r.km.toFixed(1)} km, about ${Math.round(r.minutes)} minutes ${mode === 'walk' ? 'on foot' : 'by car'}. ${r.source}.`
  }

  // The party and how they travel
  const today = new Date().toISOString().slice(0, 10), r = parseRequest(text, today), here = findPlaces(text)
  const elsewhere = here.cities.some((x) => !t.stops.some((y) => y.cityId === x.city.id || haversineKm(x.city, y) < 15)) || (named == null && (here.unknown ?? []).some((x) => x.nights || adding))
  if (!asks) {
    const more = text.match(/\b(?:add|plus|with)?\s*(one|two|another|an?|\d) (?:more |extra |additional )(adults?|child(?:ren)?|kids?|travell?ers?|people|person)\b/i), rooms = text.match(/\b(\d) rooms?\b/i)
    const patch: Record<string, unknown> = {}
    if (more) {
      const k = /^\d$/.test(more[1]) ? +more[1] : /two/i.test(more[1]) ? 2 : 1, ages = r.ages ?? []
      if (/child|kid/i.test(more[2])) patch.childrenAges = [...t.config.childrenAges, ...Array.from({ length: k }, (_, i) => ages[i] ?? 8)].slice(0, 6)
      else patch.adults = Math.min(9, t.config.adults + (removing ? -k : k))
    } else if ((r.adults || r.children != null) && !elsewhere) {
      if (r.adults) patch.adults = Math.min(9, r.adults)
      if (r.children != null) patch.childrenAges = Array.from({ length: Math.min(6, r.children) }, (_, i) => r.ages?.[i] ?? t.config.childrenAges[i] ?? 8)
    } else if (has(/\b(no|without) (kids?|child(ren)?)\b/i)) patch.childrenAges = []
    if (rooms) patch.rooms = Math.min(5, +rooms[1])
    if ((patch.adults as number) < 1) return 'A trip needs at least one adult.'
    if (Object.keys(patch).length) {
      const adults = (patch.adults as number) ?? t.config.adults
      patch.rooms = Math.min(adults, (patch.rooms as number) ?? Math.max(t.config.rooms, Math.ceil((adults + ((patch.childrenAges as number[]) ?? t.config.childrenAges).length) / 4)))
      const x = await change({ type: 'update', patch }), k = x.config.childrenAges
      return `The trip is now for ${s(x.config.adults, 'adult')}${k.length ? ` and ${k.length} ${k.length > 1 ? 'children' : 'child'} (${k.length > 1 ? 'ages' : 'age'} ${list(k.map(String))})` : ''}, in ${s(x.config.rooms, 'room')}.${recheck(t, x)}\n\n${money(x)}`
    }
    const eats = r.food ?? (has(/\b(any food|eat anything|no food (preference|restriction)s?)\b/i) ? 'any' as const : undefined)
    if (eats && !has(/\brestaurants?\b/i)) { const x = await change({ type: 'update', patch: { food: eats } }), n = x.days.flatMap((d) => d.activities).filter((a) => a.type === 'meal' && a.place).length; return eats === 'any' ? 'Meals can now be anywhere.' : `Meals are now ${eats}. ${n ? `${s(n, 'meal')} ${n > 1 ? 'are' : 'is'} at places tagged ${eats} in OpenStreetMap; the rest are left open for you to choose.` : `OpenStreetMap tags no ${eats} place near your stops, so meals are left open for you to choose.`}` }
    const way = r.transport ?? (has(/\b(rent|hire) (a |our own )?(car|vehicle)|\bdrive ourselves\b/i) ? 'car' as const : has(/\b(buses|bus|subway|tram)\b/i) ? 'public' as const : undefined)
    if (way && has(/\b(prefer|use|using|switch|change|rent|hire|by|take|make|want|with|go|instead|drive)\b/i) && !cash1) { const x = await change({ type: 'update', patch: { transport: way } }); return `The trip now runs on ${{ public: 'public transport, with extra time for waiting', taxi: 'taxis', car: 'a rental car' }[way]}, in the schedule and in the budget.\n\n${money(x)}` }
    const origin = r.places.origin
    if (origin && has(/\b(leav(e|ing)|depart(ing)?|fly(ing)?|start(ing)?|travel(l?ing)?|coming|come|home)\b/i) && !has(/\bto\b/i)) return flightsText(await change({ type: 'update', patch: { originCity: origin.name } }), `You now leave from ${origin.name}.`)
    const likes = INTEREST.filter(([re]) => re.test(text)).map((x) => x[1])
    if (likes.length && has(/\b(more|focus|love|likes?|interested|into|fewer|less)\b/i) && !mentioned(text, placed)) {
      const off = has(/\b(less|fewer|not (interested|into)|don'?t like)\b/i), interests = off ? t.config.interests.filter((k) => !likes.includes(k)) : [...new Set([...t.config.interests, ...likes])]
      const was = new Set(placed.map((p) => p.id)), x = await change({ type: 'update', patch: { interests } }), fresh = x.days.flatMap((d) => d.activities).filter((a) => a.type === 'sight' && !was.has(a.place!.id)).map((a) => a.title)
      return `I ${off ? 'took' : 'put'} ${list(likes.map((k) => ({ scenic: 'scenery', museum: 'museums', religious: 'temples and churches', family: 'family days', sightseeing: 'local sights' })[k] ?? k))} ${off ? 'off' : 'on'} your interests.${fresh.length ? ` New on the trip: ${list(fresh.slice(0, 5))}.` : ' The best known places still fit best, so the days did not change.'}`
    }
  }

  // Days
  if (has(/\b(days?|nights?|longer|shorter|extend|shorten)\b/i) && (adding || removing) && day == null && !parsePace(text) && !(elsewhere && !removing)) {
    if (stop == null) return `In which city: ${list(t.stops.map((x) => x.name))}?`
    const m = text.match(/\b(\d+)\s*(?:more |extra |fewer )?(?:days?|nights?)\b/i), n = (m ? +m[1] : 1) * (removing ? -1 : 1), at = t.stops[stop], had = t.selections.hotels?.[stop]
    if (Math.abs(n) > 10) return 'I can change a stay by up to 10 days at a time.'
    const x = await change({ type: 'addDays', cityId: at.cityId, days: n }), h = x.selections.hotels?.[stop]
    return `${removing ? 'Removed' : 'Added'} ${s(Math.abs(n), 'day')} in ${at.name}, now ${s(x.stops[stop].nights, 'night')}. The trip ends on ${when(x.days.at(-1)!.date)}.${had && !h ? ' The hotel quote was for the old dates, so choose a hotel again.' : ''}\n\n${money(x)}`
  }
  const pace = parsePace(text)
  if (pace && !cheaper) {
    if (day != null) { const x = await change({ type: 'setDayPace', day, pace }); return `Day ${day + 1} is now ${pace}.\n${showDay(x, day)}` }
    if (has(/\b(trip|everything|overall|whole|all days|every day|itinerary|pace)\b/i)) { await change({ type: 'update', patch: { pace, dayPace: {} } }); return `The whole trip now runs at a ${pace} pace.` }
    return `Which day? Say, for example, “make day 2 ${pace === 'relaxed' ? 'less hectic' : 'busier'}”, or “the whole trip”.`
  }
  if (has(/\b(start|arrive|arrival|move|shift|leave|begin)\b/i) && !has(/\bday \d/i)) {
    const d = parseDate(text, new Date().toISOString().slice(0, 10))
    if (d && !d.assumed) { const x = await change({ type: 'update', patch: { startDate: d.date } }); return `The trip now starts on ${when(d.date)} and ends on ${when(x.days.at(-1)!.date)}.${recheck(t, x)}` }
  }

  // Places
  if (removing || swapping) {
    const p = mentioned(text, placed)
    if (p) {
      const x = await change({ type: 'removePlace', placeId: p.id }), i = t.days.findIndex((d) => d.activities.some((a) => a.place?.id === p.id))
      const before = new Set(placed.map((y) => y.id)), fresh = x.days.flatMap((d) => d.activities).filter((a) => a.place && !before.has(a.place.id)).map((a) => a.place!.name)
      return `${p.name} is off the trip.${fresh.length ? ` ${list(fresh.slice(0, 3))} now ${fresh.length > 1 ? 'fill' : 'fills'} the time.` : swapping ? ' I have nothing else mapped nearby that fits, so that time is free.' : ''}\n${showDay(x, i)}`
    }
    if (day != null || has(/\b(attraction|place|sight|activity|this|that|it)\b/i)) { const here = placed.filter((x) => x.kind === 'sight').map((x) => x.name); return here.length ? `Which one: ${list([...new Set(here)].slice(0, 12))}?` : 'There are no attractions on this trip to remove.' }
  }
  if (adding || has(/\b(want to (see|visit)|put)\b/i)) {
    const near = (p: { lat: number; lng: number }) => t.stops.some((x) => haversineKm(p, x) <= 160)
    let p: Place | undefined = findPlaces(text).landmarks[0] ?? mentioned(text, LANDMARKS.filter(near))
    if (!p) for (const x of stop != null ? [t.stops[stop]] : t.stops) {
      const got = (await Promise.allSettled([nearby(x, 'sight', 12000, 200), nearby(x, 'more', 25000, 200), nearby(x, 'restaurant', 5000, 150)])).flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
      if ((p = mentioned(text, got))) break
    }
    if (p) {
      if (placed.some((x) => x.id === p!.id)) return `${p.name} is already on the trip.`
      const { id: pid, name, kind, lat, lng, category, openingHours, fee, website, cuisine, diet, visitMinutes, source, item, wiki, fame } = p
      const x = await change({ type: 'addPlace', place: { id: pid, name, kind, lat, lng, category, openingHours, fee, website, cuisine, diet, visitMinutes, source, item, wiki, fame } }), i = x.days.findIndex((d) => d.activities.some((a) => a.place?.id === pid))
      return i < 0 ? `${name} is saved, but no day has room for it. Add a day or remove something.` : `${name} is on day ${i + 1}.\n${showDay(x, i)}`
    }
    const read = await readPlaces(findPlaces(text))
    if (read.ask) return read.ask
    const other = read.cities.find((x) => x.city.id && !t.stops.some((y) => y.cityId === x.city.id))
    if (other) {
      const n = other.nights ?? 2
      // Where it adds the least travel, unless the traveller says otherwise. The first stop stays first.
      const way = (l: { lat: number; lng: number }[]) => l.slice(1).reduce((k, p, j) => k + haversineKm(l[j], p), 0)
      const with_ = (k: number) => [...t.stops.slice(0, k), other.city, ...t.stops.slice(k)]
      const spots = t.stops.map((_, k) => k + 1), after = named != null && has(/\bafter\b/i) ? named + 1 : has(/\b(at the end|last|finally)\b/i) ? t.stops.length : undefined
      const k = after ?? spots.sort((a, b) => way(with_(a)) - way(with_(b)))[0], stops = [...t.config.stops]
      stops.splice(k, 0, { cityId: other.city.id, nights: n })
      const x = await change({ type: 'update', patch: { stops } })
      return `Added ${s(n, 'night')} in ${other.city.name} (${country(other.city.country)?.name}) after ${t.stops[k - 1].name}. The trip now ends on ${when(x.days.at(-1)!.date)}.${recheck(t, x)}\n\n${money(x)}`
    }
    return `I could not find that place in OpenStreetMap or the landmark list near your stops. Check the spelling, or pick it on the map from ${list(t.stops.map((x) => x.name))}'s page.`
  }

  const style = parseStyle(text)
  if (cheaper) return savingsText(t)
  if (style && has(/\b(make|switch|change|go|want|prefer)\b/i)) return `The trip is now planned at a ${style} level. ${money(await change({ type: 'update', patch: { style } }))}`
  if (has(/\b(flights?|fly)\b/i)) return flightsText(t)
  if (has(/\b(cost|budget|total|how much|spend|expens)/i)) return money(t)
  if (day != null) return showDay(t, day)
  if (has(/\b(itinerary|plan|schedule|summary|overview)\b/i) && !has(/tell me about/i)) return t.days.map((d) => `Day ${d.index + 1}, ${d.cityName}: ${list(d.activities.filter((a) => a.type === 'sight').map((a) => a.title)) || 'travel and rest'}`).join('\n')
  if (has(/\b(attractions?|sights?|things to do|what to (see|do)|suggest|recommend)\b/i)) {
    const at = t.stops[stop ?? 0], got = await nearby(at, 'sight', 8000, 40), on = new Set(placed.map((x) => x.id)), like = got.filter((p) => !on.has(p.id)).sort((a, b) => +t.config.interests.includes(b.category ?? '') - +t.config.interests.includes(a.category ?? ''))
    return like.length ? `Not on your trip yet, in ${at.name}:\n${bullets(like.slice(0, 7).map((p) => `${p.name}, ${p.category}`))}\nSay “add” and a name to include one.` : `Nothing else is mapped near ${at.name}.`
  }
  return (await answer(text, t)) ?? `I did not follow that. ${HELP_TRIP}`
}

/** What a change of dates or party makes out of date. Only what the traveller had actually entered is mentioned. */
function recheck(was: Trip, now: Trip) {
  const out: string[] = [], hotels = (t: Trip) => Object.values(t.selections.hotels ?? {})
  if (hotels(was).some((h) => h.total != null) && hotels(now).filter((h) => h.total != null).length < hotels(was).filter((h) => h.total != null).length) out.push(`${hotels(now).length ? 'Your hotels stay on the trip, but their' : 'Hotel'} prices were for the old plan, so check them again.`)
  if (was.journeys.some((j) => j.fare || j.flight) && now.journeys.some((j) => !j.fare && !j.flight)) out.push('The same goes for fares.')
  return out.length ? ` ${out.join(' ')}` : ''
}
function flightsText(t: Trip, first = '') {
  if (!t.journeys.length) return `${first ? `${first} ` : ''}${t.config.originCity || t.config.originAirport ? 'This trip needs no flights.' : 'Tell me which city you leave from, for example “we fly from Delhi”, and I will list the flights this trip needs.'}`
  return `${first ? `${first} ` : ''}This trip needs:\n${bullets(t.journeys.map((j) => `${j.title}, ${when(j.depart)}${j.return ? ` and ${when(j.return)}` : ''}: ${j.from ? `${j.from.iata} to ${j.to!.iata}, ${j.km.toLocaleString('en')} km. Live fares: ${j.links[0].url}` : j.note}`))}\nI have no fare feed. Enter the fares you find on the Flights page and the budget counts them.`
}

export const friendly = (e: unknown) => { if (e instanceof AppError) return e.message; throw e }
