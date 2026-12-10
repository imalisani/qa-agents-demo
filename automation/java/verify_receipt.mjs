import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { validate } from '../../foundation/typescript/contracts.ts';
import { canonical } from '../../foundation/typescript/json.ts';

const [directory, runId, commit, attempt, invocationId] = process.argv.slice(2);
const receipt = JSON.parse(await readFile(join(directory, 'receipt.json'), 'utf8'));
const environmentRef = process.platform === 'win32' ? 'java-win32' : 'java-linux';
const invocation = {
  id: invocationId, attempt: Number(attempt), producer: {id:'lab-java-suite', version:'1'},
  environmentRef, workingTreeDirty: false, commit, mode:'REAL_EXECUTION', dataClass:'SYNTHETIC'
};
assert.equal(validate('execution-receipt', canonical(receipt), {runId, invocation}).code, 'OK');


const failedCase = structuredClone(receipt);
failedCase.exitCode = 1;
failedCase.resultSummary = {executedCases: 1, passed: 0, failed: 1, validationCode: 'TEST_FAILURE'};
assert.equal(validate('execution-receipt', canonical(failedCase), {runId, invocation}).code, 'OK');
failedCase.executionStatus = 'FAILED';
assert.equal(validate('execution-receipt', canonical(failedCase), {runId, invocation}).code, 'COUNTS');