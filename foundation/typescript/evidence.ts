import { constants } from 'node:fs';
import { writeFile, lstat, open } from 'node:fs/promises';
import { join } from 'node:path';
import { validate, type ValidationContext } from './contracts.ts';
import { canonical, sha256, type JsonObject } from './json.ts';
import type { Artifact, EvidenceStore, IdGenerator, ReceiptWriter } from './ports.ts';

const fileId = /^[a-zA-Z0-9-]{1,80}(?![\s\S])/;
const maxArtifactBytes = 1048576;
const safeName = (id: string, suffix: string) => {
  if (!fileId.test(id)) throw new Error('EVIDENCE_ID');
  return id + suffix;
};

export class LocalEvidence implements EvidenceStore, ReceiptWriter {
  readonly #directory: string;
  readonly #ids: IdGenerator;
  readonly #identity = new Map<string, { digest: string; persisted: Promise<void> }>();
  readonly #invocations = new Map<string, string>();

  constructor(directory: string, ids: IdGenerator) {
    this.#directory = directory;
    this.#ids = ids;
  }

  async write(bytes: Buffer, mediaType: Artifact['mediaType']): Promise<Artifact> {
    if (bytes.length > maxArtifactBytes) throw new Error('EVIDENCE_SIZE');
    const id = this.#ids.next();
    await writeFile(join(this.#directory, safeName(id, '.data')), bytes, { flag: 'wx' });
    return { id, bytes: bytes.length, sha256: sha256(bytes), mediaType };
  }

  async verify(ref: Artifact): Promise<boolean> {
    try {
      if (!Number.isSafeInteger(ref.bytes) || ref.bytes < 0 || ref.bytes > maxArtifactBytes) return false;
      const path = join(this.#directory, safeName(ref.id, '.data'));
      const before = await lstat(path);
      if (!before.isFile() || before.size !== ref.bytes) return false;
      const noFollow = process.platform === 'win32' ? 0 : constants.O_NOFOLLOW | constants.O_NONBLOCK;
      const file = await open(path, constants.O_RDONLY | noFollow);
      try {
        const opened = await file.stat();
        if (!opened.isFile() || opened.dev !== before.dev || opened.ino !== before.ino ||
            opened.size !== ref.bytes) return false;
        const buffer = Buffer.alloc(ref.bytes + 1);
        let offset = 0;
        while (offset < buffer.length) {
          const { bytesRead } = await file.read(buffer, offset, buffer.length - offset, offset);
          if (bytesRead === 0) break;
          offset += bytesRead;
        }
        return offset === ref.bytes && sha256(buffer.subarray(0, offset)) === ref.sha256;
      } finally {
        await file.close();
      }
    } catch {
      return false;
    }
  }

  async record(receipt: JsonObject, context: ValidationContext): Promise<'WRITTEN' | 'DUPLICATE'> {
    const raw = canonical(receipt);
    const outcome = validate('execution-receipt', raw, context);
    if (outcome.code !== 'OK') throw new Error(outcome.code);
    for (const artifact of receipt.artifacts as Artifact[]) {
      if (!await this.verify(artifact)) throw new Error('ARTIFACT_INTEGRITY');
    }
    const id = String(receipt.receiptId);
    const invocation = String(receipt.invocationId);
    const digest = sha256(raw);
    const known = this.#identity.get(id);
    if (known !== undefined) {
      if (known.digest !== digest) throw new Error('RECEIPT_CONFLICT');
      await known.persisted;
      return 'DUPLICATE';
    }
    if (this.#invocations.has(invocation)) throw new Error('INVOCATION_CONFLICT');
    // Reserve both identities before the asynchronous write. This store is
    // single-process and per run, with exclusive create as a final safeguard.
    const persisted = writeFile(join(this.#directory, safeName(id, '.receipt.json')), raw + '\n', { flag: 'wx' });
    this.#identity.set(id, { digest, persisted });
    this.#invocations.set(invocation, id);
    try {
      await persisted;
    } catch (error) {
      this.#identity.delete(id);
      this.#invocations.delete(invocation);
      throw error;
    }
    return 'WRITTEN';
  }
}
