import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { validate } from '../../foundation/typescript/contracts.ts'

const [receiptPath, contextPath] = process.argv.slice(2)
const raw = await readFile(receiptPath, 'utf8')
const scope = JSON.parse(await readFile(contextPath, 'utf8'))
assert.equal(validate('execution-receipt', raw, {
  runId: scope.runId,
  invocation: {
    id: scope.invocationId, attempt: scope.attempt, commit: scope.commitSha,
    workingTreeDirty: scope.workingTreeDirty, environmentRef: scope.environmentRef,
    producer: { id: 'lab-' + scope.runner, version: '1' },
    mode: 'REAL_EXECUTION', dataClass: 'SYNTHETIC',
  },
}).code, 'OK')
