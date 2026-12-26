import { useState } from 'react'
import ConfirmDialog from '../../components/ConfirmDialog.jsx'
import { ErrorState } from '../../components/PageStates.jsx'
import { useToast } from '../../components/ToastContext.js'
import { formatProjectStatus } from './progress.js'

export default function SettingsSection({ project, onUpdate, onDelete }) {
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
