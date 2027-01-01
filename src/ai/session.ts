import { personalApp } from '../labs/desktop';

const aiPath = () => personalApp() ? '/__plan_desktop_ai/' : '/__plan_ai/';

export const historyKey=(profile:string,board:string)=>'planx-ai:'+JSON.stringify([profile,board]);
export type BoardResult={ids:string[];slide?:{id:string;key:string}};
export type Message={result?:BoardResult;role:'user'|'assistant';text:string;failed?:boolean;at?:number;localTurn?:string};

export class Requests {
  private active?:AbortController;
  start() {
    this.stop();
    this.active=new AbortController();
    return this.active.signal;
  }
  stop() { this.active?.abort(); }
}

async function post(path:string,secret:string,body:unknown,signal:AbortSignal,boardId?:string,turn?:string) {
  const response=await fetch(aiPath()+path,{method:'POST',signal,redirect:'error',
    headers:{'Content-Type':'application/json','X-Plan-Session':secret,...(turn&&personalApp()&&{'X-Plan-Turn':turn}),...(boardId && {'X-Plan-Board':boardId})},body:JSON.stringify(body)});
  if(!response.headers.get('content-type')?.includes('application/json'))
    throw new Error('Помощник выключен на этом сервере.');
  const data=await response.json();
  if(!response.ok) throw new Error(data.error || 'Не удалось связаться с помощником.');
  return data;
}
export async function ask(input:unknown,signal:AbortSignal,providerId:string,boardId?:string,turn?:string):Promise<{message:string;actions:unknown[];summary?:string}> {
  const {secret,id}=await post('session','start',{},signal,boardId);
  if(id!==providerId) throw new Error('Помощник изменился. Обнови страницу.');
  return post('ask',secret,input,signal,boardId,turn);
}

export type ProviderInfo={id:string;label:string;model?:string};

export function assistantTitle(provider: ProviderInfo): string {
  if (provider.id === 'cowork') return 'AI · Коворк';
  if (provider.id === 'codex') return 'AI · Codex';
  // Earlier servers only return the combined "model (host)" label.
  const name = provider.model?.trim() || provider.label.replace(/ \([^()]+\)$/, '').trim();
  return name ? `AI · ${name}` : 'AI';
}

export async function getProvider(signal:AbortSignal,boardId?:string):Promise<ProviderInfo|null> {
  const response=await fetch(aiPath()+'config',{signal,redirect:'error',cache:'no-store',headers:boardId ? {'X-Plan-Board':boardId} : {}});
  if(!response.ok || !response.headers.get('content-type')?.includes('application/json')) return null;
  const info=await response.json();
  return typeof info?.id==='string' && typeof info.label==='string' ? info : null;
}

export type AiPreferences = { active: string | null; providers: (ProviderInfo & { removable: boolean })[] };
export function aiPreferences(body: Record<string, unknown>, signal = new AbortController().signal): Promise<AiPreferences> {
  return post('settings', 'start', body, signal);
}
