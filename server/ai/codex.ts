import {requestReaders} from './reader';
import {AssistantError, AssistantLimitError, codexSlideFormat, parseReply, replySchema, systemPrompt} from './protocol';
import {codexErrors, type CodexProblem} from '../../src/ai/codexErrors';
import {codexProblem, malformedOperations, retryableStop, watchDns} from './codexConnection';
import {asksForSample,slideRequest} from '../../src/ai/requestedBlock';
import {setTimeout as wait} from 'node:timers/promises';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

export {AssistantError};
class ConnectionError extends AssistantError{
  constructor(readonly kind:CodexProblem,readonly retry=false,readonly stage?:'startup'|'closed'|'failed'|'interrupted'){
    super(codexErrors[kind][0]);
  }
}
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
  throw new ConnectionError('login');
}

export async function propose(input: unknown, signal: AbortSignal, probeOnly:'isolation' | 'login' | undefined=undefined) {
  const started=Date.now(),deadline=started+120000;
  let repair=false;
  for(let attempt=1;;attempt++){
    signal.throwIfAborted();
    try {
      return await run(input,signal,probeOnly,deadline,repair);
    } catch(e) {
      signal.throwIfAborted();
      if(!(e instanceof ConnectionError)) throw e;
      // Only fixed categories and timings, no provider text, prompts or IDs.
      console.warn('[Plan Codex]',e.kind,'attempt',attempt,'elapsedMs',Date.now()-started,...(e.stage?[e.stage]:[]));
      if(probeOnly||!e.retry||attempt!==1||deadline-Date.now()<15000) throw e;
      repair=e.kind==='protocol';
      if(!repair) await wait(1200,undefined,{signal});
    }
  }
}

// No action is applied by this worker. Only a complete reply reaches the editor.
async function run(input:unknown,signal:AbortSignal,probeOnly:'isolation'|'login'|undefined,deadline:number,repair:boolean){
  const readers=probeOnly?undefined:await requestReaders(input);
  // A trusted desktop source can answer locally. The normal editor still
  // validates the proposed actions, and no prompt or local data leaves the host.
  signal.throwIfAborted();
  if(readers?.localReply) return readers.localReply;
  const search=readers?.search??'disabled';
  let threadId:string|undefined;
  const dir = await mkdtemp(join(tmpdir(),'plan-ai-'));
  const flags = ['shell_tool','unified_exec','apps','plugins','hooks','multi_agent','image_generation','js_repl','code_mode'];
  const child = spawn(process.env.PLAN_CODEX || 'codex',
    ['app-server','--listen','stdio://','-c','web_search='+JSON.stringify(search),'-c','analytics.enabled=false',
      ...flags.flatMap(f=>['--disable',f])],
    {cwd:dir,env:{PATH:process.env.PATH,HOME:dir,CODEX_HOME:dir,TMPDIR:dir,LANG:'en_US.UTF-8'},
      stdio:['pipe','pipe','ignore']});
  const stop = () => {child.kill('SIGKILL');};
  let failure:CodexProblem|undefined;
  function fail(kind:CodexProblem){failure??=kind;stop();}
  const timer=setTimeout(()=>fail('timeout'),Math.max(0,deadline-Date.now()));
  signal.addEventListener('abort',stop,{once:true});
  const exited = new Promise<void>(resolve=>child.once('close',()=>resolve()));
  child.on('error',()=>fail('start'));
  child.stdin.on('error',()=>fail('stopped'));
  const prompt=(input as {prompt?:unknown}|null)?.prompt;
  const reference=typeof prompt==='string'&&!!slideRequest(prompt)&&asksForSample(prompt);
  let submitted=false,received=false,answerStarted=false,checking=false;
  let lastError:unknown,blocked=false;
  const retryReference=()=>reference&&!answerStarted&&!blocked&&!signal.aborted;
  let stopDns=()=>{};
  function watch(){
    if(probeOnly||received||checking) return;
    checking=true;
    stopDns=watchDns(()=>fail('dns'));
  }
  const lines = createInterface({input:child.stdout})[Symbol.asyncIterator]();
  let seq=0, size=0, output='';
  function send(data:unknown) { child.stdin.write(JSON.stringify(data)+'\n'); }
  async function next() {
    const line=await lines.next();
    signal.throwIfAborted();
    if(failure||line.done){
      const kind=failure??'stopped';
      throw new ConnectionError(kind,kind==='stopped'&&(!submitted||retryReference()),submitted?'closed':'startup');
    }
    if((size+=line.value.length)>2_000_000) throw new ConnectionError('protocol');
    let m;
    try {m=JSON.parse(line.value);} catch {throw new ConnectionError('protocol');}
    if(!m||typeof m!=='object') throw new ConnectionError('protocol');
    if(submitted && m.method==='item/tool/call' && m.id!=null && m.params?.threadId===threadId){
      const result=await readers?.call(m.params,signal);
      if(!result) throw new ConnectionError('isolated');
      send({id:m.id,result});
      return {};
    }
    // Reject all other server-initiated requests, including token refresh.
    if(m.method && m.id!=null)
      throw new ConnectionError(m.method==='account/chatgptAuthTokens/refresh'?'login':'isolated');
    return m;
  }
  async function rpc(method:string,params:unknown) {
    const id=++seq;
    send({id,method,params});
    for (;;) {
      const m=await next();
      if(m.id!==id) continue;
      if(m.error) throw new ConnectionError(method==='account/login/start'?'login':'protocol');
      return m.result;
    }
  }
  try {
    signal.throwIfAborted();
    await rpc('initialize',{clientInfo:{name:'plan_local',version:'1.0.0'},capabilities:{experimentalApi:true}});
    send({method:'initialized'});
    if(probeOnly!=='isolation') await rpc('account/login/start',await login());
    const slideFormat=codexSlideFormat(input,repair);
    let instructions=await systemPrompt(input,!!slideFormat);
    if(readers?.instructions) instructions=instructions.replace('Не вызывай внешние инструменты.','')+'\n'+readers.instructions;
    const baseInstructions=repair&&!slideFormat?instructions+'\nThe previous response could not be decoded. Generate a fresh complete JSON object. Double-escape line breaks and quotes inside the operations JSON string. Prefer short plain text.':instructions;
    watch();
    const t=await rpc('thread/start',{cwd:dir,ephemeral:true,environments:[],approvalPolicy:'never',
      sandbox:'read-only',baseInstructions,config:{web_search:search},
      ...(readers?.specs.length?{dynamicTools:readers.specs}:{})});
    if(!t||!isolated(t)||!t.thread?.id) throw new ConnectionError('isolated');
    const servers=await rpc('mcpServerStatus/list',{});
    if(!Array.isArray(servers?.data)||servers.data.length||servers.nextCursor) throw new ConnectionError('isolated');
    if(probeOnly) return {message:'isolated',actions:[]};
    signal.throwIfAborted();
    // A slow model may still be working. Once the turn is submitted, only
    // recheck DNS if the CLI itself reports a connection failure.
    stopDns();
    checking=false;
    threadId=t.thread.id;
    submitted=true;
    await rpc('turn/start',{threadId:t.thread.id,environments:[],outputSchema:slideFormat??replySchema(input),
      input:[{type:'text',text:JSON.stringify(input),text_elements:[]}]});
    for (;;) {
      const m=await next();
      if(m.params?.threadId!==t.thread.id) continue;
      if(m.method==='error'){
        // Let the CLI finish its own reconnect. Never race it with a second worker.
        const info=m.params.error?.codexErrorInfo;
        if(!m.params.willRetry){
          lastError=info;
          if(!retryableStop(info,m.params.error?.message)&&!['network','busy'].includes(codexProblem(info)??'')) blocked=true;
        }
        else if(codexProblem(info)==='network') watch();
        continue;
      }
      const item=m.params.item;
      if(m.method==='item/agentMessage/delta'||item?.type==='agentMessage'&&item.text) answerStarted=true;
      if(item?.type==='agentMessage'||item?.type==='reasoning'||m.method==='item/agentMessage/delta'){
        received=true;
        stopDns();
      }
      if(m.method==='item/completed' && item?.type==='agentMessage') output=item.text;
      if(m.method!=='turn/completed') continue;
      const turn=m.params.turn;
      if(turn?.status!=='completed'){
        const info=turn?.error?.codexErrorInfo??lastError;
        const kind=codexProblem(info);
        if(kind==='limit') throw new AssistantLimitError(codexErrors.limit[0]);
        if(kind==='context') throw new AssistantError('Слишком много данных для Codex. Выдели меньше объектов или сократи запрос.');
        const failed=turn?.status==='failed';
        const canReconnect=failed&&!blocked&&(!received||retryReference());
        if(kind) throw new ConnectionError(kind,canReconnect&&(kind==='network'||kind==='busy'));
        // Older CLI builds may report a generic error after all reconnects.
        // Only classify transport errors. Never forward the provider's text.
        if((info==null||info==='other')&&turn?.status==='failed'&&
          /stream disconnected|connection (?:reset|timed out)|error sending request|failed to connect|dns error/i.test(turn.error?.message??''))
          throw new ConnectionError('network',canReconnect&&retryableStop(info,turn.error?.message));
        throw new ConnectionError('stopped',failed&&retryReference()&&retryableStop(info,turn?.error?.message),
          failed?'failed':'interrupted');
      }
      try {return parseReply(output);}
      catch(e){
        if(!(e instanceof AssistantError)) throw e;
        throw new ConnectionError('protocol',malformedOperations(output));
      }
    }
  } finally {
    stopDns();
    clearTimeout(timer);
    signal.removeEventListener('abort',stop);
    stop();
    await exited;
    await rm(dir,{recursive:true,force:true});
  }
}
