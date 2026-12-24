import { useLayoutEffect, useRef, useState } from 'react';
import { FONT_SIZES } from '../canvas/text';
import { interfaceText } from '../i18n/english';
import { useEscape } from '../ui/useEscape';
import { useStepButtons } from '../ui/useStepButtons';

const descending = [...FONT_SIZES].reverse();

/** Focus the size field temporarily, keeping the selection the size belongs to. */
function saveFocus() {
  const el = document.activeElement;
  if (!(el instanceof HTMLElement) || !el.matches('.text-edit, .rich-edit')) return () => {};
  const selection = getSelection();
  const range = selection?.rangeCount && el.contains(selection.anchorNode) ? selection.getRangeAt(0).cloneRange() : null;
  return () => {
    if (!el.isConnected) return;
    el.focus({ preventScroll: true });
    if (range && el.contains(range.commonAncestorContainer)) {
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
  };
}

/** Optional controls beside the size menu. Always step from the current size, including custom sizes. */
export function FontSizeControl({ value, locale, toggle, close, onChange }: {
  value: number; locale: 'ru' | 'en';
  toggle: () => void; close: () => void; onChange: (size: number) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const restore = useRef<(() => void) | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const editing = draft !== null;
  const label = interfaceText('Размер');
  const shown = value ? value.toLocaleString(locale) : '—';
  const next = (direction: 1 | -1) => !value ? undefined : direction > 0
    ? FONT_SIZES.find(n => n > value) : descending.find(n => n < value);
  const step = useStepButtons(direction => {
    const n = next(direction);
    if (n === undefined) return false;
    onChange(n);
    return true;
  });

  const finish = (action: 'enter' | 'blur' | 'cancel') => {
    const focus = restore.current;
    if (!focus) return;
    const n = Number(input.current?.value.replace(',', '.'));
    const valid = n >= 1 && n <= 256 && Number.isInteger(n * 10);
    if (action === 'enter' && !valid) {
      setInvalid(true);
      input.current?.select();
      return;
    }
    restore.current = null;
    setDraft(null);
    focus();
    if (action !== 'cancel' && valid && n !== value) onChange(n);
  };
  useEscape(editing, () => finish('cancel'));
  useLayoutEffect(() => {
    if (!editing) return;
    input.current?.select();
    // Toolbar buttons keep the text editor focused, so a press on them need not trigger blur.
    const outside = (e: PointerEvent) => { if (e.target !== input.current) finish('blur'); };
    window.addEventListener('pointerdown', outside, true);
    return () => window.removeEventListener('pointerdown', outside, true);
  }, [editing]);

  return <>
    {editing ? <span className="fpick" data-nosort data-no-panel-drag>
      <input ref={input} className="tf-size-input" inputMode="decimal" value={draft}
        aria-label={interfaceText('Размер шрифта от 1 до 256')}
        aria-invalid={invalid} autoComplete="off" spellCheck={false}
        onChange={e => {
          const text = e.target.value;
          if (/^\d{0,3}([.,]\d?)?$/.test(text)) { setDraft(text); setInvalid(false); }
        }}
        onBlur={() => finish('blur')}
        onKeyDown={e => {
          e.stopPropagation();
          if (e.key === 'Enter') { e.preventDefault(); finish('enter'); }
        }} />
    </span> : <button className="fpick" type="button" title={label} aria-label={`${label}: ${shown}`}
      onClick={toggle} onDoubleClick={() => {
        restore.current = saveFocus();
        close();
        setInvalid(false);
        setDraft(value ? shown : '');
      }}><span className="tf-size-value">{shown}</span></button>}
    <span className="tf-size-steps" data-nosort data-no-panel-drag>
      <button type="button" aria-label={interfaceText('Увеличить кегль')} disabled={next(1) === undefined} {...step(1)} />
      <button type="button" aria-label={interfaceText('Уменьшить кегль')} disabled={next(-1) === undefined} {...step(-1)} />
    </span>
  </>;
}
