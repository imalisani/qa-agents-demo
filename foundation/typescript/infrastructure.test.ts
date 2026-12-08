import assert from 'node:assert/strict';
import { readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { compare, type Language } from './compare.ts';
import type { Corpus } from './conformance.ts';
import { fingerprint } from './contracts.ts';
import { LocalEvidence } from './evidence.ts';
import { dispatch } from './registry.ts';
import { checkoutProvenance, hostClock, randomIds, runDirectory, saveObservation } from './receipts.ts';
import type { TrustedExecutionContext } from './ports.ts';

const corpus = JSON.parse(await readFile('foundation/contracts/conformance.v1.json','utf8')) as Corpus;
const context: TrustedExecutionContext = { ...checkoutProvenance(), runId:randomIds.next(), taskId:'foundation-execution',
  environmentRef:'lab-scratch', correlationId:randomIds.next(), attempt:1,
  permissions:new Set(['READ_ONLY','LOCAL_EXECUTION']) };
const producer = { id:'foundation-node', version:process.versions.node };
const zero = { executedCases:0, passed:0, failed:0 };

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
