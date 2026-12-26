import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider } from './AuthContext.jsx'
import { useAuth } from './useAuth.js'
import { PublicOnlyRoute, RequireAuth } from './RouteGuards.jsx'
import { ToastProvider } from '../components/ToastProvider.jsx'
import AuthPreview from '../pages/AuthPreview.jsx'
import {
  getCsrfToken,
  getCurrentUser,
  login,
  signup,
} from '../utils/api.js'

vi.mock('../utils/api.js', () => ({
  clearCsrfToken: vi.fn(),
  getCsrfToken: vi.fn(),
  getCurrentUser: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  refreshAuthSession: vi.fn(),
  signup: vi.fn(),
}))

function ProtectedPage() {
  const { user } = useAuth()
  const location = useLocation()
  return (
    <>
      <h1>Private projects for {user.name}</h1>
      <p data-testid="protected-location">{location.pathname}{location.search}{location.hash}</p>
    </>
  )
}

function renderRoutes(initialEntry) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[initialEntry]}>
        <AuthProvider>
          <Routes>
            <Route element={<RequireAuth />}>
              <Route path="/projects" element={<ProtectedPage />} />
            </Route>
            <Route
              path="/login"
              element={<PublicOnlyRoute><AuthPreview mode="login" /></PublicOnlyRoute>}
            />
            <Route
              path="/signup"
              element={<PublicOnlyRoute><AuthPreview mode="signup" /></PublicOnlyRoute>}
            />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </ToastProvider>,
  )
}

describe('authentication routes', () => {
  afterEach(() => cleanup())

  beforeEach(() => {
    vi.clearAllMocks()
    getCsrfToken.mockResolvedValue('csrf-test-token')
    getCurrentUser.mockRejectedValue(Object.assign(new Error('Authentication required'), { status: 401 }))
  })

  it('redirects an unauthenticated visitor from a protected project route to login', async () => {
    renderRoutes('/projects')

    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeTruthy()
  })

  it('signs in and returns the user to the protected route', async () => {
    const user = userEvent.setup()
    login.mockResolvedValue({
      user: { id: 8, name: 'Morgan Chen', email: 'morgan@example.com' },
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    })
    renderRoutes('/projects?section=activity#latest')

    await screen.findByRole('heading', { name: 'Welcome back' })
    await user.type(screen.getByLabelText('Email address'), 'morgan@example.com')
    await user.type(screen.getByLabelText('Password'), 'secure-password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('heading', { name: 'Private projects for Morgan Chen' })).toBeTruthy()
    expect(screen.getByTestId('protected-location').textContent).toBe('/projects?section=activity#latest')
    expect(login).toHaveBeenCalledWith({ email: 'morgan@example.com', password: 'secure-password' })
  })

  it('completes a second sign-in step without losing the original destination', async () => {
    const user = userEvent.setup()
    login.mockRejectedValueOnce(Object.assign(new Error('Enter code'), { status: 428 }))
      .mockResolvedValueOnce({
        user: { id: 8, name: 'Morgan Chen', email: 'morgan@example.com' },
        expires_at: new Date(Date.now() + 86400000).toISOString(),
      })
    renderRoutes('/projects?section=tasks')
    await user.type(await screen.findByLabelText('Email address'), 'morgan@example.com')
    await user.type(screen.getByLabelText('Password'), 'secure-password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await user.type(await screen.findByLabelText('Email code'), 'sample12345')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect((await screen.findByTestId('protected-location')).textContent).toBe('/projects?section=tasks')
    expect(login).toHaveBeenLastCalledWith(expect.objectContaining({ code: 'sample12345' }))
  })

  it('submits registration fields and directs the new account to login', async () => {
    const user = userEvent.setup()
    signup.mockResolvedValue({ id: 9, name: 'Avery Park', email: 'avery@example.com' })
    renderRoutes('/signup')

    await user.type(await screen.findByLabelText('Full name'), 'Avery Park')
    await user.type(screen.getByLabelText('Email address'), 'avery@example.com')
    await user.type(screen.getByLabelText('Password At least 12 characters'), 'correct-horse-battery')
    await user.type(screen.getByLabelText('Confirm password'), 'correct-horse-battery')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    await waitFor(() => expect(signup).toHaveBeenCalledWith({
      name: 'Avery Park',
      email: 'avery@example.com',
      password: 'correct-horse-battery',
      confirm_password: 'correct-horse-battery',
    }))
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeTruthy()
  })
})
