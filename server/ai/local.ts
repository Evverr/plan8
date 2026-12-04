import { randomBytes } from 'node:crypto';
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { AssistantError } from './protocol';
import { provider } from './provider';

export function allowed(h:IncomingHttpHeaders,port:number,secret:string) {
  const host=h.host;
  return localHost(host,port) && h.origin==='http://'+host && h['content-type']==='application/json' &&
    !!secret && h['x-plan-session']===secret;
}

function localHost(host:string|undefined,port:number) {
  return ['127.0.0.1','localhost','[::1]'].some(name=>host===name+(port===80?'':':'+port));
}

export function assistantHandler(env=process.env) {
  const engine=provider(env);
  if(env.PLAN_AI==='custom' && !engine) console.warn('Plan AI выключен. Проверь PLAN_AI_URL и PLAN_AI_MODEL.');
  const secret=randomBytes(32).toString('hex');
  let busy=false;
  return async(req:IncomingMessage,res:ServerResponse,path:string)=>{
    res.setHeader('Content-Type','application/json');
    res.setHeader('Cache-Control','no-store');
    const reply=(status:number,data:unknown)=>{res.statusCode=status;res.end(JSON.stringify(data));};
    const local=['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') &&
      localHost(req.headers.host,req.socket.localPort!);
    if(path==='/config' && req.method==='GET') return reply(200,local && engine ? engine.info : null);
    if(!local || !engine) return reply(403,{error:'Помощник недоступен.'});
    const session=path==='/session';
    if(req.method!=='POST' ||
      req.headers['sec-fetch-site']!=='same-origin' ||
      !allowed(req.headers,req.socket.localPort!,session?'start':secret))
      return reply(403,{error:'Открой Plan по локальному адресу 127.0.0.1.'});
    if(session) return reply(200,{secret,id:engine.info.id});
    if(path!=='/ask') return reply(404,{error:'Нет такого действия.'});
    if(busy) return reply(429,{error:'Дождись завершения предыдущего запроса.'});
    busy=true;
    const controller=new AbortController();
    res.once('close',()=>controller.abort());
    try {
      let body='';
      req.setEncoding('utf8');
      for await(const chunk of req) {
        body+=chunk;
        if(body.length>64000) return reply(413,{error:'Выдели меньше объектов или сократи запрос.'});
      }
      const input=JSON.parse(body);
      if(typeof input?.prompt!=='string' || !input.prompt.trim() || input.prompt.length>4000)
        return reply(400,{error:'Введи запрос до 4000 символов.'});
      reply(200,await engine.propose(input,controller.signal));
    } catch(e) {
      reply(502,{error:e instanceof AssistantError ? e.message : 'Не удалось получить ответ помощника. Доска не изменилась.'});
    } finally { busy=false; }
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
