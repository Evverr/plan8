import {selectionBytes} from '../../src/ai/limits';
import { randomBytes } from 'node:crypto';
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { AssistantError, AssistantLimitError } from './protocol';
import { aiSettings, SettingsError } from './settings';

export function allowed(h:IncomingHttpHeaders,port:number,secret:string) {
  const host=h.host;
  return localHost(host,port) && h.origin==='http://'+host && h['content-type']==='application/json' &&
    !!secret && h['x-plan-session']===secret;
}

function localHost(host:string|undefined,port:number) {
  return ['127.0.0.1','localhost','[::1]'].some(name=>host===name+(port===80?'':':'+port));
}

export function assistantHandler(env=process.env) {
  const stores=new Map<number,ReturnType<typeof aiSettings>>();
  let secret=randomBytes(32).toString('hex');
  const ask=createAskHandler();
  return async(req:IncomingMessage,res:ServerResponse,path:string)=>{
    res.setHeader('Content-Type','application/json');
    res.setHeader('Cache-Control','no-store');
    const reply=(status:number,data:unknown)=>{res.statusCode=status;res.end(JSON.stringify(data));};
    const local=['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') &&
      localHost(req.headers.host,req.socket.localPort!);
    if(!local || env.PLAN_AI==='off') {
      if(path==='/config') return reply(200,null);
      return reply(403,{error:'Настройка AI доступна в локальном Plan с разрешённым AI.'});
    }
    const port=req.socket.localPort!;
    let store=stores.get(port);
    if(!store) {
      try { store=aiSettings(env,port); stores.set(port,store); }
      catch { return reply(503,{error:'Не удалось прочитать настройки AI.'}); }
    }
    const engine=store.current();
    if(path==='/config' && req.method==='GET') return reply(200,engine?.info ?? null);
    const session=path==='/session';
    const settings=path==='/settings';
    if(req.method!=='POST' || req.headers['sec-fetch-site']!=='same-origin' ||
      !allowed(req.headers,port,session || settings ? 'start' : secret))
      return reply(403,{error:'Открой Plan по локальному адресу 127.0.0.1.'});
    if(settings) {
      let body='';
      req.setEncoding('utf8');
      for await(const chunk of req) {
        body+=chunk;
        if(body.length>16000) return reply(413,{error:'Слишком длинные параметры подключения.'});
      }
      try {
        const input=JSON.parse(body);
        if(!input || typeof input!=='object') return reply(400,{error:'Проверьте параметры подключения.'});
        if(input.action==='list') return reply(200,store.state());
        const updated=store.apply(input);
        secret=randomBytes(32).toString('hex');
        return reply(200,updated);
      } catch(e) {
        if(e instanceof SettingsError || e instanceof SyntaxError)
          return reply(400,{error:e instanceof SettingsError ? e.message : 'Проверьте параметры подключения.'});
        return reply(500,{error:'Не удалось сохранить настройки.'});
      }
    }
    if(!engine) return reply(403,{error:'Помощник недоступен.'});
    if(session) return reply(200,{secret,id:engine.info.id});
    if(path!=='/ask') return reply(404,{error:'Нет такого действия.'});
    return ask(req,res,engine.propose);
  };
}

// Both assistant modes keep the same input limits, cancellation and concurrency cap.
export function createAskHandler() {
  let active=0;
  return async (req:IncomingMessage,res:ServerResponse,propose:(input:unknown,signal:AbortSignal)=>Promise<unknown>)=>{
    const reply=(status:number,data:unknown)=>{res.statusCode=status;res.end(JSON.stringify(data));};
    if(active>=4) return reply(429,{error:'Уже выполняются четыре запроса. Дождись завершения одного из них.'});
    active++;
    const controller=new AbortController();
    res.once('close',()=>controller.abort());
    try {
      let body='',bytes=0;
      req.setEncoding('utf8');
      for await(const chunk of req) {
        body+=chunk;
        if((bytes+=Buffer.byteLength(chunk))>selectionBytes) return reply(413,{error:'Выдели меньше объектов или сократи запрос.'});
      }
      const input=JSON.parse(body);
      if(typeof input?.prompt!=='string' || !input.prompt.trim() || input.prompt.length>4000)
        return reply(400,{error:'Введи запрос до 4000 символов.'});
      reply(200,await propose(input,controller.signal));
    } catch(e) {
      reply(e instanceof AssistantLimitError ? 429 : 502,
        {error:e instanceof AssistantError ? e.message : 'Не удалось получить ответ помощника. Доска не изменилась.'});
    } finally { active--; }
  };
}

export function localAssistant(): Plugin {
  return {name:'plan-local-assistant',apply:'serve',configureServer(server) {
    const handle=assistantHandler();
    server.middlewares.use('/__plan_ai',(req,res,next)=>{
      handle(req,res,req.url ?? '').catch(next);
    });
  }};
}
