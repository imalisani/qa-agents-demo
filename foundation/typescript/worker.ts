// Fixed operations. This process launches no children and receives no paths,
// network destinations, executable names or environment from a request.
import { readFileSync } from 'node:fs';
import { setTimeout } from 'node:timers/promises';
import { compile, toolShapes } from './contracts.ts';
import { parseJson, type JsonObject } from './json.ts';

const operation = process.argv[2];
if (operation !== 'read' && operation !== 'execute') throw new Error('Unknown fixed operation');
const input = parseJson(readFileSync(0, 'utf8')) as JsonObject;
if (!compile(toolShapes[operation].input)(input)) throw new Error('Invalid fixed operation input');

if (operation === 'read') {
  const registry = JSON.parse(readFileSync(new URL('../contracts/registry.json', import.meta.url), 'utf8')) as
    { version: number; contracts: Record<string, string> };
  console.log(JSON.stringify({ version: registry.version, contracts: Object.keys(registry.contracts).length }));
} else {
  if (input.scenario === 'timeout') await setTimeout(30_000);
  if (input.scenario === 'failure') process.exitCode = 3;
  else if (input.scenario === 'overflow') process.stdout.write('x'.repeat(100_000));
  else console.log(JSON.stringify({ sum: Number(input.value) + 1 }));
}
