'use client'
import { useEffect, useRef, useState } from 'react'
import { api, useApi } from '@/lib/client'
import { Loading, Notice } from './ui'

const linked = (t: string) => t.split(/(https:\/\/[^\s)]*[^\s).,])/).map((x, i) => (i % 2 ? <a key={i} className="link" href={x} target="_blank" rel="noreferrer">{new URL(x).hostname.replace(/^www\./, '')}</a> : x))
const IDEAS = ['Make day 2 less hectic', 'Find a better hotel', 'Add another day', 'Where can I save money?']
export default function Chat({ tripId, onChange }: { tripId?: string; onChange?: (tripId?: string) => void }) {
  const first = useApi<{ model: boolean; messages: { role: string; content: string }[] }>(`/api/assistant${tripId ? `?tripId=${tripId}` : ''}`)
  const [log, setLog] = useState<{ role: string; content: string }[]>([])
  const [text, setText] = useState('')
  const [s, set] = useState<{ busy?: boolean; error?: Error }>({})
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { if (first.data) setLog(first.data.messages) }, [first.data])
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }) }, [log, s.busy])
  const send = async (message: string) => {
    if (!message.trim()) return
    setLog((l) => [...l, { role: 'user', content: message }]); setText(''); set({ busy: true })
    try { const r = await api('/api/assistant', { message, tripId }); setLog((l) => [...l, { role: 'assistant', content: r.reply }]); set({}); if (r.changed) onChange?.(r.tripId) } catch (e) { set({ error: e as Error }); setText(message); setLog((l) => l.slice(0, -1)) }
  }
  if (first.loading && !first.data) return <Loading />
  if (first.error) return <Notice error={first.error} retry={first.reload} />
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto py-3" aria-live="polite">
        {!log.length && <div className="space-y-1"><p className="text-mist">{tripId ? 'Ask for any change to this trip.' : 'Ask about a destination, or describe a trip to start one: where, when, how long and who is coming.'}</p>{!first.data?.model && <p className="text-sm text-mist">This is the built-in companion. It handles trip requests and place questions, not open conversation.</p>}{tripId && IDEAS.map((i) => <button key={i} className="link block py-1" onClick={() => setText(i)}>{i}</button>)}</div>}
        {log.map((m, i) => <div key={i} className={m.role === 'user' ? 'ml-10 rounded-md bg-raised px-4 py-2.5' : 'mr-4 whitespace-pre-line wrap-anywhere'}>{m.role === 'user' ? m.content : linked(m.content)}</div>)}
        {s.busy && <Loading>Working on your trip</Loading>}
        {s.error && <Notice error={s.error} />}
        <div ref={end} />
      </div>
      <form className="flex gap-2 pt-3" onSubmit={(e) => { e.preventDefault(); send(text) }}><input className="input" aria-label="Message" maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Message the companion" /><button className="btn" disabled={s.busy || !text.trim()}>Send</button></form>
    </div>
  )
}
