import { useEffect, useMemo, useRef, useState } from 'react';
import { currentLocale, interfaceText as tr } from '../i18n/english';
import { useEscape } from '../ui/useEscape';
import { mermaidTemplates } from './mermaidTemplates';

export function MermaidPicker({ code, change }: { code: string; change: (value: string) => void }) {
  const locale = currentLocale();
  const templates = useMemo(() => mermaidTemplates(locale), [locale]);
  const root = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const inserted = useRef('');
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState('');
  const dismiss = () => { setOpen(false); setPending(''); };
  useEscape(open || !!pending, () => { dismiss(); more.current?.focus(); });
  useEffect(() => {
    if (!open && !pending) return;
    const outside = (e: Event) => { if (!root.current?.contains(e.target as Node)) dismiss(); };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
    };
  }, [open, pending]);

  const insert = (value: string) => {
    dismiss();
    if (value !== code) {
      inserted.current = value;
      change(value);
    }
    const area = root.current?.closest('.web-dialog')?.querySelector('textarea');
    if (area) {
      area.focus({ preventScroll: true });
      area.setSelectionRange(0, 0);
      area.scrollTo(0, 0);
    }
  };
  const chip = ({ id, code: value, label }: typeof templates[number]) =>
    <button type="button" key={id} data-template={id} aria-pressed={value === code} onClick={() => {
      if (code.trim() && code !== value && code !== inserted.current) {
        setOpen(false);
        setPending(value);
      } else insert(value);
    }}>{label}</button>;
  return <div ref={root} className="diagram-templates">
    <strong>{tr('Шаблоны')}</strong>
    <div className="diagram-chips">
      {templates.slice(0, 4).map(chip)}
      <button ref={more} type="button" className="diagram-more" aria-expanded={open}
        aria-label={tr('Ещё шаблоны')} onClick={() => { setPending(''); setOpen(!open); }}>•••</button>
    </div>
    {open && <div className="pop diagram-palette" role="group" aria-label={tr('Ещё шаблоны')}>
      <div className="diagram-chips">{templates.slice(4, 10).map(chip)}</div>
      <div className="diagram-chips">
        <strong>{locale === 'ru' ? 'Большие примеры' : 'Large examples'}</strong>
        {templates.filter(t => t.large).map(chip)}
      </div>
      <div className="diagram-chips">{templates.slice(10).filter(t => !t.large).map(chip)}</div>
    </div>}
    {pending && <div className="pop diagram-palette" role="alert">
      {tr('Заменить текущий код шаблоном?')}
      <div className="diagram-chips">
        <button type="button" onClick={dismiss}>{tr('Отмена')}</button>
        <button type="button" className="diagram-replace" onClick={() => insert(pending)}>{tr('Заменить')}</button>
      </div>
    </div>}
  </div>;
}
