import {readerFactory,type ReaderFactory} from './ai/reader';
import {skillDirectory} from './ai/guide';
import { timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { IncomingMessage } from 'node:http';
import type { Plugin } from 'vite';
import { createRequire } from 'node:module';
import {promptObserver,type PromptObserver} from './ai/protocol';
import { allowed, assistantHandler } from './ai/local';

type RequestMeta = Pick<IncomingMessage,'headers'> & {
  socket: Pick<IncomingMessage['socket'],'localPort'|'remoteAddress'>;
};

// The renderer flag only selects a route. Never accept a browser flag as authorization.
export function desktopRequest(req:RequestMeta, directory:string){
  const token=req.headers['x-plan-desktop'];
  if(req.socket.localPort!==5188 || req.headers.host!=='localhost:5188' ||
    !['::1','127.0.0.1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress??'') ||
    req.headers['sec-fetch-site']!=='same-origin' ||
    typeof token!=='string' || !/^[a-f0-9]{64}$/.test(token)) return false;
  try {
    const actual=readFileSync(join(directory,'session'));
    return actual.length===token.length && timingSafeEqual(actual,Buffer.from(token));
  } catch {return false;}
}

// Seed once from the former shared configuration, then use independent settings and sessions.
export function desktopSettings(env:NodeJS.ProcessEnv, directory:string){
  const file=join(directory,'5188.json');
  const original=join(env.PLAN_AI_SETTINGS_DIR || join(homedir(),'.planx','ai'),'5188.json');
  if(!existsSync(file) && existsSync(original)){
    mkdirSync(directory,{recursive:true,mode:0o700});
    writeFileSync(file,readFileSync(original),{flag:'wx',mode:0o600});
  }
  return {...env,PLAN_AI_SETTINGS_DIR:directory};
}

type Extension={readers?:ReaderFactory;event:(payload:unknown)=>unknown;observe:(id:string,...args:Parameters<PromptObserver>)=>void};
function localExtension(directory:string):Extension|undefined{
  const file=join(process.cwd(),'macos','ai-extension.cjs');
  if(!existsSync(file)) return;
  // Vite can restart its middleware in the same Node process.
  const load=createRequire(file);
  delete load.cache[load.resolve(file)];
  return load(file)(directory);
}

// Registered only by the local development server. The production server has no desktop route.
export function desktopAssistant(directory=join(homedir(),'.planx','desktop'),load=localExtension):Plugin{
  return {name:'plan-desktop-assistant',apply:'serve',configureServer(server){
    let extension:Extension|undefined;
    let handle:ReturnType<typeof assistantHandler>|undefined;
    server.middlewares.use('/__plan_desktop_ai',async(req,res)=>{
      res.setHeader('Content-Type','application/json');
      res.setHeader('Cache-Control','no-store');
      if(!desktopRequest(req,directory)){
        res.statusCode=403;
        res.end('{}');
        return;
      }
      try {
        // Reuse the signed channel. An extension event must never fall through to AI settings.
        if(req.headers['x-plan-extension']!==undefined){
          if(req.url!=='/settings'||req.method!=='POST'||!allowed(req.headers,5188,'start')){
            res.statusCode=403;
            return res.end('{}');
          }
          extension??=load(directory);
          if(!extension) return res.end('null');
          let body='';
          req.setEncoding('utf8');
          for await(const chunk of req){
            body+=chunk;
            if(body.length>1_000_000){res.statusCode=413;return res.end('{}');}
          }
          return res.end(JSON.stringify(extension.event(JSON.parse(body))));
        }
        handle??=assistantHandler(desktopSettings(process.env,directory));
        const dispatch=()=>handle!(req,res,req.url??'');
        if(req.url!=='/ask') return await dispatch();
        const id=req.headers['x-plan-turn'];
        const localSkill=join(process.cwd(),'macos','skills','planx-board');
        try {extension??=load(directory);} catch { /* AI still works without the extension. */ }
        const run=()=>typeof id==='string'&&extension
          ?promptObserver.run((...args)=>extension!.observe(id,...args),dispatch)
          :dispatch();
        // Access is tied to this signed request, independently of the optional review log.
        const invoke=()=>extension?.readers?readerFactory.run(extension.readers,run):run();
        return await (existsSync(join(localSkill,'SKILL.md'))?skillDirectory.run(localSkill,invoke):invoke());
      } catch {
        res.statusCode=503;
        res.end('{}');
      }
    });
  }};
}
