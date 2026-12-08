import { readFile, writeFile } from 'node:fs/promises';
import { delimiter, resolve } from 'node:path';
import { compare, type Language } from './compare.ts';
import type { Corpus } from './conformance.ts';
import { LocalEvidence } from './evidence.ts';
import { runChild } from './process.ts';
import { checkoutProvenance, hostClock, randomIds, runDirectory, saveObservation } from './receipts.ts';
import type { TrustedExecutionContext } from './ports.ts';

const fixturePath = resolve('foundation/contracts/conformance.v1.json');
const corpus = JSON.parse(await readFile(fixturePath,'utf8')) as Corpus;
const directory = await runDirectory('conformance');
const evidence = new LocalEvidence(directory, randomIds);
const provenance = checkoutProvenance();
const context: TrustedExecutionContext = { ...provenance, runId:randomIds.next(), taskId:'conformance',
  environmentRef:'lab-scratch', correlationId:randomIds.next(), attempt:1, permissions:new Set() };
const javaClasspath = [resolve('foundation/java/target/classes'),resolve('foundation/java/target/dependency') + '/*'].join(delimiter);

// These executables are selected by the operator/CI, outside the Tool Registry.
const commands = {
  typescript: { program:process.execPath, args:[resolve('foundation/typescript/conformance.ts'),fixturePath] },
  python: { program:process.env.FOUNDATION_PYTHON ?? 'python', args:[resolve('foundation/python/conformance.py'),fixturePath] },
  java: { program:process.env.FOUNDATION_JAVA ?? 'java', args:['-cp',javaClasspath,'lab.foundation.Conformance',fixturePath] },
};
const languages = ['typescript','python','java'] as const;
const observed = await Promise.all(languages.map(async (language) => {
  const child = await runChild({ ...commands[language], env:{ PATH:process.env.PATH } }, Buffer.alloc(0), directory,
    { timeoutMs:30000, maxInputBytes:1, maxOutputBytes:262144, maxAttempts:1 }, hostClock);
  let report: unknown;
  if (child.state === 'COMPLETED') {
    try { report = JSON.parse(new TextDecoder('utf-8',{ fatal:true }).decode(child.stdout)) as unknown; }
    catch { /* The comparison reports all cases blocked. */ }
  }
  return { language, child, report };
}));
const reports = new Map<Language, unknown>(observed.map(item => [item.language,item.report]));
const comparison = compare(corpus, reports);
const receipts = [];
for (const [index,{ language, child }] of observed.entries()) {
  const summary = comparison.results[index];
  const producer = { id:language, version:summary.version?.replace(/[^a-zA-Z0-9._-]/g,'-') ?? 'unknown' };
  const code = child.state !== 'COMPLETED' ? child.reason : summary.blocked || summary.unexpected ? 'REPORT_INVALID' :
    summary.failed ? 'CONFORMANCE_FAIL' : 'OK';
  const { receipt } = await saveObservation(evidence, context, randomIds.next(), producer, child,
    code, { executedCases:summary.executed, passed:summary.passed, failed:summary.failed });
  receipts.push(receipt.receiptId);
}
const result = { ...comparison, ...provenance, runId:context.runId, receiptIds:receipts };
await writeFile(resolve(directory,'conformance-report.json'), JSON.stringify(result,null,2) + '\n');
console.log(JSON.stringify({ ...result, evidenceDirectory:directory },null,2));
if (result.verdict !== 'PASS') process.exitCode = 1;
