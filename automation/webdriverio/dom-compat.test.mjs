import assert from 'node:assert/strict'
import test from 'node:test'
import './dom-preload.mjs'

test('Cheerio finds nested refund rows with the patched parser stack', async () => {
  const { load } = await import('cheerio')
  const refund = load('<main><p class="first">refund</p><p>ledger</p></main>')
  assert.equal(refund('main > p.first').text(), 'refund')
  assert.equal(refund('main').find('p:last-child').text(), 'ledger')
  assert.deepEqual(refund('main p').map((_, row) => refund(row).text()).get(), ['refund', 'ledger'])
})
