import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/useAuth.js'
import {
  createTask,
  createMessage,
  downloadFile,
  createNote,
  createAnnouncement,
  deleteAnnouncement,
  deleteFile,
  deleteNote,
  deleteTask,
  deleteProject,
  getAnnouncements,
  getFiles,
  getMembers,
  getProject,
  getProjectInvitations,
  getProjectActivity,
  getProjectTasks,
  getMessages,
  getNotes,
  removeMember,
  inviteProjectUser,
  searchProjectInvitees,
  updateMemberRole,
  updateProject,
  updateTask,
  updateNote,
  updateAnnouncement,
  uploadFile,
} from '../utils/api.js'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import Icon from '../components/Icon.jsx'
import { EmptyState, ErrorState, SkeletonCards } from '../components/PageStates.jsx'
import { useToast } from '../components/ToastContext.js'
import { formatLocalDateTime } from '../utils/datetime.js'

// Reusable Components
function MetricCard({ icon, label, value, subtext }) {
  return (
    <div className="metric-card">
      <div className="metric-icon"><Icon name={icon} size={18} /></div>
      <div className="metric-content">
        <span className="metric-label">{label}</span>
        <span className="metric-value">{value}</span>
        {subtext && <span className="metric-subtext">{subtext}</span>}
      </div>
    </div>
  )
}

function StatCard({ title, stat, total, percentage, accent }) {
  return (
    <div className="stat-card">
      <div className="stat-header">
        <h4>{title}</h4>
      </div>
      <div className="stat-body">
        <div className="stat-number-large">
          <span style={{ color: accent }}>{stat}</span>
          <span className="stat-divider">/</span>
          <span>{total}</span>
        </div>
        <div className="stat-bar-wrapper">
          <div className="stat-bar">
            <div
              className="stat-bar-fill"
              style={{
                width: `${percentage}%`,
                background: accent,
              }}
            ></div>
          </div>
          <span className="stat-percentage">{percentage}%</span>
        </div>
      </div>
    </div>
  )
}

function OverviewSection({ project, onProgressUpdate, onViewActivity }) {
  const [tasks, setTasks] = useState([])
  const [memberCount, setMemberCount] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      getProjectTasks(project.id, controller.signal),
      getMembers(project.id, controller.signal),
    ])
      .then(([loadedTasks, members]) => {
        setTasks(loadedTasks)
        setMemberCount(members.filter((member) => member.user_id !== project.owner_id).length + 1)
        if (loadedTasks.length) onProgressUpdate(calculateTaskProgress(loadedTasks))
      })
      .catch((loadError) => {
        if (loadError.name !== 'AbortError') setError(loadError.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false)
      })
    return () => controller.abort()
  }, [project.id, project.owner_id, onProgressUpdate])

  const completed = tasks.filter((task) => task.status === 'completed').length
  const inProgress = tasks.filter((task) => task.status === 'in_progress').length
  const todo = tasks.filter((task) => task.status === 'todo').length
  const progress = Number(project.progress) || 0
  const daysUntilDeadline = project.deadline
    ? Math.ceil((new Date(`${project.deadline}T00:00:00`) - new Date(new Date().toDateString())) / 86400000)
    : null
  const overviewMetrics = [
    { icon: 'users', label: 'Team members', value: memberCount ?? '—' },
    { icon: 'grid', label: 'Total tasks', value: isLoading ? '—' : tasks.length },
    { icon: 'check', label: 'Completed', value: isLoading ? '—' : completed },
    { icon: 'calendar', label: 'Days left', value: daysUntilDeadline === null ? '—' : Math.max(0, daysUntilDeadline) },
  ]

  return (
    <div className="section-content">
      {error && <ErrorState title="Some overview data couldn't be loaded" message={error} />}
      <div className="overview-grid-main">
        <div className="overview-left">
          <div className="description-card">
            <h3>About This Project</h3>
            <p className="description-text">{project.description || 'No project description yet.'}</p>
          </div>
          <div className="details-card">
            <h3>Project Details</h3>
            <div className="details-grid">
              <div className="detail-row">
                <span className="detail-label">Type</span>
                <span className="detail-value">{project.type}</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">Category</span>
                <span className="detail-value">{project.category || 'General'}</span>
              </div>
              {project.start_date && <div className="detail-row">
                <span className="detail-label">Start date</span>
                <span className="detail-value">{project.start_date}</span>
              </div>}
              <div className="detail-row">
                <span className="detail-label">Deadline</span>
                <span className="detail-value">{project.deadline || 'No deadline'}</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">Status</span>
                <span className="detail-value">
                  <span className="status-badge">{formatProjectStatus(project.status)}</span>
                </span>
              </div>
              <div className="detail-row">
                <span className="detail-label">Created</span>
                <span className="detail-value">{project.created_at ? formatLocalDateTime(project.created_at, { year: 'numeric', month: 'short', day: 'numeric' }) : '—'}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="overview-right">
          <div className="metrics-grid">
            {overviewMetrics.map((metric) => (
              <MetricCard key={metric.label} {...metric} />
            ))}
          </div>
        </div>
      </div>
      <div className="progress-card-large">
        <h3>Overall Progress</h3>
        <div className="progress-display-large">
          <div className="progress-visual">
            <div className="progress-circle-large" role="progressbar" aria-label="Task completion" aria-valuenow={progress} aria-valuemin="0" aria-valuemax="100">
              <span className="progress-text-large">{isLoading ? '—' : `${progress}%`}</span>
            </div>
          </div>
          <div className="progress-info">
            <div className="progress-bar-full">
              <div
                className="progress-bar-fill-full"
                style={{ width: `${progress}%` }}
              ></div>
            </div>
            <div className="progress-breakdown">
              <div className="breakdown-item">
                <span className="breakdown-label">Completed</span>
                <span className="breakdown-value">{isLoading ? '—' : `${completed}/${tasks.length} tasks`}</span>
              </div>
              <div className="breakdown-item">
                <span className="breakdown-label">In Progress</span>
                <span className="breakdown-value">{isLoading ? '—' : `${inProgress} tasks`}</span>
              </div>
              <div className="breakdown-item">
                <span className="breakdown-label">Not Started</span>
                <span className="breakdown-value">{isLoading ? '—' : `${todo} tasks`}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="stats-section">
        <h3>Task Overview</h3>
        <div className="stats-grid">
          <StatCard
            title="Task Completion"
            stat={isLoading ? '—' : completed}
            total={isLoading ? '—' : tasks.length}
            percentage={progress}
            accent={project.accent}
          />
          <StatCard
            title="Tasks in progress"
            stat={isLoading ? '—' : inProgress}
            total={isLoading ? '—' : tasks.length}
            percentage={tasks.length ? Math.round((inProgress / tasks.length) * 100) : 0}
            accent="#5280c8"
          />
        </div>
      </div>
      <div className="activity-section">
        <h3>Recent Activity</h3>
        <EmptyState
          icon="activity"
          title="See the project timeline"
          description="Review project changes and collaboration events from your team."
          action={<button className="button button-secondary" type="button" onClick={onViewActivity}>View activity</button>}
        />
      </div>
    </div>
  )
}

function ActivitySection({ projectId }) {
  const [activities, setActivities] = useState([])
  const [nextCursor, setNextCursor] = useState(null)
  const [hasMore, setHasMore] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [error, setError] = useState('')

  const loadPage = useCallback(async (beforeId, signal) => {
    const page = await getProjectActivity(projectId, signal, { limit: 30, beforeId })
    return page
  }, [projectId])

  useEffect(() => {
    const controller = new AbortController()
    const refresh = (append = false) => loadPage(undefined, controller.signal)
      .then((page) => {
        if (append) {
          setActivities((current) => {
            const existingIds = new Set(current.map((item) => item.id))
            return [...current, ...page.items.filter((item) => !existingIds.has(item.id))]
          })
        } else {
          setActivities(page.items)
        }
        if (!append) {
          setNextCursor(page.next_cursor)
          setHasMore(page.has_more)
        }
        setError('')
      })
      .catch((loadError) => {
        if (loadError.name !== 'AbortError') setError(loadError.message)
      })

    refresh().finally(() => {
      if (!controller.signal.aborted) setIsLoading(false)
    })
    const timer = window.setInterval(() => refresh(true), 30000)
    return () => {
      controller.abort()
      window.clearInterval(timer)
    }
  }, [loadPage])

  const loadOlder = async () => {
    if (!nextCursor || isLoadingMore) return
    setIsLoadingMore(true)
    setError('')
    try {
      const page = await loadPage(nextCursor)
      setActivities((current) => {
        const existingIds = new Set(current.map((item) => item.id))
        return [...page.items.filter((item) => !existingIds.has(item.id)), ...current]
      })
      setNextCursor(page.next_cursor)
      setHasMore(page.has_more)
    } catch (loadError) {
      setError(loadError.message)
    } finally {
      setIsLoadingMore(false)
    }
  }

  return (
    <section className="activity-section project-activity-section" aria-label="Project activity">
      <div className="section-heading">
        <div>
          <h2>Project activity</h2>
          <p>Recent changes from members of this project.</p>
        </div>
      </div>
      {error && <ErrorState title="Activity couldn't be loaded" message={error} onRetry={() => {
        setIsLoading(true)
        loadPage().then((page) => {
          setActivities(page.items)
          setNextCursor(page.next_cursor)
          setHasMore(page.has_more)
          setError('')
        }).catch((loadError) => setError(loadError.message)).finally(() => setIsLoading(false))
      }} />}
      {isLoading ? (
        <div aria-label="Loading project activity">
          <SkeletonCards count={2} />
        </div>
      ) : !error && activities.length === 0 ? (
        <EmptyState
          icon="activity"
          title="No activity yet"
          description="Project creation and collaboration events will appear here."
        />
      ) : !error && (
        <>
          <ol className="activity-feed">
            {activities.map((activity) => (
              <li className="activity-item" key={activity.id}>
                <span className="activity-icon" aria-hidden="true">
                  <Icon name={activity.event_type.startsWith('task') ? 'check' : activity.event_type === 'message_sent' ? 'message' : 'activity'} size={15} />
                </span>
                <div className="activity-content">
                  <div className="activity-header">
                    <span className="activity-author">{activity.actor_name}</span>
                    <span className="activity-action">{activity.description}</span>
                  </div>
                  <time className="activity-time" dateTime={activity.created_at}>
                    {formatLocalDateTime(activity.created_at)}
                  </time>
                </div>
              </li>
            ))}
          </ol>
          {hasMore && (
            <button
              className="button button-secondary activity-load-more"
              type="button"
              onClick={loadOlder}
              disabled={isLoadingMore}
            >
              {isLoadingMore ? 'Loading…' : 'Load older activity'}
            </button>
          )}
        </>
      )}
    </section>
  )
}

const formatProjectStatus = (status) =>
  (status || 'planning')
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())

const calculateTaskProgress = (tasks) => tasks.length
  ? Math.round((tasks.filter((task) => task.status === 'completed').length / tasks.length) * 100)
  : 0

function MessageBubble({ message, isCurrentUser }) {
  const author = message.senderName || (isCurrentUser ? 'You' : 'Unknown member')

  return (
    <div className={`message-bubble ${isCurrentUser ? 'current-user' : 'other-user'}`}>
      <div className="message-avatar" aria-hidden="true">{author.slice(0, 1).toUpperCase()}</div>
      <div className="message-content">
        <div className="message-header">
          <span className="message-author">{author}</span>
          <time className="message-time" dateTime={message.timestamp}>
            {formatLocalDateTime(message.timestamp)}
          </time>
        </div>
        <p className="message-text">{message.text}</p>
      </div>
    </div>
  )
}

// Global discussion state indexed by projectId
function DiscussionSection({ projectId, canWrite }) {
  const { user: currentUser } = useAuth()
  const [messages, setMessages] = useState([])
  const [inputValue, setInputValue] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isSending, setIsSending] = useState(false)
  const [error, setError] = useState('')
  const notify = useToast()
  const latestMessageId = useRef(0)

  useEffect(() => {
    const controller = new AbortController()
    let pollTimer
    const refreshMessages = async (initial = false) => {
      try {
        const loaded = await getMessages(
          projectId,
          controller.signal,
          initial ? 0 : latestMessageId.current,
        )
        const mapped = loaded.map((message) => ({
          id: message.id,
          projectId,
          memberId: message.user_id,
          senderName: message.sender_name,
          text: message.content,
          timestamp: message.created_at,
        }))
        if (mapped.length) {
          latestMessageId.current = mapped.reduce(
            (latest, message) => Math.max(latest, message.id),
            latestMessageId.current,
          )
          setMessages((current) => {
            const existingIds = new Set(current.map((message) => message.id))
            return [...current, ...mapped.filter((message) => !existingIds.has(message.id))]
          })
        }
        setError('')
      } catch (loadError) {
        if (loadError.name !== 'AbortError') setError(loadError.message)
      } finally {
        if (initial && !controller.signal.aborted) setIsLoading(false)
      }
    }

    refreshMessages(true).finally(() => {
      if (!controller.signal.aborted) {
        pollTimer = window.setInterval(() => refreshMessages(), 4000)
      }
    })
    return () => {
      controller.abort()
      window.clearInterval(pollTimer)
    }
  }, [projectId])

  const handleSendMessage = async (e) => {
    e.preventDefault()
    if (!inputValue.trim()) return

    setIsSending(true)
    setError('')
    try {
      const created = await createMessage(projectId, inputValue.trim())
      latestMessageId.current = Math.max(latestMessageId.current, created.id)
      setMessages((current) => [...current, {
        id: created.id,
        projectId,
        memberId: created.user_id,
        senderName: created.sender_name,
        text: created.content,
        timestamp: created.created_at,
      }])
      setInputValue('')
      setError('')
    } catch (sendError) {
      setError(sendError.message)
      notify(sendError.message, 'error')
    } finally {
      setIsSending(false)
    }

    // Auto-scroll to bottom
    window.setTimeout(() => {
      const messagesContainer = document.querySelector('.messages-container')
      if (messagesContainer) {
        messagesContainer.scrollTop = messagesContainer.scrollHeight
      }
    }, 0)
  }

  return (
    <div className="section-content discussion-section">
      <div className="messages-container">
        {isLoading ? (
          <SkeletonCards count={2} />
        ) : error && messages.length === 0 ? (
          <ErrorState title="Messages couldn't be loaded" message={error} />
        ) : messages.length === 0 ? (
          <EmptyState icon="message" title="No discussions yet" description="Start a discussion to collaborate with your team." />
        ) : (
          messages.map((message) => (
            <MessageBubble
              key={message.id}
              message={message}
              isCurrentUser={message.memberId === currentUser.id}
            />
          ))
        )}
      </div>
      {error && messages.length > 0 && <ErrorState message={error} />}

      <form className="message-input-form" onSubmit={handleSendMessage}>
        <input
          type="text"
          className="message-input"
          placeholder="Type your message..."
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          aria-label="Message"
          disabled={!canWrite || isLoading || isSending}
        />
        <button type="submit" className="send-button" disabled={!canWrite || isLoading || isSending || !inputValue.trim()}>
          <span>{isSending ? 'Sending…' : 'Send'}</span>
        </button>
      </form>
    </div>
  )
}

function TaskCard({ task, usersById, onStatusChange, onEdit, onDelete, canWrite, isSaving }) {
  const member = usersById.get(task.assigned_to)
  const statusColors = {
    todo: '#769792',
    in_progress: '#f97316',
    review: '#4775be',
    completed: '#10b981',
  }
  const isOverdue = task.deadline && task.status !== 'completed' && new Date(`${task.deadline}T23:59:59`) < new Date()
  const formatDate = (value) => value ? new Date(`${value}T00:00:00`).toLocaleDateString() : 'No deadline'
  const formatStatus = (value) => value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
  const formatPriority = (value) => value.toUpperCase()

  return (
    <article className={`task-card ${isOverdue ? 'task-card-overdue' : ''}`}>
      <div className="task-header">
        <h4 className="task-title">{task.title}</h4>
        <div className="task-badges">
          <div className="task-status-badge" style={{ background: statusColors[task.status] }}>
            {formatStatus(task.status)}
          </div>
          <span className={`task-priority task-priority-${task.priority}`}>{formatPriority(task.priority)}</span>
        </div>
      </div>

      {task.description && <p className="task-description">{task.description}</p>}

      <div className="task-meta">
        <div className="task-meta-item">
          <span className="meta-label">Assigned</span>
          <span className="meta-value">{member?.name || (task.assigned_to ? 'Unknown member' : 'Unassigned')}</span>
        </div>
        <div className="task-meta-item">
          <span className="meta-label">Due</span>
          <span className={`meta-value ${isOverdue ? 'overdue-label' : ''}`}>{isOverdue ? 'Overdue: ' : ''}{formatDate(task.deadline)}</span>
        </div>
      </div>

      {canWrite && <div className="task-actions">
        <select
          className="status-select"
          value={task.status}
          onChange={(e) => onStatusChange(task.id, e.target.value)}
          aria-label={`Change status for ${task.title}`}
          disabled={isSaving}
        >
          <option value="todo">TODO</option>
          <option value="in_progress">IN PROGRESS</option>
          <option value="review">REVIEW</option>
          <option value="completed">COMPLETED</option>
        </select>
        <button type="button" className="task-edit-btn" onClick={() => onEdit(task)}>Edit</button>
        <button type="button" className="delete-task-btn" onClick={() => onDelete(task.id)}>
          Delete
        </button>
      </div>}
    </article>
  )
}

function TaskModal({ task, users, onClose, onSubmit, isSaving, error }) {
  const [formData, setFormData] = useState({
    title: task?.title || '',
    description: task?.description || '',
    assigned_to: task?.assigned_to || '',
    priority: task?.priority || 'medium',
    status: task?.status || 'todo',
    deadline: task?.deadline || '',
  })

  const updateField = (field, value) => setFormData((current) => ({ ...current, [field]: value }))

  const handleSubmit = (event) => {
    event.preventDefault()
    onSubmit({
      ...formData,
      assigned_to: formData.assigned_to ? Number(formData.assigned_to) : null,
      deadline: formData.deadline || null,
    })
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content task-modal" onClick={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <h2>{task ? 'Edit Task' : 'New Task'}</h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close task form">✕</button>
        </div>
        <form className="modal-form" onSubmit={handleSubmit}>
          <label className="form-group">Title *<input className="form-input" value={formData.title} onChange={(event) => updateField('title', event.target.value)} required maxLength="200" /></label>
          <label className="form-group">Description<textarea className="form-textarea" value={formData.description} onChange={(event) => updateField('description', event.target.value)} rows="3" /></label>
          <div className="form-grid">
            <label className="form-group">Assign to<select className="form-select" value={formData.assigned_to} onChange={(event) => updateField('assigned_to', event.target.value)}><option value="">Unassigned</option>{users.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
            <label className="form-group">Deadline<input type="date" className="form-input" value={formData.deadline} onChange={(event) => updateField('deadline', event.target.value)} /></label>
            <label className="form-group">Priority<select className="form-select" value={formData.priority} onChange={(event) => updateField('priority', event.target.value)}><option value="low">LOW</option><option value="medium">MEDIUM</option><option value="high">HIGH</option><option value="urgent">URGENT</option></select></label>
            <label className="form-group">Status<select className="form-select" value={formData.status} onChange={(event) => updateField('status', event.target.value)}><option value="todo">TODO</option><option value="in_progress">IN PROGRESS</option><option value="review">REVIEW</option><option value="completed">COMPLETED</option></select></label>
          </div>
          {error && <p className="error-message">{error}</p>}
          <div className="modal-actions"><button type="button" className="button-secondary" onClick={onClose}>Cancel</button><button type="submit" className="button-primary" disabled={isSaving}>{isSaving ? 'Saving...' : task ? 'Save Changes' : 'Create Task'}</button></div>
        </form>
      </div>
    </div>
  )
}

function TasksSection({ projectId, project, onProgressUpdate, canWrite }) {
  const [tasks, setTasks] = useState([])
  const [users, setUsers] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [editingTask, setEditingTask] = useState(null)
  const [isCreating, setIsCreating] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [taskToDelete, setTaskToDelete] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [savingTaskId, setSavingTaskId] = useState(null)
  const notify = useToast()
  const usersById = new Map(users.map((user) => [user.id, user]))

  const loadTasks = async (signal, updateEmptyProgress = false) => {
    setIsLoading(true)
    try {
      const [loadedTasks, members] = await Promise.all([
        getProjectTasks(projectId, signal),
        getMembers(projectId, signal),
      ])
      setTasks(loadedTasks)
      setUsers([
        project.owner,
        ...members
          .filter((member) => member.role.toLowerCase() !== 'viewer')
          .map((member) => ({ id: member.user_id, name: member.name, email: member.email })),
      ])
      if (loadedTasks.length || updateEmptyProgress) onProgressUpdate(calculateTaskProgress(loadedTasks))
      setError('')
    } catch (loadError) {
      if (loadError.name !== 'AbortError') setError(loadError.message)
    } finally {
      if (!signal?.aborted) setIsLoading(false)
    }
  }

  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    const controller = new AbortController()
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadTasks(controller.signal)
    return () => controller.abort()
  }, [projectId])
  /* eslint-enable react-hooks/exhaustive-deps */

  const refreshTasks = async () => loadTasks(undefined, true)

  const handleSubmit = async (taskData) => {
    setIsSaving(true)
    setFormError('')
    try {
      if (editingTask) await updateTask(editingTask.id, taskData)
      else await createTask({ ...taskData, project_id: Number(projectId) })
      await refreshTasks()
      setEditingTask(null)
      setIsCreating(false)
      notify(editingTask ? 'Task updated' : 'Task created')
    } catch (saveError) {
      setFormError(saveError.message)
      notify(saveError.message, 'error')
    } finally {
      setIsSaving(false)
    }
  }

  const handleStatusChange = async (taskId, status) => {
    const previous = tasks.find((task) => task.id === taskId)
    if (!previous || previous.status === status) return
    const optimistic = tasks.map((task) => task.id === taskId ? { ...task, status } : task)
    setTasks(optimistic)
    onProgressUpdate(calculateTaskProgress(optimistic))
    setSavingTaskId(taskId)
    try {
      const saved = await updateTask(taskId, { status })
      const persisted = optimistic.map((task) => task.id === taskId ? saved : task)
      setTasks(persisted)
      onProgressUpdate(calculateTaskProgress(persisted))
      setError('')
      notify('Task status updated')
    } catch (updateError) {
      const reverted = optimistic.map((task) => task.id === taskId ? previous : task)
      setTasks(reverted)
      onProgressUpdate(calculateTaskProgress(reverted))
      setError(updateError.message)
      notify(updateError.message, 'error')
    } finally {
      setSavingTaskId(null)
    }
  }

  const handleDelete = async () => {
    if (!taskToDelete) return
    setIsDeleting(true)
    try {
      await deleteTask(taskToDelete.id)
      await refreshTasks()
      notify('Task deleted')
      setTaskToDelete(null)
    } catch (deleteError) {
      setError(deleteError.message)
      notify(deleteError.message, 'error')
    } finally {
      setIsDeleting(false)
    }
  }

  const columns = [
    ['todo', 'TODO'],
    ['in_progress', 'IN PROGRESS'],
    ['review', 'REVIEW'],
    ['completed', 'COMPLETED'],
  ]
  const completedTasks = tasks.filter((task) => task.status === 'completed')

  return (
    <div className="section-content tasks-section">
      <div className="tasks-header">
        <div className="tasks-stats"><div className="stat-item"><span className="stat-count">{isLoading ? '—' : tasks.length}</span><span className="stat-label">Total Tasks</span></div><div className="stat-item"><span className="stat-count">{isLoading ? '—' : completedTasks.length}</span><span className="stat-label">Completed</span></div><div className="stat-item"><span className="stat-count">{isLoading ? '—' : `${calculateTaskProgress(tasks)}%`}</span><span className="stat-label">Progress</span></div></div>
        {canWrite && <button className="add-task-button" onClick={() => { setFormError(''); setIsCreating(true) }}>+ New Task</button>}
      </div>
      {error && <ErrorState title="Task update failed" message={error} onRetry={refreshTasks} />}
      {isLoading && <SkeletonCards count={3} />}
      {!isLoading && !error && tasks.length === 0 && <EmptyState icon="check" title="No tasks yet" description="Create the first task for this project." />}
      {!isLoading && tasks.length > 0 && <div className="tasks-board">{columns.map(([status, label]) => <div className="task-column" key={status} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); const taskId = Number(event.dataTransfer.getData('text/plain')); if (taskId) handleStatusChange(taskId, status) }}><div className="column-header"><h3>{label}</h3><span className="column-count">{tasks.filter((task) => task.status === status).length}</span></div><div className="tasks-list">{tasks.filter((task) => task.status === status).map((task) => <div key={task.id} draggable={canWrite} onDragStart={(event) => { event.dataTransfer.setData('text/plain', String(task.id)); event.dataTransfer.effectAllowed = 'move' }}><TaskCard task={task} usersById={usersById} onStatusChange={handleStatusChange} onEdit={(selectedTask) => { setFormError(''); setEditingTask(selectedTask) }} onDelete={() => setTaskToDelete(task)} canWrite={canWrite} isSaving={savingTaskId === task.id} /></div>)}</div></div>)}</div>}
      {(isCreating || editingTask) && <TaskModal task={editingTask} users={users} onClose={() => { setIsCreating(false); setEditingTask(null) }} onSubmit={handleSubmit} isSaving={isSaving} error={formError} />}
      {taskToDelete && <ConfirmDialog title="Delete task?" description={`This will permanently delete “${taskToDelete.title}”.`} isPending={isDeleting} onCancel={() => setTaskToDelete(null)} onConfirm={handleDelete} />}
    </div>
  )
}

function NoteCard({ note, onEdit, onDelete, isEditing, onSaveEdit, onCancelEdit, editData, setEditData, canManage, isSaving }) {
  const formatDate = (dateString) => {
    return formatLocalDateTime(dateString, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  if (isEditing) {
    return (
      <form className="note-card note-card-editing" onSubmit={(event) => {
        event.preventDefault()
        onSaveEdit()
      }}>
        <input
          type="text"
          className="note-edit-title"
          value={editData.title}
          onChange={(e) => setEditData({ ...editData, title: e.target.value })}
          placeholder="Note title..."
          aria-label="Note title"
          required
        />
        <textarea
          className="note-edit-content"
          value={editData.content}
          onChange={(e) => setEditData({ ...editData, content: e.target.value })}
          placeholder="Note content..."
          aria-label="Note content"
          rows="6"
          required
        />
        <div className="note-edit-actions">
          <button type="submit" className="save-note-btn" disabled={isSaving}>
            {isSaving ? 'Saving…' : 'Save'}
          </button>
          <button type="button" className="cancel-edit-btn" onClick={onCancelEdit} disabled={isSaving}>
            Cancel
          </button>
        </div>
      </form>
    )
  }

  return (
    <div className="note-card">
      <div className="note-header">
        <h3 className="note-title">{note.title}</h3>
        {canManage && <div className="note-actions">
          <button type="button" className="note-action-btn edit-btn" onClick={() => onEdit(note.id)} aria-label={`Edit ${note.title}`}>
            ✎
          </button>
          <button type="button" className="note-action-btn delete-btn" onClick={() => onDelete(note.id)} aria-label={`Delete ${note.title}`}>
            ✕
          </button>
        </div>}
      </div>

      <p className="note-content">{note.content}</p>

      <div className="note-footer">
        <span className="note-date">Created by {note.creatorName} · {formatDate(note.createdAt)}</span>
        {note.updatedAt !== note.createdAt && (
          <span className="note-edited">(edited {formatDate(note.updatedAt)})</span>
        )}
      </div>
    </div>
  )
}

function NoteForm({ onAddNote, isOpen, setIsOpen, isSaving }) {
  const [formData, setFormData] = useState({
    title: '',
    content: '',
  })

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!formData.title.trim()) return

    const saved = await onAddNote({
      title: formData.title,
      content: formData.content,
    })
    if (!saved) return

    setFormData({
      title: '',
      content: '',
    })
    setIsOpen(false)
  }

  return (
    <div className="note-form-container">
      {!isOpen ? (
        <button className="add-note-button" onClick={() => setIsOpen(true)}>
          + New Note
        </button>
      ) : (
        <form className="note-form" onSubmit={handleSubmit}>
          <div className="form-row">
            <input
              type="text"
              className="form-input"
              placeholder="Note title *"
              aria-label="Note title"
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              required
              autoFocus
            />
          </div>

          <div className="form-row">
            <textarea
              className="form-textarea"
              placeholder="Write your note here..."
              aria-label="Note content"
              value={formData.content}
              onChange={(e) => setFormData({ ...formData, content: e.target.value })}
              rows="6"
              required
            />
          </div>

          <div className="form-row form-actions">
            <button type="submit" className="primary-button" disabled={isSaving}>
              {isSaving ? 'Saving…' : 'Create Note'}
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => setIsOpen(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  )
}

// Global notes state indexed by projectId
function NotesSection({ projectId, canWrite, isProjectOwner }) {
  const { user: currentUser } = useAuth()
  const [notes, setNotes] = useState([])
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [editData, setEditData] = useState({ title: '', content: '' })
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const [noteToDelete, setNoteToDelete] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const notify = useToast()

  useEffect(() => {
    const controller = new AbortController()
    getNotes(projectId, controller.signal)
      .then((loaded) => setNotes(loaded.map((note) => ({
        id: note.id,
        projectId,
        userId: note.user_id,
        creatorName: note.creator_name,
        title: note.title,
        content: note.content,
        createdAt: note.created_at,
        updatedAt: note.updated_at,
      }))))
      .catch((loadError) => {
        if (loadError.name !== 'AbortError') setError(loadError.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false)
      })
    return () => controller.abort()
  }, [projectId])

  const handleAddNote = async (noteData) => {
    setIsSaving(true)
    setError('')
    try {
      const created = await createNote(projectId, noteData)
      setNotes((current) => [...current, {
        id: created.id,
        projectId,
        userId: created.user_id,
        creatorName: created.creator_name,
        title: created.title,
        content: created.content,
        createdAt: created.created_at,
        updatedAt: created.updated_at,
      }])
      notify('Note created')
      return true
    } catch (saveError) {
      setError(saveError.message)
      notify(saveError.message, 'error')
      return false
    } finally {
      setIsSaving(false)
    }
  }

  const handleEditNote = (noteId) => {
    const note = notes.find((n) => n.id === noteId)
    if (note) {
      setEditingId(noteId)
      setEditData({ title: note.title, content: note.content })
    }
  }

  const handleSaveEdit = async () => {
    setIsSaving(true)
    setError('')
    try {
      const updated = await updateNote(editingId, editData)
      setNotes((current) => current.map((note) =>
        note.id === editingId
          ? { ...note, title: updated.title, content: updated.content, updatedAt: updated.updated_at }
          : note
      ))
      setEditingId(null)
      setEditData({ title: '', content: '' })
      notify('Note updated')
    } catch (saveError) {
      setError(saveError.message)
      notify(saveError.message, 'error')
    } finally {
      setIsSaving(false)
    }
  }

  const handleCancelEdit = () => {
    setEditingId(null)
    setEditData({ title: '', content: '' })
  }

  const handleDeleteNote = async () => {
    if (!noteToDelete) return
    setIsDeleting(true)
    try {
      await deleteNote(noteToDelete.id)
      setNotes((current) => current.filter((note) => note.id !== noteToDelete.id))
      setNoteToDelete(null)
      notify('Note deleted')
    } catch (deleteError) {
      setError(deleteError.message)
      notify(deleteError.message, 'error')
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <div className="section-content notes-section">
      {error && <ErrorState title="Notes couldn't be updated" message={error} />}
      <div className="notes-header">
        <div className="notes-info">
          <h3>Project Notes</h3>
          <p className="notes-subtitle">{isLoading ? 'Loading notes…' : `${notes.length} notes`}</p>
        </div>
        {canWrite && <NoteForm onAddNote={handleAddNote} isOpen={isFormOpen} setIsOpen={setIsFormOpen} isSaving={isSaving} />}
      </div>

      {isLoading ? <SkeletonCards count={2} /> : notes.length === 0 && !error ? (
        <EmptyState icon="note" title="No notes yet" description="Add notes to keep important information organized." />
      ) : (
        <div className="notes-grid">
          {notes.map((note) => (
            <NoteCard
              key={note.id}
              note={note}
              onEdit={handleEditNote}
              onDelete={(noteId) => setNoteToDelete(notes.find((note) => note.id === noteId))}
              isEditing={editingId === note.id}
              onSaveEdit={handleSaveEdit}
              onCancelEdit={handleCancelEdit}
              editData={editData}
              setEditData={setEditData}
              canManage={isProjectOwner || note.userId === currentUser.id}
              isSaving={isSaving}
            />
          ))}
        </div>
      )}
      {noteToDelete && <ConfirmDialog title="Delete note?" description={`This will permanently delete “${noteToDelete.title}”.`} isPending={isDeleting} onCancel={() => setNoteToDelete(null)} onConfirm={handleDeleteNote} />}
    </div>
  )
}

function FileCard({ file, onRemove, canRemove, onDownload, isDownloading }) {
  const getFileIcon = (type) => {
    const iconMap = {
      pdf: '📄',
      doc: '📋',
      docx: '📋',
      txt: '📝',
      xls: '📊',
      xlsx: '📊',
      ppt: '🎯',
      pptx: '🎯',
      jpg: '🖼️',
      jpeg: '🖼️',
      png: '🖼️',
      gif: '🖼️',
      zip: '📦',
      rar: '📦',
      mp4: '🎬',
      mp3: '🎵',
      default: '📎',
    }
    return iconMap[type] || iconMap.default
  }

  const formatFileSize = (bytes) => {
    if (!Number.isFinite(bytes)) return 'Unavailable'
    if (bytes === 0) return '0 Bytes'
    const k = 1024
    const sizes = ['Bytes', 'KB', 'MB', 'GB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i]
  }

  const formatDate = (dateString) => {
    return formatLocalDateTime(dateString, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  }

  return (
    <div className="file-card">
      <div className="file-icon">{getFileIcon((file.type || '').toLowerCase())}</div>

      <div className="file-info">
        <h4 className="file-name">{file.name}</h4>
        <div className="file-meta">
          <span className="file-type">{(file.type || 'File').toUpperCase()}</span>
          <span className="file-size">{formatFileSize(file.size)}</span>
        </div>
        <span className="file-date">{formatDate(file.uploadedAt)}</span>
        <span className="file-uploader">Uploaded by {file.uploaderName || 'Unknown user'}</span>
      </div>

      <div className="file-actions">
        <button
          type="button"
          className="download-file-btn"
          onClick={() => onDownload(file)}
          disabled={isDownloading}
          aria-label={`Download ${file.name}`}
          title={isDownloading ? 'Downloading…' : 'Download file'}
        >
          {isDownloading ? '…' : '↓'}
        </button>
        {canRemove && (
          <button type="button" className="remove-file-btn" onClick={() => onRemove(file.id)} title="Delete file" aria-label={`Delete ${file.name}`}>
            ✕
          </button>
        )}
      </div>
    </div>
  )
}

function FileUpload({ onFilesSelect, disabled }) {
  const [isDragging, setIsDragging] = useState(false)

  const handleFileInput = (e) => {
    const files = Array.from(e.target.files || [])
    if (files.length && !disabled) onFilesSelect(files)
    e.target.value = ''
  }

  const handleDragOver = (e) => {
    e.preventDefault()
    setIsDragging(true)
  }

  const handleDragLeave = () => {
    setIsDragging(false)
  }

  const handleDrop = (e) => {
    e.preventDefault()
    setIsDragging(false)
    const files = Array.from(e.dataTransfer.files || [])
    if (files.length && !disabled) onFilesSelect(files)
  }

  return (
    <div
      className={`file-upload-area ${isDragging ? 'dragging' : ''}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        type="file"
        id="file-input"
        className="file-input-hidden"
        onChange={handleFileInput}
        multiple
        accept=".7z,.csv,.doc,.docx,.gif,.jpeg,.jpg,.md,.mov,.mp3,.mp4,.pdf,.png,.ppt,.pptx,.rar,.txt,.wav,.webp,.xls,.xlsx,.zip"
        disabled={disabled}
        style={{ display: 'none' }}
      />
      <label htmlFor="file-input" className="file-upload-label">
        <span className="upload-icon">📁</span>
        <span className="upload-text">{disabled ? 'Uploading…' : 'Click to upload or drag and drop'}</span>
        <span className="upload-subtext">PDF, Office files, images, text and common archives · 25 MB max</span>
      </label>
    </div>
  )
}

// Global files state indexed by projectId
function FilesSection({ projectId, canWrite, isProjectOwner, currentUserId }) {
  const [files, setFiles] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [isUploading, setIsUploading] = useState(false)
  const [error, setError] = useState('')
  const [fileToDelete, setFileToDelete] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [downloadingFileId, setDownloadingFileId] = useState(null)
  const notify = useToast()

  useEffect(() => {
    const controller = new AbortController()
    getFiles(projectId, controller.signal)
      .then((loaded) => setFiles(loaded.map((file) => ({
        id: file.id,
        projectId,
        userId: file.user_id,
        name: file.filename,
        type: file.filename.split('.').pop(),
        size: file.size_bytes,
        uploaderName: file.uploader_name,
        uploadedAt: file.uploaded_at,
        url: file.file_url,
      }))))
      .catch((loadError) => {
        if (loadError.name !== 'AbortError') setError(loadError.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false)
      })
    return () => controller.abort()
  }, [projectId])

  const handleFilesSelect = async (selectedFiles) => {
    setIsUploading(true)
    setError('')
    const uploadedFiles = []
    const uploadErrors = []
    for (const file of selectedFiles) {
      try {
        const created = await uploadFile(projectId, file)
        uploadedFiles.push({
          id: created.id,
          projectId,
          userId: created.user_id,
          name: created.filename,
          type: created.filename.split('.').pop(),
          size: created.size_bytes,
          uploaderName: created.uploader_name,
          uploadedAt: created.uploaded_at,
          url: created.file_url,
        })
      } catch (uploadError) {
        uploadErrors.push(`${file.name}: ${uploadError.message}`)
      }
    }
    if (uploadedFiles.length) setFiles((current) => [...current, ...uploadedFiles])
    if (uploadErrors.length) {
      const message = uploadErrors.join('; ')
      setError(message)
      notify(message, 'error')
    } else {
      notify(uploadedFiles.length === 1 ? 'File uploaded' : `${uploadedFiles.length} files uploaded`)
    }
    setIsUploading(false)
  }

  const handleDownloadFile = async (file) => {
    setDownloadingFileId(file.id)
    setError('')
    try {
      const contents = await downloadFile(file.id)
      const url = window.URL.createObjectURL(contents)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = file.name
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.URL.revokeObjectURL(url)
    } catch (downloadError) {
      setError(downloadError.message)
      notify(downloadError.message, 'error')
    } finally {
      setDownloadingFileId(null)
    }
  }

  const handleRemoveFile = async () => {
    if (!fileToDelete) return
    setIsDeleting(true)
    try {
      await deleteFile(fileToDelete.id)
      setFiles((current) => current.filter((file) => file.id !== fileToDelete.id))
      setFileToDelete(null)
      notify('File deleted')
    } catch (deleteError) {
      setError(deleteError.message)
      notify(deleteError.message, 'error')
    } finally {
      setIsDeleting(false)
    }
  }

  const totalSize = files.reduce((sum, file) => sum + file.size, 0)

  const formatTotalSize = (bytes) => {
    if (bytes === 0) return '0 Bytes'
    const k = 1024
    const sizes = ['Bytes', 'KB', 'MB', 'GB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i]
  }

  return (
    <div className="section-content files-section">
      <div className="files-header">
        <div className="files-info">
          <h3>Project Files</h3>
          <p className="files-subtitle">{isLoading ? 'Loading files…' : `${files.length} files · ${files.every((file) => Number.isFinite(file.size)) ? formatTotalSize(totalSize) : 'total size unavailable'}`}</p>
        </div>
      </div>

      {error && <ErrorState title="Files couldn't be updated" message={error} />}
      {canWrite && <FileUpload onFilesSelect={handleFilesSelect} disabled={isUploading} />}

      {isLoading ? <SkeletonCards count={2} /> : files.length === 0 && !error ? (
        <EmptyState icon="file" title="No files yet" description="Upload files to share with your team." />
      ) : (
        <div className="files-list">
          <div className="files-list-header">
            <span className="header-name">Name</span>
            <span className="header-size">Size</span>
            <span className="header-date">Date</span>
            <span className="header-actions">Actions</span>
          </div>
          {files.map((file) => (
            <FileCard
              key={file.id}
              file={file}
              onRemove={() => setFileToDelete(file)}
              onDownload={handleDownloadFile}
              isDownloading={downloadingFileId === file.id}
              canRemove={isProjectOwner || file.userId === currentUserId}
            />
          ))}
        </div>
      )}
      {fileToDelete && <ConfirmDialog title="Delete file?" description={`This will permanently delete “${fileToDelete.name}”.`} isPending={isDeleting} onCancel={() => setFileToDelete(null)} onConfirm={handleRemoveFile} />}
    </div>
  )
}

function MemberCard({ member, isOwner, onRemove, onRoleChange, canManage }) {
  const displayRole = isOwner ? 'Owner' : member.role.toLowerCase() === 'viewer' ? 'Viewer' : 'Member'
  const getRoleColor = (role) => {
    const colors = {
      Owner: '#7c3aed',
      Admin: '#f97316',
      Member: '#06b6d4',
      Viewer: '#769792',
    }
    return colors[role] || colors.Member
  }

  return (
    <div className="member-card">
      <div className="member-header">
        <div className="member-avatar" aria-hidden="true">{member.name?.slice(0, 1).toUpperCase() || '?'}</div>
        <div className="member-details">
          <h4 className="member-name">{member.name}</h4>
          <p className="member-email">{member.email}</p>
        </div>
      </div>

      <div className="member-role">
        <span className="role-badge" style={{ background: getRoleColor(displayRole) }}>
          {displayRole}
        </span>
      </div>

      {!isOwner && canManage && (
        <div className="member-management-actions">
          <label className="sr-only" htmlFor={`member-role-${member.id}`}>Role for {member.name}</label>
          <select
            id={`member-role-${member.id}`}
            className="form-select"
            value={member.role.toLowerCase() === 'viewer' ? 'viewer' : 'member'}
            onChange={(event) => onRoleChange(member.id, event.target.value)}
          >
            <option value="member">Member</option>
            <option value="viewer">Viewer</option>
          </select>
          <button className="remove-member-btn" onClick={() => onRemove(member.id)} title="Remove member">
            ✕
          </button>
        </div>
      )}
    </div>
  )
}

function AddMemberForm({ projectId, onInvite, isOpen, setIsOpen }) {
  const [formData, setFormData] = useState({
    email: '',
    role: 'Member',
  })

  const [error, setError] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [matches, setMatches] = useState([])
  const visibleMatches = isOpen && formData.email.trim().length >= 3 ? matches : []

  useEffect(() => {
    const email = formData.email.trim()
    if (!isOpen || email.length < 3) return undefined
    const controller = new AbortController()
    const timeout = window.setTimeout(() => {
      searchProjectInvitees(projectId, email, controller.signal)
        .then(setMatches)
        .catch((searchError) => {
          if (searchError.name !== 'AbortError') setError(searchError.message)
        })
    }, 250)
    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [formData.email, isOpen, projectId])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(formData.email)) {
      setError('Please enter a valid email address')
      return
    }

    setIsSaving(true)
    try {
      await onInvite({ email: formData.email, role: formData.role })
      setFormData({ email: '', role: 'Member' })
      setMatches([])
      setIsOpen(false)
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="add-member-container">
      {!isOpen ? (
        <button type="button" className="button button-primary add-member-button" onClick={() => setIsOpen(true)}>
          + Add Member
        </button>
      ) : (
        <form className="add-member-form" onSubmit={handleSubmit}>
          <div className="form-row">
            <input
              type="email"
              aria-label="Invitee email address"
              className="form-input"
              placeholder="Email address *"
              value={formData.email}
              onChange={(e) => {
                setError('')
                setFormData({ ...formData, email: e.target.value })
              }}
              required
              autoFocus
            />
          </div>

          {visibleMatches.length > 0 && (
            <ul className="invite-search-results" aria-label="Registered users">
              {visibleMatches.map((candidate) => (
                <li key={candidate.id}>
                  <button type="button" onClick={() => setFormData((current) => ({ ...current, email: candidate.email }))}>
                    <strong>{candidate.name}</strong><span>{candidate.email}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="form-row">
            <label className="sr-only" htmlFor={`invite-role-${projectId}`}>Invitation role</label>
            <select
              id={`invite-role-${projectId}`}
              className="form-select"
              value={formData.role}
              onChange={(e) => setFormData({ ...formData, role: e.target.value })}
            >
              <option value="Member">Member</option>
              <option value="Viewer">Viewer</option>
            </select>
          </div>

          {error && <div className="form-error" role="alert">{error}</div>}

          <div className="form-row form-actions">
            <button type="submit" className="button button-primary" disabled={isSaving}>
              {isSaving ? 'Adding…' : 'Add Member'}
            </button>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => {
                setIsOpen(false)
                setError('')
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  )
}

// Global members state indexed by projectId
function MembersSection({ projectId, project, isProjectOwner }) {
  const [members, setMembers] = useState([])
  const [pendingInvitations, setPendingInvitations] = useState([])
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [memberToRemove, setMemberToRemove] = useState(null)
  const [isRemoving, setIsRemoving] = useState(false)
  const [updatingMemberId, setUpdatingMemberId] = useState(null)
  const notify = useToast()

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      getMembers(projectId, controller.signal),
      isProjectOwner ? getProjectInvitations(projectId, controller.signal) : Promise.resolve([]),
    ])
      .then(([loadedMembers, loadedInvitations]) => {
        const owner = {
          id: `owner-${project.owner_id}`,
          projectId,
          name: project.owner?.name || 'Project owner',
          email: project.owner?.email || '',
          role: 'Owner',
          avatar: '👤',
        }
        setMembers([
          owner,
          ...loadedMembers.filter((member) => member.user_id !== project.owner_id).map((member) => ({
            id: member.id,
            projectId,
            name: member.name,
            email: member.email,
            role: member.role.toLowerCase() === 'viewer' ? 'viewer' : 'member',
            avatar: '👤',
          })),
        ])
        setPendingInvitations(loadedInvitations)
      })
      .catch((loadError) => {
        if (loadError.name !== 'AbortError') setError(loadError.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false)
      })
    return () => controller.abort()
  }, [projectId, project.owner_id, project.owner?.email, project.owner?.name, isProjectOwner])

  const handleInviteMember = async (memberData) => {
    const invitation = await inviteProjectUser(projectId, memberData.email, memberData.role)
    setPendingInvitations((current) => [
      invitation,
      ...current.filter((item) => item.id !== invitation.id),
    ])
    notify('Project invitation sent')
  }

  const handleRoleChange = async (memberId, role) => {
    setUpdatingMemberId(memberId)
    try {
      const updated = await updateMemberRole(memberId, role)
      setMembers((current) => current.map((member) => member.id === memberId ? { ...member, role: updated.role } : member))
      notify('Member role updated')
    } catch (updateError) {
      setError(updateError.message)
      notify(updateError.message, 'error')
    } finally {
      setUpdatingMemberId(null)
    }
  }

  const handleRemoveMember = async () => {
    if (!memberToRemove) return
    setIsRemoving(true)
    try {
      await removeMember(memberToRemove.id)
      setMembers((current) => current.filter((member) => member.id !== memberToRemove.id))
      setMemberToRemove(null)
      notify('Member removed')
    } catch (removeError) {
      setError(removeError.message)
      notify(removeError.message, 'error')
    } finally {
      setIsRemoving(false)
    }
  }

  const owner = members.find((m) => m.role === 'Owner')
  const teamMembers = members.filter((m) => m.role !== 'Owner')

  return (
    <div className="section-content members-section">
      {error && <ErrorState title="Members couldn't be updated" message={error} />}
      <div className="members-header">
        <div className="members-info">
          <h3>Project Members</h3>
          <p className="members-subtitle">{isLoading ? 'Loading members…' : `${members.length} member${members.length !== 1 ? 's' : ''}`}</p>
        </div>
        {isProjectOwner && project.type !== 'Individual' && (
          <AddMemberForm projectId={projectId} onInvite={handleInviteMember} isOpen={isFormOpen} setIsOpen={setIsFormOpen} />
        )}
      </div>

      {isLoading ? <SkeletonCards count={2} /> : (
      <>
      <div className="members-section-group">
        <h4 className="group-title">Project Owner</h4>
        {owner && (
          <MemberCard member={owner} isOwner={true} canManage={false} />
        )}
      </div>

      {/* Team Members Section */}
      {project.type !== 'Individual' ? (
        <div className="members-section-group">
          <h4 className="group-title">Team Members</h4>
          {teamMembers.length === 0 ? (
            <div className="no-members">
              <p>No team members added yet. Invite team members to collaborate!</p>
            </div>
          ) : (
            <div className="members-list">
              {teamMembers.map((member) => (
                <MemberCard
                  key={member.id}
                  member={member}
                  isOwner={false}
                  canManage={isProjectOwner && updatingMemberId !== member.id}
                  onRoleChange={handleRoleChange}
                  onRemove={(memberId) => setMemberToRemove(members.find((member) => member.id === memberId))}
                />
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="members-section-group">
          <h4 className="group-title">Team Members</h4>
          <div className="individual-project-notice">
            <span className="notice-icon">👤</span>
            <p className="notice-text">This is an individual project and currently has no additional members.</p>
          </div>
        </div>
      )}
      {isProjectOwner && pendingInvitations.length > 0 && (
        <div className="members-section-group">
          <h4 className="group-title">Pending invitations</h4>
          <div className="members-list">
            {pendingInvitations.map((invitation) => (
              <div className="member-card pending-invitation-card" key={invitation.id}>
                <div className="member-header">
                  <div className="member-avatar" aria-hidden="true">✉</div>
                  <div>
                    <p className="member-name">Invitation pending</p>
                    <p className="member-email">{invitation.invitee_email} · {invitation.role} · {formatLocalDateTime(invitation.created_at)}</p>
                  </div>
                </div>
                <span className="role-badge pending-role">Pending</span>
              </div>
            ))}
          </div>
        </div>
      )}
      </>
      )}
      {memberToRemove && <ConfirmDialog title="Remove project member?" description={`This will remove ${memberToRemove.name} from this project.`} isPending={isRemoving} onCancel={() => setMemberToRemove(null)} onConfirm={handleRemoveMember} />}
    </div>
  )
}

function AnnouncementCard({
  announcement,
  onDelete,
  onEdit,
  canManage,
  isEditing,
  editData,
  setEditData,
  onSaveEdit,
  onCancelEdit,
  isSaving,
}) {
  const formatDate = (dateString) => {
    return formatLocalDateTime(dateString, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  if (isEditing) {
    return (
      <form className="announcement-card announcement-edit-form" onSubmit={(event) => {
        event.preventDefault()
        onSaveEdit()
      }}>
        <label className="form-group">
          Title
          <input
            className="form-input"
            value={editData.title}
            onChange={(event) => setEditData((current) => ({ ...current, title: event.target.value }))}
            maxLength={200}
            required
          />
        </label>
        <label className="form-group">
          Message
          <textarea
            className="form-textarea"
            value={editData.message}
            onChange={(event) => setEditData((current) => ({ ...current, message: event.target.value }))}
            maxLength={50000}
            rows={4}
            required
          />
        </label>
        <div className="form-row form-actions">
          <button type="submit" className="button button-primary" disabled={isSaving}>{isSaving ? 'Saving…' : 'Save announcement'}</button>
          <button type="button" className="button button-secondary" onClick={onCancelEdit} disabled={isSaving}>Cancel</button>
        </div>
      </form>
    )
  }

  return (
    <div className="announcement-card">
      <div className="announcement-header">
        <h3 className="announcement-title">{announcement.title}</h3>
        {canManage && <div className="announcement-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={() => onEdit(announcement)}
            aria-label={`Edit ${announcement.title}`}
          >
            Edit
          </button>
          <button
            type="button"
            className="button button-danger delete-announcement-btn"
            onClick={() => onDelete(announcement.id)}
            title="Delete announcement"
            aria-label={`Delete ${announcement.title}`}
          >
            Delete
          </button>
        </div>}
      </div>

      <p className="announcement-message">{announcement.message}</p>

      <div className="announcement-footer">
        <span className="announcement-date">Posted by {announcement.creatorName} · {formatDate(announcement.createdAt)}</span>
        <span className="announcement-badge">📢 Announcement</span>
      </div>
    </div>
  )
}

function AnnouncementForm({ onAddAnnouncement, isOpen, setIsOpen, isSaving, error }) {
  const [formData, setFormData] = useState({
    title: '',
    message: '',
  })

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!formData.title.trim() || !formData.message.trim()) return

    const saved = await onAddAnnouncement({
      title: formData.title,
      message: formData.message,
    })
    if (!saved) return

    setFormData({
      title: '',
      message: '',
    })
    setIsOpen(false)
  }

  return (
    <div className="announcement-form-container">
      {!isOpen ? (
        <button type="button" className="button button-primary post-announcement-button" onClick={() => setIsOpen(true)}>
          📢 Post Announcement
        </button>
      ) : (
        <form className="announcement-form" onSubmit={handleSubmit}>
          <div className="form-row">
            <input
              type="text"
              className="form-input"
              placeholder="Announcement title *"
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              required
              autoFocus
            />
          </div>

          <div className="form-row">
            <textarea
              className="form-textarea"
              placeholder="Write your announcement message..."
              value={formData.message}
              onChange={(e) => setFormData({ ...formData, message: e.target.value })}
              rows="4"
              required
            />
          </div>

          {error && <div className="form-error" role="alert">{error}</div>}
          <div className="form-row form-actions">
            <button type="submit" className="button button-primary" disabled={isSaving}>
              {isSaving ? 'Posting…' : 'Post Announcement'}
            </button>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setIsOpen(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  )
}

// Global announcements state indexed by projectId
function AnnouncementsSection({ projectId, canWrite, isProjectOwner, currentUserId }) {
  const [announcements, setAnnouncements] = useState([])
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const [announcementToDelete, setAnnouncementToDelete] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [editingAnnouncementId, setEditingAnnouncementId] = useState(null)
  const [editData, setEditData] = useState({ title: '', message: '' })
  const notify = useToast()

  useEffect(() => {
    const controller = new AbortController()
    getAnnouncements(projectId, controller.signal)
      .then((loaded) => setAnnouncements(loaded.map((item) => ({
        id: item.id,
        projectId,
        userId: item.user_id,
        creatorName: item.creator_name,
        title: item.title,
        message: item.content,
        createdAt: item.created_at,
      }))))
      .catch((loadError) => {
        if (loadError.name !== 'AbortError') setError(loadError.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false)
      })
    return () => controller.abort()
  }, [projectId])

  const handleAddAnnouncement = async (announcementData) => {
    setIsSaving(true)
    setError('')
    try {
      const created = await createAnnouncement(projectId, {
        title: announcementData.title,
        content: announcementData.message,
      })
      setAnnouncements((current) => [...current, {
        id: created.id,
        projectId,
        userId: created.user_id,
        creatorName: created.creator_name,
        title: created.title,
        message: created.content,
        createdAt: created.created_at,
      }])
      notify('Announcement posted')
      return true
    } catch (saveError) {
      setError(saveError.message)
      notify(saveError.message, 'error')
      return false
    } finally {
      setIsSaving(false)
    }
  }

  const handleEditAnnouncement = (announcement) => {
    setEditingAnnouncementId(announcement.id)
    setEditData({ title: announcement.title, message: announcement.message })
    setError('')
  }

  const handleSaveAnnouncementEdit = async () => {
    if (!editingAnnouncementId) return
    setIsSaving(true)
    setError('')
    try {
      const updated = await updateAnnouncement(editingAnnouncementId, {
        title: editData.title.trim(),
        content: editData.message.trim(),
      })
      setAnnouncements((current) => current.map((item) => item.id === updated.id
        ? { ...item, title: updated.title, message: updated.content }
        : item))
      setEditingAnnouncementId(null)
      notify('Announcement updated')
    } catch (saveError) {
      setError(saveError.message)
      notify(saveError.message, 'error')
    } finally {
      setIsSaving(false)
    }
  }

  const handleDeleteAnnouncement = async () => {
    if (!announcementToDelete) return
    setIsDeleting(true)
    try {
      await deleteAnnouncement(announcementToDelete.id)
      setAnnouncements((current) => current.filter((item) => item.id !== announcementToDelete.id))
      setAnnouncementToDelete(null)
      notify('Announcement deleted')
    } catch (deleteError) {
      setError(deleteError.message)
      notify(deleteError.message, 'error')
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <div className="section-content announcements-section">
      {error && <ErrorState title="Announcements couldn't be updated" message={error} />}
      <div className="announcements-header">
        <div className="announcements-info">
          <h3>Project Announcements</h3>
          <p className="announcements-subtitle">{isLoading ? 'Loading announcements…' : `${announcements.length} announcement${announcements.length !== 1 ? 's' : ''}`}</p>
        </div>
        {canWrite && <AnnouncementForm
          onAddAnnouncement={handleAddAnnouncement}
          isOpen={isFormOpen}
          setIsOpen={setIsFormOpen}
          isSaving={isSaving}
          error={error}
        />}
      </div>

      {isLoading ? <SkeletonCards count={2} /> : announcements.length === 0 && !error ? (
        <EmptyState icon="bell" title="No announcements yet" description="Share important updates with your team." />
      ) : (
        <div className="announcements-list">
          {announcements.map((announcement) => (
            <AnnouncementCard
              key={announcement.id}
              announcement={announcement}
              onDelete={(announcementId) => setAnnouncementToDelete(announcements.find((item) => item.id === announcementId))}
              onEdit={handleEditAnnouncement}
              canManage={isProjectOwner || announcement.userId === currentUserId}
              isEditing={editingAnnouncementId === announcement.id}
              editData={editData}
              setEditData={setEditData}
              onSaveEdit={handleSaveAnnouncementEdit}
              onCancelEdit={() => setEditingAnnouncementId(null)}
              isSaving={isSaving}
            />
          ))}
        </div>
      )}
      {announcementToDelete && <ConfirmDialog title="Delete announcement?" description={`This will permanently delete “${announcementToDelete.title}”.`} isPending={isDeleting} onCancel={() => setAnnouncementToDelete(null)} onConfirm={handleDeleteAnnouncement} />}
    </div>
  )
}

function SettingsSection({ project, onUpdate, onDelete }) {
  const [formData, setFormData] = useState({
    name: project.name,
    description: project.description || '',
    type: project.type,
    category: project.category || 'General',
    start_date: project.start_date || '',
    deadline: project.deadline || '',
    status: formatProjectStatus(project.status),
  })
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [error, setError] = useState('')
  const notify = useToast()

  const handleChange = (e) => {
    const { name, value } = e.target
    setFormData((previous) => ({ ...previous, [name]: value }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setIsSaving(true)
    setError('')
    try {
      await onUpdate({
        ...formData,
        name: formData.name.trim(),
        description: formData.description.trim(),
        category: formData.category.trim(),
        start_date: formData.start_date || null,
        deadline: formData.deadline || null,
      })
      notify('Project settings saved')
    } catch (saveError) {
      setError(saveError.message)
      notify(saveError.message, 'error')
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async () => {
    setIsDeleting(true)
    setError('')
    try {
      await onDelete()
    } catch (deleteError) {
      setError(deleteError.message)
      notify(deleteError.message, 'error')
      setIsDeleting(false)
    }
  }

  return (
    <div className="section-content settings-section">
      {error && <ErrorState title="Project settings couldn't be updated" message={error} />}
      <div className="settings-header">
        <div>
          <h3>Project Settings</h3>
          <p className="settings-subtitle">Update the details for this project.</p>
        </div>
      </div>

      <form className="settings-form" onSubmit={handleSubmit}>
        <div className="form-group">
          <label htmlFor="settings-name">Project Name</label>
          <input
            id="settings-name"
            name="name"
            className="form-input"
            value={formData.name}
            onChange={handleChange}
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="settings-description">Description</label>
          <textarea
            id="settings-description"
            name="description"
            className="form-textarea"
            value={formData.description}
            onChange={handleChange}
            rows="4"
          />
        </div>

        <div className="settings-form-grid">
          <div className="form-group">
            <label htmlFor="settings-type">Project Type</label>
            <select
              id="settings-type"
              name="type"
              className="form-select"
              value={formData.type}
              onChange={handleChange}
            >
              {!['Individual', 'Group'].includes(formData.type) && <option value={formData.type}>{formData.type}</option>}
              <option value="Individual">Individual</option>
              <option value="Group">Group</option>
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="settings-category">Category</label>
            <input id="settings-category" name="category" className="form-input" value={formData.category} onChange={handleChange} maxLength="80" required />
          </div>
          <div className="form-group">
            <label htmlFor="settings-status">Project Status</label>
            <select
              id="settings-status"
              name="status"
              className="form-select"
              value={formData.status}
              onChange={handleChange}
            >
              <option value="Planning">Planning</option>
              <option value="Active">Active</option>
              <option value="In Progress">In Progress</option>
              <option value="Completed">Completed</option>
              <option value="On Hold">On Hold</option>
            </select>
          </div>
        </div>

        <div className="settings-form-grid">
          <div className="form-group">
            <label htmlFor="settings-start-date">Start date</label>
            <input id="settings-start-date" name="start_date" className="form-input" type="date" value={formData.start_date} onChange={handleChange} />
          </div>
          <div className="form-group">
            <label htmlFor="settings-deadline">Deadline</label>
            <input id="settings-deadline" name="deadline" className="form-input" type="date" min={formData.start_date || undefined} value={formData.deadline} onChange={handleChange} />
          </div>
        </div>

        <div className="settings-actions">
          <button type="submit" className="primary-button" disabled={isSaving}>
            {isSaving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </form>

      <div className="settings-danger-zone">
        <div>
          <h4>Delete Project</h4>
          <p>Remove this project and all of its workspace data.</p>
        </div>
        <button
          type="button"
          className="delete-project-button"
          onClick={() => setIsDeleteDialogOpen(true)}
        >
          Delete Project
        </button>
      </div>

      {isDeleteDialogOpen && <ConfirmDialog
        title="Delete project?"
        description={`This will permanently delete ${project.name} and its workspace data.`}
        confirmLabel="Delete project"
        isPending={isDeleting}
        onCancel={() => setIsDeleteDialogOpen(false)}
        onConfirm={handleDelete}
      />}
    </div>
  )
}

const SECTIONS = [
  { id: 'overview', label: 'Overview', icon: 'grid' },
  { id: 'activity', label: 'Activity', icon: 'activity' },
  { id: 'tasks', label: 'Tasks', icon: 'check' },
  { id: 'members', label: 'Members', icon: 'users' },
  { id: 'discussion', label: 'Chat', icon: 'message' },
  { id: 'notes', label: 'Notes', icon: 'note' },
  { id: 'files', label: 'Files', icon: 'file' },
  { id: 'announcements', label: 'Announcements', icon: 'bell' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
]

function ProjectWorkspace() {
  const { projectId } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedSection = searchParams.get('section')
  const { user: currentUser } = useAuth()
  const [project, setProject] = useState(null)
  const [projectRole, setProjectRole] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [loadedProjectId, setLoadedProjectId] = useState('')
  const [loadVersion, setLoadVersion] = useState(0)
  const [projectProgress, setProjectProgress] = useState(project?.progress || 0)

  useEffect(() => {
    const controller = new AbortController()
    const loadProject = async () => {
      try {
        const nextProject = await getProject(projectId, controller.signal)
        const nextRole = nextProject.owner_id === currentUser.id
          ? 'owner'
          : (await getMembers(projectId, controller.signal))
            .find((member) => member.user_id === currentUser.id)?.role?.toLowerCase()
        if (!nextRole) throw new Error('You no longer have access to this project.')

        setProject({
          ...nextProject,
          accent: nextProject.accent || '#7c3aed',
          type: nextProject.type || 'Project',
        })
        setProjectRole(nextRole)
        setProjectProgress(nextProject.progress || 0)
        setLoadError('')
      } catch (error) {
        if (error.name !== 'AbortError') {
          setProject(null)
          setLoadError(error.message)
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadedProjectId(projectId)
          setIsLoading(false)
        }
      }
    }

    loadProject()

    return () => controller.abort()
  }, [currentUser.id, projectId, loadVersion])

  useEffect(() => {
    if (isLoading || loadedProjectId !== projectId || !project) return
    const requestedIsVisible = SECTIONS.some((section) => section.id === requestedSection)
      && (requestedSection !== 'settings' || projectRole === 'owner')
    if (requestedSection && !requestedIsVisible) {
      setSearchParams((current) => {
        const next = new URLSearchParams(current)
        next.delete('section')
        return next
      }, { replace: true })
    }
  }, [isLoading, loadedProjectId, project, projectId, projectRole, requestedSection, setSearchParams])

  const handleProgressUpdate = useCallback((newProgress) => {
    setProjectProgress(newProgress)
  }, [])

  if (isLoading || loadedProjectId !== projectId) {
    return (
      <div className="workspace-page">
        <SkeletonCards count={1} />
      </div>
    )
  }

  if (!project) {
    return (
      <div className="workspace-page">
        <div className="project-not-found">
          <h2>Project unavailable</h2>
          <ErrorState message={loadError || 'The project could not be found.'} onRetry={() => {
            setLoadedProjectId('')
            setLoadVersion((version) => version + 1)
          }} />
          <button className="button button-secondary" onClick={() => navigate('/projects')}>
            Back to Projects
          </button>
        </div>
      </div>
    )
  }

  const handleProjectUpdate = async (updates) => {
    const statusMap = {
      Planning: 'planning',
      Active: 'active',
      'In Progress': 'in_progress',
      Completed: 'completed',
      'On Hold': 'on_hold',
    }
    const updated = await updateProject(project.id, {
      name: updates.name,
      description: updates.description,
      type: updates.type,
      category: updates.category,
      start_date: updates.start_date || null,
      status: statusMap[updates.status] || updates.status,
      deadline: updates.deadline || null,
    })
    setProject((currentProject) => ({ ...currentProject, ...updated }))
  }

  const handleProjectDelete = async () => {
    await deleteProject(project.id)
    navigate('/projects')
  }

  const projectStatus = formatProjectStatus(project.status)
  const isProjectOwner = projectRole === 'owner'
  const canWrite = projectRole !== 'viewer'
  const visibleSections = SECTIONS.filter((section) => section.id !== 'settings' || isProjectOwner)
  const requestedIsVisible = visibleSections.some((section) => section.id === requestedSection)
  const activeSection = requestedIsVisible ? requestedSection : 'overview'
  const handleSectionChange = (section) => {
    if (!visibleSections.some((item) => item.id === section)) return
    if (requestedSection === section || (!requestedSection && section === 'overview')) return
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      if (section === 'overview') next.delete('section')
      else next.set('section', section)
      return next
    })
  }

  const renderSection = () => {
    switch (activeSection) {
      case 'overview':
        return <OverviewSection key={project.id} project={{ ...project, progress: projectProgress }} onProgressUpdate={handleProgressUpdate} onViewActivity={() => handleSectionChange('activity')} />
      case 'activity':
        return <ActivitySection key={project.id} projectId={project.id} />
      case 'discussion':
        return <DiscussionSection key={project.id} projectId={project.id} canWrite={canWrite} />
      case 'tasks':
        return (
          <TasksSection
            key={project.id}
            projectId={project.id}
            project={project}
            onProgressUpdate={handleProgressUpdate}
            canWrite={canWrite}
          />
        )
      case 'notes':
        return <NotesSection key={project.id} projectId={project.id} project={project} canWrite={canWrite} isProjectOwner={isProjectOwner} />
      case 'files':
        return <FilesSection key={project.id} projectId={project.id} project={project} canWrite={canWrite} isProjectOwner={isProjectOwner} currentUserId={currentUser.id} />
      case 'members':
        return <MembersSection key={project.id} projectId={project.id} project={project} isProjectOwner={isProjectOwner} />
      case 'announcements':
        return <AnnouncementsSection key={project.id} projectId={project.id} project={project} canWrite={canWrite} isProjectOwner={isProjectOwner} currentUserId={currentUser.id} />
      case 'settings':
        if (!isProjectOwner) return <ErrorState title="Owner permission required" message="Only the project owner can manage these settings." />
        return (
          <SettingsSection
            key={project.id}
            project={project}
            onUpdate={handleProjectUpdate}
            onDelete={handleProjectDelete}
          />
        )
      default:
        return <OverviewSection key={project.id} project={{ ...project, progress: projectProgress }} onProgressUpdate={handleProgressUpdate} onViewActivity={() => handleSectionChange('activity')} />
    }
  }

  return (
    <div className="workspace-page">
      <div className="workspace-header-full">
        <div className="workspace-header-top">
          <button className="back-button" onClick={() => navigate('/projects')}>
            ← Back to Projects
          </button>
        </div>

        <div className="workspace-header-content">
          <div className="header-left">
            <h1>{project.name}</h1>
            <div className="header-badges">
              <p className="workspace-project-description">{project.description}</p>
              <span
                className={`badge badge-status project-status-${projectStatus
                  .toLowerCase()
                  .replaceAll(' ', '-')}`}
              >
                {projectStatus}
              </span>
              {project.deadline && <span className="badge badge-deadline"><Icon name="calendar" size={14} /> {project.deadline}</span>}
            </div>
          </div>

          <div className="header-right">
            <div className="progress-card">
              <span className="progress-card-label">Progress</span>
              <div className="progress-card-value" style={{ color: project.accent }}>
                {projectProgress}%
              </div>
              <div className="progress-card-bar">
                <div
                  className="progress-card-fill"
                  style={{
                    width: `${projectProgress}%`,
                    background: project.accent,
                  }}
                ></div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <nav className="workspace-nav" aria-label="Project workspace sections">
        <div className="nav-container">
          {visibleSections.map((section) => (
            <button
              key={section.id}
              className={`nav-item ${activeSection === section.id ? 'active' : ''}`}
              onClick={() => handleSectionChange(section.id)}
              aria-current={activeSection === section.id ? 'page' : undefined}
            >
              <span className="nav-icon"><Icon name={section.icon} size={16} /></span>
              <span className="nav-label">{section.label}</span>
            </button>
          ))}
        </div>
      </nav>

      <div className="workspace-body">
        {renderSection()}
      </div>
    </div>
  )
}

export default ProjectWorkspace
