import { writeFile } from 'node:fs/promises'
import lighthouse from 'lighthouse'
import { launch } from 'chrome-launcher'
import { chromium } from 'playwright'

const origin = process.env.LAB_ORIGIN
const run = process.env.LAB_INVOCATION
if (!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(origin ?? '') || !/^[a-f0-9]{32}$/.test(run ?? '')) {
  throw new Error('Performance runner context required')
}

const chrome = await launch({
  chromePath: chromium.executablePath(),
  chromeFlags: ['--headless=new', '--disable-background-networking',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
})
try {
  const result = await lighthouse(origin + '/?lab_run=' + run, {
    port: chrome.port,
    logLevel: 'error',
    output: 'json',
    onlyCategories: ['performance'],
    formFactor: 'desktop',
    screenEmulation: { mobile: false, width: 1350, height: 940, deviceScaleFactor: 1, disabled: false },
    throttlingMethod: 'simulate',
    throttling: { rttMs: 40, throughputKbps: 10240, cpuSlowdownMultiplier: 1 },
  })
  if (!result || result.lhr.runtimeError) throw new Error('Lighthouse did not complete')
  await writeFile('lighthouse.json', result.report)
} finally {
  await chrome.kill()
}
