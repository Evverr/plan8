import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import * as Y from 'yjs';
import { DeferredUpdates } from '../server/deferredUpdates';

const dirs: string[] = [];
function folder() {
  const dir = mkdtempSync(path.join(tmpdir(), 'plan-deferred-'));
  dirs.push(dir);
  return dir;
}
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

function split() {
  const doc = new Y.Doc(), edits: Uint8Array[] = [];
  doc.on('update', (u: Uint8Array) => edits.push(u));
  doc.getMap('items').set('first', 'one');
  doc.getMap('items').set('second', new Uint8Array(300_000));
  return edits;
}

describe('deferred board sync', () => {
  it('keeps an incomplete update off the wire and restores it after restart when its prefix arrives', () => {
    const [first, second] = split(), doc = new Y.Doc(), dir = folder();
    const queue = new DeferredUpdates(dir);
    doc.getMap('items').set('existing', 42);
    for (let i = 0; i < 3; i++) {
      Y.applyUpdate(doc, second);
      queue.reconcile(doc);
      expect(doc.store.pendingStructs).toBeNull();
      expect(queue.size).toBe(1);
    }
    const snapshot = Y.encodeStateAsUpdate(doc);
    expect(snapshot.byteLength).toBeLessThan(500);
    const restored = new Y.Doc();
    Y.applyUpdate(restored, snapshot);
    const after = new DeferredUpdates(dir);
    after.reconcile(restored);
    expect(after.size).toBe(1);
    expect(restored.getMap('items').get('existing')).toBe(42);
    Y.applyUpdate(restored, first);
    after.reconcile(restored);
    expect(restored.getMap('items').get('second')).toHaveLength(300_000);
    expect(new DeferredUpdates(dir).size).toBe(1); // Keep recovery data until a durable save.
    after.saved();
    expect(new DeferredUpdates(dir).size).toBe(0);
  });

  it('keeps thousands of compact width changes out of handshakes until their first update arrives', () => {
    const source = new Y.Doc({ gc: false }), doc = new Y.Doc();
    const label = source.getMap('label'), queue = new DeferredUpdates(folder());
    label.set('w', 100);
    const first = Y.encodeStateAsUpdate(source), before = Y.encodeStateVector(source);
    for (let i = 0; i < 5000; i++) label.set('w', i % 2 ? 146 : 84);
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(source, before));
    queue.reconcile(doc);
    expect(queue.size).toBe(1);
    expect(doc.store.pendingStructs).toBeNull();
    Y.applyUpdate(doc, first);
    queue.reconcile(doc);
    expect(queue.size).toBe(0);
    expect(doc.getMap('label').get('w')).toBe(146);
  });

  it('leaves small gaps and large complete updates to normal Yjs sync', () => {
    const [first, second] = split(), doc = new Y.Doc(), source = new Y.Doc();
    const q = new DeferredUpdates(folder());
    Y.applyUpdate(doc, first);
    Y.applyUpdate(doc, second);
    source.getMap('a').set('x', 1);
    const before = Y.encodeStateVector(source);
    source.getMap('a').set('y', 2);
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(source, before));
    q.reconcile(doc);
    expect(doc.store.pendingStructs).toBeTruthy();
    expect(q.size).toBe(0);
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(source));
    expect(doc.getMap('a').get('y')).toBe(2);
    expect(doc.getMap('items').get('second')).toHaveLength(300_000);
  });
});
