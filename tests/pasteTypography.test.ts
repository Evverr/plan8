import { expect, it } from 'vitest';
import { insertText, objectText, readFace, textLook } from '../src/labs/pasteTypography';
import type { Item } from '../src/model/types';

const item: Item = { id:'t', type:'text', x:0, y:0, w:120, h:40, z:1, text:'ABCD', ff:'onest', fs:16 };

it('resolves installed fonts, points and inherited sizes without importing CSS', () => {
  expect(readFace('"Unknown", "Shantell Sans", cursive', '15pt')).toEqual({ ff:'shantell', fs:20 });
  expect(readFace('', '150%', { ff:'serif', fs:20 })).toEqual({ ff:'serif', fs:30 });
  expect(readFace('Unknown', '999999px')).toEqual({});
});

it('lifts a common font onto the item and keeps the individual sizes', () => {
  expect(textLook({text:'ABCD', runs:[{s:0,e:2,ff:'hand',fs:18},{s:2,e:4,ff:'hand',fs:24}]}))
    .toEqual({ff:'hand',rs:[{s:0,e:2,fs:18},{s:2,e:4,fs:24}]});
});

it('pastes inside a styled run without changing neighbouring letters', () => {
  const t = {...item, rs:[{s:0,e:4,ff:'serif',fs:24,b:true}]};
  const pasted = insertText(t,1,3,{text:'X',runs:[{s:0,e:1,ff:'mono',fs:36}]});
  expect(pasted).toEqual({text:'AXD',rs:[{s:0,e:1,ff:'serif',fs:24,b:true},{s:1,e:2,ff:'mono',fs:36,b:true},{s:2,e:3,ff:'serif',fs:24,b:true}]});
  expect(insertText(t,1,3,{text:'X',runs:[]}).rs?.[1]).toMatchObject({ff:'serif',fs:24});
});

it('extracts one Plan text object and clears typography only for the plain paste', () => {
  const json=JSON.stringify({items:[{...item,rs:[{s:0,e:2,fs:24}]}]});
  expect(objectText(json,true)).toEqual({text:'ABCD',runs:[]});
  expect(objectText(json,false)?.runs).toEqual([{s:0,e:2,ff:'onest',fs:24},{s:2,e:4,ff:'onest',fs:16}]);
  expect(objectText(JSON.stringify({items:[item,item]}),true)).toBeNull();
  expect(objectText(JSON.stringify({items:[{...item,type:'rect'}]}),true)).toBeNull();
});
