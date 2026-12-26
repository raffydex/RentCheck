import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { readConfig } from './config.js'
import { createOAuthUserRecords, createUserRecords, openDatabase } from './db.js'
import { createStorage } from './lib/storage.js'

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'rentcheck-sqlite-'))
}

test('openDatabase uses SQLite when DATABASE_URL is empty and upgrades old data in place', async () => {
  const dir = tempDir()
  const dbPath = path.join(dir, 'rentcheck.db')
  const now = '2026-12-26T10:00:00.000Z'

  try {
    const legacy = new DatabaseSync(dbPath)
    legacy.exec(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        email_verified_at TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        revoked_at TEXT,
        created_at TEXT NOT NULL
      );
      INSERT INTO users (id, email, password_hash, email_verified_at, status, created_at, updated_at)
      VALUES ('legacy-user', 'legacy@example.com', 'scrypt$hash', '${now}', 'active', '${now}', '${now}');
      INSERT INTO sessions (id, user_id, token_hash, expires_at, revoked_at, created_at)
      VALUES ('legacy-session', 'legacy-user', 'token-hash', '2027-01-25T10:00:00.000Z', NULL, '${now}');
    `)
    legacy.close()

    const db = await openDatabase({ databaseUrl: '', dbPath })
    try {
      assert.equal(db.driver, 'sqlite')

      const user = (await db.query("SELECT * FROM users WHERE id = 'legacy-user'")).rows[0]
      assert.equal(user.email, 'legacy@example.com')

      const session = (await db.query("SELECT * FROM sessions WHERE id = 'legacy-session'")).rows[0]
      assert.ok(Object.hasOwn(session, 'reauthenticated_at'))
      assert.equal(session.reauthenticated_at, null)

      const passwordColumn = (await db.query('PRAGMA table_info(users)')).rows
        .find((column) => column.name === 'password_hash')
      assert.equal(passwordColumn.notnull, 0)

      const seeded = (await db.query('SELECT CAST(COUNT(*) AS INTEGER) AS count FROM properties')).rows[0].count
      assert.equal(seeded, 7)

      const oauthUserId = await createOAuthUserRecords(db, {
        firstName: 'Ada',
        lastName: 'Okafor',
        email: 'oauth@example.com',
        provider: 'google',
        sub: 'google-sub-sqlite',
        providerEmail: 'oauth@example.com',
        emailVerified: true,
      })
      const oauthUser = (await db.query('SELECT * FROM users WHERE id = $1', [oauthUserId])).rows[0]
      assert.equal(oauthUser.password_hash, null)
      const identities = (await db.query('SELECT * FROM user_identities WHERE user_id = $1', [oauthUserId])).rows
      assert.equal(identities.length, 1)
      assert.equal(identities[0].email_verified, true)
    } finally {
      await db.end()
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('SQLite data stays after a restart when the database file is reopened', async () => {
  const dir = tempDir()
  const dbPath = path.join(dir, 'rentcheck.db')

  try {
    let db = await openDatabase({ databaseUrl: '', dbPath })
    const userId = await createUserRecords(db, {
      firstName: 'Ada',
      lastName: 'Okafor',
      email: 'keep@example.com',
      passwordHash: 'scrypt$hash',
    })
    await db.end()

    db = await openDatabase({ databaseUrl: '', dbPath })
    try {
      const users = (await db.query('SELECT id FROM users')).rows
      assert.deepEqual(users.map((row) => row.id), [userId])
      const properties = (await db.query('SELECT CAST(COUNT(*) AS INTEGER) AS count FROM properties')).rows[0].count
      assert.equal(properties, 7)
    } finally {
      await db.end()
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('openDatabase treats a whitespace-only DATABASE_URL as empty and selects SQLite', async () => {
  const dir = tempDir()
  const dbPath = path.join(dir, 'rentcheck.db')

  try {
    const db = await openDatabase({ databaseUrl: '   \t\n', dbPath })
    try {
      assert.equal(db.driver, 'sqlite')
      const properties = (await db.query('SELECT CAST(COUNT(*) AS INTEGER) AS count FROM properties')).rows[0].count
      assert.equal(properties, 7)
    } finally {
      await db.end()
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('openDatabase fails safely when SQLite has foreign key violations after migration', async () => {
  const dir = tempDir()
  const dbPath = path.join(dir, 'rentcheck.db')

  try {
    const legacy = new DatabaseSync(dbPath)
    legacy.exec('PRAGMA foreign_keys = OFF')
    legacy.exec(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        email_verified_at TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        revoked_at TEXT,
        created_at TEXT NOT NULL
      );
      INSERT INTO sessions (id, user_id, token_hash, expires_at, revoked_at, created_at)
      VALUES ('orphan-session', 'missing-user', 'token-hash', '2027-01-25T10:00:00.000Z', NULL, '2026-12-26T10:00:00.000Z');
    `)
    legacy.close()

    await assert.rejects(
      openDatabase({ databaseUrl: '', dbPath }),
      /SQLite foreign key check failed after migration: 1 violation\(s\) \(table sessions, row 1 references missing parent users\)/,
    )

    const check = new DatabaseSync(dbPath)
    try {
      const session = check.prepare("SELECT * FROM sessions WHERE id = 'orphan-session'").get()
      assert.ok(session)
    } finally {
      check.close()
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('production config allows local storage without R2 and empty DATABASE_URL', async () => {
  const dir = tempDir()

  try {
    const config = readConfig({
      NODE_ENV: 'production',
      AUTH_SECRET: 'production-secret',
      UPLOADS_DIR: dir,
    })
    assert.equal(config.databaseUrl, '')
    assert.ok(config.dbPath.endsWith(path.join('server', 'data', 'rentcheck.db')))
    assert.equal(config.storageDriver, 'local')

    const storage = createStorage(config)
    const body = Buffer.from('avatar-bytes')
    await storage.put('avatars/test.png', body, 'image/png')
    const stored = await storage.get('avatars/test.png')
    assert.deepEqual(stored.body, body)
    assert.equal(stored.contentType, 'image/png')
    await storage.delete('avatars/test.png')
    assert.equal(await storage.get('avatars/test.png'), null)

    await assert.rejects(openDatabase({}), /DATABASE_URL .* DATABASE_PATH/)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
