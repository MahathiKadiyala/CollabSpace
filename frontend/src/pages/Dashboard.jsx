import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../components/Icon.jsx'
import ProjectCard from '../components/Projectcard.jsx'
import { EmptyState, ErrorState, PageTitle, SectionTitle, Skeleton, SkeletonCards } from '../components/PageStates.jsx'
import { getDashboardSummary, getMyTasks, getProjects } from '../utils/api.js'
import { formatLocalDateTime, parseUtcDate } from '../utils/datetime.js'

function dateOnly(value) {
  if (!value) return null
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00`)
  return Number.isNaN(date.getTime()) ? null : date
}

function formatDate(value) {
  const date = dateOnly(value)
  return date ? new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(date) : 'No date'
}

function Dashboard() {
  const [projects, setProjects] = useState([])
  const [tasks, setTasks] = useState([])
  const [summary, setSummary] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')

  const loadDashboard = useCallback(async (signal) => {
    try {
      const [loadedProjects, loadedTasks, loadedSummary] = await Promise.all([
        getProjects(signal),
        getMyTasks(signal),
        getDashboardSummary(signal),
      ])
      setProjects(loadedProjects)
      setTasks(loadedTasks)
      setSummary(loadedSummary)
      setError('')
    } catch (loadError) {
      if (loadError.name !== 'AbortError') setError(loadError.message)
    } finally {
      if (!signal?.aborted) setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    // The loader writes state only after its async API requests settle.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadDashboard(controller.signal)
    return () => controller.abort()
  }, [loadDashboard])

  const retryDashboard = () => {
    setIsLoading(true)
    setError('')
    loadDashboard()
  }

  const projectById = useMemo(() => new Map(projects.map((project) => [project.id, project])), [projects])
  const recentProjects = useMemo(
    () => [...projects].sort((a, b) => (parseUtcDate(b.created_at)?.getTime() || 0) - (parseUtcDate(a.created_at)?.getTime() || 0)).slice(0, 3),
    [projects],
  )
  const openTasks = useMemo(() => tasks.filter((task) => task.status !== 'completed').slice(0, 5), [tasks])
  const upcomingDeadlines = summary?.upcoming_deadlines || []
  const recentActivity = summary?.recent_activity || []

  const metrics = [
    { label: 'Total projects', value: summary?.total_projects || 0, icon: 'folder', tone: 'violet' },
    { label: 'Active projects', value: summary?.active_projects || 0, icon: 'grid', tone: 'blue' },
    { label: 'Completed projects', value: summary?.completed_projects || 0, icon: 'spark', tone: 'green' },
    { label: 'Assigned to me', value: summary?.assigned_tasks || 0, icon: 'check', tone: 'blue' },
    { label: 'Pending tasks', value: summary?.pending_tasks || 0, icon: 'clock', tone: 'orange' },
    { label: 'Completed tasks', value: summary?.completed_tasks || 0, icon: 'spark', tone: 'green' },
    { label: 'Upcoming dates', value: upcomingDeadlines.length, icon: 'calendar', tone: 'orange' },
  ]

  return (
    <div className="page-content dashboard-content">
      <PageTitle
        eyebrow="Your workspace"
        title="Good work starts with a clear view."
        description="Track projects, keep tasks moving, and stay ahead of the next deadline."
        action={<Link className="button button-primary" to="/projects"><Icon name="plus" size={17} /> Create project</Link>}
      />

      {error && <ErrorState title="Dashboard data couldn't be loaded" message={error} onRetry={retryDashboard} />}

      {isLoading ? (
        <div className="metric-grid">
          {metrics.map((metric) => <Skeleton className="metric-skeleton" key={metric.label} />)}
        </div>
      ) : !error && (
        <section className="metric-grid" aria-label="Workspace overview">
          {metrics.map((metric) => (
            <article className="metric-card" key={metric.label}>
              <span className={`metric-icon metric-icon-${metric.tone}`}><Icon name={metric.icon} size={19} /></span>
              <div><p>{metric.label}</p><strong>{metric.value}</strong></div>
              <span className="metric-card-foot">From your workspace</span>
            </article>
          ))}
        </section>
      )}

      <div className="dashboard-grid">
        <section className="surface dashboard-panel dashboard-projects-panel">
          <SectionTitle
            title="Recent projects"
            description="Pick up where your team left off."
            action={<Link className="text-link" to="/projects">All projects <Icon name="arrowRight" size={15} /></Link>}
          />
          {isLoading ? <SkeletonCards count={3} /> : error ? null : recentProjects.length ? (
            <div className="project-grid project-grid-dashboard">
              {recentProjects.map((project) => <ProjectCard key={project.id} project={project} compact />)}
            </div>
          ) : (
            <EmptyState
              icon="folder"
              title="No projects yet"
              description="Create a project to give your team a shared place to plan and collaborate."
              action={<Link className="button button-primary" to="/projects"><Icon name="plus" size={16} /> Create project</Link>}
            />
          )}
        </section>

        <section className="surface dashboard-panel">
          <SectionTitle
            title="Upcoming deadlines"
            description="The next dates on your project calendar."
          />
          {isLoading ? (
            <div className="list-skeletons">{[1, 2, 3].map((item) => <Skeleton className="list-skeleton" key={item} />)}</div>
          ) : error ? null : upcomingDeadlines.length ? (
            <ul className="deadline-list">
              {upcomingDeadlines.map((item) => (
                <li key={item.id}>
                  <span className="deadline-date">{formatDate(item.date)}</span>
                  <span className="deadline-marker"><Icon name="calendar" size={16} /></span>
                  <span className="deadline-copy">
                    <Link to={`/projects/${item.project_id}`}>{item.title}</Link>
                    <small>{item.kind}</small>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon="calendar" title="No upcoming deadlines" description="Projects and open tasks with due dates will show up here." />
          )}
        </section>

        <section className="surface dashboard-panel">
          <SectionTitle
            title="My tasks"
            description="Tasks assigned to you across accessible projects."
            action={<Link className="text-link" to="/tasks">View tasks <Icon name="arrowRight" size={15} /></Link>}
          />
          {isLoading ? (
            <div className="list-skeletons">{[1, 2, 3].map((item) => <Skeleton className="list-skeleton" key={item} />)}</div>
          ) : error ? null : openTasks.length ? (
            <ul className="task-preview-list">
              {openTasks.map((task) => (
                <li key={task.id}>
                  <span className={`task-status-dot task-status-${task.status}`} />
                  <div className="task-preview-copy">
                    <strong>{task.title}</strong>
                    <span>{projectById.get(task.project_id)?.name || `Project ${task.project_id}`}</span>
                  </div>
                  <span className="task-preview-date">{task.deadline ? formatDate(task.deadline) : '—'}</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon="check" title="You're all caught up" description="No open tasks are currently assigned to you." />
          )}
        </section>

        <section className="surface dashboard-panel">
          <SectionTitle
            title="Recent activity"
            description="A timeline of important team updates."
          />
          {isLoading ? (
            <div className="list-skeletons">{[1, 2, 3].map((item) => <Skeleton className="list-skeleton" key={item} />)}</div>
          ) : error ? null : recentActivity.length ? (
            <ol className="activity-feed dashboard-activity-feed">
              {recentActivity.map((activity) => (
                <li className="activity-item" key={activity.id}>
                  <span className="activity-icon" aria-hidden="true">
                    <Icon name={activity.event_type.startsWith('task') ? 'check' : activity.event_type === 'message_sent' ? 'message' : 'activity'} size={15} />
                  </span>
                  <div className="activity-content">
                    <div className="activity-header">
                      <span className="activity-author">{activity.actor_name}</span>
                      <span className="activity-action">{activity.description}</span>
                      <Link to={`/projects/${activity.project_id}?section=activity`}>{activity.project_name}</Link>
                    </div>
                    <time className="activity-time" dateTime={activity.created_at}>
                      {formatLocalDateTime(activity.created_at)}
                    </time>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <EmptyState
              icon="activity"
              title="No recent activity"
              description="Project and collaboration updates will appear here."
            />
          )}
        </section>
      </div>
    </div>
  )
}

export default Dashboard
