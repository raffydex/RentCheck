import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import pg from 'pg'

const { Pool } = pg

const serverDir = path.dirname(fileURLToPath(import.meta.url))
const schemaPath = path.join(serverDir, 'schema.sql')
const sqliteSchemaPath = path.join(serverDir, 'schema.sqlite.sql')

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

const sqliteBooleanColumns = new Set([
  'furnished',
  'has_virtual_tour',
  'is_active',
  'is_primary',
  'inspection_interest',
  'notifications_enabled',
  'email_verified',
])

export function createPool(connectionString, options = {}) {
  const pool = new Pool({
    connectionString,
    max: options.max ?? 5,
    idleTimeoutMillis: options.idleTimeoutMillis ?? 30000,
    connectionTimeoutMillis: options.connectionTimeoutMillis ?? 10000,
  })
  pool.on('error', (error) => {
    console.error('PostgreSQL pool error:', error.message)
  })
  return pool
}

export async function applySchema(db) {
  const statements = fs.readFileSync(schemaPath, 'utf8')
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean)
  for (const statement of statements) {
    await db.query(statement)
  }
}

export async function withTransaction(db, callback) {
  const client = await db.connect()
  try {
    await client.query('BEGIN')
    const result = await callback(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export async function openPostgresDatabase(connectionString) {
  const db = createPool(connectionString)
  try {
    await initializeDatabase(db)
    db.driver = 'postgres'
    return db
  } catch (error) {
    await db.end()
    throw error
  }
}

export async function openDatabase({ databaseUrl = '', dbPath = '' } = {}) {
  const postgresUrl = String(databaseUrl ?? '').trim()
  if (postgresUrl) return openPostgresDatabase(postgresUrl)
  if (dbPath) return openSqliteDatabase(dbPath)
  throw new Error('Set DATABASE_URL for PostgreSQL or DATABASE_PATH for SQLite.')
}

export async function initializeDatabase(db) {
  await applySchema(db)
  await seedDatabase(db)
}

function convertSqliteRow(row) {
  const result = {}
  for (const key of Object.keys(row)) {
    const value = row[key]
    result[key] = sqliteBooleanColumns.has(key) && value !== null ? Boolean(value) : value
  }
  return result
}

function toSqliteParam(value) {
  if (value === undefined || value === null) return null
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'boolean') return value ? 1 : 0
  return value
}

function translateSqliteSql(text) {
  const order = []
  const sql = text.replace(/\$(\d+)/g, (_, index) => {
    order.push(Number(index) - 1)
    return '?'
  })
  return { sql, order }
}

function normalizeSqliteError(error) {
  if (/UNIQUE constraint failed/i.test(error?.message ?? '')) {
    const duplicate = new Error(error.message)
    duplicate.code = '23505'
    return duplicate
  }
  return error
}

function createSqliteClient(raw) {
  async function query(text, params = []) {
    const trimmed = text.trim()
    if (/^(BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE)\b/i.test(trimmed)) {
      raw.exec(trimmed)
      return { rows: [], rowCount: 0 }
    }

    const { sql, order } = translateSqliteSql(text)
    const values = order.map((index) => toSqliteParam(params[index]))
    try {
      if (/^(SELECT|WITH|PRAGMA)\b/i.test(trimmed)) {
        const rows = raw.prepare(sql).all(...values).map(convertSqliteRow)
        return { rows, rowCount: rows.length }
      }
      const info = raw.prepare(sql).run(...values)
      return { rows: [], rowCount: Number(info.changes ?? 0) }
    } catch (error) {
      throw normalizeSqliteError(error)
    }
  }
  return { query }
}

function createSqliteDatabase(raw) {
  const client = createSqliteClient(raw)
  let txTail = Promise.resolve()
  let txActive = false
  let txDone = Promise.resolve()
  let finishTransaction = () => {}

  function connect() {
    const previous = txTail
    let releaseTurn = () => {}
    const turn = new Promise((resolve) => {
      releaseTurn = resolve
    })
    txTail = previous.then(() => turn)

    return previous.then(() => {
      txActive = true
      txDone = new Promise((resolve) => {
        finishTransaction = resolve
      })
      return {
        query: client.query,
        release() {
          txActive = false
          finishTransaction()
          releaseTurn()
        },
      }
    })
  }

  async function query(text, params = []) {
    if (txActive) await txDone
    return client.query(text, params)
  }

  return {
    driver: 'sqlite',
    query,
    connect,
    async end() {
      if (txActive) await txDone
      raw.close()
    },
  }
}

function tableColumns(raw, table) {
  return raw.prepare(`PRAGMA table_info("${table}")`).all()
}

function rebuildUsersTable(raw) {
  raw.exec('PRAGMA foreign_keys = OFF')
  try {
    raw.exec('BEGIN')
    raw.exec(`
      CREATE TABLE users_migrated (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT,
        email_verified_at TEXT,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO users_migrated (id, email, password_hash, email_verified_at, status, created_at, updated_at)
      SELECT id, email, password_hash, email_verified_at, status, created_at, updated_at FROM users;
      DROP TABLE users;
      ALTER TABLE users_migrated RENAME TO users;
    `)
    raw.exec('COMMIT')
  } catch (error) {
    raw.exec('ROLLBACK')
    throw error
  } finally {
    raw.exec('PRAGMA foreign_keys = ON')
  }
}

function ensureSqliteMigrations(raw) {
  const codeColumns = tableColumns(raw, 'email_verification_codes')
  if (!codeColumns.some((column) => column.name === 'purpose')) {
    raw.exec("ALTER TABLE email_verification_codes ADD COLUMN purpose TEXT NOT NULL DEFAULT 'verify'")
  }
  const propertyColumns = tableColumns(raw, 'properties')
  if (!propertyColumns.some((column) => column.name === 'cost_breakdown_json')) {
    raw.exec('ALTER TABLE properties ADD COLUMN cost_breakdown_json TEXT')
  }
  if (!propertyColumns.some((column) => column.name === 'about_sections_json')) {
    raw.exec('ALTER TABLE properties ADD COLUMN about_sections_json TEXT')
  }
  const sessionColumns = tableColumns(raw, 'sessions')
  if (!sessionColumns.some((column) => column.name === 'reauthenticated_at')) {
    raw.exec('ALTER TABLE sessions ADD COLUMN reauthenticated_at TEXT')
  }
  const userColumns = tableColumns(raw, 'users')
  const passwordColumn = userColumns.find((column) => column.name === 'password_hash')
  if (passwordColumn && passwordColumn.notnull === 1) {
    rebuildUsersTable(raw)
  }
}

function checkSqliteForeignKeys(raw) {
  const violations = raw.prepare('PRAGMA foreign_key_check').all()
  if (violations.length > 0) {
    const first = violations[0]
    throw new Error(
      `SQLite foreign key check failed after migration: ${violations.length} violation(s) (table ${first.table}, row ${first.rowid} references missing parent ${first.parent}).`,
    )
  }
}

export async function openSqliteDatabase(dbPath, { seed = true } = {}) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true })
  }

  const raw = new DatabaseSync(dbPath)
  try {
    raw.exec('PRAGMA foreign_keys = ON')
    if (dbPath !== ':memory:') {
      raw.exec('PRAGMA journal_mode = WAL')
    }
    raw.exec(fs.readFileSync(sqliteSchemaPath, 'utf8'))
    ensureSqliteMigrations(raw)
    checkSqliteForeignKeys(raw)
    const db = createSqliteDatabase(raw)
    if (seed) await seedDatabase(db)
    return db
  } catch (error) {
    raw.close()
    throw error
  }
}

export async function seedDatabase(db) {
  const now = new Date()

  for (const [index, role] of roles.entries()) {
    await db.query(
      'INSERT INTO roles (id, name) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [index + 1, role],
    )
  }

  for (const area of inspectionAreas) {
    await db.query(
      'INSERT INTO inspection_areas (id, label, sort_order, is_active) VALUES ($1, $2, $3, TRUE) ON CONFLICT DO NOTHING',
      area,
    )
  }

  for (const slot of timeSlots) {
    await db.query(
      'INSERT INTO inspection_time_slots (id, label, start_time, is_active) VALUES ($1, $2, $3, TRUE) ON CONFLICT DO NOTHING',
      slot,
    )
  }

  const powerOptions = [
    ['24/7 power supply', 'Water treatment plant', 'Prepaid meter'],
    ['Solar backup', 'Borehole water', 'Prepaid meter'],
    ['Inverter backup', 'Treated water', 'Prepaid meter'],
  ]
  const securityOptions = [
    ['Gated compound', 'CCTV coverage', 'On-site security'],
    ['Gated estate', '24/7 security guards', 'Access control'],
    ['Fenced compound', 'CCTV coverage', 'Security post'],
  ]
  const interiorOptions = [
    ['Modern finishes', 'Fitted kitchen', 'Wardrobes'],
    ['Tiled floors', 'Built-in cabinets', 'Modern lighting'],
    ['POP ceiling', 'Fitted wardrobes', 'Quality fittings'],
  ]
  const neighborhoodOptions = [
    ['Quiet area', 'Good road network', 'Near schools and hospitals'],
    ['Busy area', 'Close to markets', 'Near transport hubs'],
    ['Residential area', 'Good drainage', 'Near recreation centers'],
  ]

  for (const [index, property] of properties.entries()) {
    const [
      id, category, location, state, lga, rent, buy, shortlet,
      bedrooms, bathrooms, area, furnished, virtualTour, image,
    ] = property

    const costBreakdown = {
      annual_rent: rent,
      agency_fee: Math.round(rent * 0.1),
      legal_fee: 50000,
      caution_deposit: Math.round(rent * 0.5),
      service_charge: 100000,
      total:
        rent +
        Math.round(rent * 0.1) +
        50000 +
        Math.round(rent * 0.5) +
        100000,
    }
    const aboutSections = [
      {
        title: 'Specifications',
        items: [
          `${bedrooms} bedroom${bedrooms === 1 ? '' : 's'}`,
          `${bathrooms} bathroom${bathrooms === 1 ? '' : 's'}`,
          `${area} living space`,
          furnished ? 'Furnished' : 'Unfurnished',
        ],
      },
      {
        title: 'Power and utilities',
        items: powerOptions[index % powerOptions.length],
      },
      {
        title: 'Building and security',
        items: securityOptions[index % securityOptions.length],
      },
      {
        title: 'Location and accessibility',
        items: [
          `Located in ${lga}, ${state}`,
          'Close to major roads',
          'Near shopping centers',
        ],
      },
      {
        title: 'Interior features',
        items: interiorOptions[index % interiorOptions.length],
      },
      {
        title: 'Neighborhood',
        items: neighborhoodOptions[index % neighborhoodOptions.length],
      },
    ]

    await db.query(
      `INSERT INTO properties (
        id, category, location_text, state, lga,
        rent_kobo, buy_kobo, shortlet_kobo, bedrooms, bathrooms, area_text,
        furnished, has_virtual_tour, agent_display_name, cost_breakdown_json,
        about_sections_json, status, created_at, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
        'Babalola Samuel', $14, $15, 'active', $16, $17
      ) ON CONFLICT DO NOTHING`,
      [
        id, category, location, state, lga,
        rent * 100, buy * 100, shortlet * 100, bedrooms, bathrooms, area,
        Boolean(furnished), Boolean(virtualTour),
        JSON.stringify(costBreakdown),
        JSON.stringify(aboutSections),
        now, now,
      ],
    )

    await db.query(
      `INSERT INTO property_media (
        id, property_id, kind, url, alt_text, sort_order, is_primary, created_at
      ) VALUES ($1, $2, 'image', $3, $4, 0, TRUE, $5) ON CONFLICT DO NOTHING`,
      [
        `21111111-1111-4111-8111-${id.slice(-12)}`,
        id,
        image,
        `${category} interior at ${location}`,
        now,
      ],
    )
  }
}

export async function createOAuthUserRecords(db, {
  firstName,
  lastName,
  email,
  provider,
  sub,
  providerEmail,
  emailVerified,
}) {
  const now = new Date()
  const userId = randomUUID()
  await withTransaction(db, async (client) => {
    await client.query(
      'INSERT INTO users (id, email, password_hash, email_verified_at, created_at, updated_at) VALUES ($1, $2, NULL, $3, $4, $5)',
      [userId, email, now, now, now],
    )
    await client.query(
      'INSERT INTO user_profiles (user_id, first_name, last_name, created_at, updated_at) VALUES ($1, $2, $3, $4, $5)',
      [userId, firstName, lastName, now, now],
    )
    await client.query(
      'INSERT INTO user_preferences (user_id, inspection_interest, notifications_enabled, updated_at) VALUES ($1, FALSE, FALSE, $2)',
      [userId, now],
    )
    await client.query(
      `INSERT INTO user_roles (user_id, role_id, created_at)
       SELECT $1, id, $2 FROM roles WHERE name = 'seeker'`,
      [userId, now],
    )
    await client.query(
      `INSERT INTO user_identities (
        id, user_id, provider, provider_user_id, provider_email, email_verified,
        last_login_at, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [randomUUID(), userId, provider, sub, providerEmail || null, Boolean(emailVerified), now, now, now],
    )
  })
  return userId
}

export async function createUserRecords(db, { firstName, lastName, email, passwordHash }) {
  const now = new Date()
  const userId = randomUUID()
  await withTransaction(db, async (client) => {
    await client.query(
      'INSERT INTO users (id, email, password_hash, created_at, updated_at) VALUES ($1, $2, $3, $4, $5)',
      [userId, email, passwordHash, now, now],
    )
    await client.query(
      'INSERT INTO user_profiles (user_id, first_name, last_name, created_at, updated_at) VALUES ($1, $2, $3, $4, $5)',
      [userId, firstName, lastName, now, now],
    )
    await client.query(
      'INSERT INTO user_preferences (user_id, inspection_interest, notifications_enabled, updated_at) VALUES ($1, FALSE, FALSE, $2)',
      [userId, now],
    )
    await client.query(
      `INSERT INTO user_roles (user_id, role_id, created_at)
       SELECT $1, id, $2 FROM roles WHERE name = 'seeker'`,
      [userId, now],
    )
  })
  return userId
}
