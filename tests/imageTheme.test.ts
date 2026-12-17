import { expect, it } from 'vitest';
import { adaptImagePixels } from '../src/labs/imageTheme';

it('turns black white and lifts dark gray, preserving coverage and transparent pixels', () => {
  const data = new Uint8ClampedArray([0,0,0,255, 33,33,33,128, 80,80,80,10, 15,25,40,0]);
  adaptImagePixels(data);
  expect([...data]).toEqual([255,255,255,255, 222,222,222,128, 175,175,175,10, 15,25,40,0]);
});

it('keeps 89% brightness on colours, even dark saturated ones, and tolerates compression near black', () => {
  const data = new Uint8ClampedArray([200,100,0,255, 0,0,60,140, 24,25,26,255, 220,220,220,255]);
  adaptImagePixels(data);
  expect([...data]).toEqual([178,89,0,255, 0,0,53,140, 229,230,231,255, 196,196,196,255]);
});
