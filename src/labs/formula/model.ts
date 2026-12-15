import type { Item } from '../../model/types';
import type { Rect } from '../../canvas/geometry';

export type Formula = NonNullable<Item['formula']>;
export const LIMIT = 2048;

export function cleanLatex(input: string) {
  const s = input.trim();
  for (const [start, end] of [['$$', '$$'], ['\\[', '\\]'], ['\\(', '\\)'], ['$', '$']]) {
    if (s.length >= start.length + end.length && s.startsWith(start) && s.endsWith(end))
      return s.slice(start.length, -end.length).trim();
  }
  return s;
}

// Only math. Reject layout escapes, links, custom definitions and excessive nesting before parsing.
export function safeLatex(s: string) {
  if (s.length > LIMIT || /\\(?:html\w*|href|url|class|style|css\w*|unicode|input|include\w*|require|def|gdef|let|newcommand|renewcommand|providecommand|csname|catcode|expandafter|verb|enclose|tooltip|texttip|mathtip)\b/i.test(s)) return false;
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (s[i] === '{' && ++depth > 32) return false;
    if (s[i] === '}' && --depth < 0) return false;
  }
  return depth === 0;
}

export function formulaBox(f: Formula, screen: Rect, occupied: Rect[], old?: Item): Rect {
  const k = old?.formula ? old.h / old.formula.height : Math.min(1, screen.w * .8 / f.width, screen.h * .7 / f.height);
  const w = f.width * k, h = f.height * k;
  if (old) return { x: old.x + (old.w - w) / 2, y: old.y + (old.h - h) / 2, w, h };
  const x = screen.x + (screen.w - w) / 2, y = screen.y + (screen.h - h) / 2;
  const gap = 16;
  // First try the centre, then the nearest free row in the visible viewport.
  const rows = [y, ...occupied.flatMap(r => [r.y + r.h + gap, r.y - gap - h])];
  const candidates = rows.filter(v => v >= screen.y && v + h <= screen.y + screen.h).sort((a,b) => Math.abs(a-y) - Math.abs(b-y));
  for (const top of candidates.slice(0, 100)) {
    if (!occupied.some(r => r.x < x+w+gap && r.x+r.w+gap > x && r.y < top+h+gap && r.y+r.h+gap > top))
      return { x, y: top, w, h };
  }
  return { x, y, w, h };
}
