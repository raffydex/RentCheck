import { apiBaseUrl, apiRequest } from './client.js'

export function registerAccount({ firstName, lastName, email, password }) {
  return apiRequest('/auth/register', {
    method: 'POST',
    body: {
      first_name: firstName,
      last_name: lastName,
      email,
      password,
    },
  })
}

export function verifyEmailCode({ email, code }) {
  return apiRequest('/auth/verify', {
    method: 'POST',
    body: { email, code },
  })
}

export function resendEmailCode(email) {
  return apiRequest('/auth/resend-code', {
    method: 'POST',
    body: { email },
  })
}

export function requestPasswordReset(email) {
  return apiRequest('/auth/forgot-password', {
    method: 'POST',
    body: { email },
  })
}

export function resetPassword({ email, code, password }) {
  return apiRequest('/auth/reset-password', {
    method: 'POST',
    body: { email, code, password },
  })
}

export function loginAccount({ email, password }) {
  return apiRequest('/auth/login', {
    method: 'POST',
    body: { email, password },
  })
}

export function logoutAccount() {
  return apiRequest('/auth/logout', { method: 'POST' })
}

export function getCurrentSession() {
  return apiRequest('/auth/me')
}

export function getOAuthProviders() {
  return apiRequest('/auth/oauth/providers')
}

export function getOAuthStartUrl(provider, options = {}) {
  const params = new URLSearchParams()
  if (options.returnTo === 'account') params.set('return', 'account')
  if (options.purpose === 'reauth') params.set('purpose', 'reauth')
  const query = params.toString()
  return `${apiBaseUrl}/auth/oauth/${provider}/start${query ? `?${query}` : ''}`
}

export function reauthAccount(values) {
  return apiRequest('/auth/reauth', {
    method: 'POST',
    body: values,
  })
}

export function getConnectedAccounts() {
  return apiRequest('/account/identities')
}

export function setAccountPassword({ password }) {
  return apiRequest('/account/password', {
    method: 'POST',
    body: { password },
  })
}

export function disconnectAccount(provider) {
  return apiRequest(`/account/identities/${provider}`, { method: 'DELETE' })
}

const oauthErrorMessages = {
  access_denied: 'Sign in was cancelled. Try again or use your email and password.',
  cancelled: 'Sign in was cancelled. Try again or use your email and password.',
  state_invalid: 'Your sign-in session expired or is not valid. Try again.',
  provider_error: 'The sign-in provider could not complete the request. Try again.',
  invalid_provider_response: 'The sign-in provider sent an incomplete response. Try again.',
  token_exchange_failed: 'We could not confirm your sign-in. Try again.',
  provider_unreachable: 'The sign-in provider could not be reached. Try again.',
  invalid_id_token: 'We could not verify your sign-in response. Try again.',
  provider_config_error: 'This sign-in option is not available right now. Use your email and password.',
  oauth_failed: 'Sign in could not be completed. Try again or use your email and password.',
  rate_limited: 'Too many sign-in attempts. Wait a few minutes and try again.',
  google_unavailable: 'Sign in with Google is not available right now. Use your email and password.',
  apple_unavailable: 'Sign in with Apple is not available right now. Use your email and password.',
  email_unavailable:
    'The provider did not share an email address. Use email sign up or log in with your existing method.',
  email_unverified:
    'The provider has not verified this email address. Verify it with the provider and try again.',
  account_unverified:
    'An account with this email exists but is not verified. Verify it or log in with your existing method.',
  account_suspended: 'This account is suspended. Contact RentCheck support.',
  identity_in_use:
    'This Google or Apple account is already linked to another RentCheck account.',
  provider_already_connected:
    'Another account from this provider is already connected. Disconnect it first.',
  link_session_expired: 'Log in to your RentCheck account again before linking this provider.',
  reauth_required: 'Confirm your identity again. Log in and try again.',
  identity_not_linked:
    'That provider account is not connected to your RentCheck account.',
}

export function oauthErrorMessage(code) {
  return (
    oauthErrorMessages[code] ||
    'Sign in could not be completed. Try again or use your email and password.'
  )
}
