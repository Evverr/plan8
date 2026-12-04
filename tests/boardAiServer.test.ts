import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { vi } from 'vitest';
import { propose } from '../server/ai/codex';
import { prepare } from '../src/ai/actions';
import { Board } from '../src/model/board';

import { expect, it } from 'vitest';
import { allowed } from '../server/ai/local';
import { isolated } from '../server/ai/codex';

it('requires the loopback host, exact origin and session secret', () => {
  const h = {host:'127.0.0.1:5191',origin:'http://127.0.0.1:5191','x-plan-session':'abc','content-type':'application/json'};
  expect(allowed(h,5191,'abc')).toBe(true);
  for (const key of Object.keys(h)) expect(allowed({...h,[key]:'other'},5191,'abc')).toBe(false);
});
it('fails closed without explicit isolation', () => {
  const t = {thread:{ephemeral:true,environments:[]},sandbox:{type:'readOnly',networkAccess:false},approvalPolicy:'never'};
  expect(isolated(t)).toBe(true);
  expect(isolated({...t,thread:{ephemeral:true}})).toBe(false);
  expect(isolated({...t,sandbox:{type:'readOnly',networkAccess:true}})).toBe(false);
});

it('runs the private protocol with fake credentials and applies the simulated reply',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'plan-fake-'));
  try {
    const cli=join(dir,'codex');
    await writeFile(join(dir,'auth.json'),JSON.stringify({tokens:{access_token:'fixture',account_id:'fake'}}));
    await writeFile(cli,`#!/usr/bin/env node
const send=m=>console.log(JSON.stringify(m));
require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
  const {id,method,params}=JSON.parse(line);
  if(!id)return;
  if(method==='account/login/start' && params.accessToken!=='fixture') process.exit(1);
  if(method==='thread/start')return send({id,result:{thread:{id:'t',ephemeral:params.ephemeral,environments:params.environments},sandbox:{type:'readOnly',networkAccess:false},approvalPolicy:params.approvalPolicy}});
  if(method==='mcpServerStatus/list')return send({id,result:{data:[]}});
  send({id,result:{}});
  if(method==='turn/start'){
    const operations=JSON.stringify([{op:'add_items',items:[{ref:'a',type:'sticky',x:1,y:2,text:'Привет'}]}]);
    send({method:'item/completed',params:{threadId:'t',item:{type:'agentMessage',text:JSON.stringify({message:'Готово',operations})}}});
    send({method:'turn/completed',params:{threadId:'t',turn:{status:'completed'}}});
  }
});
`,{mode:0o700});
    vi.stubEnv('PLAN_CODEX',cli);
    vi.stubEnv('CODEX_HOME',dir);
    const reply=await propose({prompt:'Добавь стикер'},AbortSignal.timeout(3000));
    const b=new Board();
    prepare(b,[],reply.actions).commit();
    expect(b.list()[0].text).toBe('Привет');
    b.undo();
    expect(b.list()).toHaveLength(0);
  } finally {
    vi.unstubAllEnvs();
    await rm(dir,{recursive:true,force:true});
  }
});
