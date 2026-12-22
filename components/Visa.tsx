'use client'
import { useState } from 'react'
import { useApi } from '@/lib/client'
export default function Visa({ destination, url, countries }: { destination: string; url?: string; countries: [string, string][] }) {
  const prefs = useApi('/api/preferences')
  const [pick, setPick] = useState('')
  const nat = pick || prefs.data?.nationality || ''
  const name = countries.find((c) => c[0] === nat)?.[1]
  const q = `${destination} visa requirements ${name ?? ''} passport official government site`
  return (
    <div className="space-y-4">
      <label className="field max-w-xs">Your passport<select className="input" value={nat} onChange={(e) => setPick(e.target.value)}><option value="">Choose a nationality</option>{countries.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label>
      <p className="max-w-[65ch]">Entry rules depend on your passport and change without notice, so Voyara does not state them. {name ? `Check what ${destination} asks of ${name} passport holders for your exact travel dates` : 'Check them for your exact travel dates'} at the official source{url ? '' : ', starting from a search for the government site'}.</p>
      <a className="btn btn-quiet" target="_blank" rel="noreferrer" href={url ?? `https://www.google.com/search?q=${encodeURIComponent(q)}`}>{url ? `Official ${destination} entry site` : 'Find the official site'}</a>
    </div>
  )
}
