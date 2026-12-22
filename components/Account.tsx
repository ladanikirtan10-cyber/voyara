'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { api } from '@/lib/client'
import RecoveryCode from './RecoveryCode'
import { Notice } from './ui'

const JOBS = {
  password: { open: 'Change password', go: 'Change password', about: 'Your other devices are signed out.' },
  code: { open: 'New recovery code', go: 'Create code', about: 'The code you have now stops working.' },
  delete: { open: 'Delete account', go: 'Delete account for good', about: 'Your trips, saved places and messages are deleted with it. This cannot be undone.' },
} as const
type Job = keyof typeof JOBS

export default function Account() {
  const router = useRouter()
  const [job, setJob] = useState<Job | null>(null)
  const [s, set] = useState<{ busy?: boolean; msg?: string; code?: string; error?: Error }>({})
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); set({ busy: true })
    try {
      const r = await api('/api/auth', { action: job, ...Object.fromEntries(new FormData(e.currentTarget)) })
      if (job === 'delete') { router.push('/'); return }
      set(job === 'code' ? { code: r.code } : { msg: 'Password changed.' }); setJob(null)
    } catch (error) { set({ error: error as Error }) }
  }
  return (
    <section className="mt-16 border-t border-line pt-10"><h2>Account</h2>
      {s.code ? <div className="mt-6"><RecoveryCode code={s.code} onDone={() => set({})} /></div> : <>
        <div className="mt-5 flex flex-wrap gap-2">{(Object.keys(JOBS) as Job[]).map((k) => <button key={k} className="choice" aria-expanded={job === k} aria-pressed={job === k} onClick={() => { setJob(job === k ? null : k); set({}) }}>{JOBS[k].open}</button>)}</div>
        {job && <form key={job} className="mt-6 max-w-md space-y-4" onSubmit={submit}><p className="text-mist">{JOBS[job].about}</p>
          <label className="field">Current password<input className="input" type="password" name="password" required autoComplete="current-password" /></label>
          {job === 'password' && <label className="field">New password<input className="input" type="password" name="next" required minLength={10} autoComplete="new-password" />At least 10 characters</label>}
          <button className={`btn ${job === 'delete' ? 'bg-coral!' : ''}`} disabled={s.busy}>{JOBS[job].go}</button></form>}
        <div className="mt-4">{s.msg && <p role="status">{s.msg}</p>}{s.error && <Notice error={s.error} />}</div></>}
    </section>
  )
}
