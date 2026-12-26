import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../components/Icon.jsx'
import { EmptyState, ErrorState, PageTitle, Skeleton } from '../components/PageStates.jsx'
import { useToast } from '../components/ToastContext.js'
import { useAuth } from '../auth/useAuth.js'
import { getMembers, getMyTasks, getProjects, updateTask } from '../utils/api.js'

const statuses = [
  ['todo', 'To do'],
  ['in_progress', 'In progress'],
  ['review', 'Review'],
  ['completed', 'Completed'],
]

function MyTasks() {
  const { user: currentUser } = useAuth()
  const notify = useToast()
  const [tasks, setTasks] = useState([])
  const [projects, setProjects] = useState([])
  const [writableProjectIds, setWritableProjectIds] = useState(() => new Set())
  const [filter, setFilter] = useState('open')
  const [query, setQuery] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [savingTaskId, setSavingTaskId] = useState(null)

  const loadTasks = useCallback(async (signal) => {
    try {
      const [loadedTasks, loadedProjects] = await Promise.all([getMyTasks(signal), getProjects(signal)])
      const ownerProjectIds = loadedProjects
        .filter((project) => project.owner_id === currentUser.id)
        .map((project) => project.id)
      const taskProjectIds = new Set(loadedTasks.map((task) => task.project_id))
      const memberProjectIds = await Promise.all(
        loadedProjects
          .filter((project) => project.owner_id !== currentUser.id && taskProjectIds.has(project.id))
          .map(async (project) => {
            const members = await getMembers(project.id, signal)
            const membership = members.find((member) => member.user_id === currentUser.id)
            return membership && membership.role.toLowerCase() !== 'viewer' ? project.id : null
          }),
      )
      setTasks(loadedTasks)
      setProjects(loadedProjects)
      setWritableProjectIds(new Set([...ownerProjectIds, ...memberProjectIds.filter((id) => id !== null)]))
      setError('')
    } catch (loadError) {
      if (loadError.name !== 'AbortError') setError(loadError.message)
    } finally {
      if (!signal?.aborted) setIsLoading(false)
    }
  }, [currentUser.id])

  useEffect(() => {
    const controller = new AbortController()
    // The loader writes state only after its async API requests settle.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadTasks(controller.signal)
    return () => controller.abort()
  }, [loadTasks])

  const retryLoadTasks = () => {
    setIsLoading(true)
    setError('')
    loadTasks()
  }

  const projectNames = useMemo(() => new Map(projects.map((project) => [project.id, project.name])), [projects])
  const visibleTasks = useMemo(() => tasks.filter((task) => {
    const matchesStatus = filter === 'all' || (filter === 'open' ? task.status !== 'completed' : task.status === filter)
    const projectName = projectNames.get(task.project_id) || ''
    return matchesStatus && `${task.title} ${task.description || ''} ${projectName}`.toLowerCase().includes(query.trim().toLowerCase())
  }), [tasks, filter, query, projectNames])

  const changeStatus = async (taskId, status) => {
    setSavingTaskId(taskId)
    try {
      const updated = await updateTask(taskId, { status })
      setTasks((current) => current.map((task) => task.id === taskId ? updated : task))
      notify('Task updated')
    } catch (requestError) {
      setError(requestError.message)
      notify(requestError.message, 'error')
    } finally {
      setSavingTaskId(null)
    }
  }

  return (
    <div className="page-content">
      <PageTitle
        eyebrow="Keep things moving"
        title="My tasks"
        description="Review and update tasks from your project workspaces."
      />
      <section className="surface task-page-panel">
        <div className="task-page-toolbar">
          <label className="search-field">
            <Icon name="search" size={18} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search tasks or projects" aria-label="Search tasks" />
          </label>
          <label className="select-field">
            <span className="sr-only">Filter tasks</span>
            <select value={filter} onChange={(event) => setFilter(event.target.value)}>
              <option value="open">Open tasks</option>
              <option value="all">All tasks</option>
              <option value="todo">To do</option>
              <option value="in_progress">In progress</option>
              <option value="review">Review</option>
              <option value="completed">Completed</option>
            </select>
          </label>
        </div>
        {isLoading ? (
          <div className="task-skeleton-list">{[1, 2, 3, 4].map((item) => <Skeleton className="list-skeleton" key={item} />)}</div>
        ) : error ? (
          <ErrorState title="Tasks couldn't be loaded" message={error} onRetry={retryLoadTasks} />
        ) : visibleTasks.length === 0 ? (
          <EmptyState icon="check" title="No tasks to show" description={tasks.length ? 'Try another filter or search term.' : 'Tasks created in your project workspaces will appear here.'} />
        ) : (
          <div className="task-table-wrap">
            <table className="task-table">
              <thead><tr><th>Task</th><th>Project</th><th>Due date</th><th>Status</th></tr></thead>
              <tbody>
                {visibleTasks.map((task) => (
                  <tr key={task.id}>
                    <td>
                      <strong>{task.title}</strong>
                      {task.description && <span className="table-secondary">{task.description}</span>}
                    </td>
                    <td><Link className="text-link" to={`/projects/${task.project_id}`}>{projectNames.get(task.project_id) || `Project ${task.project_id}`}</Link></td>
                    <td>{task.deadline || '—'}</td>
                    <td>
                      <select
                        className="table-status-select"
                        aria-label={`Set status for ${task.title}`}
                        value={task.status}
                        onChange={(event) => changeStatus(task.id, event.target.value)}
                        disabled={savingTaskId === task.id || !writableProjectIds.has(task.project_id)}
                      >
                        {statuses.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

export default MyTasks
