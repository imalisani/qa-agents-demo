import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { appendFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const invocation = process.env.LAB_INVOCATION
assert.match(invocation ?? '', /^[a-f0-9]{32}$/)
console.log('Advanced quality invocation=' + invocation)
const application = fileURLToPath(new URL('../../app/server.mjs', import.meta.url))

export function artifact(name, data) {
  writeFileSync(name, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
}

export function observed(type, data) {
  appendFileSync('observations.ndjson', JSON.stringify({ invocation, type, data }) + '\n')
}

export async function request(origin, path, options = {}) {
  assert.match(origin, /^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/)
  const response = await fetch(origin + path, {
    ...options,
    redirect: 'error',
    signal: AbortSignal.timeout(3500)
  })
  const body = await response.json()
  return { status: response.status, contentType: response.headers.get('content-type'), body }
}

async function availablePort() {
  const listener = createServer()
  listener.listen(0, '127.0.0.1')
  await once(listener, 'listening')
  const { port } = listener.address()
  await new Promise((resolve, reject) => listener.close(error => error ? reject(error) : resolve()))
  return port
}

export async function withApplication({ database, simulator = false, expectUnavailable = false } = {}, exercise) {
  const persistence = database ? 'postgres' : 'memory'
  const port = await availablePort()
  const origin = 'http://127.0.0.1:' + port
  const child = spawn(process.execPath, [application], {
    env: {
      ...process.env, PORT: String(port), PERSISTENCE_MODE: persistence,
      ENABLE_PROVIDER_SIMULATOR: String(simulator), ...(database && { DATABASE_URL: database })
    },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  const childClosed = once(child, 'close')
  let output = ''
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8')
    stream.on('data', chunk => { output = (output + chunk).slice(-16384) })
  }

  try {
    await once(child, 'spawn')
    const greeting = 'listening on ' + origin
    const deadline = performance.now() + 10000
    while (!output.includes(greeting) && child.exitCode === null && performance.now() < deadline) {
      await delay(50)
    }
    if (expectUnavailable) {
      assert.equal(child.exitCode, 1, 'database outage must prevent startup')
      assert.ok(!output.includes(greeting), 'app reported readiness during outage')
      assert.match(output, /ECONNREFUSED/)
      observed('startup-refusal', { exitCode: child.exitCode, ready: false, code: 'ECONNREFUSED' })
      return
    }
    assert.ok(output.includes(greeting) && child.exitCode === null, 'dedicated app failed to start\n' + output)
    const health = await request(origin, '/health')
    assert.equal(health.status, 200)
    assert.deepEqual(health.body, {
      status: 'ok', persistence, provider: simulator ? 'simulated' : 'not-configured'
    })
    return await exercise(origin, health.body)
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill()
    const abort = AbortSignal.timeout(3500)
    const expired = once(abort, 'abort').then(() => { throw new Error('application cleanup unconfirmed') })
    await Promise.race([childClosed, expired])
  }
}

export function postRefund(origin, key, scenario) {
  return request(origin, '/api/refunds', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': key,
      ...(scenario && { 'x-simulated-provider-scenario': scenario })
    },
    body: JSON.stringify({ amount: 4000 })
  })
}

export async function refunds(origin) {
  const result = await request(origin, '/api/refunds')
  assert.equal(result.status, 200)
  assert.ok(Array.isArray(result.body))
  return result.body
}
