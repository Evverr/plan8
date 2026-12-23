import type { Board } from '../model/board';
import { mindWay } from '../model/mind';
import { mindLink, mindLinkId } from '../model/mindLinks';
import type { Item, Link } from '../model/types';

// Only appearance travels to a new branch. Bends, attachments and labels belong to the old line.
function appearance({ color, style, elbowRadius, lw, scaleWithZoom, lo, heads, startTip, endTip, tipScale, dash, dashLength, dashGap, noGaps }: Link) {
  return { color, style, elbowRadius: style === 'elbow' ? elbowRadius : undefined, lw, scaleWithZoom, lo: lo === 1 ? undefined : lo, heads, startTip, endTip,
    tipScale: tipScale === 100 ? undefined : tipScale, dash: dash || undefined, dashLength: dash ? dashLength : undefined, dashGap: dash ? dashGap : undefined,
    noGaps: noGaps || undefined };
}

export function matchingMindLine(board: Board, parent: Item, node: Item): Link | undefined {
  const way = mindWay(node, parent);
  const siblings = board.list().filter(it => it.type === 'mind' && it.parent === parent.id && it.id !== node.id && mindWay(it, parent) === way);
  if (!siblings.length) return;
  const ids = new Set(siblings.map(it => it.id));
  const lines: Link[] = [];
  // A stored line may only have been reshaped. Its computed colour alone isn't a manual choice.
  const parts = new Set<string>();
  for (const link of board.linkList()) {
    if (!link.mind || !ids.has(link.mind)) continue;
    if (!board.links.get(link.id)?.has('color')) return;
    lines.push(link);
    parts.add(link.mind);
  }
  for (const it of siblings) {
    if (parts.has(it.id)) continue;
    // Older boards kept the colour on the node itself.
    if (!it.mindLineHex) return;
    lines.push(mindLink(it, parent, id => board.get(id)));
  }
  const common = appearance(lines[0]);
  const keys = Object.keys(common) as (keyof typeof common)[];
  for (const line of lines.slice(1)) {
    const look = appearance(line);
    if (keys.some(key => look[key] !== common[key])) return;
  }
  return { ...common, id: mindLinkId(node.id), from: parent.id, to: node.id, mind: node.id, mindStart: true };
}
