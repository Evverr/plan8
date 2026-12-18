import { offlineApp } from '../offline';
import { Switch } from './Switch';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useSubmenu } from './useSubmenu';
import { Glyph } from './glyphs';
import { usePanelSize, type PanelSize } from './panels/size';
import { setGridKind, useGridKind, type GridKind } from '../labs/boardGrid';
import { setLab, useLabs } from '../labs/labs';
import { setCommentsHidden, useCommentsHidden } from '../labs/commentVisibility';
import { setCustomize, useCustomize } from '../labs/customize';
import { setRightPanel, useRightPanel } from '../labs/rightPanel';
import { boardUrl, nameOf, readShelf } from '../shelf/boards';
import { navigate } from '../route';
import { HintButton } from './HintButton';
import { PanelIcon } from './PanelIcon';
import { usePanelPresets } from './panels/presets';
import { presetMenuRows } from './panels/presetMenu';

type DeletePreset = (id: string, anchor: DOMRect) => void;

type FileActions = {
  onNewBoard: () => void;
  onSaveBoardAs?: () => void; onLoadBoard?: () => void; onImport?: () => void;
  onExportPng?: () => void; onExportPdf?: () => void; onExportCsv?: () => void;
};

/** Each level keeps its own open row so moving into a submenu keeps its parents open. */
function useBoardMenuRow() {
  const { sub, hover, enter, page, rootEvents } = useSubmenu();
  const row = (icon: ReactNode, label: string, { onClick, more, accent }: { onClick?: () => void; more?: ReactNode; accent?: boolean }) => {
    const open = !!more && sub === label;
    return (
      <div className="menu-item" onPointerEnter={() => hover(more ? label : null)}>
        <button className={accent ? 'menu-row accent' : 'menu-row'} role="menuitem" aria-haspopup={!!more || undefined} aria-expanded={more ? open : undefined}
          onClick={more ? (e) => enter(label, e) : onClick}>
          {typeof icon === 'string' ? <Glyph id={icon} className="menu-icon" /> : icon}
          <span>{label}</span>
          {more && <i className="menu-more" aria-hidden="true" />}
        </button>
        {open && page(more)}
      </div>
    );
  };
  return { row, rootEvents };
}

export function BoardMenu({ onShare, onSave, onApplyPreset, onUpdatePreset, onDeletePreset, onClearBoard, onSettings, onPreview, dark = false, onDark, ...files }: FileActions & {
  onShare?: () => void; onSave?: () => void; onClearBoard?: () => void;
  onApplyPreset?: (id: string) => void; onUpdatePreset?: () => void; onDeletePreset?: DeletePreset;
  onSettings?: () => void; onPreview?: () => void;
  dark?: boolean; onDark?: () => void;
}) {
  const { row, rootEvents } = useBoardMenuRow();
  return (
    <div className="board-menu drill-menu" role="menu" data-nosort {...rootEvents}>
      {!offlineApp && <>
        {row('forward', 'Поделиться', { onClick: onShare, accent: true })}
        <div className="menu-line" />
      </>}
      {row(<PanelIcon name="file-with-check-2" className="menu-icon" />, 'Файл', { more: <FileMenu {...files} /> })}
      {row('template-task', 'Интерфейс', { more: <InterfaceMenu onPreview={onPreview} onSave={onSave} onApplyPreset={onApplyPreset} onUpdatePreset={onUpdatePreset} onDeletePreset={onDeletePreset} dark={dark} onDark={onDark} /> })}
      {row('service', 'Настройки', { onClick: onSettings })}
      {row(<PanelIcon name="circle-cross" className="menu-icon" />, 'Очистить доску', { onClick: onClearBoard })}
    </div>
  );
}

function FileMenu({ onNewBoard, onSaveBoardAs, onLoadBoard, onImport, onExportPng, onExportPdf, onExportCsv }: FileActions) {
  const { row } = useBoardMenuRow();
  const labs = useLabs();
  return (
    <div className="board-menu sub" role="menu" aria-label="Файл">
      {row('download', 'Сохранить как…', { onClick: onSaveBoardAs })}
      {row(<PanelIcon name="plus" className="menu-icon" />, 'Создать новый', { onClick: onNewBoard })}
      {row('upload', 'Загрузить доску', { onClick: onLoadBoard })}
      {row('clock-l', 'Недавнее', { more: <Recent /> })}
      {labs.csvImport && row('import', 'Импорт', { onClick: onImport })}
      {row('export', 'Экспорт', { more: <ExportMenu png={labs.export ? onExportPng : undefined} pdf={labs.pdf ? onExportPdf : undefined} csv={labs.csvExport ? onExportCsv : undefined} /> })}
    </div>
  );
}

function InterfaceMenu({ onPreview, onSave, onApplyPreset, onUpdatePreset, onDeletePreset, dark, onDark }: { onPreview?: () => void; onSave?: () => void; onApplyPreset?: (id: string) => void; onUpdatePreset?: () => void; onDeletePreset?: DeletePreset; dark: boolean; onDark?: () => void }) {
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
      {row('Пресеты', arrow, undefined, <PresetsMenu onSave={onSave} onApply={onApplyPreset} onUpdate={onUpdatePreset} onDelete={onDeletePreset} />)}
      {labs.customize && <div className="menu-item" onPointerEnter={() => hover(null)}>
        <div className="menu-row has-hint" role="menuitem" tabIndex={0} onClick={() => setCustomize(!customize)}
          onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setCustomize(!customize); } }}>
          <span>Режим настройки меню</span>
          <HintButton className="menu-setting-hint" text={"Режим настройки меню позволяет перетаскивать иконки внутри панели и между левой и дополнительной панелями. Также вы можете изменять размеры и положение панелей.\n\nРекомендуем отключать этот режим после настройки, чтобы он не мешал комфортно работать."} />
          <Switch on={customize} />
        </div>
      </div>}
      {row('Дополнительная панель', <Switch on={rightPanel} />, () => setRightPanel(!rightPanel))}
      {row('Темная тема', <Switch on={dark} />, onDark)}
      {dark && onPreview && row('Настройка тёмной темы', <PanelIcon name="palette" className="menu-icon" />, onPreview)}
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

function PresetsMenu({ onSave, onApply, onUpdate, onDelete }: { onSave?: () => void; onApply?: (id: string) => void; onUpdate?: () => void; onDelete?: DeletePreset }) {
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
            <span translate={row.deletable ? "no" : undefined} style={row.id === presets.modifiedId ? { fontStyle: 'italic' } : undefined}>{row.label}</span>
            <PanelIcon name="check-m" style={row.active ? undefined : { visibility: 'hidden' }} />
          </button>
          {row.remove && <button className="preset-delete menu-delete" title="Удалить пресет" aria-label={`Удалить пресет «${row.label}»`}
            onClick={(event) => { event.stopPropagation(); row.remove?.(event.currentTarget.getBoundingClientRect()); }}><PanelIcon name="cross" /></button>}
        </div>
      ))}
      {presets.modifiedId && <>
        <div className="menu-line" />
        <div className="menu-item"><button className="menu-row task-check" role="menuitem" onClick={onUpdate}>
          <span>Обновить текущий</span><PanelIcon name="check-m" style={{ visibility: 'hidden' }} />
        </button></div>
      </>}
    </div>
  );
}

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
        <div key={b.id} className="menu-item"><button className="menu-row" role="menuitem" onClick={() => open(b.id)}><span translate={b.title ? "no" : undefined}>{nameOf(b)}</span></button></div>
      )) : <div className="menu-item"><span className="menu-row light">Пока пусто</span></div>}
    </div>
  );
}

function ExportMenu({ png, pdf, csv }: { png?: () => void; pdf?: () => void; csv?: () => void }) {
  return (
    <div className="board-menu sub plain" role="menu" aria-label="Экспорт">
      {png && <div className="menu-item"><button className="menu-row" role="menuitem" onClick={png}><span>Экспорт в PNG</span></button></div>}
      {pdf && <div className="menu-item"><button className="menu-row" role="menuitem" onClick={pdf}><span>Экспорт в PDF</span></button></div>}
      {csv && <div className="menu-item"><button className="menu-row" role="menuitem" onClick={csv}><span>Экспорт в CSV</span></button></div>}
    </div>
  );
}
