import assert from 'node:assert/strict';
import { test } from 'node:test';
import { artifactUrl, ratio, readSnapshot, type Snapshot, type Source } from './model.ts';
import { Input, sameScope } from './source.ts';

const scope = { commitSha: 'a'.repeat(40), prHeadSha: 'b'.repeat(40), runId: '1000', attempt: 2 };
const item: Source = { key: 'qa-evidence', label: 'Evidence Pack v2', platform: 'Ubuntu', state: 'PASSED',
  artifactId: '4200', expiresAt: '2027-03-15T00:00:00Z', files: [] };
const data: Snapshot = { schemaVersion: 1, scope, sources: [item], product: null, receipts: [],
  executions: [], performance: [], workflows: [], lab: [] };

test('ratios preserve explicit populations without presenting an empty one as success', () => {
  assert.equal(ratio(6, 8), '6 / 8');
  assert.equal(ratio(0, 10), '0 / 10');
  assert.equal(ratio(0, 0), 'Sin datos');
  assert.equal(ratio(0, null), 'Sin datos');
});

test('the snapshot excludes out-of-contract run and artifact references', () => {
  assert.equal(readSnapshot(data).scope.prHeadSha, 'b'.repeat(40));
  assert.throws(() => readSnapshot({ ...data, scope: { ...scope, attempt: 0 } }));
  assert.throws(() => readSnapshot({ ...data, sources: [{ ...item, artifactId: '//example.invalid' }] }));
  assert.throws(() => readSnapshot({ ...data, sources: [item, item] }));
});

test('links use only the expected repository and positive decimal identities', () => {
  assert.equal(artifactUrl(scope, item), 'https://github.com/imalisani/qa-agents-demo/actions/runs/1000/artifacts/4200');
  assert.equal(artifactUrl(scope, { ...item, artifactId: '1/../../commit' }), null);
  assert.equal(artifactUrl({ ...scope, runId: '../artifacts' }, item), null);
});

test('source scope rejects a mixed attempt, a different commit and a dirty checkout', () => {
  sameScope({ commit: scope.commitSha, workflowRunId: scope.runId, attempt: '2', workingTreeDirty: false }, scope);
  assert.throws(() => sameScope({ ...scope, commitSha: 'c'.repeat(40) }, scope));
  assert.throws(() => sameScope({ ...scope, attempt: 1 }, scope));
  assert.throws(() => sameScope({ ...scope, workingTreeDirty: true }, scope));
});

test('pending, expired and unreadable sources are distinct and never dispatch a reader', () => {
  const missing = 'dashboard-no-local-artifact';
  const name = 'qa-evidence-1000-2';
  const entry = { name, id: '4000', expiresAt: '2027-03-15T00:00:00Z', expired: false };
  const states = [undefined, { ...entry, expired: true }, entry].map(record => {
    const input = new Input(missing, 'qa-evidence', 'Pack', null, scope,
      record ? new Map([[name, record]]) : new Map());
    assert.equal(input.with(() => assert.fail('unavailable sources must not be read')), null);
    return input.source.state;
  });
  assert.deepEqual(states, ['PENDING', 'EXPIRED', 'SOURCE_ERROR']);
});
