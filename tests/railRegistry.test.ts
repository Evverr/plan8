import { describe, expect, it } from 'vitest';
import { RailItemRegistry, transferableRailItems, type RailItem } from '../src/ui/panels/RailItemsContext';

const item = (id: string, source: RailItem['source'], disabled = false): RailItem => ({
  id,
  source,
  icon: 'cursor',
  title: id,
  disabled,
  onClick: () => {},
});

describe('vertical rail item registry', () => {
  it('merges tool and lab items into one unique namespace', () => {
    const registry = new RailItemRegistry();
    registry.register(item('select', 'tools'));
    registry.register(item('search', 'labs'));
    expect(registry.ids()).toEqual(['select', 'search']);
    expect(() => registry.register(item('select', 'labs'))).toThrow(/select/);
  });

  it('keeps temporarily disabled items in the catalog', () => {
    const registry = new RailItemRegistry();
    registry.register(item('history', 'labs', true));
    expect(registry.get('history')).toMatchObject({ id: 'history', disabled: true });
  });

  it('excludes panel decorations and controls from transferable items', () => {
    const items = [item('select', 'tools'), item('sep', 'tools'), item('more', 'tools'), item('resize', 'labs')];
    expect(transferableRailItems(items).map((entry) => entry.id)).toEqual(['select']);
  });
});
