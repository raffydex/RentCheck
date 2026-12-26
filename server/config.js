import path from 'node:path'
import { fileURLToPath } from 'node:url'

const serverDir = path.dirname(fileURLToPath(import.meta.url))
export const projectRoot = path.resolve(serverDir, '..')

function readPositiveInteger(value, fallback) {
  const parsed = Number.parseInt(value ?? '', 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function readBoolean(value, fallback) {
  if (value === undefined || value === '') return fallback
  return String(value).trim().toLowerCase() === 'true'
}

export function readConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV ?? 'development'
  const isProduction = nodeEnv === 'production'
  const r2AccountId = env.R2_ACCOUNT_ID ?? ''
  const r2Endpoint = env.R2_ENDPOINT || (r2AccountId ? `https://${r2AccountId}.r2.cloudflarestorage.com` : '')

  return {
    nodeEnv,
    isProduction,
    host: env.API_HOST ?? '0.0.0.0',
    port: readPositiveInteger(env.PORT ?? env.API_PORT, 4000),
    databaseUrl: env.DATABASE_URL ?? '',
    dbPath: env.DATABASE_PATH ?? path.join(serverDir, 'data', 'rentcheck.db'),
    distDir: env.DIST_DIR ?? path.join(projectRoot, 'dist'),
    uploadsDir: env.UPLOADS_DIR ?? path.join(serverDir, 'uploads'),
    storageDriver: env.STORAGE_DRIVER || (env.R2_BUCKET ? 'r2' : 'local'),
    r2AccountId,
    r2Bucket: env.R2_BUCKET ?? '',
    r2AccessKeyId: env.R2_ACCESS_KEY_ID ?? '',
    r2SecretAccessKey: env.R2_SECRET_ACCESS_KEY ?? '',
    r2Endpoint,
    frontendOrigins: (env.FRONTEND_ORIGIN ?? 'http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    sessionCookieName: env.SESSION_COOKIE_NAME ?? 'rc_session',
    sessionDays: readPositiveInteger(env.SESSION_DAYS, 30),
    cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : isProduction,
    trustProxy: readPositiveInteger(env.TRUST_PROXY, 0),
    passwordMinLength: readPositiveInteger(env.PASSWORD_MIN_LENGTH, 8),
    verificationCodeTtlMinutes: readPositiveInteger(env.VERIFICATION_CODE_TTL_MINUTES, 10),
    verificationMaxAttempts: readPositiveInteger(env.VERIFICATION_MAX_ATTEMPTS, 5),
    authSecret: env.AUTH_SECRET ?? '',
    appUrl: (env.APP_URL ?? '').replace(/\/+$/, ''),
    oauthTransactionTtlMinutes: readPositiveInteger(env.OAUTH_TRANSACTION_TTL_MINUTES, 10),
    googleAuthEnabled: readBoolean(env.GOOGLE_AUTH_ENABLED, true),
    googleClientId: env.GOOGLE_CLIENT_ID ?? '',
    googleClientSecret: env.GOOGLE_CLIENT_SECRET ?? '',
    googleRedirectUri: env.GOOGLE_REDIRECT_URI ?? '',
    appleAuthEnabled: readBoolean(env.APPLE_AUTH_ENABLED, true),
    appleClientId: env.APPLE_CLIENT_ID ?? '',
    appleTeamId: env.APPLE_TEAM_ID ?? '',
    appleKeyId: env.APPLE_KEY_ID ?? '',
    applePrivateKey: env.APPLE_PRIVATE_KEY ?? '',
    appleRedirectUri: env.APPLE_REDIRECT_URI ?? '',
    resendApiKey: env.RESEND_API_KEY ?? '',
    emailFrom: env.EMAIL_FROM ?? 'RentCheck <onboarding@resend.dev>',
    exposeDevCode: env.EXPOSE_DEV_CODE ? env.EXPOSE_DEV_CODE === 'true' : !isProduction,
  }
}
