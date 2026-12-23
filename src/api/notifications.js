import { apiRequest } from './client.js'

export function listNotifications() {
  return apiRequest('/notifications')
}

export function markNotificationRead(notificationId) {
  return apiRequest(`/notifications/${encodeURIComponent(notificationId)}/read`, {
    method: 'PATCH',
  })
}