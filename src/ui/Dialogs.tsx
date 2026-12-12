import { useLayoutEffect, useEffect, useRef, useState, type ReactNode } from 'react';
import { SETTINGS_LABS, setLab, useLabs } from '../labs/labs';
import { setZoomsWithKey, useZoomsWithKey, zoomKeyName } from '../labs/wheelZoom';
import { setGlass, useGlass } from '../labs/glass';
import { setDarkPanels, useDarkPanels } from '../labs/darkPanels';
import { readJSON, writeJSON, readText, writeText } from '../storage';
import { Switch } from './Switch';
import avatar from '../../assets/doodles/people/03-red-hair.png';

/** A big popup over a dimmed board: its title, a cross, and what it holds; Esc or a click on the dim
 *  closes it. */
export function Modal({ title, onClose, children, className = '', page, movable, keepOpenOutside, minimized, onMinimize, positionKey }: { positionKey?: string; minimized?: boolean; onMinimize?: () => void; keepOpenOutside?: boolean; movable?: boolean; title: string; onClose: () => void; children: ReactNode; className?: string; page?: boolean }) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = dialogRef.current;
    if (!movable || !box) return;
    let drag: {id:number; x:number; y:number; edge:string; rect:DOMRect; alt:boolean; lastX:number; lastY:number} | undefined;
    let position: {x:number; y:number; centered?:boolean} | undefined;
    const keepCenter = () => {
      if (position?.centered) return;
      const r = box.getBoundingClientRect();
      position = {x:r.left+r.width/2, y:r.top+r.height/2, centered:true};
    };
    const saved = positionKey ? readJSON<{x:number; y:number}>(positionKey) : null;
    if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
      position = {...saved, centered:true};
    }
    const place = () => {
      if (!position || !box.getClientRects().length) return;
      const r = box.getBoundingClientRect();
      const x = Math.max(0, Math.min(position.x - (position.centered ? r.width/2 : 0), window.innerWidth - r.width));
      const y = Math.max(0, Math.min(position.y - (position.centered ? r.height/2 : 0), window.innerHeight - r.height));
      // Layout offsets exclude the entrance animation and the previous translation.
      const dx = x - box.offsetLeft;
      const dy = y - box.offsetTop;
      box.style.translate = `${dx}px ${dy}px`;
    };
    const down = (e:PointerEvent) => {
      const target = e.target as Element;
      const handle = target.closest<HTMLElement>('[data-modal-resize]');
      const edge = handle?.dataset.modalResize ?? '';
      if (drag || e.button !== 0) return;
      if (!edge && target.closest('button, input, textarea, select, label, a, p, small, .pi, [data-modal-no-drag], [contenteditable], [role="button"], [role="scrollbar"]')) return;
      const scroll = target.closest<HTMLElement>('[role="log"]');
      if (scroll && scroll.scrollHeight > scroll.clientHeight && e.clientX >= scroll.getBoundingClientRect().right - 12) return;
      e.preventDefault();
      drag = {id:e.pointerId, edge, alt:e.altKey, lastX:e.clientX, lastY:e.clientY, rect:box.getBoundingClientRect(), x:e.clientX, y:e.clientY};
      (handle ?? box).setPointerCapture(e.pointerId);
    };
    const move = (e:PointerEvent) => {
      if (drag?.id !== e.pointerId) return;
      // Keep the current size and pointer anchor when Alt changes mid-drag.
      if (drag.edge && drag.alt !== e.altKey) {
        drag.rect = box.getBoundingClientRect();
        drag.x = drag.lastX;
        drag.y = drag.lastY;
        drag.alt = e.altKey;
      }
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
      const {edge, rect:r, alt} = drag;
      const x = e.clientX-drag.x, y = e.clientY-drag.y;
      if (edge) {
        const west = edge.includes('w'), north = edge.includes('n');
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const scale = alt ? 2 : 1;
        if (west || edge.includes('e')) {
          const limit = alt ? 2 * Math.min(cx, innerWidth - cx) : (west ? r.right : innerWidth - r.left);
          const width = Math.min(limit, Math.max(Math.min(420,r.width), r.width + scale * (west ? -x : x)));
          box.style.setProperty('--modal-width', width+'px');
        }
        if (north || edge.includes('s')) {
          const limit = alt ? 2 * Math.min(cy, innerHeight - cy) : (north ? r.bottom : innerHeight - r.top);
          const height = Math.min(limit, Math.max(Math.min(380,r.height), r.height + scale * (north ? -y : y)));
          box.style.setProperty('--modal-height', height+'px');
        }
        const size = box.getBoundingClientRect();
        position = alt ? {x:cx, y:cy, centered:true}
          : {x:west ? r.right-size.width : r.left, y:north ? r.bottom-size.height : r.top};
      } else {
        position = {x:r.left+x,y:r.top+y};
      }
      place();
    };
    const end = (e:PointerEvent) => {
      if (drag?.id !== e.pointerId) return;
      drag = undefined;
      // Both sizes share the last deliberately placed center, including after minimization.
      const rect = box.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      position = {x, y, centered:true};
      if (positionKey) writeJSON(positionKey, {x, y});
    };
    place();
    box.addEventListener('planx:modal-keep-center',keepCenter);
    box.addEventListener('pointerdown',down);
    box.addEventListener('pointermove',move);
    box.addEventListener('lostpointercapture',end);
    const observer = new ResizeObserver(place);
    observer.observe(box);
    window.addEventListener('resize',place);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize',place);
      box.removeEventListener('planx:modal-keep-center',keepCenter);
      box.removeEventListener('pointerdown',down);
      box.removeEventListener('pointermove',move);
      box.removeEventListener('lostpointercapture',end);
      box.style.removeProperty('translate');
    };
  }, [movable,page,positionKey]);
  useEffect(() => {
    if (page || minimized) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target instanceof Element && e.target.closest('dialog:modal'))) { e.stopPropagation(); (onMinimize ?? onClose)(); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose, page, minimized, onMinimize]);
  if (page) return (
    <section className={`page-view ${className}`} aria-label={title}>
      <h1>{title}</h1>
      <div className="modal-body">{children}</div>
    </section>
  );
  return (
    <div className="modal-dim" style={minimized ? {display:"none"} : undefined} onPointerDown={(e) => { if (!keepOpenOutside && e.target === e.currentTarget) (onMinimize ?? onClose)(); }}>
      <div ref={dialogRef} className={`modal ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          {onMinimize && <button className="ai-minimize" aria-label="Свернуть" title="Свернуть" onClick={onMinimize} />}
          <button className="modal-close" aria-label="Закрыть" onClick={onClose}>×</button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

/** What the profile keeps besides the name (the name is the one others see, see Connection). */
interface Profile { role: string; team: string; email: string; phone: string; zone: string; about: string }
const PROFILE_KEY = 'planx-profile';
const ZONES = ['Москва (UTC+3)', 'Калининград (UTC+2)', 'Екатеринбург (UTC+5)', 'Новосибирск (UTC+7)', 'Владивосток (UTC+10)', 'Лондон (UTC+0)', 'Берлин (UTC+1)'];

const AVATAR_KEY = 'planx-profile-avatar';

function ProfileAvatar() {
  const input = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState(() => readText(AVATAR_KEY) || avatar);
  const [error, setError] = useState('');
  const choose = async (file: File) => {
    setError('');
    const url = URL.createObjectURL(file);
    try {
      const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
      const png = [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v);
      const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
      if (!png && !jpeg) throw new Error();
      const image = new Image();
      image.src = url;
      await image.decode();
      const side = Math.min(image.naturalWidth, image.naturalHeight);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = Math.min(384, side);
      canvas.getContext('2d')!.drawImage(image, (image.naturalWidth - side) / 2,
        (image.naturalHeight - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL(png ? 'image/png' : 'image/jpeg', .92);
      writeText(AVATAR_KEY, data);
      if (readText(AVATAR_KEY) !== data) {
        setError('Не удалось сохранить фото в браузере.');
        return;
      }
      setPhoto(data);
    } catch {
      setError('Выберите изображение в формате JPEG или PNG.');
    } finally {
      URL.revokeObjectURL(url);
    }
  };
  return <div>
    <button type="button" className="profile-avatar-button" aria-label="Изменить фото профиля" onClick={() => input.current?.click()}>
      <img className="profile-avatar" src={photo} alt="" />
      <span aria-hidden="true" />
    </button>
    <input ref={input} hidden type="file" accept="image/jpeg,image/png" onChange={e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (file) void choose(file);
    }} />
    {error && <div role="alert">{error}</div>}
  </div>;
}

/** "Профиль" (the board menu): a character for a picture, the name others see and a few things about you,
 *  kept in this browser. */
export function ProfileDialog({ name, onRename, onClose, page }: { name: string; onRename: (n: string) => void; onClose: () => void; page?: boolean }) {
  const [me, setMe] = useState(name);
  const [p, setP] = useState<Profile>(() => ({ role: '', team: '', email: '', phone: '', zone: ZONES[0], about: '', ...readJSON<Partial<Profile>>(PROFILE_KEY) }));
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(p);
  const field = (k: keyof Profile) => ({ value: p[k], onChange: (e: { target: { value: string } }) => setP({ ...p, [k]: e.target.value }) });
  const cancel = () => { setMe(name); setP(saved); setEditing(false); };
  const save = () => {
    const nextName = me.trim() || name;
    writeJSON(PROFILE_KEY, p);
    if (nextName !== name) onRename(nextName);
    setMe(nextName);
    setSaved(p);
    setEditing(false);
  };
  const display = (placeholder = '') => ({ readOnly: !editing, placeholder: editing ? placeholder : 'Нет данных' });
  return (
    <Modal title="Профиль" onClose={onClose} className="profile" page={page}>
      <div className="profile-top">
        <ProfileAvatar />
        <div>
          <div className="profile-name" translate={me.trim() ? "no" : undefined}>{me.trim() || 'Без имени'}</div>
          <div className="profile-role" translate={p.role ? "no" : undefined}>{p.role || 'Должность не указана'}</div>
        </div>
      </div>
      <div className={editing ? "form-grid" : "form-grid profile-view"}>
        <label>Имя<input {...display()} value={me} maxLength={24} onChange={(e) => setMe(e.target.value)} /></label>
        <label>Должность<input {...display('Например, продакт-менеджер')} {...field('role')} /></label>
        <label>Команда<input {...display('Например, Мобильная разработка')} {...field('team')} /></label>
        <label>Часовой пояс<span className="select-field"><select disabled={!editing} {...field('zone')}>{ZONES.map((z) => <option key={z}>{z}</option>)}</select></span></label>
        <label>Почта<input type="email" {...display('name@company.ru')} {...field('email')} /></label>
        <label>Телефон<input type="tel" {...display('+7 900 000-00-00')} {...field('phone')} /></label>
        <label className="wide">О себе<textarea rows={3} {...display('Пара слов о себе')} {...field('about')} /></label>
      </div>
      <div className="modal-foot">
        {editing ? <>
          <button className="btn" onClick={cancel}>Отмена</button>
          <button className="btn primary" onClick={save}>Сохранить</button>
        </> : <button className="btn" onClick={() => setEditing(true)}>Изменить данные</button>}
      </div>
    </Modal>
  );
}

/** "Настройки" (the board menu): the theme and such, then the features still on trial with switches. */
export function SettingsDialog({ onClose, dark, onDark, page }: { onClose: () => void; dark: boolean; onDark: () => void; page?: boolean }) {
  const labs = useLabs(), byKey = useZoomsWithKey(), glass = useGlass(), darkPanels = useDarkPanels();
  return (
    <Modal title="Настройки" onClose={onClose} className="settings" page={page}>
      <div className="settings-list">
        <button className="settings-row" role="menuitemcheckbox" aria-checked={dark} onClick={onDark}>
          <span><b>Тёмная тема</b><i>Применяет тёмную тему к доске и панелям.</i></span>
          <Switch on={dark} />
        </button>
        <button className="settings-row" role="menuitemcheckbox" data-setting="wheel-zoom" aria-checked={byKey} onClick={() => setZoomsWithKey(!byKey)}>
          <span><b>{`Масштабирование с ${zoomKeyName()}`}</b><i>{`Удерживайте ${zoomKeyName()} и прокручивайте колесо, чтобы изменить масштаб. Без ${zoomKeyName()} колесо прокручивает доску по вертикали. Если настройка выключена, колесо меняет масштаб без клавиши.`}</i></span>
          <Switch on={byKey} />
        </button>
        <button className="settings-row" role="menuitemcheckbox" aria-checked={glass} onClick={() => setGlass(!glass)}>
          <span><b>Полупрозрачные панели и окна</b><i>Панели и всплывающие окна становятся полупрозрачными, а доска за ними размывается.</i></span>
          <Switch on={glass} />
        </button>
        <button className="settings-row" role="menuitemcheckbox" aria-checked={darkPanels} onClick={() => setDarkPanels(!darkPanels)}>
          <span><b>Тёмные панели</b><i>Применяет тёмную тему к панелям, меню и всплывающим окнам. Доска и её содержимое остаются светлыми.</i></span>
          <Switch on={darkPanels} />
        </button>
      </div>
      <div className="settings-list labs-list">
        {SETTINGS_LABS.map((l) => (
          <button key={l.id} className="settings-row" role="menuitemcheckbox" aria-checked={labs[l.id]} onClick={() => setLab(l.id, !labs[l.id])}>
            <span><b>{l.label}</b><i>{l.hint}</i></span>
            <Switch on={labs[l.id]} />
          </button>
        ))}
      </div>
    </Modal>
  );
}
