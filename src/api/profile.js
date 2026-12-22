import { apiRequest, apiUpload } from './client.js'

export function getProfile() {
  return apiRequest('/profile')
}

export function updateProfile(values) {
  return apiRequest('/profile', {
    method: 'PATCH',
    body: values,
  })
}

export function uploadAvatar(file) {
  return apiUpload('/profile/avatar', file)
}

export function updatePreferences(values) {
  return apiRequest('/preferences', {
    method: 'PATCH',
    body: values,
  })
}
