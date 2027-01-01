import assert from 'node:assert/strict';
import { copyFile, cp, lstat, readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { readSnapshot } from './model.ts';

const site = 'test-results/quality-dashboard/site';
const assets = site + '/dashboard';
const [sourceRoot] = process.argv.slice(2);
assert.ok(sourceRoot && process.argv.length === 3);
const snapshot = readSnapshot(JSON.parse(await readFile(assets + '/snapshot.json', 'utf8')));
assert.equal(snapshot.scope.commitSha, process.env.GITHUB_SHA);
assert.equal(snapshot.scope.runId, process.env.GITHUB_RUN_ID);
assert.equal(String(snapshot.scope.attempt), process.env.GITHUB_RUN_ATTEMPT);

const report = resolve(sourceRoot, `qa-evidence-${snapshot.scope.runId}-${snapshot.scope.attempt}`, 'reports/allure-current');
const packBytes = await readFile(join(report, 'qa-evidence.json'));
const originalPack = await readFile(resolve(report, '../../evidence/qa-evidence.json'));
assert.ok(packBytes.equals(originalPack), 'publication pack differs from audited artifact');
const provenance = JSON.parse(await readFile(join(report, 'provenance.json'), 'utf8'));
const pack = JSON.parse(packBytes.toString('utf8'));
assert.equal(provenance.commit, snapshot.scope.commitSha);
assert.equal(provenance.runId, snapshot.scope.runId);
assert.equal(String(provenance.attempt), String(snapshot.scope.attempt));
assert.equal(provenance.workingTreeDirty, false);
assert.equal(pack.commit, provenance.commit);
assert.equal(pack.runId, provenance.runId);
assert.equal(pack.schemaVersion, 2);
assert.equal(pack.run.commit, provenance.commit);
assert.equal(pack.run.workflowRunId, provenance.runId);
assert.equal(String(pack.run.attempt), String(provenance.attempt));
assert.equal(pack.run.workingTreeDirty, false);

for (const name of await readdir(report)) {
  assert.notEqual(name, 'dashboard');
  await cp(join(report, name), join(site, name), {
    recursive: true,
    filter: async source => {
      const stat = await lstat(source);
      assert.ok(stat.isFile() || stat.isDirectory(), 'unexpected file type in Pages reports');
      return true;
    }
  });
}
await Promise.all(['index.html', 'dashboard.css'].map(name => copyFile('dashboard/' + name, join(assets, name))));
