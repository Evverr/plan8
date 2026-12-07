import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useSubmenu } from './useSubmenu';
import { Glyph } from './glyphs';
import { usePanelSize, type PanelSize } from './panels/size';
import { setGridKind, useGridKind, type GridKind } from '../labs/boardGrid';
import { setLab, useLabs } from '../labs/labs';
import { setCommentsHidden, useCommentsHidden } from '../labs/commentVisibility';
import { setCustomize, useCustomize } from '../labs/customize';
import { setRightPanel, useRightPanel } from '../labs/rightPanel';
import { boardUrl, readShelf } from '../shelf/boards';
import { navigate } from '../route';
import { HintButton } from './HintButton';
import { PanelIcon } from './PanelIcon';
import { usePanelPresets } from './panels/presets';
import { presetMenuRows } from './panels/presetMenu';

type DeletePreset = (id: string, anchor: DOMRect) => void;

/**
 * The board's menu, opened from the button after its name (Figma "Mol / Menu right"): first the board
 * saved in a file and such a file loaded as a new board, then keeping the panels as they've been put (or putting them back as by default), then the profile and the
 * settings (not there yet), then for now the mockup's items as they are: a row can end in a switch (two states, flipped by a click) or an
 * arrow for a further level, and a line splits the groups. Icons come from the set (picked at
 * random for now). The first rows' text is a shade lighter, as in the mockup.
 */
export function BoardMenu({ level = 0, onShare, onSave, onApplyPreset, onDeletePreset, onFullReset, onClearBoard, onSaveBoardAs, onLoadBoard, onImport, onExportPng, onExportPdf, onSettings, dark = false, onDark }: {
  level?: number; onShare?: () => void; onSave?: () => void; onFullReset?: (anchor: DOMRect) => void; onClearBoard?: () => void; onSaveBoardAs?: () => void; onLoadBoard?: () => void;
  onApplyPreset?: (id: string) => void; onDeletePreset?: DeletePreset;
  onImport?: () => void;
  onExportPng?: () => void; onExportPdf?: () => void;
  onSettings?: () => void;
  dark?: boolean; onDark?: () => void;
}) {
  const [on, setOn] = useState(false), [on2, setOn2] = useState(false);
  const labs = useLabs();
  // A row with an arrow opens a further level beside it (the same menu again, or the one it brings)
  // while the pointer is on it (or its menu); `sub` is that row's label.
  const { sub, hover, enter, page } = useSubmenu();
  // Icons: every row on the first level, none on the second, just the first row on the third (to
  // try out a menu where rows without one line their text up with the row that has one).
  let n = 0;
  const iconed = (i: number) => level === 0 || (level === 2 && i === 0);
  const anyIcon = level === 0 || level === 2;
  // A further level opens to the right of its row, or to the left where the screen ends.
  const ref = useRef<HTMLDivElement>(null);
  const [leftward, setLeftward] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !level || leftward) return;
    if (el.getBoundingClientRect().right > innerWidth - 8) setLeftward(true);
  }, [level, leftward]);
  const row = (icon: ReactNode, label: string, { end, onClick, light, more }: { end?: ReactNode; onClick?: () => void; light?: boolean; more?: boolean | ReactNode } = {}) => {
    const withIcon = iconed(n++), open = !!more && sub === label;
    return (
    <div className="menu-item" onPointerEnter={() => hover(more ? label : null)}>
      <button className={`menu-row ${light ? 'light' : ''} ${anyIcon && !withIcon ? 'indent' : ''}`} role="menuitem" aria-haspopup={!!more || undefined} aria-expanded={more ? open : undefined}
        onClick={more ? (e) => enter(label, e) : onClick}>
        {withIcon && (typeof icon === 'string' ? <Glyph id={icon} className="menu-icon" /> : icon)}
        <span>{label}</span>
        {end}
      </button>
      {open && page(more === true ? level < MAX_LEVEL && <BoardMenu level={level + 1} /> : more)}
    </div>
    );
  };
  const arrow = <i className="menu-more" aria-hidden="true" />;
  return (
    <div ref={ref} className={`board-menu drill-menu ${level ? 'sub' : ''} ${leftward ? 'leftward' : ''} ${anyIcon ? '' : 'plain'}`} role="menu" data-nosort>
      {level === 0 && <>
        {row('share', 'Поделиться', { onClick: onShare })}
        <div className="menu-line" />
        {row('download', 'Сохранить как…', { onClick: onSaveBoardAs })}
        {row('upload', 'Загрузить доску', { onClick: onLoadBoard })}
        {/* The boards opened here last. */}
        {row('clock-l', 'Недавнее', { more: <Recent />, end: arrow })}
        {row(<PanelIcon name="cross" className="menu-icon" />, 'Очистить доску', { onClick: onClearBoard })}
        <div className="menu-line" />
        {row('upload', 'Импорт', { onClick: onImport })}
        {row('cloud-download', 'Экспорт', { more: <ExportMenu png={labs.export ? onExportPng : undefined} pdf={labs.pdf ? onExportPdf : undefined} />, end: arrow })}
        <div className="menu-line" />
        {row('apps', 'Интерфейс', { more: <InterfaceMenu onSave={onSave} onApplyPreset={onApplyPreset} onDeletePreset={onDeletePreset} onFullReset={onFullReset} dark={dark} onDark={onDark} />, end: arrow })}
        {row('settings-l', 'Настройки', { onClick: onSettings })}
      </>}
      {level === 0
        ? null
        : level > 0 && row('link-settings', 'Оглавление', { light: true, onClick: () => setOn(!on), end: <Switch on={on} /> })}
      {level === 0
        ? null
        : level > 0 && row('change-order', 'Оглавление', { light: true, onClick: () => setOn2(!on2), end: <Switch on={on2} /> })}

    </div>
  );
}

function InterfaceMenu({ onSave, onApplyPreset, onDeletePreset, onFullReset, dark, onDark }: { onSave?: () => void; onApplyPreset?: (id: string) => void; onDeletePreset?: DeletePreset; onFullReset?: (anchor: DOMRect) => void; dark: boolean; onDark?: () => void }) {
  const [panelSize, setPanelSize] = usePanelSize();
  const grid = useGridKind(), labs = useLabs(), customize = useCustomize(), rightPanel = useRightPanel();
  const { sub, hover, enter, page } = useSubmenu();
  const row = (label: string, end: ReactNode, onClick?: () => void, more?: ReactNode) => {
    const open = !!more && sub === label;
    return <div className="menu-item" onPointerEnter={() => hover(more ? label : null)}>
      <button className="menu-row" role="menuitem" aria-haspopup={!!more || undefined} aria-expanded={more ? open : undefined}
        onClick={more ? (e) => enter(label, e) : onClick}><span>{label}</span>{end}</button>
      {open && page(more)}
    </div>
  };
  const arrow = <i className="menu-more" aria-hidden="true" />;
  return (
    <div className="board-menu sub plain" role="menu" aria-label="Интерфейс">
      {row('Пресеты', arrow, undefined, <PresetsMenu onSave={onSave} onApply={onApplyPreset} onDelete={onDeletePreset} onFullReset={onFullReset} />)}
      {labs.customize && <div className="menu-item" onPointerEnter={() => hover(null)}>
        <div className="menu-row has-hint" role="menuitem" tabIndex={0} onClick={() => setCustomize(!customize)}
          onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setCustomize(!customize); } }}>
          <span>Режим настройки меню</span>
          <HintButton className="menu-setting-hint" text="Режим настройки меню позволяет перетаскивать иконки внутри панели и между левой и дополнительной панелями. Рекомендуем отключать этот режим после настройки, чтобы он не мешал комфортно работать." />
          <Switch on={customize} />
        </div>
      </div>}
      {row('Дополнительная панель', <Switch on={rightPanel} />, () => setRightPanel(!rightPanel))}
      {row('Темная тема', <Switch on={dark} />, onDark)}
      {row('Доска', arrow, undefined, <BoardVisibilityMenu />)}
      {labs.boardGrid && row('Фон', arrow, undefined, <ChoiceMenu label="Фон" now={grid}
        of={[['lines', 'Двойная клетка'], ['grid', 'Клетка'], ['ruled', 'Линии'], ['dots', 'Точки'], ['none', 'Сплошной цвет']] as Array<[GridKind, string]>}
        onPick={setGridKind} />)}
      {row('Размер панелей', arrow, undefined, <ChoiceMenu label="Размер панелей" now={panelSize}
        of={[['l', 'Большой'], ['m', 'Средний'], ['s', 'Маленький']] as Array<[PanelSize, string]>}
        onPick={setPanelSize} />)}
    </div>
  );
}

export function BoardVisibilityRows() {
  const showComments = !useCommentsHidden(), { cursors } = useLabs();
  return <>
    <div className="menu-item">
      <button className="menu-row" role="menuitemcheckbox" aria-checked={showComments} onClick={() => setCommentsHidden(showComments)}>
        <span>Показывать комментарии</span><Switch on={showComments} />
      </button>
    </div>
    <div className="menu-item">
      <button className="menu-row" role="menuitemcheckbox" aria-checked={cursors} onClick={() => setLab('cursors', !cursors)}>
        <span>Курсоры участников</span><Switch on={cursors} />
      </button>
    </div>
  </>;
}

function BoardVisibilityMenu() {
  const ref = useRef<HTMLDivElement>(null), [leftward, setLeftward] = useState(false);
  useLayoutEffect(() => {
    if (ref.current && ref.current.getBoundingClientRect().right > innerWidth - 8) setLeftward(true);
  }, []);
  return (
    <div ref={ref} className={`board-menu sub plain ${leftward ? 'leftward' : ''}`} role="menu" aria-label="Доска">
      <BoardVisibilityRows />
    </div>
  );
}

function ChoiceMenu<T extends string>({ label, now, of, onPick }: { label: string; now: T; of: Array<[T, string]>; onPick: (v: T) => void }) {
  const ref = useRef<HTMLDivElement>(null), [leftward, setLeftward] = useState(false);
  useLayoutEffect(() => {
    if (ref.current && ref.current.getBoundingClientRect().right > innerWidth - 8) setLeftward(true);
  }, []);
  return (
    <div ref={ref} className={`board-menu sub plain check-menu ${leftward ? 'leftward' : ''}`} role="menu" aria-label={label}>
      {of.map(([v, name]) => (
        <div key={v} className="menu-item"><button className={`menu-row task-check ${now === v ? 'on' : ''}`} role="menuitemradio"
          aria-checked={now === v} onClick={() => onPick(v)}>
          <span>{name}</span><PanelIcon name="check-m" style={now === v ? undefined : { visibility: 'hidden' }} />
        </button></div>
      ))}
    </div>
  );
}

function PresetsMenu({ onSave, onApply, onDelete, onFullReset }: { onSave?: () => void; onApply?: (id: string) => void; onDelete?: DeletePreset; onFullReset?: (anchor: DOMRect) => void }) {
  const ref = useRef<HTMLDivElement>(null), [leftward, setLeftward] = useState(false);
  const presets = usePanelPresets();
  useLayoutEffect(() => {
    if (ref.current && ref.current.getBoundingClientRect().right > innerWidth - 8) setLeftward(true);
  }, []);
  return (
    <div ref={ref} className={`board-menu sub plain check-menu ${leftward ? 'leftward' : ''}`} role="menu" aria-label="Пресеты">
      <div className="menu-item"><button className="menu-row task-check" role="menuitem" onClick={onSave}>
        <span>Сохранить пресет</span><PanelIcon name="check-m" style={{ visibility: 'hidden' }} />
      </button></div>
      <div className="menu-line" />
      {presetMenuRows(presets, (id) => onApply?.(id), (id, anchor) => onDelete?.(id, anchor)).map((row) => (
        <div key={row.id} className={`menu-item preset-menu-item ${row.deletable ? 'deletable' : ''}`}>
          <button className={`menu-row task-check ${row.active ? 'on' : ''}`} role="menuitemradio" aria-checked={row.active} onClick={row.apply}>
            <span>{row.label}</span><PanelIcon name="check-m" style={row.active ? undefined : { visibility: 'hidden' }} />
          </button>
          {row.remove && <button className="preset-delete" title="Удалить пресет" aria-label={`Удалить пресет «${row.label}»`}
            onClick={(event) => { event.stopPropagation(); row.remove?.(event.currentTarget.getBoundingClientRect()); }}><PanelIcon name="cross" /></button>}
        </div>
      ))}
      <div className="menu-line" />
      <div className="menu-item"><button className="menu-row task-check" role="menuitem" onClick={e => onFullReset?.(
        e.detail ? new DOMRect(e.clientX, e.clientY, 0, 0) : e.currentTarget.getBoundingClientRect()
      )}>
        <span>Полный сброс</span><PanelIcon name="check-m" style={{ visibility: 'hidden' }} />
      </button></div>
    </div>
  );
}

/** How many levels deep menus open from rows with an arrow. */
const MAX_LEVEL = 3;

/** The switch at the end of a row (Figma "Check" and "Check 2"): a blue track with the knob right when on,
 *  grey with it left when off. */
/** The boards last opened in this browser, the latest first, ten of them (not the one open). */
const RECENT = 10;
function Recent() {
  const here = new URLSearchParams(location.search).get('board');
  const list = (readShelf() ?? []).filter((b) => b.id !== here).sort((a, b) => b.opened - a.opened).slice(0, RECENT);
  const open = (id: string) => {
    window.dispatchEvent(new Event('planx:leave'));
    navigate(boardUrl(id));
  };
  return (
    <div className="board-menu sub plain" role="menu" aria-label="Недавнее">
      {list.length ? list.map((b) => (
        <div key={b.id} className="menu-item"><button className="menu-row" role="menuitem" onClick={() => open(b.id)}><span>{b.title || 'Без названия'}</span></button></div>
      )) : <div className="menu-item"><span className="menu-row light">Пока пусто</span></div>}
    </div>
  );
}

function ExportMenu({ png, pdf }: { png?: () => void; pdf?: () => void }) {
  return (
    <div className="board-menu sub plain" role="menu" aria-label="Экспорт">
      {png && <div className="menu-item"><button className="menu-row" role="menuitem" onClick={png}><span>Экспорт в PNG</span></button></div>}
      {pdf && <div className="menu-item"><button className="menu-row" role="menuitem" onClick={pdf}><span>Экспорт в PDF</span></button></div>}
    </div>
  );
}

export function Switch({ on }: { on: boolean }) {
  return <span className={`menu-switch ${on ? 'on' : ''}`} role="switch" aria-checked={on}><i /></span>;
}
