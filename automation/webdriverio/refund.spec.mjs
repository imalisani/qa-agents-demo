/* global describe, beforeEach, afterEach, it */
import assert from 'node:assert/strict'
import { $, browser, expect } from '@wdio/globals'

const base = process.env.LAB_BASE_URL
async function reset() {
  const response = await fetch(base + '/api/reset', {method: 'POST'})
  assert.equal(response.status, 200)
  assert.equal((await response.json()).reset, true)
}

describe('Refund form exploration', () => {
  beforeEach(reset)
  afterEach(reset)

  it(process.env.LAB_NEGATIVE ? 'JS-W01-diagnostic' : 'RF-T20-real-over-limit', async () => {
    await browser.url('/')
    await expect($('[data-testid=paid]')).toHaveText('$120.00')
    await $('#amount').setValue('120.01')
    await $('#refund-form button[type=submit]').click()
    await expect($('#result')).toHaveText('Refund total cannot exceed the amount actually paid.')
    await expect($('[data-testid=remaining]')).toHaveText('$120.00')
    await expect($('[data-testid=refunded]')).toHaveText('$0.00')
    await expect($('#refunds li')).toHaveText('No refunds requested.')
    const order = await (await fetch(base + '/api/order')).json()
    assert.equal(order.refunded, 0)
    const history = await (await fetch(base + '/api/refunds')).json()
    assert.deepEqual(history, [])
    if (process.env.LAB_NEGATIVE) assert.fail('Intentional diagnostic control')
  })
})
