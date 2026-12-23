import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { readConfig } from './config.js'
import { openDatabase } from './db.js'
import { createUserRecords } from './db.js'
import { syncInspectionStatuses } from './modules/inspections.js'

test('starting-soon notification is created when an inspection starts', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rentcheck-notif-'))
  const config = readConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: path.join(tempDir, 'test.db'),
    UPLOADS_DIR: path.join(tempDir, 'uploads'),
    AUTH_SECRET: 'test-secret',
    EXPOSE_DEV_CODE: 'true',
  })
  const db = openDatabase(config.dbPath)

  try {
    const userId = createUserRecords(db, {
      firstName: 'Test',
      lastName: 'User',
      email: 'test@example.com',
      passwordHash: 'hash',
    })
    db.prepare(`UPDATE user_preferences SET notifications_enabled = 1 WHERE user_id = ?`).run(userId)

    const property = db.prepare(`SELECT id, location_text, category FROM properties LIMIT 1`).get()
    const now = new Date()
    const startsAt = now.toISOString()
    const id = randomUUID()

    db.prepare(`
      INSERT INTO inspections (
        id, user_id, property_id, status, date, time, starts_at, time_slot_id,
        property_name_snapshot, property_category_snapshot, created_at, updated_at
      ) VALUES (?, ?, ?, 'upcoming', ?, ?, ?, 1, ?, ?, ?, ?)
    `).run(
      id,
      userId,
      property.id,
      now.toISOString().slice(0, 10),
      '10:00 AM',
      startsAt,
      property.location_text,
      property.category,
      now.toISOString(),
      now.toISOString(),
    )

    const emailSender = async () => {}
    await syncInspectionStatuses(db, emailSender, new Date(now.getTime() + 60 * 1000))

    const row = db.prepare(`SELECT kind FROM notifications WHERE user_id = ? AND inspection_id = ?`).get(userId, id)
    assert.equal(row.kind, 'inspection_starting_soon')
  } finally {
    db.close()
  }
})