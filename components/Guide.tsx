'use client'
import { useEffect, useState } from 'react'
import { completeGuide } from '@/lib/about'
import { day, useApi } from '@/lib/client'
import { Icon } from './Icon'
import { Loading, Notice } from './ui'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const wx = (c: number) => (c === 0 ? 'Clear' : c <= 2 ? 'Partly cloudy' : c === 3 ? 'Overcast' : c <= 48 ? 'Fog' : c <= 57 ? 'Drizzle' : c <= 67 ? 'Rain' : c <= 77 ? 'Snow' : c <= 82 ? 'Showers' : c <= 86 ? 'Snow showers' : 'Thunderstorms')

export function Weather({ lat, lng, place }: { lat: number; lng: number; place: string }) {
  const { data, error, loading, reload } = useApi(`/api/weather?lat=${lat}&lng=${lng}`)
  if (loading) return <Loading>Checking the weather</Loading>
  if (error) return <Notice error={error} retry={reload} />
  const f = data.forecast?.value, s = data.season?.value
  return (
    <div className="grid gap-6">
      {f && <div><p className="font-place text-2xl leading-snug">Now {Math.round(f.now.temp)}° in {place}. {wx(f.now.code)}.</p>
        <ul className="mt-3 grid grid-cols-4 gap-x-3 gap-y-4 sm:grid-cols-7">{f.days.map((d: any) => <li key={d.date} className="num text-sm"><span className="text-mist">{day(d.date, { weekday: 'short', day: 'numeric' })}</span><br /><b>{Math.round(d.max)}°</b> <span className="text-mist">{Math.round(d.min)}°</span><br />{wx(d.code)}{d.rain != null && <span className="block text-mist">{d.rain}% rain</span>}</li>)}</ul></div>}
      {s && <p>Most comfortable months: <b>{s.best.map((m: number) => MONTHS[m - 1]).join(', ')}</b>. <span className="text-mist">Based on three years of daily highs and rainfall in {place}, scored by closeness to 24° and dryness.</span></p>}
      <p className="text-sm text-mist">Weather data by <a className="link" href="https://open-meteo.com/" rel="noreferrer" target="_blank">Open-Meteo</a> (CC BY 4.0){data.forecast && `, fetched ${day(data.forecast.fetchedAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} UTC`}</p>
    </div>
  )
}

const PICK: [string, string[]][] = [['Culture and customs', ['Respect', 'Culture', 'Understand', 'Learn']], ['Food', ['Eat', 'Cuisine']], ['Shopping', ['Buy', 'Shopping']], ['Getting around', ['Get around', 'Transport', 'Transportation']], ['Staying safe', ['Stay safe', 'Safety', 'Stay healthy']], ['Language', ['Talk']]]
const clip = (s: string, n: number) => (s.length <= n ? s : s.slice(0, s.lastIndexOf('.', n) + 1 || n))

export function Guide({ type, id, compact, picture = true }: { type: 'country' | 'city' | 'destination'; id: string; compact?: boolean; picture?: boolean }) {
  const { data: got, error, loading: asking, reload } = useApi(`/api/destination?type=${type}&id=${id}`)
  const [data, setData] = useState<any>()
  useEffect(() => { let live = true; setData(undefined); if (got) got.failed?.length ? completeGuide(got).then((x) => live && setData(x)) : setData(got); return () => { live = false } }, [got])
  const loading = asking || (!!got && !data)
  if (loading) return <Loading>Opening the guide</Loading>
  if (error) return <Notice error={error} retry={reload} />
  if (!data) return null
  const arts = [data.guide, data.wikipedia].filter(Boolean)
  const intro = data.wikipedia ?? data.guide
  if (!intro) return got?.failed?.length ? <Notice error={new Error('Wikipedia and Wikivoyage are not answering right now.')} retry={reload} /> : <p className="text-mist">No guide article exists for this place yet.</p>
  const found = PICK.flatMap(([label, keys]) => { for (const a of arts) for (const k of keys) if (a.sections[k]) return [{ label, text: a.sections[k] as string, a }]; return [] })
  return (
    <div>
      {!compact && picture && intro.image && <img src={intro.image} onError={(e) => { e.currentTarget.hidden = true }} alt={intro.title} className="mb-8 max-h-[30rem] w-full rounded-[20px] object-cover" />}
      <p className={`prose-text ${compact ? '' : 'text-lg'}`}>{clip(intro.intro, compact ? 500 : 1100)}</p>
      <div className="mt-6 border-t border-line">{found.map((s) => <details key={s.label} className="group border-b border-line"><summary className="flex list-none items-center justify-between py-3.5 font-place text-xl">{s.label}<Icon name="plus" className="size-4.5 text-ocean transition-transform group-open:rotate-45" /></summary><p className="prose-text pb-4">{clip(s.text, 1500)}</p><p className="pb-5 text-sm"><a className="link" href={s.a.url} target="_blank" rel="noreferrer">Continue on {s.a.source}</a></p></details>)}</div>
      <p className="mt-4 text-sm text-mist">Text from {arts.map((a, i) => <span key={a.url}>{i > 0 && ' and '}<a className="link" href={a.url} target="_blank" rel="noreferrer">{a.source}</a></span>)}. Community-written, so confirm safety and entry rules with official sources.</p>
    </div>
  )
}
