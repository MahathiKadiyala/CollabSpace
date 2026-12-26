import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ToastProvider } from '../components/ToastProvider.jsx'
import ProjectWorkspace from './ProjectWorkspace.jsx'
import Notifications from './Notifications.jsx'
import {
  createAnnouncement,
  createMessage,
  createNote,
  downloadFile,
  getAnnouncements,
  getFiles,
  getInvitations,
  getMembers,
  getMessages,
  getNotes,
  getNotifications,
  getUnreadNotificationCount,
  getProjectInvitations,
  getProjectActivity,
  getProject,
  getProjectTasks,
  inviteProjectUser,
  markAllNotificationsRead,
  markNotificationRead,
  searchProjectInvitees,
  updateAnnouncement,
  updateNote,
  uploadFile,
} from '../utils/api.js'

vi.mock('../auth/useAuth.js', () => ({
  useAuth: () => ({ user: { id: 5, name: 'Owner', email: 'owner@example.com' } }),
}))

vi.mock('../utils/api.js', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    createAnnouncement: vi.fn(),
    createMessage: vi.fn(),
    createNote: vi.fn(),
    deleteAnnouncement: vi.fn(),
    deleteFile: vi.fn(),
    deleteNote: vi.fn(),
    downloadFile: vi.fn(),
    getAnnouncements: vi.fn(),
    getProjectActivity: vi.fn(),
    getFiles: vi.fn(),
    getInvitations: vi.fn(),
    getMembers: vi.fn(),
    getProjectInvitations: vi.fn(),
    getMessages: vi.fn(),
    getNotes: vi.fn(),
    getNotifications: vi.fn(),
    getUnreadNotificationCount: vi.fn(async () => ({ unread_count: 0 })),
    getProject: vi.fn(),
    getProjectTasks: vi.fn(),
    inviteProjectUser: vi.fn(),
    markAllNotificationsRead: vi.fn(),
    markNotificationRead: vi.fn(),
    searchProjectInvitees: vi.fn(),
    updateAnnouncement: vi.fn(),
    updateNote: vi.fn(),
    uploadFile: vi.fn(),
  }
})

const project = {
  id: 2,
  name: 'Sprint',
  description: 'Project details',
  owner_id: 5,
  owner: { id: 5, name: 'Owner', email: 'owner@example.com' },
  type: 'Group',
  category: 'Product',
  status: 'active',
  progress: 0,
  created_at: '2026-11-26T00:00:00',
}

function renderWorkspace(initialPath = '/projects/2') {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/projects/:projectId" element={<ProjectWorkspace />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  )
}

function renderNotifications() {
  return render(
    <ToastProvider>
      <MemoryRouter>
        <Notifications />
      </MemoryRouter>
    </ToastProvider>,
  )
}

describe('project collaboration features', () => {
  let urlDescriptors

  afterEach(() => {
    cleanup()
    if (urlDescriptors) {
      Object.entries(urlDescriptors).forEach(([name, descriptor]) => {
        if (descriptor) Object.defineProperty(window.URL, name, descriptor)
        else delete window.URL[name]
      })
      urlDescriptors = null
    }
    vi.restoreAllMocks()
  })

  beforeEach(() => {
    vi.clearAllMocks()
    getProject.mockResolvedValue(project)
    getProjectTasks.mockResolvedValue([])
    getMembers.mockResolvedValue([])
    getMessages.mockResolvedValue([])
    getNotes.mockResolvedValue([])
    getFiles.mockResolvedValue([])
    getAnnouncements.mockResolvedValue([])
    getProjectInvitations.mockResolvedValue([])
    getProjectActivity.mockResolvedValue({ items: [], next_cursor: null, has_more: false })
  })

  it('loads chronological project activity and supports cursor pagination', async () => {
    const user = userEvent.setup()
    getProjectActivity
      .mockResolvedValueOnce({
        items: [{
          id: 2,
          project_id: 2,
          actor_id: 8,
          actor_name: 'Teammate',
          event_type: 'task_completed',
          description: "completed task 'Review launch'",
          related_type: 'task',
          related_id: 9,
          created_at: '2026-11-26T10:01:00',
        }],
        next_cursor: 2,
        has_more: true,
      })
      .mockResolvedValueOnce({
        items: [{
          id: 1,
          project_id: 2,
          actor_id: 5,
          actor_name: 'Owner',
          event_type: 'project_created',
          description: 'created the project',
          related_type: 'project',
          related_id: 2,
          created_at: '2026-11-26T10:00:00',
        }],
        next_cursor: null,
        has_more: false,
      })
    renderWorkspace()

    await user.click(await screen.findByRole('button', { name: 'Activity' }))
    expect(await screen.findByText('Teammate')).toBeTruthy()
    expect(screen.getByText("completed task 'Review launch'")).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Load older activity' }))

    expect(await screen.findByText('created the project')).toBeTruthy()
    expect(getProjectActivity).toHaveBeenLastCalledWith(2, undefined, { limit: 30, beforeId: 2 })
  })

  it('shows activity empty, loading, and error states', async () => {
    const user = userEvent.setup()
    let resolveActivity
    getProjectActivity.mockReturnValue(new Promise((resolve) => { resolveActivity = resolve }))
    renderWorkspace()
    await user.click(await screen.findByRole('button', { name: 'Activity' }))
    expect(screen.getByLabelText('Loading project activity')).toBeTruthy()
    resolveActivity({ items: [], next_cursor: null, has_more: false })
    expect(await screen.findByText('No activity yet')).toBeTruthy()

    cleanup()
    getProjectActivity.mockRejectedValue(new Error('Activity service unavailable'))
    renderWorkspace()
    await user.click(await screen.findByRole('button', { name: 'Activity' }))
    expect(await screen.findByText('Activity service unavailable')).toBeTruthy()
  })

  it('loads project chat, shows persisted sender details and sends a message', async () => {
    const user = userEvent.setup()
    getMessages.mockResolvedValue([{
      id: 1,
      project_id: 2,
      user_id: 8,
      sender_name: 'Teammate',
      content: 'Existing message',
      created_at: '2026-11-26T10:00:00',
    }])
    createMessage.mockResolvedValue({
      id: 2,
      project_id: 2,
      user_id: 5,
      sender_name: 'Owner',
      content: 'New message',
      created_at: '2026-11-26T10:01:00',
    })
    renderWorkspace()

    await user.click(await screen.findByRole('button', { name: 'Chat' }))
    expect(await screen.findByText('Existing message')).toBeTruthy()
    expect(screen.getByText('Teammate')).toBeTruthy()
    await user.type(screen.getByRole('textbox', { name: 'Message' }), 'New message')
    await user.click(screen.getByRole('button', { name: 'Send' }))

    expect(await screen.findByText('New message')).toBeTruthy()
    expect(screen.getByText('Owner')).toBeTruthy()
    expect(createMessage).toHaveBeenCalledWith(2, 'New message')
  })

  it('creates and edits persistent project notes with creator identity', async () => {
    const user = userEvent.setup()
    createNote.mockResolvedValue({
      id: 11,
      project_id: 2,
      user_id: 5,
      creator_name: 'Owner',
      title: 'Planning',
      content: 'Initial content',
      created_at: '2026-11-26T10:00:00',
      updated_at: '2026-11-26T10:00:00',
    })
    updateNote.mockResolvedValue({
      id: 11,
      project_id: 2,
      user_id: 5,
      creator_name: 'Owner',
      title: 'Planning',
      content: 'Revised content',
      created_at: '2026-11-26T10:00:00',
      updated_at: '2026-11-26T10:01:00',
    })
    renderWorkspace()
    await user.click(await screen.findByRole('button', { name: 'Notes' }))
    await user.click(await screen.findByRole('button', { name: '+ New Note' }))
    await user.type(screen.getByRole('textbox', { name: 'Note title' }), 'Planning')
    await user.type(screen.getByRole('textbox', { name: 'Note content' }), 'Initial content')
    await user.click(screen.getByRole('button', { name: 'Create Note' }))

    expect(await screen.findByText(/Created by Owner/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Edit Planning' }))
    const content = screen.getByRole('textbox', { name: 'Note content' })
    await user.clear(content)
    await user.type(content, 'Revised content')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Revised content')).toBeTruthy()
    expect(updateNote).toHaveBeenCalledWith(11, { title: 'Planning', content: 'Revised content' })
  })

  it('uploads and downloads a file using the authenticated API', async () => {
    const user = userEvent.setup()
    const createObjectURL = vi.fn(() => 'blob:project-file')
    const revokeObjectURL = vi.fn()
    urlDescriptors = {
      createObjectURL: Object.getOwnPropertyDescriptor(window.URL, 'createObjectURL'),
      revokeObjectURL: Object.getOwnPropertyDescriptor(window.URL, 'revokeObjectURL'),
    }
    Object.defineProperty(window.URL, 'createObjectURL', { configurable: true, value: createObjectURL })
    Object.defineProperty(window.URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    uploadFile.mockResolvedValue({
      id: 21,
      project_id: 2,
      user_id: 5,
      filename: 'plan.pdf',
      uploader_name: 'Owner',
      size_bytes: 8,
      uploaded_at: '2026-11-26T10:00:00',
      file_url: '/api/files/21/download',
    })
    downloadFile.mockResolvedValue(new Blob(['contents']))
    renderWorkspace()

    await user.click(await screen.findByRole('button', { name: 'Files' }))
    const file = new File(['contents'], 'plan.pdf', { type: 'application/pdf' })
    fireEvent.change(screen.getByLabelText(/Click to upload or drag and drop/), {
      target: { files: [file] },
    })
    expect(await screen.findByText('Uploaded by Owner')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Download plan.pdf' }))

    await waitFor(() => expect(downloadFile).toHaveBeenCalledWith(21))
    expect(createObjectURL).toHaveBeenCalled()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:project-file')
  })

  it('creates and edits announcements from the project workspace', async () => {
    const user = userEvent.setup()
    createAnnouncement.mockResolvedValue({
      id: 31,
      project_id: 2,
      user_id: 5,
      creator_name: 'Owner',
      title: 'Launch',
      content: 'The launch is ready',
      created_at: '2026-11-26T10:00:00',
    })

    updateAnnouncement.mockResolvedValue({
      id: 31,
      project_id: 2,
      user_id: 5,
      creator_name: 'Owner',
      title: 'Launch',
      content: 'The launch is tomorrow',
      created_at: '2026-11-26T10:00:00',
    })
    renderWorkspace()
    await user.click(await screen.findByRole('button', { name: 'Announcements' }))
    await user.click(await screen.findByRole('button', { name: /Post Announcement/ }))
    await user.type(screen.getByPlaceholderText('Announcement title *'), 'Launch')
    await user.type(screen.getByPlaceholderText('Write your announcement message...'), 'The launch is ready')
    await user.click(screen.getByRole('button', { name: 'Post Announcement' }))

    expect(await screen.findByText(/Posted by Owner/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Edit Launch' }))
    const message = screen.getByLabelText('Message')
    await user.clear(message)
    await user.type(message, 'The launch is tomorrow')
    await user.click(screen.getByRole('button', { name: 'Save announcement' }))

    expect(await screen.findByText('The launch is tomorrow')).toBeTruthy()
    expect(updateAnnouncement).toHaveBeenCalledWith(31, {
      title: 'Launch',
      content: 'The launch is tomorrow',
    })
  })

  it('sends an invitation to a registered user and identifies it in pending invitations', async () => {
    const user = userEvent.setup()
    const invitation = {
      id: 18,
      project_id: 2,
      invitee_email: 'member@example.com',
      role: 'member',
      status: 'pending',
      created_at: '2026-11-27T14:23:00Z',
      project_name: 'Sprint',
      inviter_name: 'Owner',
    }
    searchProjectInvitees.mockResolvedValue([{
      id: 9,
      name: 'Project Member',
      email: 'member@example.com',
    }])
    inviteProjectUser.mockResolvedValue(invitation)
    renderWorkspace()

    await user.click(await screen.findByRole('button', { name: 'Members' }))
    await user.click(await screen.findByRole('button', { name: '+ Add Member' }))
    await user.type(screen.getByRole('textbox', { name: 'Invitee email address' }), 'member@example.com')
    await user.click(await screen.findByRole('button', { name: /member@example.com/ }))
    await user.click(screen.getByRole('button', { name: 'Add Member' }))

    expect(await screen.findByText(/member@example.com · member ·/)).toBeTruthy()
    expect(inviteProjectUser).toHaveBeenCalledWith(2, 'member@example.com', 'Member')
  })

  it('shows the server reason when an invitation cannot be sent', async () => {
    const user = userEvent.setup()
    inviteProjectUser.mockRejectedValue(new Error('No registered user found with that email'))
    renderWorkspace()

    await user.click(await screen.findByRole('button', { name: 'Members' }))
    await user.click(await screen.findByRole('button', { name: '+ Add Member' }))
    await user.type(screen.getByRole('textbox', { name: 'Invitee email address' }), 'missing@example.com')
    await user.click(screen.getByRole('button', { name: 'Add Member' }))

    expect((await screen.findByRole('alert')).textContent).toContain('No registered user found with that email')
  })

  it('keeps mark all available for unread items on older pages', async () => {
    const user = userEvent.setup()
    getUnreadNotificationCount.mockResolvedValueOnce({ unread_count: 1 })
    getInvitations.mockResolvedValue([])
    getNotifications.mockResolvedValueOnce(Array.from({ length: 26 }, (_, id) => ({
      id, title: 'Update ' + id, kind: 'task_assigned', is_read: true,
      created_at: '2026-11-26T10:00:00',
    }))).mockResolvedValueOnce([])
    renderNotifications()
    await screen.findByRole('button', { name: 'Mark all as read' })
    expect(screen.queryByText('Update 25')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Older' }))
    await waitFor(() => expect(getNotifications).toHaveBeenLastCalledWith(expect.anything(), 25, 26))
  })

  it('marks individual notifications and all remaining notifications as read', async () => {
    const user = userEvent.setup()
    getNotifications.mockResolvedValue([
      {
        id: 1,
        kind: 'task_assigned',
        title: 'A task was assigned to you',
        message: 'Prepare demo',
        project_id: 2,
        related_id: 3,
        link: '/projects/2?section=tasks',
        created_at: '2026-11-26T10:00:00',
        is_read: false,
      },
      {
        id: 2,
        kind: 'new_announcement',
        title: 'New announcement in Sprint',
        message: 'Launch',
        project_id: 2,
        related_id: 4,
        link: '/projects/2',
        created_at: '2026-11-26T09:00:00',
        is_read: false,
      },
    ])
    getInvitations.mockResolvedValue([])
    markNotificationRead.mockResolvedValue({ id: 1, is_read: true })
    markAllNotificationsRead.mockResolvedValue({ updated: 1 })
    renderNotifications()

    const projectLinks = await screen.findAllByRole('link', { name: 'Open project' })
    expect(projectLinks[0].getAttribute('href')).toBe('/projects/2?section=tasks')
    await user.click((await screen.findAllByRole('button', { name: 'Mark as read' }))[0])
    await waitFor(() => expect(markNotificationRead).toHaveBeenCalledWith(1))
    await user.click(screen.getByRole('button', { name: 'Mark all as read' }))
    await waitFor(() => expect(markAllNotificationsRead).toHaveBeenCalled())
  })

  it('shows loading and empty states, and surfaces notification API errors', async () => {
    let resolveNotifications
    let resolveInvitations
    getNotifications.mockReturnValue(new Promise((resolve) => { resolveNotifications = resolve }))
    getInvitations.mockReturnValue(new Promise((resolve) => { resolveInvitations = resolve }))
    renderNotifications()
    expect(screen.getByLabelText('Loading notifications')).toBeTruthy()
    resolveNotifications([])
    resolveInvitations([])
    expect(await screen.findByText("You're all caught up")).toBeTruthy()

    cleanup()
    getNotifications.mockRejectedValue(new Error('Notifications unavailable'))
    getInvitations.mockResolvedValue([])
    renderNotifications()
    expect(await screen.findByText('Notifications unavailable')).toBeTruthy()
  })
})
