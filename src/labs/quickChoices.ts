import { normalizeSearch } from './search';

export interface QuickChoice {
  label: string;
  aliases?: string[];
}

/** Match the displayed name first. Show the matching alias too, so the highlight is never hidden. */
export function quickMatches<T extends QuickChoice>(choices: T[], query: string) {
  const q = normalizeSearch(query.trim());
  if (!q) return [];
  return choices.flatMap(choice => {
    for (const [i, text] of [choice.label, ...choice.aliases ?? []].entries()) {
      const normalized = normalizeSearch(text);
      const at = normalized.indexOf(q);
      if (at < 0) continue;
      const rank = (i ? 3 : 0) + (normalized === q ? 0 : at === 0 ? 1 : 2);
      return [{ choice, rank, before: text.slice(0, at), match: text.slice(at, at + q.length),
        after: text.slice(at + q.length) + (i ? ' · ' + choice.label : '') }];
    }
    return [];
  }).sort((a, b) => a.rank - b.rank);
}
