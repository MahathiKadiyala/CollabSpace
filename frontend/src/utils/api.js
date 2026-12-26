const API_BASE_URL = (import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:8000' : '')).replace(/\/+$/, '')
const CSRF_PATH = '/api/auth/csrf'
const REFRESH_PATH = '/api/auth/refresh'
const AUTH_PATH_PREFIX = '/api/auth/'

let csrfToken = null
let csrfRequest = null
let refreshRequest = null

export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

function getErrorMessage(status, path) {
  if (status === 503 && path === '/api/account/forgot') return 'Email recovery is not configured. Contact your administrator.'
  if (status === 0) return 'Unable to connect right now. Check your connection and try again.'
  if (status === 401 && path === '/api/auth/login') return 'That email and password combination was not recognized.'

  const messages = {
    400: 'Please review your information and try again.',
    401: 'Your session has expired. Please sign in again.',
    403: "You don't have permission to do that.",
    404: 'That item could not be found. Refresh the page and try again.',
    409: 'This action conflicts with the latest project information. Refresh and try again.',
    413: 'This file is too large to upload.',
    415: "This file type isn't supported.",
    422: 'Please check the information you entered and try again.',
    429: 'Too many requests. Wait a moment and try again.',
    503: 'CollabSpace is temporarily unavailable. Please try again.',
  }
  return messages[status] || (status >= 500
    ? 'Something went wrong on our end. Please try again.'
    : 'We could not complete that action. Please try again.')
}

async function fetchResponse(url, options) {
  try {
    return await fetch(url, options)
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new ApiError(getErrorMessage(0), 0)
  }
}

async function readResponse(response) {
  if (response.status === 204) return null
  return response.json().catch(() => null)
}

function getResponseDetail(body) {
  if (typeof body?.detail === 'string') return body.detail
  if (Array.isArray(body?.detail)) {
    const messages = body.detail
      .map((item) => item?.msg)
      .filter(Boolean)
    if (messages.length) return messages.join(' ')
  }
  return null
}

function notifyAuthenticationExpired() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('collabspace:auth-expired'))
  }
}

export async function getCsrfToken() {
  if (csrfToken) return csrfToken
  if (csrfRequest) return csrfRequest

  csrfRequest = (async () => {
    const response = await fetchResponse(`${API_BASE_URL}${CSRF_PATH}`, { credentials: 'include' })
    const body = await readResponse(response)
    if (!response.ok) throw new ApiError(getErrorMessage(response.status, CSRF_PATH), response.status)
    csrfToken = body?.csrf_token
    if (!csrfToken) throw new ApiError('Unable to start a secure session. Please try again.', response.status)
    return csrfToken
  })()

  try {
    return await csrfRequest
  } finally {
    csrfRequest = null
  }
}

export function clearCsrfToken() {
  csrfToken = null
  csrfRequest = null
}

async function refreshSession() {
  if (refreshRequest) return refreshRequest
  refreshRequest = (async () => {
    const token = await getCsrfToken()
    const response = await fetchResponse(`${API_BASE_URL}${REFRESH_PATH}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-CSRF-Token': token },
    })
    const body = await readResponse(response)
    if (response.status === 401) return false
    if (!response.ok) {
      throw new ApiError(getErrorMessage(response.status, REFRESH_PATH), response.status)
    }
    csrfToken = body?.csrf_token || csrfToken
    return true
  })()

  try {
    return await refreshRequest
  } finally {
    refreshRequest = null
  }
}

async function request(path, options = {}, retryAfterRefresh = true) {
  const method = (options.method || 'GET').toUpperCase()
  const headers = new Headers(options.headers || {})
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    headers.set('X-CSRF-Token', await getCsrfToken())
  }

  const response = await fetchResponse(`${API_BASE_URL}${path}`, {
    ...options,
    method,
    headers,
    credentials: 'include',
  })

  if (
    response.status === 401 &&
    retryAfterRefresh &&
    (!path.startsWith(AUTH_PATH_PREFIX) || path === '/api/auth/me')
  ) {
    if (await refreshSession()) return request(path, options, false)
    if (path !== '/api/auth/me') notifyAuthenticationExpired()
  }

  const body = await readResponse(response)
  if (!response.ok) {
    const detail = getResponseDetail(body)
    const shouldHideDetail = response.status >= 500
      || (response.status === 401 && path === '/api/auth/login')
    throw new ApiError(
      shouldHideDetail ? getErrorMessage(response.status, path) : detail || getErrorMessage(response.status, path),
      response.status,
    )
  }
  return body
}

export async function getHealth(signal) {
  return request('/api/health', { signal })
}

export async function getCurrentUser(signal) {
  return request('/api/auth/me', { signal })
}

export async function refreshAuthSession() {
  const session = await request(REFRESH_PATH, { method: 'POST' })
  csrfToken = session?.csrf_token || csrfToken
  return session
}

export async function signup(credentials) {
  return request('/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(credentials),
  })
}

export async function login(credentials) {
  return request('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(credentials),
  })
}

export async function logout() {
  const result = await request('/api/auth/logout', { method: 'POST' })
  clearCsrfToken()
  return result
}

export async function getProjects(signal, { includeMembers = false } = {}) {
  return request(includeMembers ? '/api/projects?include_members=true' : '/api/projects', { signal })
}

export async function getDashboardSummary(signal) {
  return request('/api/dashboard', { signal })
}

export async function getProject(projectId, signal) {
  return request(`/api/projects/${projectId}`, { signal })
}

export async function createProject(project, signal) {
  return request('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(project),
    signal,
  })
}

export async function getProjectTasks(projectId, signal) {
  return request(`/api/projects/${projectId}/tasks`, { signal })
}

export async function getProjectActivity(projectId, signal, { limit = 30, beforeId } = {}) {
  const query = new URLSearchParams({ limit: String(limit) })
  if (beforeId) query.set('before_id', String(beforeId))
  return request(`/api/projects/${projectId}/activity?${query}`, { signal })
}

export async function getTasks(signal) {
  return request('/api/tasks', { signal })
}

export async function getMyTasks(signal) {
  return request('/api/tasks?mine_only=true', { signal })
}

export async function createTask(task, signal) {
  return request('/api/tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(task),
    signal,
  })
}

export async function updateTask(taskId, updates, signal) {
  return request(`/api/tasks/${taskId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
    signal,
  })
}

export async function deleteTask(taskId, signal) {
  return request(`/api/tasks/${taskId}`, { method: 'DELETE', signal })
}

export async function updateProject(projectId, updates, signal) {
  return request(`/api/projects/${projectId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
    signal,
  })
}

export async function deleteProject(projectId, signal) {
  return request(`/api/projects/${projectId}`, { method: 'DELETE', signal })
}

export async function getUsers(signal) {
  return request('/api/users', { signal })
}

export async function getMessages(projectId, signal, afterId = 0) {
  const query = afterId ? `?after_id=${afterId}` : ''
  return request(`/api/projects/${projectId}/messages${query}`, { signal })
}

export async function createMessage(projectId, message, signal) {
  return request(`/api/projects/${projectId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ project_id: projectId, content: message }),
    signal,
  })
}

export async function getNotes(projectId, signal) {
  return request(`/api/projects/${projectId}/notes`, { signal })
}

export async function createNote(projectId, note, signal) {
  return request(`/api/projects/${projectId}/notes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ project_id: projectId, ...note }),
    signal,
  })
}

export async function updateNote(noteId, updates, signal) {
  return request(`/api/notes/${noteId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
    signal,
  })
}

export async function deleteNote(noteId, signal) {
  return request(`/api/notes/${noteId}`, { method: 'DELETE', signal })
}

export async function getAnnouncements(projectId, signal) {
  return request(`/api/projects/${projectId}/announcements`, { signal })
}

export async function createAnnouncement(projectId, announcement, signal) {
  return request(`/api/projects/${projectId}/announcements`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ project_id: projectId, ...announcement }),
    signal,
  })
}

export async function deleteAnnouncement(announcementId, signal) {
  return request(`/api/announcements/${announcementId}`, { method: 'DELETE', signal })
}

export async function updateAnnouncement(announcementId, updates, signal) {
  return request(`/api/announcements/${announcementId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
    signal,
  })
}

export async function getMembers(projectId, signal) {
  return request(`/api/projects/${projectId}/members`, { signal })
}

export async function addMember(projectId, userId, role, signal) {
  return request(`/api/projects/${projectId}/members`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ project_id: projectId, user_id: userId, role: role.toLowerCase() }),
    signal,
  })
}

export async function searchProjectInvitees(projectId, email, signal) {
  const query = new URLSearchParams({ email })
  return request(`/api/projects/${projectId}/users?${query}`, { signal })
}

export async function inviteProjectUser(projectId, email, role, signal) {
  return request(`/api/projects/${projectId}/invitations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, role: role.toLowerCase() }),
    signal,
  })
}

export async function getInvitations(signal) {
  return request('/api/invitations', { signal })
}

export async function getProjectInvitations(projectId, signal) {
  return request(`/api/projects/${projectId}/invitations`, { signal })
}

export async function getNotifications(signal, offset = 0, limit = 100) {
  return request(`/api/notifications?offset=${offset}&limit=${limit}`, { signal })
}

export async function getUnreadNotificationCount(signal) {
  return request('/api/notifications/unread-count', { signal })
}

export async function markNotificationRead(notificationId, signal) {
  return request(`/api/notifications/${notificationId}/read`, { method: 'PATCH', signal })
}

export async function markAllNotificationsRead(signal) {
  return request('/api/notifications/read-all', { method: 'POST', signal })
}

export function dispatchNotificationsUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('collabspace:notifications-updated'))
  }
}

export async function respondToInvitation(invitationId, accepted, signal) {
  return request(`/api/invitations/${invitationId}/${accepted ? 'accept' : 'reject'}`, {
    method: 'POST',
    signal,
  })
}

export async function updateMemberRole(memberId, role, signal) {
  return request(`/api/members/${memberId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: role.toLowerCase() }),
    signal,
  })
}

export async function removeMember(memberId, signal) {
  return request(`/api/members/${memberId}`, { method: 'DELETE', signal })
}

export async function getFiles(projectId, signal) {
  return request(`/api/projects/${projectId}/files`, { signal })
}

export async function uploadFile(projectId, file, signal) {
  const form = new FormData()
  form.append('file', file)
  return request(`/api/projects/${projectId}/files`, {
    method: 'POST',
    body: form,
    signal,
  })
}

export async function deleteFile(fileId, signal) {
  return request(`/api/files/${fileId}`, { method: 'DELETE', signal })
}

export async function downloadFile(fileId, retryAfterRefresh = true) {
  const path = `/api/files/${fileId}/download`
  const response = await fetchResponse(`${API_BASE_URL}${path}`, { credentials: 'include' })
  if (response.status === 401 && retryAfterRefresh) {
    if (await refreshSession()) return downloadFile(fileId, false)
    notifyAuthenticationExpired()
  }
  if (!response.ok) {
    await readResponse(response)
    throw new ApiError(getErrorMessage(response.status, path), response.status)
  }
  return response.blob()
}

export function getComments(id, signal) {
  return request('/api/tasks/' + id + '/comments', { signal })
}

export function postComment(id, content) {
  return request('/api/tasks/' + id + '/comments', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content }),
  })
}

export function account(action = '', data) {
  return request('/api/account' + action, data === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  })
}

export function getAnalytics(signal) {
  return request('/api/dashboard/analytics', { signal })
}
