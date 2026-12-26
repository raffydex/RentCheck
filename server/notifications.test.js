import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { createUserRecords } from './db.js'
import { syncInspectionStatuses } from './modules/inspections.js'
import { createTestDatabase } from './test-helpers.js'

test('starting-soon notification is created when an inspection starts', async () => {
  const db = await createTestDatabase()

  try {
    const userId = await createUserRecords(db, {
      firstName: 'Test',
      lastName: 'User',
      email: 'test@example.com',
      passwordHash: 'hash',
    })
    await db.query('UPDATE user_preferences SET notifications_enabled = TRUE WHERE user_id = $1', [userId])

    const property = (await db.query('SELECT id, location_text, category FROM properties LIMIT 1')).rows[0]
    const now = new Date()
    const startsAt = now
    const id = randomUUID()

    await db.query(`
      INSERT INTO inspections (
        id, user_id, property_id, status, date, time, starts_at, time_slot_id,
        property_name_snapshot, property_category_snapshot, created_at, updated_at
      ) VALUES ($1, $2, $3, 'upcoming', $4, '10:00 AM', $5, 1, $6, $7, $8, $9)
    `, [
      id,
      userId,
      property.id,
      now.toISOString().slice(0, 10),
      startsAt,
      property.location_text,
      property.category,
      now,
      now,
    ])

    const emailSender = async () => {}
    await syncInspectionStatuses(db, emailSender, new Date(now.getTime() + 60 * 1000))

    const row = (await db.query(
      'SELECT kind FROM notifications WHERE user_id = $1 AND inspection_id = $2',
      [userId, id],
    )).rows[0]
    assert.equal(row.kind, 'inspection_starting_soon')
  } finally {
    await db.end()
  }
})
