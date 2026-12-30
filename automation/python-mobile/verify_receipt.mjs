import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { validate } from '../../foundation/typescript/contracts.ts'

const [receiptPath, contextPath] = process.argv.slice(2)
const receipt = await readFile(receiptPath, 'utf8')
const expected = JSON.parse(await readFile(contextPath, 'utf8'))
assert.equal(validate('execution-receipt', receipt, {
  runId: expected.runId,
  invocation: {
    id: expected.invocationId, attempt: expected.attempt, commit: expected.commitSha,
    workingTreeDirty: expected.workingTreeDirty, environmentRef: expected.environmentRef,
    producer: { id: 'lab-' + expected.profile, version: '1' },
    mode: expected.mode, dataClass: expected.dataClass,
  },
}).code, 'OK')
