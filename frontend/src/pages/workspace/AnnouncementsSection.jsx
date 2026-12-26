import { useEffect, useState } from 'react'
import { createAnnouncement, deleteAnnouncement, getAnnouncements, updateAnnouncement } from '../../utils/api.js'
import ConfirmDialog from '../../components/ConfirmDialog.jsx'
import { EmptyState, ErrorState, SkeletonCards } from '../../components/PageStates.jsx'
import { useToast } from '../../components/ToastContext.js'
import { formatLocalDateTime } from '../../utils/datetime.js'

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
export default function AnnouncementsSection({ projectId, canWrite, isProjectOwner, currentUserId }) {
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
