import fs from 'node:fs'
import path from 'node:path'
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'

const contentTypes = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
}

export function contentTypeForKey(key) {
  return contentTypes[path.extname(key).toLowerCase()] ?? 'application/octet-stream'
}

function normalizeBody(body) {
  if (typeof body?.transformToByteArray === 'function') {
    return body.transformToByteArray().then((bytes) => Buffer.from(bytes))
  }
  if (body instanceof Uint8Array) return Promise.resolve(Buffer.from(body))
  throw new Error('Unsupported storage response body')
}

export function createR2Storage(config, client) {
  if (!config.r2Bucket || !config.r2Endpoint || !config.r2AccessKeyId || !config.r2SecretAccessKey) {
    throw new Error('R2 storage is not configured.')
  }

  const s3 = client ?? new S3Client({
    region: 'auto',
    endpoint: config.r2Endpoint,
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.r2AccessKeyId,
      secretAccessKey: config.r2SecretAccessKey,
    },
  })

  return {
    async put(key, body, contentType = contentTypeForKey(key)) {
      await s3.send(new PutObjectCommand({
        Bucket: config.r2Bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: 'private, max-age=3600',
      }))
    },
    async get(key) {
      try {
        const response = await s3.send(new GetObjectCommand({
          Bucket: config.r2Bucket,
          Key: key,
        }))
        return {
          body: await normalizeBody(response.Body),
          contentType: response.ContentType ?? contentTypeForKey(key),
        }
      } catch (error) {
        if (error?.name === 'NoSuchKey' || error?.$metadata?.httpStatusCode === 404) {
          return null
        }
        throw error
      }
    },
    async delete(key) {
      await s3.send(new DeleteObjectCommand({
        Bucket: config.r2Bucket,
        Key: key,
      }))
    },
  }
}

export function createLocalStorage(uploadsDir) {
  function filePathFor(key) {
    return path.join(uploadsDir, key)
  }

  return {
    async put(key, body, contentType = contentTypeForKey(key)) {
      const filePath = filePathFor(key)
      fs.mkdirSync(path.dirname(filePath), { recursive: true })
      fs.writeFileSync(filePath, body)
      return contentType
    },
    async get(key) {
      const filePath = filePathFor(key)
      if (!fs.existsSync(filePath)) return null
      return {
        body: fs.readFileSync(filePath),
        contentType: contentTypeForKey(key),
      }
    },
    async delete(key) {
      fs.rmSync(filePathFor(key), { force: true })
    },
  }
}

export function createMemoryStorage() {
  const objects = new Map()
  return {
    async put(key, body, contentType = contentTypeForKey(key)) {
      objects.set(key, { body: Buffer.from(body), contentType })
    },
    async get(key) {
      const item = objects.get(key)
      return item ? { body: Buffer.from(item.body), contentType: item.contentType } : null
    },
    async delete(key) {
      objects.delete(key)
    },
  }
}

export function createStorage(config) {
  if (config.storageDriver === 'r2') return createR2Storage(config)
  if (config.storageDriver === 'local') return createLocalStorage(config.uploadsDir)
  throw new Error(`Unsupported storage driver: ${config.storageDriver}`)
}
