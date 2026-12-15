import { describe, expect, it } from 'vitest';
import { calendarLabels, newCalendar, switchMonth } from '../src/model/calendar';
import { cellItem, cellRect, withCellFormat, withCount } from '../src/model/table';
import type { Item } from '../src/model/types';

const december = (): Item => ({ id:'c', type:'table', x:0, y:0, z:1, ...newCalendar(new Date(2026,11,1)) });

describe('calendar', () => {
  it('places Monday first and uses real dates, including leap day and six-week months', () => {
    const labels = calendarLabels('2026-12','ru');
    expect(labels.slice(0,9)).toEqual(['Пн','Вт','Ср','Чт','Пт','Сб','Вс','','1']);
    expect(labels[26]).toBe('19');
    expect(labels[38]).toBe('31');
    expect(calendarLabels('2024-02','en')).toContain('29');
    expect(calendarLabels('2026-02','ru')).not.toContain('29');
    expect(calendarLabels('2021-02','en')).toHaveLength(35);
    expect(calendarLabels('2026-03','en')).toHaveLength(49);
    expect(calendarLabels('2026-03','en')[6]).toBe('Sun');
  });

  it('keeps a separate area for editable notes and disallows structural edits', () => {
    const c = december();
    expect(cellItem(c,1).x).toBeGreaterThan(cellRect(c,1).x);
    expect(cellItem(c,8).y).toBeGreaterThan(cellRect(c,8).y);
    expect(cellItem(c,8).text).toBe('');
    expect(withCount(c,'col',1)).toEqual({});
    expect(withCount(c,'row',-1)).toEqual({});
  });

  it('keeps the outside size and returns to the original month with its notes and formatting', () => {
    const c = december();
    c.cells![38] = 'Планы';
    Object.assign(c, withCellFormat(c,38,{tc:'blue', fw:700}));
    const march = { ...c, ...switchMonth(c,2026,2) };
    expect(switchMonth(december(), 2026, 2).calendarMonths).toBeUndefined();
    expect(march.rows).toHaveLength(7);
    expect(march.rows!.reduce((a,b)=>a+b,0)).toBeCloseTo(c.h);
    expect(march.cells!.every(t=>!t)).toBe(true);
    const back = { ...march, ...switchMonth(march,2026,11) };
    expect(cellItem(back,38)).toMatchObject({text:'Планы',tc:'blue',fw:700});
    expect(calendarLabels(back.calendar!, 'ru')[38]).toBe('31');
  });
});
