import { describe, expect, it } from 'vitest';
import { ADVANCED_PRESET, BASIC_PRESET, type PanelSnapshot } from '../src/ui/panels/presetModel';
import { createPanelPresetController, PANEL_PRESETS_KEY, type PresetStorage } from '../src/ui/panels/presets';
import type { PanelRuntime } from '../src/ui/panels/panelState';

const clone = <T>(value: T): T => structuredClone(value);

class MemoryStorage implements PresetStorage {
  values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

class FakeRuntime implements PanelRuntime {
  value: PanelSnapshot;
  applyCount = 0;
  private listeners = new Set<() => void>();

  constructor(snapshot = ADVANCED_PRESET.snapshot) { this.value = clone(snapshot); }
  capture = () => clone(this.value);
  apply = (snapshot: PanelSnapshot) => { this.applyCount++; this.value = clone(snapshot); };
  reset = () => this.apply(ADVANCED_PRESET.snapshot);
  subscribeManualChange = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  emitManualChange() { this.listeners.forEach((listener) => listener()); }
}

const setup = (runtime = new FakeRuntime(), storage: PresetStorage = new MemoryStorage()) => {
  let id = 0;
  return { runtime, storage, controller: createPanelPresetController({ runtime, storage, createId: () => `user-${++id}` }) };
};

describe('panel preset controller', () => {
  it('starts with Advanced active on the first launch', () => {
    const { controller } = setup();
    expect(controller.state().activeId).toBe('advanced');
    expect(controller.state().presets.map((preset) => preset.name)).toEqual(['Продвинутый', 'Базовый']);
  });

  it('keeps an existing customized layout as unsaved state on upgrade', () => {
    const runtime = new FakeRuntime();
    runtime.value.size = 'm';
    const { controller } = setup(runtime);
    expect(controller.state().activeId).toBeNull();
  });

  it('saves the current layout, activates it and persists it', () => {
    const { controller, runtime, storage } = setup();
    runtime.value.size = 'm';

    const result = controller.requestSave('  Работа  ');

    expect(result).toEqual({ kind: 'saved', id: 'user-1' });
    expect(controller.state().activeId).toBe('user-1');
    expect(controller.state().presets[2].name).toBe('Работа');
    expect(JSON.parse(storage.getItem(PANEL_PRESETS_KEY) ?? '{}').custom[0].snapshot.size).toBe('m');
  });

  it('requires confirmation before overwriting an existing name', () => {
    const { controller, runtime } = setup();
    controller.requestSave('Работа');
    runtime.value.size = 'l';

    expect(controller.requestSave('работа')).toEqual({ kind: 'overwrite-required', id: 'user-1' });
    expect(controller.state().presets[2].snapshot.size).toBe('s');

    controller.overwrite('user-1');
    expect(controller.state().presets[2].snapshot.size).toBe('l');
    expect(controller.state().activeId).toBe('user-1');
  });

  it('applies immediately and removes the active marker after a manual change', () => {
    const { controller, runtime } = setup();

    controller.apply('basic');
    expect(runtime.capture()).toEqual(BASIC_PRESET.snapshot);
    expect(runtime.applyCount).toBe(1);
    expect(controller.state().activeId).toBe('basic');

    runtime.emitManualChange();
    expect(controller.state().activeId).toBeNull();
  });

  it('deletes a custom preset without changing the current layout', () => {
    const { controller, runtime } = setup();
    const saved = controller.requestSave('Работа');
    if (saved.kind !== 'saved') throw new Error('expected saved');
    const before = runtime.capture();

    controller.delete(saved.id);

    expect(controller.state().presets.map((preset) => preset.name)).toEqual(['Продвинутый', 'Базовый']);
    expect(controller.state().activeId).toBeNull();
    expect(runtime.capture()).toEqual(before);
  });

  it('resets to Advanced without removing user presets', () => {
    const { controller, runtime } = setup(new FakeRuntime(BASIC_PRESET.snapshot));
    controller.requestSave('Работа');

    controller.resetToAdvanced();

    expect(runtime.capture()).toEqual(ADVANCED_PRESET.snapshot);
    expect(controller.state().activeId).toBe('advanced');
    expect(controller.state().presets.map((preset) => preset.name)).toContain('Работа');
  });

  it('keeps working for this session when storage is unavailable', () => {
    const storage: PresetStorage = {
      getItem() { throw new Error('blocked'); },
      setItem() { throw new Error('blocked'); },
    };
    const { controller } = setup(new FakeRuntime(), storage);
    expect(controller.requestSave('Локальный')).toEqual({ kind: 'saved', id: 'user-1' });
    expect(controller.state().presets.map((preset) => preset.name)).toContain('Локальный');
  });

  it('restores an active saved snapshot in a new session', () => {
    const storage = new MemoryStorage(), firstRuntime = new FakeRuntime();
    const first = setup(firstRuntime, storage);
    firstRuntime.value.size = 'm';
    first.controller.requestSave('Работа');
    expect(firstRuntime.applyCount).toBe(1);

    const nextRuntime = new FakeRuntime(BASIC_PRESET.snapshot);
    const next = setup(nextRuntime, storage);
    expect(next.controller.state().activeId).toBe('user-1');
    expect(nextRuntime.capture().size).toBe('m');
  });
});
