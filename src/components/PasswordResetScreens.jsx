import { useState } from 'react'
import { AuthLayout, InputField, VerificationCodeInput } from './AuthenticationScreens.jsx'
import { requestPasswordReset, resetPassword } from '../api/auth.js'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function ForgotPasswordScreen({ onNavigate, onCodeSent }) {
  const [email, setEmail] = useState('')
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    const nextErrors = {}
    const cleanEmail = email.trim()
    if (!emailPattern.test(cleanEmail)) nextErrors.email = 'Enter a valid email address.'
    setErrors(nextErrors)
    setFormError('')
    if (Object.keys(nextErrors).length > 0) return

    setSubmitting(true)
    try {
      await requestPasswordReset(cleanEmail)
      onCodeSent(cleanEmail)
    } catch (error) {
      setFormError(error.message || 'Could not send the code. Try again.')
      setErrors(error.fields || {})
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      title="Forgot Password?"
      description="Enter your email address and we'll send you a 6 digit code to reset your password."
      variant="forgot-password"
    >
      <form className="rc-auth-form" onSubmit={handleSubmit} noValidate>
        <InputField
          id="forgot-email"
          label="Email"
          placeholder="Enter your email"
          type="email"
          icon="mail"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={errors.email}
          autoComplete="email"
        />
        {formError && (
          <p className="rc-auth-error" role="alert">
            {formError}
          </p>
        )}
        <button
          className="rc-button rc-button--primary rc-auth-submit"
          type="submit"
          disabled={submitting}
        >
          {submitting ? 'Sending…' : 'Send code'}
        </button>
        <p className="rc-auth-footer">
          Remember your password?{' '}
          <button
            className="rc-text-link"
            type="button"
            onClick={() => onNavigate('login')}
          >
            Log in
          </button>
        </p>
      </form>
    </AuthLayout>
  )
}

export function ResetPasswordScreen({ email, onNavigate, onReset }) {
  const [verificationCode, setVerificationCode] = useState(Array(6).fill(''))
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [status, setStatus] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [resending, setResending] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setStatus('')
    if (!email) {
      setFormError('Return to Forgot Password and enter your email address again.')
      return
    }
    if (!verificationCode.every(Boolean)) {
      setFormError('Enter all 6 digits.')
      return
    }

    const nextErrors = {}
    if (password.length > 200) nextErrors.password = 'Use 200 characters or fewer.'
    else if (password.length < 8) nextErrors.password = 'Use at least 8 characters.'
    if (!confirmPassword) nextErrors.confirm_password = 'Enter your password again.'
    else if (password !== confirmPassword) {
      nextErrors.confirm_password = 'The passwords do not match.'
    }
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setSubmitting(true)
    setFormError('')
    try {
      await resetPassword({
        email,
        code: verificationCode.join(''),
        password,
      })
      onReset()
    } catch (error) {
      setFormError(error.message || 'Could not reset your password. Try again.')
      setErrors(error.fields || {})
    } finally {
      setSubmitting(false)
    }
  }

  async function handleResend() {
    if (!email) {
      setFormError('Return to Forgot Password and enter your email address again.')
      return
    }
    setResending(true)
    setFormError('')
    setStatus('')
    try {
      await requestPasswordReset(email)
      setStatus('A new code was sent to your email address.')
    } catch (error) {
      setFormError(error.message || 'Could not resend the code. Try again.')
    } finally {
      setResending(false)
    }
  }

  return (
    <AuthLayout
      title="Reset your password"
      description={`Enter the 6 digit code sent to ${email || 'your email address'} and choose a new password.`}
      variant="reset-password"
    >
      <form
        className="rc-auth-form rc-verification-form"
        onSubmit={handleSubmit}
        noValidate
      >
        <VerificationCodeInput
          label="6-digit reset code"
          value={verificationCode}
          onChange={setVerificationCode}
          onInput={() => setFormError('')}
        />
        <InputField
          id="reset-password"
          label="New Password"
          placeholder="Enter your new password"
          type="password"
          icon="lock"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password}
          autoComplete="new-password"
        />
        <InputField
          id="reset-confirm-password"
          label="Confirm Password"
          placeholder="Enter your new password again"
          type="password"
          icon="lock"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          error={errors.confirm_password}
          autoComplete="new-password"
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
          {submitting ? 'Resetting…' : 'Reset password'}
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
            onClick={() => onNavigate('forgot-password')}
          >
            Change email address
          </button>
        </div>
      </form>
    </AuthLayout>
  )
}
