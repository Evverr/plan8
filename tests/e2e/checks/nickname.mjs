// Run the same Vite configuration Render receives with RENDER=true npm run e2e -- nickname:
import { expect, until } from '../lib.mjs';

export const checks = process.env.RENDER === 'true' || process.env.PLAN_ACCESS === '1' ? {
  async 'Render shows only a nickname, including for browsers with an older profile'(p) {
    await p.waitForPanels();
    const board = await p.ev(`(() => {
      localStorage.removeItem('planx-nickname');
      localStorage.setItem('planx-me', JSON.stringify({name:'Previous name'}));
      localStorage.setItem('planx-profile', JSON.stringify({email:'previous@example.test'}));
      localStorage.setItem('planx-profile-avatar', 'old-avatar');
      return location.search;
    })()`);
    const go = url => p.ev(`import('/src/route.ts').then(m => m.navigate(${JSON.stringify(url)}))`);
    await go('/?page=profile');
    await until(() => p.rect('.nickname-profile .btn'), 'nickname profile');
    const shown = () => p.ev("document.querySelector('.profile-name').textContent");
    const initial = await shown();
    expect(/^\p{L}+$/u.test(initial), 'new anonymous nickname').toBe(true);
    if (process.env.PLAN_ACCESS === '1') {
      expect(await p.ev("import('/src/labs/access.ts').then(m=>m.access().nickname)"),'server assignment').toBe(initial);
    }
    await p.click(await p.at('.profile .btn'));
    expect(await p.ev("document.querySelectorAll('.profile :is(input,select,textarea,img)').length"), 'one text field').toBe(1);
    expect(await p.ev("document.querySelector('.profile label').textContent"), 'Russian label').toBe('Никнейм');
    await p.cdp('Input.insertText',{text:'Отменить'});
    await p.click(await p.at('.profile .btn:not(.primary)'));
    expect(await shown(), 'cancelled').toBe(initial);
    await p.click(await p.at('.profile .btn'));
    await p.cdp('Input.insertText',{text:'Киви 42'});
    await p.click(await p.at('.profile .primary'));
    expect(await shown(), 'saved').toBe('Киви 42');
    expect(await p.ev("document.querySelector('.nickname-badge').textContent"), 'initial').toBe('К');
    await p.ev("import('/src/i18n/english.ts').then(m=>m.setLocale('en'))");
    await p.click(await p.at('.profile .btn'));
    expect(await p.ev("document.querySelector('.profile label').textContent"), 'English label').toBe('Nickname');
    await go('/'+board);
    await until(() => p.rect('.topbar'), 'back on board');
    await p.reload();
    await p.waitForPanels();
    expect(await p.ev('planx.conn.provider.awareness.getLocalState().user.name'), 'nickname after reload').toBe('Киви 42');
    const signs = await p.ev(`(async()=>{
      const {toggleReaction} = await import('/src/labs/overlays.ts');
      const {newOpinion} = await import('/src/labs/opinion.ts');
      const {board:b,editor:e}=planx;
      const s=e.newItem('sticky',150,300,{text:'Hello'});
      b.add(s);
      toggleReaction(e,[s.id],'like');
      b.add(e.newItem('rect',400,250,{...newOpinion(), opinionAvatars:true}));
      return [s.stickyAuthor, ...Object.values(b.meta.get('people'))].join('|');
    })()`);
    expect(signs, 'sticky and reaction use nickname').toBe('Киви 42|Киви 42');
    expect(await p.ev("Object.keys(planx.conn.provider.awareness.getLocalState().opinion).join()"), 'no avatar shared').toBe('participantId');
    expect(await p.ev("localStorage.getItem('planx-profile-avatar')"), 'old data left untouched').toBe('old-avatar');
  },
} : {};
