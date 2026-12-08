import type { Corpus } from './conformance.ts';

export type Language = 'typescript' | 'python' | 'java';
const languages: Language[] = ['typescript', 'python', 'java'];
const requiredContracts = ['workflow-state','agent-message','tool-invocation','execution-receipt',
  'human-approval','evaluation-result','canonical'];

export function compare(corpus: Corpus, reports: ReadonlyMap<Language, unknown>) {
  const cases = new Map(corpus.cases.map(test => [test.id, test.expected]));
  if (corpus.version !== 1 || cases.size === 0 || cases.size !== corpus.cases.length ||
      !requiredContracts.every(contract => {
        const entries = corpus.cases.filter(test => test.contract === contract && test.contractVersion === 1);
        return entries.some(test => test.expected.stage === 'accepted') &&
          entries.some(test => test.expected.stage !== 'accepted');
      })) throw new Error('CORPUS_INCOMPLETE');

  const outcomes = new Map<Language, Map<string, string>>();
  const results = languages.map(language => {
    const actual = reports.get(language);
    const report = actual && typeof actual === 'object' ? actual as { language?: unknown; version?: unknown; rows?: unknown } : undefined;
    const rows = report?.language === language && typeof report.version === 'string' && Array.isArray(report.rows) ? report.rows : [];
    const seen = new Map<string, string>();
    let unexpected = 0;
    for (const row of rows) {
      if (!row || typeof row !== 'object' || !cases.has(row.id) || seen.has(row.id) ||
          typeof row.stage !== 'string' || typeof row.code !== 'string' ||
          (row.digest !== undefined && typeof row.digest !== 'string')) {
        unexpected++;
        continue;
      }
      seen.set(row.id, signature(row));
    }
    outcomes.set(language, seen);
    const failures = [...cases].filter(([id, expected]) => seen.has(id) && seen.get(id) !== signature(expected)).map(([id]) => id);
    const missing = [...cases.keys()].filter(id => !seen.has(id));
    return { language, version: typeof report?.version === 'string' ? report.version : null,
      planned: cases.size, executed: seen.size, passed: seen.size - failures.length, failed: failures.length,
      blocked: missing.length, unexpected, failures, missing };
  });
  const discrepancies = [...cases.keys()].filter(id =>
    new Set(languages.map(language => outcomes.get(language)?.get(id))).size !== 1);
  return { version: 1, verdict: results.every(o => o.passed === o.planned && !o.unexpected) &&
    !discrepancies.length ? 'PASS' : 'FAIL', results, discrepancies };
}

function signature(row: { stage: string; code: string; digest?: string }): string {
  return JSON.stringify([row.stage, row.code, row.digest ?? null]);
}
