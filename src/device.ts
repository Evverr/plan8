import { useSyncExternalStore } from 'react';

type BrowserHints = {
  platform?: string;
  userAgent?: string;
  maxTouchPoints?: number;
  userAgentData?: { platform: string; mobile: boolean };
};

/** Best effort. Resizing a desktop window must never turn it into a phone. */
export function detectDevice(hints: BrowserHints) {
  const { platform = '', userAgent = '', maxTouchPoints = 0, userAgentData: ua } = hints;
  const agent = [ua?.platform, platform, userAgent].join(' ');
  const os = /iPad/i.test(agent) ? 'ipados'
    : /iPhone|iPod/i.test(agent) ? 'ios'
    : /Android/i.test(agent) ? 'android'
    : /Macintosh|MacIntel|MacPPC|macOS/i.test(agent) ? (maxTouchPoints > 1 ? 'ipados' : 'macos')
    : /Windows|Win32|Win64/i.test(agent) ? 'windows'
    : /CrOS|Chrome OS/i.test(agent) ? 'chromeos'
    : /Linux/i.test(agent) ? 'linux' : 'unknown';
  const mobile = ua?.mobile ?? /Mobile/i.test(userAgent);
  const kind = os === 'ipados' ? 'tablet'
    : os === 'ios' ? 'phone'
    : os === 'android' ? (mobile ? 'phone' : 'tablet')
    : mobile ? 'phone' : os === 'unknown' ? 'unknown' : 'desktop';
  return { kind, os, apple: os === 'macos' || os === 'ios' || os === 'ipados', touch: maxTouchPoints > 0 } as const;
}

export const SELECTION_HOLD_MS = 500;
export const SELECTION_PREVIEW_PX = 60;

/** Ease only the initial touch preview into the live rectangle. Hit testing stays exact. */
export function selectionPreview(start: { x: number; y: number }, target: { x: number; y: number; w: number; h: number }, since: number, zoom = 1) {
  const t = (performance.now() - since) / 100;
  if (t >= 1) return null;
  const remaining = (1 - t) ** 2;
  const size = SELECTION_PREVIEW_PX / zoom;
  const mix = (from: number, to: number) => to + (from - to) * remaining;
  return {
    x: mix(start.x - size / 2, target.x), y: mix(start.y - size / 2, target.y),
    w: mix(size, target.w), h: mix(size, target.h),
  };
}

export function pointerKind(type: string) {
  return type === 'touch' || type === 'mouse' || type === 'pen' ? type : 'unknown';
}

// Device identity is stable. A mouse, finger or pen can take over on the very next gesture.
export const device = detectDevice(typeof navigator === 'undefined' ? {} : navigator);
const hover = typeof window !== 'undefined' ? window.matchMedia?.('(any-hover: hover)') : undefined;
let current = { ...device, hover: !!hover?.matches, input: pointerKind('') };
const listeners = new Set<() => void>();
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
};
export const deviceNow = () => current;
export const useDevice = () => useSyncExternalStore(subscribe, deviceNow, deviceNow);

/** Shared by the home page and canvas. CSS can use data-device, data-os and data-input. */
export function trackDevice() {
  const root = document.documentElement;
  const publish = () => {
    const { kind, os, touch, hover, input } = current;
    Object.assign(root.dataset, { device: kind, os, input, touch: String(touch), hover: String(hover) });
    listeners.forEach((notify) => notify());
  };
  const pointer = (event: PointerEvent) => {
    const input = pointerKind(event.pointerType);
    if (input === 'unknown' || input === current.input) return;
    current = { ...current, input };
    publish();
  };
  const changed = () => {
    current = { ...current, hover: !!hover?.matches };
    publish();
  };
  changed();
  window.addEventListener('pointerdown', pointer, true);
  window.addEventListener('pointermove', pointer, true);
  hover?.addEventListener?.('change', changed);
  return () => {
    window.removeEventListener('pointerdown', pointer, true);
    window.removeEventListener('pointermove', pointer, true);
    hover?.removeEventListener?.('change', changed);
  };
}
