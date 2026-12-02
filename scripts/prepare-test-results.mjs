import { mkdir, rm, writeFile } from 'node:fs/promises';
import { createRun, runFile } from './evidence-run.mjs';

// Only this generated result directory is cleared; curated history and video stay intact.
const results = new URL('../allure-results/current/', import.meta.url);
const rawEvidence = new URL('../evidence/raw/', import.meta.url);
const run = createRun();
await rm(results, { recursive: true, force: true });
await rm(rawEvidence, { recursive: true, force: true });
await rm(new URL('../evidence/qa-evidence.json', import.meta.url), { force: true });
await mkdir(results, { recursive: true });
await mkdir(rawEvidence, { recursive: true });
await writeFile(runFile, `${JSON.stringify(run, null, 2)}\n`);
