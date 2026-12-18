import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

function setup(hostname: string) {
  const values = new Map([['planx-me', JSON.stringify({name:'Old name'})],
    ['planx-profile', '{"email":"old@example.test"}'], ['planx-profile-avatar', 'old photo']]);
  const getItem = vi.fn((key: string) => values.get(key) ?? null);
  vi.stubGlobal('localStorage', {getItem, setItem: (key: string, value: string) => values.set(key, value),
    removeItem:(key:string)=>values.delete(key)});
  vi.stubGlobal('location', {hostname});
  return {values, getItem};
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('Render profile', () => {
  it('generates one nickname, saves edits and never reads the full profile', async () => {
    const {values, getItem} = setup('plan-78i6.onrender.com');
    const profile = await import('../src/labs/nicknameProfile');
    expect(profile.nicknameOnly).toBe(true);
    const initial = profile.nickname();
    expect(initial).toMatch(/^\p{L}+$/u);
    expect(profile.authorName()).toBe(initial);
    profile.saveNickname('  киви 42  ');
    profile.saveNickname('  ');
    expect(profile.nicknameInitial(profile.nickname())).toBe('К');
    vi.resetModules();
    expect((await import('../src/labs/nicknameProfile')).authorName()).toBe('киви 42');
    expect(values.get('planx-nickname')).toBe('киви 42');
    expect(JSON.parse(values.get('planx-me')!)).toEqual({name:'Old name'});
    expect(getItem.mock.calls.flat()).not.toContain('planx-me');
    expect(values.get('planx-profile-avatar')).toBe('old photo');
  });

  it('accepts an assignment after offline startup but never replaces a manual or legacy name',async()=>{
    const {values} = setup('plan8-lc87.onrender.com');
    const profile = await import('../src/labs/nicknameProfile');
    profile.nickname();
    expect(profile.nicknameRequest().name).toBeUndefined();
    const changed = vi.fn();
    const stop = profile.subscribeNickname(changed);
    profile.acceptNickname('Киви');
    profile.acceptNickname('Киви');
    expect(changed).toHaveBeenCalledTimes(1);
    expect(profile.nicknameRequest()).toEqual({preferred:'Киви'});
    stop();
    vi.resetModules();
    const again = await import('../src/labs/nicknameProfile');
    expect(again.nickname()).toBe('Киви');
    again.saveNickname('Киви');
    expect(again.nicknameRequest()).toEqual({name:'Киви'});
    again.acceptNickname('Комета');
    expect(again.nickname()).toBe('Киви');
    values.set('planx-nickname','Манго 99');
    again.acceptNickname('Лайм');
    expect(again.nickname()).toBe('Манго 99');
  });

  it('signs new sticky notes and reactions with the nickname instead of the legacy name', async () => {
    const {getItem} = setup('plan-78i6.onrender.com');
    const {saveNickname} = await import('../src/labs/nicknameProfile');
    saveNickname('Киви 42');
    const {Board} = await import('../src/model/board');
    const {Editor} = await import('../src/editor/editor');
    const editor = new Editor(new Board());
    const item = editor.newItem('sticky', 0, 0, {text:'Hello'});
    expect(item.stickyAuthor).toBe('Киви 42');
    editor.board.add(item);
    const {toggleReaction} = await import('../src/labs/overlays');
    toggleReaction(editor, [item.id], 'like');
    const {myId} = await import('../src/labs/labs');
    expect(editor.board.meta.get('people')).toEqual({[myId()]: 'Киви 42'});
    expect(getItem).not.toHaveBeenCalledWith('planx-me');
  });

  it('keeps a nickname for the session when browser storage is blocked', async () => {
    setup('plan-78i6.onrender.com');
    vi.stubGlobal('localStorage', undefined);
    const profile = await import('../src/labs/nicknameProfile');
    const initial = profile.nickname();
    expect(profile.nickname()).toBe(initial);
    profile.saveNickname('Кедр');
    expect(profile.authorName()).toBe('Кедр');
  });

  it('does not access a stored photo even when an opinion board requests avatars', async () => {
    const {getItem} = setup('plan-78i6.onrender.com');
    vi.stubGlobal('window', new EventTarget());
    const {observeOpinions} = await import('../src/labs/opinionProfile');
    const doc = new Y.Doc(), item = new Y.Map();
    doc.getMap('items').set('scale',item);
    item.set('opinion',true);
    item.set('opinionAvatars',true);
    const publish = vi.fn();
    const stop = observeOpinions(doc, publish);
    window.dispatchEvent(new Event('planx:avatar-change'));
    expect(publish).toHaveBeenCalledWith({participantId:expect.any(String)});
    expect(getItem).not.toHaveBeenCalledWith('planx-profile-avatar');
    stop();
    doc.destroy();
  });

  it('keeps existing names outside Render', async () => {
    setup('plan-x-ten.vercel.app');
    const profile = await import('../src/labs/nicknameProfile');
    expect(profile.nicknameOnly).toBe(false);
    expect(profile.authorName()).toBe('Old name');
  });
});
