import { apiRequest } from './client.js'

export function listProperties(params = {}) {
  const searchParams = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.set(key, String(value))
    }
  })
  const query = searchParams.toString()
  return apiRequest(`/properties${query ? `?${query}` : ''}`)
}

export function getProperty(propertyId) {
  return apiRequest(`/properties/${encodeURIComponent(propertyId)}`)
}
