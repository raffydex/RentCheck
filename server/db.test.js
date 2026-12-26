import assert from 'node:assert/strict'
import test from 'node:test'
import { createTestDatabase } from './test-helpers.js'

test('seeded listings have per-property content and one primary image', async () => {
  const db = await createTestDatabase()

  try {
    const properties = (await db.query('SELECT id FROM properties')).rows
    assert.ok(properties.length > 0)

    for (const { id } of properties) {
      const property = (await db.query(
        'SELECT cost_breakdown_json, about_sections_json FROM properties WHERE id = $1',
        [id],
      )).rows[0]
      assert.ok(property.cost_breakdown_json, `missing cost breakdown for ${id}`)
      assert.ok(Array.isArray(JSON.parse(property.about_sections_json)), `missing about sections for ${id}`)

      const media = (await db.query(
        'SELECT CAST(COUNT(*) AS INTEGER) AS count FROM property_media WHERE property_id = $1',
        [id],
      )).rows[0].count
      assert.equal(media, 1, `expected one primary image for ${id}`)
    }
  } finally {
    await db.end()
  }
})
