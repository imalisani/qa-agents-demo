import { browser } from '@wdio/globals'

export const config = {
  runner: 'local',
  execArgv: ['--import', new URL('./dom-preload.mjs', import.meta.url).href],
  specs: ['./refund.spec.mjs'],
  maxInstances: 1,
  capabilities: [{ browserName: 'chrome', 'goog:chromeOptions': { args: ['--headless=new'] } }],
  baseUrl: process.env.LAB_BASE_URL,
  framework: 'mocha',
  mochaOpts: { ui: 'bdd', timeout: 25000 },
  reporters: [['junit', {
    outputDir: process.env.LAB_JUNIT_DIR,
    outputFileFormat: () => 'webdriverio.junit.xml',
    suiteNameFormat: () => process.env.LAB_INVOCATION,
    addWorkerLogs: false
  }]],
  logLevel: 'warn',
  waitforTimeout: 8000,
  afterTest: async (test, _context, outcome) => {
    if (!outcome.passed) {
      await browser.saveScreenshot(process.env.LAB_SCREENSHOTS + '/webdriverio-failure.png')
    }
  }
}
