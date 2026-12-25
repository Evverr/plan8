import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { drawSlide } from '../canvas/renderer';
import { onPictureLoad } from '../canvas/pictures';
import { onEmojiLoad } from '../emoji/emoji';
import type { Editor } from '../editor/editor';
import { fileName, saveFile } from '../files';
import { peekView } from '../editor/frames';
import { interfaceText as tr } from '../i18n/english';
import { frameTitleBox, frameTitleVisible, hasFramePlaque } from '../model/frame';
import type { Item } from '../model/types';
import { PanelIcon, type PanelIconName } from '../ui/PanelIcon';
import { useEscape } from '../ui/useEscape';
import { layersVersion } from './layers';
import { slideTheme, visibleSlides } from './slideScene';
import { paintSlidePaper, slidePlayback } from './slidePlayback';
import { importPptx, exportPptx } from './pptx';
import { pagesTurned } from './docPage';
import { activePresentation, activeSlide, addSlide, canEditSlides, moveSlide, removeSlide, showSlide, slideStripOpen } from './presentation';
import { layerRoot } from './sideViewport';
import './presentation.css';

interface DeckProps { editor: Editor; deck: Item; selected: boolean }

function SlideCanvas({ editor, deck, members, step = 0, ready }: Pick<DeckProps, 'editor' | 'deck'> & {
  members: Set<string>; step?: number; ready?: (count: number) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const playback = useRef<ReturnType<typeof slidePlayback>>();
  useLayoutEffect(() => {
    const canvas = ref.current!, ctx = canvas.getContext('2d');
    if (!ctx) return;
    let paintedScale = 0;
    const paint = () => {
      const dpr = window.devicePixelRatio || 1;
      paintedScale = dpr;
      // The stage can have fractional CSS dimensions. Round only the actual device pixels.
      const box = ready ? canvas.getBoundingClientRect() : null;
      const width = Math.round((box?.width ?? canvas.clientWidth) * dpr);
      const height = Math.round((box?.height ?? canvas.clientHeight) * dpr);
      if (!width || !height) return;
      const theme = slideTheme();
      const scene = peekView(editor.board, deck.id, theme, width / dpr, height / dpr, dpr, 0, 0, members);
      if (!scene) return;
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      if (ready && deck.slidePlayback) {
        playback.current ??= slidePlayback(ctx, deck, scene, ready);
        playback.current.redraw(scene);
      } else {
        paintSlidePaper(ctx, deck, scene);
        drawSlide(ctx, scene);
      }
    };
    paint();
    const observer = new ResizeObserver(paint);
    if ('devicePixelContentBoxSize' in ResizeObserverEntry.prototype)
      observer.observe(canvas, { box: 'device-pixel-content-box' });
    else observer.observe(canvas);
    // Chromium can change DPR without either a resize or a media-query event.
    // Check only the single live stage, never the strip of thumbnails.
    const monitor = ready && window.setInterval(() => {
      if (paintedScale !== (window.devicePixelRatio || 1)) paint();
    }, 250);
    const theme = new MutationObserver(paint);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const picture = onPictureLoad(paint), emoji = onEmojiLoad(paint);
    document.fonts.addEventListener('loadingdone', paint);
    return () => {
      playback.current?.stop();
      playback.current = undefined;
      window.clearInterval(monitor);
      document.fonts.removeEventListener('loadingdone', paint);
      observer.disconnect(); theme.disconnect(); picture(); emoji();
    };
  }, [editor, deck, members, ready]);
  useLayoutEffect(() => { playback.current?.seek(step); }, [editor, deck, members, ready, step]);
  return <canvas ref={ref} aria-hidden="true" />;
}

function Action({ icon, title, run, disabled }: {
  icon: PanelIconName; title: string; run: () => void; disabled?: boolean;
}) {
  return <button type="button" title={tr(title)} aria-label={tr(title)} disabled={disabled} onClick={run}>
    <PanelIcon name={icon} />
  </button>;
}

function SlideActions({ editor, deck, stripBottom, picked, duplicate, onDelete, onPlay, children }: Pick<DeckProps, 'editor' | 'deck'> & {
  stripBottom: number; picked: string[]; duplicate: () => void; onDelete: () => void; onPlay: () => void; children: ReactNode;
}) {
  const canEdit = canEditSlides(editor, deck);
  const picker = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  useEscape(open, () => { setOpen(false); trigger.current?.focus({ preventScroll: true }); });
  useLayoutEffect(() => {
    // Keep the whole menu accessible when the strip is short or near the top.
    const el = menu.current;
    if (el) el.style.bottom = Math.min(0, stripBottom - el.offsetHeight - 8) + 'px';
  }, [open, canEdit, stripBottom]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!trigger.current?.contains(e.target as Node) && !menu.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', outside, true);
    return () => window.removeEventListener('pointerdown', outside, true);
  }, [open]);
  const transfer = async (file: File | 'html' | 'pptx') => {
    if (busy) return;
    setBusy(true);
    try {
      if (file === 'pptx') await exportPptx(editor, deck.id);
      else if (file === 'html') {
        try {
          const { writeSlideHtml } = await import('./slideHtml');
          const current = editor.board.get(deck.id);
          if (current?.slides?.length) saveFile(await writeSlideHtml(editor, current), fileName(editor, 'html', current.text));
        } catch {
          window.dispatchEvent(new CustomEvent('planx:toast', { detail: { text: tr('Не удалось сохранить презентацию в HTML'), bottom: true } }));
        }
      } else await importPptx(editor, file, deck, deck.id);
    } finally { setBusy(false); }
  };
  const askExport = () => {
    setOpen(false);
    window.dispatchEvent(new CustomEvent('planx:confirm', { detail: {
      text: tr('В каком формате сохранить презентацию?'), anchor: trigger.current?.getBoundingClientRect(),
      beside: true, messageLayout: true,
      alt: 'HTML', altRun: () => void transfer('html'), action: 'PPTX', ok: () => void transfer('pptx'),
    } }));
  };
  const settings = () => {
    setOpen(false);
    editor.stopEditing();
    editor.setSelection([deck.id], false);
    window.dispatchEvent(new CustomEvent('planx:item-params', { detail: trigger.current }));
  };
  const label = tr('Меню презентации');
  return <>
    <div className="slide-buttons slide-actions" aria-busy={busy}>
      {children}
      <button type="button" ref={trigger} aria-label={label} title={label} aria-expanded={open} aria-haspopup="menu"
        disabled={busy} onClick={() => setOpen(!open)}><PanelIcon name="burger" /></button>
      {canEdit && <input ref={picker} type="file" hidden accept=".pptx" onChange={e => {
        const file = e.currentTarget.files?.[0];
        e.currentTarget.value = '';
        if (file) void transfer(file);
      }} />}
    </div>
    {open && <div ref={menu} className="board-menu plain slide-file-menu" role="menu" aria-label={label}>
      <button className="menu-row" type="button" role="menuitem" onClick={onPlay}>
        {tr('Включить презентацию')}
      </button>
      {canEdit && <>
        <button className="menu-row" type="button" role="menuitem" onClick={settings}>
          {tr('Параметры презентации')}
        </button>
        <div className="menu-line" role="separator" />
        <button className="menu-row danger" type="button" role="menuitem" disabled={picked.length >= deck.slides!.length}
          onClick={() => { setOpen(false); onDelete(); }}>
          {tr(picked.length > 1 ? 'Удалить слайды' : 'Удалить слайд')}
        </button>
        <button className="menu-row" type="button" role="menuitem"
          onClick={() => { setOpen(false); addSlide(editor, deck.id); }}>{tr('Добавить слайд')}</button>
        <button className="menu-row" type="button" role="menuitem"
          onClick={() => { setOpen(false); duplicate(); }}>
          {tr(picked.length > 1 ? 'Дублировать слайды' : 'Дублировать слайд')}
        </button>
        <div className="menu-line" role="separator" />
        <button className="menu-row" type="button" role="menuitem" title={tr('Вставить слайды из PPTX')}
          onClick={() => { setOpen(false); picker.current?.click(); }}>{tr('Импорт')}</button>
      </>}
      <button className="menu-row" type="button" role="menuitem" onClick={askExport}>{tr('Экспорт')}</button>
    </div>}
  </>;
}

function Deck({ editor, deck, selected }: DeckProps) {
  const { board, cam } = editor;
  const slides = deck.slides!, key = activeSlide(board, deck), index = slides.indexOf(key);
  const [playing, setPlaying] = useState(false);
  // A local adjustment to this deck's strip, independent of the shared slide dimensions.
  const [stripExtra, setStripExtra] = useState(0);
  const [stripColumns, setStripColumns] = useState(1);
  const [cursor, setCursor] = useState(0);
  const [steps, setSteps] = useState(0);
  const manual = playing && deck.slidePlayback === 'click';
  const last = manual ? Math.max(0, steps - 1) : 0;
  const step = Math.min(last, cursor);
  const stage = useRef<HTMLDivElement>(null);
  const version = board.getVersion(), layers = layersVersion(), pages = pagesTurned();
  const groups = useMemo(() => selected || playing ? visibleSlides(board, deck) : null,
    [board, deck, version, selected, playing, layers, pages]);
  const go = (i: number, end = false) => {
    if (!slides[i]) return;
    setCursor(end ? Infinity : 0);
    if (i !== index) {
      setSteps(0);
      showSlide(editor, deck.id, slides[i]);
    }
  };
  const advance = (dir: number) => {
    if (manual && !steps) return;
    if (step + dir >= 0 && step + dir <= last) setCursor(step + dir);
    else go(index + dir, dir < 0);
  };
  const start = () => {
    editor.stopEditing();
    setSteps(0);
    setCursor(0);
    showSlide(editor, deck.id, key);
    flushSync(() => setPlaying(true));
    stage.current?.focus();
    // An embedded board may only be allowed to fill its own window.
    if (document.fullscreenEnabled && !document.fullscreenElement)
      void stage.current?.requestFullscreen?.().catch(() => {});
  };
  const exit = () => {
    if (document.fullscreenElement === stage.current && stage.current) void document.exitFullscreen().catch(() => {});
    setPlaying(false);
  };
  useEffect(() => {
    if (!playing) return;
    const screen = stage.current;
    const fullscreen = () => { if (!document.fullscreenElement) setPlaying(false); };
    const onKey = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.type === 'keyup' || e.key === 'Tab') return;
      if (e.key === 'Escape') exit();
      else if (['ArrowRight','ArrowDown','PageDown',' '].includes(e.key)) advance(1);
      else if (['ArrowLeft','ArrowUp','PageUp'].includes(e.key)) advance(-1);
      else if (e.key === 'Home') go(0);
      else if (e.key === 'End') go(slides.length - 1, true);
      else return;
      e.preventDefault();
    };
    document.addEventListener('fullscreenchange', fullscreen);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    return () => {
      document.removeEventListener('fullscreenchange', fullscreen);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
      if (screen && !screen.isConnected && document.fullscreenElement === screen) void document.exitFullscreen().catch(() => {});
    };
  }, [playing, key, slides, manual, steps, step]);
  const { x, y } = editor.toScreen(deck), w = deck.w * cam.z, h = deck.h * cam.z;
  const offscreen = x + w < 0 || y + h < 0 || x > innerWidth || y > innerHeight + 50;
  const pager = <>
    <Action title={step ? 'Предыдущий шаг' : 'Предыдущий слайд'} icon="chevron-left" disabled={!index && !step} run={() => advance(-1)} />
    <span aria-live="polite" data-long={slides.length >= 100 || undefined}>{index + 1} / {slides.length}</span>
    <Action title={step < last ? 'Следующий шаг' : 'Следующий слайд'} icon="chevron-left" disabled={index === slides.length - 1 && step === last} run={() => advance(1)} />
  </>;
  if (playing && groups) return createPortal(
    <div className="slide-stage" ref={stage} tabIndex={-1} role="dialog" aria-modal="true" aria-label={tr('Презентация')}
      onClick={e => { if (deck.slidePlayback && !(e.target as Element).closest('.slide-buttons')) advance(1); }}>
      <SlideCanvas key={key} editor={editor} deck={deck} members={groups.get(key)!} step={step} ready={setSteps} />
      <div className="slide-buttons">{pager}<Action title="Завершить показ" icon="cross" run={exit} /></div>
    </div>, document.body);

  if (offscreen) return null;
  const label = frameTitleBox(deck, 0, cam.z), pos = editor.toScreen(label), size = label.h * cam.z;
  const play = hasFramePlaque(deck) && frameTitleVisible(cam.z) && editor.editingId !== deck.id &&
    <button type="button" className="slide-title-play" aria-label={tr('Начать показ')} title={tr('Начать показ')}
      style={{ left: pos.x, top: pos.y, width: size, height: size }} onClick={start} />;
  return <>
    {play}
    {selected && groups && <SlideStrip editor={editor} deck={deck} groups={groups} x={x} y={y} h={h} onPlay={start}
      extra={stripExtra} onResize={setStripExtra} wantedColumns={stripColumns} onColumns={setStripColumns}>{pager}</SlideStrip>}
  </>;
}

type SlideDrag = {
  key: string; ids: string[]; x: number; y: number; dx: number; dy: number; copy: boolean; shift: boolean;
  target?: number; insert?: number; duplicate?: boolean;
};

const THUMB_WIDTH = 106, THUMB_GAP = 8;
const STRIP_WIDTH = THUMB_WIDTH + 20, COLUMN_STEP = THUMB_WIDTH + THUMB_GAP;

type StripAxis = { value: number; min: number; max: number; change: (value: number) => void };

function StripEdge({ side, width, height }: {
  side: 'left' | 'bottom' | 'top-left' | 'bottom-left'; width: StripAxis; height: StripAxis;
}) {
  const drag = useRef<{ x: number; y: number; width: number; height: number }>();
  const left = side === 'left', bottom = side === 'bottom';
  const axis = left ? width : height;
  const update = (axis: StripAxis, next: number) => {
    const value = Math.max(axis.min, Math.min(axis.max, next));
    if (value !== axis.value) axis.change(value);
  };
  // The two focusable edges provide keyboard access to both axes.
  const control = left || bottom ? {
    className: left ? 'slide-strip-width' : 'slide-strip-resize', role: 'separator', tabIndex: 0,
    'aria-orientation': left ? 'vertical' as const : 'horizontal' as const,
    'aria-label': tr(left ? 'Столбцы миниатюр' : 'Высота панели слайдов'),
    'aria-valuemin': Math.round(axis.min), 'aria-valuemax': Math.round(axis.max), 'aria-valuenow': Math.round(axis.value),
  } : { className: 'slide-strip-corner ' + side, 'aria-hidden': true };
  return <div {...control}
    onPointerDown={e => {
      if (e.button !== 0 || !e.isPrimary) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { x: e.clientX, y: e.clientY, width: width.value, height: height.value };
    }}
    onPointerMove={e => {
      const start = drag.current;
      if (!start || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
      if (!bottom) update(width, start.width + Math.round((start.x - e.clientX) / COLUMN_STEP));
      if (!left) update(height, start.height + (side === 'top-left' ? -2 : 2) * (e.clientY - start.y));
    }}
    onLostPointerCapture={() => { drag.current = undefined; }}
    onKeyDown={e => {
      const more = left ? 'ArrowLeft' : 'ArrowDown', less = left ? 'ArrowRight' : 'ArrowUp';
      if (e.key !== more && e.key !== less) return;
      e.preventDefault();
      e.stopPropagation();
      update(axis, axis.value + (e.key === more ? 1 : -1) * (left ? 1 : 2));
    }} />;
}

function SlideStrip({ editor, deck, groups, x, y, h, extra, onResize, wantedColumns, onColumns, onPlay, children }: Pick<DeckProps, 'editor' | 'deck'> & {
  groups: Map<string, Set<string>>; x: number; y: number; h: number; onPlay: () => void; children: ReactNode;
  extra: number; onResize: (extra: number) => void;
  wantedColumns: number; onColumns: (count: number) => void;
}) {
  const slides = deck.slides!, key = activeSlide(editor.board, deck), index = slides.indexOf(key);
  const canEdit = canEditSlides(editor, deck);
  const strip = useRef<HTMLDivElement>(null), list = useRef<HTMLDivElement>(null);
  const drag = useRef<SlideDrag>();
  const skipClick = useRef(false);
  const [over, setOver] = useState<number | null>(null);
  const [ghost, setGhost] = useState<{ id: string; count: number; left: number; top: number; width: number; height: number; line: React.CSSProperties }>();
  const [range, setRange] = useState<{ anchor: string; end: string; ids: string[] }>();
  const keys = range && range.end === key && editor.selection.has(deck.id) ? new Set(range.ids) : null;
  // The slide on the canvas is not a keyboard selection until its preview is picked.
  const picked = keys ? slides.filter(id => keys.has(id)) : [];
  const actionIds = keys ? picked : [key];
  const askDelete = (ids: string[]) => {
    if (!canEdit || ids.length >= slides.length || !strip.current) return;
    window.dispatchEvent(new CustomEvent('planx:confirm', { detail: {
      anchor: strip.current.getBoundingClientRect(), beside: true,
      text: tr(ids.length > 1 ? 'Удалить выбранные слайды со всеми объектами?' : 'Удалить слайд со всеми объектами?'),
      action: tr('Удалить'), danger: true, ok: () => removeSlide(editor, deck.id, ids),
    } }));
  };
  const start = drag.current?.shift ? slides.indexOf(drag.current.key) : -1;
  const marked = new Set(start >= 0 && over !== null
    ? slides.slice(Math.min(start, over), Math.max(start, over) + 1) : picked);
  const pick = (anchor: string, end: string) => {
    const a = slides.indexOf(anchor), b = slides.indexOf(end);
    setRange(a < 0 ? undefined : {
      anchor, end, ids: slides.slice(Math.min(a, b), Math.max(a, b) + 1),
    });
    showSlide(editor, deck.id, end);
  };
  const refocus = useRef(false);
  const duplicate = (ids: string[], at = slides.indexOf(ids[ids.length - 1]) + 1) => {
    const inserted = addSlide(editor, deck.id, { source: ids, at });
    if (!inserted) return;
    refocus.current = true;
    const first = inserted[0], last = inserted[inserted.length - 1];
    setRange({
      anchor: key === ids[0] ? last : first, end: key === ids[0] ? first : last, ids: inserted,
    });
  };
  useEffect(() => {
    if (!range) return;
    if (range.end !== key || !editor.selection.has(deck.id)) { setRange(undefined); return; }
    const outside = (e: PointerEvent) => {
      if (!strip.current?.contains(e.target as Node) && !(e.target as Element).closest('.confirm')) setRange(undefined);
    };
    window.addEventListener('pointerdown', outside, true);
    return () => window.removeEventListener('pointerdown', outside, true);
  }, [range, key, editor, deck.id, editor.selection]);
  const minHeight = Math.min(h, innerHeight - 16);
  const centre = Math.max(8 + minHeight / 2, Math.min(y + h / 2, innerHeight - 8 - minHeight / 2));
  // Keep the midpoint fixed. Each edge travels as far as the pointer.
  const maxHeight = 2 * (Math.min(centre, innerHeight - centre) - 8);
  const stripHeight = Math.max(minHeight, Math.min(minHeight + extra, maxHeight));
  const stripTop = centre - stripHeight / 2;
  // Keep the edge beside the slide anchored. Reserve space for the left tool rail.
  const stripRight = Math.max(70 + STRIP_WIDTH, Math.min(x - 16, innerWidth - 8));
  const maxColumns = 1 + Math.floor((stripRight - STRIP_WIDTH - 70) / COLUMN_STEP);
  const columns = Math.min(wantedColumns, maxColumns);
  const stripWidth = STRIP_WIDTH + (columns - 1) * COLUMN_STEP, stripLeft = stripRight - stripWidth;
  // At very low zoom even one thumbnail and the footer cannot fit together.
  // Scroll them as a single list instead of covering the thumbnail.
  const compact = stripHeight < 127;
  useLayoutEffect(() => {
    const panel = strip.current, previews = list.current;
    if (!panel || !previews) return;
    const scroller = compact ? previews.parentElement! : previews;
    const wheel = (e: WheelEvent) => {
      const target = e.target as Element;
      if (target.closest('.slide-file-menu')) return;
      if (e.metaKey || e.ctrlKey || scroller.scrollHeight <= scroller.clientHeight) {
        editor.wheel(e, editor.local(e), 'zoom');
      } else if (!scroller.contains(target)) {
        // Padding and footer belong to the strip too. Inside it keep native scrolling.
        e.preventDefault();
        const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? scroller.clientHeight : 1;
        scroller.scrollTop += e.deltaY * unit;
      }
    };
    panel.addEventListener('wheel', wheel, { passive: false });
    return () => panel.removeEventListener('wheel', wheel);
  }, [editor, compact]);
  useLayoutEffect(() => {
    const el = list.current?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!el) return;
    if (refocus.current || list.current?.contains(document.activeElement)) el.focus({ preventScroll: true });
    refocus.current = false;
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [key, index, stripHeight, columns]);
  const dropIndex = (x: number, y: number) => {
    const first = list.current!.children[0].getBoundingClientRect();
    const row = Math.max(0, Math.floor((y - first.top + THUMB_GAP / 2) / (first.height + THUMB_GAP)));
    const col = Math.max(0, Math.floor((x - first.left + THUMB_GAP / 2) / (first.width + THUMB_GAP)));
    return Math.min(slides.length - 1, row * columns + Math.min(columns - 1, col));
  };
  const cancelDrag = () => {
    drag.current = undefined;
    setOver(null);
    setGhost(undefined);
  };
  useEscape(!!ghost, () => { skipClick.current = true; cancelDrag(); });
  return <>
    <div ref={strip} className="pop slide-strip" role="group" aria-label={tr('Слайды')}
      style={{ left: stripLeft, top: stripTop, height: stripHeight, width: stripWidth, paddingBlock: compact ? Math.min(6, stripHeight / 10) : undefined }}
      data-menu-side={stripRight + 274 <= innerWidth ? 'right' : stripLeft > 266 ? 'left' : 'inside'}>
      <div className={compact ? 'slide-tray compact' : 'slide-tray'}>
        <div className="slide-list" ref={list} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, ${THUMB_WIDTH}px))`, gap: THUMB_GAP }}>
          {slides.map((id, i) => <div className="slide-cell" key={id}>
            <button type="button" className="slide-preview" aria-label={tr('Слайд') + ' ' + (i + 1)}
              aria-current={key === id} aria-pressed={marked.has(id)}
              onKeyDown={e => {
                const mod = e.metaKey || e.ctrlKey;
                if (e.key === 'Backspace' || e.key === 'Delete') {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!e.repeat && !drag.current) askDelete(marked.has(id) ? picked : [id]);
                  return;
                }
                const copyKey = mod && !e.altKey && e.code === 'KeyD';
                const arrow = !mod && e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown');
                if (e.shiftKey || (!copyKey && !arrow)) return;
                e.preventDefault();
                e.stopPropagation();
                if (!canEdit || e.repeat || drag.current) return;
                const ids = marked.has(id) ? picked : [id];
                duplicate(ids, e.key === 'ArrowUp' ? slides.indexOf(ids[0]) : undefined);
              }}
              onPointerDown={e => {
                skipClick.current = false;
                if (e.button || !canEdit) return;
                const rect = e.currentTarget.getBoundingClientRect();
                drag.current = { key: id, ids: marked.has(id) ? picked : [id],
                  x: e.clientX, y: e.clientY, dx: e.clientX - rect.left, dy: e.clientY - rect.top,
                  copy: e.altKey, shift: e.shiftKey && !e.altKey };
                e.currentTarget.focus({ preventScroll: true });
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={e => {
                const d = drag.current;
                if (!d || d.key !== id) return;
                const grid = columns > 1;
                if (d.target === undefined && Math.abs(e.clientY - d.y) < 5 && (!grid || Math.abs(e.clientX - d.x) < 5)) return;
                const el = compact ? list.current!.parentElement! : list.current!, box = el.getBoundingClientRect();
                if (e.clientY < box.top + 12) el.scrollTop -= 12;
                if (e.clientY > box.bottom - 12) el.scrollTop += 12;
                d.target = dropIndex(e.clientX, e.clientY);
                if (d.shift) {
                  setOver(d.target);
                  return;
                }
                const rect = list.current!.children[d.target].getBoundingClientRect();
                const distance = grid ? e.clientX - rect.left - rect.width / 2 : e.clientY - rect.top - rect.height / 2;
                const after = grid && e.clientY > rect.bottom + THUMB_GAP / 2 ||
                  (Math.abs(distance) < 1 ? (grid ? d.target > i : e.clientY > d.y) : distance > 0);
                d.insert = d.target + (after ? 1 : 0);
                d.duplicate = d.copy || e.altKey;
                const offset = (after ? THUMB_GAP / 2 : -THUMB_GAP / 2) - 1;
                const top = Math.max(box.top, rect.top);
                const line = grid ? {
                  left: Math.min(box.left + el.clientWidth - 2, (after ? rect.right : rect.left) + offset),
                  top, width: 2, height: Math.max(0, Math.min(box.bottom, rect.bottom) - top),
                } : {
                  left: rect.left, width: rect.width,
                  top: Math.max(box.top, Math.min(box.bottom - 2, (after ? rect.bottom : rect.top) + offset)),
                };
                setGhost({ id, count: d.ids.length, left: e.clientX - d.dx, top: e.clientY - d.dy, width: rect.width, height: rect.height,
                  line });
              }}
              onPointerUp={() => {
                const d = drag.current;
                cancelDrag();
                if (d?.target === undefined || d.key !== id) return;
                skipClick.current = true;
                if (d.shift) return pick(id, slides[d.target]);
                if (d.insert === undefined) return;
                if (d.duplicate) return duplicate(d.ids, d.insert);
                const moving = new Set(d.ids);
                const to = slides.slice(0, d.insert).filter(k => !moving.has(k)).length;
                if (d.ids.length === 1) setRange({ anchor: id, end: id, ids: d.ids });
                moveSlide(editor, deck.id, d.ids, to);
              }}
              onPointerCancel={cancelDrag}
              onClick={e => {
                // Pointer capture also clicks the source after a drop.
                if (e.detail && skipClick.current) return;
                pick(e.shiftKey && canEdit ? range?.anchor ?? key : id, id);
              }}>
              <SlideCanvas editor={editor} deck={deck} members={groups.get(id)!} />
              <span>{i + 1}</span>
            </button>
            {canEdit && <button type="button" className="slide-add" title={tr('Добавить слайд')} aria-label={tr('Добавить слайд')}
              onClick={() => addSlide(editor, deck.id, { after: id })} />}
          </div>)}
        </div>
        <SlideActions editor={editor} deck={deck} stripBottom={stripTop + stripHeight} onPlay={onPlay}
          picked={actionIds} duplicate={() => duplicate(actionIds)} onDelete={() => askDelete(actionIds)}>{children}</SlideActions>
      </div>
      {(['bottom', 'left', 'top-left', 'bottom-left'] as const).map(side =>
        <StripEdge key={side} side={side}
          height={{ value: stripHeight, min: minHeight, max: maxHeight, change: value => onResize(value - minHeight) }}
          width={{ value: columns, min: 1, max: maxColumns, change: onColumns }} />)}
    </div>
    {ghost && groups.has(ghost.id) && <>
      <div className="slide-drag-ghost" aria-hidden="true"
        style={{ left: ghost.left, top: ghost.top, width: ghost.width, height: ghost.height }}>
        <SlideCanvas editor={editor} deck={deck} members={groups.get(ghost.id)!} />
        {ghost.count > 1 && <span>{ghost.count}</span>}
      </div>
      <div className="slide-drop-line" aria-hidden="true" style={ghost.line} />
    </>}
  </>;
}

export function SlideControls({ editor }: { editor: Editor }) {
  const decks = editor.shown().filter(i => i.type === 'frame' && i.slides?.length && !i.fold && !i.host);
  if (!decks.length) return null;
  const active = activePresentation(editor, decks);
  // A press only previews the deck until release. Moving a child keeps the deck open.
  const holdingDeck = active && editor.selection.has(active.id) &&
    (editor.picking || (editor.gesture?.type === 'drag' && editor.gesture.moved));
  return createPortal(decks.map(deck => <Deck key={deck.id} editor={editor} deck={deck}
    selected={active === deck && !holdingDeck && slideStripOpen(editor.board, deck.id)} />), layerRoot());
}
