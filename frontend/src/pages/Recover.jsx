import { useState } from 'react'
import { Link } from 'react-router-dom'
import { account } from '../utils/api.js'

export default function Recover() {
  const [step, setStep] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    setError('')
    setBusy(true)
    try {
      await account(step ? '/reset' : '/forgot', data)
      setStep(step + 1)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return <main className="surface security-box recovery">
    <p className="eyebrow">CollabSpace</p>
    <h1>{step === 2 ? 'Password updated' : 'Reset password'}</h1>
    {step < 2 && <form onSubmit={submit} className="form-stack">
      <label className="field">Email address<input required name="email" type="email" readOnly={step === 1} /></label>
      {step === 1 && <>
        <p>If your account exists, check your inbox for a code. It expires after 10 minutes.</p>
        <label className="field">Email code<input name="code" autoComplete="one-time-code" required /></label>
        <label className="field">New password<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} /></label>
      </>}
      {error && <p role="alert">{error}</p>}
      <button className="button button-primary" disabled={busy}>{step ? 'Reset password' : 'Send recovery code'}</button>
    </form>}
    <Link className="text-link" to="/login">Back to sign in</Link>
  </main>
}
