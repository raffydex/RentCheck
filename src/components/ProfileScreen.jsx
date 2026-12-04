import { useEffect, useRef, useState } from 'react'
import profilePhoto from '../assets/home/profile.png'
import { BottomNavigation } from './HomeScreen.jsx'
import '../Home.css'
import '../Profile.css'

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

function ProfileScreen({ onNavigate, onLogout }) {
  const [notice, setNotice] = useState('')
  const [logoutConfirmationOpen, setLogoutConfirmationOpen] = useState(false)
  const logoutDialogRef = useRef(null)
  const showPlaceholder = (message) => setNotice(message)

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

  const handleLogout = () => {
    setLogoutConfirmationOpen(false)
    onLogout()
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
          <img src={profilePhoto} alt="" />
          <div className="rc-profile-account-copy">
            <h2>Peter Pen</h2>
            <p>Email address unavailable in this prototype</p>
          </div>
          <button
            className="rc-profile-edit"
            type="button"
            aria-label="Edit profile details"
            onClick={() =>
              showPlaceholder('Profile editing is not available in this prototype yet.')
            }
          >
            <ProfileIcon name="edit" size={16} />
          </button>
        </section>

        <ProfileSection title="Personal Information">
          <ProfileMenuRow
            icon="user"
            title="Personal Details"
            description="Manage your name and contact details."
            onClick={() =>
              showPlaceholder('Profile editing is not available in this prototype yet.')
            }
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
          You&apos;ll return to the Login screen. Your saved properties will be
          kept.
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
    </main>
  )
}

export default ProfileScreen
