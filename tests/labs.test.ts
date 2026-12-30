import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { findOnBoard, snippet } from '../src/labs/search';
import { addMinute, clockText, leftOf, pauseTimer, readTimer, resumeTimer, startTimer, stopTimer } from '../src/labs/timer';
import { defaultLabOn, labOn, SETTINGS_LABS } from '../src/labs/labs';
import { gridKind } from '../src/labs/boardGrid';
import type { Item } from '../src/model/types';

const item = (id: string, patch: Partial<Item>): Item => ({ id, type: 'sticky', x: 0, y: 0, w: 100, h: 100, z: 0, ...patch });

describe('accepted interface features', () => {
  it('keeps the Render restriction log out of public switches and presets', async () => {
    vi.stubGlobal('location', { hostname: 'plan-78i6.onrender.com' });
    try {
      vi.resetModules();
      const labs = await import('../src/labs/labs');
      expect(labs.ADMIN_LABS.map(l => l.id)).toEqual(['adminInsights','adminEvents']);
      expect(labs.labOn('adminInsights')).toBe(true);
      expect(labs.labOn('adminEvents')).toBe(true);
      for (const list of [labs.SETTINGS_LABS, labs.PRESET_LABS]) {
        expect(list.map(l => l.id)).not.toContain('adminEvents');
        expect(list.map(l => l.id)).not.toContain('adminInsights');
      }
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });

  it('keeps local browser sync out of settings and presets even on the test port', async () => {
    vi.stubEnv('PLAN_LOCAL_SHELF_PORT', '5191');
    vi.stubEnv('VITE_SYNC_URL', '');
    vi.stubGlobal('location', { protocol: 'http:', hostname: 'localhost', port: '5191' });
    try {
      vi.resetModules();
      const labs = await import('../src/labs/labs');
      expect(labs.sharedShelfOn()).toBe(true);
      for (const list of [labs.LABS, labs.SETTINGS_LABS, labs.PRESET_LABS]) {
        expect(list.map(lab => lab.id)).not.toContain('sharedShelf');
      }
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });

  it('keeps the solid selected tool enabled without showing a setting for it', () => {
    expect(labOn('solidTool')).toBe(true);
    expect(SETTINGS_LABS.some((lab) => lab.id === 'solidTool')).toBe(false);
  });

  it('keeps accepted document and object tools enabled without showing settings for them', () => {
    const accepted = [
      'docMargins', 'docTable', 'docDrop', 'objects', 'imageCrop', 'codeBlock',
      'boardGrid', 'zoomKeys', 'zoomLock', 'customize', 'contextMenu',
      'lineTips', 'softEraser', 'frameAround', 'lasso', 'penScale', 'shapeShadow', 'formula', 'tidy',
      'hideItem', 'taskLines', 'taskFull', 'mindLines', 'mindLeftAlignment', 'tlNewTask', 'docMd', 'docLinks',
      'todoList', 'calendar', 'csvImport', 'reactions', 'discussion', 'hsb', 'cylinder',
    ] as const;
    for (const id of accepted) {
      expect(labOn(id)).toBe(true);
      expect(SETTINGS_LABS.some((lab) => lab.id === id)).toBe(false);
    }
  });

  it('keeps the remaining workflow preferences configurable with their existing defaults', () => {
    const switches = new Set(SETTINGS_LABS.map(lab => lab.id));
    expect(switches.has('headerMore')).toBe(false);
    expect(labOn('headerMore')).toBe(false);
    const enabled = ['tableLook', 'fitNewItem', 'mindRingDrag', 'mindRootPlus', 'mindSpread', 'mindOut', 'tlLinks', 'suggestCopy', 'multiLink', 'contourLinks', 'selectSimilar'] as const;
    const disabled = ['panelGlide', 'quickCreate', 'taskHeaderLink', 'nearGuides', 'fixedFeedback'] as const;
    for (const id of [...enabled, ...disabled]) expect(switches.has(id)).toBe(true);
    for (const id of enabled) expect(labOn(id)).toBe(true);
    for (const id of disabled) expect(labOn(id)).toBe(false);
  });
});

describe('first-launch interface defaults', () => {
  it('offers the board map and zoom buttons in settings and starts with both visible', () => {
    expect(SETTINGS_LABS.find(lab => lab.id === 'boardMap')?.label).toBe('Карта доски');
    expect(SETTINGS_LABS.find(lab => lab.id === 'zoomButtons')?.label).toBe('Кнопки масштаба');
    expect(defaultLabOn('zoomButtons')).toBe(true);
    expect(labOn('zoomButtons')).toBe(true);
    expect(defaultLabOn('boardMap')).toBe(true);
    expect(labOn('boardMap')).toBe(true);
  });

  it('respects desktop defaults without overriding a later manual choice or browser defaults', async () => {
    const win = Object.assign(new EventTarget(), {
      location: { origin: 'http://localhost:5188' }, top: null as unknown,
      planDesktop: { personal: true, startOff: ['boardMap', 'zoomButtons', 'solidTool'] },
    });
    win.top = win;
    const saved = new Map<string, string>();
    vi.stubGlobal('window', win);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
      removeItem: (key: string) => saved.delete(key),
    });
    const reload = () => {
      vi.resetModules();
      return import('../src/labs/labs');
    };
    try {
      const app = await reload();
      expect(app.defaultLabOn('boardMap')).toBe(false);
      expect(app.labOn('boardMap')).toBe(false);
      expect(app.defaultLabOn('zoomButtons')).toBe(false);
      expect(app.labOn('zoomButtons')).toBe(false);
      expect(app.labOn('solidTool')).toBe(true);
      app.setLab('boardMap', true);
      const after = await reload();
      expect(after.labOn('boardMap')).toBe(true);
      expect(after.labOn('zoomButtons')).toBe(false);
      after.setLab('zoomButtons', true);
      expect((await reload()).labOn('zoomButtons')).toBe(true);
      win.planDesktop.personal = false;
      saved.clear();
      const browser = await reload();
      expect(browser.labOn('boardMap')).toBe(true);
      expect(browser.labOn('zoomButtons')).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });

  it('delays tips from the first visit, including in built-in presets', () => {
    expect(defaultLabOn('instantTips')).toBe(false);
    expect(labOn('instantTips')).toBe(false);
  });

  it('keeps an explicit instant-tip preference until the user switches it off', async () => {
    const saved = new Map([['planx-tooltip-immediate', 'true']]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
      removeItem: (key: string) => saved.delete(key),
    });
    try {
      vi.resetModules();
      const labs = await import('../src/labs/labs');
      expect(labs.labOn('instantTips')).toBe(true);
      labs.setLab('instantTips', false);
      vi.resetModules();
      expect((await import('../src/labs/labs')).labOn('instantTips')).toBe(false);
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });

  it('starts panel motion and free line ends switched off', () => {
    expect(labOn('stillPops')).toBe(false);
    expect(labOn('lineEnd')).toBe(false);
  });

  it('starts the board with the double grid', () => {
    expect(gridKind()).toBe('lines');
  });
});

describe('search on the board', () => {
  const items = [
    item('a', { text: 'Позвонить Ёжику', y: 200 }),
    item('b', { type: 'table', cells: ['', 'ежедневно', ''], y: 100 }),
    item('c', { type: 'image', y: 0 }),
    item('d', { type: 'frame', text: 'План', y: 50 }),
  ];

  it('finds text in any case, ё as е, top of the board first', () => {
    expect(findOnBoard(items, 'ЕЖ').map((f) => f.id)).toEqual(['b', 'a']);
  });

  it('names what it found and leaves out what has no text', () => {
    expect(findOnBoard(items, 'план')).toEqual([{ id: 'd', kind: 'Фрейм', text: 'План', at: 0, len: 4 }]);
    expect(findOnBoard(items, '   ')).toEqual([]);
  });

  it('shows the match in a line of the text around it', () => {
    const [f] = findOnBoard([item('a', { text: 'Первая строка\nвторая строка с ёжиком' })], 'ежик');
    expect(snippet(f, 6)).toEqual({ before: '…ока с ', match: 'ёжик', after: 'ом' });
  });
});

describe('the shared timer', () => {
  it('runs, pauses with what was left, and goes on from there', () => {
    const doc = new Y.Doc();
    startTimer(doc, 60000, 'Ёж');
    const t = readTimer(doc)!;
    expect(leftOf(t, t.end! - 30000)).toBe(30000);
    pauseTimer(doc);
    const paused = readTimer(doc)!;
    expect(paused.end).toBeUndefined();
    expect(paused.left).toBeGreaterThan(59000);
    resumeTimer(doc);
    expect(readTimer(doc)!.end).toBeDefined();
  });

  it('takes a minute more, and goes away when stopped', () => {
    const doc = new Y.Doc();
    startTimer(doc, 60000, 'Ёж');
    addMinute(doc);
    const t = readTimer(doc)!;
    expect(t.total).toBe(120000);
    expect(leftOf(t)).toBeGreaterThan(119000);
    stopTimer(doc);
    expect(readTimer(doc)).toBeNull();
  });

  it('never shows less than nothing, and shows minutes and seconds', () => {
    expect(leftOf({ total: 1000, end: 0, by: '' })).toBe(0);
    expect(clockText(61000)).toBe('1:01');
    expect(clockText(500)).toBe('0:01');
  });
});
