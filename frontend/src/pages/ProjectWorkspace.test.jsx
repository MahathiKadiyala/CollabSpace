import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { ToastProvider } from '../components/ToastProvider.jsx'
import ProjectWorkspace from './ProjectWorkspace.jsx'
import { createTask, getMembers, getProject, getProjectTasks, updateTask } from '../utils/api.js'

vi.mock('../auth/useAuth.js', () => ({
  useAuth: () => ({ user: { id: 5, name: 'Owner', email: 'owner@example.com' } }),
}))

vi.mock('../utils/api.js', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    createTask: vi.fn(),
    getMembers: vi.fn(),
    getProject: vi.fn(),
    getProjectTasks: vi.fn(),
    updateTask: vi.fn(),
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

function HistoryControls() {
  const location = useLocation()
  const navigate = useNavigate()
  return (
    <>
      <output aria-label="Current URL">{location.pathname}{location.search}</output>
      <button onClick={() => navigate(-1)}>Browser back</button>
      <button onClick={() => navigate(1)}>Browser forward</button>
    </>
  )
}

function renderWorkspace(initialEntries = ['/projects/2']) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={initialEntries}>
        <HistoryControls />
        <Routes>
          <Route path="/projects" element={<p>Projects list</p>} />
          <Route path="/projects/:projectId" element={<ProjectWorkspace />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  )
}

describe('project Kanban board', () => {
  let tasks

  afterEach(() => cleanup())

  beforeEach(() => {
    vi.clearAllMocks()
    tasks = []
    getProject.mockResolvedValue(project)
    getMembers.mockResolvedValue([])
    getProjectTasks.mockImplementation(async () => [...tasks])
    createTask.mockImplementation(async (values) => {
      const task = { ...values, id: 31, status: 'todo', priority: 'medium' }
      tasks = [task]
      return task
    })
    updateTask.mockImplementation(async (id, updates) => {
      tasks = tasks.map((task) => task.id === id ? { ...task, ...updates } : task)
      return { ...tasks.find((task) => task.id === id) }
    })
  })

  it('creates a scheduled task with checklist steps and filters the list', async () => {
    const user = userEvent.setup()
    renderWorkspace(['/projects/2?section=tasks'])
    await user.click(await screen.findByRole('button', { name: 'Calendar' }))
    const add = screen.getAllByRole('button', { name: /Add task for/ })[0]
    const deadline = add.getAttribute('aria-label').slice(-10)
    await user.click(add)
    expect(screen.getByLabelText('Deadline').value).toBe(deadline)
    await user.type(screen.getByLabelText(/Title/), 'Plan launch')
    await user.click(screen.getByText('+ Add step'))
    await user.type(screen.getByLabelText('Step 1'), 'Confirm dates')
    await user.click(screen.getByLabelText('Complete step 1'))
    await user.click(screen.getByRole('button', { name: 'Create Task' }))
    expect(await screen.findByRole('button', { name: 'Plan launch' })).toBeTruthy()
    expect(createTask).toHaveBeenCalledWith(expect.objectContaining({
      deadline, checklist: [{ text: 'Confirm dates', done: true }],
    }))
    await user.click(screen.getByRole('button', { name: 'List' }))
    await user.selectOptions(screen.getByLabelText('Filter priority'), 'urgent')
    expect(screen.getByText(/No tasks match/)).toBeTruthy()
  })

  it('creates a task, persists a drag-and-drop status change, and keeps the board after a failed request', async () => {
    const user = userEvent.setup()
    renderWorkspace()

    await user.click(await screen.findByRole('button', { name: 'Tasks' }))
    await user.click(await screen.findByRole('button', { name: /New Task/ }))
    await user.type(screen.getByLabelText(/Title/), 'Release notes')
    await user.click(screen.getByRole('button', { name: 'Create Task' }))

    await screen.findByRole('article')
    expect(createTask).toHaveBeenCalledWith(expect.objectContaining({
      project_id: 2,
      title: 'Release notes',
    }))

    updateTask.mockRejectedValueOnce(new Error('Network unavailable'))
    const transfer = {
      effectAllowed: '',
      value: '',
      setData(_type, value) { this.value = value },
      getData() { return this.value },
    }
    const dropOnReview = () => {
      fireEvent.dragStart(screen.getByRole('article').parentElement, { dataTransfer: transfer })
      const reviewColumn = screen.getByRole('heading', { name: 'REVIEW' }).closest('.task-column')
      fireEvent.dragOver(reviewColumn, { dataTransfer: transfer })
      fireEvent.drop(reviewColumn, { dataTransfer: transfer })
    }
    dropOnReview()

    await waitFor(() => expect(updateTask).toHaveBeenCalledWith(31, { status: 'review' }))
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Change status for Release notes' }).value).toBe('todo'))

    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Change status for Release notes' }).disabled).toBe(false))
    dropOnReview()
    await waitFor(() => expect(updateTask).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Change status for Release notes' }).value).toBe('review'))
    expect(updateTask).toHaveBeenLastCalledWith(31, { status: 'review' })
  })

  it('keeps workspace sections in the URL and follows browser back and forward', async () => {
    const user = userEvent.setup()
    renderWorkspace(['/projects/2?section=members'])

    await screen.findByRole('heading', { name: 'Project Members' })
    expect(screen.getByLabelText('Current URL').textContent).toBe('/projects/2?section=members')

    await user.click(screen.getByRole('button', { name: 'Tasks' }))
    await waitFor(() => expect(screen.getByLabelText('Current URL').textContent).toBe('/projects/2?section=tasks'))
    expect(screen.getByRole('button', { name: 'Tasks' }).getAttribute('aria-current')).toBe('page')

    await user.click(screen.getByRole('button', { name: 'Browser back' }))
    await waitFor(() => expect(screen.getByLabelText('Current URL').textContent).toBe('/projects/2?section=members'))
    expect(screen.getByRole('button', { name: 'Members' }).getAttribute('aria-current')).toBe('page')

    await user.click(screen.getByRole('button', { name: 'Browser forward' }))
    await waitFor(() => expect(screen.getByLabelText('Current URL').textContent).toBe('/projects/2?section=tasks'))
    await user.click(screen.getByRole('button', { name: '← Back to Projects' }))
    expect(await screen.findByText('Projects list')).toBeTruthy()
  })
})
