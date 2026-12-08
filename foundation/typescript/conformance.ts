import { readFileSync } from 'node:fs';
import { validate, type Outcome, type ValidationContext } from './contracts.ts';
import { canonical, JsonInputError, parseJson, sha256 } from './json.ts';

export type Fixture = {
  id: string;
  contract: string;
  contractVersion: number;
  input: string;
  expected: Outcome;
  context?: ValidationContext;
  category: string;
  reason: string;
};
export type Corpus = { version: number; defaultContext: ValidationContext; cases: Fixture[] };
export type RuntimeReport = { language: string; version: string; rows: ({ id: string } & Outcome)[] };

export function runFixtures(corpus: Corpus): RuntimeReport {
  const rows = corpus.cases.map(test => {
    let outcome: Outcome;
    if (test.contract === 'canonical') {
      try { outcome = { stage: 'accepted', code: 'OK', digest: sha256(canonical(parseJson(test.input))) }; }
      catch (error) {
        if (!(error instanceof JsonInputError)) throw error;
        outcome = { stage: 'wire', code: error.message };
      }
    } else {
      outcome = validate(test.contract, test.input, test.context ?? corpus.defaultContext);
    }
    return { id: test.id, ...outcome };
  });
  return { language: 'typescript', version: process.versions.node, rows };
}

const fixturePath = process.argv[2];
if (!fixturePath) throw new Error('Explicit fixture path required');
const corpus = JSON.parse(readFileSync(fixturePath, 'utf8')) as Corpus;
console.log(JSON.stringify(runFixtures(corpus)));
