import { personalApp } from '../labs/desktop';
import { DesktopIntegrations } from '../labs/DesktopIntegrations';
import { AdminSection } from '../labs/admin';
import { nickname, nicknameOnly, saveNickname } from '../labs/nicknameProfile';
import { externalProfile } from '../labs/profileSource';
import { offlineApp } from '../offline';
import { AiSettings } from './AiSettings';
import { HelpContent } from '../ui/HelpPop';
import { ProfileDialog, SettingsDialog } from '../ui/Dialogs';
import { readJSON, readText, writeJSON, writeText } from '../storage';
import { navigate } from '../route';

export type HomePage = 'settings' | 'profile' | 'help' | 'about' | 'ai' | 'integrations';
export function homePageFromUrl(): HomePage | null {
  const page = new URLSearchParams(location.search).get('page');
  if (page === 'integrations' && personalApp()) return page;
  return page === 'settings' || page === 'profile' || page === 'help' || page === 'about' || (!offlineApp && page === 'ai') ? page : null;
}

const LAST = 'planx-last-board';
export const noteBoard = (id: string): void => writeText(LAST, id);
export function toWork(): void {
  const id = readText(LAST);
  navigate(id && /^[A-Za-z0-9_-]{1,64}$/.test(id) ? `${location.pathname}?board=${id}` : location.pathname);
}

export const PAGE_TITLES: Record<HomePage, string> = { integrations: 'Интеграции', ai: 'Настройка AI', profile: 'Профиль', settings: 'Настройки', help: 'Помощь', about: 'О программе' };

/** Existing page contents, now reached through the light header menu. */
export function HomePageView({ page, dark, onDark, softMenu, onSoftMenu, onFullReset, onAddStarters }: {
  onAddStarters: () => void;
  page: HomePage; dark: boolean; onDark: () => void; softMenu: boolean; onSoftMenu: () => void; onFullReset: () => void;
}) {
  if (page === 'integrations') return personalApp() ? <DesktopIntegrations /> : null;
  if (page === 'ai') return <AiSettings />;
  if (page === 'about') return <main className="shelf-main about-page">
    <h1 className="home-page-title">О программе</h1>
    <p>{offlineApp && import.meta.env.VITE_PLAN_APK_NAME || 'Plan v0.4.2'}</p>
    {offlineApp && <p>Приложение сделал папа для Артёма</p>}
    {nicknameOnly && <AdminSection />}
    <button className="btn about-reset" aria-haspopup="dialog" onClick={onFullReset}>Полный сброс</button>
  </main>;
  if (page === 'settings') return <SettingsDialog page dark={dark} onDark={onDark} onClose={() => {}} onAddStarters={offlineApp ? undefined : onAddStarters} />;
  if (page === 'profile') {
    if (externalProfile) return <ProfileDialog page name="" onRename={() => {}} onClose={() => {}} />;
    if (nicknameOnly) return <ProfileDialog page name={nickname()} onRename={saveNickname} onClose={() => {}} />;
    const me = readJSON<{ name?: string; defaultName?: boolean }>('planx-me') ?? {};
    return <ProfileDialog page name={me.defaultName ? '' : me.name ?? ''} onRename={(name) => writeJSON('planx-me', { ...me, defaultName: false, name: name.slice(0, 24) })} onClose={() => {}} />;
  }
  return <section className="page-view help-page" aria-label="Помощь">
    <h1>Помощь</h1>
    <HelpContent softMenu={softMenu} onSoftMenu={onSoftMenu}
      onPreview={() => {
        // Navigation dismisses open dialogs, so show the preview over the home shelf afterwards.
        navigate(location.pathname);
        document.querySelector<HTMLDialogElement>('dialog.boot')?.showModal();
      }} />
  </section>;
}
