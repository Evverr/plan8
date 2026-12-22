import type { KeyboardEventHandler, RefObject } from 'react';
import { PanelIcon } from '../ui/PanelIcon';

export function SearchField({ id, input, placeholder, value, onChange, onKeyDown, clearable = true }: {
  id: string; input: RefObject<HTMLInputElement>; placeholder: string; value: string; clearable?: boolean;
  onChange: (value: string) => void; onKeyDown: KeyboardEventHandler<HTMLInputElement>;
}) {
  return (
    <div className="search-field">
      <input ref={input} id={id} type="search" autoComplete="off" placeholder={placeholder} aria-label={placeholder}
        value={value} onChange={e => onChange(e.target.value)} onKeyDown={onKeyDown} />
      {clearable && value && <button className="search-clear" type="button" aria-label="Очистить поиск"
        onClick={() => { onChange(''); input.current?.focus(); }}><PanelIcon name="cross" /></button>}
      <span className="search-lens" aria-hidden="true" />
    </div>
  );
}
