import { randomUUID } from 'node:crypto'
import { ApiError, sendJson, sendNoContent } from '../lib/http.js'
import { requireAuth } from '../lib/session.js'

export async function listNotifications(ctx) {
  const user = requireAuth(ctx)
  const { rows } = await ctx.db.query(`
    SELECT id, kind, title, body, inspection_id, read_at, created_at
    FROM notifications
    WHERE user_id = $1
    ORDER BY created_at DESC, id DESC
  `, [user.id])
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

export async function markNotificationRead(ctx) {
  const user = requireAuth(ctx)
  const result = await ctx.db.query(`
    UPDATE notifications
    SET read_at = COALESCE(read_at, $1)
    WHERE id = $2 AND user_id = $3
  `, [new Date(), ctx.params.id, user.id])
  if (result.rowCount === 0) {
    throw new ApiError(404, 'NOTIFICATION_NOT_FOUND', 'This notification was not found.')
  }
  sendNoContent(ctx.res)
}

export async function createNotification(db, emailSender, userId, { kind, title, body, inspectionId }) {
  const now = new Date()
  const id = randomUUID()
  await db.query(`
    INSERT INTO notifications (id, user_id, inspection_id, kind, title, body, created_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7)
  `, [id, userId, inspectionId ?? null, kind, title, body, now])

  const { rows } = await db.query(`
    SELECT u.email, p.notifications_enabled
    FROM users u
    LEFT JOIN user_preferences p ON p.user_id = u.id
    WHERE u.id = $1
  `, [userId])
  const user = rows[0]

  if (user?.notifications_enabled && emailSender) {
    try {
      await emailSender({ to: user.email, subject: title, text: body })
    } catch (error) {
      console.warn('Unable to send notification email:', error)
    }
  }

  return id
}

export async function hasNotification(db, userId, inspectionId, kind) {
  const { rows } = await db.query(`
    SELECT id FROM notifications
    WHERE user_id = $1 AND inspection_id = $2 AND kind = $3
  `, [userId, inspectionId, kind])
  return Boolean(rows[0])
}
