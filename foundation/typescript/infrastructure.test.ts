import assert from 'node:assert/strict';
import { readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { compare, conformanceObservation, type Language } from './compare.ts';
import type { Corpus } from './conformance.ts';
import { compile, fingerprint, toolShapes } from './contracts.ts';
import { LocalEvidence } from './evidence.ts';
import { dispatch, validateAdapterOutput } from './registry.ts';
import { runChild } from './process.ts';
import { checkoutProvenance, hostClock, randomIds, runDirectory, saveObservation } from './receipts.ts';
import type { TrustedExecutionContext } from './ports.ts';

const corpus = JSON.parse(await readFile('foundation/contracts/conformance.v1.json','utf8')) as Corpus;
const context: TrustedExecutionContext = { ...checkoutProvenance(), runId:randomIds.next(), taskId:'foundation-execution',
  environmentRef:'lab-scratch', correlationId:randomIds.next(), attempt:1,
  permissions:new Set(['READ_ONLY','LOCAL_EXECUTION']) };
const producer = { id:'foundation-node', version:process.versions.node };
const zero = { executedCases:0, passed:0, failed:0 };

for (const [name, stdout] of [
  ['malformed JSON', '{"sum":}'],
  ['JSON incompatible with the output schema', '{"sum":"6"}'],
] as const) {
  test('LAB-007 rejects exit 0 with ' + name, async () => {
    const directory = await runDirectory('invalid-output');
    const store = new LocalEvidence(directory, randomIds);
    const observed = await runChild({
      program: process.execPath,
      args: ['-e', 'process.stdout.write(process.argv[1])', stdout],
    }, Buffer.alloc(0), directory, {
      timeoutMs: 5000, maxInputBytes: 1, maxOutputBytes: 256, maxAttempts: 1,
    }, hostClock);
    assert.equal(observed.state, 'COMPLETED');
    assert.equal(observed.exitCode, 0);
    assert.equal(observed.stdout.toString('utf8'), stdout);
    const { result, output } = validateAdapterOutput(observed, compile(toolShapes.execute.output));
    assert.equal(output, undefined);
    assert.equal(result.state, 'FAILED');
    assert.equal(result.reason, 'OUTPUT_INVALID');
    const fixtureProducer = { ...producer, id: 'lab-007-fixture' };
    const { receipt, proof } = await saveObservation(
      store, context, randomIds.next(), fixtureProducer, result, result.reason, zero,
    );
    assert.equal(receipt.executionStatus, 'FAILED');
    assert.equal(receipt.exitCode, 0);
    assert.deepEqual(receipt.resultSummary, { ...zero, validationCode: 'OUTPUT_INVALID' });
    const persisted = JSON.parse(await readFile(join(directory, receipt.receiptId + '.receipt.json'), 'utf8'));
    assert.deepEqual(persisted, receipt);
    await assert.rejects(store.record({ ...receipt, resultSummary: {
      executedCases: 1, passed: 1, failed: 0, validationCode: 'OK',
    } }, proof), /COUNTS/);
  });
}

test('LAB-001 control detects an empty report, a missing negative and a false acceptance', () => {
  const expected = corpus.cases.map(row => ({ id:row.id, ...row.expected }));
  const languages: Language[] = ['typescript','python','java'];
  const reports = new Map<Language,unknown>(languages.map(language =>
    [language,{ language,version:'control-fixture',rows:expected }]));
  assert.equal(compare(corpus,reports).verdict,'PASS');
  reports.set('python',{ language:'python',version:'control-fixture',rows:[] });
  assert.equal(compare(corpus,reports).results[1].blocked,corpus.cases.length);
  assert.equal(compare(corpus,reports).verdict,'FAIL');
  const negative = expected.find(row => row.stage !== 'accepted')!;
  const missing = expected.filter(row => row.id !== negative.id);
  reports.set('python',{ language:'python',version:'control-fixture',rows:missing });
  assert.deepEqual(compare(corpus,reports).results[1].missing,[negative.id]);
  const falseGreen = expected.map(row => row.id === negative.id ? { id:row.id,stage:'accepted',code:'OK' } : row);
  reports.set('python',{ language:'python',version:'control-fixture',rows:falseGreen });
  const mismatch = compare(corpus,reports);
  assert.equal(mismatch.verdict,'FAIL');
  assert.deepEqual(mismatch.discrepancies,[negative.id]);
  assert.throws(() => compare({ ...corpus,cases:[] }, reports), /CORPUS_INCOMPLETE/);
});

test('partial, duplicate and invalid-metadata runner reports cannot yield approved receipts', () => {
  const rows = corpus.cases.map(row => ({ id: row.id, ...row.expected }));
  for (const [version, invalid] of [['fixture', rows.slice(1)], ['fixture', [...rows, rows[0]]], ['', rows], ['a'.repeat(129), rows]] as const) {
    const reports = new Map<Language, unknown>([['typescript', { language: 'typescript', version, rows: invalid }]]);
    const comparison = compare(corpus, reports);
    assert.equal(comparison.verdict, 'FAIL');
    const stdout = Buffer.from(JSON.stringify(invalid));
    const observation = conformanceObservation({ state: 'COMPLETED', exitCode: 0, stdout, reason: 'OK' }, comparison.results[0]);
    assert.equal(observation.result.state, 'FAILED');
    assert.equal(observation.result.exitCode, 0);
    assert.equal(observation.result.stdout, stdout);
    assert.equal(observation.code, 'REPORT_INVALID');
    assert.deepEqual(observation.counts, zero);
  }
});

test('scratch directories and evidence writes enforce local bounds', async () => {
  await assert.rejects(runDirectory('prefix with spaces'), /SCRATCH_PREFIX/);
  const store = new LocalEvidence(await runDirectory('artifact-limit'), randomIds);
  await assert.rejects(store.write(Buffer.alloc(1048577), 'text/plain'), /EVIDENCE_SIZE/);
});

test('logical action fingerprint is stable across input ordering and changes with scope', () => {
  const request = { toolId:'tool', toolVersion:'1', capability:'read', scope:{ environmentRef:'local' },input:{ b:1,a:2 } };
  assert.equal(fingerprint(request),fingerprint({ ...request,input:{ a:2,b:1 } }));
  assert.notEqual(fingerprint(request),fingerprint({ ...request,scope:{ environmentRef:'other' } }));
});

test('fixed local read and execution emit verified real receipts with synthetic data', async () => {
  const dir = await runDirectory('operations');
  const store = new LocalEvidence(dir,randomIds);
  for (const [capability,input,expected] of [
    ['read-registry-summary','{"document":"registry"}',{ version:1,contracts:6 }],
    ['controlled-increment','{"value":5,"scenario":"sum"}',{ sum:6 }],
  ] as const) {
    const id = randomIds.next();
    const actual = await dispatch(capability,input,context,dir,hostClock,id);
    assert.equal(actual.result?.state,'COMPLETED');
    assert.equal(actual.result?.exitCode,0);
    assert.deepEqual(actual.output,expected);
    assert.equal(actual.invocation?.invocationId,id);
    const { receipt,proof } = await saveObservation(store,context,id,producer,actual.result,'OK',
      { executedCases:1,passed:1,failed:0 });
    assert.equal(receipt.mode,'REAL_EXECUTION');
    assert.equal(receipt.dataClass,'SYNTHETIC');
    assert.equal(await store.record(receipt,proof),'DUPLICATE');
    await assert.rejects(store.record({ ...receipt, limitations:['conflict'] },proof),/RECEIPT_CONFLICT/);
    await assert.rejects(store.record({ ...receipt, receiptId:randomIds.next() },proof),/INVOCATION_CONFLICT/);
    await assert.rejects(store.record(receipt,{ ...proof,runId:'other-run' }),/SCOPE/);
    const artifact = (receipt.artifacts as { id:string }[])[0];
    const artifactPath = join(dir,artifact.id + '.data');
    const previous = await readFile(artifactPath);
    await writeFile(artifactPath,Buffer.alloc(previous.length,120));
    await assert.rejects(store.record(receipt,proof),/ARTIFACT_INTEGRITY/);
    await unlink(artifactPath);
    await assert.rejects(store.record(receipt,proof),/ARTIFACT_INTEGRITY/);
    // Restore the observed bytes so the retained receipt remains reproducible.
    await writeFile(artifactPath,previous,{ flag:'wx' });
  }
});

test('unauthorized and malformed requests are recorded without dispatch', async () => {
  const dir = await runDirectory('denials');
  const store = new LocalEvidence(dir,randomIds);
  const cases = [
    ['absent','{}',context,'UNKNOWN_CAPABILITY'],
    ['read-registry-summary','{"document":"registry"}',{ ...context,permissions:new Set<never>() },'PERMISSION'],
    ['read-registry-summary','{"document":"registry"}',{ ...context,environmentRef:'outside' },'ENVIRONMENT'],
    ['read-registry-summary','{"document":"registry"}',{ ...context,attempt:2 },'ATTEMPT_LIMIT'],
    ['read-registry-summary','{"document":"../../secret"}',context,'INPUT_INVALID'],
    ['read-registry-summary','{"document":"registry","document":"registry"}',context,'INPUT_INVALID'],
    ['read-registry-summary',' '.repeat(513),context,'INPUT_LIMIT'],
  ] as const;
  for (const [capability,input,scope,reason] of cases) {
    const id = randomIds.next();
    const actual = await dispatch(capability,input,scope,dir,hostClock,id);
    assert.equal(actual.result,undefined);
    assert.equal(actual.invocation,undefined);
    assert.equal(actual.decision,reason);
    const { receipt } = await saveObservation(store,scope,id,producer,actual.result,reason,zero);
    assert.equal(receipt.executionStatus,'DENIED');
    assert.equal(receipt.mode,'NOT_DISPATCHED');
    assert.equal(receipt.exitCode,undefined);
  }
});

test('nonzero exit, timeout, output limit and cancellation remain distinguishable', async () => {
  const dir = await runDirectory('resilience');
  const store = new LocalEvidence(dir,randomIds);
  for (const [scenario,state,code] of [
    ['failure','FAILED','EXIT'],['timeout','TIMED_OUT','TIMEOUT'],['overflow','FAILED','OUTPUT_LIMIT'],
    ['timeout','CANCELLED','CANCELLED'],
  ] as const) {
    const id = randomIds.next();
    const signal = state === 'CANCELLED' ? AbortSignal.timeout(1200) : undefined;
    const actual = await dispatch('controlled-increment',JSON.stringify({ value:4,scenario }),context,dir,hostClock,id,signal);
    assert.equal(actual.result?.state,state);
    assert.equal(actual.result?.reason,code);
    assert.ok(actual.result?.startedAt);
    assert.ok(actual.result.endedAt);
    if (scenario === 'failure') assert.equal(actual.result.exitCode,3);
    const { receipt } = await saveObservation(store,context,id,producer,actual.result,code,zero);
    assert.equal(receipt.mode,'REAL_EXECUTION');
    assert.equal(receipt.executionStatus,state);
  }
});
