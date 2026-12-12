import {chatKey,contextId,forgetDeleted} from '../src/ai/conversations';
import {vi} from 'vitest';
import { expect,it } from 'vitest';
import { historyKey, Requests } from '../src/ai/session';
it('separates local profiles and boards',()=>{
  expect(new Set([historyKey('a','b'),historyKey('b','a'),historyKey('a','a')]).size).toBe(3);
});
it('ignores late responses after stop, clear or switching boards',()=>{
  const r=new Requests(), first=r.start(), second=r.start();
  expect(first.aborted).toBe(true);
  r.stop();
  expect(second.aborted).toBe(true);
});

it('keeps existing board history and keys a group independently of selection order',()=>{
  expect(chatKey('p','b','codex')).toBe(historyKey('p','b'));
  expect(chatKey('p','b','cowork')).toBe(historyKey('p','b')+':cowork');
  expect(contextId(['b','a'])).toBe(contextId(['a','b']));
  const key=(...ids:string[])=>chatKey('p','b','cowork',new Set(ids));
  expect(new Set([key(),key('a'),key('b'),key('a','b')]).size).toBe(4);
});
it('deleting a member forgets its local conversations including closed groups only on that board',()=>{
  const key=(b:string,...ids:string[])=>chatKey('p',b,'cowork',new Set(ids));
  const keep=[key('b'),key('b','y'),key('other','x')];
  const store:Record<string,unknown>=Object.fromEntries([...keep,key('b','x'),key('b','x','y')].map(k=>[k,'[]']));
  Object.defineProperty(store,'removeItem',{value:(k:string)=>delete store[k]});
  vi.stubGlobal('localStorage',store);
  try {
    forgetDeleted('b',new Set(['x']));
    expect(Object.keys(store).sort()).toEqual(keep.sort());
  } finally {vi.unstubAllGlobals();}
});
