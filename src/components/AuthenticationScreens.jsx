import { useEffect, useRef, useState } from 'react'
import {
  getOAuthProviders,
  getOAuthStartUrl,
  loginAccount,
  oauthErrorMessage,
  registerAccount,
  resendEmailCode,
  verifyEmailCode,
} from '../api/auth.js'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function MailIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <rect x="2" y="3" width="12" height="10" rx="2" />
      <path d="m3 5 5 4 5-4" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <rect x="3" y="7" width="10" height="7" rx="2" />
      <path d="M5 7V5a3 3 0 0 1 6 0v2" />
      <path d="M8 10v1.5" />
    </svg>
  )
}

function EyeIcon({ visible }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M1.5 8s2.2-4 6.5-4 6.5 4 6.5 4-2.2 4-6.5 4-6.5-4-6.5-4Z" />
      <circle cx="8" cy="8" r="1.7" />
      {!visible && <path d="m3 13 10-10" />}
    </svg>
  )
}

export function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285f4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v2.95h3.87c2.27-2.08 3.57-5.15 3.57-8.59Z"
      />
      <path
        fill="#34a853"
        d="M12 24c3.24 0 5.96-1.08 7.95-2.93l-3.87-2.95c-1.08.72-2.46 1.15-4.08 1.15-3.13 0-5.79-2.11-6.74-4.96H1.26v3.04A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#fbbc05"
        d="M5.26 14.31a7.2 7.2 0 0 1 0-4.62V6.65H1.26a12 12 0 0 0 0 10.7l4-3.04Z"
      />
      <path
        fill="#ea4335"
        d="M12 4.73c1.77 0 3.36.61 4.61 1.81l3.45-3.45C17.97 1.15 15.24 0 12 0A12 12 0 0 0 1.26 6.65l4 3.04C6.21 6.84 8.87 4.73 12 4.73Z"
      />
    </svg>
  )
}

export function AppleIcon() {
  return (
    <svg className="rc-apple-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M16.4 1.5c0 1.1-.4 2.2-1.2 3.1-.8.9-2 1.5-3.2 1.4-.2-1.1.4-2.3 1.1-3.1.8-.9 2.1-1.5 3.3-1.4ZM20.7 17.2c-.6 1.3-.9 1.8-1.7 2.9-1.1 1.6-2.5 3.6-4.3 3.6-1.5 0-1.8-.9-3.8-.9s-2.4.9-3.9.9c-1.7 0-3.1-1.8-4.2-3.4-3-4.3-3.3-9.4-1.5-12.1 1.3-1.9 3.3-3 5.2-3 1.8 0 2.9 1 4.4 1 1.4 0 2.3-1 4.4-1 1.6 0 3.3.8 4.4 2.2-3.9 2.2-3.3 7.9.7 9.8Z" />
    </svg>
  )
}

export function InputField({
  id,
  label,
  placeholder,
  type = 'text',
  icon,
  value,
  onChange,
  error,
  autoComplete,
  name,
}) {
  const [passwordVisible, setPasswordVisible] = useState(false)
  const isPassword = type === 'password'
  const inputType = isPassword && passwordVisible ? 'text' : type

  return (
    <div className="rc-auth-field">
      <label htmlFor={id}>{label}</label>
      <div className={`rc-auth-input${error ? ' has-error' : ''}`}>
        {icon === 'mail' && <MailIcon />}
        {icon === 'lock' && <LockIcon />}
        <input
          id={id}
          name={name}
          type={inputType}
          placeholder={placeholder}
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        {isPassword && (
          <button
            className="rc-password-toggle"
            type="button"
            aria-label={passwordVisible ? 'Hide password' : 'Show password'}
            aria-pressed={passwordVisible}
            onClick={() => setPasswordVisible((visible) => !visible)}
          >
            <EyeIcon visible={passwordVisible} />
          </button>
        )}
      </div>
      {error && (
        <span className="rc-auth-field-error" id={`${id}-error`}>
          {error}
        </span>
      )}
    </div>
  )
}

function SocialButton({
  provider,
  iconOnly = false,
  action,
  loading = false,
  disabled = false,
  unavailable = false,
  onClick,
}) {
  const unavailableTitle = `${provider} ${action} is not available right now`
  return (
    <button
      className={`rc-social-button${iconOnly ? ' rc-social-button--icon-only' : ''}`}
      type="button"
      aria-label={`Continue with ${provider}`}
      aria-busy={loading ? 'true' : undefined}
      title={unavailable ? unavailableTitle : undefined}
      disabled={disabled || loading || unavailable}
      onClick={onClick}
    >
      {loading ? (
        <>
          <span className="rc-social-button__spinner" aria-hidden="true" />
          {!iconOnly && <span>Connecting…</span>}
        </>
      ) : (
        <>
          {provider === 'Google' ? <GoogleIcon /> : <AppleIcon />}
          {!iconOnly && <span>{provider}</span>}
        </>
      )}
    </button>
  )
}

function useOAuthFlow() {
  const [availability, setAvailability] = useState(null)
  const [oauthLoading, setOauthLoading] = useState('')
  const [oauthError, setOauthError] = useState('')

  useEffect(() => {
    let active = true
    getOAuthProviders()
      .then((providers) => {
        if (active) setAvailability(providers)
      })
      .catch(() => {
        if (active) setAvailability(null)
      })
    return () => {
      active = false
    }
  }, [])

  const startOAuth = (provider) => {
    if (oauthLoading) return
    setOauthError('')
    const key = provider.toLowerCase()
    if (availability && availability[key] === false) {
      setOauthError(oauthErrorMessage(`${key}_unavailable`))
      return
    }
    setOauthLoading(key)
    window.location.assign(getOAuthStartUrl(key))
  }

  return { availability, oauthLoading, oauthError, startOAuth }
}

function OAuthUnavailableNote({ availability }) {
  if (!availability) return null
  const unavailable = ['Google', 'Apple'].filter(
    (provider) => availability[provider.toLowerCase()] === false,
  )
  if (unavailable.length === 0) return null
  const names = unavailable.length === 1
    ? unavailable[0]
    : `${unavailable.slice(0, -1).join(', ')} and ${unavailable.at(-1)}`
  return (
    <p className="rc-auth-unavailable">
      Sign in with {names} is not available right now. Use your email and password instead.
    </p>
  )
}

function AuthDivider({ children }) {
  return (
    <div className="rc-auth-divider" aria-label={children}>
      <span className="rc-auth-divider__line" />
      <span className="rc-auth-divider__marker" />
      <span className="rc-auth-divider__text">{children}</span>
      <span className="rc-auth-divider__marker" />
      <span className="rc-auth-divider__line" />
    </div>
  )
}

export function AuthLayout({ title, description, children, variant }) {
  return (
    <main className={`rc-mobile-canvas rc-auth-screen rc-auth-screen--${variant}`}>
      <header className="rc-auth-header">
        <h1>{title}</h1>
        <p>{description}</p>
      </header>
      <section className="rc-auth-panel" aria-label={title}>
        {children}
      </section>
    </main>
  )
}

export function LoginScreen({ onNavigate, onAuthenticated, notice = '', errorNotice = '' }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const { availability, oauthLoading, oauthError, startOAuth } = useOAuthFlow()
  const shownError = formError || oauthError || errorNotice

  async function handleSubmit(event) {
    event.preventDefault()
    const nextErrors = {}
    const cleanEmail = email.trim()
    if (!emailPattern.test(cleanEmail)) nextErrors.email = 'Enter a valid email address.'
    if (!password) nextErrors.password = 'Enter your password.'
    else if (password.length > 200) nextErrors.password = 'Enter a valid password.'
    setErrors(nextErrors)
    setFormError('')
    if (Object.keys(nextErrors).length > 0) return

    setSubmitting(true)
    try {
      const session = await loginAccount({ email: cleanEmail, password })
      onAuthenticated(session)
    } catch (error) {
      setFormError(error.message || 'Login failed. Try again.')
      setErrors(error.fields || {})
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      title="Welcome Back!"
      description="Your next home could be just a few clicks away."
      variant="login"
    >
      <form className="rc-auth-form" onSubmit={handleSubmit} noValidate>
        <InputField
          id="login-email"
          label="Email"
          placeholder="Enter your email"
          type="email"
          icon="mail"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={errors.email}
          autoComplete="email"
        />
        <InputField
          id="login-password"
          label="Password"
          placeholder="Enter your password"
          type="password"
          icon="lock"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password}
          autoComplete="current-password"
        />
        <div className="rc-auth-forgot">
          <button
            className="rc-text-link"
            type="button"
            onClick={() => onNavigate('forgot-password')}
          >
            Forgot Password?
          </button>
        </div>
        {shownError && (
          <p className="rc-auth-error" role="alert">
            {shownError}
          </p>
        )}
        {notice && (
          <p className="rc-auth-status" role="status">
            {notice}
          </p>
        )}
        <button
          className="rc-button rc-button--primary rc-auth-submit"
          type="submit"
          disabled={submitting}
        >
          {submitting ? 'Logging in…' : 'Log In'}
        </button>
        <AuthDivider>Or log in with</AuthDivider>
        <div className="rc-social-options">
          <SocialButton
            provider="Google"
            action="sign in"
            loading={oauthLoading === 'google'}
            disabled={submitting || Boolean(oauthLoading)}
            unavailable={availability?.google === false}
            onClick={() => startOAuth('Google')}
          />
          <SocialButton
            provider="Apple"
            action="sign in"
            loading={oauthLoading === 'apple'}
            disabled={submitting || Boolean(oauthLoading)}
            unavailable={availability?.apple === false}
            onClick={() => startOAuth('Apple')}
          />
        </div>
        <OAuthUnavailableNote availability={availability} />
        <p className="rc-auth-footer">
          Don&apos;t have an account?{' '}
          <button
            className="rc-text-link"
            type="button"
            onClick={() => onNavigate('create-account')}
          >
            Create an account
          </button>
        </p>
      </form>
    </AuthLayout>
  )
}

export function CreateAccountScreen({ onNavigate, onRegistered }) {
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const { availability, oauthLoading, oauthError, startOAuth } = useOAuthFlow()

  async function handleSubmit(event) {
    event.preventDefault()
    const nextErrors = {}
    const cleanEmail = email.trim()
    if (!firstName.trim()) nextErrors.first_name = 'Enter your first name.'
    if (!lastName.trim()) nextErrors.last_name = 'Enter your last name.'
    if (!emailPattern.test(cleanEmail)) nextErrors.email = 'Enter a valid email address.'
    if (password.length > 200) nextErrors.password = 'Use 200 characters or fewer.'
    else if (password.length < 8) nextErrors.password = 'Use at least 8 characters.'
    if (!confirmPassword) nextErrors.confirm_password = 'Enter your password again.'
    else if (password !== confirmPassword) nextErrors.confirm_password = 'The passwords do not match.'
    setErrors(nextErrors)
    setFormError('')
    if (Object.keys(nextErrors).length > 0) return

    setSubmitting(true)
    try {
      await registerAccount({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: cleanEmail,
        password,
      })
      onRegistered?.(cleanEmail)
    } catch (error) {
      setFormError(error.message || 'Signup failed. Try again.')
      setErrors(error.fields || {})
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      title="Create an Account"
      description="Start your home search with RentCheck."
      variant="signup"
    >
      <form className="rc-auth-form" onSubmit={handleSubmit} noValidate>
        <div className="rc-auth-name-row">
          <InputField
            id="signup-first-name"
            label="First Name"
            placeholder="Enter your first name"
            value={firstName}
            onChange={(event) => setFirstName(event.target.value)}
            error={errors.first_name}
            autoComplete="given-name"
          />
          <InputField
            id="signup-last-name"
            label="Last Name"
            placeholder="Enter your last name"
            value={lastName}
            onChange={(event) => setLastName(event.target.value)}
            error={errors.last_name}
            autoComplete="family-name"
          />
        </div>
        <InputField
          id="signup-email"
          label="Email"
          placeholder="Enter your email"
          type="email"
          icon="mail"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={errors.email}
          autoComplete="email"
        />
        <InputField
          id="signup-password"
          label="Password"
          placeholder="Enter your password"
          type="password"
          icon="lock"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password}
          autoComplete="new-password"
        />
        <InputField
          id="signup-confirm-password"
          label="Confirm Password"
          placeholder="Enter your password"
          type="password"
          icon="lock"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          error={errors.confirm_password}
          autoComplete="new-password"
        />
        {(formError || oauthError) && (
          <p className="rc-auth-error" role="alert">
            {formError || oauthError}
          </p>
        )}
        <button
          className="rc-button rc-button--primary rc-auth-submit"
          type="submit"
          disabled={submitting}
        >
          {submitting ? 'Creating account…' : 'Continue'}
        </button>
        <AuthDivider>Or Sign up with</AuthDivider>
        <div className="rc-social-options rc-social-options--icons">
          <SocialButton
            provider="Google"
            action="sign up"
            iconOnly
            loading={oauthLoading === 'google'}
            disabled={submitting || Boolean(oauthLoading)}
            unavailable={availability?.google === false}
            onClick={() => startOAuth('Google')}
          />
          <SocialButton
            provider="Apple"
            action="sign up"
            iconOnly
            loading={oauthLoading === 'apple'}
            disabled={submitting || Boolean(oauthLoading)}
            unavailable={availability?.apple === false}
            onClick={() => startOAuth('Apple')}
          />
        </div>
        <OAuthUnavailableNote availability={availability} />
        <p className="rc-auth-footer">
          Already have an account?{' '}
          <button
            className="rc-text-link"
            type="button"
            onClick={() => onNavigate('login')}
          >
            Login
          </button>
        </p>
      </form>
    </AuthLayout>
  )
}

export function VerificationCodeInput({ value, onChange, onInput, label }) {
  const codeInputRefs = useRef([])

  function handleCodeChange(index, inputValue) {
    const digit = inputValue.replace(/\D/g, '').slice(-1)
    const nextCode = [...value]
    nextCode[index] = digit
    onChange(nextCode)
    onInput()

    if (digit && index < codeInputRefs.current.length - 1) {
      codeInputRefs.current[index + 1]?.focus()
    }
  }

  function handleCodePaste(index, event) {
    const digits = event.clipboardData
      .getData('text')
      .replace(/\D/g, '')
      .slice(0, 6 - index)

    if (!digits) {
      return
    }

    event.preventDefault()
    const nextCode = [...value]
    digits.split('').forEach((digit, offset) => {
      nextCode[index + offset] = digit
    })
    onChange(nextCode)
    onInput()
    codeInputRefs.current[Math.min(index + digits.length, 5)]?.focus()
  }

  function handleCodeKeyDown(index, event) {
    if (event.key === 'Backspace' && !value[index] && index > 0) {
      codeInputRefs.current[index - 1]?.focus()
    }
  }

  return (
    <div className="rc-verification-code" role="group" aria-label={label}>
      {value.map((digit, index) => (
        <input
          key={index}
          ref={(element) => {
            codeInputRefs.current[index] = element
          }}
          type="text"
          inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          pattern="[0-9]"
          maxLength={1}
          required
          aria-label={`Digit ${index + 1} of 6`}
          value={digit}
          onChange={(event) => handleCodeChange(index, event.target.value)}
          onPaste={(event) => handleCodePaste(index, event)}
          onKeyDown={(event) => handleCodeKeyDown(index, event)}
        />
      ))}
    </div>
  )
}

export function VerificationScreen({ onNavigate, onVerified, email }) {
  const [verificationCode, setVerificationCode] = useState(Array(6).fill(''))
  const [formError, setFormError] = useState('')
  const [status, setStatus] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [resending, setResending] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setStatus('')
    if (!verificationCode.every(Boolean)) {
      setFormError('Enter all 6 digits.')
      return
    }
    if (!email) {
      setFormError('Return to sign up and enter your email address again.')
      return
    }

    setSubmitting(true)
    setFormError('')
    try {
      const session = await verifyEmailCode({
        email,
        code: verificationCode.join(''),
      })
      onVerified(session)
    } catch (error) {
      setFormError(error.message || 'Verification failed. Try again.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleResend() {
    if (!email) {
      setFormError('Return to sign up and enter your email address again.')
      return
    }
    setResending(true)
    setFormError('')
    setStatus('')
    try {
      await resendEmailCode(email)
      setStatus('A new code was sent to your email address.')
    } catch (error) {
      setFormError(error.message || 'Could not resend the code. Try again.')
    } finally {
      setResending(false)
    }
  }

  return (
    <AuthLayout
      title="Verify your email"
      description="Enter the 6 digit code sent to your email address."
      variant="verification"
    >
      <form className="rc-auth-form rc-verification-form" onSubmit={handleSubmit} noValidate>
        <VerificationCodeInput
          label="6-digit verification code"
          value={verificationCode}
          onChange={setVerificationCode}
          onInput={() => setFormError('')}
        />
        {formError && (
          <p className="rc-auth-error" role="alert">
            {formError}
          </p>
        )}
        {status && (
          <p className="rc-auth-status" role="status">
            {status}
          </p>
        )}
        <button
          className="rc-button rc-button--primary rc-auth-submit"
          type="submit"
          disabled={submitting}
        >
          {submitting ? 'Verifying…' : 'Create account'}
        </button>
        <div className="rc-verification-actions">
          <button
            className="rc-text-link"
            type="button"
            onClick={handleResend}
            disabled={resending}
          >
            {resending ? 'Sending…' : 'Resend code'}
          </button>
          <button
            className="rc-text-link rc-verification-change"
            type="button"
            onClick={() => onNavigate('create-account')}
          >
            Change email address
          </button>
        </div>
      </form>
    </AuthLayout>
  )
}

export function SuccessScreen({ onNavigate }) {
  return (
    <main className="rc-mobile-canvas rc-success-screen">
      <section className="rc-success-content" aria-labelledby="success-title">
        <div className="rc-success-icon" aria-hidden="true">
          🎉
        </div>
        <h1 id="success-title">You’re all set!</h1>
        <p>
          Your RentCheck account is ready. Let’s help you find a place you’ll
          love, wherever you are.
        </p>
      </section>
      <button
        className="rc-button rc-success-submit"
        type="button"
        onClick={() => onNavigate('home')}
      >
        Continue to RentCheck
      </button>
    </main>
  )
}
