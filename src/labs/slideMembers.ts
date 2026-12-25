import { mindJoints } from '../model/mindLinks';
import type { Item, Link } from '../model/types';

/** Use the same nested membership for slide navigation and painting on a mixed board. */
export function expandSlideMembers(groups: Iterable<Set<string>>, items: Item[], links: Link[],
  get: (id: string) => Item | undefined, deckId?: string) {
  const children = new Map<string, string[]>();
  for (const it of items) {
    const parent = it.host || it.parent || it.tie || it.inDoc || it.calendarOwner;
    if (!parent) continue;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent)!.push(it.id);
  }
  for (const group of groups) {
    // Set iteration includes newly discovered descendants and tolerates cyclic legacy data.
    for (const id of group) {
      for (const child of get(id)?.members ?? []) if (child !== deckId) group.add(child);
      for (const child of children.get(id) ?? []) if (child !== deckId) group.add(child);
    }
    for (const joint of mindJoints(links, group)) group.add(joint);
  }
}
