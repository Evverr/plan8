import {AssistantError, parseReply, schema, systemPrompt} from './protocol';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

export {AssistantError};
const unavailable = 'Не удалось подключить изолированный Codex. Проверь версию CLI и вход в ChatGPT.';
type Started = {thread?: {id?:string; ephemeral?:boolean; environments?:unknown[] | null};
  sandbox?: {type?:string; networkAccess?:boolean}; approvalPolicy?:string};
export function isolated(t: Started) {
  return t.thread?.ephemeral === true && Array.isArray(t.thread.environments) && !t.thread.environments.length &&
    t.sandbox?.type === 'readOnly' && t.sandbox.networkAccess === false && t.approvalPolicy === 'never';
}



// The official CLI accepts an external, short-lived ChatGPT token over private stdio.
// Never copy the user's profile, refresh token, hooks or MCP configuration into the worker.
async function login() {
  try {
    const file = join(process.env.CODEX_HOME || join(homedir(),'.codex'),'auth.json');
    const {tokens} = JSON.parse(await readFile(file,'utf8'));
    if (tokens?.access_token && tokens.account_id)
      return {type:'chatgptAuthTokens',accessToken:tokens.access_token,chatgptAccountId:tokens.account_id};
  } catch { /* Never include credentials or provider errors in HTTP responses. */ }
  throw new AssistantError('Войди в Codex через ChatGPT на этом Mac и повтори запрос.');
}

export async function propose(input: unknown, signal: AbortSignal, probeOnly:'isolation' | 'login' | undefined=undefined) {
  const dir = await mkdtemp(join(tmpdir(),'plan-ai-'));
  const flags = ['shell_tool','unified_exec','apps','plugins','hooks','multi_agent','image_generation','js_repl','code_mode'];
  const child = spawn(process.env.PLAN_CODEX || 'codex',
    ['app-server','--listen','stdio://','-c','web_search="disabled"','-c','analytics.enabled=false',
      ...flags.flatMap(f=>['--disable',f])],
    {cwd:dir,env:{PATH:process.env.PATH,HOME:dir,CODEX_HOME:dir,TMPDIR:dir,LANG:'en_US.UTF-8'},
      stdio:['pipe','pipe','ignore']});
  const stop = () => child.kill('SIGKILL');
  const timer = setTimeout(stop,120000);
  signal.addEventListener('abort',stop,{once:true});
  const exited = new Promise<void>(resolve=>child.once('close',()=>resolve()));
  child.on('error',stop);
  child.stdin.on('error',stop);
  const lines = createInterface({input:child.stdout})[Symbol.asyncIterator]();
  let seq=0, size=0, output='';
  function send(data:unknown) { child.stdin.write(JSON.stringify(data)+'\n'); }
  async function next() {
    const line=await lines.next();
    if(line.done || (size+=line.value.length)>2_000_000) throw new AssistantError(unavailable);
    const m=JSON.parse(line.value);
    // No approvals, external tool calls or credential refresh callbacks.
    if(m.method && m.id!=null) throw new AssistantError(unavailable);
    return m;
  }
  async function rpc(method:string,params:unknown) {
    const id=++seq;
    send({id,method,params});
    for (;;) {
      const m=await next();
      if(m.id!==id) continue;
      if(m.error) throw new AssistantError(method==='account/login/start' ?
        'Обнови вход в Codex через ChatGPT и повтори запрос.' : unavailable);
      return m.result;
    }
  }
  try {
    signal.throwIfAborted();
    await rpc('initialize',{clientInfo:{name:'plan_local',version:'1.0.0'},capabilities:{experimentalApi:true}});
    send({method:'initialized'});
    if(probeOnly!=='isolation') await rpc('account/login/start',await login());
    const t=await rpc('thread/start',{cwd:dir,ephemeral:true,environments:[],approvalPolicy:'never',
      sandbox:'read-only',baseInstructions:await systemPrompt(input),config:{web_search:'disabled'}});
    if(!isolated(t) || !t.thread.id) throw new AssistantError(unavailable);
    const servers=await rpc('mcpServerStatus/list',{});
    if(servers.data.length || servers.nextCursor) throw new AssistantError(unavailable);
    if(probeOnly) return {message:'isolated',actions:[]};
    signal.throwIfAborted();
    await rpc('turn/start',{threadId:t.thread.id,environments:[],outputSchema:schema,
      input:[{type:'text',text:JSON.stringify(input),text_elements:[]}]});
    for (;;) {
      const m=await next();
      if(m.params?.threadId!==t.thread.id) continue;
      const item=m.params.item;
      if(m.method==='item/completed' && item?.type==='agentMessage') output=item.text;
      if(m.method!=='turn/completed') continue;
      if(m.params.turn.status!=='completed') throw new AssistantError('Codex не завершил запрос. Проверь вход и доступный лимит.');
      return parseReply(output);

    }
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort',stop);
    stop();
    await exited;
    await rm(dir,{recursive:true,force:true});
  }
}
