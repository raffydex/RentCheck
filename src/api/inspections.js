import { apiRequest } from './client.js'

export function listInspections(status) {
  const query = status ? `?status=${encodeURIComponent(status)}` : ''
  return apiRequest(`/inspections${query}`)
}

export function listInspectionAreas() {
  return apiRequest('/inspection-areas')
}

export function getInspectionAvailability({ propertyId, month }) {
  const searchParams = new URLSearchParams({ propertyId, month })
  return apiRequest(`/inspections/availability?${searchParams.toString()}`)
}

export function createInspection({ propertyId, date, time, areaIds }) {
  return apiRequest('/inspections', {
    method: 'POST',
    body: { propertyId, date, time, areaIds },
  })
}

export function cancelInspection(inspectionId) {
  return apiRequest(`/inspections/${encodeURIComponent(inspectionId)}/cancel`, {
    method: 'POST',
  })
}

export function getInspection(inspectionId) {
  return apiRequest(`/inspections/${encodeURIComponent(inspectionId)}`)
}
