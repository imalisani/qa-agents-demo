/* global __VU, __ITER */
import http from 'k6/http'
import { check, sleep } from 'k6'
import { Trend } from 'k6/metrics'

const origin = __ENV.LAB_ORIGIN
if (!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(origin ?? '')) {
  throw new Error('The experiment requires a dedicated loopback instance')
}
const sampleLength = new Trend('lab_wall_ms', true)

export const options = {
  scenarios: { refunds: { executor: 'per-vu-iterations', vus: 2, iterations: 13, maxDuration: '30s' } },
  thresholds: { checks: ['rate==1'] },
  maxRedirects: 0,
  discardResponseBodies: false,
}

function read(path, predicate) {
  const started = Date.now()
  const response = http.get(origin + '/api/' + path, { timeout: '2s', redirects: 0 })
  const millis = Date.now() - started
  let outcome = 'http_error'
  if (response.status === 0) {
    outcome = 'transport_error'
  } else if (response.status === 200) {
    try {
      const json = response.json()
      outcome = response.headers['Content-Type']?.toLowerCase().startsWith('application/json') &&
        predicate(json) ? 'ok' : 'assertion_error'
    } catch {
      outcome = 'assertion_error'
    }
  }
  const succeeded = check(outcome, { 'refund fixture semantics': (value) => value === 'ok' })
  sampleLength.add(millis, {
    vu: String(__VU), iteration: String(__ITER), path, outcome,
    success: String(succeeded), invocation: __ENV.LAB_INVOCATION, origin,
  })
}

export default function () {
  read('order', (row) => row.id === 'order-refund-demo' && row.paid === 12000 &&
    row.refunded === 4000 && row.refundableRemaining === (__ENV.LAB_NEGATIVE ? 7999 : 8000))
  read('refunds', (rows) => Array.isArray(rows) && rows.length === 1 && rows[0].amount === 4000 &&
    rows[0].status === 'PENDING' && rows[0].allocation.card === 3000 && rows[0].allocation.credit === 1000)
  sleep(0.25)
}
