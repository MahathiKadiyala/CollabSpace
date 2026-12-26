import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../components/Icon.jsx'
import { EmptyState, ErrorState, PageTitle, Skeleton } from '../components/PageStates.jsx'
import { useToast } from '../components/ToastContext.js'
import { formatLocalDateTime, parseUtcDate } from '../utils/datetime.js'
import {
  dispatchNotificationsUpdated,
  getInvitations,
  getNotifications,
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
  respondToInvitation,
} from '../utils/api.js'

function Notifications() {
  const [offset, setOffset] = useState(0)
  const [more, setMore] = useState(false)
  const [unread, setUnread] = useState(0)
  const notify = useToast()
  const [notifications, setNotifications] = useState([])
  const [invitations, setInvitations] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [pendingId, setPendingId] = useState(null)
  const [isMarkingAll, setIsMarkingAll] = useState(false)

  const loadNotifications = useCallback(async (signal) => {
    try {
      const [loadedNotifications, loadedInvitations, counts] = await Promise.all([
        getNotifications(signal, offset, 26),
        getInvitations(signal),
        getUnreadNotificationCount(signal),
      ])
      if (signal?.aborted) return
      setUnread(counts.unread_count)
      setMore(loadedNotifications.length > 25)
      setNotifications(loadedNotifications.slice(0, 25))
      setInvitations(loadedInvitations)
      setError('')
    } catch (loadError) {
      if (loadError.name !== 'AbortError') setError(loadError.message)
    } finally {
      if (!signal?.aborted) setIsLoading(false)
    }
  }, [offset])

  useEffect(() => {
    const controller = new AbortController()
    Promise.resolve().then(() => {
      if (!controller.signal.aborted) return loadNotifications(controller.signal)
      return undefined
    })
    const refresh = () => loadNotifications(controller.signal)
    window.addEventListener('collabspace:notifications-updated', refresh)
    const timer = window.setInterval(() => {
      if (!controller.signal.aborted) loadNotifications(controller.signal)
    }, 30000)
    return () => {
      window.removeEventListener('collabspace:notifications-updated', refresh)
      controller.abort()
      window.clearInterval(timer)
    }
  }, [loadNotifications])

  const invitationById = useMemo(
    () => new Map(invitations.map((invitation) => [invitation.id, invitation])),
    [invitations],
  )

  const rows = useMemo(() => {
    const notificationInvitationIds = new Set(
      notifications
        .filter((notification) => notification.kind === 'project_invitation')
        .map((notification) => notification.related_id),
    )
    const invitationFallbacks = invitations
      .filter((invitation) => offset === 0 && !notificationInvitationIds.has(invitation.id))
      .map((invitation) => ({
        id: `invitation-${invitation.id}`,
        kind: 'project_invitation',
        title: 'Project invitation',
        message: `${invitation.inviter_name} invited you to ${invitation.project_name} as a ${invitation.role}.`,
        related_id: invitation.id,
        project_id: invitation.project_id,
        created_at: invitation.created_at,
        is_read: false,
        link: null,
      }))
    return [...notifications, ...invitationFallbacks]
      .sort((left, right) => (parseUtcDate(right.created_at)?.getTime() || 0) - (parseUtcDate(left.created_at)?.getTime() || 0))
  }, [invitations, notifications, offset])

  const respond = async (notification, invitation, accept) => {
    setPendingId(notification.id)
    try {
      await respondToInvitation(invitation.id, accept)
      setInvitations((current) => current.filter((item) => item.id !== invitation.id))
      setNotifications((current) => current.map((item) =>
        item.kind === 'project_invitation' && item.related_id === invitation.id ? { ...item, is_read: true } : item
      ))
      dispatchNotificationsUpdated()
      notify(accept ? `Joined ${invitation.project_name}` : 'Invitation declined')
    } catch (responseError) {
      setError(responseError.message)
      notify(responseError.message, 'error')
    } finally {
      setPendingId(null)
    }
  }

  const markRead = async (notification) => {
    setPendingId(notification.id)
    try {
      await markNotificationRead(notification.id)
      setNotifications((current) => current.map((item) =>
        item.id === notification.id ? { ...item, is_read: true } : item
      ))
      dispatchNotificationsUpdated()
      setUnread((count) => Math.max(0, count - 1))
    } catch (readError) {
      setError(readError.message)
      notify(readError.message, 'error')
    } finally {
      setPendingId(null)
    }
  }

  const markAllRead = async () => {
    setIsMarkingAll(true)
    try {
      await markAllNotificationsRead()
      setNotifications((current) => current.map((item) => ({ ...item, is_read: true })))
      dispatchNotificationsUpdated()
      setUnread(0)
    } catch (readError) {
      setError(readError.message)
      notify(readError.message, 'error')
    } finally {
      setIsMarkingAll(false)
    }
  }

  const retry = () => {
    setIsLoading(true)
    loadNotifications()
  }
  const hasUnread = unread > 0 || notifications.some((notification) => !notification.is_read)

  return (
    <div className="page-content">
      <PageTitle
        eyebrow="Stay in the loop"
        title="Notifications"
        description="Project invitations and collaboration updates from your workspace."
        action={hasUnread && (
          <button
            className="button button-secondary"
            type="button"
            onClick={markAllRead}
            disabled={isMarkingAll}
          >
            {isMarkingAll ? 'Saving…' : 'Mark all as read'}
          </button>
        )}
      />
      {error && <ErrorState title="Notifications couldn't be loaded" message={error} onRetry={retry} />}
      {isLoading ? (
        <section className="surface notification-list" aria-label="Loading notifications">
          {[1, 2].map((item) => <Skeleton className="list-skeleton" key={item} />)}
        </section>
      ) : !error && rows.length === 0 ? (
        <section className="surface notification-placeholder">
          <EmptyState
            icon="bell"
            title="You're all caught up"
            description="Project invitations and collaboration updates will appear here."
            action={<Link className="button button-secondary" to="/projects"><Icon name="folder" size={16} /> Browse projects</Link>}
          />
        </section>
      ) : !error && (
        <section className="notification-list" aria-label="Notifications">
          {rows.map((notification) => {
            const invitation = notification.kind === 'project_invitation'
              ? invitationById.get(notification.related_id)
              : null
            return (
              <article
                className={`surface notification-card${notification.is_read ? ' notification-read' : ' notification-unread'}`}
                key={notification.id}
              >
                <div className="notification-content">
                  <div className="notification-heading">
                    <p className="eyebrow">{notification.kind.replaceAll('_', ' ')}</p>
                    {!notification.is_read && <span className="notification-unread-label">Unread</span>}
                  </div>
                  <h2>{notification.title}</h2>
                  <p>{notification.message}</p>
                  <time dateTime={notification.created_at}>
                    {formatLocalDateTime(notification.created_at)}
                  </time>
                </div>
                {invitation ? (
                  <div className="invitation-actions">
                    <button
                      className="button button-secondary"
                      type="button"
                      disabled={pendingId === notification.id}
                      onClick={() => respond(notification, invitation, false)}
                    >
                      Decline
                    </button>
                    <button
                      className="button button-primary"
                      type="button"
                      disabled={pendingId === notification.id}
                      onClick={() => respond(notification, invitation, true)}
                    >
                      {pendingId === notification.id ? 'Saving…' : 'Accept invitation'}
                    </button>
                  </div>
                ) : (
                  <div className="notification-actions">
                    {notification.link && <Link className="button button-secondary" to={notification.link}>Open project</Link>}
                    {!notification.is_read && Number.isInteger(notification.id) && (
                      <button
                        className="button button-secondary"
                        type="button"
                        disabled={pendingId === notification.id}
                        onClick={() => markRead(notification)}
                      >
                        {pendingId === notification.id ? 'Saving…' : 'Mark as read'}
                      </button>
                    )}
                  </div>
                )}
              </article>
            )
          })}
        </section>
      )}
      {(offset > 0 || more) && (
        <nav aria-label="Notification pages">
          <button className="button button-secondary" disabled={!offset || isLoading}
            onClick={() => { setIsLoading(true); setOffset(offset - 25) }}>Newer</button>
          <button className="button button-secondary" disabled={!more || isLoading}
            onClick={() => { setIsLoading(true); setOffset(offset + 25) }}>Older</button>
        </nav>
      )}
    </div>
  )
}

export default Notifications
