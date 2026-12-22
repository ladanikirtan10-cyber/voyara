'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api, CURRENCIES, useApi } from '@/lib/client'
import Account from './Account'
import { FOODS, INTERESTS, PACES, STYLES } from './PlanForm'
import { Choices, Loading, Notice } from './ui'
export default function Profile({ countries }: { countries: [string, string][] }) {
  const router = useRouter()
  const auth = useApi('/api/auth'), prefs = useApi('/api/preferences')
  const [p, setP] = useState<any>(null)
  const [s, set] = useState<{ msg?: string; error?: Error }>({})
  useEffect(() => { if (prefs.data) setP(prefs.data) }, [prefs.data])
  const up = (x: object) => { setP({ ...p, ...x }); set({}) }
  if (prefs.error) return <div className="page"><Notice error={prefs.error} retry={prefs.reload} /></div>
  if (!p) return <div className="page"><Loading /></div>
  return (
    <div className="page max-w-3xl!"><h1>{auth.data?.user ? auth.data.user.name : 'Preferences'}</h1>
      <p className="mt-3 text-mist">{auth.data?.user ? <>{auth.data.user.email}. <button className="link" onClick={() => api('/api/auth', { action: 'logout' }).then(() => router.push('/'))}>Sign out</button></> : <>You are browsing as a guest. <Link className="link" href="/login?new=1">Create an account</Link> to keep these.</>}</p>
      <form className="mt-10 space-y-7" onSubmit={async (e) => { e.preventDefault(); try { await api('/api/preferences', p); set({ msg: 'Preferences saved.' }) } catch (error) { set({ error: error as Error }) } }}>
        <div className="grid gap-4 sm:grid-cols-3"><label className="field">Passport<select className="input" value={p.nationality ?? ''} onChange={(e) => up({ nationality: e.target.value || undefined })}><option value="">Not set</option>{countries.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label><label className="field">Currency<select className="input" value={p.currency ?? 'USD'} onChange={(e) => up({ currency: e.target.value })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label><label className="field">Home city<input className="input" maxLength={80} value={p.homeCity ?? ''} onChange={(e) => up({ homeCity: e.target.value || undefined })} /></label></div>
        <Choices label="Stay and dining level" options={STYLES} value={p.style ?? 'premium'} onChange={(style) => up({ style })} />
        <Choices label="Pace" options={PACES} value={p.pace ?? 'balanced'} onChange={(pace) => up({ pace })} />
        <Choices label="Food" options={FOODS} value={p.food ?? 'any'} onChange={(food) => up({ food })} />
        <Choices label="Interests" options={INTERESTS} value={p.interests ?? []} onChange={(v) => up({ interests: (p.interests ?? []).includes(v) ? p.interests.filter((x: string) => x !== v) : [...(p.interests ?? []), v] })} />
        <button className="btn">Save preferences</button>{s.msg && <p role="status">{s.msg}</p>}{s.error && <Notice error={s.error} />}
      </form>
      {auth.data?.user && <Account />}</div>
  )
}
