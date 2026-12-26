import { useCallback, useEffect, useState } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/useAuth.js'
import { deleteProject, getMembers, getProject, updateProject } from '../utils/api.js'
import Icon from '../components/Icon.jsx'
import { ErrorState, SkeletonCards } from '../components/PageStates.jsx'
import ActivitySection from './workspace/ActivitySection.jsx'
import AnnouncementsSection from './workspace/AnnouncementsSection.jsx'
import DiscussionSection from './workspace/DiscussionSection.jsx'
import FilesSection from './workspace/FilesSection.jsx'
import MembersSection from './workspace/MembersSection.jsx'
import NotesSection from './workspace/NotesSection.jsx'
import OverviewSection from './workspace/OverviewSection.jsx'
import SettingsSection from './workspace/SettingsSection.jsx'
import TasksSection from './workspace/TasksSection.jsx'
import { formatProjectStatus } from './workspace/progress.js'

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
      next.delete('thread')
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
        return <DiscussionSection owner={project.owner} key={project.id} projectId={project.id} canWrite={canWrite} />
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
