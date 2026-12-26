import { Link } from 'react-router-dom'
import Icon from './Icon.jsx'

function formatProjectStatus(status = 'planning') {
  return status.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function formatShortDate(value) {
  if (!value) return 'No deadline'
  const date = new Date(`${value.slice(0, 10)}T00:00:00`)
  return Number.isNaN(date.getTime())
    ? 'No deadline'
    : new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(date)
}

function ProjectCard({ project, members = [], compact = false }) {
  const memberCount = project.member_count ?? members.length
  const progress = Math.min(100, Math.max(0, Number(project.progress) || 0))
  const status = formatProjectStatus(project.status)

  return (
    <article className={`project-card${compact ? ' project-card-compact' : ''}`}>
      <div className="project-card-topline">
        <span className="project-card-icon"><Icon name="folder" size={18} /></span>
        <span className={`status-pill status-${status.toLowerCase().replaceAll(' ', '-')}`}>{status}</span>
      </div>
      <Link to={`/projects/${project.id}`} className="project-card-title">{project.name}</Link>
      <p className="project-card-description">{project.description || 'No project description yet.'}</p>
      <p className="project-card-category">{project.category || 'General'} · Owned by {project.owner?.name || 'Project owner'}</p>
      <div className="project-card-meta">
        <span><Icon name="calendar" size={15} />{formatShortDate(project.deadline)}</span>
        {members.length > 0 && (
          <div className="avatar-stack" aria-label={`${memberCount} project members`}>
            {members.slice(0, 4).map((member) => (
              <span className="avatar avatar-member" key={member.id} title={member.name}>
                {member.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}
              </span>
            ))}
            {memberCount > 4 && <span className="avatar avatar-overflow">+{memberCount - 4}</span>}
          </div>
        )}
      </div>
      <div className="project-progress">
        <div className="project-progress-label">
          <span>Progress</span><strong>{progress}%</strong>
        </div>
        <div
          className="progress-track"
          role="progressbar"
          aria-label={`${project.name} progress`}
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow={progress}
        >
          <span style={{ width: `${progress}%` }} />
        </div>
      </div>
      <Link className="project-card-link" to={`/projects/${project.id}`}>
        Open project <Icon name="arrowRight" size={15} />
      </Link>
    </article>
  )
}

export default ProjectCard