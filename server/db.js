import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const serverDir = path.dirname(fileURLToPath(import.meta.url))
const schemaPath = path.join(serverDir, 'schema.sql')

const roles = ['seeker', 'landlord', 'agent', 'admin']

const inspectionAreas = [
  [1, 'Living room and bedrooms', 1],
  [2, 'Kitchen and bathrooms', 2],
  [3, 'Water and electricity', 3],
  [4, 'Parking and compound', 4],
  [5, 'Security and surroundings', 5],
  [6, 'Network signal', 6],
]

const timeSlots = [
  [1, '9:00 AM', '09:00'],
  [2, '11:00 AM', '11:00'],
  [3, '01:00 PM', '13:00'],
  [4, '02:00 PM', '14:00'],
  [5, '03:00 PM', '15:00'],
  [6, '04:00 PM', '16:00'],
]

const properties = [
  ['11111111-1111-4111-8111-111111111101', 'Self Contain', 'Lekki Phase 1, Lagos', 'Lagos', 'Eti-Osa', 480000, 48000000, 35000, 1, 1, '754 ft²', 1, 1, '/images/properties/self-1.webp'],
  ['11111111-1111-4111-8111-111111111102', 'Self Contain', 'Lekki Phase 1, Lagos', 'Lagos', 'Eti-Osa', 480000, 46500000, 35000, 1, 1, '754 ft²', 1, 1, '/images/properties/self-2.webp'],
  ['11111111-1111-4111-8111-111111111103', 'Self Contain', 'Lekki Phase 1, Lagos', 'Lagos', 'Eti-Osa', 480000, 48000000, 38000, 1, 1, '754 ft²', 0, 1, '/images/properties/self-3.webp'],
  ['11111111-1111-4111-8111-111111111104', 'Self Contain', 'Lekki Phase 1, Lagos', 'Lagos', 'Eti-Osa', 520000, 51000000, 42000, 1, 1, '790 ft²', 1, 0, '/images/properties/self-4.webp'],
  ['11111111-1111-4111-8111-111111111105', 'Mini Flat', 'Ikeja, Lagos', 'Lagos', 'Ikeja', 720000, 72000000, 50000, 1, 1, '980 ft²', 1, 1, '/images/properties/mini-1.webp'],
  ['11111111-1111-4111-8111-111111111106', 'Apartment', 'Ikoyi, Lagos', 'Lagos', 'Eti-Osa', 1200000, 125000000, 90000, 2, 2, '1,240 ft²', 1, 1, '/images/properties/apartment-1.webp'],
  ['11111111-1111-4111-8111-111111111107', 'Duplex', 'Victoria Island, Lagos', 'Lagos', 'Eti-Osa', 2400000, 235000000, 150000, 3, 3, '2,100 ft²', 0, 1, '/images/properties/duplex-1.webp'],
]

export function openDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  }

  const db = new DatabaseSync(dbPath)
  db.exec('PRAGMA foreign_keys = ON')
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL')
  }
  db.exec(fs.readFileSync(schemaPath, 'utf8'))
  ensureSchemaMigrations(db)
  seedDatabase(db)
  return db
}

function ensureSchemaMigrations(db) {
  const codeColumns = db.prepare('PRAGMA table_info(email_verification_codes)').all()
  if (!codeColumns.some((column) => column.name === 'purpose')) {
    db.exec("ALTER TABLE email_verification_codes ADD COLUMN purpose TEXT NOT NULL DEFAULT 'verify'")
  }
}

export function seedDatabase(db) {
  const now = new Date().toISOString()

  const insertRole = db.prepare('INSERT OR IGNORE INTO roles (id, name) VALUES (?, ?)')
  roles.forEach((role, index) => insertRole.run(index + 1, role))

  const insertArea = db.prepare(
    'INSERT OR IGNORE INTO inspection_areas (id, label, sort_order, is_active) VALUES (?, ?, ?, 1)',
  )
  inspectionAreas.forEach((area) => insertArea.run(...area))

  const insertSlot = db.prepare(
    'INSERT OR IGNORE INTO inspection_time_slots (id, label, start_time, is_active) VALUES (?, ?, ?, 1)',
  )
  timeSlots.forEach((slot) => insertSlot.run(...slot))

  const insertProperty = db.prepare(`
    INSERT OR IGNORE INTO properties (
      id, category, location_text, state, lga,
      rent_kobo, buy_kobo, shortlet_kobo, bedrooms, bathrooms, area_text,
      furnished, has_virtual_tour, agent_display_name, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Babalola Samuel', 'active', ?, ?)
  `)
  const insertMedia = db.prepare(`
    INSERT OR IGNORE INTO property_media (
      id, property_id, kind, url, alt_text, sort_order, is_primary, created_at
    ) VALUES (?, ?, 'image', ?, ?, 0, 1, ?)
  `)

  properties.forEach((property) => {
    const [
      id, category, location, state, lga, rent, buy, shortlet,
      bedrooms, bathrooms, area, furnished, virtualTour, image,
    ] = property
    insertProperty.run(
      id, category, location, state, lga,
      rent * 100, buy * 100, shortlet * 100, bedrooms, bathrooms, area,
      furnished, virtualTour, now, now,
    )
    insertMedia.run(
      `21111111-1111-4111-8111-${id.slice(-12)}`,
      id,
      image,
      `${category} interior at ${location}`,
      now,
    )
  })
}

export function createUserRecords(db, { firstName, lastName, email, passwordHash }) {
  const now = new Date().toISOString()
  const userId = randomUUID()
  db.exec('BEGIN')
  try {
    db.prepare(`
      INSERT INTO users (id, email, password_hash, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(userId, email, passwordHash, now, now)
    db.prepare(`
      INSERT INTO user_profiles (user_id, first_name, last_name, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(userId, firstName, lastName, now, now)
    db.prepare(`
      INSERT INTO user_preferences (user_id, inspection_interest, notifications_enabled, updated_at)
      VALUES (?, 0, 0, ?)
    `).run(userId, now)
    db.prepare(`
      INSERT INTO user_roles (user_id, role_id, created_at)
      SELECT ?, id, ? FROM roles WHERE name = 'seeker'
    `).run(userId, now)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  return userId
}
