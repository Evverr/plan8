import { useEscape } from './useEscape';
import { popupText } from './popupText';
import { useEffect, useReducer, useRef, useState } from 'react';
import { clock, MAX_SECONDS, startRecording, type AudioNote, type Recording } from '../canvas/audio';
import { Glyph } from './glyphs';
import micIcon from './recorder/mic.svg';
import { PanelHeading } from './PanelHeading';

type State =
  | { kind: 'idle' }
  | { kind: 'starting' }
  | { kind: 'recording'; rec: Recording; paused: boolean }
  | { kind: 'saving'; elapsed: number }
  | { kind: 'limit'; note: AudioNote }
  | { kind: 'recorded'; note: AudioNote }
  | { kind: 'error'; message: string };

/** Bars in the live loudness meter. */
const METER = 16;

/**
 * Records an audio note next to the tool rail (Figma "Frame 12" for its start): start, watch the meter and the clock, stop (or hit
 * the three-minute limit), listen back, then put it on the board or record again. Closing the
 * panel throws away a recording in progress.
 */
/** (`at`: the rail's button dropped on the board there, a screen point: it opens round it, kept on the screen.) */
export function AudioRecorder({ onAdd, onClose, at }: { onAdd: (note: AudioNote) => void; onClose: () => void; at?: { x: number; y: number } | null }) {
  const [state, setState] = useState<State>({ kind: 'idle' });
  // Closing would discard a live or unsaved recording. Keep that an explicit action.
  const showPreview = () => {
    if (state.kind === 'limit') setState({ kind: 'recorded', note: state.note });
  };
  useEscape(true, () => {
    if (state.kind === 'limit') showPreview();
    else if (state.kind === 'idle' || state.kind === 'error') onClose();
  });
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const levels = useRef<number[]>(Array(METER).fill(0));
  const live = useRef(state);
  live.current = state;

  useEffect(() => () => { if (live.current.kind === 'recording') live.current.rec.cancel(); }, []);

  const start = async () => {
    setState({ kind: 'starting' });
    try {
      const rec = await startRecording();
      levels.current = Array(METER).fill(0);
      setState({ kind: 'recording', rec, paused: false });
    } catch {
      setState({ kind: 'error', message: 'Нет доступа к микрофону. Разрешите его в настройках браузера и попробуйте снова.' });
    }
  };
  const togglePause = () => {
    const s = live.current;
    if (s.kind !== 'recording') return;
    if (s.paused) s.rec.resume();
    else s.rec.pause();
    setState({ ...s, paused: !s.paused });
  };
  const stop = async (atLimit = false) => {
    const s = live.current;
    if (s.kind !== 'recording') return;
    live.current = { kind: 'saving', elapsed: s.rec.elapsed() };
    setState(live.current);
    try {
      const note = await s.rec.stop();
      setState({ kind: atLimit ? 'limit' : 'recorded', note });
    } catch {
      setState({ kind: 'error', message: 'Не получилось сохранить запись.' });
    }
  };

  // While recording, the meter and the clock move every frame; the limit stops it.
  useEffect(() => {
    if (state.kind !== 'recording' || state.paused) return;
    let raf = 0, meterFrame = 0;
    const loop = () => {
      if (meterFrame++ % 3 === 0) levels.current = [...levels.current.slice(1), state.rec.level()];
      redraw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const limit = window.setTimeout(() => void stop(true), Math.max(0, MAX_SECONDS - state.rec.elapsed()) * 1000);
    return () => { cancelAnimationFrame(raf); window.clearTimeout(limit); };
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  const elapsed = state.kind === 'recording' ? state.rec.elapsed() : state.kind === 'saving' ? state.elapsed : 0;
  const recording = state.kind === 'recording' || state.kind === 'saving';
  const paused = state.kind === 'recording' && state.paused;
  const recorded = state.kind === 'recorded';
  const limited = state.kind === 'limit';
  const meter = levels.current.map((level) => Math.max(3, Math.round(level * 19)));
  return (
    <div className={`pop recorder${recording ? ' recording' : ''}${recorded ? ' recorded' : ''}${limited ? ' message-pop' : ''}`}
      role={limited ? 'alertdialog' : 'dialog'} aria-label="Аудиозаметка" aria-describedby={limited ? 'rec-limit' : undefined}
      style={at
        ? { left: Math.min(Math.max(at.x, 167), innerWidth - 167), top: Math.min(Math.max(at.y, 80), innerHeight - 80), right: 'auto', transform: 'translate(-50%, -50%)' }
        : { left: '50%', top: '50%', right: 'auto', transform: 'translate(-50%, -50%)' }}>
      {limited ? (
        <>
          <p id="rec-limit">{popupText(`Запись остановлена автоматически. Аудиозаметка может длиться до ${MAX_SECONDS / 60}\u00a0минут.`)}</p>
          <div><button className="btn primary" autoFocus onClick={showPreview}>Понятно</button></div>
        </>
      ) : <PanelHeading title="Аудиозаметка" onClose={onClose} />}
      {(state.kind === 'idle' || state.kind === 'starting') && (
        <>
          <button className="rec-mic" aria-label="Начать запись" disabled={state.kind === 'starting'} onClick={() => void start()}>
            <img src={micIcon} alt="" width={88} height={88} />
          </button>
          <button className="btn primary" disabled={state.kind === 'starting'} onClick={() => void start()}>Начать запись</button>
        </>
      )}
      {recording && (
        <>
          <img className="rec-live-mic" src={micIcon} alt="" width={89} height={89} />
          <div className="rec-meter rec-meter-left" aria-hidden="true">
            {meter.map((height, i) => <i key={i} style={{ height }} />)}
          </div>
          <div className="rec-meter rec-meter-right" aria-hidden="true">
            {[...meter].reverse().map((height, i) => <i key={i} style={{ height }} />)}
          </div>
          <div className="rec-clock">{clock(elapsed)}</div>
          <div className="row rec-actions">
            <button className="btn rec-pause-btn" disabled={state.kind === 'saving'} onClick={togglePause}>
              <span>{paused ? 'Продолжить' : 'Пауза'}</span>
              <span aria-hidden="true">Продолжить</span>
            </button>
            <button className="btn primary danger rec-stop-btn" disabled={state.kind === 'saving'} onClick={() => void stop()}>
              Завершить
            </button>
          </div>
        </>
      )}
      {state.kind === 'recorded' && (
        <>
          <AudioPreview note={state.note} />
          <div className="row">
            <button className="btn" onClick={() => setState({ kind: 'idle' })}>Заново</button>
            <button className="btn primary" onClick={() => onAdd(state.note)}>Добавить</button>
          </div>
        </>
      )}
      {state.kind === 'error' && (
        <>
          <p>{popupText(state.message)}</p>
          <div className="row"><button className="btn" onClick={() => void start()}>Попробовать снова</button></div>
        </>
      )}
    </div>
  );
}

/** The board's audio pill, with a thin preview-only outline. */
function AudioPreview({ note }: { note: AudioNote }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      if (audio.current) setPosition(audio.current.currentTime);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);
  useEffect(() => {
    const player = audio.current;
    return () => player?.pause();
  }, []);

  const toggle = () => {
    const el = audio.current;
    if (!el) return;
    if (el.paused) void el.play();
    else el.pause();
  };
  const progress = Math.min(1, position / (note.dur || 1));

  return (
    <div className="rec-preview-control">
      <audio ref={audio} className="rec-preview-audio" src={note.src} preload="metadata"
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setPosition(0); }} />
      <button className="rec-preview-play" aria-label={playing ? 'Пауза' : 'Воспроизвести'} onClick={toggle}>
        <Glyph id={playing ? 'pause-l' : 'play-l'} />
      </button>
      <span className="rec-preview-wave" aria-hidden="true">
        {note.peaks.map((peak, i) => <i key={i} className={i / note.peaks.length < progress ? 'played' : ''}
          style={{ height: Math.max(2, Math.round(peak * 25)) }} />)}
      </span>
      <span className="rec-preview-time">{clock(playing ? position : note.dur)}</span>
    </div>
  );
}
