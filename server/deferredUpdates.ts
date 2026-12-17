import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as Y from 'yjs';

// Yjs normally buffers out-of-order edits briefly. A large orphaned tail,
// however, gets merged into every handshake and every subsequent gap.
// Keep that tail durably beside the board until a missing clock advances.
// A repeated width change can take just three bytes. Even a 96 KB tail
// makes Yjs decode and merge over 30,000 pending operations per edit.
const LARGE_GAP = 8 * 1024;
type Clocks = [number, number][];
interface RecordOnDisk { missing: Clocks; data: string }

export class DeferredUpdates {
  private waiting = new Map<string, Clocks>();
  private applied = new Set<string>();

  constructor(private readonly dir: string) {
    if (!fs.existsSync(dir)) return;
    for (const name of fs.readdirSync(dir)) {
      if (!/^[a-f0-9]{64}\.json$/.test(name)) continue;
      const file = path.join(dir, name);
      this.waiting.set(file, this.read(file).missing);
    }
  }

  get size() { return this.waiting.size; }

  private read(file: string): RecordOnDisk {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  }

  private defer(doc: Y.Doc) {
    const pending = doc.store.pendingStructs;
    if (!pending || pending.update.byteLength < LARGE_GAP || !pending.missing.size) return;
    const key = createHash('sha256').update(pending.update).digest('hex');
    const file = path.join(this.dir, key + '.json');
    if (!this.waiting.has(file)) {
      const missing = [...pending.missing];
      const record: RecordOnDisk = { missing, data: Buffer.from(pending.update).toString('base64') };
      fs.mkdirSync(this.dir, { recursive: true });
      fs.writeFileSync(file + '.tmp', JSON.stringify(record));
      fs.renameSync(file + '.tmp', file);
      this.waiting.set(file, missing);
    }
    this.applied.delete(file);
    // Only after the atomic write. Leave the separate Yjs delete set intact.
    doc.store.pendingStructs = null;
  }

  reconcile(doc: Y.Doc) {
    this.defer(doc);
    if (!this.waiting.size) return;
    // Each file gets at most one attempt per message. An applied prefix can
    // make another fragment ready, even when they arrived in reverse order.
    const remaining = new Map(this.waiting);
    while (remaining.size) {
      const state = Y.decodeStateVector(Y.encodeStateVector(doc));
      const ready = [...remaining].filter(([, missing]) => missing.some(([id, clock]) => (state.get(id) ?? 0) > clock));
      if (!ready.length) break;
      for (const [file] of ready) {
        remaining.delete(file);
        Y.applyUpdateV2(doc, Buffer.from(this.read(file).data, 'base64'), this);
        this.waiting.delete(file);
        this.applied.add(file);
        this.defer(doc);
      }
    }
  }

  // A crash before the board snapshot is replaced must leave the tail recoverable.
  saved() {
    for (const file of this.applied) fs.rmSync(file, { force: true });
    this.applied.clear();
  }
}
