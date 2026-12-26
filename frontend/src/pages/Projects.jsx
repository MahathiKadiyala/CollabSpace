import { useCallback, useEffect, useMemo, useState } from 'react'
import { createProject, getMembers, getProjects } from '../utils/api.js'
import Icon from '../components/Icon.jsx'
import ProjectCard from '../components/Projectcard.jsx'
import { EmptyState, ErrorState, PageTitle, SkeletonCards } from '../components/PageStates.jsx'
import { useToast } from '../components/ToastContext.js'

const EMPTY_FORM = { name: '', description: '', type: 'Group', category: 'General', status: 'planning', start_date: '', deadline: '' }

function CreateProjectDialog({ onClose, onCreated }) {
  const [form, setForm] = useState(EMPTY_FORM)
  const [error, setError] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  const update = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
    setError('')
  }

  const submit = async (event) => {
    event.preventDefault()
    setIsSaving(true)
    setError('')
    try {
      await createProject({
        ...form,
        start_date: form.start_date || null,
        deadline: form.deadline || null,
      })
      await onCreated()
      onClose()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !isSaving) onClose()
    }}>
      <section className="form-dialog" role="dialog" aria-modal="true" aria-labelledby="create-project-title">
        <div className="dialog-heading">
          <div>
            <p className="eyebrow">New workspace</p>
            <h2 id="create-project-title">Create a project</h2>
          </div>
          <button type="button" className="icon-button" aria-label="Close dialog" onClick={onClose} disabled={isSaving}>
            <Icon name="close" />
          </button>
        </div>
        <form className="form-stack" onSubmit={submit}>
          <label className="field">
            <span>Project name <b>*</b></span>
            <input name="name" value={form.name} onChange={update} required maxLength="150" autoFocus placeholder="e.g. Campus Connect" />
          </label>
          <label className="field">
            <span>Description</span>
            <textarea name="description" value={form.description} onChange={update} rows="3" placeholder="What are you building together?" />
          </label>
          <div className="field-row">
            <label className="field">
              <span>Project type</span>
              <select name="type" value={form.type} onChange={update}>
                <option value="Group">Group</option>
                <option value="Individual">Individual</option>
              </select>
            </label>
            <label className="field">
              <span>Category</span>
              <input name="category" value={form.category} onChange={update} maxLength="80" />
            </label>
            <label className="field">
              <span>Status</span>
              <select name="status" value={form.status} onChange={update}>
                <option value="planning">Planning</option>
                <option value="active">Active</option>
                <option value="in_progress">In progress</option>
                <option value="on_hold">On hold</option>
                <option value="completed">Completed</option>
              </select>
            </label>
          </div>
          <div className="field-row">
            <label className="field">
              <span>Start date <small>Optional</small></span>
              <input type="date" name="start_date" value={form.start_date} onChange={update} />
            </label>
            <label className="field">
              <span>Target date <small>Optional</small></span>
              <input type="date" name="deadline" value={form.deadline} onChange={update} min={form.start_date || undefined} />
            </label>
          </div>
          {error && <p className="inline-error" role="alert">{error}</p>}
          <div className="dialog-actions">
            <button type="button" className="button button-secondary" onClick={onClose} disabled={isSaving}>Cancel</button>
            <button type="submit" className="button button-primary" disabled={isSaving}>
              <Icon name="plus" size={16} />{isSaving ? 'Creating…' : 'Create project'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

function Projects() {
  const notify = useToast()
  const [projects, setProjects] = useState([])
  const [membersByProject, setMembersByProject] = useState({})
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [typeFilter, setTypeFilter] = useState('all')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [sort, setSort] = useState('recent')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [isDialogOpen, setIsDialogOpen] = useState(false)

  const loadProjects = useCallback(async (signal) => {
    try {
      const loaded = await getProjects(signal)
      const memberships = await Promise.all(loaded.map(async (project) => {
        const members = await getMembers(project.id, signal)
        return [project.id, members.map((membership) => ({
          id: membership.id,
          name: membership.name || 'Unknown member',
        }))]
      }))
      setProjects(loaded)
      setMembersByProject(Object.fromEntries(memberships))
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
    loadProjects(controller.signal)
    return () => controller.abort()
  }, [loadProjects])

  const retryLoadProjects = () => {
    setIsLoading(true)
    setError('')
    loadProjects()
  }

  const visibleProjects = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase()
    return projects
      .filter((project) => {
        const matchesSearch = `${project.name} ${project.description || ''}`.toLowerCase().includes(normalizedSearch)
        const matchesStatus = statusFilter === 'all' || project.status === statusFilter
        const matchesType = typeFilter === 'all' || project.type === typeFilter
        const matchesCategory = categoryFilter === 'all' || (project.category || 'General') === categoryFilter
        return matchesSearch && matchesStatus && matchesType && matchesCategory
      })
      .sort((a, b) => {
        if (sort === 'deadline') return (a.deadline || '9999').localeCompare(b.deadline || '9999')
        if (sort === 'progress') return (b.progress || 0) - (a.progress || 0)
        return new Date(b.created_at || 0) - new Date(a.created_at || 0)
      })
  }, [projects, search, statusFilter, typeFilter, categoryFilter, sort])

  const categories = useMemo(
    () => [...new Set(projects.map((project) => project.category || 'General'))].sort(),
    [projects],
  )

  const handleCreated = async () => {
    setIsLoading(true)
    await loadProjects()
    notify('Project created')
  }

  return (
    <div className="page-content">
      <PageTitle
        eyebrow="Your workspace"
        title="Projects"
        description="A clear view of the work your team is moving forward."
        action={<button className="button button-primary" onClick={() => setIsDialogOpen(true)}><Icon name="plus" size={17} /> New project</button>}
      />

      <section className="surface projects-toolbar" aria-label="Project filters">
        <label className="search-field">
          <Icon name="search" size={18} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search projects" aria-label="Search projects" />
        </label>
        <label className="select-field">
          <span className="sr-only">Filter project status</span>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="all">All statuses</option>
            <option value="planning">Planning</option>
            <option value="active">Active</option>
            <option value="in_progress">In progress</option>
            <option value="on_hold">On hold</option>
            <option value="completed">Completed</option>
          </select>
        </label>
        <label className="select-field">
          <span className="sr-only">Filter project type</span>
          <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
            <option value="all">All types</option>
            <option value="Group">Group</option>
            <option value="Individual">Individual</option>
          </select>
        </label>
        <label className="select-field">
          <span className="sr-only">Filter project category</span>
          <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
            <option value="all">All categories</option>
            {categories.map((category) => <option value={category} key={category}>{category}</option>)}
          </select>
        </label>
        <label className="select-field">
          <span className="sr-only">Sort projects</span>
          <select value={sort} onChange={(event) => setSort(event.target.value)}>
            <option value="recent">Recently created</option>
            <option value="deadline">Upcoming deadline</option>
            <option value="progress">Most progress</option>
          </select>
        </label>
      </section>

      {isLoading && <SkeletonCards count={6} />}
      {!isLoading && error && <ErrorState title="Projects couldn't be loaded" message={error} onRetry={retryLoadProjects} />}
      {!isLoading && !error && visibleProjects.length === 0 && (
        <EmptyState
          icon="folder"
          title={projects.length ? 'No projects match those filters' : 'Your first project starts here'}
          description={projects.length ? 'Try another search or clear a filter.' : 'Create a project to give your team a shared place to plan and collaborate.'}
          action={!projects.length && <button className="button button-primary" onClick={() => setIsDialogOpen(true)}><Icon name="plus" size={16} /> Create a project</button>}
        />
      )}
      {!isLoading && !error && visibleProjects.length > 0 && (
        <div className="project-grid">
          {visibleProjects.map((project) => (
            <ProjectCard key={project.id} project={project} members={membersByProject[project.id] || []} />
          ))}
        </div>
      )}
      {!isLoading && !error && projects.length > 0 && visibleProjects.length > 0 && (
        <p className="results-count">Showing {visibleProjects.length} of {projects.length} projects</p>
      )}
      {isDialogOpen && <CreateProjectDialog onClose={() => setIsDialogOpen(false)} onCreated={handleCreated} />}
    </div>
  )
}

export default Projects
