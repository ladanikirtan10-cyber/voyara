'use client'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useState } from 'react'
import { Photo } from '@/components/PageHead'
import RecoveryCode from '@/components/RecoveryCode'
import { Notice } from '@/components/ui'
import { api } from '@/lib/client'
import { shot } from '@/lib/photos'
const side = shot('seychelles')
function Form() {
  const router = useRouter()
  const [mode, setMode] = useState<'login' | 'register' | 'recover'>(useSearchParams().get('new') ? 'register' : 'login')
  const [code, setCode] = useState('')
  const isNew = mode === 'register', lost = mode === 'recover'
  const to = (m: typeof mode) => { setMode(m); set({}) }
  const [s, set] = useState<{ busy?: boolean; error?: Error }>({})
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); set({ busy: true })
    const f = Object.fromEntries(new FormData(e.currentTarget))
    try { const r = await api('/api/auth', { action: mode, ...f }); if (r.code) { setCode(r.code); set({}) } else router.push('/trips') } catch (err) { set({ error: err as Error }) }
  }
  if (code) return <div className="page max-w-2xl!"><h1 className="mb-8 text-[clamp(2.6rem,5vw,4rem)]!">{lost ? 'You are back in' : 'Account created'}</h1><RecoveryCode code={code} onDone={() => router.push('/trips')} /></div>
  return <div className="page grid items-center gap-14 md:grid-cols-2"><div className="w-full max-w-md"><h1 className="text-[clamp(3rem,5vw,4.4rem)]!">{isNew ? 'Create account' : lost ? 'Set a new password' : 'Sign in'}</h1><p className="mt-3 text-mist">{isNew ? 'Trips you already started here come with you.' : lost ? 'Use the recovery code you saved when you created the account.' : 'Pick up your trips where you left them.'}</p>
    <form className="mt-8 space-y-4" onSubmit={submit}>{isNew && <label className="field">Name<input className="input" name="name" required maxLength={80} autoComplete="name" /></label>}<label className="field">Email<input className="input" type="email" name="email" required autoComplete="email" /></label>{lost && <label className="field">Recovery code<input className="input num" name="code" required autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="XXXXX-XXXXX-XXXXX-XXXXX" /></label>}<label className="field">{lost ? 'New password' : 'Password'}<input className="input" type="password" name="password" required minLength={mode === 'login' ? 1 : 10} autoComplete={mode !== 'login' ? 'new-password' : 'current-password'} />{mode !== 'login' && 'At least 10 characters'}</label>{s.error && <Notice error={s.error} />}<button className="btn w-full" disabled={s.busy}>{isNew ? 'Create account' : lost ? 'Set password and sign in' : 'Sign in'}</button></form>
    <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2"><button className="link" onClick={() => to(mode === 'login' ? 'register' : 'login')}>{isNew ? 'I already have an account' : lost ? 'Back to sign in' : 'Create an account instead'}</button>{mode === 'login' && <button className="link" onClick={() => to('recover')}>I forgot my password</button>}</div></div>{side && <Photo s={side} crop="aspect-4/5 max-h-[36rem]" className="max-md:hidden" />}</div>
}
export default function Page() { return <Suspense><Form /></Suspense> }
