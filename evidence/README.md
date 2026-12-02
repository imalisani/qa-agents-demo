# QA Evidence Pack

The evidence contract is generated from real execution outputs; values are never hardcoded as portfolio claims.

## Stable machine-readable summary

`npm run evidence:generate` reads:

- `raw/run.json` — commit, workflow run and attempt when present, working-tree state, start time, and a unique execution token;
- `raw/unit-tests.txt` and `raw/unit-tests.json` — unit counts, branch coverage, checked exit status, and a receipt with the stdout SHA-256;
- `raw/functional.json` — API, UI, and accessibility results;
- `raw/integration.json` — simulated-provider resilience results;
- `raw/security.json` — security-focused results;
- `raw/data.json` — PostgreSQL and direct SQL results;
- `raw/k6-summary.json` — workload, thresholds, latency, failures, throughput, requests, and checks.

Run `npm run evidence:prepare` once before collecting a run. Playwright embeds its suite and run in report metadata. k6 embeds the prepared run in its summary. Use the same checkout and run throughout collection. A local run records whether the checkout had tracked or untracked changes. GitHub Actions requires a clean checkout and the k6 smoke profile.

The version 2 pack retains `status` (`passed`, `partial`, or `failed`), `commit`, `runId`, metrics, and lower-case gate `status` for existing consumers. It adds detailed suite and quality gate `state`, run provenance, and distinct counts for flaky, blocked, skipped, and unexecuted cases. `tests.total` counts reported cases. Category totals count cases regardless of outcome.

Complete approval requires verified passing evidence from all six suites. An optional absent suite yields `partial` when other evidence passes. Flaky results are release-blocking. A Playwright skip annotated `qa-evidence-skip` with a nonempty explanation can be included in a partial local report when its suite is optional. Any skip in a required suite prevents approval. Use the annotation only for a QA-approved omission and keep its explanation free of private data.

CI requires all six sources. Before preparing Pages provenance, the report step checks the pack's current run, CI attempt, complete gate, and exact Allure result counts. On a failed gate, Allure can still be generated as a diagnostic artifact. See [01B validation](../docs/baseline/EVIDENCE_INTEGRITY_VALIDATION.md) for the state policy and negative cases.

Generated JSON and raw outputs are ignored by Git because they belong to a specific run. The verified main-run version is public at <https://imalisani.github.io/qa-agents-demo/qa-evidence.json> and included in the Actions artifact. Synthetic validator fixtures execute under `evidence-tests/` and use separate ignored scratch directories. Archived reports remain under `archive/`.

## Other evidence locations

- `../reports/allure-current/` — combined current Allure report plus evidence/provenance.
- `../reports/playwright-functional/` — functional layer HTML.
- `../reports/playwright-integration/` — simulated integration layer HTML.
- `../reports/playwright-security/` — security layer HTML.
- `../reports/playwright-data/` — PostgreSQL layer HTML.
- `../test-results/` — traces, screenshots, and videos retained on failure.
- `videos/ecommerce-showcase.webm` — curated historical showcase only.
- `../reports/allure/` — curated historical report, kept separate from current CI evidence.

Passing regression runs do not record video. Accessibility results attach axe JSON. Failure artifacts must be investigated before they are classified as product defects.
