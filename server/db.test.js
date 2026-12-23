import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { openDatabase } from './db.js'

test('one-time cleanup does not wipe a real cost_breakdown_json on reopen', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rentcheck-db-guard-'))
  const dbPath = path.join(tempDir, 'test.db')

  const db = openDatabase(dbPath)
  const propertyId = db.prepare('SELECT id FROM properties LIMIT 1').get().id
  const realValue = JSON.stringify({ annual_rent: 12345, total: 99999 })
  db.prepare('UPDATE properties SET cost_breakdown_json = ? WHERE id = ?').run(realValue, propertyId)
  db.close()

  const reopened = openDatabase(dbPath)
  const stored = reopened.prepare('SELECT cost_breakdown_json FROM properties WHERE id = ?').get(propertyId).cost_breakdown_json
  assert.equal(stored, realValue)
  reopened.close()

  fs.rmSync(tempDir, { recursive: true, force: true })
})
