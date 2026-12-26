import assert from 'node:assert/strict'
import test from 'node:test'
import { createR2Storage } from './lib/storage.js'

function createFakeS3Client() {
  const objects = new Map()
  return {
    objects,
    async send(command) {
      const name = command.constructor.name
      const input = command.input
      if (name === 'PutObjectCommand') {
        objects.set(input.Key, {
          body: Buffer.from(input.Body),
          contentType: input.ContentType,
        })
        return {}
      }
      if (name === 'GetObjectCommand') {
        const object = objects.get(input.Key)
        if (!object) {
          const error = new Error('Not found')
          error.name = 'NoSuchKey'
          throw error
        }
        return {
          Body: { transformToByteArray: async () => new Uint8Array(object.body) },
          ContentType: object.contentType,
        }
      }
      if (name === 'DeleteObjectCommand') {
        objects.delete(input.Key)
        return {}
      }
      throw new Error(`Unexpected command: ${name}`)
    },
  }
}

test('R2 storage puts, gets, and deletes avatar objects', async () => {
  const client = createFakeS3Client()
  const storage = createR2Storage({
    r2Bucket: 'rentcheck-media',
    r2Endpoint: 'https://account.r2.cloudflarestorage.com',
    r2AccessKeyId: 'test-access-key',
    r2SecretAccessKey: 'test-secret-key',
  }, client)

  const body = Buffer.from('avatar-bytes')
  await storage.put('avatars/avatar.png', body, 'image/png')

  const stored = client.objects.get('avatars/avatar.png')
  assert.ok(stored)
  assert.equal(stored.contentType, 'image/png')
  assert.deepEqual(stored.body, body)

  const result = await storage.get('avatars/avatar.png')
  assert.equal(result.contentType, 'image/png')
  assert.deepEqual(result.body, body)

  assert.equal(await storage.get('avatars/missing.png'), null)

  await storage.delete('avatars/avatar.png')
  assert.equal(client.objects.has('avatars/avatar.png'), false)
})
