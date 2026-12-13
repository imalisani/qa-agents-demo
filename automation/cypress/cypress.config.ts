import { defineConfig } from 'cypress'
import { writeFileSync } from 'node:fs'

export default defineConfig({
  retries: 0,
  video: false,
  screenshotOnRunFailure: true,
  screenshotsFolder: process.env.LAB_SCREENSHOTS ?? 'screenshots',
  reporter: 'junit',
  reporterOptions: { mochaFile: process.env.LAB_JUNIT ?? 'report.junit.xml' },
  e2e: {
    baseUrl: process.env.LAB_BASE_URL ?? 'http://127.0.0.1:4173',
    supportFile: false,
    setupNodeEvents(on) {
      on('after:run', result => {
        if (!process.env.LAB_REPORT || !('runs' in result)) return
        writeFileSync(process.env.LAB_REPORT, JSON.stringify({
          invocation: process.env.LAB_INVOCATION,
          browser: result.browserVersion,
          tests: result.runs.flatMap(run => run.tests.map(test => ({
            id: test.title.at(-1),
            status: test.state,
            durationMs: test.duration
          })))
        }))
      })
    }
  }
})
