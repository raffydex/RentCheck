import path from 'node:path'
import { fileURLToPath } from 'node:url'

const serverDir = path.dirname(fileURLToPath(import.meta.url))
export const projectRoot = path.resolve(serverDir, '..')

function readPositiveInteger(value, fallback) {
  const parsed = Number.parseInt(value ?? '', 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function readTrustedProxyHops(value) {
  if (value === 'true') return 1
  if (!value || !/^\d+$/.test(value)) return 0
  const hops = Number.parseInt(value, 10)
  return hops > 0 ? hops : 0
}

export function readConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV ?? 'development'
  const isProduction = nodeEnv === 'production'

  return {
    nodeEnv,
    isProduction,
    host: env.API_HOST ?? '0.0.0.0',
    port: readPositiveInteger(env.API_PORT, 4000),
    dbPath: env.DATABASE_PATH ?? path.join(serverDir, 'data', 'rentcheck.db'),
    uploadsDir: env.UPLOADS_DIR ?? path.join(serverDir, 'uploads'),
    distDir: env.DIST_DIR ?? path.join(projectRoot, 'dist'),
    frontendOrigins: (env.FRONTEND_ORIGIN ?? 'http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    sessionCookieName: env.SESSION_COOKIE_NAME ?? 'rc_session',
    sessionDays: readPositiveInteger(env.SESSION_DAYS, 30),
    cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : isProduction,
    trustProxy: readTrustedProxyHops(env.TRUST_PROXY),
    passwordMinLength: readPositiveInteger(env.PASSWORD_MIN_LENGTH, 8),
    verificationCodeTtlMinutes: readPositiveInteger(env.VERIFICATION_CODE_TTL_MINUTES, 10),
    verificationMaxAttempts: readPositiveInteger(env.VERIFICATION_MAX_ATTEMPTS, 5),
    authSecret: env.AUTH_SECRET ?? '',
    resendApiKey: env.RESEND_API_KEY ?? '',
    emailFrom: env.EMAIL_FROM ?? 'RentCheck <onboarding@resend.dev>',
    exposeDevCode: env.EXPOSE_DEV_CODE ? env.EXPOSE_DEV_CODE === 'true' : !isProduction,
  }
}
