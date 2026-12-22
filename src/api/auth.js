import { apiRequest } from './client.js'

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
