import {mkdtempSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {expect,it,vi} from 'vitest';
import {desktopAssistant,desktopRequest,desktopSettings} from '../server/desktop';
import {aiSettings} from '../server/ai/settings';
import {personalApp} from '../src/labs/desktop';

it('leaves browsers, other ports, frames and production on the standard route',()=>{
  const win={location:{origin:'http://localhost:5188'},top:null as unknown,planDesktop:undefined as unknown};
  vi.stubGlobal('window',win);
  try {
    win.top=win;
    expect(personalApp()).toBe(false);
    win.planDesktop={personal:true};
    expect(personalApp()).toBe(true);
    win.top={};
    expect(personalApp()).toBe(false);
    win.top=win;
    win.location.origin='http://localhost:5191';
    expect(personalApp()).toBe(false);
    win.location.origin='http://localhost:5188';
    vi.stubEnv('DEV',false);
    expect(personalApp()).toBe(false);
    expect(desktopAssistant().apply).toBe('serve');
  } finally {vi.unstubAllGlobals();vi.unstubAllEnvs();}
});

it('requires the live desktop session and a same-origin loopback request',()=>{
  const dir=mkdtempSync(join(tmpdir(),'plan-desktop-'));
  try {
    const headers={host:'localhost:5188','sec-fetch-site':'same-origin','x-plan-desktop':'a'.repeat(64)};
    const socket={localPort:5188,remoteAddress:'::1'};
    const check=(h={},s={})=>desktopRequest({headers:{...headers,...h},socket:{...socket,...s}},dir);
    expect(check()).toBe(false);
    writeFileSync(join(dir,'session'),headers['x-plan-desktop']);
    expect(check()).toBe(true);
    expect(check({'x-plan-desktop':undefined})).toBe(false);
    expect(check({'x-plan-desktop':'b'.repeat(64)})).toBe(false);
    expect(check({'sec-fetch-site':'cross-site'})).toBe(false);
    expect(check({host:'localhost:5191'})).toBe(false);
    expect(check({},{localPort:5191})).toBe(false);
    expect(check({},{remoteAddress:'192.0.2.1'})).toBe(false);
  } finally {rmSync(dir,{recursive:true,force:true});}
});

it('inherits the previous AI once and keeps later choices separate in both directions',()=>{
  const root=mkdtempSync(join(tmpdir(),'plan-ai-desktop-'));
  const env={PLAN_AI_SETTINGS_DIR:join(root,'browser')};
  const dir=join(root,'app');
  try {
    const browser=aiSettings(env,5188);
    browser.apply({action:'select',id:'cowork'});
    const desktop=()=>aiSettings(desktopSettings(env,dir),5188);
    expect(desktop().state().active).toBe('cowork');
    expect(statSync(join(dir,'5188.json')).mode&0o777).toBe(0o600);
    browser.apply({action:'select',id:null});
    expect(desktop().state().active).toBe('cowork');
    desktop().apply({action:'select',id:'codex'});
    expect(desktop().state().active).toBe('codex');
    expect(aiSettings(env,5188).state().active).toBeNull();
  } finally {rmSync(root,{recursive:true,force:true});}
});

it('routes configuration, settings and a full AI turn through the desktop path only in the app',async()=>{
  const {aiPreferences,ask,getProvider}=await import('../src/ai/session');
  const win={location:{origin:'http://localhost:5188'},top:null as unknown,planDesktop:{personal:true}};
  win.top=win;
  const calls:string[]=[];
  vi.stubGlobal('window',win);
  vi.stubGlobal('fetch',async (url:string)=>{
    calls.push(url);
    return Response.json({id:'test',label:'Demo',secret:'demo',actions:[],message:'ok'});
  });
  try {
    const signal=new AbortController().signal;
    await getProvider(signal);
    await aiPreferences({action:'list'},signal);
    await ask({prompt:'demo'},signal,'test');
    expect(calls).toEqual(['config','settings','session','ask'].map(k=>'/__plan_desktop_ai/'+k));
    win.planDesktop.personal=false;
    await getProvider(signal);
    expect(calls.at(-1)).toBe('/__plan_ai/config');
  } finally {vi.unstubAllGlobals();}
});

it('isolates simultaneous prompt observers and reports only included instructions',async()=>{
  const {promptObserver,systemPrompt}=await import('../server/ai/protocol');
  const observed=new Map<string,{text:string;topics:string[]}>();
  const ask=(prompt:string)=>promptObserver.run((text,topics,input)=>{
    expect(input).toEqual({prompt});
    observed.set(prompt,{text,topics});
  },()=>systemPrompt({prompt}));
  const [one,two]=await Promise.all([ask('Напиши формулу'),ask('Перемести задачу в канбане')]);
  expect(observed.get('Напиши формулу')?.text).toBe(one);
  expect(observed.get('Перемести задачу в канбане')?.text).toBe(two);
  expect(observed.get('Напиши формулу')?.topics.length).toBeGreaterThan(0);
  expect(one).not.toEqual(two);
  expect(promptObserver.getStore()).toBeUndefined();
});

it('keeps the local extension behind signed desktop and same-origin checks',async()=>{
  const {Readable}=await import('node:stream');
  const dir=mkdtempSync(join(tmpdir(),'plan-hook-'));
  const token='d'.repeat(64);
  writeFileSync(join(dir,'session'),token);
  const event=vi.fn(()=>({ok:true}));
  const load=vi.fn(()=>({event,observe:vi.fn()}));
  const plugin=desktopAssistant(dir,load);
  const use=vi.fn();
  if(typeof plugin.configureServer!=='function') throw Error('missing middleware');
  plugin.configureServer({middlewares:{use}} as never);
  const send=async(extra={})=>{
    const headers={'x-plan-extension':'1','sec-fetch-site':'same-origin','x-plan-session':'start','content-type':'application/json',
      host:'localhost:5188',origin:'http://localhost:5188','x-plan-desktop':token,...extra};
    const req=Object.assign(Readable.from(['{"type":"config"}']),{url:'/settings',headers,method:'POST',socket:{localPort:5188,remoteAddress:'::1'}});
    const res={setHeader:vi.fn(),end:vi.fn(),statusCode:200};
    await use.mock.calls[0][1](req,res);
    return res.statusCode;
  };
  try{
    expect(await send({'x-plan-desktop':''})).toBe(403);
    expect(await send({origin:'https://example.com'})).toBe(403);
    expect(load).not.toHaveBeenCalled();
    expect(await send()).toBe(200);
    expect(event).toHaveBeenCalledWith({type:'config'});
  }finally{rmSync(dir,{recursive:true,force:true});}
});

it('binds read tools to one trusted request and ignores options in board data',async()=>{
  const {readerFactory,requestReaders}=await import('../server/ai/reader');
  const read=vi.fn().mockResolvedValue('x'.repeat(40000));
  const policy={search:true,instructions:'test',tools:[{name:'sample',description:'sample',inputSchema:{},read}]};
  const signal=new AbortController().signal;
  const [app,browser]=await Promise.all([
    readerFactory.run(()=>policy,()=>requestReaders({})),
    requestReaders(policy)
  ]);
  expect(browser.search).toBe('disabled');
  expect(browser.specs).toEqual([]);
  expect(app.search).toBe('live');
  expect(app.specs[0]).not.toHaveProperty('read');
  const args={tool:'sample',arguments:{}};
  expect(await browser.call(args,signal)).toBeUndefined();
  expect(await app.call({...args,namespace:'untrusted'},signal)).toBeUndefined();
  expect(await app.call({...args,tool:'other'},signal)).toBeUndefined();
  expect(read).not.toHaveBeenCalled();
  expect((await app.call(args,signal))?.contentItems[0].text).toHaveLength(32000);
  read.mockRejectedValueOnce(Error('private'));
  const failure=await app.call(args,signal);
  expect(failure?.success).toBe(false);
  expect(JSON.stringify(failure)).not.toContain('private');
  expect(readerFactory.getStore()).toBeUndefined();
});

it('uses the same board instructions on desktop and web, with request-local readers',async()=>{
  const local=await import('../server/ai/local');
  const {systemPrompt}=await import('../server/ai/protocol');
  const {requestReaders}=await import('../server/ai/reader');
  const dir=mkdtempSync(join(tmpdir(),'plan-guide-'));
  const token='e'.repeat(64),use=vi.fn(),observe=vi.fn();
  writeFileSync(join(dir,'session'),token);
  writeFileSync(join(dir,'5188.json'),'{}');
  const sample={prompt:'Покажи выносками все стикеры и подпиши их цвет'};
  const browser=await systemPrompt(sample);
  const handler=vi.spyOn(local,'assistantHandler').mockReturnValue(async(_req,res)=>{
    const readers=await requestReaders(sample);
    res.end(JSON.stringify({instructions:await systemPrompt(sample),private:readers?.instructions}));
  });
  try{
    const plugin=desktopAssistant(dir,()=>({observe,event:vi.fn(),readers:()=>({search:false,instructions:'desktop-only',tools:[]})}));
    if(typeof plugin.configureServer!=='function') throw Error('missing middleware');
    plugin.configureServer({middlewares:{use}} as never);
    const req={url:'/ask',method:'POST',headers:{host:'localhost:5188','sec-fetch-site':'same-origin',
      'x-plan-desktop':token,'x-plan-turn':'sample'},socket:{localPort:5188,remoteAddress:'::1'}};
    const res={setHeader:vi.fn(),end:vi.fn(),statusCode:200};
    await use.mock.calls[0][1](req,res);
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.end.mock.calls[0][0])).toEqual({instructions:browser,private:'desktop-only'});
    expect(browser).toContain('label_callouts');
    expect(observe.mock.calls[0][2]).toContain('callouts');
    expect(await requestReaders(sample)).toMatchObject({instructions:undefined,specs:[],search:'disabled'});
    expect(browser).not.toContain('desktop-only');
  }finally{
    handler.mockRestore();
    rmSync(dir,{recursive:true,force:true});
  }
});
