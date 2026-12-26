import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { createMemoryStorage } from './lib/storage.js'
import { migrateSqliteToPostgres } from './scripts/migrate-sqlite-to-postgres.js'
import { createTestDatabase } from './test-helpers.js'

const sqliteSchema = `
CREATE TABLE roles (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
CREATE TABLE inspection_areas (id INTEGER PRIMARY KEY, label TEXT NOT NULL UNIQUE, sort_order INTEGER NOT NULL, is_active INTEGER NOT NULL);
CREATE TABLE inspection_time_slots (id INTEGER PRIMARY KEY, label TEXT NOT NULL UNIQUE, start_time TEXT NOT NULL, is_active INTEGER NOT NULL);
CREATE TABLE users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
  email_verified_at TEXT, status TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE user_profiles (
  user_id TEXT PRIMARY KEY, first_name TEXT NOT NULL, last_name TEXT NOT NULL,
  phone TEXT, avatar_url TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE user_preferences (
  user_id TEXT PRIMARY KEY, inspection_interest INTEGER NOT NULL,
  notifications_enabled INTEGER NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE sessions (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL, revoked_at TEXT, created_at TEXT NOT NULL
);
CREATE TABLE user_roles (user_id TEXT NOT NULL, role_id INTEGER NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (user_id, role_id));
CREATE TABLE properties (
  id TEXT PRIMARY KEY, category TEXT NOT NULL, location_text TEXT NOT NULL, state TEXT NOT NULL, lga TEXT NOT NULL,
  rent_kobo INTEGER, buy_kobo INTEGER, shortlet_kobo INTEGER, bedrooms INTEGER NOT NULL, bathrooms INTEGER NOT NULL,
  area_text TEXT NOT NULL, furnished INTEGER NOT NULL, has_virtual_tour INTEGER NOT NULL,
  agent_id TEXT, agent_display_name TEXT, cost_breakdown_json TEXT, about_sections_json TEXT,
  status TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE property_media (
  id TEXT PRIMARY KEY, property_id TEXT NOT NULL, kind TEXT NOT NULL, url TEXT NOT NULL, alt_text TEXT NOT NULL,
  sort_order INTEGER NOT NULL, is_primary INTEGER NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE saved_properties (user_id TEXT NOT NULL, property_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (user_id, property_id));
CREATE TABLE inspections (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, property_id TEXT NOT NULL, type TEXT NOT NULL, status TEXT NOT NULL,
  date TEXT NOT NULL, time TEXT NOT NULL, starts_at TEXT NOT NULL, time_slot_id INTEGER NOT NULL,
  agent_id TEXT, agent_display_name TEXT NOT NULL, property_name_snapshot TEXT NOT NULL,
  property_category_snapshot TEXT NOT NULL, property_image_snapshot TEXT, recording_url TEXT,
  started_at TEXT, cancelled_at TEXT, completed_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE inspection_selected_areas (inspection_id TEXT NOT NULL, area_id INTEGER NOT NULL, PRIMARY KEY (inspection_id, area_id));
CREATE TABLE email_verification_codes (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, purpose TEXT NOT NULL, code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL, attempts INTEGER NOT NULL, consumed_at TEXT, created_at TEXT NOT NULL
);
`

const now = '2026-12-26T10:00:00.000Z'
const avatarBytes = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('avatar'),
])

function createSqliteFixture(sqlitePath, uploadsDir) {
  const db = new DatabaseSync(sqlitePath)
  db.exec(sqliteSchema)
  db.prepare('INSERT INTO roles (id, name) VALUES (?, ?)').run(1, 'seeker')
  db.prepare('INSERT INTO inspection_areas (id, label, sort_order, is_active) VALUES (?, ?, ?, ?)').run(1, 'Kitchen', 1, 1)
  db.prepare('INSERT INTO inspection_time_slots (id, label, start_time, is_active) VALUES (?, ?, ?, ?)').run(1, '9:00 AM', '09:00', 1)
  db.prepare('INSERT INTO users (id, email, password_hash, email_verified_at, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run('user-1', 'migrate@example.com', 'scrypt$hash', now, 'active', now, now)
  db.prepare('INSERT INTO user_profiles (user_id, first_name, last_name, phone, avatar_url, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run('user-1', 'Ada', 'Okafor', null, '/api/media/avatars/avatar-1.png', now, now)
  db.prepare('INSERT INTO user_preferences (user_id, inspection_interest, notifications_enabled, updated_at) VALUES (?, ?, ?, ?)')
    .run('user-1', 1, 0, now)
  db.prepare('INSERT INTO sessions (id, user_id, token_hash, expires_at, revoked_at, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run('session-1', 'user-1', 'token-hash', '2027-01-25T10:00:00.000Z', null, now)
  db.prepare('INSERT INTO user_roles (user_id, role_id, created_at) VALUES (?, ?, ?)').run('user-1', 1, now)
  db.prepare(`INSERT INTO properties (
    id, category, location_text, state, lga, rent_kobo, buy_kobo, shortlet_kobo, bedrooms, bathrooms,
    area_text, furnished, has_virtual_tour, agent_id, agent_display_name, cost_breakdown_json,
    about_sections_json, status, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    '11111111-1111-4111-8111-111111111101', 'Self Contain', 'Lekki Phase 1, Lagos', 'Lagos', 'Eti-Osa',
    48000000, 4650000000, 3500000, 1, 1, '754 ft²', 1, 0, null, 'Babalola Samuel',
    JSON.stringify({ total: 100 }), JSON.stringify([{ title: 'Specifications', items: [] }]), 'active', now, now,
  )
  db.prepare('INSERT INTO property_media (id, property_id, kind, url, alt_text, sort_order, is_primary, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run('media-1', '11111111-1111-4111-8111-111111111101', 'image', '/images/properties/self-1.webp', 'Interior', 0, 1, now)
  db.prepare('INSERT INTO saved_properties (user_id, property_id, created_at) VALUES (?, ?, ?)')
    .run('user-1', '11111111-1111-4111-8111-111111111101', now)
  db.prepare(`INSERT INTO inspections (
    id, user_id, property_id, type, status, date, time, starts_at, time_slot_id,
    agent_display_name, property_name_snapshot, property_category_snapshot, created_at, updated_at
  ) VALUES (?, ?, ?, 'virtual', 'upcoming', ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    'inspection-1', 'user-1', '11111111-1111-4111-8111-111111111101',
    '2026-12-28', '9:00 AM', '2026-12-28T08:00:00.000Z', 1,
    'Babalola Samuel', 'Lekki Phase 1, Lagos', 'Self Contain', now, now,
  )
  db.prepare('INSERT INTO inspection_selected_areas (inspection_id, area_id) VALUES (?, ?)').run('inspection-1', 1)
  db.prepare('INSERT INTO email_verification_codes (id, user_id, purpose, code_hash, expires_at, attempts, consumed_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run('code-1', 'user-1', 'verify', 'code-hash', '2026-12-26T10:10:00.000Z', 0, now, now)
  db.close()

  const avatarsDir = path.join(uploadsDir, 'avatars')
  fs.mkdirSync(avatarsDir, { recursive: true })
  fs.writeFileSync(path.join(avatarsDir, 'avatar-1.png'), avatarBytes)
}

test('migration copies SQLite rows and avatar files into PostgreSQL and object storage', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rentcheck-migration-'))
  const sqlitePath = path.join(tempDir, 'rentcheck.db')
  const uploadsDir = path.join(tempDir, 'uploads')
  const db = await createTestDatabase({ seed: false, driver: 'postgres' })
  const storage = createMemoryStorage()
  const logger = { log() {} }

  try {
    createSqliteFixture(sqlitePath, uploadsDir)

    const result = await migrateSqliteToPostgres({
      sqlitePath,
      uploadsDir,
      db,
      storage,
      logger,
    })

    assert.equal(result.rowCounts.users, 1)
    assert.equal(result.rowCounts.properties, 1)
    assert.equal(result.rowCounts.notifications, 0)
    assert.equal(result.filesCopied, 1)

    const user = (await db.query('SELECT * FROM users WHERE id = $1', ['user-1'])).rows[0]
    assert.equal(user.email, 'migrate@example.com')
    assert.ok(user.email_verified_at instanceof Date)

    const profile = (await db.query('SELECT * FROM user_profiles WHERE user_id = $1', ['user-1'])).rows[0]
    assert.equal(profile.first_name, 'Ada')
    assert.equal(profile.avatar_url, '/api/media/avatars/avatar-1.png')

    const preferences = (await db.query('SELECT * FROM user_preferences WHERE user_id = $1', ['user-1'])).rows[0]
    assert.equal(preferences.inspection_interest, true)
    assert.equal(preferences.notifications_enabled, false)

    const property = (await db.query('SELECT * FROM properties WHERE id = $1', ['11111111-1111-4111-8111-111111111101'])).rows[0]
    assert.equal(property.furnished, true)
    assert.equal(property.has_virtual_tour, false)
    assert.equal(Number(property.rent_kobo), 48000000)

    const media = (await db.query('SELECT * FROM property_media WHERE id = $1', ['media-1'])).rows[0]
    assert.equal(media.is_primary, true)

    const inspection = (await db.query('SELECT * FROM inspections WHERE id = $1', ['inspection-1'])).rows[0]
    assert.equal(inspection.status, 'upcoming')
    assert.ok(inspection.starts_at instanceof Date)

    const storedAvatar = await storage.get('avatars/avatar-1.png')
    assert.ok(storedAvatar)
    assert.deepEqual(storedAvatar.body, avatarBytes)
    assert.equal(storedAvatar.contentType, 'image/png')

    await assert.rejects(
      migrateSqliteToPostgres({ sqlitePath, uploadsDir, db, storage, logger }),
      /not empty/,
    )
  } finally {
    await db.end()
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
})
