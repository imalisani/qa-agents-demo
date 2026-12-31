import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import lighthouse from 'lighthouse'
import { chromium } from 'playwright'

const origin = process.env.LAB_ORIGIN
const run = process.env.LAB_INVOCATION
if (!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(origin ?? '') || !/^[a-f0-9]{32}$/.test(run ?? '')) {
  throw new Error('Performance runner context required')
}

// Keep Chromium in the adapter's process group so its deadline also covers the browser.
const profile = resolve('chromium-profile')
const chrome = spawn(chromium.executablePath(), [
  '--headless=new',
  '--remote-debugging-address=127.0.0.1',
  '--remote-debugging-port=0',
  '--user-data-dir=' + profile,
  '--disable-breakpad',
  '--disable-crash-reporter',
  '--no-first-run',
  '--no-default-browser-check',
  '--no-proxy-server',
  '--disable-background-networking',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
  'about:blank',
], { stdio: ['ignore', 'ignore', 'inherit'] })

async function debuggingPort() {
  const deadline = performance.now() + 10000
  while (performance.now() < deadline && chrome.exitCode === null && chrome.signalCode === null) {
    try {
      const [port] = (await readFile(resolve(profile, 'DevToolsActivePort'), 'utf8')).split('\n')
      if (/^[1-9][0-9]{0,4}$/.test(port) && Number(port) <= 65535) return Number(port)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
    await delay(100)
  }
  throw new Error('Chromium did not open its DevTools port')
}

try {
  await once(chrome, 'spawn')
  const result = await lighthouse(origin + '/?lab_run=' + run, {
    hostname: '127.0.0.1',
    port: await debuggingPort(),
    logLevel: 'error',
    output: 'json',
    onlyCategories: ['performance'],
    formFactor: 'desktop',
    screenEmulation: { mobile: false, width: 1350, height: 940, deviceScaleFactor: 1, disabled: false },
    throttlingMethod: 'simulate',
    throttling: { rttMs: 40, throughputKbps: 10240, cpuSlowdownMultiplier: 1 },
  })
  if (!result) throw new Error('Lighthouse did not produce a report')
  await writeFile('lighthouse.json', result.report)
  if (result.lhr.runtimeError) throw new Error('Lighthouse failed: ' + result.lhr.runtimeError.code)
} finally {
  if (chrome.exitCode === null && chrome.signalCode === null) chrome.kill()
}
