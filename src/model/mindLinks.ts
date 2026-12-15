import { branchColor, mindWay } from './mind';
import type { Item, Link, Side } from './types';

const PREFIX = 'mind-branch:';
export const mindLinkId = (child: string): string => PREFIX + child;
export const mindLinkChild = (id: string): string | undefined => id.startsWith(PREFIX) ? id.slice(PREFIX.length) : undefined;

export function mindLink(child: Item, parent: Item, get: (id: string) => Item | undefined, mindEdge?: number): Link {
  return { id: mindLinkId(child.id), from: parent.id, to: child.id, mind: child.id, mindStart: true,
    mindVirtual: true, mindEdge, heads: 'none', color: child.mindLineHex ?? branchColor(child, get), lo: child.mindLineOpacity };
}

export function mindLinkSides(parent: Item, child: Item): [Side, Side] {
  switch (mindWay(child, parent)) {
    case 'left': return ['left', 'right'];
    case 'up': return ['top', 'bottom'];
    case 'down': return ['bottom', 'top'];
    default: return ['right', 'left'];
  }
}

/** Read one complete path from parent to child, including when concurrent insertions race. */
export function mindPath(parts: Link[], child: string): Set<string> {
  const ordered = [...parts].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const from = new Map<string, Link[]>();
  for (const l of ordered) if (!l.mindStart) {
    const group = from.get(l.from) ?? [];
    group.push(l);
    from.set(l.from, group);
  }
  const pending = ordered.filter((l) => l.mindStart);
  const starts = new Set(pending.map((l) => l.from)), arrived = new Map<string, Link>();
  for (let i = 0; i < pending.length; i++) {
    const part = pending[i];
    if (starts.has(part.to) || arrived.has(part.to)) continue;
    arrived.set(part.to, part);
    if (part.to === child) {
      const ids = new Set<string>();
      for (let end: Link | undefined = part; end; end = arrived.get(end.from)) ids.add(end.id);
      return ids;
    }
    for (const next of from.get(part.to) ?? []) pending.push(next);
  }
  return new Set();
}

/** Text and objects between the parent and child on an edited branch. */
export function mindJoints(links: Link[], children: ReadonlySet<string>): Set<string> {
  const joints = new Set<string>();
  for (const l of links) {
    if (!l.mind || !children.has(l.mind)) continue;
    for (const a of l.inserts ?? []) joints.add(a.id);
    if (!l.mindStart) joints.add(l.from);
    if (l.to !== l.mind) joints.add(l.to);
  }
  return joints;
}
