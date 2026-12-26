import { useEffect, useState } from 'react'
import { createTask, deleteTask, getMembers, getProjectTasks, updateTask } from '../../utils/api.js'
import TaskCalendar from './TaskCalendar.jsx'
import TaskThread from './TaskThread.jsx'
import { useSearchParams } from 'react-router-dom'
import ConfirmDialog from '../../components/ConfirmDialog.jsx'
import { EmptyState, ErrorState, SkeletonCards } from '../../components/PageStates.jsx'
import { useToast } from '../../components/ToastContext.js'
import { calculateTaskProgress } from './progress.js'

function TaskCard({ onOpen, task, usersById, onStatusChange, onEdit, onDelete, canWrite, isSaving }) {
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

      <button className="thread-link" onClick={() => onOpen(task.id)}>
        {task.checklist?.length > 0 && <span>{task.checklist.filter((item) => item.done).length}/{task.checklist.length} done &middot; </span>}
        Details &amp; comments
      </button>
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

function TaskModal({ date, task, users, onClose, onSubmit, isSaving, error }) {
  const [formData, setFormData] = useState({
    title: task?.title || '',
    description: task?.description || '',
    assigned_to: task?.assigned_to || '',
    priority: task?.priority || 'medium',
    status: task?.status || 'todo',
    deadline: task?.deadline || date || '',
    checklist: task?.checklist || [],
  })

  const updateField = (field, value) => setFormData((current) => ({ ...current, [field]: value }))

  const handleSubmit = (event) => {
    event.preventDefault()
    onSubmit({
      ...formData,
      checklist: formData.checklist.filter((item) => item.text.trim()),
      assigned_to: formData.assigned_to ? Number(formData.assigned_to) : null,
      deadline: formData.deadline || null,
    })
  }

  return (
    <div className="modal-overlay task-editor" onClick={isSaving ? undefined : onClose}>
      <div role="dialog" aria-modal="true" aria-label={task ? "Edit task" : "New task"} className="modal-content task-modal" onClick={(event) => event.stopPropagation()}>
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
          <fieldset className="check-items">
            <legend>Checklist</legend>
            {formData.checklist.map((item, i) => {
              const change = (patch) => updateField('checklist', formData.checklist.map((v, j) => j === i ? { ...v, ...patch } : v))
              return <div key={i}>
                <input type="checkbox" aria-label={'Complete step ' + (i + 1)} checked={item.done} onChange={(e) => change({ done: e.target.checked })} />
                <input aria-label={'Step ' + (i + 1)} placeholder="Describe this step" value={item.text} maxLength={160} onChange={(e) => change({ text: e.target.value })} />
                <button type="button" aria-label={'Remove step ' + (i + 1)} onClick={() => updateField('checklist', formData.checklist.filter((_, j) => i !== j))}>&times;</button>
              </div>
            })}
            <button type="button" disabled={formData.checklist.length >= 50}
              onClick={() => updateField('checklist', [...formData.checklist, { text: '', done: false }])}>+ Add step</button>
          </fieldset>
          {error && <p className="error-message">{error}</p>}
          <div className="modal-actions"><button type="button" className="button button-secondary" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary" disabled={isSaving}>{isSaving ? 'Saving...' : task ? 'Save Changes' : 'Create Task'}</button></div>
        </form>
      </div>
    </div>
  )
}

export default function TasksSection({ projectId, project, onProgressUpdate, canWrite }) {
  const [view, setView] = useState('Board')
  const [query, setQuery] = useState('')
  const [priority, setPriority] = useState('')
  const [assignee, setAssignee] = useState('')
  const [date, setDate] = useState('')
  const [params, setParams] = useSearchParams()
  const open = (id) => {
    const next = new URLSearchParams(params)
    if (id) next.set('thread', id)
    else next.delete('thread')
    setParams(next, { replace: true })
  }
  const create = (deadline = '') => {
    setDate(deadline)
    setFormError('')
    setIsCreating(true)
  }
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

  const selected = tasks.find((task) => String(task.id) === params.get('thread'))
  const visible = tasks.filter((task) =>
    (!priority || task.priority === priority) &&
    (!assignee || String(task.assigned_to || 'none') === assignee) &&
    task.title.toLowerCase().includes(query.trim().toLowerCase())
  )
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
        {canWrite && <button className="add-task-button" onClick={() => create()}>+ New Task</button>}
      </div>
      <div className="view-tools">
        <div className="view-switch">{['Board', 'List', 'Calendar'].map((name) =>
          <button key={name} aria-pressed={view === name} onClick={() => setView(name)}>{name}</button>)}</div>
        <input type="search" aria-label="Search tasks" placeholder="Search tasks..." value={query} onChange={(e) => setQuery(e.target.value)} />
        <select aria-label="Filter priority" value={priority} onChange={(e) => setPriority(e.target.value)}>
          <option value="">All priorities</option>
          {['low','medium','high','urgent'].map((v) => <option key={v}>{v}</option>)}
        </select>
        <select aria-label="Filter assignee" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
          <option value="">All assignees</option><option value="none">Unassigned</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </div>
      {selected && <TaskThread key={selected.id} task={selected} canWrite={canWrite} onClose={() => open(null)} />}
      {!isLoading && view === 'Calendar' && <TaskCalendar tasks={visible} onOpen={open} onCreate={canWrite ? create : null} />}
      {error && <ErrorState title="Task update failed" message={error} onRetry={refreshTasks} />}
      {isLoading && <SkeletonCards count={3} />}
      {!isLoading && !error && view !== 'Calendar' && tasks.length === 0 && <EmptyState icon="check" title="No tasks yet" description="Create the first task for this project." />}
      {!isLoading && tasks.length > 0 && !visible.length && <p>No tasks match these filters.</p>}
      {!isLoading && view !== 'Calendar' && visible.length > 0 && (
        <div className={view === 'Board' ? 'tasks-board' : 'task-rows'}>
          {columns.map(([status, label]) => {
            const group = visible.filter((task) => task.status === status)
            return (
              <div className={'task-column lane-' + status} key={status}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault()
                  const id = Number(event.dataTransfer.getData('text/plain'))
                  if (canWrite && id && !savingTaskId) handleStatusChange(id, status)
                }}>
                <div className="column-header"><h3>{label}</h3><span className="column-count">{group.length}</span></div>
                <div className="tasks-list">
                  {group.map((task) => (
                    <div key={task.id} draggable={canWrite} onDragStart={(event) => {
                      event.dataTransfer.setData('text/plain', String(task.id))
                      event.dataTransfer.effectAllowed = 'move'
                    }}>
                      <TaskCard task={task} usersById={usersById} onOpen={open}
                        onStatusChange={handleStatusChange}
                        onEdit={(value) => { setFormError(''); setEditingTask(value) }}
                        onDelete={() => setTaskToDelete(task)} canWrite={canWrite} isSaving={!!savingTaskId} />
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}
      {(isCreating || editingTask) && <TaskModal date={date} task={editingTask} users={users} onClose={() => { setIsCreating(false); setEditingTask(null) }} onSubmit={handleSubmit} isSaving={isSaving} error={formError} />}
      {taskToDelete && <ConfirmDialog title="Delete task?" description={`This will permanently delete “${taskToDelete.title}”.`} isPending={isDeleting} onCancel={() => setTaskToDelete(null)} onConfirm={handleDelete} />}
    </div>
  )
}
