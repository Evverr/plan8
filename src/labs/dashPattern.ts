import type { DashPattern } from '../model/types';

export const DASH_MAX = 999;
export const dashDefaults = { dashLength: 8, dashGap: 6 };

// Old drawings have only the on/off flag. Keep their rhythm and the renderer’s
// existing compensation for rounded stroke caps, including at low zoom.
export function dashValue(line: DashPattern, key: keyof DashPattern) {
  const n = line[key];
  return n !== undefined && Number.isFinite(n) && n >= 1 && n <= DASH_MAX ? n : dashDefaults[key];
}

export function dashPattern(line: DashPattern, cap = 0) {
  return [dashValue(line, 'dashLength'), dashValue(line, 'dashGap') + cap];
}
