import { describe, expect, it } from 'vitest';
import {
  migrateLegacyRailLayout,
  layoutWithSideOrder,
  moveRailItem,
  normalizeRailLayout,
  type RailCatalog,
  type RailLayoutStorage,
} from '../src/ui/panels/railLayout';

const catalog: RailCatalog = {
  left: ['select', 'text', 'sticky', 'image'],
  right: ['search', 'layers', 'history'],
};

describe('vertical rail layout', () => {
  it('moves an item to the indicated slot without leaving a copy', () => {
    const moved = moveRailItem({ left: ['select', 'text', 'sticky'], right: ['search', 'layers'] }, 'text', 'right', 'layers');
    expect(moved).toEqual({ left: ['select', 'sticky'], right: ['search', 'text', 'layers'] });
    expect([...moved.left, ...moved.right].filter((id) => id === 'text')).toHaveLength(1);
    expect(moveRailItem(moved, 'text', 'left', 'select')).toEqual({ left: ['text', 'select', 'sticky'], right: ['search', 'layers'] });
  });

  it('does not move separators or panel controls', () => {
    const layout = { left: ['select', 'text'], right: ['search'] };
    expect(moveRailItem(layout, 'sep', 'right', null)).toEqual(layout);
    expect(moveRailItem(layout, 'more', 'right', null)).toEqual(layout);
    expect(moveRailItem(layout, 'resize', 'right', null)).toEqual(layout);
    expect(moveRailItem(layout, 'missing', 'right', null)).toEqual(layout);
  });

  it('normalizes duplicates, removes retired ids and inserts new defaults in their intended place', () => {
    const normalized = normalizeRailLayout({
      left: ['select', 'sticky', 'retired', 'text'],
      right: ['search', 'text', 'history'],
    }, catalog);

    expect(normalized).toEqual({
      left: ['select', 'sticky', 'text', 'image'],
      right: ['search', 'layers', 'history'],
    });
  });

  it('keeps a known item even while its feature is temporarily unavailable', () => {
    const normalized = normalizeRailLayout({ left: ['select'], right: ['search', 'history'] }, catalog);
    expect(normalized.right).toEqual(['search', 'layers', 'history']);
  });

  it('migrates the two existing sortable orders', () => {
    const values = new Map([
      ['planx-tools-order', JSON.stringify(['text', 'sep', 'select'])],
      ['planx-labs-order', JSON.stringify(['history', 'search'])],
    ]);
    const storage: RailLayoutStorage = { getItem: (key) => values.get(key) ?? null };

    expect(migrateLegacyRailLayout(storage, catalog)).toEqual({
      left: ['text', 'select', 'sticky', 'image'],
      right: ['layers', 'history', 'search'],
    });
  });

  it('keeps the shared layout in sync after sorting within one rail', () => {
    const layout = { left: ['select', 'text', 'sticky', 'image'], right: ['search', 'layers', 'history'] };
    expect(layoutWithSideOrder(layout, 'left', ['text', 'sep', 'select', 'sticky', 'image'], catalog)).toEqual({
      left: ['text', 'select', 'sticky', 'image'],
      right: ['search', 'layers', 'history'],
    });
  });
});
