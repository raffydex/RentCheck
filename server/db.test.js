import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { openDatabase } from './db.js'

test('seeded listings have per-property content and one primary image', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rentcheck-db-seed-'))
  const dbPath = path.join(tempDir, 'test.db')

  const db = openDatabase(dbPath)
  const properties = db.prepare('SELECT id FROM properties').all()
  assert.ok(properties.length > 0)

  for (const { id } of properties) {
    const property = db.prepare('SELECT cost_breakdown_json, about_sections_json FROM properties WHERE id = ?').get(id)
    assert.ok(property.cost_breakdown_json, `missing cost breakdown for ${id}`)
    assert.ok(Array.isArray(JSON.parse(property.about_sections_json)), `missing about sections for ${id}`)

    const media = db.prepare('SELECT COUNT(*) AS count FROM property_media WHERE property_id = ?').get(id).count
    assert.equal(media, 1, `expected one primary image for ${id}`)
  }

  db.close()
  fs.rmSync(tempDir, { recursive: true, force: true })
})
