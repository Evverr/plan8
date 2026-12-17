// A disposable server and generated test key only. Run via PLAN_ACCESS=1 ... npm run e2e -- admin:
import { expect, until, sleep } from '../lib.mjs';

export const checks = process.env.PLAN_ACCESS === '1' ? {
  async 'Render admin: one guest restricted, alerted and restored without affecting the admin'(p) {
    const origin = await p.ev('location.origin');
    const secret = process.env.PLAN_ADMIN_KEY;
    const cookies = new Map();
    const api = async (path,body={}) => {
      const r = await fetch(origin+'/__plan_access/'+path, {method:'POST',headers:{
        origin,'Content-Type':'application/json', cookie:[...cookies.values()].join('; '),
      },body:JSON.stringify(body)});
      for (const header of r.headers.getSetCookie()) cookies.set(header.split('=')[0],header.split(';')[0]);
      if (!r.ok) throw new Error(path+' '+r.status);
      return r.json();
    };
    const refresh = () => p.ev("import('/src/labs/access.ts').then(m=>m.refreshAccess())");
    const go = url => p.ev("import('/src/route.ts').then(m=>m.navigate("+JSON.stringify(url)+"))");
    const click = async s => { await until(()=>p.rect(s),s,4000); await p.click(await p.at(s)); };
    await p.waitForPanels();
    await until(()=>p.ev('planx.conn.provider.synced'),'board sync with visitor cookie',5000);
    await api('session',{name:'Control'});
    await api('login',{key:secret});
    const {visitors} = await api('report');
    expect(visitors.length,'one guest').toBe(1);
    const {id} = visitors[0];
    await go('/?page=about');
    expect(!!await p.rect('.plan-admin'),'private controls').toBe(false);
    await go('/?wishlist');
    await until(()=>p.rect('.wish-form textarea'),'feedback form');
    await api('change',{quota:'feedback',value:1});
    const post = async text => {
      await click('.wish-form textarea');
      await p.cdp('Input.insertText',{text});
      await click('.wish-form button.primary');
    };
    await post('Hello Plan');
    await until(()=>p.rect('.wish-body'),'feedback visible',4000);
    expect(!!await p.rect('.wish-more'),'guest cannot moderate').toBe(false);
    await post('Second');
    await until(()=>p.rect('.admin-alert[open]'),'automatic alert',4000);
    expect(await p.ev("document.querySelector('.admin-alert').textContent.includes('администратору')"),'contact admin').toBe(true);
    await click('.admin-alert button');
    await api('change',{id,scope:'feedback',freeze:false});
    await refresh();
    expect(await p.ev("document.querySelector('.wish-form textarea').value"),'rejected message stays editable').toBe('Second');
    await api('change',{id,scope:'all',freeze:true});
    await refresh();
    await until(()=>p.rect('.admin-alert[open]'),'manually frozen');
    await p.cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    expect(!!await p.rect('.admin-alert[open]'),'cannot dismiss whole-session restriction').toBe(true);
    await api('change',{id,scope:'all',freeze:false});
    await refresh();
    await until(()=>p.rect('.wish-form'),'unfrozen');
    await go('/');
    const welcome = '[data-shelf-item^="board:"]';
    await until(() => p.rect(welcome), 'starter boards');
    const first = await p.ev("JSON.parse(localStorage.getItem('planx-boards')).find(b => b.starter?.key === 'welcome')?.id");
    await click('[data-shelf-item="board:' + first + '"]');
    const create = '.board-action-demo .demo-create';
    await until(() => p.rect(create), 'welcome action on Render');
    await api('change', {setting:'create', value:false});
    await refresh();
    await until(async () => !await p.rect(create), 'no welcome action while creation is paused');
    await p.menu('Файл', 'Создать новый');
    await until(() => p.ev("document.querySelector('.toast')?.textContent.includes('Создание досок приостановлено')"), 'board menu reflects the restriction', 2000);
    await go('/?page=settings');
    const add = '[data-action=add-starters]';
    await until(() => p.rect(add), 'settings');
    expect(!!await p.rect('[data-setting=adminEvents]'), 'private settings hidden').toBe(false);
    const count = () => p.ev("JSON.parse(localStorage.getItem('planx-boards')).length");
    const before = await count();
    await p.ev("document.querySelector('[data-action=add-starters]').scrollIntoView({block:'center'})");
    await click(add);
    await click('.shelf-dialog .btn.primary');
    await until(() => p.rect('.shelf-toast'), 'starter set creation is paused', 2000);
    expect(await count(), 'no duplicate boards during pause').toBe(before);
    await api('change', {setting:'create', value:true});
    await refresh();
    await go('/?page=about&admin');
    await click('.admin-login input');
    await p.cdp('Input.insertText',{text:secret});
    await click('.admin-login button');
    await until(()=>p.rect('.admin-stats'),'admin controls',4000);
    await go('/?page=settings');
    await until(()=>p.rect('[data-setting=adminEvents]'),'admin log switch');
    await go('/?page=about');
    await until(()=>p.rect('.admin-stats'),'admin controls after settings',4000);
    await click('.plan-admin [role=switch]');
    await until(async ()=>(await api('report')).settings.paused,'global pause applied',4000);
    await api('change',{setting:'paused',value:false});
    await p.ev("import('/src/i18n/english.ts').then(m=>m.setLocale('en'))");
    await sleep(250);
    expect(await p.ev("document.querySelector('.plan-admin h2').textContent"),'English dashboard').toBe('Administration');
    await click('.plan-admin h2 + button');
    await until(async()=>!!await p.rect('.about-page') && !(await p.rect('.plan-admin')),'signed out',5000);
  }
} : {};
