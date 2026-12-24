import {promises as dns} from 'node:dns';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {afterEach,expect,it,vi} from 'vitest';
import {propose} from '../server/ai/codex';
import {codexProblem,watchDns} from '../server/ai/codexConnection';
import {codexErrors} from '../src/ai/codexErrors';

afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllEnvs();});

it('checks a stalled resolver twice and stops early when the network returns',async()=>{
  vi.useFakeTimers();
  const lookup=vi.spyOn(dns,'lookup').mockRejectedValueOnce(Error('EAI_AGAIN'))
    .mockResolvedValue({address:'127.0.0.1',family:4});
  const fail=vi.fn();
  watchDns(fail);
  await vi.advanceTimersByTimeAsync(20000);
  expect(lookup).toHaveBeenCalledTimes(2);
  expect(fail).not.toHaveBeenCalled();
});

it('bounds a stuck OS lookup, shares it and ignores a cancelled check',async()=>{
  vi.useFakeTimers();
  let done!:()=>void;
  const lookup=vi.spyOn(dns,'lookup').mockImplementation(()=>new Promise(resolve=>{
    done=()=>resolve({address:'127.0.0.1',family:4});
  }));
  const failure=vi.fn(),cancelled=vi.fn();
  const cancel=watchDns(cancelled);
  watchDns(failure);
  await vi.advanceTimersByTimeAsync(7500);
  cancel();
  await vi.advanceTimersByTimeAsync(12500);
  expect(lookup).toHaveBeenCalledTimes(1);
  expect(failure).toHaveBeenCalledOnce();
  expect(cancelled).not.toHaveBeenCalled();
  done();
  await vi.advanceTimersByTimeAsync(30000);
  expect(failure).toHaveBeenCalledOnce();
});

it.each([[401,'login'],[429,'limit'],[403,undefined],[408,'network'],[503,'busy'],[null,'network']] as const)(
  'classifies the nested HTTP status %s before retrying', (httpStatusCode,expected)=>{
    expect(codexProblem({httpConnectionFailed:{httpStatusCode}})).toBe(expected);
  });

async function fixture(event:string){
  const root=await mkdtemp(join(tmpdir(),'plan-transport-'));
  const cli=join(root,'codex'),count=join(root,'count');
  await writeFile(join(root,'auth.json'),JSON.stringify({tokens:{access_token:'fixture',account_id:'fake'}}));
  await writeFile(count,'');
  await writeFile(cli,`#!/usr/bin/env node
const fs=require('node:fs'),count=${JSON.stringify(count)};
const send=m=>console.log(JSON.stringify(m));
const notify=(method,params)=>send({method,params:{threadId:'t',...params}});
const failure=info=>notify('turn/completed',{turn:{status:'failed',error:{message:'private',codexErrorInfo:info}}});
const disconnected={responseStreamDisconnected:{httpStatusCode:null}};
require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
  const {id,method}=JSON.parse(line);
  if(!id)return;
  if(method==='thread/start')return send({id,result:{thread:{id:'t',ephemeral:true,environments:[]},sandbox:{type:'readOnly',networkAccess:false},approvalPolicy:'never'}});
  if(method==='mcpServerStatus/list')return send({id,result:{data:[]}});
  send({id,result:{}});
  if(method!=='turn/start')return;
  fs.appendFileSync(count,'x');
  const first=fs.readFileSync(count,'utf8').length===1;
  ${event}
  notify('item/completed',{item:{type:'agentMessage',text:JSON.stringify({message:'ok',operations:'[]'})}});
  notify('turn/completed',{turn:{status:'completed'}});
});
`,{mode:0o700});
  vi.stubEnv('PLAN_CODEX',cli);
  vi.stubEnv('CODEX_HOME',root);
  const warn=vi.spyOn(console,'warn').mockImplementation(()=>{});
  return {warn,remove:()=>rm(root,{recursive:true,force:true}),calls:async()=>(await readFile(count,'utf8')).length};
}
const ask=(signal=AbortSignal.timeout(8000))=>propose({prompt:'private'},signal);

const sample=()=>propose({prompt:'Сделай презентацию про кофейню в стиле этой.'},AbortSignal.timeout(8000));

it.each([
  'return process.exit(1);',
  "notify('item/started',{item:{type:'reasoning'}});return failure('other');",
])('recovers a lost reference turn before any reply: %s',async event=>{
  const f=await fixture('if(first){'+event+'}');
  try{
    expect(await sample()).toEqual({message:'ok',actions:[]});
    expect(await f.calls()).toBe(2);
    expect(JSON.stringify(f.warn.mock.calls)).not.toMatch(/кофейн|private|fixture/);
  }finally{await f.remove();}
});

it.each([
  ["return failure('other');",2],
  ["notify('item/agentMessage/delta',{delta:'private'});return failure('other');",1],
  ["return notify('turn/completed',{turn:{status:'interrupted'}});",1],
  ["return failure({httpConnectionFailed:{httpStatusCode:403}});",1],
  ["return failure('usageLimitExceeded');",1],
  ["return failure('unauthorized');",1],
  ["return notify('turn/completed',{turn:{status:'failed',error:{message:'permission denied',codexErrorInfo:'other'}}});",1],
  ["notify('error',{willRetry:false,error:{codexErrorInfo:'unauthorized'}});return process.exit(1);",1]
] as const)('bounds automatic retries for a reference: %s',async(event,calls)=>{
  const f=await fixture(event);
  try{
    await expect(sample()).rejects.toThrow();
    expect(await f.calls()).toBe(calls);
    expect(JSON.stringify(f.warn.mock.calls)).not.toMatch(/кофейн|private|fixture/);
  }finally{await f.remove();}
});

it('keeps a generic stop manual outside reference presentations',async()=>{
  const f=await fixture("return failure('other');");
  try{
    await expect(ask()).rejects.toThrow(codexErrors.stopped[0]);
    expect(await f.calls()).toBe(1);
  }finally{await f.remove();}
});

it('reconnects once with a fresh process when the first turn failed before output',{timeout:10000},async()=>{
  const f=await fixture('if(first)return failure(disconnected);');
  try{
    expect(await ask()).toEqual({message:'ok',actions:[]});
    expect(await f.calls()).toBe(2);
    expect(JSON.stringify(f.warn.mock.calls)).not.toMatch(/private|fixture/);
  } finally {await f.remove();}
});

it('does not duplicate the built-in CLI reconnect',async()=>{
  const f=await fixture("notify('error',{willRetry:true,error:{codexErrorInfo:disconnected}});");
  try{
    expect((await ask()).message).toBe('ok');
    expect(await f.calls()).toBe(1);
  } finally {await f.remove();}
});

it.each([
  ["return failure('usageLimitExceeded');",'limit',1],
  ["return failure('unauthorized');",'login',1],
  ["return send({id:75,method:'account/chatgptAuthTokens/refresh'});",'login',1],
  ["return send({id:77,method:'item/commandExecution/requestApproval'});",'isolated',1],
  ["notify('item/agentMessage/delta',{delta:'abc'});return failure(disconnected);",'network',1],
  ["return failure(disconnected);",'network',2],
] as const)('bounds attempts for %s',async(event,problem,count)=>{
  const f=await fixture(event);
  try{
    await expect(ask()).rejects.toThrow(codexErrors[problem][0]);
    expect(await f.calls()).toBe(count);
  } finally {await f.remove();}
});

it('cancels a pending reconnect',async()=>{
  const f=await fixture('return failure(disconnected);');
  const ctl=new AbortController();
  try{
    f.warn.mockImplementation(()=>ctl.abort());
    await expect(ask(ctl.signal)).rejects.toMatchObject({name:'AbortError'});
    expect(await f.calls()).toBe(1);
  } finally {await f.remove();}
});

it('distinguishes an unavailable executable from a failed login',async()=>{
  vi.spyOn(console,'warn').mockImplementation(()=>{});
  vi.stubEnv('PLAN_CODEX',join(tmpdir(),'plan-codex-not-installed','codex'));
  await expect(propose({prompt:'test'},AbortSignal.timeout(3000),'isolation')).rejects.toThrow(codexErrors.start[0]);
});

it('asks for a fresh complete reply once if the CLI returned broken nested JSON',async()=>{
  const f=await fixture("if(first){notify('item/completed',{item:{type:'agentMessage',text:JSON.stringify({message:'private',operations:'[{broken'})}});return notify('turn/completed',{turn:{status:'completed'}});}");
  try{
    expect(await ask()).toEqual({message:'ok',actions:[]});
    expect(await f.calls()).toBe(2);
    expect(JSON.stringify(f.warn.mock.calls)).not.toContain('private');
  } finally {await f.remove();}
});

it('does not reinterpret multiple plans, wrong shapes or free text as a repairable command',async()=>{
  const {malformedOperations}=await import('../server/ai/codexConnection');
  for(const x of ['bad',null,'',JSON.stringify({message:'ok',operations:'{}'}),
    JSON.stringify({message:'ok',operations:'[',actions:[]}),JSON.stringify({operations:'['})]){
    expect(malformedOperations(x)).toBe(false);
  }
});

it('recognizes an unclassified stream failure before output and keeps the raw diagnostic private',async()=>{
  const f=await fixture("if(first)return notify('turn/completed',{turn:{status:'failed',error:{codexErrorInfo:'other',message:'stream disconnected private'}}});");
  try{
    expect((await ask()).message).toBe('ok');
    expect(await f.calls()).toBe(2);
    expect(JSON.stringify(f.warn.mock.calls)).not.toContain('private');
  } finally {await f.remove();}
});
