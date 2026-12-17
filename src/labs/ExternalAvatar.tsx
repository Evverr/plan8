import { nicknameColor } from './nicknameProfile';
import { portraitPath } from './profileSource';

export function ExternalAvatar({ name, photo }: { name: string; photo?: string }) {
  const src = portraitPath(photo);
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join('').toUpperCase();
  return <span className="nickname-badge external-avatar" translate="no" aria-hidden="true"
    style={{ backgroundColor: nicknameColor(name) }}>
    {initials || '?'}
    {src && <img key={src} src={src} alt="" draggable={false} referrerPolicy="no-referrer"
      onLoad={e => e.currentTarget.classList.add('loaded')} />}
  </span>;
}
