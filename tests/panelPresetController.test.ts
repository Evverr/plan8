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
  it('keeps window zoom on startup without rewriting an explicitly selected preset', () => {
    const { runtime, storage, controller } = setup();
    runtime.value.settings = { zoomWithKey: false, dark: true };
    controller.requestSave('Old');
    const saved = storage.getItem(PANEL_PRESETS_KEY);
    const reopened = createPanelPresetController({ runtime, storage, createId: () => 'new', startupZoom: true });
    expect(runtime.value.settings).toMatchObject({ dark: true, zoomWithKey: true });
    expect(storage.getItem(PANEL_PRESETS_KEY)).toBe(saved);
    reopened.apply('user-1');
    expect(runtime.value.settings?.zoomWithKey).toBe(false);
  });

  it('starts with Advanced active on the first launch', () => {
    const { controller } = setup();
    expect(controller.state().activeId).toBe('advanced');
    expect(controller.state().presets.map((preset) => preset.name)).toEqual(['Базовый', 'Компактный']);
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

  it.each([BASIC_PRESET, ADVANCED_PRESET])('checks $id only while all included settings match', preset => {
    const { controller, runtime, storage } = setup();
    controller.apply(preset.id);
    expect(runtime.capture()).toEqual(preset.snapshot);
    expect(controller.state().activeId).toBe(preset.id);
    runtime.value.size = 'm';
    runtime.emitManualChange();
    expect(controller.state().activeId).toBeNull();
    expect(controller.state().lastId).toBe(preset.id);
    expect(controller.updateCurrent()).toBe(false);
    runtime.value.glass = !preset.snapshot.glass;
    runtime.value.size = preset.snapshot.size;
    runtime.emitManualChange();
    expect(controller.state().activeId).toBeNull();
    const restored = setup(runtime, storage).controller;
    expect(restored.state().activeId).toBeNull();
    runtime.value.glass = preset.snapshot.glass;
    runtime.emitManualChange();
    expect(restored.state().activeId).toBe(preset.id);
    expect(runtime.applyCount).toBe(1);
  });

  it('remembers the last selection, not creation order, across upgrades without resetting manual edits', () => {
    const { runtime, controller, storage } = setup();
    controller.requestSave('Первый');
    controller.requestSave('Второй');
    controller.apply('user-1');
    runtime.value.size = 'l';
    runtime.emitManualChange();
    const saved = JSON.parse(storage.getItem(PANEL_PRESETS_KEY)!);
    expect(saved.lastId).toBe('user-1');
    const next = setup(new FakeRuntime(runtime.value), storage);
    expect(next.runtime.applyCount).toBe(0);
    expect(next.controller.state().lastId).toBe('user-1');
    expect(next.controller.state().modifiedId).toBe('user-1');
    next.controller.delete('user-1');
    expect(setup(runtime, storage).controller.state().lastId).toBeNull();
  });

  it('reads older edited ids and only restores a missing check from a unique match', () => {
    const { runtime, controller, storage } = setup();
    controller.requestSave('Копия');
    controller.requestSave('Другая');
    const old = JSON.parse(storage.getItem(PANEL_PRESETS_KEY)!);
    old.activeId = null;
    delete old.lastId;
    const read = () => {
      storage.setItem(PANEL_PRESETS_KEY, JSON.stringify(old));
      return setup(runtime, storage).controller.state().lastId;
    };
    expect(read()).toBeNull();
    old.custom[0].snapshot.size = 'l';
    expect(read()).toBe('user-2');
    old.modifiedId = 'user-1';
    expect(read()).toBe('user-1');
  });

  it('updates only the modified personal preset in place and detects a reversion', () => {
    const { controller, runtime, storage } = setup();
    controller.requestSave('Первый');
    controller.requestSave('Второй');
    controller.apply('user-1');
    runtime.emitManualChange();
    expect(controller.state().modifiedId).toBeUndefined();
    runtime.value.size = 'l';
    runtime.emitManualChange();
    expect(controller.state().modifiedId).toBe('user-1');
    runtime.value.size = 's';
    runtime.emitManualChange();
    expect(controller.state().modifiedId).toBeUndefined();
    expect(controller.state().activeId).toBe('user-1');
    runtime.value.settings!.darkPanels = true;
    runtime.emitManualChange();
    const next = setup(runtime, storage).controller;
    expect(next.state().modifiedId).toBe('user-1');
    expect(next.updateCurrent()).toBe(true);
    expect(next.updateCurrent()).toBe(false);
    const saved = setup(new FakeRuntime(), storage).controller.state();
    expect(saved.activeId).toBe('user-1');
    expect(saved.presets.slice(2).map(p => [p.name, p.snapshot.settings!.darkPanels])).toEqual([
      ['Первый', true], ['Второй', false],
    ]);
  });

  it('never updates built-ins, removed presets or a previous preset after switching', () => {
    const { controller, runtime } = setup();
    controller.requestSave('Первый');
    runtime.value.size = 'm';
    runtime.emitManualChange();
    controller.delete('user-1');
    expect(controller.updateCurrent()).toBe(false);
    controller.requestSave('Второй');
    runtime.value.docked = !runtime.value.docked;
    runtime.emitManualChange();
    for (const id of ['basic', 'advanced']) {
      controller.apply(id);
      runtime.value.glass = !runtime.value.glass;
      runtime.emitManualChange();
      expect(controller.state().modifiedId).toBeUndefined();
      expect(controller.updateCurrent()).toBe(false);
    }
  });

  it('deletes a custom preset without changing the current layout', () => {
    const { controller, runtime } = setup();
    const saved = controller.requestSave('Работа');
    if (saved.kind !== 'saved') throw new Error('expected saved');
    const before = runtime.capture();

    controller.delete(saved.id);

    expect(controller.state().presets.map((preset) => preset.name)).toEqual(['Базовый', 'Компактный']);
    expect(controller.state().activeId).toBeNull();
    expect(runtime.capture()).toEqual(before);
  });

  it('resets to Advanced without removing user presets', () => {
    const { controller, runtime } = setup(new FakeRuntime(BASIC_PRESET.snapshot));
    controller.requestSave('Работа');

    controller.apply('advanced');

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
