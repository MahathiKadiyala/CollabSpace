import { useEffect, useRef, useState } from 'react'
import { getComments, postComment } from '../../utils/api.js'
import { subscribe } from '../../utils/live.js'
import { formatLocalDateTime } from '../../utils/datetime.js'

export default function TaskThread({ task, canWrite, onClose }) {
  const dialog = useRef(null)
  const [rows, setRows] = useState([])
  const [error, setError] = useState('')
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    dialog.current.showModal()
    const controller = new AbortController()
    const refresh = () => getComments(task.id, controller.signal)
      .then(setRows).catch((err) => { if (!controller.signal.aborted) setError(err.message) })
    refresh()
    const live = subscribe({ task_id: task.id }, ({ type }) => {
      if (type === 'connected' || type === 'refresh') refresh()
    })
    const timer = setInterval(refresh, 30000)
    return () => {
      clearInterval(timer)
      controller.abort()
      live.close()
    }
  }, [task.id])

  async function send(e) {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      await postComment(task.id, draft.trim())
      setDraft('')
      setRows(await getComments(task.id))
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }
  return (
    <dialog className="task-thread" ref={dialog} onCancel={onClose} aria-label="Task discussion">
      <button className="modal-close" aria-label="Close discussion" onClick={onClose}>&times;</button>
      <small>{task.deadline || 'No deadline'} &middot; {task.status.replaceAll('_', ' ')}</small>
      <h2>{task.title}</h2>
      <p>{task.description}</p>
      {task.checklist?.map((item, i) => <p key={i}>{item.done ? '\u2713' : '\u25cb'} {item.text}</p>)}
      <h3>Comments</h3>
      {!rows.length && <p>No comments yet.</p>}
      {rows.map((row) => <div className="thread-entry" key={row.id}>
        <strong>{row.author}</strong> <small>{formatLocalDateTime(row.created_at)}</small>
        <p>{row.content}</p>
      </div>)}
      {error && <p role="alert">{error}</p>}
      {canWrite && <form onSubmit={send}>
        <textarea aria-label="Comment" placeholder="Add a comment..." value={draft} maxLength={2000}
          disabled={saving} onChange={(e) => setDraft(e.target.value)} />
        <button className="button button-primary" disabled={saving || !draft.trim()}>Post comment</button>
      </form>}
    </dialog>
  )
}
