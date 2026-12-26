import { useCallback, useEffect, useState } from 'react'
import { getProjectActivity } from '../../utils/api.js'
import Icon from '../../components/Icon.jsx'
import { EmptyState, ErrorState, SkeletonCards } from '../../components/PageStates.jsx'
import { formatLocalDateTime } from '../../utils/datetime.js'

export default function ActivitySection({ projectId }) {
  const [activities, setActivities] = useState([])
  const [nextCursor, setNextCursor] = useState(null)
  const [hasMore, setHasMore] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [error, setError] = useState('')

  const loadPage = useCallback(async (beforeId, signal) => {
    const page = await getProjectActivity(projectId, signal, { limit: 30, beforeId })
    return page
  }, [projectId])

  useEffect(() => {
    const controller = new AbortController()
    const refresh = (append = false) => loadPage(undefined, controller.signal)
      .then((page) => {
        if (append) {
          setActivities((current) => {
            const existingIds = new Set(current.map((item) => item.id))
            return [...current, ...page.items.filter((item) => !existingIds.has(item.id))]
          })
        } else {
          setActivities(page.items)
        }
        if (!append) {
          setNextCursor(page.next_cursor)
          setHasMore(page.has_more)
        }
        setError('')
      })
      .catch((loadError) => {
        if (loadError.name !== 'AbortError') setError(loadError.message)
      })

    refresh().finally(() => {
      if (!controller.signal.aborted) setIsLoading(false)
    })
    const timer = window.setInterval(() => refresh(true), 30000)
    return () => {
      controller.abort()
      window.clearInterval(timer)
    }
  }, [loadPage])

  const loadOlder = async () => {
    if (!nextCursor || isLoadingMore) return
    setIsLoadingMore(true)
    setError('')
    try {
      const page = await loadPage(nextCursor)
      setActivities((current) => {
        const existingIds = new Set(current.map((item) => item.id))
        return [...page.items.filter((item) => !existingIds.has(item.id)), ...current]
      })
      setNextCursor(page.next_cursor)
      setHasMore(page.has_more)
    } catch (loadError) {
      setError(loadError.message)
    } finally {
      setIsLoadingMore(false)
    }
  }

  return (
    <section className="activity-section project-activity-section" aria-label="Project activity">
      <div className="section-heading">
        <div>
          <h2>Project activity</h2>
          <p>Recent changes from members of this project.</p>
        </div>
      </div>
      {error && <ErrorState title="Activity couldn't be loaded" message={error} onRetry={() => {
        setIsLoading(true)
        loadPage().then((page) => {
          setActivities(page.items)
          setNextCursor(page.next_cursor)
          setHasMore(page.has_more)
          setError('')
        }).catch((loadError) => setError(loadError.message)).finally(() => setIsLoading(false))
      }} />}
      {isLoading ? (
        <div aria-label="Loading project activity">
          <SkeletonCards count={2} />
        </div>
      ) : !error && activities.length === 0 ? (
        <EmptyState
          icon="activity"
          title="No activity yet"
          description="Project creation and collaboration events will appear here."
        />
      ) : !error && (
        <>
          <ol className="activity-feed">
            {activities.map((activity) => (
              <li className="activity-item" key={activity.id}>
                <span className="activity-icon" aria-hidden="true">
                  <Icon name={activity.event_type.startsWith('task') ? 'check' : activity.event_type === 'message_sent' ? 'message' : 'activity'} size={15} />
                </span>
                <div className="activity-content">
                  <div className="activity-header">
                    <span className="activity-author">{activity.actor_name}</span>
                    <span className="activity-action">{activity.description}</span>
                  </div>
                  <time className="activity-time" dateTime={activity.created_at}>
                    {formatLocalDateTime(activity.created_at)}
                  </time>
                </div>
              </li>
            ))}
          </ol>
          {hasMore && (
            <button
              className="button button-secondary activity-load-more"
              type="button"
              onClick={loadOlder}
              disabled={isLoadingMore}
            >
              {isLoadingMore ? 'Loading…' : 'Load older activity'}
            </button>
          )}
        </>
      )}
    </section>
  )
}
