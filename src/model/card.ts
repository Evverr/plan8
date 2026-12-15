import { CARD_EMOJIS, CARD_TEXT_INSET, type Item } from './types';

export function cardLayout(text='Карточка',color='blue',emoji?:string){
  const w = 404, h = 235, edge = 20;
  const parts: Item[] = [
    { id: 'shape', type: 'rect', x: edge, y: edge, w: 364, h: 195, z: 1, color, rad: 16, sc: 'none', nt: true, text: '' },
    { id: 'text', type: 'text', x: edge + CARD_TEXT_INSET.x, y: edge + CARD_TEXT_INSET.y, w: 277, h: 150, z: 2, fs: 18, tb: true, text },
    { id: 'emoji', type: 'emoji', x: 339, y: 37, w: 27, h: 27, z: 3, emoji: emoji ?? CARD_EMOJIS.get(color.toLowerCase()) ?? CARD_EMOJIS.get('blue') },
  ];
  const frame: Item = {
    id: 'card', type: 'frame', x: 0, y: 0, w, h, z: 0, comp: true, cardTemplate: true,
    text: 'Карточка', members: parts.map(part => part.id),
  };
  return {frame,parts,links:[]};
}
