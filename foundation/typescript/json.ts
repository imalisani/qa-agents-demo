import { createHash } from 'node:crypto';

export type Json = null | boolean | number | string | Json[] | JsonObject;
export type JsonObject = { [key: string]: Json };

export class JsonInputError extends Error {}

export function parseJson(raw: string): Json {
  if (Buffer.byteLength(raw, 'utf8') > 262144) throw new JsonInputError('SIZE');
  let value: Json;
  try {
    value = JSON.parse(raw) as Json;
  } catch {
    throw new JsonInputError('JSON');
  }
  const tokens = raw.match(/"(?:[^"\\]|\\.)*"|[{}[\]:]|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/gs) ?? [];
  const keys: (Set<string> | null)[] = [];
  for (const [index, token] of tokens.entries()) {
    if (token === '{' || token === '[') {
      keys.push(token === '{' ? new Set() : null);
      if (keys.length > 32) throw new JsonInputError('DEPTH');
    } else if (token === '}' || token === ']') {
      keys.pop();
    } else if (token.startsWith('"')) {
      const decoded = JSON.parse(token) as string;
      if (!decoded.isWellFormed()) throw new JsonInputError('UNICODE');
      const current = keys.at(-1);
      if (current && tokens[index + 1] === ':') {
        if (current.has(decoded)) throw new JsonInputError('DUPLICATE_KEY');
        current.add(decoded);
      }
    } else if (/^-?\d/.test(token) && (!/^-?\d+$/.test(token) || !Number.isSafeInteger(Number(token)))) {
      throw new JsonInputError('NUMBER');
    }
  }
  return value;
}

export function canonical(value: Json): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(
      key => JSON.stringify(key) + ':' + canonical(value[key]),
    ).join(',') + '}';
  }
  return JSON.stringify(value);
}

export function sha256(bytes: string | Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}
