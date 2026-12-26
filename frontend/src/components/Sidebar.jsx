import { useState } from 'react'
import { NavLink, Link } from 'react-router-dom'
import { useAuth } from '../auth/useAuth.js'
import { useToast } from './ToastContext.js'
import Icon from './Icon.jsx'

const primaryLinks = [
  { to: '/', label: 'Dashboard', icon: 'home', end: true },
  { to: '/projects', label: 'Projects', icon: 'folder' },
  { to: '/tasks', label: 'My tasks', icon: 'check' },
  { to: '/analytics', label: 'Analytics', icon: 'activity' },
  { to: '/notifications', label: 'Notifications', icon: 'bell' },
]

const accountLinks = [
  { to: '/profile', label: 'Profile', icon: 'users' },
  { to: '/settings', label: 'Settings', icon: 'settings' },
]

function Sidebar({ isOpen, onClose }) {
  const linkClass = ({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`
  const { user, logout } = useAuth()
  const notify = useToast()
  const [isSigningOut, setIsSigningOut] = useState(false)
  const initials = user?.name?.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()

  const signOut = async () => {
    setIsSigningOut(true)
    try {
      await logout()
      notify('You have been signed out.')
      onClose()
    } catch (error) {
      notify(error.message, 'error')
    } finally {
      setIsSigningOut(false)
    }
  }

  return (
    <aside className={`sidebar${isOpen ? ' open' : ''}`} aria-label="Main navigation">
      <Link className="sidebar-brand" to="/" onClick={onClose}>
        <span className="brand-mark">C</span>
        <span>CollabSpace</span>
      </Link>

      <div className="sidebar-section-label">Workspace</div>
      <nav className="sidebar-nav">
        {primaryLinks.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} className={linkClass} onClick={onClose}>
            <Icon name={item.icon} size={18} />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-section-label sidebar-section-spaced">Account</div>
      <nav className="sidebar-nav">
        {accountLinks.map((item) => (
          <NavLink key={item.to} to={item.to} className={linkClass} onClick={onClose}>
            <Icon name={item.icon} size={18} />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div className="sidebar-account">
          <span className="sidebar-footer-icon" aria-hidden="true">{initials || <Icon name="users" size={16} />}</span>
          <span className="sidebar-account-copy">
            <strong>{user?.name}</strong>
            <small>{user?.email}</small>
          </span>
        </div>
        <button className="sidebar-signin" type="button" onClick={signOut} disabled={isSigningOut}>
          {isSigningOut ? 'Signing out…' : 'Sign out'} <Icon name="logout" size={15} />
        </button>
      </div>
    </aside>
  )
}

export default Sidebar
