import {createHash} from 'node:crypto';
import * as codex from './codex';
import * as cowork from './cowork';
import * as custom from './custom';

export function provider(env:NodeJS.ProcessEnv) {
  switch(env.PLAN_AI) {
    case '1':
    case 'codex':
      return {info:{id:'codex',label:'OpenAI (лимит Codex)'},propose:codex.propose};
    case 'cowork':
      return {info:{id:'cowork',label:'Битрикс24 Коворк'},propose:cowork.propose};
    case 'custom': {
      const model=env.PLAN_AI_MODEL?.trim();
      let url:URL;
      try { url=new URL(env.PLAN_AI_URL ?? ''); } catch { return null; }
      const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
      if(!model || url.username || url.password || url.hash ||
        !(url.protocol==='https:' || (local && url.protocol==='http:'))) return null;
      const id='custom-'+createHash('sha256').update(JSON.stringify([url.href,model])).digest('hex');
      const endpoint={url,model,key:env.PLAN_AI_KEY};
      return {info:{id,model,label:model+' ('+url.host+')'},
        propose:(input:unknown,signal:AbortSignal)=>custom.propose(endpoint,input,signal)};
    }
    default: return null;
  }
}
