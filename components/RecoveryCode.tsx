'use client'
import { useState } from 'react'

/** The code is the only way back into an account without its password, so it stays until the traveller says it is saved. */
export default function RecoveryCode({ code, onDone }: { code: string; onDone: () => void }) {
  const [copied, setCopied] = useState(false)
  return (
    <section className="rounded-[20px] bg-ivory p-6 md:p-8" aria-labelledby="code-title">
      <h2 id="code-title">Save your recovery code</h2>
      <p className="mt-2 text-mist">If you forget your password, this code lets you set a new one. Voyara sends no email and cannot show the code again.</p>
      <p className="num my-6 select-all text-2xl font-semibold tracking-wide wrap-anywhere">{code}</p>
      <div className="flex flex-wrap gap-3">
        <button className="btn btn-quiet" onClick={() => navigator.clipboard?.writeText(code).then(() => setCopied(true), () => {})}>{copied ? 'Copied' : 'Copy code'}</button>
        <button className="btn" onClick={onDone}>I have saved it</button>
      </div>
    </section>
  )
}
