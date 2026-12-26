import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth.js'
import { useToast } from '../components/ToastContext.js'
import Icon from '../components/Icon.jsx'

function AuthPreview({ mode }) {
  const [challenge, setChallenge] = useState(false)
  const isSignup = mode === 'signup'
  const [form, setForm] = useState({ name: '', email: '', password: '', confirmPassword: '' })
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const { authError, login, signup } = useAuth()
  const notify = useToast()
  const location = useLocation()
  const navigate = useNavigate()

  const update = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
    setError('')
  }

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    if (isSignup && form.password !== form.confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setIsSubmitting(true)
    try {
      if (isSignup) {
        await signup({
          name: form.name,
          email: form.email,
          password: form.password,
          confirm_password: form.confirmPassword,
        })
        notify('Your account has been created. Sign in to continue.')
        navigate('/login', { replace: true })
      } else {
        await login({ email: form.email, password: form.password, ...(challenge ? { code: form.code } : {}) })
        const from = location.state?.from
        const destination = from ? `${from.pathname}${from.search || ''}${from.hash || ''}` : '/'
        navigate(destination, { replace: true })
      }
    } catch (requestError) {
      if (requestError.status === 428) setChallenge(true)
      setError(requestError.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-brand-panel">
        <Link className="auth-brand" to="/login"><span className="brand-mark">C</span>CollabSpace</Link>
        <div className="auth-brand-content">
          <span className="auth-kicker"><Icon name="spark" size={16} /> Better work, together</span>
          <h1>Make room for your best team work.</h1>
          <p>Projects, tasks, and team conversations—organized in a shared workspace.</p>
        </div>
        <span className="auth-panel-caption">A collaboration space for teams building what's next.</span>
      </section>
      <section className="auth-form-panel">
        <Link to={isSignup ? '/login' : '/signup'} className="auth-back-link">
          <Icon name="arrowRight" size={15} /> {isSignup ? 'Back to sign in' : 'Create an account'}
        </Link>
        <div className="auth-form-card">
          <p className="eyebrow">Account access</p>
          <h2>{isSignup ? 'Create your account' : 'Welcome back'}</h2>
          <p className="auth-description">
            {isSignup ? 'Get your team set up in a shared workspace.' : 'Sign in to continue to your workspace.'}
          </p>
          {authError && !error && <div className="notice-banner auth-notice" role="status">{authError}</div>}
          {error && <div className="auth-error" id="auth-error" role="alert">{error}</div>}
          <form className="form-stack" onSubmit={submit}>
            {isSignup && (
              <label className="field">
                <span>Full name</span>
                <input
                  type="text"
                  name="name"
                  value={form.name}
                  onChange={update}
                  autoComplete="name"
                  required
                  maxLength="120"
                  placeholder="Your name"
                />
              </label>
            )}
            <label className="field">
              <span>Email address</span>
              <input
                type="email"
                name="email"
                value={form.email}
                onChange={update}
                autoComplete="email"
                required
                maxLength="255"
                placeholder="you@company.com"
              />
            </label>
            <label className="field">
              <span>Password {isSignup && <small>At least 12 characters</small>}</span>
              <input
                type="password"
                name="password"
                value={form.password}
                onChange={update}
                autoComplete={isSignup ? 'new-password' : 'current-password'}
                required
                minLength={isSignup ? 12 : 1}
                maxLength="128"
                placeholder="Enter your password"
              />
            </label>
            {isSignup && (
              <label className="field">
                <span>Confirm password</span>
                <input
                  type="password"
                  name="confirmPassword"
                  value={form.confirmPassword}
                  onChange={update}
                  autoComplete="new-password"
                  required
                  minLength="12"
                  maxLength="128"
                  placeholder="Enter your password again"
                />
              </label>
            )}
            {!isSignup && challenge && <label className="field">Email code
              <input name="code" autoComplete="one-time-code" required value={form.code || ''} onChange={update} />
            </label>}
            {!isSignup && <Link className="text-link" to="/recover">Forgot password?</Link>}
            <button type="submit" className="button button-primary auth-submit" disabled={isSubmitting}>
              {isSubmitting ? 'Please wait…' : isSignup ? 'Create account' : 'Sign in'}
            </button>
          </form>
          <p className="auth-switch">
            {isSignup ? 'Already have an account?' : 'New to CollabSpace?'}{' '}
            <Link to={isSignup ? '/login' : '/signup'}>{isSignup ? 'Sign in' : 'Create an account'}</Link>
          </p>
        </div>
        <p className="auth-footer">CollabSpace · Secure account access</p>
      </section>
    </main>
  )
}

export default AuthPreview
