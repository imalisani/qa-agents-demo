import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { PostgreSqlContainer } from '@testcontainers/postgresql'
import pg from 'pg'
import { observed, postRefund, refunds, request, withApplication } from './support.mjs'

const postgresImage = 'postgres:17-alpine@sha256:84962f84a57fd2e6333de040999ad81cb6497e10bbf428579955fec06c5db325'
const reaperImage = 'testcontainers/ryuk:0.14.0@sha256:7c1a8a9a47c780ed0f983770a662f80deb115d95cce3e2daa3d12115b8cd28f0'
const profile = process.argv[2]
assert.ok(process.platform === 'linux' && ['integration', 'resilience'].includes(profile))
process.env.RYUK_CONTAINER_IMAGE = reaperImage
process.env.DOCKER_HOST = 'unix:///var/run/docker.sock'

class LoopbackPostgres extends PostgreSqlContainer {
  start() {
    this.hostConfig.PortBindings['5432/tcp'] = [{ HostIp: '127.0.0.1', HostPort: '0' }]
    return super.start()
  }
}

function docker(...args) {
  return execFileSync('docker', args, { encoding: 'utf8', timeout: 15000, maxBuffer: 256 * 1024 }).trim()
}

function inspect(containerId) {
  const [result] = JSON.parse(docker('container', 'inspect', containerId))
  assert.equal(result.Id, containerId)
  return result
}

function publishedPort(view) {
  const bindings = view.NetworkSettings.Ports['5432/tcp']
  assert.equal(bindings.length, 1)
  assert.equal(bindings[0].HostIp, '127.0.0.1')
  assert.match(bindings[0].HostPort, /^[1-9][0-9]{0,4}$/)
  return bindings[0].HostPort
}

function uri(port, password, database = 'refunds') {
  return 'postgresql://refundlab:' + password + '@127.0.0.1:' + port + '/' + database
}

async function sql(database, query, values = []) {
  const client = new pg.Client({ connectionString: database, connectionTimeoutMillis: 1500, query_timeout: 3000 })
  try {
    await client.connect()
    return (await client.query(query, values)).rows
  } finally {
    await client.end()
  }
}

async function ready(database) {
  const deadline = performance.now() + 12000
  for (;;) {
    try {
      return (await sql(database, 'SELECT version() AS version, current_database() AS database'))[0]
    } catch (error) {
      if (performance.now() >= deadline) throw error
      await delay(250)
    }
  }
}

async function snapshot(origin, database) {
  const [order, history, rows] = await Promise.all([
    request(origin, '/api/order'), refunds(origin),
    sql(database, 'SELECT amount, idempotency_key AS key, status FROM refunds ORDER BY id')
  ])
  assert.equal(order.status, 200)
  assert.equal(history.length, rows.length)
  return {
    remaining: order.body.refundableRemaining,
    history: history.map(({ id, amount, status, idempotencyKey }) => ({ id, amount, status, key: idempotencyKey })),
    rows
  }
}

function assertRefund(state, key, status) {
  assert.equal(state.remaining, 8000)
  assert.deepEqual(state.rows, [{ amount: 4000, status, key }])
  assert.deepEqual(state.history, [{ id: 'refund-1', amount: 4000, status, key }])
}

async function cleanup(id, container, volume) {
  try {
    await container.stop({ remove: true, removeVolumes: true, timeout: 5000 })
    const containers = docker('container', 'ls', '--all', '--quiet', '--no-trunc', '--filter', 'id=' + id)
    assert.equal(containers, '')
    const volumes = volume ? docker('volume', 'ls', '--quiet', '--filter', 'name=' + volume) : ''
    assert.ok(!volumes.split(/\r?\n/).includes(volume))
    observed('postgres-cleanup', { id, volume, containerAbsent: true, volumeAbsent: true })
    console.log('PostgreSQL cleanup confirmed')
  } catch (error) {
    throw new Error('database cleanup unconfirmed', { cause: error })
  }
}

const password = randomBytes(24).toString('hex')
const container = await new LoopbackPostgres(postgresImage)
  .withDatabase('refunds').withUsername('refundlab').withPassword(password)
  .withResourcesQuota({ memory: 0.5, cpu: 1 })
  .withAutoRemove(false).withStartupTimeout(90000).start()
const id = container.getId()
assert.match(id, /^[a-f0-9]{64}$/)
let volume

try {
  const start = inspect(id)
  const binding = publishedPort(start)
  const database = uri(binding, password)
  const image = JSON.parse(docker('image', 'inspect', '--format', '{{json .}}', start.Image))
  const digest = postgresImage.split('@')[1]
  assert.ok(image.RepoDigests.some(reference => reference.endsWith('@' + digest)))
  assert.ok(start.State.Running)
  volume = start.Mounts.find(mount => mount.Type === 'volume' && mount.Destination === '/var/lib/postgresql/data')?.Name
  assert.match(volume ?? '', /^[a-f0-9]{64}$/)
  const server = await ready(database)
  assert.match(server.version, /^PostgreSQL 17\./)
  observed('postgres-ready', {
    id, image: start.Config.Image, imageId: start.Image, repoDigests: image.RepoDigests,
    volume, binding, host: '127.0.0.1', startedAt: start.State.StartedAt, ...server
  })

  if (profile === 'integration') {
    await withApplication({ database }, async (origin, health) => {
      const initial = await snapshot(origin, database)
      assert.deepEqual(initial, { remaining: 12000, history: [], rows: [] })
      const creation = await postRefund(origin, 'advanced-persistence')
      assert.equal(creation.status, 201)
      const persisted = await snapshot(origin, database)
      assertRefund(persisted, 'advanced-persistence', 'PENDING')
      observed('postgres-write', { health, initial, response: creation, persisted })
    })
    await withApplication({ database }, async origin => {
      const persisted = await snapshot(origin, database)
      assertRefund(persisted, 'advanced-persistence', 'PENDING')
      observed('app-restart-persistence', persisted)
    })
    await sql(database, 'CREATE DATABASE refunds_isolated')
    const separate = uri(binding, password, 'refunds_isolated')
    await withApplication({ database: separate }, async origin => {
      const isolated = await snapshot(origin, separate)
      assert.deepEqual(isolated, { remaining: 12000, history: [], rows: [] })
      const original = await sql(database, 'SELECT amount, idempotency_key AS key, status FROM refunds')
      assert.deepEqual(original, [{ amount: 4000, status: 'PENDING', key: 'advanced-persistence' }])
      observed('database-isolation', { isolatedDatabase: 'refunds_isolated', isolated, original })
    })
  } else {
    await withApplication({ database, simulator: true }, async (origin, health) => {
      const timeout = await postRefund(origin, 'advanced-timeout', 'timeout-before-acceptance')
      assert.equal(timeout.status, 504)
      assert.match(timeout.body.error, /before acceptance/)
      const transient = await postRefund(origin, 'advanced-transient', 'transient-failure')
      assert.equal(transient.status, 503)
      assert.match(transient.body.error, /transient/)
      const beforeRetry = await snapshot(origin, database)
      assert.deepEqual(beforeRetry, { remaining: 12000, history: [], rows: [] })
      // The test driver retries once. The product does not perform this retry automatically.
      const retry = await postRefund(origin, 'advanced-transient', 'transient-failure')
      assert.equal(retry.status, 201)
      const duplicate = await postRefund(origin, 'advanced-transient', 'transient-failure')
      assert.equal(duplicate.status, 200)
      assert.deepEqual(duplicate.body, retry.body)
      const afterRetry = await snapshot(origin, database)
      assertRefund(afterRetry, 'advanced-transient', 'APPROVED')
      observed('simulated-provider', { health, timeout, transient, beforeRetry, retry, duplicate, retryLimit: 1, afterRetry })
    })
    docker('container', 'stop', '--time', '5', id)
    const stopped = inspect(id)
    assert.equal(stopped.State.Running, false)
    observed('postgres-stopped', { id, running: stopped.State.Running, kind: 'REAL_DEPENDENCY_INTERRUPTION' })
    await withApplication({ database, expectUnavailable: true })
    docker('container', 'start', id)
    const restored = inspect(id)
    assert.ok(restored.State.Running && restored.State.StartedAt !== start.State.StartedAt)
    assert.equal(restored.Mounts.find(mount => mount.Name === volume)?.Destination, '/var/lib/postgresql/data')
    const restoredDatabase = uri(publishedPort(restored), password)
    await ready(restoredDatabase)
    await withApplication({ database: restoredDatabase }, async origin => {
      const replay = await postRefund(origin, 'advanced-transient')
      assert.equal(replay.status, 200)
      assert.equal(replay.body.id, 'refund-1')
      const recovered = await snapshot(origin, restoredDatabase)
      assertRefund(recovered, 'advanced-transient', 'APPROVED')
      observed('postgres-recovered', { id, volume, startedAt: restored.State.StartedAt, replay, recovered })
    })
  }
} finally {
  await cleanup(id, container, volume)
}
