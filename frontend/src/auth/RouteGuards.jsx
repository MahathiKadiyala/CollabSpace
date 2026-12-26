import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './useAuth.js'

function AuthenticationLoading() {
  return (
    <main className="auth-loading" role="status" aria-live="polite">
      Checking your session…
    </main>
  )
}

export function RequireAuth() {
  const { user, isLoading } = useAuth()
  const location = useLocation()

  if (isLoading) return <AuthenticationLoading />
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />
  return <Outlet />
}

export function PublicOnlyRoute({ children }) {
  const { user, isLoading } = useAuth()
  const location = useLocation()
  const from = location.state?.from

  if (isLoading) return <AuthenticationLoading />
  if (user) {
    const destination = from ? `${from.pathname}${from.search}${from.hash}` : '/'
    return <Navigate to={destination} replace />
  }
  return children
}
