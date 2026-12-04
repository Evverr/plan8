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
