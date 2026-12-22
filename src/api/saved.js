import { apiRequest } from './client.js'

export function listSavedProperties() {
  return apiRequest('/saved-properties')
}

export function saveProperty(propertyId) {
  return apiRequest(`/saved-properties/${encodeURIComponent(propertyId)}`, {
    method: 'POST',
  })
}

export function unsaveProperty(propertyId) {
  return apiRequest(`/saved-properties/${encodeURIComponent(propertyId)}`, {
    method: 'DELETE',
  })
}
