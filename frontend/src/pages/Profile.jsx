import { useAuth } from '../auth/useAuth.js'
import Icon from '../components/Icon.jsx'
import { PageTitle } from '../components/PageStates.jsx'
import { formatLocalDateTime } from '../utils/datetime.js'

function Profile() {
  const { user } = useAuth()
  const initials = user?.name?.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
  const memberSince = user?.created_at
    ? formatLocalDateTime(user.created_at, { month: 'long', year: 'numeric' })
    : 'Not available'

  return (
    <div className="page-content">
      <PageTitle
        eyebrow="Account"
        title="Your profile"
        description="Your account information is shared with teammates in your project workspaces."
      />
      <section className="surface account-placeholder">
        <span className="account-placeholder-avatar" aria-hidden="true">{initials || <Icon name="users" size={24} />}</span>
        <div>
          <h2>{user?.name}</h2>
          <p>{user?.email}</p>
        </div>
      </section>
      <section className="surface account-info-card">
        <div className="section-title">
          <div><h2>Profile information</h2><p>Details from your CollabSpace account.</p></div>
        </div>
        <div className="profile-field-list">
          <div><span>Full name</span><strong>{user?.name}</strong></div>
          <div><span>Email address</span><strong>{user?.email}</strong></div>
          <div><span>Member since</span><strong>{memberSince}</strong></div>
        </div>
      </section>
    </div>
  )
}

export default Profile
