import { describe, expect, it } from 'vitest';
import { detectDevice, pointerKind } from '../src/device';

describe('device detection', () => {
  it.each([
    ['iPhone', 'iPhone OS 18_0 like Mac OS X', 5, 'phone', 'ios', true],
    ['iPad', 'iPad; CPU OS 17 like Mac OS X', 5, 'tablet', 'ipados', true],
    ['MacIntel', 'Macintosh; Intel Mac OS X', 5, 'tablet', 'ipados', true],
    ['MacIntel', 'Macintosh; Intel Mac OS X', 0, 'desktop', 'macos', true],
    ['Win32', 'Windows NT 10.0', 10, 'desktop', 'windows', false],
    ['Linux armv8l', 'Linux; Android 14 Mobile Safari', 5, 'phone', 'android', false],
    ['Linux armv8l', 'Linux; Android 14 Safari', 5, 'tablet', 'android', false],
    ['Linux x86_64', 'X11; Linux x86_64', 0, 'desktop', 'linux', false],
    ['', '', 0, 'unknown', 'unknown', false],
  ] as const)('recognises %s / %s with %i touch points', (platform, userAgent, maxTouchPoints, kind, os, apple) => {
    expect(detectDevice({ platform, userAgent, maxTouchPoints })).toMatchObject({ kind, os, apple, touch: maxTouchPoints > 0 });
  });

  it('uses Android client hints when the browser omits Mobile', () => {
    expect(detectDevice({ userAgentData: { platform: 'Android', mobile: true } }).kind).toBe('phone');
  });

  it('distinguishes the actual pointer independently of the device', () => {
    expect(['touch', 'mouse', 'pen', ''].map(pointerKind)).toEqual(['touch', 'mouse', 'pen', 'unknown']);
  });
});
