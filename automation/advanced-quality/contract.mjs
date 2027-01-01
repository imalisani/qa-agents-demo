import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFile, rename } from 'node:fs/promises'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { MatchersV3, PactV3, Verifier } from '@pact-foundation/pact'
import { observed, request, withApplication } from './support.mjs'

const consumer = 'Refund form'
const provider = 'Refund API'
const state = 'a refundable order with no earlier refunds'
const generatedFile = resolve('Refund form-Refund API.json')
const pactFile = resolve('refund-order.pact.json')
const contentType = 'application/json; charset=utf-8'
const orderId = 'order-refund-demo'

function balanceFrom(order) {
  assert.equal(order.id, orderId)
  assert.ok(Number.isInteger(order.refundableRemaining), 'UI needs an integer amount in cents')
  return order.refundableRemaining
}

const pact = new PactV3({ consumer, provider, dir: process.cwd(), logLevel: 'warn' })
pact.given(state)
  .uponReceiving('the refund form requests the remaining balance')
  .withRequest({ method: 'GET', path: '/api/order' })
  .willRespondWith({
    status: 200, headers: { 'Content-Type': contentType },
    body: { id: orderId, refundableRemaining: MatchersV3.integer(12000) }
  })

await pact.executeTest(async ({ url }) => {
  const response = await request(url.replace('://localhost:', '://127.0.0.1:'), '/api/order')
  assert.equal(response.status, 200)
  assert.equal(response.contentType, contentType)
  assert.equal(balanceFrom(response.body), 12000)
  observed('consumer-mock', { status: response.status, body: response.body })
})
await rename(generatedFile, pactFile)
const generated = JSON.parse(await readFile(pactFile, 'utf8'))
const versioned = JSON.parse(await readFile(new URL('./refund-order.contract.json', import.meta.url), 'utf8'))
assert.deepEqual(generated.interactions, versioned.interactions)
assert.deepEqual(generated.consumer, versioned.consumer)
assert.deepEqual(generated.provider, versioned.provider)
assert.deepEqual(generated.metadata.pactSpecification, versioned.metadata.pactSpecification)

await withApplication({}, async origin => {
  const providerStates = label => ({
    [state]: async () => {
      const reset = await request(origin, '/api/reset', { method: 'POST' })
      assert.equal(reset.status, 200)
      observed('provider-state', { verifier: label, state, status: reset.status, reset: reset.body })
    }
  })
  const verify = (providerBaseUrl, label) => new Verifier({
    provider, providerBaseUrl, pactUrls: [pactFile], stateHandlers: providerStates(label),
    logLevel: 'warn', timeout: 10000
  }).verifyProvider()

  console.log('Pact verification against actual Refund API')
  await verify(origin, 'actual')
  observed('actual-provider-verification', { outcome: 'VERIFIED', path: '/api/order' })

  // This fixed local control delegates the request and changes only the amount's JSON type.
  let requests = 0
  const control = createServer(async (incoming, outgoing) => {
    if (incoming.method !== 'GET' || incoming.url !== '/api/order') {
      outgoing.writeHead(404).end()
      return
    }
    try {
      const response = await request(origin, '/api/order')
      const remaining = balanceFrom(response.body)
      outgoing.writeHead(response.status, { 'content-type': response.contentType })
      outgoing.end(JSON.stringify({ ...response.body, refundableRemaining: String(remaining) }))
      requests += 1
      observed('incompatible-provider-response', { status: response.status, original: remaining, sent: String(remaining) })
    } catch (error) {
      console.error(error)
      outgoing.writeHead(502).end()
    }
  })
  control.listen(0, '127.0.0.1')
  await once(control, 'listening')
  try {
    console.log('Pact verification against incompatible local control')
    await assert.rejects(verify('http://127.0.0.1:' + control.address().port, 'incompatible'))
    assert.equal(requests, 1, 'incompatibility must be exercised through a live response')
    observed('incompatible-provider-verification', { outcome: 'REJECTED' })
  } finally {
    control.closeAllConnections()
    await new Promise((done, fail) => control.close(error => error ? fail(error) : done()))
  }
})
