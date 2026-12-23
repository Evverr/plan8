import type { Item } from '../model/types';
import { bevelSize, waveHeight } from './shapeGeometry';

/** Flowchart symbols. The silhouette (also used for picking, links and shadows) is
 * filled once. Strokes inside it never stack translucent fills on top of each other. */
type Point = { x: number; y: number };
type Insets = [left: number, top: number, bottom?: number, right?: number];
const line = (...xy: number[]): Point[] =>
  Array.from({ length: xy.length / 2 }, (_, i) => ({ x: xy[2*i], y: xy[2*i+1] }));
const sample = (count: number, point: (t: number) => Point) =>
  Array.from({ length: count + 1 }, (_, i) => point(i / count));
const arc = (x: number, y: number, rx: number, ry: number, from: number, to: number) =>
  sample(Math.ceil(Math.abs(to - from) / 6), t => {
    const a = (from + t * (to - from)) * Math.PI / 180;
    return { x: x + rx * Math.cos(a), y: y + ry * Math.sin(a) };
  });
const wave = (y: number, amplitude: number, width = 100, dx = 0, span = width) =>
  sample(Math.ceil(48 * span / width), t => ({
    x: dx + width - span * t, y: y - amplitude * Math.sin(t * span / width * 2 * Math.PI),
  }));
const box = line(0,0, 100,0, 100,100, 0,100);
const doc = [...line(0,0, 100,0), ...wave(87,13)];
const stack = (paper: boolean) => {
  const edge = (dx: number, dy: number) => paper
    ? wave(90 - dy, 10, 88, dx, dx ? 6 : 88)
    : line(88+dx,100-dy, dx ? 82+dx : 0,100-dy);
  return [...line(0,24, 6,24, 6,12, 12,12, 12,0, 100,0), ...edge(12,24), ...edge(6,12), ...edge(0,0)];
};
const pages = (height: number) => [line(12,12, 94,12, 94,height-12), line(6,24, 88,24, 88,height)];
const rightEnd = arc(80,50,20,50,-90,90);
// Sequence actor proportions on a 72 × 130 box. The limbs are open strokes;
// give them a little width for picking and attaching connectors.
export const actorHead = { x:50, y:300/13, rx:125/3, ry:300/13 };
const actorOutline = [
  ...arc(actorHead.x, actorHead.y, actorHead.rx, actorHead.ry, 96, 444),
  ...line(55,56, 100,56, 100,61, 55,61, 55,75, 100,97, 96,100, 50,80,
    4,100, 0,97, 45,75, 45,61, 0,61, 0,56, 45,56),
];
const starburst = sample(24, t => {
  const a = t * 2 * Math.PI, r = Math.round(t * 24) % 2 ? 36 : 50;
  return { x: 50 + r * Math.cos(a), y: 50 + r * Math.sin(a) };
}).slice(0,-1);

function symbol(label: string, outline: Point[], padding: Insets, lines: Point[][] = [], w = 200, h = 80) {
  return { label, outline, padding, lines, size: { w, h } };
}

// Coordinates and padding are percentages of the object's own dimensions.
export const DIAGRAM_SHAPES = {
  flowTerminal: symbol('Начало и конец', [...rightEnd, ...arc(20,50,20,50,90,270)], [12,16]),
  flowDelay: symbol('Задержка', [...line(0,0), ...rightEnd, ...line(0,100)], [7,14,14,12]),
  flowLeanLeft: symbol('Параллелограмм с наклоном влево', line(0,0, 80,0, 100,100, 20,100), [17,14]),
  flowManual: symbol('Перевёрнутая трапеция', line(0,0, 100,0, 80,100, 20,100), [16,14]),
  flowInvertedTriangle: symbol('Перевёрнутый треугольник', line(0,0, 100,0, 50,100), [15,8,36], [], 156,130),
  flowInput: symbol('Ручной ввод', line(0,24, 100,0, 100,100, 0,100), [7,29,9]),
  flowLoop: symbol('Граница цикла', line(0,0, 100,0, 100,70, 50,100, 0,70), [8,10,25]),
  flowFlag: symbol('Вымпел', line(0,0, 100,0, 100,100, 0,100, 15,50), [20,14,14,6]),

  flowDocument: symbol('Документ', doc, [7,10,26]),
  flowDocuments: symbol('Несколько документов', stack(true), [6,31,21,18], pages(90), 224,106),
  flowLinedDoc: symbol('Документ с полем', doc, [17,10,26,6], [line(11,0, 11,87+13*Math.sin(.22*Math.PI))]),
  flowTaggedDoc: symbol('Документ с меткой', doc, [7,10,26,14], [line(80,87+13*Math.sin(1.6*Math.PI), 100,48)]),
  flowFolder: symbol('Папка', line(0,0, 32,0, 42,16, 100,16, 100,100, 0,100), [7,26,10], [], 180,108),
  flowCard: symbol('Срезанный угол', line(13,0, 100,0, 100,100, 0,100, 0,28), [10,14]),
  flowTape: symbol('Бумажная лента', [...wave(12,12).reverse(), ...wave(88,12)], [7,24]),
  flowStorage: symbol('Хранимые данные', [...arc(12,50,12,50,90,270), ...arc(100,50,12,50,270,90)], [9,14,14,18]),
  flowDrive: symbol('Горизонтальный цилиндр', [...arc(12,50,12,50,90,270), ...arc(88,50,12,50,-90,90)],
    [10,14,14,27], [arc(88,50,12,50,90,270)]),
  flowDisk: symbol('Дисковое хранилище', [...arc(50,12,50,12,180,360), ...arc(50,88,50,12,0,180)],
    [8,39,12], [arc(50,12,50,12,0,180), arc(50,22,50,12,0,180)], 160,140),

  flowSubprocess: symbol('Подпроцесс', box, [16,14], [line(10,0, 10,100), line(90,0, 90,100)]),
  flowProcesses: symbol('Несколько процессов', stack(false), [6,32,8,18], pages(100), 224,106),
  flowLined: symbol('Процесс с полем', box, [17,14,14,6], [line(11,0, 11,100)]),
  flowDivided: symbol('Разделённый процесс', box, [7,30,10], [line(0,22, 100,22)]),
  flowInternal: symbol('Внутренняя память', box, [17,30,10,6], [line(11,0, 11,100), line(0,22, 100,22)]),
  flowTagged: symbol('Процесс с меткой', box, [7,12,14,14], [line(80,100, 100,58)]),
  flowDisplay: symbol('Дисплей', [...line(0,50, 14,0), ...arc(86,50,14,50,-90,90), ...line(14,100)], [16,14,14,12]),
  flowBrowser: symbol('Окно браузера', box, [7,30,9], [line(0,22, 100,22),
    ...[7,14,21].map(x => arc(x,11,1.6,2.5,0,360))], 192,122),
  flowStop: symbol('Двойной круг', arc(50,50,50,50,0,360).slice(0,-1), [19,21], [arc(50,50,41,41,0,360)], 144,144),
  flowBang: symbol('Вспышка', starburst, [21,23], [], 156,156),

  flowActor: symbol('Зритель', actorOutline, [18,9,63], [
    line(50,2*actorHead.ry, 50,77), line(0,58.5, 100,58.5), line(0,100, 50,77, 100,100),
  ], 72,130),
};

export type DiagramShape = keyof typeof DIAGRAM_SHAPES;
export const diagramTools = Object.keys(DIAGRAM_SHAPES) as DiagramShape[];
export const isDiagramShape = (key?: string): key is DiagramShape =>
  !!key && Object.hasOwn(DIAGRAM_SHAPES, key);
export const diagramShape = (key?: string) => isDiagramShape(key) ? DIAGRAM_SHAPES[key] : undefined;

/** Keep the catalogue outlines immutable, including when two symbols have different settings. */
export function diagramOutline(it: Item, key: DiagramShape) {
  const outline = DIAGRAM_SHAPES[key].outline;
  if (key === 'flowDocument' && it.waveHeight != null) {
    const amplitude = waveHeight(it) / 2;
    return amplitude ? [...line(0,0, 100,0), ...wave(100-amplitude, amplitude)] : box;
  }
  if (it.shapeAngle == null) return outline;
  const shift = bevelSize(it);
  const dx = it.w ? 100 * shift / it.w : 0, dy = it.h ? 100 * shift / it.h : 0;
  switch (key) {
    case 'flowInput': return line(0,Math.max(0,dy), 100,Math.max(0,-dy), 100,100, 0,100);
    case 'flowLoop': return dy ? line(0,0, 100,0, 100,100-dy, 50,100, 0,100-dy) : box;
    case 'flowFlag': return dx ? line(0,0, 100,0, 100,100, 0,100, dx,50) : box;
    case 'flowCard': return dy ? line(13,0, 100,0, 100,100, 0,100, 0,dy) : box;
    case 'flowDisplay': return [...line(0,50, dx,0), ...outline.slice(2,-1), ...line(dx,100)];
    default: return outline;
  }
}
