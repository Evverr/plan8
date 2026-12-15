import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PENS } from '../src/editor/tools';
import { ADVANCED_PRESET, BASIC_PRESET, type PanelSnapshot, type RailLayout } from '../src/ui/panels/presetModel';
import { createPanelRuntime, type PanelStateAdapters } from '../src/ui/panels/panelState';
import type { ChangeOptions } from '../src/ui/panels/signals';

const copy = (snapshot: PanelSnapshot): PanelSnapshot => structuredClone(snapshot);

class FakeAdapters implements PanelStateAdapters {
  value: PanelSnapshot;
  private listeners = new Set<() => void>();

  constructor(snapshot: PanelSnapshot) { this.value = copy(snapshot); }

  size = () => this.value.size;
  setSize = (value: PanelSnapshot['size'], options?: ChangeOptions) => { this.value.size = value; this.changed(options); };
  glass = () => this.value.glass;
  setGlass = (value: boolean, options?: ChangeOptions) => { this.value.glass = value; this.changed(options); };
  docked = () => this.value.docked;
  setDocked = (value: boolean, options?: ChangeOptions) => { this.value.docked = value; this.changed(options); };
  rightPanel = () => this.value.rightPanel;
  setRightPanel = (value: boolean, options?: ChangeOptions) => { this.value.rightPanel = value; this.changed(options); };
  drawing = () => this.value.drawing;
  setDrawing = (value: PanelSnapshot['drawing'], options: ChangeOptions) => { this.value.drawing = value; this.changed(options); };
  settings = () => this.value.settings;
  setSettings = (values: Record<string, boolean>, options: ChangeOptions) => { this.value.settings = { ...values }; this.changed(options); };
  numbers = () => ({ ...this.value.numbers });
  setNumbers = (value: Record<string, number | null>, options?: ChangeOptions) => { this.value.numbers = { ...value }; this.changed(options); };
  orders = () => structuredClone(this.value.orders);
  setOrders = (value: Record<string, string[]>, options?: ChangeOptions) => { this.value.orders = structuredClone(value); this.changed(options); };
  rails = (): RailLayout => structuredClone(this.value.rails);
  setRails = (value: RailLayout, options?: ChangeOptions) => { this.value.rails = structuredClone(value); this.changed(options); };
  subscribeManualChange = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };

  private changed(options?: ChangeOptions) {
    if (options?.source !== 'preset') this.listeners.forEach((listener) => listener());
  }
}

describe('panel runtime', () => {
  it('captures the complete current panel state', () => {
    const expected = copy(ADVANCED_PRESET.snapshot);
    expected.numbers['planx-topbar-x'] = 37;
    expected.orders['planx-order-zoom'] = ['zoom-in', 'zoom-out', 'zoom'];
    const runtime = createPanelRuntime(new FakeAdapters(expected));

    expect(runtime.capture()).toEqual(expected);
  });

  it('applies a snapshot atomically without reporting a manual change', () => {
    const adapters = new FakeAdapters(ADVANCED_PRESET.snapshot);
    const runtime = createPanelRuntime(adapters);
    const manual = vi.fn();
    runtime.subscribeManualChange(manual);
    const next = copy(BASIC_PRESET.snapshot);
    next.numbers['planx-tools-top'] = 91;
    next.orders['planx-order-top2'] = ['logo', 'title', 'menu'];

    runtime.apply(next);

    expect(runtime.capture()).toEqual(next);
    expect(manual).not.toHaveBeenCalled();
  });

  it('applies drawing settings silently and leaves them intact for layouts without them', () => {
    const runtime = createPanelRuntime(new FakeAdapters(ADVANCED_PRESET.snapshot));
    const manual = vi.fn();
    runtime.subscribeManualChange(manual);
    const drawing = { pens: DEFAULT_PENS, eraser: { size: 64, whole: true } };
    runtime.apply({ ...BASIC_PRESET.snapshot, drawing });
    expect(runtime.capture().drawing).toEqual(drawing);
    runtime.apply(ADVANCED_PRESET.snapshot);
    expect(runtime.capture().drawing).toEqual(drawing);
    expect(manual).not.toHaveBeenCalled();
  });

  it('reports a manual setting change exactly once', () => {
    const adapters = new FakeAdapters(ADVANCED_PRESET.snapshot);
    const runtime = createPanelRuntime(adapters);
    const manual = vi.fn();
    runtime.subscribeManualChange(manual);

    adapters.setSize('m', { source: 'manual' });

    expect(manual).toHaveBeenCalledTimes(1);
  });

  it('persists orders through the adapter even when no panel is mounted', () => {
    const adapters = new FakeAdapters(ADVANCED_PRESET.snapshot);
    const runtime = createPanelRuntime(adapters);
    const next = copy(ADVANCED_PRESET.snapshot);
    next.orders['planx-order-shapes'] = ['star', 'rect', 'ellipse'];

    runtime.apply(next);

    expect(adapters.orders()['planx-order-shapes']).toEqual(['star', 'rect', 'ellipse']);
  });

  it('resets to the Advanced layout', () => {
    const runtime = createPanelRuntime(new FakeAdapters(BASIC_PRESET.snapshot));
    runtime.reset();
    expect(runtime.capture()).toEqual(ADVANCED_PRESET.snapshot);
  });
});
