import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { readConfig } from '../config.js'
import { applySchema, createPool, withTransaction } from '../db.js'
import { contentTypeForKey, createR2Storage } from '../lib/storage.js'

export const migrationTables = [
  'roles',
  'inspection_areas',
  'inspection_time_slots',
  'users',
  'user_identities',
  'user_profiles',
  'user_preferences',
  'sessions',
  'user_roles',
  'properties',
  'property_media',
  'saved_properties',
  'inspections',
  'inspection_selected_areas',
  'notifications',
  'email_verification_codes',
]

const booleanColumns = new Set([
  'furnished',
  'has_virtual_tour',
  'is_primary',
  'is_active',
  'inspection_interest',
  'notifications_enabled',
])

const bigintColumns = new Set(['rent_kobo', 'buy_kobo', 'shortlet_kobo'])

function sqliteSnapshot(sqlitePath) {
  if (!fs.existsSync(sqlitePath)) {
    throw new Error(`SQLite file not found: ${sqlitePath}`)
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rentcheck-migrate-'))
  const snapshotPath = path.join(tempDir, 'source.db')
  const source = new DatabaseSync(sqlitePath)
  try {
    const escapedPath = snapshotPath.replaceAll("'", "''")
    source.exec(`VACUUM INTO '${escapedPath}'`)
  } finally {
    source.close()
  }
  return { tempDir, snapshotPath }
}

function listSqliteTables(db) {
  return new Set(
    db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .all()
      .map((row) => row.name),
  )
}

function convertValue(column, value) {
  if (value === null || value === undefined) return null
  if (booleanColumns.has(column)) return Boolean(value)
  if (bigintColumns.has(column)) return Number(value)
  return value
}

function listUploadFiles(directory, root = directory) {
  if (!fs.existsSync(directory)) return []
  const files = []
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      files.push(...listUploadFiles(entryPath, root))
    } else if (entry.isFile()) {
      files.push({
        filePath: entryPath,
        key: `${path.basename(root)}/${path.relative(root, entryPath).split(path.sep).join('/')}`,
      })
    }
  }
  return files
}

export async function migrateSqliteToPostgres({ sqlitePath, uploadsDir, db, storage, logger = console }) {
  if (!db) throw new Error('A target database is required.')
  if (!storage) throw new Error('A target storage adapter is required.')

  const { tempDir, snapshotPath } = sqliteSnapshot(sqlitePath)
  const uploadedKeys = []

  try {
    await applySchema(db)

    for (const table of migrationTables) {
      const { rows } = await db.query(`SELECT COUNT(*)::int AS count FROM ${table}`)
      if (rows[0].count !== 0) {
        throw new Error(`Target table "${table}" is not empty. Import needs a clean database.`)
      }
    }

    const source = new DatabaseSync(snapshotPath, { readOnly: true })
    let sourceTables
    const sourceCounts = {}
    try {
      sourceTables = listSqliteTables(source)
      for (const table of migrationTables) {
        sourceCounts[table] = sourceTables.has(table)
          ? source.prepare(`SELECT COUNT(*) AS count FROM "${table}"`).get().count
          : 0
      }

      const uploadFiles = listUploadFiles(path.join(uploadsDir, 'avatars'))
      for (const file of uploadFiles) {
        const body = fs.readFileSync(file.filePath)
        await storage.put(file.key, body, contentTypeForKey(file.key))
        uploadedKeys.push(file.key)
        const stored = await storage.get(file.key)
        if (!stored || !stored.body.equals(body)) {
          throw new Error(`Uploaded file verification failed for ${file.key}`)
        }
      }

      await withTransaction(db, async (client) => {
        for (const table of migrationTables) {
          if (!sourceTables.has(table)) continue

          const sourceColumns = source.prepare(`PRAGMA table_info("${table}")`).all().map((column) => column.name)
          const targetResult = await client.query(`
            SELECT column_name FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = $1
            ORDER BY ordinal_position
          `, [table])
          const targetColumns = new Set(targetResult.rows.map((row) => row.column_name))
          const columns = sourceColumns.filter((column) => targetColumns.has(column))
          if (columns.length === 0) continue

          const placeholders = columns.map((_, index) => `$${index + 1}`).join(', ')
          const insertSql = `INSERT INTO "${table}" (${columns.map((column) => `"${column}"`).join(', ')}) VALUES (${placeholders})`
          const rows = source.prepare(`SELECT ${columns.map((column) => `"${column}"`).join(', ')} FROM "${table}"`).all()

          for (const row of rows) {
            await client.query(insertSql, columns.map((column) => convertValue(column, row[column])))
          }
        }

        for (const table of migrationTables) {
          const { rows } = await client.query(`SELECT COUNT(*)::int AS count FROM ${table}`)
          if (rows[0].count !== sourceCounts[table]) {
            throw new Error(`Row count mismatch for "${table}": expected ${sourceCounts[table]}, got ${rows[0].count}`)
          }
        }
      })

      logger.log(`Copied ${migrationTables.length} tables and ${uploadedKeys.length} avatar file(s).`)
      logger.log(`Row counts: ${JSON.stringify(sourceCounts)}`)
      return { rowCounts: sourceCounts, filesCopied: uploadedKeys.length }
    } finally {
      source.close()
    }
  } catch (error) {
    for (const key of uploadedKeys) {
      await storage.delete(key).catch(() => {})
    }
    throw error
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
}

async function main() {
  const config = readConfig(process.env)
  const sqlitePath = process.env.SQLITE_PATH ?? 'server/data/rentcheck.db'
  const uploadsDir = process.env.UPLOADS_DIR ?? 'server/uploads'

  if (!config.databaseUrl) {
    throw new Error('DATABASE_URL must be set to the direct Neon connection string.')
  }
  if (config.storageDriver !== 'r2') {
    throw new Error('Set R2 storage variables before running the migration.')
  }

  const db = createPool(config.databaseUrl, { max: 1 })
  try {
    await migrateSqliteToPostgres({
      sqlitePath,
      uploadsDir,
      db,
      storage: createR2Storage(config),
    })
  } finally {
    await db.end()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error('Migration failed:', error.message)
    process.exit(1)
  })
}
