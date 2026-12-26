import { useEffect, useState } from 'react'
import { useAuth } from '../../auth/useAuth.js'
import { createNote, deleteNote, getNotes, updateNote } from '../../utils/api.js'
import ConfirmDialog from '../../components/ConfirmDialog.jsx'
import { EmptyState, ErrorState, SkeletonCards } from '../../components/PageStates.jsx'
import { useToast } from '../../components/ToastContext.js'
import { formatLocalDateTime } from '../../utils/datetime.js'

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
export default function NotesSection({ projectId, canWrite, isProjectOwner }) {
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
