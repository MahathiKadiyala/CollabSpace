import { useEffect, useState } from 'react'
import { useAuth } from '../auth/useAuth.js'
import { PageTitle } from '../components/PageStates.jsx'
import { account } from '../utils/api.js'
import { formatLocalDateTime } from '../utils/datetime.js'

export default function Settings() {
  const { user } = useAuth()
  const [info, setInfo] = useState(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    account().then(setInfo).catch((err) => setMessage(err.message))
  }, [])
  const submit = (action, success, extra = {}) => async (event) => {
    event.preventDefault()
    const form = event.currentTarget
    setBusy(true)
    setMessage('')
    try {
      await account('/' + action, { ...Object.fromEntries(new FormData(form)), ...extra })
      form.reset()
      setInfo(await account())
      setMessage(success)
    } catch (err) {
      setMessage(err.message)
    } finally {
      setBusy(false)
    }
  }
  const password = <label className="field">Current password<input type="password" name="current" autoComplete="current-password" required /></label>
  return <div className="page-content">
    <PageTitle eyebrow="Preferences" title="Account security" description={user.email} />
    {message && <div className="surface security-box" role="status">{message}</div>}
    {info && <div className="report-layout">
      <section className="surface security-box">
        <h2>Change password</h2>
        <p>Use at least 12 characters. Other sessions will be signed out.</p>
        <form className="form-stack" onSubmit={submit('password', 'Password changed.')}>
          {password}
          <label className="field">New password<input type="password" name="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
          <button className="button button-primary" disabled={busy}>Update password</button>
        </form>
      </section>
      <section className="surface security-box">
        <h2>Two-step sign-in</h2>
        <p>{info.verified ? 'Verified email' : 'Email not verified'} / {info.two_step ? 'Enabled' : 'Disabled'}</p>
        {!info.mail && <p>Email codes require a configured mail server.</p>}
        {info.mail && !info.verified && <>
          <form onSubmit={submit('verification', 'Check your email for a verification code.')}>
            <button className="button button-secondary" disabled={busy}>Send verification code</button>
          </form>
          <form className="form-stack" onSubmit={submit('verify', 'Email verified.')}>
            <label className="field">Email code<input name="code" required autoComplete="one-time-code" /></label>
            <button className="button button-primary" disabled={busy}>Verify email</button>
          </form>
        </>}
        {info.verified && (info.mail || info.two_step) && <form className="form-stack"
          onSubmit={submit('two-step', 'Sign-in settings updated. Other sessions signed out.', { enabled: !info.two_step })}>
          {password}
          <button className="button button-secondary" disabled={busy}>{info.two_step ? 'Disable' : 'Enable'} email codes</button>
        </form>}
      </section>
      <section className="surface security-box">
        <h2>Active sessions ({info.sessions.length})</h2>
        {info.sessions.map((item, i) => <p key={i}><strong>{item.current ? 'This session' : 'Other session'}</strong> / Signed in {formatLocalDateTime(item.created)}</p>)}
        <form onSubmit={submit('revoke', 'Other sessions signed out.')}>
          <button className="button button-secondary" disabled={busy || info.sessions.length < 2}>Sign out other sessions</button>
        </form>
      </section>
    </div>}
  </div>
}
