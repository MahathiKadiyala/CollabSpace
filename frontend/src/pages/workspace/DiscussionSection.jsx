import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../auth/useAuth.js'
import { subscribe } from '../../utils/live.js'
import { createMessage, getMessages, getMembers } from '../../utils/api.js'
import { EmptyState, ErrorState, SkeletonCards } from '../../components/PageStates.jsx'
import { useToast } from '../../components/ToastContext.js'
import { formatLocalDateTime } from '../../utils/datetime.js'

function MessageBubble({ message, isCurrentUser }) {
  const author = message.senderName || (isCurrentUser ? 'You' : 'Unknown member')

  return (
    <div className={`message-bubble ${isCurrentUser ? 'current-user' : 'other-user'}`}>
      <div className="message-avatar" aria-hidden="true">{author.slice(0, 1).toUpperCase()}</div>
      <div className="message-content">
        <div className="message-header">
          <span className="message-author">{author}</span>
          <time className="message-time" dateTime={message.timestamp}>
            {formatLocalDateTime(message.timestamp)}
          </time>
        </div>
        <p className="message-text">{message.text}</p>
      </div>
    </div>
  )
}

// Global discussion state indexed by projectId
export default function DiscussionSection({ projectId, canWrite, owner }) {
  const { user: currentUser } = useAuth()
  const [messages, setMessages] = useState([])
  const [inputValue, setInputValue] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isSending, setIsSending] = useState(false)
  const [error, setError] = useState('')
  const notify = useToast()
  const [online, setOnline] = useState([])
  const [typing, setTyping] = useState('')
  const [members, setMembers] = useState([])
  const channel = useRef(null)
  const latestMessageId = useRef(0)

  useEffect(() => {
    const controller = new AbortController()
    let pollTimer
    let typingTimeout
    let connected = false
    getMembers(projectId, controller.signal).then(setMembers).catch(() => {})

    const refreshMessages = async (initial = false) => {
      try {
        const loaded = await getMessages(
          projectId,
          controller.signal,
          initial ? 0 : latestMessageId.current,
        )
        const mapped = loaded.map((message) => ({
          id: message.id,
          projectId,
          memberId: message.user_id,
          senderName: message.sender_name,
          text: message.content,
          timestamp: message.created_at,
        }))
        if (mapped.length) {
          latestMessageId.current = mapped.reduce(
            (latest, message) => Math.max(latest, message.id),
            latestMessageId.current,
          )
          setMessages((current) => {
            const existingIds = new Set(current.map((message) => message.id))
            return [...current, ...mapped.filter((message) => !existingIds.has(message.id))].sort((a, b) => a.id - b.id)
          })
        }
        setError('')
      } catch (loadError) {
        if (loadError.name !== 'AbortError') setError(loadError.message)
      } finally {
        if (initial && !controller.signal.aborted) setIsLoading(false)
      }
    }

    const live = subscribe({ project_id: projectId }, (event) => {
      if (event.type === 'connected') connected = true
      if (event.type === 'offline') {
        connected = false
        setOnline([])
      }
      if (event.type === 'connected' || event.type === 'refresh') refreshMessages()
      if (event.type === 'presence') setOnline(event.online)
      if (event.type === 'typing') {
        setTyping(event.name)
        clearTimeout(typingTimeout)
        typingTimeout = setTimeout(() => setTyping(''), 2400)
      }
    })
    channel.current = live
    refreshMessages(true).finally(() => {
      if (!controller.signal.aborted) {
        pollTimer = window.setInterval(() => { if (!connected) refreshMessages() }, 4000)
      }
    })
    return () => {
      live.close()
      clearTimeout(typingTimeout)
      controller.abort()
      window.clearInterval(pollTimer)
    }
  }, [projectId])

  const handleSendMessage = async (e) => {
    e.preventDefault()
    if (!inputValue.trim()) return

    setIsSending(true)
    setError('')
    try {
      const created = await createMessage(projectId, inputValue.trim())
      setMessages((current) => current.some((item) => item.id === created.id) ? current : [...current, {
        id: created.id,
        projectId,
        memberId: created.user_id,
        senderName: created.sender_name,
        text: created.content,
        timestamp: created.created_at,
      }])
      setInputValue('')
      setError('')
    } catch (sendError) {
      setError(sendError.message)
      notify(sendError.message, 'error')
    } finally {
      setIsSending(false)
    }

    // Auto-scroll to bottom
    window.setTimeout(() => {
      const messagesContainer = document.querySelector('.messages-container')
      if (messagesContainer) {
        messagesContainer.scrollTop = messagesContainer.scrollHeight
      }
    }, 0)
  }

  return (
    <div className="section-content discussion-section">
      <div className="presence" title={online.join(', ')}>
        {online.length ? online.length + ' in chat  /  ' + online.join(', ') : 'Project chat'}
      </div>
      <div className="messages-container">
        {isLoading ? (
          <SkeletonCards count={2} />
        ) : error && messages.length === 0 ? (
          <ErrorState title="Messages couldn't be loaded" message={error} />
        ) : messages.length === 0 ? (
          <EmptyState icon="message" title="No discussions yet" description="Start a discussion to collaborate with your team." />
        ) : (
          messages.map((message) => (
            <MessageBubble
              key={message.id}
              message={message}
              isCurrentUser={message.memberId === currentUser.id}
            />
          ))
        )}
      </div>
      {error && messages.length > 0 && <ErrorState message={error} />}

      <small aria-live="polite">{typing ? typing + ' is typing...' : ''}</small>
      {canWrite && inputValue.endsWith('@') && <div className="mention-menu">
        {[owner, ...members].filter((member) => member?.email && member.email !== currentUser.email).map((member) =>
          <button type="button" key={member.email} onClick={() => setInputValue(inputValue + member.email + ' ')}>{member.name}</button>
        )}
      </div>}
      <form className="message-input-form" onSubmit={handleSendMessage}>
        <input
          type="text"
          className="message-input"
          placeholder="Type your message..."
          value={inputValue}
          onChange={(e) => { setInputValue(e.target.value); channel.current?.typing() }}
          aria-label="Message"
          disabled={!canWrite || isLoading || isSending}
        />
        <button type="submit" className="send-button" disabled={!canWrite || isLoading || isSending || !inputValue.trim()}>
          <span>{isSending ? 'Sending…' : 'Send'}</span>
        </button>
      </form>
    </div>
  )
}
