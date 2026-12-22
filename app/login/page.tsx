'use client'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useState } from 'react'
import { Photo } from '@/components/PageHead'
import { Notice } from '@/components/ui'
import { api } from '@/lib/client'
import { shot } from '@/lib/photos'
const side = shot('seychelles')
function Form() {
  const router = useRouter()
  const [isNew, setNew] = useState(!!useSearchParams().get('new'))
  const [s, set] = useState<{ busy?: boolean; error?: Error }>({})
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); set({ busy: true })
    const f = Object.fromEntries(new FormData(e.currentTarget))
    try { await api('/api/auth', { action: isNew ? 'register' : 'login', ...f }); router.push('/trips') } catch (err) { set({ error: err as Error }) }
  }
  return <div className="page grid items-center gap-14 md:grid-cols-2"><div className="w-full max-w-md"><h1 className="text-[clamp(3rem,5vw,4.4rem)]!">{isNew ? 'Create account' : 'Sign in'}</h1><p className="mt-3 text-mist">{isNew ? 'Trips you already started here come with you.' : 'Pick up your trips where you left them.'}</p>
    <form className="mt-8 space-y-4" onSubmit={submit}>{isNew && <label className="field">Name<input className="input" name="name" required maxLength={80} autoComplete="name" /></label>}<label className="field">Email<input className="input" type="email" name="email" required autoComplete="email" /></label><label className="field">Password<input className="input" type="password" name="password" required minLength={isNew ? 10 : 1} autoComplete={isNew ? 'new-password' : 'current-password'} />{isNew && 'At least 10 characters'}</label>{s.error && <Notice error={s.error} />}<button className="btn w-full" disabled={s.busy}>{isNew ? 'Create account' : 'Sign in'}</button></form>
    <button className="link mt-6" onClick={() => { setNew(!isNew); set({}) }}>{isNew ? 'I already have an account' : 'Create an account instead'}</button></div>{side && <Photo s={side} crop="aspect-4/5 max-h-[36rem]" className="max-md:hidden" />}</div>
}
export default function Page() { return <Suspense><Form /></Suspense> }
