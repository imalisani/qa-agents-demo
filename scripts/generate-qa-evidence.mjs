import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { aggregateEvidence } from './evidence-validation.mjs';
import { currentRunScope, sha256 } from './evidence-run.mjs';

const raw = new URL('../evidence/raw/', import.meta.url);
const filenames = ['run.json', 'unit-tests.txt', 'unit-tests.json', 'functional.json',
  'integration.json', 'security.json', 'data.json', 'k6-summary.json'];
const inputs = await Promise.all(filenames.map(async name => {
  try {
    return [name, await readFile(new URL(name, raw), 'utf8')];
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}));
const files = Object.fromEntries(inputs.filter(Boolean));
const required = (process.env.REQUIRED_EVIDENCE ?? '').split(',').map(value => value.trim()).filter(Boolean);
const evidence = aggregateEvidence({
  files, scope: currentRunScope(), required, now: new Date().toISOString(), hash: sha256,
  expectedProfile: process.env.GITHUB_ACTIONS === 'true' ? 'smoke' : undefined,
});
const output = JSON.stringify(evidence, null, 2) + '\n';
await mkdir(new URL('../evidence/', import.meta.url), { recursive: true });
await writeFile(new URL('../evidence/qa-evidence.json', import.meta.url), output);
process.stdout.write(output);
if (evidence.status === 'failed') process.exitCode = 1;
