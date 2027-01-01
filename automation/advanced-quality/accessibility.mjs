import assert from 'node:assert/strict'
import AxeBuilder from '@axe-core/playwright'
import { chromium, expect } from '@playwright/test'
import { artifact, observed, withApplication } from './support.mjs'

const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']
const browser = await chromium.launch({ chromiumSandbox: true, channel: 'chromium', timeout: 15000 })
try {
  await withApplication({}, async origin => {
    const context = await browser.newContext()
    const page = await context.newPage()
    page.setDefaultTimeout(5000)
    await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
    await page.goto(origin + '/?lab_invocation=' + process.env.LAB_INVOCATION)
    await expect(page.getByTestId('paid')).toHaveText('$120.00', { timeout: 5000 })
    const amount = page.getByRole('textbox', { name: 'Refund amount' })
    const submit = page.getByRole('button', { name: 'Request partial refund' })
    await expect(page.getByRole('main')).toHaveCount(1)
    await expect(page.getByRole('heading', { level: 1, name: 'Refund request' })).toBeVisible()
    await expect(amount).toHaveAccessibleDescription(/Enter a positive USD amount/)
    await page.keyboard.press('Tab')
    await expect(amount).toBeFocused()
    const firstFocus = await page.locator(':focus').getAttribute('id')
    await page.keyboard.type('120.01')
    await page.keyboard.press('Tab')
    await expect(submit).toBeFocused()
    const reply = page.waitForResponse(response => response.url() === origin + '/api/refunds'
      && response.request().method() === 'POST')
    const orderRefresh = page.waitForResponse(response => response.url() === origin + '/api/order'
      && response.request().method() === 'GET')
    const historyRefresh = page.waitForResponse(response => response.url() === origin + '/api/refunds'
      && response.request().method() === 'GET')
    await page.keyboard.press('Enter')
    const [response, order, history] = await Promise.all([reply, orderRefresh, historyRefresh])
    assert.equal(order.status(), 200)
    assert.equal(history.status(), 200)
    const observedRemaining = (await order.json()).refundableRemaining
    const observedHistory = await history.json()
    assert.equal(observedRemaining, 12000)
    assert.deepEqual(observedHistory, [])
    assert.equal(response.status(), 409)
    const { error } = await response.json()
    assert.match(error, /cannot exceed the amount actually paid/i)
    const status = page.getByRole('status')
    await expect(status).toHaveText(error)
    await expect(status).toHaveAttribute('aria-live', 'polite')
    await expect(submit).toBeFocused()
    await expect(page.getByTestId('remaining')).toHaveText('$120.00')
    observed('keyboard-error', {
      firstFocus, main: await page.getByRole('main').count(), help: await amount.getAttribute('aria-describedby'),
      http: response.status(), error, live: await status.getAttribute('aria-live'),
      focus: await page.locator(':focus').textContent(), balance: await page.getByTestId('remaining').textContent(),
      observedRemaining, observedHistory
    })
    const rejected = await new AxeBuilder({ page }).withTags(tags).analyze()
    artifact('axe-rejected.json', rejected)
    assert.equal(rejected.violations.length, 0)
    assert.ok(rejected.passes.some(rule => rule.id === 'color-contrast' && rule.nodes.length > 0))
    await context.close()
  })
  const negative = await browser.newContext()
  const fixture = await negative.newPage()
  await fixture.goto('about:blank#' + process.env.LAB_INVOCATION)
  await fixture.setContent('<!doctype html><html lang="en"><head><title>Local accessibility control</title></head>'
    + '<body><main><h1>Control</h1><button type="button"></button></main></body></html>')
  const intentional = await new AxeBuilder({ page: fixture }).withRules(['button-name']).analyze()
  artifact('axe-control.json', intentional)
  assert.deepEqual(intentional.violations.map(issue => issue.id), ['button-name'])
  assert.equal(intentional.violations[0].nodes.length, 1)
  observed('inaccessible-fixture', { kind: 'ISOLATED_FIXTURE', rule: 'button-name' })
  await negative.close()
} finally {
  await browser.close()
}
