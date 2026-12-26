import { useCallback, useEffect, useMemo, useState } from 'react'
import { AuthContext } from './AuthContext.js'
import {
  clearCsrfToken,
  getCsrfToken,
  getCurrentUser,
  login as loginRequest,
  logout as logoutRequest,
  refreshAuthSession,
  signup as signupRequest,
} from '../utils/api.js'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [expiresAt, setExpiresAt] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [authError, setAuthError] = useState('')

  const applySession = useCallback((session) => {
    setUser(session.user)
    setExpiresAt(session.expires_at)
    setAuthError('')
  }, [])

  useEffect(() => {
    let active = true
    const initialize = async () => {
      try {
        await getCsrfToken()
        const session = await getCurrentUser()
        if (active) applySession(session)
      } catch (error) {
        if (active && error.status !== 401) setAuthError(error.message)
      } finally {
        if (active) setIsLoading(false)
      }
    }

    const onExpired = () => {
      setUser(null)
      setExpiresAt(null)
      setAuthError('Your session expired. Please sign in again.')
    }

    window.addEventListener('collabspace:auth-expired', onExpired)
    initialize()
    return () => {
      active = false
      window.removeEventListener('collabspace:auth-expired', onExpired)
    }
  }, [applySession])

  useEffect(() => {
    if (!user || !expiresAt) return undefined

    const refreshAt = Date.parse(expiresAt) - Date.now() - 24 * 60 * 60 * 1000
    const timeout = window.setTimeout(async () => {
      try {
        applySession(await refreshAuthSession())
      } catch (error) {
        if (error.status === 401) {
          setUser(null)
          setExpiresAt(null)
          setAuthError('Your session expired. Please sign in again.')
        } else {
          setAuthError(error.message)
        }
      }
    }, Math.max(refreshAt, 1000))

    return () => window.clearTimeout(timeout)
  }, [applySession, expiresAt, user])

  const login = useCallback(async (credentials) => {
    const session = await loginRequest(credentials)
    applySession(session)
    return session.user
  }, [applySession])

  const signup = useCallback((details) => signupRequest(details), [])

  const logout = useCallback(async () => {
    await logoutRequest()
    setUser(null)
    setExpiresAt(null)
    setAuthError('')
    clearCsrfToken()
  }, [])

  const value = useMemo(() => ({
    user,
    isLoading,
    authError,
    login,
    signup,
    logout,
  }), [authError, isLoading, login, logout, signup, user])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
