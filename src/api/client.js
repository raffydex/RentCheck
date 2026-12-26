export const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '')

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'REQUEST_FAILED', fields = {} } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.fields = fields
  }
}

async function parseResponse(response) {
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export async function apiRequest(path, { method = 'GET', body, headers = {} } = {}) {
  let response
  try {
    response = await fetch(`${apiBaseUrl}${path}`, {
      method,
      credentials: 'include',
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError('Cannot reach RentCheck. Check your connection and try again.')
  }

  const data = await parseResponse(response)
  if (!response.ok) {
    throw new ApiError(data?.error?.message || 'The request failed. Try again.', {
      status: response.status,
      code: data?.error?.code || 'REQUEST_FAILED',
      fields: data?.error?.fields || {},
    })
  }
  return data
}

export async function apiUpload(path, file) {
  let response
  try {
    response = await fetch(`${apiBaseUrl}${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': file.type },
      body: file,
    })
  } catch {
    throw new ApiError('Cannot reach RentCheck. Check your connection and try again.')
  }

  const data = await parseResponse(response)
  if (!response.ok) {
    throw new ApiError(data?.error?.message || 'The upload failed. Try again.', {
      status: response.status,
      code: data?.error?.code || 'UPLOAD_FAILED',
      fields: data?.error?.fields || {},
    })
  }
  return data
}
