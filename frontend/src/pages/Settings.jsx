import { useAuth } from '../auth/useAuth.js'
import Icon from '../components/Icon.jsx'
import { PageTitle } from '../components/PageStates.jsx'

function Settings() {
  const { user } = useAuth()

  return (
    <div className="page-content">
      <PageTitle
        eyebrow="Preferences"
        title="Settings"
        description="Review your account information and security."
      />
      <section className="surface settings-preview-card">
        <div className="settings-preview-icon"><Icon name="settings" size={21} /></div>
        <div>
          <h2>Account security</h2>
          <p>Your account is protected by a secure sign-in session.</p>
        </div>
      </section>
      <section className="surface settings-option-list">
        <div className="settings-option">
          <span><strong>Signed in as</strong><small>{user?.name}</small></span>
          <span className="feature-status">{user?.email}</span>
        </div>
        <div className="settings-option">
          <span><strong>Password changes</strong><small>Contact your workspace administrator to update your password.</small></span>
        </div>
        <div className="settings-option">
          <span><strong>Notifications</strong><small>Collaboration notifications are stored in your account and can be marked as read.</small></span>
        </div>
      </section>
    </div>
  )
}

export default Settings
