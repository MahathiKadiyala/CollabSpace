import { useEffect, useState } from 'react'
import { getMembers, getProjectTasks } from '../../utils/api.js'
import Icon from '../../components/Icon.jsx'
import { EmptyState, ErrorState } from '../../components/PageStates.jsx'
import { formatLocalDateTime } from '../../utils/datetime.js'
import { formatProjectStatus, calculateTaskProgress } from './progress.js'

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

export default function OverviewSection({ project, onProgressUpdate, onViewActivity }) {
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
