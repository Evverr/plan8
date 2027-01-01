import {useDesktopTool} from '../labs/desktopTools';
import { offlineApp } from '../offline';
import { nicknameColor, nicknameInitial, nicknameOnly } from '../labs/nicknameProfile';
import { ExternalAvatar } from '../labs/ExternalAvatar';
import { externalProfile, profileSnapshot, refreshProfile, subscribeProfile } from '../labs/profileSource';
import { AVATAR_KEY, AVATAR_CHANGE } from '../labs/opinionProfile';
import { useEscape } from './useEscape';
import { useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ADMIN_LABS, SETTINGS_LABS, setLab, useLabs, type LabId } from '../labs/labs';
import { setZoomsWithKey, useZoomsWithKey, zoomKeyName } from '../labs/wheelZoom';
import { setGlass, useGlass } from '../labs/glass';
import { setDarkPanels, useDarkPanels } from '../labs/darkPanels';
import { readJSON, writeJSON, readText, writeText } from '../storage';
import { useAccess } from '../labs/access';
import { Switch } from './Switch';
import { PanelIcon } from './PanelIcon';
import { interfaceText } from '../i18n/english';

/** A big popup over a dimmed board: its title, a cross, and what it holds; Esc or a click on the dim
 *  closes it. */
export function Modal({ title, onClose, children, className = '', page, movable, keepOpenOutside, nonModal, minimized, onMinimize, positionKey, iconClose, fadeOnClose }: { fadeOnClose?: boolean; iconClose?: boolean; positionKey?: string; minimized?: boolean; onMinimize?: () => void; keepOpenOutside?: boolean; nonModal?: boolean; movable?: boolean; title: string; onClose: () => void; children: ReactNode; className?: string; page?: boolean }) {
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
  const close = () => {
    const box = dialogRef.current, layer = box?.parentElement;
    if (!fadeOnClose || !box || !layer) return onClose();
    if (layer.inert) return;
    // Fade the live window and backdrop together. A cloned list would jump to the top.
    const finish = () => {
      if (dialogRef.current !== box) return;
      layer.dataset.morphOut = ''; // Skip the generic popup copy in leaving.ts.
      onClose();
    };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return finish();
    layer.inert = true;
    const timing = { duration: 160, easing: 'ease-in-out', fill: 'forwards' } as const;
    box.animate([{ translate: '0 0' }, { translate: '0 var(--slide)' }], timing);
    const fade = layer.animate([{ opacity: getComputedStyle(layer).opacity }, { opacity: 0 }], timing);
    fade.onfinish = fade.oncancel = finish;
  };
  useEscape(!page && !minimized, onMinimize ?? close);
  if (page) return (
    <section className={`page-view ${className}`} aria-label={title}>
      <h1>{title}</h1>
      <div className="modal-body">{children}</div>
    </section>
  );
  return (
    <div className="modal-dim" data-floating={nonModal||undefined} style={minimized ? {display:"none"} : undefined} onPointerDown={(e) => { if (!keepOpenOutside && e.target === e.currentTarget) (onMinimize ?? close)(); }}>
      <div ref={dialogRef} className={`modal ${className}`} role="dialog" aria-modal={!nonModal} aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          {onMinimize && <button className="ai-minimize" aria-label="Свернуть" onClick={onMinimize} />}
          {iconClose
            ? <button className="ib" aria-label="Закрыть" onClick={close}><PanelIcon name="cross" /></button>
            : <button className="modal-close" aria-label="Закрыть" onClick={close}>×</button>}
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

/** What the profile keeps besides the name (the name is the one others see, see Connection). */
interface Profile { role: string; team: string; email: string; phone: string; zone: string; about: string }
const PROFILE_KEY = 'planx-profile';
// Fixed hourly offsets. Keep the original labels as persisted values in both languages.
const ZONES = [
  'Паго-Паго (UTC-11)',
  'Гонолулу (UTC-10)',
  'Рикитеа (UTC-9)',
  'Адамстаун (UTC-8)',
  'Финикс (UTC-7)',
  'Мехико (UTC-6)',
  'Лима (UTC-5)',
  'Каракас (UTC-4)',
  'Буэнос-Айрес (UTC-3)',
  'Вила-дус-Ремедиус (UTC-2)',
  'Прая (UTC-1)',
  'Лондон (UTC+0)',
  'Берлин (UTC+1)',
  'Калининград (UTC+2)',
  'Москва (UTC+3)',
  'Дубай (UTC+4)',
  'Екатеринбург (UTC+5)',
  'Дакка (UTC+6)',
  'Новосибирск (UTC+7)',
  'Шанхай (UTC+8)',
  'Токио (UTC+9)',
  'Владивосток (UTC+10)',
  'Магадан (UTC+11)',
  'Анадырь (UTC+12)',
];

function ProfileAvatar() {
  const input = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState(() => readText(AVATAR_KEY));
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
      window.dispatchEvent(new Event(AVATAR_CHANGE));
    } catch {
      setError('Выберите изображение в формате JPEG или PNG.');
    } finally {
      URL.revokeObjectURL(url);
    }
  };
  return <div>
    <button type="button" className="profile-avatar-button" aria-label="Изменить фото профиля" onClick={() => input.current?.click()}>
      {photo && <img className="profile-avatar" src={photo} alt="" />}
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

type ProfileProps = { name: string; onRename: (n: string) => void; onClose: () => void; page?: boolean };

export function ProfileDialog(props: ProfileProps) {
  if (externalProfile) return <ExternalProfileDialog {...props} />;
  return nicknameOnly ? <NicknameDialog {...props} /> : <FullProfileDialog {...props} />;
}

function ExternalProfileDialog({ onClose, page }: ProfileProps) {
  const { card, status } = useSyncExternalStore(subscribeProfile, profileSnapshot);
  const loading = status === 'loading' || card?.pending;
  return <Modal title="Профиль" onClose={onClose} className="profile external-profile" page={page}>
    {card && <>
      <div className="profile-top">
        <ExternalAvatar name={card.name} photo={card.photo} />
        <div>
          <div className="profile-name" translate="no">{card.name || interfaceText('Пользователь')}</div>
          <div className="profile-role" translate="no">{card.role || interfaceText('Должность не указана')}</div>
        </div>
      </div>
      <div className="form-grid profile-view">
        <label>Почта<input readOnly value={card.email} placeholder="Нет данных" /></label>
        <label>Телефон<input readOnly value={card.phone} placeholder="Нет данных" /></label>
        <label className="wide">Часовой пояс<input readOnly value={card.zone} placeholder="Нет данных" /></label>
      </div>
    </>}
    {loading && <div role="status">Загружаем профиль…</div>}
    {status === 'signed-out' && <div role="status">Войдите в аккаунт, чтобы увидеть профиль.</div>}
    {status === 'error' && <div role="status">Не удалось загрузить профиль.</div>}
    {!loading && <div className="modal-foot">
      <button className="btn" onClick={refreshProfile}>Обновить профиль</button>
    </div>}
  </Modal>;
}

function NicknameDialog({ name, onRename, onClose, page }: ProfileProps) {
  const [saved, setSaved] = useState(name);
  const [draft, setDraft] = useState<string>();
  const shown = draft?.trim() || saved;
  return (
    <Modal title="Профиль" onClose={onClose} className="profile nickname-profile" page={page}>
      <form onSubmit={e => {
        e.preventDefault();
        if (!draft?.trim()) return;
        onRename(shown);
        setSaved(shown);
        setDraft(undefined);
      }}>
        <div className="profile-top">
          <span className="nickname-badge" aria-hidden="true" translate="no"
            style={{ backgroundColor: nicknameColor(shown) }}>{nicknameInitial(shown)}</span>
          {draft === undefined ? <div>
            <div className="profile-name" translate="no">{saved}</div>
            <div className="profile-role">Этот никнейм видят другие участники доски.</div>
          </div> : <div className="form-grid">
            <label className="wide">Никнейм<input autoFocus autoComplete="off" spellCheck={false}
              value={draft} maxLength={24} onFocus={e => e.target.select()} onChange={e => setDraft(e.target.value)} /></label>
          </div>}
        </div>
        <div className="modal-foot">
          {draft === undefined
            ? <button type="button" className="btn" onClick={() => setDraft(saved)}>Изменить никнейм</button>
            : <>
              <button type="button" className="btn" onClick={() => setDraft(undefined)}>Отмена</button>
              <button type="submit" className="btn primary" disabled={!draft.trim()}>Сохранить</button>
            </>}
        </div>
      </form>
    </Modal>
  );
}

/** "Профиль" (the board menu): an optional picture, the name others see and a few things about you,
 *  kept in this browser. */
function FullProfileDialog({ name, onRename, onClose, page }: ProfileProps) {
  const [draftName, setMe] = useState<string>();
  const me = draftName ?? (name || interfaceText('Пользователь'));
  const [p, setP] = useState<Profile>(() => ({ role: '', team: '', email: '', phone: '', zone: '', about: '', ...readJSON<Partial<Profile>>(PROFILE_KEY) }));
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(p);
  const field = (k: keyof Profile) => ({ value: p[k], onChange: (e: { target: { value: string } }) => setP({ ...p, [k]: e.target.value }) });
  const cancel = () => { setMe(undefined); setP(saved); setEditing(false); };
  const save = () => {
    const nextName = draftName?.trim() || name;
    writeJSON(PROFILE_KEY, p);
    if (nextName !== name) onRename(nextName);
    setMe(nextName || undefined);
    setSaved(p);
    setEditing(false);
  };
  const display = (placeholder = '') => ({ readOnly: !editing, placeholder: editing ? placeholder : 'Нет данных' });
  return (
    <Modal title="Профиль" onClose={onClose} className="profile" page={page}>
      <div className="profile-top">
        <ProfileAvatar />
        <div>
          <div className="profile-name" translate="no">{me.trim() || interfaceText('Пользователь')}</div>
          <div className="profile-role" translate={p.role ? "no" : undefined}>{p.role || 'Должность не указана'}</div>
        </div>
      </div>
      <div className={editing ? "form-grid" : "form-grid profile-view"}>
        <label>Имя<input {...display()} value={me} maxLength={24} onChange={(e) => setMe(e.target.value)} /></label>
        <label>Должность<input {...display('Например, продакт-менеджер')} {...field('role')} /></label>
        <label>Команда<input {...display('Например, Мобильная разработка')} {...field('team')} /></label>
        <label>Часовой пояс<span className="select-field">
          <select disabled={!editing} {...field('zone')} className={p.zone ? undefined : 'empty'}>
            <option value="">{editing ? 'Выберите часовой пояс' : 'Нет данных'}</option>
            {ZONES.map((z) => <option key={z} value={z}>{z}</option>)}
          </select>
        </span></label>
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

const settingsById = new Map([...SETTINGS_LABS, ...ADMIN_LABS].map(lab => [lab.id, lab]));

export function SettingsDialog({ onClose, dark, onDark, page, onAddStarters }: {
  onClose: () => void; dark: boolean; onDark: () => void; page?: boolean; onAddStarters?: () => void;
}) {
  const admin = useAccess()?.admin;
  const desktopTool=useDesktopTool();
  const labs = useLabs(), byKey = useZoomsWithKey(), glass = useGlass(), darkPanels = useDarkPanels();
  const Heading = page ? 'h2' : 'h3';
  const rows = (...ids: LabId[]) => ids.map(id => {
    const lab = settingsById.get(id);
    if (!lab) return null;
    return (
      <button key={id} className="settings-row" role="menuitemcheckbox" data-setting={id}
        aria-checked={labs[id]} onClick={() => setLab(id, !labs[id])}>
        <span><b>{lab.label}</b><i>{labs[id] && lab.hintOn ? lab.hintOn : lab.hint}</i></span>
        <Switch on={labs[id]} />
      </button>
    );
  });

  return (
    <Modal title="Настройки" onClose={onClose} className="settings" page={page} iconClose fadeOnClose>
      <Heading className="settings-title">Общие</Heading>
      <div className="settings-list labs-list">
        <button className="settings-row" role="menuitemcheckbox" aria-checked={dark} onClick={onDark}>
          <span><b>Тёмная тема</b><i>Применяет тёмную тему к доске и панелям.<br />Панели можно затемнить отдельно.</i></span>
          <Switch on={dark} />
        </button>
        <button className="settings-row" role="menuitemcheckbox" data-setting="wheel-zoom" aria-checked={byKey} onClick={() => setZoomsWithKey(!byKey)}>
          <span><b>{`Масштабирование с ${zoomKeyName()}`}</b><i>{`Удерживайте ${zoomKeyName()} и прокручивайте колесо, чтобы изменить масштаб. Без ${zoomKeyName()} колесо прокручивает доску по вертикали. Если настройка выключена, колесо меняет масштаб без клавиши.`}</i></span>
          <Switch on={byKey} />
        </button>
        {rows('panelGlide', 'windowDrag')}
        <button className="settings-row" role="menuitemcheckbox" aria-checked={glass} onClick={() => setGlass(!glass)}>
          <span><b>Полупрозрачные панели и окна</b><i>Панели и всплывающие окна становятся полупрозрачными, а доска за ними размывается.</i></span>
          <Switch on={glass} />
        </button>
        <button className="settings-row" role="menuitemcheckbox" aria-checked={darkPanels} onClick={() => setDarkPanels(!darkPanels)}>
          <span><b>Тёмные панели</b><i>Применяет тёмную тему к панелям, меню и всплывающим окнам. Доска и её содержимое остаются светлыми.</i></span>
          <Switch on={darkPanels} />
        </button>
        {rows('instantTips', 'stillPops', 'panelUndo', 'lockIcon', 'textOverview', 'zoomButtons', 'boardMap', 'boardActionDemo', 'boardPreview')}
        {page && rows('shelfColumns')}
      </div>
      <Heading className="settings-title">Инструменты</Heading>
      <div className="settings-list labs-list">
        {rows('lineEnd', 'multiLink', 'contourLinks', 'lineScale', 'lineCorners', 'dashPattern', 'extraShapes', 'taperedArrow', 'feedbackArrow', 'fixedFeedback', 'taskHeaderLink', 'nearGuides', 'stylusOnly', 'nativePen', 'quickCreate', 'csvExport')}
      </div>
      <Heading className="settings-title">Работа с объектами</Heading>
      <div className="settings-list labs-list">
        {rows('extendedStylePaste', 'pasteTypography', 'inlineText', 'fontSizeSteps', 'lineSpacing', 'textContrast', 'textPush', 'pageKeys',
          'docInk', 'linkAddress', 'freezeTextLink', 'imageTheme', 'tlLinks', 'multi',
          'finishWithSubtasks', 'tableLook', 'tableCopy', 'fitNewItem', 'mindOut', 'mindSpread',
          'mindLineStyle', 'mindRingDrag', 'mindRootPlus', 'suggestCopy', 'edgeControls', 'embed', 'presentation', 'mermaid', 'flowchartObjects', 'tableSize', 'tableChart', 'opinion', 'shapePadding', 'shapeGeometry', 'shapeStrokeWidth', 'selectSimilar', 'sharedParams')}
      </div>
      <Heading className="settings-title">Совместная работа</Heading>
      <div className="settings-list labs-list">
        {rows('cursors', 'laser', 'follow')}{!offlineApp && rows('aiConversations', 'objectMemory')}
        {desktopTool && <button className="settings-row" role="menuitemcheckbox" data-setting="desktopTools"
          aria-checked={labs.desktopTools} onClick={()=>setLab('desktopTools',!labs.desktopTools)}>
          <span><b>{desktopTool.label}</b><i>{desktopTool.hint}</i></span>
          <Switch on={labs.desktopTools}/>
        </button>}
        {admin && rows('adminEvents', 'adminInsights')}
      </div>
      {onAddStarters && <>
        <Heading className="settings-title">Стартовые доски</Heading>
        <div className="settings-list labs-list">
          {rows('welcomeButton')}
          <button className="settings-row" data-action="add-starters" aria-haspopup="dialog" onClick={onAddStarters}>
            <span><b>Добавить комплект</b><i>Создайте ещё один комплект примеров и шаблонов на языке интерфейса.</i></span>
            <PanelIcon name="plus" className="menu-icon" />
          </button>
        </div>
      </>}
    </Modal>
  );
}
