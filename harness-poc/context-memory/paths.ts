import { lstatSync, mkdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repo = realpathSync(fileURLToPath(new URL('../..', import.meta.url)));
export const output = join(repo, 'test-results', 'context-memory');
function ensure(path: string) {
  try { mkdirSync(path, { mode: 0o700 }); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
  if (!lstatSync(path).isDirectory() || realpathSync(path) !== path) throw new Error('UNSAFE_DIRECTORY');
}
export function rootFor(id: string, create: boolean) {
  if (!/^[a-f0-9]{32}$/.test(id)) throw new Error('SCOPE_DENIED');
  for (const path of [join(repo, 'test-results'), output, join(output, 'runs')]) ensure(path);
  const result = join(output, 'runs', id);
  if (create) mkdirSync(result, { mode: 0o700 });
  if (!lstatSync(result).isDirectory() || realpathSync(result) !== result) throw new Error('UNSAFE_DIRECTORY');
  return result;
}
export function publicFolder(id: string) {
  if (!/^[a-f0-9]{32}$/.test(id)) throw new Error('INVOCATION_ID');
  const path = join(output, 'publish');
  ensure(path);
  const invocation = join(path, id);
  mkdirSync(invocation, { mode: 0o700 });
  return invocation;
}
