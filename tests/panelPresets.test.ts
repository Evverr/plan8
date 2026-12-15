import { DEFAULT_PENS } from '../src/editor/tools';
import { SETTINGS_LABS } from '../src/labs/labs';
import { describe, expect, it } from 'vitest';
import {
  ADVANCED_PRESET,
  BASIC_PRESET,
  isReservedPresetName,
  normalizePanelSnapshot,
  overwritePreset,
  parsePanelPresetFile,
  removePreset,
  requestPresetSave,
  type PanelPresetFile,
} from '../src/ui/panels/presetModel';
import { DEFAULT_LEFT_RAIL, DEFAULT_RIGHT_RAIL, PANEL_NUMBER_KEYS, PANEL_ORDER_DEFAULTS } from '../src/ui/panels/catalog';

describe('panel preset model', () => {
  it('round-trips drawing slots independently and skips corrupt or absent drawing settings', () => {
    const pens = structuredClone(DEFAULT_PENS);
    pens.scaleWithZoom = true;
    pens.pen.presets[0] = { color: '#c5f5f3', explicitColor: true, size: 0.4, smoothing: 0, op: 0 };
    pens.marker.active = 2;
    const drawing = { pens, eraser: { size: 45, whole: true } };
    const saved = normalizePanelSnapshot({ drawing });
    const copy = normalizePanelSnapshot(JSON.parse(JSON.stringify(saved)));
    expect(copy.drawing).toEqual(drawing);
    pens.marker.active = 99;
    expect(saved.drawing?.pens.marker.active).toBe(2);
    expect(normalizePanelSnapshot({ drawing }).drawing).toBeUndefined();
    expect(normalizePanelSnapshot({}).drawing).toBeUndefined();
  });

  it('defines stable first-launch and basic layouts', () => {
    expect(ADVANCED_PRESET).toMatchObject({ id: 'advanced', name: 'Компактный' });
    expect(ADVANCED_PRESET.snapshot).toMatchObject({ size: 's', glass: true, docked: true, rightPanel: true });
    expect(BASIC_PRESET).toMatchObject({ id: 'basic', name: 'Базовый' });
    expect(BASIC_PRESET.snapshot).toMatchObject({ size: 'l', glass: false, docked: false, rightPanel: false });
    expect(BASIC_PRESET.snapshot.numbers).toEqual({ ...ADVANCED_PRESET.snapshot.numbers, 'planx-topbar-priority': 1 });
    expect(BASIC_PRESET.snapshot.orders).toEqual(ADVANCED_PRESET.snapshot.orders);
    expect(BASIC_PRESET.snapshot.rails).toEqual(ADVANCED_PRESET.snapshot.rails);
    expect(PANEL_NUMBER_KEYS.every((key) => ADVANCED_PRESET.snapshot.numbers[key] === null)).toBe(true);
    expect(Object.keys(ADVANCED_PRESET.snapshot.orders).sort()).toEqual(Object.keys(PANEL_ORDER_DEFAULTS).sort());
    expect(ADVANCED_PRESET.snapshot.rails).toEqual({ left: [...DEFAULT_LEFT_RAIL], right: [...DEFAULT_RIGHT_RAIL] });
  });

  it('includes the theme and every settings switch in both built-ins', () => {
    for (const { snapshot } of [BASIC_PRESET, ADVANCED_PRESET]) {
      for (const key of ['dark', 'darkPanels', 'zoomWithKey', ...SETTINGS_LABS.map(l => l.id)]) {
        expect(typeof snapshot.settings?.[key], key).toBe('boolean');
      }
    }
  });

  it('keeps both switch states on save, overwrite and reload, without inventing old settings', () => {
    const old = normalizePanelSnapshot(null);
    expect(normalizePanelSnapshot(old).settings).toBeUndefined();
    const saved = requestPresetSave(parsePanelPresetFile(null), 'Работа', {
      ...old, settings: { dark: true, follow: false },
    }, 'mine');
    if (saved.kind !== 'created') throw new Error('save failed');
    expect(saved.preset.snapshot.settings).toEqual({ dark: true, follow: false });
    const next = overwritePreset(saved.file, 'mine', { ...old, settings: { dark: false, follow: true } });
    expect(parsePanelPresetFile(JSON.parse(JSON.stringify(next))).custom[0].snapshot.settings)
      .toEqual({ dark: false, follow: true });
    expect(normalizePanelSnapshot({ settings: { dark: 'false', follow: true } }).settings).toEqual({ follow: true });
  });

  it('normalizes malformed snapshots without losing valid known values', () => {
    const normalized = normalizePanelSnapshot({
      version: 99,
      size: 'm',
      glass: false,
      docked: 'yes',
      rightPanel: false,
      numbers: { 'planx-topbar-x': 42, unknown: 3, 'planx-zoom-w': Number.NaN },
      orders: { 'planx-order-zoom': ['zoom-in', 'zoom-in', 'missing'] },
      rails: { left: ['text', 'text', 'missing'], right: ['search', 'text'] },
    });

    expect(normalized.version).toBe(1);
    expect(normalized.size).toBe('m');
    expect(normalized.glass).toBe(false);
    expect(normalized.docked).toBe(true);
    expect(normalized.rightPanel).toBe(false);
    expect(normalized.numbers['planx-topbar-x']).toBe(42);
    expect(normalized.numbers['planx-zoom-w']).toBeNull();
    expect(normalized.numbers).not.toHaveProperty('unknown');
    expect(normalized.orders['planx-order-zoom'][0]).toBe('zoom-in');
    expect(new Set(normalized.orders['planx-order-zoom']).size).toBe(normalized.orders['planx-order-zoom'].length);
    expect(normalized.rails.left.filter((id) => id === 'text')).toHaveLength(1);
    expect(normalized.rails.right).not.toContain('text');
    expect(normalized.rails.left).not.toContain('missing');
  });

  it('falls back to an empty custom catalog with Advanced active', () => {
    expect(parsePanelPresetFile(null)).toEqual({ version: 1, activeId: 'advanced', custom: [] });
    expect(parsePanelPresetFile({ version: 1, activeId: 4, custom: 'bad' })).toEqual({ version: 1, activeId: 'advanced', custom: [] });
  });

  it('reserves built-in names after trimming and case folding', () => {
    expect(isReservedPresetName(' Компактный ')).toBe(true);
    expect(isReservedPresetName('бАзОвЫй')).toBe(true);
    expect(isReservedPresetName('Мой')).toBe(false);
  });

  it('creates a trimmed preset and requests confirmation for a duplicate name', () => {
    const empty: PanelPresetFile = { version: 1, activeId: 'advanced', custom: [] };
    const created = requestPresetSave(empty, '  Работа  ', ADVANCED_PRESET.snapshot, 'user-1');
    expect(created.kind).toBe('created');
    if (created.kind !== 'created') throw new Error('expected a created preset');
    expect(created.preset).toMatchObject({ id: 'user-1', name: 'Работа' });
    expect(created.file.activeId).toBe('user-1');

    const duplicate = requestPresetSave(created.file, 'работа', BASIC_PRESET.snapshot, 'user-2');
    expect(duplicate).toEqual({ kind: 'overwrite-required', presetId: 'user-1' });
    expect(requestPresetSave(created.file, '   ', BASIC_PRESET.snapshot, 'user-2')).toEqual({ kind: 'empty' });
    expect(requestPresetSave(created.file, 'Базовый', BASIC_PRESET.snapshot, 'user-2')).toEqual({ kind: 'reserved' });
    expect(requestPresetSave(created.file, 'x'.repeat(31), BASIC_PRESET.snapshot, 'user-2')).toEqual({ kind: 'too-long' });
  });

  it('overwrites in place and clears the active marker when that preset is deleted', () => {
    const first = requestPresetSave({ version: 1, activeId: 'advanced', custom: [] }, 'Работа', ADVANCED_PRESET.snapshot, 'user-1');
    if (first.kind !== 'created') throw new Error('expected a created preset');
    const overwritten = overwritePreset(first.file, 'user-1', BASIC_PRESET.snapshot);
    expect(overwritten.custom).toHaveLength(1);
    expect(overwritten.custom[0].snapshot.size).toBe('l');
    expect(overwritten.activeId).toBe('user-1');
    expect(removePreset(overwritten, 'user-1')).toEqual({ version: 1, activeId: null, custom: [] });
  });
});
