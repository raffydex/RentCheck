import { randomUUID } from 'node:crypto'
import { ApiError, sendJson, sendNoContent } from '../lib/http.js'
import { requireAuth } from '../lib/session.js'

export function listNotifications(ctx) {
  const user = requireAuth(ctx)
  const rows = ctx.db.prepare(`
    SELECT id, kind, title, body, inspection_id, read_at, created_at
    FROM notifications
    WHERE user_id = ?
    ORDER BY created_at DESC, id DESC
  `).all(user.id)
  sendJson(ctx.res, 200, {
    items: rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      title: row.title,
      body: row.body,
      inspectionId: row.inspection_id,
      readAt: row.read_at,
      createdAt: row.created_at,
    })),
  })
}

export function markNotificationRead(ctx) {
  const user = requireAuth(ctx)
  const result = ctx.db.prepare(`
    UPDATE notifications
    SET read_at = COALESCE(read_at, ?)
    WHERE id = ? AND user_id = ?
  `).run(new Date().toISOString(), ctx.params.id, user.id)
  if (result.changes === 0) {
    throw new ApiError(404, 'NOTIFICATION_NOT_FOUND', 'This notification was not found.')
  }
  sendNoContent(ctx.res)
}

async function sendNotificationEmail(config, to, subject, text) {
  if (config.resendApiKey) {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: config.emailFrom,
        to: [to],
        subject,
        text,
      }),
    })
    if (!response.ok) {
      throw new Error(`Email sender failed with status ${response.status}`)
    }
    return
  }
  console.info(`[email:dev] Notification for ${to}: ${subject} - ${text}`)
}

export async function createNotification(db, config, userId, { kind, title, body, inspectionId }) {
  const now = new Date().toISOString()
  const id = randomUUID()
  db.prepare(`
    INSERT INTO notifications (id, user_id, inspection_id, kind, title, body, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, userId, inspectionId ?? null, kind, title, body, now)

  const user = db.prepare(`
    SELECT u.email, p.notifications_enabled
    FROM users u
    LEFT JOIN user_preferences p ON p.user_id = u.id
    WHERE u.id = ?
  `).get(userId)

  if (user?.notifications_enabled) {
    try {
      await sendNotificationEmail(config, user.email, title, body)
    } catch (error) {
      console.warn('Unable to send notification email:', error)
    }
  }

  return id
}

export function hasNotification(db, userId, inspectionId, kind) {
  const row = db.prepare(`
    SELECT id FROM notifications
    WHERE user_id = ? AND inspection_id = ? AND kind = ?
  `).get(userId, inspectionId, kind)
  return Boolean(row)
}