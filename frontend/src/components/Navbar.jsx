import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { getUnreadNotificationCount } from '../utils/api.js'
import { useAuth } from '../auth/useAuth.js'
import { subscribe } from '../utils/live.js'
import Icon from './Icon.jsx'

const pageTitles = {
  '/': 'Dashboard',
  '/projects': 'Projects',
  '/tasks': 'My tasks',
  '/notifications': 'Notifications',
  '/profile': 'Profile',
  '/analytics': 'Analytics',
  '/settings': 'Settings',
}

function Navbar({ onMenuClick, isSidebarOpen }) {
  const [unreadCount, setUnreadCount] = useState(null)
  const { pathname } = useLocation()
  const { user } = useAuth()
  const title = pathname.startsWith('/projects/') ? 'Project workspace' : pageTitles[pathname] || 'CollabSpace'

  useEffect(() => {
    const controller = new AbortController()
    const refreshCount = () => {
      getUnreadNotificationCount(controller.signal)
        .then((result) => setUnreadCount(result.unread_count))
        .catch((error) => {
          if (error.name !== 'AbortError') setUnreadCount(null)
        })
    }
    refreshCount()
    const live = subscribe({}, ({ type }) => {
      if (type === 'refresh' || type === 'connected') {
        window.dispatchEvent(new Event('collabspace:notifications-updated'))
      }
    })
    const timer = window.setInterval(refreshCount, 30000)
    window.addEventListener('collabspace:notifications-updated', refreshCount)
    return () => {
      live.close()
      controller.abort()
      window.clearInterval(timer)
      window.removeEventListener('collabspace:notifications-updated', refreshCount)
    }
  }, [user?.id])

  return (
    <header className="topbar">
      <button
        className="icon-button mobile-menu-button"
        type="button"
        onClick={onMenuClick}
        aria-label={isSidebarOpen ? 'Close navigation menu' : 'Open navigation menu'}
        aria-expanded={isSidebarOpen}
      >
        <Icon name={isSidebarOpen ? 'close' : 'menu'} size={20} />
      </button>
      <div className="topbar-heading">
        <span className="topbar-context">Workspace</span>
        <span className="topbar-title">{title}</span>
      </div>
      <div className="topbar-actions">
        <Link
          className="topbar-notifications"
          to="/notifications"
          aria-label={unreadCount === null ? 'Notifications' : `Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
          title={unreadCount === null ? 'Notifications' : `${unreadCount} unread notifications`}
        >
          <Icon name="bell" size={18} />
          {unreadCount > 0 && <span className="topbar-notification-count">{unreadCount > 99 ? '99+' : unreadCount}</span>}
        </Link>
        <Link className="topbar-profile" to="/profile" aria-label={`Open profile for ${user?.name || 'account'}`}>
          <span className="avatar avatar-small">
            {user?.name?.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'U'}
          </span>
          <span className="topbar-profile-copy">
            <strong>{user?.name}</strong>
            <small>{user?.email}</small>
          </span>
        </Link>
      </div>
    </header>
  )
}

export default Navbar
