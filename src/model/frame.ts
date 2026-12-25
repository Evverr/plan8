import { angleOf, center, frameMemberIds, toLocal } from '../canvas/geometry';
import { FILLS, FRAME_DEFAULT_FILL, STROKE_COLORS, TEXT_COLORS, type Item } from './types';
import { boardTones, darkFrame, darkSwatch, type PreviewColor } from './boardColors';
import { isDark } from './color';

/**
 * A folded frame shows its title in a bar and hides its contents while still carrying them along.
 * `fold` keeps its unfolded size.
 */
export const FOLD_H = 72, FOLD_FS = 18, FOLD_PAD = 24, FOLD_ICON = 24, FOLD_RIGHT = 20, FOLD_TITLE_GAP = 20;
/** The widest a folded frame's title is shown, in board units. */
export const FOLD_TITLE_MAX = 320;

/** An ordinary frame's compact title plaque. Above 35% it sits over the frame; from 35% it moves
 * inside so the title does not take extra room while the board is zoomed out. */
export const FRAME_TITLE_H = 26, FRAME_TITLE_FS = 15, FRAME_TITLE_PAD = 8, FRAME_TITLE_GAP = 4, FRAME_TITLE_INSET = 2;
export const FRAME_TITLE_MIN_ZOOM = 0.1, FRAME_TITLE_INSIDE_ZOOM = 0.35;
export { FRAME_DEFAULT_FILL };
export const FRAME_DEFAULT_STROKE = '#647283';
export const FRAME_RADIUS = 8;
export const SLIDE_WHITE = '#FFFFFF';
export const SLIDE_PLAY_WIDTH = 22;

const channels = (color: string): number[] => color.startsWith('#')
  ? [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
  : (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);

const rgb = (color: string, change: (channel: number) => number): string =>
  `rgb(${channels(color).map((channel) => Math.round(change(channel))).join(', ')})`;

/** The light-grey swatch is the frame's special almost-white default. The dark-grey swatch keeps the
 * former default; the remaining colours still mix with 70% white or black. */
export function frameFillColor(color: string, dark: boolean, contrast = false): string {
  const tone = boardTones(dark).backgrounds;
  if (!contrast && FILLS[color]) {
    const light = FILLS[color];
    if (dark) {
      const tint = channels(light);
      const strength = darkFrame.scale * darkFrame.tint;
      return 'rgb(' + darkFrame.base.map((base, i) =>
        Math.round(base * darkFrame.scale + tint[i] * tone * strength)).join(', ') + ')';
    }
    return rgb(color === 'gray' ? FRAME_DEFAULT_FILL : light, v => 255 * 0.88 + v * 0.12);
  }
  if (color === 'gray') return dark ? darkFrame.gray : FRAME_DEFAULT_FILL;
  if (dark && color === 'graphite') return darkFrame.graphite;
  const base = color === 'graphite' ? FILLS.gray
    : color.startsWith('#') ? color : FILLS[color] ?? color;
  return rgb(base, (channel) => dark ? channel * tone * darkFrame.contrastTint * darkFrame.scale : channel * 0.3 + 255 * 0.7);
}

/** The plaque and automatic outline share a strong partner. Grey is the special default pair;
 * graphite deliberately receives the former grey pair. */
export function frameStrokeColor(color: string, dark: boolean): string {
  const base = color === 'gray' ? FRAME_DEFAULT_STROKE : color === 'graphite' ? STROKE_COLORS.gray
    : color.startsWith('#') ? color : STROKE_COLORS[color] ?? color;
  return dark ? rgb(base, channel => channel * boardTones(dark).accents) : base;
}

/** A coloured outline sets the plaque hue. The default grey outline should
 * not override a coloured fill when the two are edited separately. */
export function frameTitleKey(it: Pick<Item, 'color' | 'sc'>): string {
  const stroke = frameStrokeKey(it);
  return stroke === 'gray' && it.color && it.color !== 'none' ? it.color : stroke;
}

/** The upper row has a theme-aware, outlined title even while editing. */
type TitlePaint = Pick<Item, 'color' | 'sc' | 'frameContrast'>;
function lightFrameTitle(it: TitlePaint, dark: boolean) {
  const fill = it.color ?? 'gray';
  if (it.frameContrast || fill === 'none' || !FILLS[fill]) return null;
  const key = it.sc === 'none' ? fill : frameTitleKey(it);
  if (!FILLS[key]) return null;
  const tint = key === 'gray' ? '#DCE2E9' : FILLS[key];
  if (dark) {
    const base = channels(frameFillColor(key, dark));
    const accent = channels(frameStrokeColor(key, false));
    return {
      background: 'rgb(' + base.map((v, i) => Math.round(v * (1 - darkFrame.titleAccent) + accent[i] * darkFrame.titleAccent + darkFrame.titleLift)).join(', ') + ')',
      border: 'rgba(255, 255, 255, 0.15)',
    };
  }
  const amount = 0.48;
  return {
    background: rgb(tint, v => 255 * (1 - amount) + v * amount),
    border: 'rgba(0, 0, 0, 0.13)',
  };
}

/** Like mind nodes, choose ink before dimming a palette colour. Theme tokens
 * and tinted plaques already include their theme adjustment. */
export function frameTitlePaint(frame: TitlePaint & Pick<Item, 'slides'>, theme: { dark: boolean; line: string; ink: string; previewColor?: PreviewColor }) {
  // The presentation label belongs to the board, independent of the slide artwork.
  const it: TitlePaint = frame.slides?.length ? { color: 'gray', sc: 'gray' } : frame;
  const light = lightFrameTitle(it, theme.dark);
  const key = frameTitleKey(it);
  const themed = light?.background ?? (key === 'none' ? theme.line : key === 'ink' ? theme.ink : undefined);
  const base = themed ?? frameStrokeColor(key, false);
  const source = light ? FILLS[it.sc === 'none' ? it.color ?? 'gray' : key] : STROKE_COLORS[key];
  const trial = source && theme.previewColor?.('frameTitle', source);
  const text = isDark(trial || base, theme.dark) ? '#FFFFFF' : light ? '#000000' : TEXT_COLORS.graphite;
  const background = theme.dark && themed === undefined ? frameStrokeColor(key, true) : base;
  return { background: trial || background, text, border: light?.border };
}

/** One canvas unit divided by zoom is always one pixel on screen. */
export const frameStrokeWidth = (zoom: number): number => 1 / zoom;

/** Picking a frame fill pairs it with its outline. The special light-grey pair alone starts at 25%;
 * every other automatic pair starts at 30%. */
export const frameColorPatch = (color: string, contrast = false): Partial<Item> => color === 'none' ? { color, frameContrast: undefined, frameExactFill: undefined }
  : { color, frameContrast: contrast || undefined, frameExactFill: undefined, sc: color, so: color === 'gray' ? 0.25 : 0.3 };

/** Old frames without saved colours receive the new default outline too. An explicitly selected
 * outline without an opacity remains fully visible, as it was before. */
export const frameStrokeOpacity = (it: Pick<Item, 'color' | 'sc' | 'so'>): number =>
  it.so ?? (it.sc !== undefined ? 1 : (it.color ?? 'gray') === 'gray' ? 0.25 : 0.3);

type FramePaint = Pick<Item, 'color' | 'sc' | 'so' | 'slides'>;
export const frameStrokeKey = (it: FramePaint) => it.sc ?? it.color ?? 'gray';

/** Older frames derive their outline from the fill. Keep its current appearance
 * when the user edits just the fill, including when removing it entirely. */
export function frameFillPatch(it: FramePaint, color: string, contrast = false, exact = false): Partial<Item> {
  return {
    color, frameContrast: contrast || undefined, frameExactFill: (exact && color.startsWith('#')) || (it.slides && color === SLIDE_WHITE) || undefined,
    ...(it.sc === undefined && { sc: frameStrokeKey(it), so: frameStrokeOpacity(it) }),
  };
}

export function frameStrokePatch(it: FramePaint, sc: string): Partial<Item> {
  const show = sc !== 'none' && (frameStrokeKey(it) === 'none' || it.so === 0);
  return { sc, so: show ? 1 : frameStrokeOpacity(it) };
}

/** Fill indicators normally show the light row. A slide can use the strong swatch itself. */
export function frameFillKey(it: Pick<Item, 'slides' | 'color' | 'frameContrast'>): string {
  if (!it.slides?.length) return it.color ?? 'gray';
  const color = it.color ?? SLIDE_WHITE;
  return it.frameContrast ? STROKE_COLORS[color] || color : color;
}

/** Fill, outline and corner geometry shared by an ordinary frame's open and folded forms. `ink` is
 * left as a theme token for the renderer; `null` means that side is deliberately absent. */
export function frameAppearance(it: FramePaint & Pick<Item, 'frameContrast' | 'frameExactFill' | 'rad'>, dark: boolean, previewFill?: string): { fill: string | null; stroke: string | null; opacity: number; radius: number } {
  const sc = frameStrokeKey(it);
  const opacity = frameStrokeOpacity(it);
  const key = frameFillKey(it);
  return {
    fill: key === 'none' ? null : it.slides?.length ? (key.startsWith('#') ? key : FILLS[key] ?? SLIDE_WHITE) : previewFill
      ?? (dark && !it.frameContrast ? darkSwatch('frame', FILLS[it.color ?? 'gray'] ?? '') : undefined)
      ?? (!dark && it.frameExactFill && it.color?.startsWith('#') ? it.color : frameFillColor(it.color ?? 'gray', dark, it.frameContrast)),
    stroke: sc === 'none' ? null : sc === 'ink' ? 'ink' : frameStrokeColor(sc, dark),
    opacity: dark && sc !== 'gray' && opacity === 0.3 ? darkFrame.outline : opacity,
    radius: Math.max(0, it.rad ?? FRAME_RADIUS),
  };
}

/** Once inside, the title plaque keeps its screen size while board units grow against the zoom. */
export const frameTitleScale = (zoom: number): number => zoom <= FRAME_TITLE_INSIDE_ZOOM ? FRAME_TITLE_INSIDE_ZOOM / zoom : 1;
export const frameTitleVisible = (zoom: number): boolean => zoom >= FRAME_TITLE_MIN_ZOOM;
export const frameTitleMaxWidth = (it: Pick<Item, 'w'>, zoom: number): number => {
  if (zoom > FRAME_TITLE_INSIDE_ZOOM) return Infinity;
  const inset = FRAME_TITLE_INSET / zoom;
  return Math.max(0, it.w - inset * 2);
};

export function frameTitleBox(it: Pick<Item, 'x' | 'y' | 'w'>, textWidth: number, zoom: number): { x: number; y: number; w: number; h: number } {
  const inside = zoom <= FRAME_TITLE_INSIDE_ZOOM;
  const scale = frameTitleScale(zoom), inset = inside ? FRAME_TITLE_INSET / zoom : 0;
  const wanted = (textWidth + FRAME_TITLE_PAD * 2) * scale;
  return {
    x: it.x + inset,
    y: inside ? it.y + inset : it.y - FRAME_TITLE_H - FRAME_TITLE_GAP,
    w: Math.min(wanted, frameTitleMaxWidth(it, zoom)),
    h: FRAME_TITLE_H * scale,
  };
}

/** After ellipsis fitting, keep the same four screen pixels on both sides of the text without ever
 * growing beyond the room the frame made available. `textWidth` is measured at the drawn font size. */
export const fittedFrameTitleWidth = (textWidth: number, availableWidth: number, zoom: number): number =>
  Math.min(availableWidth, textWidth + FRAME_TITLE_PAD * 2 * frameTitleScale(zoom));

/** Special frames paint their own titles. Only a visible plaque can receive a click. */
export const hasFramePlaque = (it: Item): boolean => it.type === 'frame' && !!it.text && !it.hideFrameTitle
  && !it.fold && !it.comp && !it.inst && !it.tl && !it.kb;

/** The title being edited lives in the DOM. */
export function frontFrameTitles(items: Item[], editingId: string | null): Item[] {
  const hidden = new Set(items.filter((it) => it.hid).map((it) => it.id));
  return items.filter((it) => hasFramePlaque(it) && it.id !== editingId && !it.hid && !(it.host && hidden.has(it.host)));
}

// Membership follows the centre on drop. An item straddling the top edge can therefore
// belong to the frame while still covering its plaque. Compare in the frame's own axes.
function crossesTop(frame: Item, child: Item): boolean {
  if (!frame.rot && !child.rot) return child.y < frame.y;
  const angle = angleOf(child) - angleOf(frame);
  const halfHeight = (Math.abs(Math.sin(angle)) * child.w + Math.abs(Math.cos(angle)) * child.h) / 2;
  return toLocal(frame, center(child)).y - halfHeight < frame.y - 1e-6;
}

/** Insert each plaque just after the highest content below its top edge. */
export function frameTitleLayers(items: Item[], editingId: string | null): Map<number, Item[]> {
  const layers = new Map<number, Item[]>();
  const titles = frontFrameTitles(items, editingId);
  if (!titles.length) return layers;
  const byId = new Map(items.map((it, i) => [it.id, { it, i }]));
  const ends = new Map<string, number>();
  function end(id: string): number {
    const cached = ends.get(id);
    if (cached !== undefined) return cached;
    const entry = byId.get(id);
    if (!entry) return -1;
    const { it, i } = entry;
    if (it.hid || (it.host && byId.get(it.host)?.it.hid)) return -1;
    if (it.type !== 'frame' || it.fold) return i;
    ends.set(id, i); // Guard against cyclic membership in imported boards.
    let last = i;
    for (const child of frameMemberIds(it, items)) {
      const member = byId.get(child)?.it;
      if (member && !crossesTop(it, member)) last = Math.max(last, end(child));
    }
    ends.set(id, last);
    return last;
  }
  // When nested frames end together, paint the outer plaque last.
  for (const title of titles.reverse()) {
    const index = end(title.id) + 1;
    const batch = layers.get(index);
    if (batch) batch.push(title);
    else layers.set(index, [title]);
  }
  return layers;
}

export type FrameButton = 'peek';

/** A frame's buttons, each as the box its icon is drawn in (board units): on a folded one, a look at
 *  what it holds, at its right end; an unfolded one has none. On a timeline, the magnifier goes away
 *  once the bar is narrower than the room the icon and its right padding need. */
export function frameButtons(it: Item, onTimeline = false): Array<{ kind: FrameButton; icon: string; x: number; y: number; s: number }> {
  if (it.type !== 'frame' || !it.fold) return [];
  // (Its magnifier 10% bigger than the folded bar's icons, its right edge where theirs is.)
  const s = Math.round(FOLD_ICON * 1.1);
  if (onTimeline && it.w < FOLD_RIGHT + s) return [];
  return [{ kind: 'peek', icon: 'search', x: it.x + it.w - FOLD_RIGHT - s, y: it.y + (it.h - s) / 2, s }];
}

/** Room for a folded frame's title. On a timeline it ends before the magnifier; once the magnifier no
 *  longer fits, the title has already gone too. Elsewhere it keeps its usual maximum. */
export function foldedTitleWidth(it: Item, onTimeline = false): number {
  if (!onTimeline) return FOLD_TITLE_MAX;
  const peek = frameButtons(it, true)[0];
  return peek ? Math.max(0, peek.x - it.x - FOLD_TITLE_GAP - FOLD_PAD) : 0;
}
