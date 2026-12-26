import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../components/ToastProvider.jsx'
import Dashboard from './Dashboard.jsx'
import MyTasks from './MyTasks.jsx'
import Projects from './Projects.jsx'
import {
  createProject,
  getDashboardSummary,
  getMembers,
  getMyTasks,
  getProjects,
  updateTask,
} from '../utils/api.js'

vi.mock('../auth/useAuth.js', () => ({
  useAuth: () => ({ user: { id: 5, name: 'Taylor Reed', email: 'taylor@example.com' } }),
}))

vi.mock('../utils/api.js', () => ({
  createProject: vi.fn(),
  getDashboardSummary: vi.fn(),
  getMembers: vi.fn(),
  getMyTasks: vi.fn(),
  getProjects: vi.fn(),
  updateTask: vi.fn(),
}))

function renderPage(page) {
  return render(
    <ToastProvider>
      <MemoryRouter>{page}</MemoryRouter>
    </ToastProvider>,
  )
}

describe('project and task management', () => {
  afterEach(() => cleanup())

  beforeEach(() => {
    vi.clearAllMocks()
    getMembers.mockResolvedValue([])
    getProjects.mockResolvedValue([])
    getMyTasks.mockResolvedValue([])
    getDashboardSummary.mockResolvedValue({
      total_projects: 0,
      active_projects: 0,
      completed_projects: 0,
      assigned_tasks: 0,
      pending_tasks: 0,
      completed_tasks: 0,
      upcoming_deadlines: [],
      recent_activity: [],
    })
  })

  it('creates a project with planning data and reloads the actual project list', async () => {
    const user = userEvent.setup()
    const savedProject = {
      id: 8,
      name: 'Research Lab',
      description: 'Shared research plan',
      category: 'Research',
      type: 'Group',
      status: 'planning',
      progress: 0,
      owner: { name: 'Taylor Reed' },
      created_at: '2026-11-26T00:00:00',
    }
    createProject.mockResolvedValue(savedProject)
    getProjects.mockResolvedValueOnce([]).mockResolvedValue([savedProject])
    renderPage(<Projects />)

    await user.click(await screen.findByRole('button', { name: 'New project' }))
    await user.type(screen.getByPlaceholderText('e.g. Campus Connect'), 'Research Lab')
    await user.clear(screen.getByLabelText('Category'))
    await user.type(screen.getByLabelText('Category'), 'Research')
    await user.click(screen.getByRole('button', { name: 'Create project' }))

    await screen.findByRole('link', { name: 'Research Lab' })
    expect(createProject).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Research Lab',
      category: 'Research',
      status: 'planning',
    }))
    expect(createProject.mock.calls[0][0]).not.toHaveProperty('progress')
  })

  it('persists task status changes from the signed-in user task list', async () => {
    const user = userEvent.setup()
    const task = { id: 3, project_id: 2, title: 'Review proposal', status: 'todo', deadline: null }
    getMyTasks.mockResolvedValue([task])
    getProjects.mockResolvedValue([{ id: 2, owner_id: 5, name: 'Proposal', status: 'active' }])
    updateTask.mockResolvedValue({ ...task, status: 'review' })
    renderPage(<MyTasks />)

    const status = await screen.findByRole('combobox', { name: 'Set status for Review proposal' })
    expect(screen.queryByText(/Personal task filtering needs a signed-in user/)).toBeNull()
    await user.selectOptions(status, 'review')
    await waitFor(() => expect(updateTask).toHaveBeenCalledWith(3, { status: 'review' }))
    expect(status.value).toBe('review')
  })

  it('disables task status changes for viewers, including previously assigned tasks', async () => {
    getMyTasks.mockResolvedValue([
      { id: 4, project_id: 2, title: 'Previously assigned task', status: 'todo', deadline: null },
    ])
    getProjects.mockResolvedValue([{ id: 2, owner_id: 1, name: 'Read-only project', status: 'active' }])
    getMembers.mockResolvedValue([{ id: 9, user_id: 5, role: 'viewer' }])
    renderPage(<MyTasks />)

    const status = await screen.findByRole('combobox', { name: 'Set status for Previously assigned task' })
    expect(status.disabled).toBe(true)
    expect(updateTask).not.toHaveBeenCalled()
  })

  it('renders metrics returned by the authorized dashboard endpoint', async () => {
    getDashboardSummary.mockResolvedValue({
      total_projects: 5,
      active_projects: 3,
      completed_projects: 2,
      assigned_tasks: 7,
      pending_tasks: 4,
      completed_tasks: 3,
      upcoming_deadlines: [],
      recent_activity: [],
    })
    renderPage(<Dashboard />)

    expect(await screen.findByText('Active projects')).toBeTruthy()
    expect(screen.getByText('7')).toBeTruthy()
    expect(getDashboardSummary).toHaveBeenCalled()
  })

  it('renders recent authorized activity with a link to the project activity tab', async () => {
    getDashboardSummary.mockResolvedValue({
      total_projects: 1,
      active_projects: 1,
      completed_projects: 0,
      assigned_tasks: 0,
      pending_tasks: 0,
      completed_tasks: 0,
      upcoming_deadlines: [],
      recent_activity: [{
        id: 21,
        project_id: 8,
        project_name: 'Research Lab',
        actor_name: 'Taylor Reed',
        event_type: 'task_completed',
        description: 'completed task "Review findings"',
        created_at: '2026-11-27T09:00:00',
      }],
    })
    renderPage(<Dashboard />)

    expect(await screen.findByText('Taylor Reed')).toBeTruthy()
    expect(screen.getByText('completed task "Review findings"')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Research Lab' }).getAttribute('href'))
      .toBe('/projects/8?section=activity')
  })
})
