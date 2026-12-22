import { useEffect, useRef, useState } from 'react'
import profilePhoto from '../assets/home/profile.webp'
import { updateProfile, uploadAvatar } from '../api/profile.js'
import { BottomNavigation } from './HomeScreen.jsx'
import '../Home.css'
import '../Profile.css'

const avatarInputTypes = ['image/jpeg', 'image/png', 'image/webp']
const maxAvatarBytes = 2 * 1024 * 1024

const iconShapes = {
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M16 3v4M8 3v4M3 10h18m5 5 2 2 4-4" />
    </>
  ),
  chevron: <path d="m9 6 6 6-6 6" />,
  edit: (
    <>
      <path d="m15 5 4 4M4 20l4-.8L19 8a2.1 2.1 0 0 0-3-3L5 16z" />
      <path d="M4 20h16" />
    </>
  ),
  file: (
    <>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6M8 13h8m-8 4h8" />
    </>
  ),
  heart: (
    <path d="M20.8 8.7c0 5.2-8.8 10.2-8.8 10.2S3.2 13.9 3.2 8.7A4.7 4.7 0 0 1 12 6.4a4.7 4.7 0 0 1 8.8 2.3Z" />
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.6 9a2.5 2.5 0 1 1 4.4 1.6c-1.1 1.1-2 1.4-2 3.1m0 3h.01" />
    </>
  ),
  logout: (
    <>
      <path d="M10 17l5-5-5-5m5 5H3" />
      <path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" />
    </>
  ),
  settings: (
    <>
      <path d="M12.22 2h-.44a2 2 0 0 0-1.99 1.67l-.18 1.07a2 2 0 0 1-1 1.39l-.93.54a2 2 0 0 1-1.72.13l-1.02-.42a2 2 0 0 0-2.46.87l-.22.38a2 2 0 0 0 .47 2.56l.84.67a2 2 0 0 1 .73 1.44v.54a2 2 0 0 1-.73 1.44l-.84.67a2 2 0 0 0-.47 2.56l.22.38a2 2 0 0 0 2.46.87l1.02-.42a2 2 0 0 1 1.72.13l.93.54a2 2 0 0 1 1 1.39l.18 1.07A2 2 0 0 0 11.78 22h.44a2 2 0 0 0 1.99-1.67l.18-1.07a2 2 0 0 1 1-1.39l.93-.54a2 2 0 0 1 1.72-.13l1.02.42a2 2 0 0 0 2.46-.87l.22-.38a2 2 0 0 0-.47-2.56l-.84-.67a2 2 0 0 1-.73-1.44v-.54a2 2 0 0 1 .73-1.44l.84-.67a2 2 0 0 0 .47-2.56l-.22-.38a2 2 0 0 0-2.46-.87l-1.02.42a2 2 0 0 1-1.72-.13l-.93-.54a2 2 0 0 1-1-1.39l-.18-1.07A2 2 0 0 0 12.22 2z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  shield: (
    <>
      <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />
      <path d="M9 12h6m-3-3v6" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
}

function ProfileIcon({ name, size = 18 }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {iconShapes[name]}
    </svg>
  )
}

function ProfileMenuRow({ icon, title, description, onClick }) {
  return (
    <button className="rc-profile-menu-row" type="button" onClick={onClick}>
      <span className="rc-profile-menu-icon">
        <ProfileIcon name={icon} />
      </span>
      <span className="rc-profile-menu-copy">
        <strong>{title}</strong>
        {description && <span>{description}</span>}
      </span>
      <ProfileIcon name="chevron" size={16} />
    </button>
  )
}

function ProfileSection({ title, children }) {
  return (
    <section className="rc-profile-section">
      <h2>{title}</h2>
      <div className="rc-profile-card">{children}</div>
    </section>
  )
}

function ProfileScreen({ onNavigate, onLogout, onProfileChange, user, profile }) {
  const [notice, setNotice] = useState('')
  const [logoutConfirmationOpen, setLogoutConfirmationOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [editForm, setEditForm] = useState({
    firstName: '',
    lastName: '',
    phone: '',
  })
  const [editErrors, setEditErrors] = useState({})
  const [editError, setEditError] = useState('')
  const [editStatus, setEditStatus] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)
  const [avatarFile, setAvatarFile] = useState(null)
  const [avatarPreview, setAvatarPreview] = useState('')
  const logoutDialogRef = useRef(null)
  const editDialogRef = useRef(null)
  const avatarInputRef = useRef(null)

  const showPlaceholder = (message) => setNotice(message)
  const displayName =
    [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') ||
    'Your account'
  const email = profile?.email || user?.email || 'Email address unavailable'
  const avatarSource = profile?.avatar_url || profilePhoto

  useEffect(() => {
    const dialog = logoutDialogRef.current
    if (!dialog) {
      return
    }

    if (logoutConfirmationOpen && !dialog.open) {
      dialog.showModal()
    } else if (!logoutConfirmationOpen && dialog.open) {
      dialog.close()
    }
  }, [logoutConfirmationOpen])

  useEffect(() => {
    const dialog = editDialogRef.current
    if (!dialog) {
      return
    }

    if (editOpen && !dialog.open) {
      dialog.showModal()
    } else if (!editOpen && dialog.open) {
      dialog.close()
    }
  }, [editOpen])

  useEffect(
    () => () => {
      if (avatarPreview) URL.revokeObjectURL(avatarPreview)
    },
    [avatarPreview],
  )

  const resetEditState = () => {
    setEditErrors({})
    setEditError('')
    setEditStatus('')
    setAvatarFile(null)
    setAvatarPreview('')
  }

  const openEditDialog = () => {
    setNotice('')
    resetEditState()
    setEditForm({
      firstName: profile?.first_name ?? '',
      lastName: profile?.last_name ?? '',
      phone: profile?.phone ?? '',
    })
    setEditOpen(true)
  }

  const closeEditDialog = () => {
    if (savingProfile) return
    setEditOpen(false)
    resetEditState()
  }

  const handleEditFieldChange = (field, value) => {
    setEditForm((current) => ({ ...current, [field]: value }))
    if (editErrors[field]) {
      setEditErrors((current) => ({ ...current, [field]: '' }))
    }
  }

  const handleAvatarChange = (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    if (!avatarInputTypes.includes(file.type)) {
      setEditErrors((current) => ({
        ...current,
        avatar: 'Choose a JPEG, PNG, or WebP image.',
      }))
      return
    }
    if (file.size > maxAvatarBytes) {
      setEditErrors((current) => ({
        ...current,
        avatar: 'Use an image smaller than 2 MB.',
      }))
      return
    }

    setEditErrors((current) => ({ ...current, avatar: '' }))
    setAvatarFile(file)
    setAvatarPreview(URL.createObjectURL(file))
  }

  const handleEditSubmit = async (event) => {
    event.preventDefault()
    const firstName = editForm.firstName.trim()
    const lastName = editForm.lastName.trim()
    const phone = editForm.phone.trim()
    const nextErrors = {}

    if (!firstName) nextErrors.first_name = 'Enter your first name.'
    else if (firstName.length > 100) nextErrors.first_name = 'Use 100 characters or fewer.'
    if (!lastName) nextErrors.last_name = 'Enter your last name.'
    else if (lastName.length > 100) nextErrors.last_name = 'Use 100 characters or fewer.'
    if (phone.length > 30) nextErrors.phone = 'Use 30 characters or fewer.'

    setEditErrors(nextErrors)
    setEditError('')
    if (Object.keys(nextErrors).length > 0) return

    setSavingProfile(true)
    setEditStatus('')
    try {
      if (avatarFile) {
        setEditStatus('Uploading photo…')
        const avatarResult = await uploadAvatar(avatarFile)
        onProfileChange?.({
          ...(profile ?? {}),
          avatar_url: avatarResult.avatar_url,
        })
        setAvatarFile(null)
      }

      setEditStatus('Saving changes…')
      const updatedProfile = await updateProfile({
        first_name: firstName,
        last_name: lastName,
        phone: phone || null,
      })
      onProfileChange?.(updatedProfile)
      setEditOpen(false)
      resetEditState()
      setNotice('Profile updated.')
    } catch (error) {
      setEditError(error.message || 'Could not save your profile. Try again.')
      setEditErrors((current) => ({ ...current, ...(error.fields ?? {}) }))
    } finally {
      setSavingProfile(false)
      setEditStatus('')
    }
  }

  const handleLogout = async () => {
    setLogoutConfirmationOpen(false)
    setNotice('')
    try {
      await onLogout()
    } catch (error) {
      setNotice(error.message || 'Could not log out. Try again.')
    }
  }

  return (
    <main className="rc-mobile-canvas rc-profile-screen">
      <div className="rc-profile-scroll">
        <header className="rc-profile-header">
          <h1>My Profile</h1>
          <button
            className="rc-profile-settings"
            type="button"
            aria-label="Settings"
            onClick={() =>
              showPlaceholder('Settings are not available in this prototype yet.')
            }
          >
            <ProfileIcon name="settings" />
          </button>
        </header>

        {notice && (
          <p className="rc-profile-notice" role="status">
            {notice}
          </p>
        )}

        <section className="rc-profile-card rc-profile-account">
          <img src={avatarSource} alt="" />
          <div className="rc-profile-account-copy">
            <h2>{displayName}</h2>
            <p>{email}</p>
          </div>
          <button
            className="rc-profile-edit"
            type="button"
            aria-label="Edit profile details"
            onClick={openEditDialog}
          >
            <ProfileIcon name="edit" size={16} />
          </button>
        </section>

        <ProfileSection title="Personal Information">
          <ProfileMenuRow
            icon="user"
            title="Personal Details"
            description="Manage your name and contact details."
            onClick={openEditDialog}
          />
          <ProfileMenuRow
            icon="shield"
            title="Security"
            description="Password and account security."
            onClick={() =>
              showPlaceholder('Account security controls are not available in this prototype yet.')
            }
          />
        </ProfileSection>

        <ProfileSection title="My Activity">
          <ProfileMenuRow
            icon="heart"
            title="Saved Properties"
            onClick={() => onNavigate('saved')}
          />
          <ProfileMenuRow
            icon="calendar"
            title="My Inspections"
            onClick={() => onNavigate('inspection')}
          />
        </ProfileSection>

        <ProfileSection title="Support">
          <ProfileMenuRow
            icon="help"
            title="Help & Support"
            onClick={() =>
              showPlaceholder('Help & Support is not connected in this prototype yet.')
            }
          />
          <ProfileMenuRow
            icon="file"
            title="Terms & Privacy"
            onClick={() =>
              showPlaceholder('Terms & Privacy content is not available in this prototype yet.')
            }
          />
        </ProfileSection>

        <button
          className="rc-profile-logout"
          type="button"
          onClick={() => setLogoutConfirmationOpen(true)}
        >
          <ProfileIcon name="logout" />
          <span>Log out</span>
        </button>
      </div>

      <BottomNavigation activeItem="profile" onSelect={onNavigate} />
      <dialog
        ref={logoutDialogRef}
        className="rc-profile-logout-dialog"
        role="alertdialog"
        aria-labelledby="rc-profile-logout-title"
        aria-describedby="rc-profile-logout-description"
        onCancel={(event) => {
          event.preventDefault()
          setLogoutConfirmationOpen(false)
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            setLogoutConfirmationOpen(false)
          }
        }}
      >
        <h2 id="rc-profile-logout-title">Log out?</h2>
        <p id="rc-profile-logout-description">
          You&apos;ll return to the Login screen.
        </p>
        <div className="rc-profile-logout-actions">
          <button
            className="rc-profile-logout-cancel"
            type="button"
            onClick={() => setLogoutConfirmationOpen(false)}
          >
            Cancel Logout
          </button>
          <button
            className="rc-profile-logout-confirm"
            type="button"
            onClick={handleLogout}
          >
            Confirm Logout
          </button>
        </div>
      </dialog>

      <dialog
        ref={editDialogRef}
        className="rc-profile-edit-dialog"
        aria-labelledby="rc-profile-edit-title"
        onCancel={(event) => {
          event.preventDefault()
          closeEditDialog()
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeEditDialog()
        }}
      >
        <form className="rc-profile-edit-form" onSubmit={handleEditSubmit} noValidate>
          <header className="rc-profile-edit-header">
            <h2 id="rc-profile-edit-title">Edit profile</h2>
            <button
              className="rc-profile-edit-close"
              type="button"
              aria-label="Close profile editor"
              onClick={closeEditDialog}
              disabled={savingProfile}
            >
              ×
            </button>
          </header>

          <div className="rc-profile-avatar-editor">
            <img src={avatarPreview || avatarSource} alt="" />
            <div className="rc-profile-avatar-editor-copy">
              <button
                className="rc-profile-photo-button"
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                disabled={savingProfile}
              >
                Change photo
              </button>
              <input
                ref={avatarInputRef}
                className="rc-profile-file-input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleAvatarChange}
                tabIndex={-1}
                aria-hidden="true"
              />
              <p>JPEG, PNG or WebP. Max 2 MB.</p>
            </div>
          </div>
          {editErrors.avatar && (
            <p className="rc-profile-edit-error" role="alert">
              {editErrors.avatar}
            </p>
          )}

          <label className="rc-profile-edit-field" htmlFor="profile-first-name">
            <span>First name</span>
            <input
              id="profile-first-name"
              type="text"
              value={editForm.firstName}
              onChange={(event) => handleEditFieldChange('firstName', event.target.value)}
              autoComplete="given-name"
              maxLength={100}
              aria-invalid={editErrors.first_name ? 'true' : undefined}
              aria-describedby={editErrors.first_name ? 'profile-first-name-error' : undefined}
              disabled={savingProfile}
              autoFocus
            />
            {editErrors.first_name && (
              <span className="rc-profile-edit-field-error" id="profile-first-name-error">
                {editErrors.first_name}
              </span>
            )}
          </label>

          <label className="rc-profile-edit-field" htmlFor="profile-last-name">
            <span>Last name</span>
            <input
              id="profile-last-name"
              type="text"
              value={editForm.lastName}
              onChange={(event) => handleEditFieldChange('lastName', event.target.value)}
              autoComplete="family-name"
              maxLength={100}
              aria-invalid={editErrors.last_name ? 'true' : undefined}
              aria-describedby={editErrors.last_name ? 'profile-last-name-error' : undefined}
              disabled={savingProfile}
            />
            {editErrors.last_name && (
              <span className="rc-profile-edit-field-error" id="profile-last-name-error">
                {editErrors.last_name}
              </span>
            )}
          </label>

          <label className="rc-profile-edit-field" htmlFor="profile-phone">
            <span>Phone (optional)</span>
            <input
              id="profile-phone"
              type="tel"
              value={editForm.phone}
              onChange={(event) => handleEditFieldChange('phone', event.target.value)}
              placeholder="Enter your phone number"
              autoComplete="tel"
              maxLength={30}
              aria-invalid={editErrors.phone ? 'true' : undefined}
              aria-describedby={editErrors.phone ? 'profile-phone-error' : undefined}
              disabled={savingProfile}
            />
            {editErrors.phone && (
              <span className="rc-profile-edit-field-error" id="profile-phone-error">
                {editErrors.phone}
              </span>
            )}
          </label>

          {editError && (
            <p className="rc-profile-edit-error" role="alert">
              {editError}
            </p>
          )}
          {editStatus && (
            <p className="rc-profile-edit-status" role="status">
              {editStatus}
            </p>
          )}

          <div className="rc-profile-edit-actions">
            <button
              className="rc-profile-logout-cancel"
              type="button"
              onClick={closeEditDialog}
              disabled={savingProfile}
            >
              Cancel
            </button>
            <button
              className="rc-profile-logout-confirm"
              type="submit"
              disabled={savingProfile}
            >
              {savingProfile ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </form>
      </dialog>
    </main>
  )
}

export default ProfileScreen
