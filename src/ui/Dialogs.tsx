import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SETTINGS_LABS, setLab, useLabs } from '../labs/labs';
import { setZoomsWithKey, useZoomsWithKey, zoomKeyName } from '../labs/wheelZoom';
import { setGlass, useGlass } from '../labs/glass';
import { setDarkPanels, useDarkPanels } from '../labs/darkPanels';
import { readJSON, writeJSON, readText, writeText } from '../storage';
import { Switch } from './BoardMenu';
import avatar from '../../assets/doodles/people/03-red-hair.png';

/** A big popup over a dimmed board: its title, a cross, and what it holds; Esc or a click on the dim
 *  closes it. */
export function Modal({ title, onClose, children, className = '', page }: { title: string; onClose: () => void; children: ReactNode; className?: string; page?: boolean }) {
  useEffect(() => {
    if (page) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose, page]);
  if (page) return (
    <section className={`page-view ${className}`} aria-label={title}>
      <h1>{title}</h1>
      <div className="modal-body">{children}</div>
    </section>
  );
  return (
    <div className="modal-dim" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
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
          <div className="profile-name">{me.trim() || 'Без имени'}</div>
          <div className="profile-role">{p.role || 'Должность не указана'}</div>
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
          <span><b>Тёмная тема</b><i>Тёмная доска и панели</i></span>
          <Switch on={dark} />
        </button>
        <button className="settings-row" role="menuitemcheckbox" aria-checked={byKey} onClick={() => setZoomsWithKey(!byKey)}>
          <span><b>Зум с {zoomKeyName()}</b><i>{`Масштаб — ${zoomKeyName()} + колесо, а просто колесо листает доску по вертикали. Выключено: масштаб просто колесом`}</i></span>
          <Switch on={byKey} />
        </button>
        <button className="settings-row" role="menuitemcheckbox" aria-checked={glass} onClick={() => setGlass(!glass)}>
          <span><b>Стекло</b><i>Панели и попапы полупрозрачные (84%), доска за ними размыта</i></span>
          <Switch on={glass} />
        </button>
        <button className="settings-row" role="menuitemcheckbox" aria-checked={darkPanels} onClick={() => setDarkPanels(!darkPanels)}>
          <span><b>Панели тёмного цвета</b><i>Панели, меню и попапы как в тёмной теме, доска и всё на ней светлые</i></span>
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
