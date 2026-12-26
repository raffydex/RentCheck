import { useEffect, useRef, useState } from 'react'
import profilePhoto from '../assets/home/profile.webp'
import { updateProfile, uploadAvatar } from '../api/profile.js'
import {
  disconnectAccount,
  getConnectedAccounts,
  getOAuthStartUrl,
  reauthAccount,
  setAccountPassword,
} from '../api/auth.js'
import { AppleIcon, GoogleIcon } from './AuthenticationScreens.jsx'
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
  lock: (
    <>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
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

function connectedProviderLabel(provider) {
  if (provider === 'google') return 'Google'
  if (provider === 'apple') return 'Apple'
  return ''
}

function ConnectedAccountsSection({ onNotice }) {
  const [accounts, setAccounts] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [busyProvider, setBusyProvider] = useState('')
  const [disconnectTarget, setDisconnectTarget] = useState(null)
  const [password, setPassword] = useState('')
  const [dialogError, setDialogError] = useState('')
  const [dialogBusy, setDialogBusy] = useState(false)
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordFieldErrors, setPasswordFieldErrors] = useState({})
  const [passwordError, setPasswordError] = useState('')
  const [passwordBusy, setPasswordBusy] = useState(false)
  const dialogRef = useRef(null)
  const passwordDialogRef = useRef(null)

  useEffect(() => {
    let active = true
    getConnectedAccounts()
      .then((data) => {
        if (!active) return
        setAccounts(data)
        setLoading(false)
      })
      .catch((error) => {
        if (!active) return
        setLoadError(error.message || 'Could not load connected accounts.')
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [reloadKey])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (disconnectTarget && !dialog.open) dialog.showModal()
    else if (!disconnectTarget && dialog.open) dialog.close()
  }, [disconnectTarget])

  useEffect(() => {
    const dialog = passwordDialogRef.current
    if (!dialog) return
    if (passwordDialogOpen && !dialog.open) dialog.showModal()
    else if (!passwordDialogOpen && dialog.open) dialog.close()
  }, [passwordDialogOpen])

  const retryLoad = () => {
    setLoading(true)
    setLoadError('')
    setReloadKey((key) => key + 1)
  }

  const closeDialog = () => {
    if (dialogBusy) return
    setDisconnectTarget(null)
    setPassword('')
    setDialogError('')
  }

  const connectProvider = (provider) => {
    if (busyProvider) return
    setBusyProvider(provider)
    window.location.assign(getOAuthStartUrl(provider, { returnTo: 'account' }))
  }

  const openDisconnect = (row) => {
    if (!row.can_disconnect) return
    setPassword('')
    setDialogError('')
    setDisconnectTarget(row)
  }

  const removeProvider = async (provider) => {
    setDialogBusy(true)
    setDialogError('')
    try {
      await disconnectAccount(provider)
      setDisconnectTarget(null)
      setPassword('')
      setReloadKey((key) => key + 1)
      onNotice?.(`${connectedProviderLabel(provider)} disconnected.`)
    } catch (error) {
      setDialogError(error.message || 'Could not disconnect this provider. Try again.')
      if (error.code === 'REAUTH_REQUIRED') {
        setAccounts((current) => (current ? { ...current, reauthenticated: false } : current))
      }
      if (error.code === 'LAST_AUTH_METHOD') {
        setReloadKey((key) => key + 1)
      }
    } finally {
      setDialogBusy(false)
    }
  }

  const handleConfirmWithPassword = async (event) => {
    event.preventDefault()
    if (!password) {
      setDialogError('Enter your password.')
      return
    }
    setDialogBusy(true)
    setDialogError('')
    try {
      await reauthAccount({ password })
    } catch (error) {
      setDialogBusy(false)
      setDialogError(error.message || 'Could not confirm your password. Try again.')
      return
    }
    setAccounts((current) => (current ? { ...current, reauthenticated: true } : current))
    if (disconnectTarget) {
      await removeProvider(disconnectTarget.provider)
    } else {
      setDialogBusy(false)
    }
  }

  const openSetPassword = () => {
    setNewPassword('')
    setConfirmPassword('')
    setPasswordFieldErrors({})
    setPasswordError('')
    setPasswordDialogOpen(true)
  }

  const closeSetPassword = () => {
    if (passwordBusy) return
    setPasswordDialogOpen(false)
    setNewPassword('')
    setConfirmPassword('')
    setPasswordFieldErrors({})
    setPasswordError('')
  }

  const handleSetPasswordSubmit = async (event) => {
    event.preventDefault()
    const nextErrors = {}
    if (newPassword.length > 200) nextErrors.password = 'Use 200 characters or fewer.'
    else if (newPassword.length < 8) nextErrors.password = 'Use at least 8 characters.'
    if (!confirmPassword) nextErrors.confirm_password = 'Enter your password again.'
    else if (newPassword !== confirmPassword) {
      nextErrors.confirm_password = 'The passwords do not match.'
    }
    setPasswordFieldErrors(nextErrors)
    setPasswordError('')
    if (Object.keys(nextErrors).length > 0) return

    setPasswordBusy(true)
    try {
      await setAccountPassword({ password: newPassword })
      setPasswordDialogOpen(false)
      setNewPassword('')
      setConfirmPassword('')
      setPasswordFieldErrors({})
      setAccounts((current) => (current ? { ...current, has_password: true } : current))
      setReloadKey((key) => key + 1)
      onNotice?.('Password set. You can now log in with your email and password.')
    } catch (error) {
      setPasswordError(error.message || 'Could not set your password. Try again.')
      if (error.code === 'REAUTH_REQUIRED') {
        setAccounts((current) =>
          current ? { ...current, reauthenticated: false } : current,
        )
      }
      if (error.fields) {
        setPasswordFieldErrors((current) => ({ ...current, ...error.fields }))
      }
    } finally {
      setPasswordBusy(false)
    }
  }

  const targetLabel = disconnectTarget ? connectedProviderLabel(disconnectTarget.provider) : ''

  return (
    <>
      <ProfileSection title="Connected Accounts">
        {loading && (
          <p className="rc-connected-status" role="status">
            Loading connected accounts…
          </p>
        )}
        {loadError && (
          <div className="rc-connected-error-block">
            <p className="rc-connected-error" role="alert">
              {loadError}
            </p>
            <button className="rc-connected-action" type="button" onClick={retryLoad}>
              Try again
            </button>
          </div>
        )}
        {!loading &&
          !loadError &&
          accounts &&
          accounts.providers.map((row) => {
            const label = connectedProviderLabel(row.provider)
            return (
              <div className="rc-connected-row" key={row.provider}>
                <span
                  className={`rc-connected-logo rc-connected-logo--${row.provider}`}
                  aria-hidden="true"
                >
                  {row.provider === 'google' ? <GoogleIcon /> : <AppleIcon />}
                </span>
                <div className="rc-connected-copy">
                  <strong>{label}</strong>
                  <span>
                    {row.connected
                      ? `Connected${row.email ? ` · ${row.email}` : ''}`
                      : 'Not connected'}
                  </span>
                  {row.connected && !row.can_disconnect && (
                    <span className="rc-connected-hint">
                      Set a password, or connect another sign-in method, before you disconnect this one.
                    </span>
                  )}
                  {!row.connected && !row.available && (
                    <span className="rc-connected-hint">
                      {label} sign-in is not available right now.
                    </span>
                  )}
                </div>
                {row.connected ? (
                  <button
                    className="rc-connected-action rc-connected-action--disconnect"
                    type="button"
                    aria-label={`Disconnect ${label}`}
                    disabled={!row.can_disconnect || Boolean(busyProvider) || dialogBusy}
                    onClick={() => openDisconnect(row)}
                  >
                    Disconnect
                  </button>
                ) : (
                  <button
                    className="rc-connected-action"
                    type="button"
                    aria-label={`Connect ${label}`}
                    disabled={!row.available || Boolean(busyProvider) || dialogBusy}
                    onClick={() => connectProvider(row.provider)}
                  >
                    {busyProvider === row.provider ? 'Connecting…' : `Connect ${label}`}
                  </button>
                )}
              </div>
            )
          })}
        {!loading && !loadError && accounts && !accounts.has_password && (
          <div className="rc-connected-row">
            <span className="rc-connected-logo" aria-hidden="true">
              <ProfileIcon name="lock" size={16} />
            </span>
            <div className="rc-connected-copy">
              <strong>Password</strong>
              <span>Not set</span>
            </div>
            <button
              className="rc-connected-action"
              type="button"
              aria-label="Set password"
              disabled={Boolean(busyProvider) || dialogBusy || passwordBusy}
              onClick={openSetPassword}
            >
              Set password
            </button>
          </div>
        )}
      </ProfileSection>

      <dialog
        ref={dialogRef}
        className="rc-profile-logout-dialog rc-connected-dialog"
        aria-labelledby="rc-connected-dialog-title"
        onCancel={(event) => {
          event.preventDefault()
          closeDialog()
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeDialog()
        }}
      >
        {disconnectTarget && accounts && (
          <div className="rc-connected-dialog-body">
            <h2 id="rc-connected-dialog-title">Disconnect {targetLabel}?</h2>
            {accounts.reauthenticated ? (
              <>
                <p>
                  This removes {targetLabel} as a sign-in method for your RentCheck account. You can connect it again later.
                </p>
                {dialogError && (
                  <p className="rc-connected-error" role="alert">
                    {dialogError}
                  </p>
                )}
                <div className="rc-profile-logout-actions">
                  <button
                    className="rc-profile-logout-cancel"
                    type="button"
                    onClick={closeDialog}
                    disabled={dialogBusy}
                  >
                    Cancel
                  </button>
                  <button
                    className="rc-profile-logout-confirm"
                    type="button"
                    onClick={() => removeProvider(disconnectTarget.provider)}
                    disabled={dialogBusy}
                  >
                    {dialogBusy ? 'Disconnecting…' : `Confirm disconnect ${targetLabel}`}
                  </button>
                </div>
              </>
            ) : accounts.has_password ? (
              <form onSubmit={handleConfirmWithPassword} noValidate>
                <p>Enter your password to confirm it is you.</p>
                <label className="rc-profile-edit-field" htmlFor="connected-reauth-password">
                  <span>Password</span>
                  <input
                    id="connected-reauth-password"
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete="current-password"
                    maxLength={200}
                    disabled={dialogBusy}
                    autoFocus
                  />
                </label>
                {dialogError && (
                  <p className="rc-connected-error" role="alert">
                    {dialogError}
                  </p>
                )}
                <div className="rc-profile-logout-actions">
                  <button
                    className="rc-profile-logout-cancel"
                    type="button"
                    onClick={closeDialog}
                    disabled={dialogBusy}
                  >
                    Cancel
                  </button>
                  <button
                    className="rc-profile-logout-confirm"
                    type="submit"
                    disabled={dialogBusy}
                  >
                    {dialogBusy ? 'Confirming…' : 'Confirm and disconnect'}
                  </button>
                </div>
              </form>
            ) : (
              <>
                <p>
                  For your security, confirm your identity with a connected provider before you disconnect {targetLabel}. After you confirm, select Disconnect again.
                </p>
                <div className="rc-connected-reauth-actions">
                  {accounts.providers
                    .filter((row) => row.connected)
                    .map((row) => (
                      <button
                        key={row.provider}
                        className="rc-social-button"
                        type="button"
                        disabled={dialogBusy || !row.available}
                        onClick={() => {
                          setDialogBusy(true)
                          window.location.assign(
                            getOAuthStartUrl(row.provider, {
                              purpose: 'reauth',
                              returnTo: 'account',
                            }),
                          )
                        }}
                      >
                        {row.provider === 'google' ? <GoogleIcon /> : <AppleIcon />}
                        <span>Continue with {connectedProviderLabel(row.provider)}</span>
                      </button>
                    ))}
                </div>
                {dialogError && (
                  <p className="rc-connected-error" role="alert">
                    {dialogError}
                  </p>
                )}
                <div className="rc-profile-logout-actions">
                  <button
                    className="rc-profile-logout-cancel"
                    type="button"
                    onClick={closeDialog}
                    disabled={dialogBusy}
                  >
                    Cancel
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </dialog>

      <dialog
        ref={passwordDialogRef}
        className="rc-profile-logout-dialog rc-connected-dialog"
        aria-labelledby="rc-set-password-title"
        onCancel={(event) => {
          event.preventDefault()
          closeSetPassword()
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeSetPassword()
        }}
      >
        {passwordDialogOpen && accounts && (
          <div className="rc-connected-dialog-body">
            <h2 id="rc-set-password-title">Set a password</h2>
            {accounts.reauthenticated ? (
              <form
                className="rc-connected-password-form"
                onSubmit={handleSetPasswordSubmit}
                noValidate
              >
                <p>
                  Add a password so you can log in with your email and disconnect a provider.
                </p>
                <label className="rc-profile-edit-field" htmlFor="account-new-password">
                  <span>New password</span>
                  <input
                    id="account-new-password"
                    type="password"
                    value={newPassword}
                    onChange={(event) => {
                      setNewPassword(event.target.value)
                      if (passwordFieldErrors.password) {
                        setPasswordFieldErrors((current) => ({ ...current, password: '' }))
                      }
                    }}
                    autoComplete="new-password"
                    maxLength={200}
                    aria-invalid={passwordFieldErrors.password ? 'true' : undefined}
                    aria-describedby={
                      passwordFieldErrors.password ? 'account-new-password-error' : undefined
                    }
                    disabled={passwordBusy}
                    autoFocus
                  />
                  {passwordFieldErrors.password && (
                    <span
                      className="rc-profile-edit-field-error"
                      id="account-new-password-error"
                    >
                      {passwordFieldErrors.password}
                    </span>
                  )}
                </label>
                <label className="rc-profile-edit-field" htmlFor="account-confirm-password">
                  <span>Confirm password</span>
                  <input
                    id="account-confirm-password"
                    type="password"
                    value={confirmPassword}
                    onChange={(event) => {
                      setConfirmPassword(event.target.value)
                      if (passwordFieldErrors.confirm_password) {
                        setPasswordFieldErrors((current) => ({
                          ...current,
                          confirm_password: '',
                        }))
                      }
                    }}
                    autoComplete="new-password"
                    maxLength={200}
                    aria-invalid={passwordFieldErrors.confirm_password ? 'true' : undefined}
                    aria-describedby={
                      passwordFieldErrors.confirm_password
                        ? 'account-confirm-password-error'
                        : undefined
                    }
                    disabled={passwordBusy}
                  />
                  {passwordFieldErrors.confirm_password && (
                    <span
                      className="rc-profile-edit-field-error"
                      id="account-confirm-password-error"
                    >
                      {passwordFieldErrors.confirm_password}
                    </span>
                  )}
                </label>
                {passwordError && (
                  <p className="rc-connected-error" role="alert">
                    {passwordError}
                  </p>
                )}
                <div className="rc-profile-logout-actions">
                  <button
                    className="rc-profile-logout-cancel"
                    type="button"
                    onClick={closeSetPassword}
                    disabled={passwordBusy}
                  >
                    Cancel
                  </button>
                  <button
                    className="rc-profile-logout-confirm"
                    type="submit"
                    disabled={passwordBusy}
                  >
                    {passwordBusy ? 'Saving…' : 'Save password'}
                  </button>
                </div>
              </form>
            ) : (
              <>
                <p>
                  For your security, confirm your identity with a connected provider before you set a password. After you confirm, select Set password again.
                </p>
                <div className="rc-connected-reauth-actions">
                  {accounts.providers
                    .filter((row) => row.connected)
                    .map((row) => (
                      <button
                        key={row.provider}
                        className="rc-social-button"
                        type="button"
                        disabled={passwordBusy || !row.available}
                        onClick={() => {
                          setPasswordBusy(true)
                          window.location.assign(
                            getOAuthStartUrl(row.provider, {
                              purpose: 'reauth',
                              returnTo: 'account',
                            }),
                          )
                        }}
                      >
                        {row.provider === 'google' ? <GoogleIcon /> : <AppleIcon />}
                        <span>Continue with {connectedProviderLabel(row.provider)}</span>
                      </button>
                    ))}
                </div>
                {passwordError && (
                  <p className="rc-connected-error" role="alert">
                    {passwordError}
                  </p>
                )}
                <div className="rc-profile-logout-actions">
                  <button
                    className="rc-profile-logout-cancel"
                    type="button"
                    onClick={closeSetPassword}
                    disabled={passwordBusy}
                  >
                    Cancel
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </dialog>
    </>
  )
}

function ProfileScreen({
  onNavigate,
  onLogout,
  onProfileChange,
  initialNotice = '',
  onInitialNoticeShown,
  user,
  profile,
}) {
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

  useEffect(() => {
    if (!initialNotice) return
    setNotice(initialNotice)
    onInitialNoticeShown?.()
  }, [initialNotice, onInitialNoticeShown])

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

        <ConnectedAccountsSection onNotice={setNotice} />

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
