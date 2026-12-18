import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { ColorPicker } from '../ui/ColorPicker';
import { useFloatingPicker } from '../ui/useFloatingPicker';
import { drawScene, readTheme } from '../canvas/renderer';
import type { Editor } from '../editor/editor';
import { readJSON, writeJSON } from '../storage';
import { PanelIcon } from '../ui/PanelIcon';
import { useEscape } from '../ui/useEscape';
import { useTransientPanelDrag } from '../ui/transientPanelDrag';
import { boardControls, previewPaint, previewText, validDraft, type Draft } from './boardPreview';
import { previewColor, previewFill } from './previewPalettes';
import { homeControls } from './homePreview';
import { useDarkTheme } from './theme';
import './boardPreview.css';

const key = 'planx-local-dark-preview-v1';

function PreviewColour({ id, value, chip, onChange }: { id: string; chip?: string; value: string; onChange: (hex: string) => void }) {
  const { picking, setPicking, anchor, box, spot } = useFloatingPicker();
  return <>
    <button ref={anchor} id={id} className={chip ? 'bp-chip' : 'bp-colour'} aria-expanded={picking}
      title={chip} aria-label={chip}
      onClick={() => setPicking(!picking)}>
      {!chip && value}<span style={{ backgroundColor: value }} />
    </button>
    {picking && createPortal(
      <ColorPicker value={value} onChange={onChange} at={spot} box={box} />,
      document.body,
    )}
  </>;
}

type Target = { editor: Editor; shelf?: never } | { shelf: RefObject<HTMLElement>; editor?: never };

export default function BoardColorsPop({ editor, shelf, locale, onClose }: Target & {
  locale: 'ru' | 'en'; onClose: () => void;
}) {
  const lang = locale === 'en' ? 1 : 0;
  const title = lang ? 'Adjust dark theme' : 'Настройка тёмной темы';
  const panel = useRef<HTMLDivElement>(null);
  const drag = useTransientPanelDrag(panel, 'board-preview');
  useEscape(true, onClose);
  const dark = useDarkTheme();
  const [theme] = useState(readTheme);
  const [board] = useState(() => boardControls(theme));
  const [home] = useState(() => homeControls(getComputedStyle(document.documentElement), shelf?.current));
  const [all] = useState(() => [...board, ...home]);
  const [showBoard, setShowBoard] = useState(!!editor);
  const groups = showBoard ? board : home;
  const [expanded, setExpanded] = useState(new Set<string>());
  const resize = useRef<{ x: number; y: number; box: DOMRect } | null>(null);
  const [draft, setDraft] = useState(() => validDraft(all, readJSON<Draft>(key)));
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === key || !e.key) setDraft(validDraft(all, readJSON<Draft>(key)));
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [all]);
  const [copied, setCopied] = useState<Draft | null>(null);
  const [manual, setManual] = useState(false);
  const automatic = useMemo(() => {
    const fills: Record<string, string> = {};
    if (showBoard) previewPaint(board, draft)(() => {
      for (const { label, palettes } of board) {
        if (!palettes || !expanded.has(label[0])) continue;
        for (const row of palettes) for (const swatch of row.swatches) fills[swatch.id] = swatch.auto(theme);
      }
    });
    return fills;
  }, [showBoard, board, draft, theme, expanded]);
  const count = Object.keys(draft).length;
  const homeCount = Object.keys(draft).filter(id => id.startsWith('home-')).length;
  const reset = lang ? 'Reset' : 'Сбросить';

  // Light mode pauses the preview without losing the draft or the panel's position.
  useLayoutEffect(() => {
    if (!dark) return;
    if (!editor) {
      const changed = home.flatMap(g => g.fields).filter(f => draft[f.id] !== undefined);
      for (const f of changed) f.apply(draft[f.id]);
      return () => { for (const f of changed) f.apply(f.initial); };
    }
    const paint = previewPaint(board, draft);
    const fill = previewFill(draft), color = previewColor(draft);
    editor.previewScene = (ctx, scene) => paint(() => drawScene(ctx, { ...scene, theme: { ...theme, previewFill: fill, previewColor: color } }));
    editor.requestRender();
    return () => {
      editor.previewScene = null;
      editor.requestRender();
    };
  }, [dark, editor, board, home, theme, draft]);

  function change(next: Draft) {
    const values = validDraft(all, next);
    setManual(false);
    setDraft(values);
    writeJSON(key, values);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(previewText(all, draft, lang));
      setCopied(draft);
      setManual(false);
    } catch {
      setManual(true);
    }
  }

  return <div className="pop board-preview" ref={panel} data-transient-panel="" role="dialog" aria-label={title}
    translate="no" onPointerDownCapture={drag.onPointerDownCapture} onClickCapture={drag.onClickCapture}
    onKeyDown={e => e.stopPropagation()} onWheel={e => e.stopPropagation()}>
    <div className="bp-head">
      <PanelIcon name="moon" />
      <strong>{title}</strong>
      <button data-no-panel-drag="" aria-label={lang ? 'Close' : 'Закрыть'} onClick={onClose}><PanelIcon name="cross" /></button>
    </div>
    <div className="bp-tabs" data-no-panel-drag="">
      <button aria-pressed={showBoard} onClick={() => setShowBoard(true)}>
        {lang ? 'Canvas' : 'Холст'}{count > homeCount && ' · ' + (count - homeCount)}
      </button>
      <button aria-pressed={!showBoard} onClick={() => setShowBoard(false)}>
        {lang ? 'Home' : 'Главная'}{homeCount > 0 && ' · ' + homeCount}
      </button>
    </div>
    <div className="bp-groups" key={showBoard ? 'board' : 'home'} data-no-panel-drag="">
      {showBoard !== !!editor && <div className="bp-other">{showBoard
        ? (lang ? 'Open a board to preview these changes.' : 'Эти изменения видны на открытом холсте.')
        : (lang ? 'Go home to preview these changes.' : 'Эти изменения видны на главной.')}</div>}
      {groups.map(({ label, fields, palettes }, i) => {
        const edits = (palettes ? palettes.flatMap(p => p.swatches) : fields).filter(f => draft[f.id] !== undefined).length;
        const open = expanded.has(label[0]);
        return <details key={label[0]} open={palettes ? open : i < 2}
          onToggle={palettes ? e => {
            const visible = e.currentTarget.open;
            setExpanded(prev => {
              if (prev.has(label[0]) === visible) return prev;
              const next = new Set(prev);
              if (visible) next.add(label[0]); else next.delete(label[0]);
              return next;
            });
          } : undefined}>
          <summary><PanelIcon name="chevron-down" />{label[lang]}{edits > 0 && <span>{edits}</span>}</summary>
          {palettes && <div className="bp-palettes">
            {open && <>
              <p>{lang ? 'Original colours above. Click a colour below to adjust it for dark mode.'
                : 'Сверху исходные цвета. Нажмите на цвет в нижнем ряду, чтобы изменить его для тёмной темы.'}</p>
              {palettes.map(row => <div className="bp-palette" key={row.label[0]}>
                <div>{row.label[lang]}</div>
                <div className="bp-swatches" style={{ gridTemplateColumns: 'repeat(' + row.swatches.length + ', minmax(0, 1fr))' }}>
                  {row.swatches.map(({ id, source }) => {
                    const changed = draft[id] !== undefined;
                    const value = String(draft[id] ?? automatic[id]);
                    const name = row.label[lang] + ' · ' + source;
                    const restore = (lang ? 'Restore automatic colour' : 'Вернуть автоматический цвет') + ' · ' + automatic[id];
                    return <div key={id} data-edited={changed}>
                      <span title={source} style={{ backgroundColor: source }} />
                      <PreviewColour id={'bp-' + id} chip={name + ' → ' + value} value={value}
                        onChange={hex => change({ ...draft, [id]: hex })} />
                      {changed && <button className="bp-auto" title={restore} aria-label={restore + ' · ' + name}
                        onClick={() => {
                          const next = { ...draft };
                          delete next[id];
                          change(next);
                        }}><PanelIcon name="undo" /></button>}
                    </div>;
                  })}
                </div>
              </div>)}
            </>}
          </div>}
          {fields.map(f => {
            const value = draft[f.id] ?? f.initial;
            const changed = draft[f.id] !== undefined;
            const name = f.label[lang];
            return <div key={f.id} className="bp-field" data-edited={changed}>
              <label htmlFor={'bp-' + f.id}>{name}</label>
              {(typeof value === 'number' || changed) && <button disabled={!changed} aria-label={reset + ' · ' + name}
                title={changed ? reset + ' · ' + f.initial + f.unit : undefined}
                onClick={() => change({ ...draft, [f.id]: f.initial })}>
                {typeof value === 'number' ? value + f.unit : <PanelIcon name="undo" />}
              </button>}
              {typeof value === 'number'
                ? <input id={'bp-' + f.id} type="range" min={0} max={f.max} value={value}
                    style={{ backgroundSize: (value / f.max! * 100) + '% 4px, 100% 4px' }}
                    aria-valuetext={value + f.unit} onChange={e => change({ ...draft, [f.id]: e.target.valueAsNumber })} />
                : <PreviewColour id={'bp-' + f.id} value={value} onChange={hex => change({ ...draft, [f.id]: hex })} />}
            </div>;
          })}
        </details>;
      })}
    </div>
    {manual && <textarea readOnly data-no-panel-drag="" aria-label={lang ? 'Copy manually' : 'Скопируйте вручную'}
      onFocus={e => e.target.select()} value={previewText(all, draft, lang)} />}
    <div className="bp-actions" data-no-panel-drag="">
      <div className="bp-resize" title={lang ? 'Resize' : 'Изменить размер'}
        onPointerDown={e => {
          if (e.button !== 0 || !panel.current) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          resize.current = { x: e.clientX, y: e.clientY, box: panel.current.getBoundingClientRect() };
        }}
        onPointerMove={e => {
          const start = resize.current, el = panel.current;
          if (!start || !el || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const { box, x, y } = start;
          el.style.width = Math.min(box.right - 8, Math.max(340, box.width + x - e.clientX)) + 'px';
          el.style.height = Math.min(innerHeight - box.top - 8, Math.max(320, box.height + e.clientY - y)) + 'px';
        }}
        onLostPointerCapture={() => { resize.current = null; }} />
      <button disabled={!count} onClick={() => change({})}>{lang ? 'Reset all' : 'Сбросить всё'}</button>
      <button className="bp-copy" disabled={!count} onClick={copy} aria-live="polite">
        {copied === draft ? (lang ? 'Copied' : 'Скопировано') : (lang ? 'Copy changes' : 'Скопировать изменения')}
        {count > 0 && ' · ' + count}
      </button>
    </div>
  </div>;
}
