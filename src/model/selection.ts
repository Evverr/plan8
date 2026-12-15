/** Every preview compares against pointer-down, even if a hit appears more than once. */
export function toggleHits(base: ReadonlySet<string> | undefined, hits: Iterable<string>): Set<string> {
  const next = new Set(base);
  for (const id of hits) {
    if (base?.has(id)) next.delete(id);
    else next.add(id);
  }
  return next;
}
