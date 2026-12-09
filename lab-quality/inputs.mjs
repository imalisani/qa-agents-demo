import { constants, lstatSync, readdirSync, openSync, closeSync, fstatSync, readSync } from 'node:fs';
import { resolve, parse, sep, join } from 'node:path';
import { parseJson } from '../foundation/typescript/json.ts';
import policy from './policy.v1.json' with { type: 'json' };

const groupName = /^(?:conformance|operations|denials|resilience|invalid-output)-[A-Za-z0-9]{6}$/;
const fileName = /^(?:conformance-report\.json|[a-f0-9-]{36}\.(?:receipt\.json|data))$/;

export function safeDirectory(path) {
  const full = resolve(path);
  const base = parse(full).root;
  let directory = base;
  for (const part of full.slice(base.length).split(sep).filter(Boolean)) {
    directory = join(directory, part);
    if (!lstatSync(directory).isDirectory()) throw new Error('UNSAFE_DIRECTORY');
  }
  return full;
}

function boundedEntries(path, max) {
  const entries = readdirSync(path);
  if (entries.length > max) throw new Error('INPUT_LIMIT');
  return entries.sort();
}

function readFile(path) {
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > policy.limits.fileBytes) throw new Error('UNSAFE_FILE');
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const opened = fstatSync(fd);
    if (opened.ino !== stat.ino || opened.dev !== stat.dev || !opened.isFile()) throw new Error('FILE_CHANGED');
    const bytes = Buffer.alloc(stat.size + 1);
    let size = 0;
    while (size < bytes.length) {
      const count = readSync(fd, bytes, size, bytes.length - size, size);
      if (!count) break;
      size += count;
    }
    if (size !== stat.size || fstatSync(fd).mtimeMs !== stat.mtimeMs) throw new Error('FILE_CHANGED');
    return bytes.subarray(0, size);
  } finally {
    closeSync(fd);
  }
}

export function decode(bytes) {
  return parseJson(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}

export function readPlatform(root, scope, platform) {
  const source = `lab-foundation-${platform}-${scope.runId}-${scope.attempt}`;
  const files = new Map();
  try {
    const directory = safeDirectory(join(root, source));
    for (const group of boundedEntries(directory, policy.limits.dirsPerPlatform)) {
      if (!groupName.test(group)) throw new Error('UNEXPECTED_DIRECTORY');
      const path = safeDirectory(join(directory, group));
      for (const file of boundedEntries(path, policy.limits.filesPerPlatform)) {
        if (!fileName.test(file) || files.size >= policy.limits.filesPerPlatform) throw new Error('UNEXPECTED_FILE_OR_LIMIT');
        files.set(`${group}/${file}`, readFile(join(path, file)));
      }
    }
    return { source, files };
  } catch (error) {
    const code = ['ENOENT', 'EACCES'].includes(error.code) ? error.code : 'EVIDENCE_UNREADABLE';
    return { source, files, error: code };
  }
}
