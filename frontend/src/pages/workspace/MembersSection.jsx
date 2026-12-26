import { useEffect, useState } from 'react'
import { getMembers, getProjectInvitations, removeMember, inviteProjectUser, searchProjectInvitees, updateMemberRole } from '../../utils/api.js'
import ConfirmDialog from '../../components/ConfirmDialog.jsx'
import { ErrorState, SkeletonCards } from '../../components/PageStates.jsx'
import { useToast } from '../../components/ToastContext.js'
import { formatLocalDateTime } from '../../utils/datetime.js'

function MemberCard({ member, isOwner, onRemove, onRoleChange, canManage }) {
  const displayRole = isOwner ? 'Owner' : member.role.toLowerCase() === 'viewer' ? 'Viewer' : 'Member'
  const getRoleColor = (role) => {
    const colors = {
      Owner: '#7c3aed',
      Admin: '#f97316',
      Member: '#06b6d4',
      Viewer: '#769792',
    }
    return colors[role] || colors.Member
  }

  return (
    <div className="member-card">
      <div className="member-header">
        <div className="member-avatar" aria-hidden="true">{member.name?.slice(0, 1).toUpperCase() || '?'}</div>
        <div className="member-details">
          <h4 className="member-name">{member.name}</h4>
          <p className="member-email">{member.email}</p>
        </div>
      </div>

      <div className="member-role">
        <span className="role-badge" style={{ background: getRoleColor(displayRole) }}>
          {displayRole}
        </span>
      </div>

      {!isOwner && canManage && (
        <div className="member-management-actions">
          <label className="sr-only" htmlFor={`member-role-${member.id}`}>Role for {member.name}</label>
          <select
            id={`member-role-${member.id}`}
            className="form-select"
            value={member.role.toLowerCase() === 'viewer' ? 'viewer' : 'member'}
            onChange={(event) => onRoleChange(member.id, event.target.value)}
          >
            <option value="member">Member</option>
            <option value="viewer">Viewer</option>
          </select>
          <button className="remove-member-btn" onClick={() => onRemove(member.id)} title="Remove member">
            ✕
          </button>
        </div>
      )}
    </div>
  )
}

function AddMemberForm({ projectId, onInvite, isOpen, setIsOpen }) {
  const [formData, setFormData] = useState({
    email: '',
    role: 'Member',
  })

  const [error, setError] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [matches, setMatches] = useState([])
  const visibleMatches = isOpen && formData.email.trim().length >= 3 ? matches : []

  useEffect(() => {
    const email = formData.email.trim()
    if (!isOpen || email.length < 3) return undefined
    const controller = new AbortController()
    const timeout = window.setTimeout(() => {
      searchProjectInvitees(projectId, email, controller.signal)
        .then(setMatches)
        .catch((searchError) => {
          if (searchError.name !== 'AbortError') setError(searchError.message)
        })
    }, 250)
    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [formData.email, isOpen, projectId])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(formData.email)) {
      setError('Please enter a valid email address')
      return
    }

    setIsSaving(true)
    try {
      await onInvite({ email: formData.email, role: formData.role })
      setFormData({ email: '', role: 'Member' })
      setMatches([])
      setIsOpen(false)
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="add-member-container">
      {!isOpen ? (
        <button type="button" className="button button-primary add-member-button" onClick={() => setIsOpen(true)}>
          + Add Member
        </button>
      ) : (
        <form className="add-member-form" onSubmit={handleSubmit}>
          <div className="form-row">
            <input
              type="email"
              aria-label="Invitee email address"
              className="form-input"
              placeholder="Email address *"
              value={formData.email}
              onChange={(e) => {
                setError('')
                setFormData({ ...formData, email: e.target.value })
              }}
              required
              autoFocus
            />
          </div>

          {visibleMatches.length > 0 && (
            <ul className="invite-search-results" aria-label="Registered users">
              {visibleMatches.map((candidate) => (
                <li key={candidate.id}>
                  <button type="button" onClick={() => setFormData((current) => ({ ...current, email: candidate.email }))}>
                    <strong>{candidate.name}</strong><span>{candidate.email}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="form-row">
            <label className="sr-only" htmlFor={`invite-role-${projectId}`}>Invitation role</label>
            <select
              id={`invite-role-${projectId}`}
              className="form-select"
              value={formData.role}
              onChange={(e) => setFormData({ ...formData, role: e.target.value })}
            >
              <option value="Member">Member</option>
              <option value="Viewer">Viewer</option>
            </select>
          </div>

          {error && <div className="form-error" role="alert">{error}</div>}

          <div className="form-row form-actions">
            <button type="submit" className="button button-primary" disabled={isSaving}>
              {isSaving ? 'Adding…' : 'Add Member'}
            </button>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => {
                setIsOpen(false)
                setError('')
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  )
}

// Global members state indexed by projectId
export default function MembersSection({ projectId, project, isProjectOwner }) {
  const [members, setMembers] = useState([])
  const [pendingInvitations, setPendingInvitations] = useState([])
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [memberToRemove, setMemberToRemove] = useState(null)
  const [isRemoving, setIsRemoving] = useState(false)
  const [updatingMemberId, setUpdatingMemberId] = useState(null)
  const notify = useToast()

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      getMembers(projectId, controller.signal),
      isProjectOwner ? getProjectInvitations(projectId, controller.signal) : Promise.resolve([]),
    ])
      .then(([loadedMembers, loadedInvitations]) => {
        const owner = {
          id: `owner-${project.owner_id}`,
          projectId,
          name: project.owner?.name || 'Project owner',
          email: project.owner?.email || '',
          role: 'Owner',
          avatar: '👤',
        }
        setMembers([
          owner,
          ...loadedMembers.filter((member) => member.user_id !== project.owner_id).map((member) => ({
            id: member.id,
            projectId,
            name: member.name,
            email: member.email,
            role: member.role.toLowerCase() === 'viewer' ? 'viewer' : 'member',
            avatar: '👤',
          })),
        ])
        setPendingInvitations(loadedInvitations)
      })
      .catch((loadError) => {
        if (loadError.name !== 'AbortError') setError(loadError.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false)
      })
    return () => controller.abort()
  }, [projectId, project.owner_id, project.owner?.email, project.owner?.name, isProjectOwner])

  const handleInviteMember = async (memberData) => {
    const invitation = await inviteProjectUser(projectId, memberData.email, memberData.role)
    setPendingInvitations((current) => [
      invitation,
      ...current.filter((item) => item.id !== invitation.id),
    ])
    notify('Project invitation sent')
  }

  const handleRoleChange = async (memberId, role) => {
    setUpdatingMemberId(memberId)
    try {
      const updated = await updateMemberRole(memberId, role)
      setMembers((current) => current.map((member) => member.id === memberId ? { ...member, role: updated.role } : member))
      notify('Member role updated')
    } catch (updateError) {
      setError(updateError.message)
      notify(updateError.message, 'error')
    } finally {
      setUpdatingMemberId(null)
    }
  }

  const handleRemoveMember = async () => {
    if (!memberToRemove) return
    setIsRemoving(true)
    try {
      await removeMember(memberToRemove.id)
      setMembers((current) => current.filter((member) => member.id !== memberToRemove.id))
      setMemberToRemove(null)
      notify('Member removed')
    } catch (removeError) {
      setError(removeError.message)
      notify(removeError.message, 'error')
    } finally {
      setIsRemoving(false)
    }
  }

  const owner = members.find((m) => m.role === 'Owner')
  const teamMembers = members.filter((m) => m.role !== 'Owner')

  return (
    <div className="section-content members-section">
      {error && <ErrorState title="Members couldn't be updated" message={error} />}
      <div className="members-header">
        <div className="members-info">
          <h3>Project Members</h3>
          <p className="members-subtitle">{isLoading ? 'Loading members…' : `${members.length} member${members.length !== 1 ? 's' : ''}`}</p>
        </div>
        {isProjectOwner && project.type !== 'Individual' && (
          <AddMemberForm projectId={projectId} onInvite={handleInviteMember} isOpen={isFormOpen} setIsOpen={setIsFormOpen} />
        )}
      </div>

      {isLoading ? <SkeletonCards count={2} /> : (
      <>
      <div className="members-section-group">
        <h4 className="group-title">Project Owner</h4>
        {owner && (
          <MemberCard member={owner} isOwner={true} canManage={false} />
        )}
      </div>

      {/* Team Members Section */}
      {project.type !== 'Individual' ? (
        <div className="members-section-group">
          <h4 className="group-title">Team Members</h4>
          {teamMembers.length === 0 ? (
            <div className="no-members">
              <p>No team members added yet. Invite team members to collaborate!</p>
            </div>
          ) : (
            <div className="members-list">
              {teamMembers.map((member) => (
                <MemberCard
                  key={member.id}
                  member={member}
                  isOwner={false}
                  canManage={isProjectOwner && updatingMemberId !== member.id}
                  onRoleChange={handleRoleChange}
                  onRemove={(memberId) => setMemberToRemove(members.find((member) => member.id === memberId))}
                />
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="members-section-group">
          <h4 className="group-title">Team Members</h4>
          <div className="individual-project-notice">
            <span className="notice-icon">👤</span>
            <p className="notice-text">This is an individual project and currently has no additional members.</p>
          </div>
        </div>
      )}
      {isProjectOwner && pendingInvitations.length > 0 && (
        <div className="members-section-group">
          <h4 className="group-title">Pending invitations</h4>
          <div className="members-list">
            {pendingInvitations.map((invitation) => (
              <div className="member-card pending-invitation-card" key={invitation.id}>
                <div className="member-header">
                  <div className="member-avatar" aria-hidden="true">✉</div>
                  <div>
                    <p className="member-name">Invitation pending</p>
                    <p className="member-email">{invitation.invitee_email} · {invitation.role} · {formatLocalDateTime(invitation.created_at)}</p>
                  </div>
                </div>
                <span className="role-badge pending-role">Pending</span>
              </div>
            ))}
          </div>
        </div>
      )}
      </>
      )}
      {memberToRemove && <ConfirmDialog title="Remove project member?" description={`This will remove ${memberToRemove.name} from this project.`} isPending={isRemoving} onCancel={() => setMemberToRemove(null)} onConfirm={handleRemoveMember} />}
    </div>
  )
}
