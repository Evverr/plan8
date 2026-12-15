import { applyDrawing, captureDrawing, type DrawingSettings } from '../../editor/drawingSettings';
import { darkThemeOn, setDarkTheme } from '../../labs/theme';
import { darkPanelsOn, setDarkPanels } from '../../labs/darkPanels';
import { zoomsWithKey, setZoomsWithKey } from '../../labs/wheelZoom';
import { SETTINGS_LABS, labOn, setLabs } from '../../labs/labs';
import { glassOn, setGlass } from '../../labs/glass';
import { commentsHidden, setCommentsHidden } from '../../labs/commentVisibility';
import { rightPanelOn, setRightPanel } from '../../labs/rightPanel';
import { applyPanelOrders, panelOrders } from '../sortable';
import { panelsDocked, setPanelsDocked } from './dock';
import { panelSizeNow, setPanelSize } from './size';
import { applyPanelNumbers, panelNumbers } from './store';
import { ADVANCED_PRESET, PANEL_PRESET_VERSION, type PanelSnapshot, type RailLayout } from './presetModel';
import { subscribePanelManualChange, type ChangeOptions } from './signals';
import { railLayoutNow, setRailLayout } from './railLayout';

export interface PanelStateAdapters {
  size(): PanelSnapshot['size'];
  setSize(value: PanelSnapshot['size'], options?: ChangeOptions): void;
  glass(): boolean;
  setGlass(value: boolean, options?: ChangeOptions): void;
  docked(): boolean;
  setDocked(value: boolean, options?: ChangeOptions): void;
  rightPanel(): boolean;
  setRightPanel(value: boolean, options?: ChangeOptions): void;
  drawing(): DrawingSettings | undefined;
  setDrawing(value: DrawingSettings, options: ChangeOptions): void;
  settings(): PanelSnapshot['settings'];
  setSettings(values: Record<string, boolean>, options: ChangeOptions): void;
  numbers(): Record<string, number | null>;
  setNumbers(value: Record<string, number | null>, options?: ChangeOptions): void;
  orders(): Record<string, string[]>;
  setOrders(value: Record<string, string[]>, options?: ChangeOptions): void;
  rails(): RailLayout;
  setRails(value: RailLayout, options?: ChangeOptions): void;
  subscribeManualChange(listener: () => void): () => void;
}

export interface PanelRuntime {
  capture(): PanelSnapshot;
  apply(snapshot: PanelSnapshot): void;
  reset(): void;
  subscribeManualChange(listener: () => void): () => void;
}

const cloneOrders = (orders: Record<string, string[]>): Record<string, string[]> =>
  Object.fromEntries(Object.entries(orders).map(([key, value]) => [key, [...value]]));
const cloneRails = (rails: RailLayout): RailLayout => ({ left: [...rails.left], right: [...rails.right] });

export function createPanelRuntime(adapters: PanelStateAdapters): PanelRuntime {
  return {
    capture: () => ({
      version: PANEL_PRESET_VERSION,
      size: adapters.size(),
      glass: adapters.glass(),
      docked: adapters.docked(),
      rightPanel: adapters.rightPanel(),
      settings: adapters.settings(),
      drawing: adapters.drawing(),
      numbers: { ...adapters.numbers() },
      orders: cloneOrders(adapters.orders()),
      rails: cloneRails(adapters.rails()),
    }),
    apply(snapshot) {
      const options = { source: 'preset' } as const;
      if (snapshot.settings) adapters.setSettings(snapshot.settings, options);
      if (snapshot.drawing) adapters.setDrawing(snapshot.drawing, options);
      // A hidden target rail must exist before its assigned items are restored.
      adapters.setRightPanel(snapshot.rightPanel, options);
      adapters.setSize(snapshot.size, options);
      adapters.setGlass(snapshot.glass, options);
      adapters.setDocked(snapshot.docked, options);
      adapters.setNumbers({ ...snapshot.numbers }, options);
      adapters.setOrders(cloneOrders(snapshot.orders), options);
      adapters.setRails(cloneRails(snapshot.rails), options);
    },
    reset() { this.apply(ADVANCED_PRESET.snapshot); },
    subscribeManualChange: adapters.subscribeManualChange,
  };
}

const productionAdapters: PanelStateAdapters = {
  size: panelSizeNow,
  setSize: setPanelSize,
  glass: glassOn,
  setGlass,
  docked: panelsDocked,
  setDocked: setPanelsDocked,
  rightPanel: rightPanelOn,
  setRightPanel,
  drawing: captureDrawing,
  setDrawing: applyDrawing,
  settings: () => ({
    dark: darkThemeOn(),
    darkPanels: darkPanelsOn(),
    zoomWithKey: zoomsWithKey(),
    hideComments: commentsHidden(),
    ...Object.fromEntries(SETTINGS_LABS.map(({ id }) => [id, labOn(id)])),
  }),
  setSettings(values, options) {
    if (typeof values.hideComments === 'boolean') setCommentsHidden(values.hideComments, options);
    if (typeof values.dark === 'boolean') setDarkTheme(values.dark, options);
    if (typeof values.darkPanels === 'boolean') setDarkPanels(values.darkPanels, options);
    if (typeof values.zoomWithKey === 'boolean') setZoomsWithKey(values.zoomWithKey, options);
    setLabs(SETTINGS_LABS.filter(({ id }) => typeof values[id] === 'boolean')
      .map(({ id }) => [id, values[id]]), options);
  },
  numbers: panelNumbers,
  setNumbers: applyPanelNumbers,
  orders: panelOrders,
  setOrders: applyPanelOrders,
  rails: railLayoutNow,
  setRails: setRailLayout,
  subscribeManualChange: subscribePanelManualChange,
};

export const panelRuntime = createPanelRuntime(productionAdapters);
