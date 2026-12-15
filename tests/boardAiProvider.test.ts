import {expect,it,vi} from 'vitest';
import {readCoworkReply} from '../server/ai/cowork';
import {provider} from '../server/ai/provider';
import {parseReply} from '../server/ai/protocol';
import {ask, assistantTitle} from '../src/ai/session';

const env={PLAN_AI:'custom',PLAN_AI_URL:'https://example.org/v1/chat/completions',PLAN_AI_MODEL:'demo',PLAN_AI_KEY:'private-fixture'};

it('names the connected assistant without the account limit or server address', () => {
  expect(assistantTitle(provider({ PLAN_AI: 'codex' })!.info)).toBe('AI · Codex');
  expect(assistantTitle(provider({ PLAN_AI: 'cowork' })!.info)).toBe('AI · Коворк');
  const { info } = provider({ ...env, PLAN_AI_MODEL: 'Demo (local)' })!;
  expect(assistantTitle(info)).toBe('AI · Demo (local)');
  expect(assistantTitle({ id: info.id, label: info.label })).toBe('AI · Demo (local)');
});

it('defaults to off, preserves the old launch flag and rejects unsafe endpoints',()=>{
  for(const mode of [undefined,'off','unknown','custom']) expect(provider({PLAN_AI:mode})).toBeNull();
  for(const mode of ['1','codex']) expect(provider({PLAN_AI:mode})?.info.id).toBe('codex');
  expect(provider({...env,PLAN_AI_URL:'http://example.org'})).toBeNull();
  expect(provider({...env,PLAN_AI_URL:'http://localhost:8000/chat'})).not.toBeNull();
  expect(provider({...env,PLAN_AI_MODEL:'other'})?.info.id).not.toBe(provider(env)?.info.id);
});

it('uses the shared skill and returns board commands without exposing the key in configuration',async()=>{
  const engine=provider(env)!;
  expect(JSON.stringify(engine.info)).not.toContain(env.PLAN_AI_KEY);
  const content=JSON.stringify({message:'OK',operations:'[]'});
  const send=vi.fn(async (_url:URL,_options:RequestInit)=>new Response(JSON.stringify({choices:[{message:{content}}]})));
  vi.stubGlobal('fetch',send);
  try {
    expect(await engine.propose({prompt:'Привет'},new AbortController().signal)).toEqual({message:'OK',actions:[]});
    const [url,options]=send.mock.calls[0];
    expect(url.href).toBe(env.PLAN_AI_URL);
    expect(options.redirect).toBe('error');
    expect(options.headers).toMatchObject({Authorization:'Bearer '+env.PLAN_AI_KEY});
    expect(JSON.parse(String(options.body)).messages[0].content).toContain('add_items');
  } finally { vi.unstubAllGlobals(); }
});

it('rejects malformed operations',()=>{
  expect(()=>parseReply('{"message":"ok","operations":"{}"}')).toThrow();
  expect(parseReply('{"message":"ok","actions":[]}').actions).toEqual([]);
});

it('stops before sending board data if the provider changed',async()=>{
  const send=vi.fn(async()=>Response.json({secret:'fixture',id:'other'}));
  vi.stubGlobal('fetch',send);
  try {
    await expect(ask({},new AbortController().signal,'codex')).rejects.toThrow('изменился');
    expect(send).toHaveBeenCalledTimes(1);
  } finally { vi.unstubAllGlobals(); }
});


it('uses only the final Cowork result and rejects failed or incomplete replies', () => {
  expect(provider({PLAN_AI:'cowork'})?.info.id).toBe('cowork');
  const result = JSON.stringify({message:'Готово', operations:'[]'});
  const final = {type:'result', is_error:false, result};
  expect(readCoworkReply(JSON.stringify([{type:'system'}, final]))).toEqual({message:'Готово', actions:[]});
  expect(() => readCoworkReply(JSON.stringify([{...final, is_error:true}]))).toThrow();
  expect(() => readCoworkReply(JSON.stringify([{type:'assistant', result}]))).toThrow();
  expect(() => readCoworkReply('broken')).toThrow();
});
