import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import corpus from '../foundation/contracts/conformance.v1.json' with { type: 'json' };
import registry from '../foundation/contracts/registry.json' with { type: 'json' };
import policy from './policy.v1.json' with { type: 'json' };

import { expectedOutcomes } from './expectations.mjs';

const outcomes = expectedOutcomes();
const rowFields = new Set(['id', 'stage', 'code', 'digest']);

export function checkCatalog(check, declaration = corpus) {
  const coverage = [...policy.contracts, 'canonical'].every(contract => {
    const cases = declaration.cases.filter(row => row.contract === contract && row.contractVersion === 1);
    return cases.some(row => row.expected.stage === 'accepted') && cases.some(row => row.expected.stage !== 'accepted');
  });
  const schemaVersions = policy.contracts.every(id => {
    try {
      const url = new URL(`../foundation/contracts/schemas/${id}.v1.json`, import.meta.url);
      const schema = JSON.parse(readFileSync(url, 'utf8'));
      return schema.$schema === registry.dialect && schema.properties?.schemaVersion?.const === 1 &&
        registry.contracts[id] === `schemas/${id}.v1.json`;
    } catch {
      return false;
    }
  });
  check('contract', 'CATALOG', schemaVersions && registry.version === 1 && declaration.version === 1 &&
    isDeepStrictEqual(Object.keys(registry.contracts).sort(), [...policy.contracts].sort()) &&
    coverage && outcomes.size === policy.contractCaseCount && declaration.cases.length === outcomes.size &&
    new Set(declaration.cases.map(row => row.id)).size === outcomes.size &&
    declaration.cases.every(row => isDeepStrictEqual(row.expected, outcomes.get(row.id))),
  'foundation/contracts', policy.contractCaseCount, outcomes.size);
}

export function checkRows(check, path, report, language) {
  check('contract', 'PRODUCER', report?.language === language && report.version === policy.runtime[language],
    path, `${language}@${policy.runtime[language]}`, typeof report?.version === 'string' ? 'reported' : 'missing');
  const rows = Array.isArray(report?.rows) ? report.rows : [];
  const seen = new Set();
  let passed = 0;
  for (const row of rows) {
    const expected = outcomes.get(row?.id);
    if (!row || !expected || seen.has(row.id) || Object.keys(row).some(key => !rowFields.has(key))) {
      check('contract', 'CASE_ID', false, path, 'unique known case', 'unknown or duplicate');
      continue;
    }
    seen.add(row.id);
    const match = row.stage === expected.stage && row.code === expected.code && row.digest === expected.digest;
    if (match) passed++;
    check('contract', 'CASE_OUTCOME', match, `${path}#${row.id}`, expected,
      match ? expected : 'stage, code or digest differs');
  }
  for (const id of outcomes.keys()) {
    if (!seen.has(id)) {
      const code = id === policy.contractCases.expiredApproval ? 'APPROVAL_COVERAGE' : 'CASE_MISSING';
      check('contract', code, null, `${path}#${id}`, outcomes.get(id), 'missing');
    }
  }
  return { executed: seen.size, passed, failed: seen.size - passed };
}
