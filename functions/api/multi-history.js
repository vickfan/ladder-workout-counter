const DEVICE_COOKIE = 'lwc_device_id'
const COOKIE_MAX_AGE = 34560000
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function parseCookies(header) {
  const out = {}
  if (!header) return out
  for (const part of header.split(';')) {
    const idx = part.indexOf('=')
    if (idx === -1) continue
    const key = part.slice(0, idx).trim()
    const value = part.slice(idx + 1).trim()
    if (key) out[key] = value
  }
  return out
}

function resolveDevice(request) {
  const cookies = parseCookies(request.headers.get('Cookie'))
  const existing = cookies[DEVICE_COOKIE]
  if (existing && UUID_RE.test(existing)) {
    return { deviceId: existing, setCookie: false }
  }
  return { deviceId: crypto.randomUUID(), setCookie: true }
}

// Workers KV namespace binding (Pages project Settings > Bindings > KV namespace).
const KV_BINDING = 'MULTI_HISTORY_KV'

function objectKey(deviceId) {
  return `multi-history/${deviceId}.json`
}

function isValidDateString(value) {
  if (typeof value !== 'string' || !value) return false
  const time = Date.parse(value)
  return !Number.isNaN(time)
}

function validatePutBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  if (!isValidDateString(body.updatedAt)) return null
  if (!Array.isArray(body.records) || body.records.length > 10) return null

  const records = []
  for (const record of body.records) {
    if (!record || typeof record !== 'object' || Array.isArray(record)) return null
    if (typeof record.id !== 'string' || !record.id) return null
    if (!isValidDateString(record.savedAt)) return null
    if (!Number.isInteger(record.restSec) || record.restSec < 1) return null
    if (!Array.isArray(record.exercises) || record.exercises.length < 1 || record.exercises.length > 20) {
      return null
    }

    const exercises = []
    for (const exercise of record.exercises) {
      if (!exercise || typeof exercise !== 'object' || Array.isArray(exercise)) return null
      if (typeof exercise.name !== 'string') return null
      const name = exercise.name.trim()
      if (!name) return null
      if (!Number.isInteger(exercise.maxRep) || exercise.maxRep < 1) return null
      exercises.push({ name, maxRep: exercise.maxRep })
    }

    records.push({
      id: record.id,
      exercises,
      restSec: record.restSec,
      savedAt: record.savedAt,
    })
  }

  return { records, updatedAt: body.updatedAt }
}

function jsonResponse(data, status, { deviceId, setCookie } = {}) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  if (setCookie && deviceId) {
    headers.set(
      'Set-Cookie',
      `${DEVICE_COOKIE}=${deviceId}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${COOKIE_MAX_AGE}`,
    )
  }
  return new Response(JSON.stringify(data), { status, headers })
}

function storageUnconfigured() {
  return jsonResponse({ error: 'storage-unconfigured' }, 503)
}

export async function onRequestGet(context) {
  const kv = context.env[KV_BINDING]
  if (!kv) return storageUnconfigured()

  const { deviceId, setCookie } = resolveDevice(context.request)
  // KV get returns the stored string, or null when the key does not exist.
  const stored = await kv.get(objectKey(deviceId))
  if (stored === null || stored === undefined) {
    return jsonResponse({ records: [], updatedAt: null }, 200, { deviceId, setCookie })
  }

  let payload = { records: [], updatedAt: null }
  try {
    const data = JSON.parse(stored)
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      payload = {
        records: Array.isArray(data.records) ? data.records : [],
        updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null,
      }
    }
  } catch {
    payload = { records: [], updatedAt: null }
  }

  return jsonResponse(payload, 200, { deviceId, setCookie })
}

export async function onRequestPut(context) {
  const kv = context.env[KV_BINDING]
  if (!kv) return storageUnconfigured()

  const { deviceId, setCookie } = resolveDevice(context.request)

  let body
  try {
    body = await context.request.json()
  } catch {
    return jsonResponse({ error: 'invalid-json' }, 400, { deviceId, setCookie })
  }

  const validated = validatePutBody(body)
  if (!validated) {
    return jsonResponse({ error: 'invalid-body' }, 400, { deviceId, setCookie })
  }

  await kv.put(objectKey(deviceId), JSON.stringify(validated))

  return jsonResponse(validated, 200, { deviceId, setCookie })
}

export async function onRequest() {
  return jsonResponse({ error: 'method-not-allowed' }, 405)
}
