import { createApp } from './app.js'
import { readConfig } from './config.js'
import { createEmailSender } from './email.js'
import { createHttpServer } from './http-server.js'
import { createMemoryStorage } from './lib/storage.js'
import { createTestDatabase } from './test-helpers.js'

const config = readConfig()
const db = await createTestDatabase()
const storage = createMemoryStorage()
const emailSender = createEmailSender(config)
const handleApi = createApp({ db, config, emailSender, storage })
const server = createHttpServer({ handleApi, distDir: config.distDir })

server.listen(config.port, config.host, () => {
  console.log(`RentCheck test server listening on http://${config.host}:${config.port}`)
})

function shutdown() {
  server.close(async () => {
    try {
      await db.end()
    } finally {
      process.exit(0)
    }
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
