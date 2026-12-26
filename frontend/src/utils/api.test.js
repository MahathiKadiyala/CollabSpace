import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearCsrfToken, getCurrentUser, getProjects, inviteProjectUser, login } from './api.js'

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('API authentication expiry handling', () => {
  beforeEach(() => {
    clearCsrfToken()
    vi.stubGlobal('fetch', vi.fn())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    clearCsrfToken()
  })

  it('does not report an expired session during an unauthenticated current-user bootstrap', async () => {
    const expired = vi.fn()
    window.addEventListener('collabspace:auth-expired', expired)
    fetch
      .mockResolvedValueOnce(jsonResponse(401, { detail: 'Authentication required' }))
      .mockResolvedValueOnce(jsonResponse(200, { csrf_token: 'csrf-token' }))
      .mockResolvedValueOnce(jsonResponse(401, { detail: 'Authentication required' }))

    await expect(getCurrentUser()).rejects.toMatchObject({ status: 401 })
    expect(expired).not.toHaveBeenCalled()
    window.removeEventListener('collabspace:auth-expired', expired)
  })

  it('reports an expired session when a protected API request cannot refresh', async () => {
    const expired = vi.fn()
    window.addEventListener('collabspace:auth-expired', expired)
    fetch
      .mockResolvedValueOnce(jsonResponse(401, { detail: 'Authentication required' }))
      .mockResolvedValueOnce(jsonResponse(200, { csrf_token: 'csrf-token' }))
      .mockResolvedValueOnce(jsonResponse(401, { detail: 'Authentication required' }))

    await expect(getProjects()).rejects.toMatchObject({ status: 401 })
    expect(expired).toHaveBeenCalledOnce()
    window.removeEventListener('collabspace:auth-expired', expired)
  })

  it('uses a friendly message instead of exposing a server error response', async () => {
    fetch.mockResolvedValueOnce(jsonResponse(500, { detail: 'psycopg SQLAlchemy traceback' }))

    await expect(getProjects()).rejects.toMatchObject({
      status: 500,
      message: 'Something went wrong on our end. Please try again.',
    })
  })

  it('uses a friendly connection message when the backend cannot be reached', async () => {
    fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'))

    await expect(getProjects()).rejects.toMatchObject({
      status: 0,
      message: 'Unable to connect right now. Check your connection and try again.',
    })
  })

  it('keeps actionable invitation errors and uses a neutral fallback for unlabelled 404 responses', async () => {
    fetch
      .mockResolvedValueOnce(jsonResponse(200, { csrf_token: 'csrf-token' }))
      .mockResolvedValueOnce(jsonResponse(404, { detail: 'No registered user found with that email' }))

    await expect(inviteProjectUser(4, 'unknown@example.com', 'Member')).rejects.toMatchObject({
      status: 404,
      message: 'No registered user found with that email',
    })

    fetch.mockResolvedValueOnce(jsonResponse(404, {}))
    await expect(getProjects()).rejects.toMatchObject({
      status: 404,
      message: 'That item could not be found. Refresh the page and try again.',
    })
  })

  it('sends an invitation to the registered-user invitation endpoint', async () => {
    fetch
      .mockResolvedValueOnce(jsonResponse(200, { csrf_token: 'csrf-token' }))
      .mockResolvedValueOnce(jsonResponse(201, {
        id: 12,
        project_id: 4,
        invitee_email: 'member@example.com',
        role: 'viewer',
        status: 'pending',
      }))

    await inviteProjectUser(4, 'member@example.com', 'Viewer')

    const [url, options] = fetch.mock.calls[1]
    expect(new URL(url).pathname).toBe('/api/projects/4/invitations')
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual({ email: 'member@example.com', role: 'viewer' })
  })

  it('does not expose raw login errors', async () => {
    fetch
      .mockResolvedValueOnce(jsonResponse(200, { csrf_token: 'csrf-token' }))
      .mockResolvedValueOnce(jsonResponse(401, { detail: 'Authentication failed' }))

    await expect(login({ email: 'person@example.com', password: 'wrong-password' })).rejects.toMatchObject({
      status: 401,
      message: 'That email and password combination was not recognized.',
    })
  })
})
