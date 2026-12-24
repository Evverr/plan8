import { drawSlide, type Scene } from '../canvas/renderer';

export function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, String(value));
  return el;
}

const tau = Math.PI * 2;
const number = (n: number) => Math.round(n * 10000) / 10000;
const coords = (...args: number[]) => args.map(number).join(' ');

// Paths used by Plan's shapes, table borders and pen. Keep the board coordinates so
// rotation, stroke widths and radii share the same transform as the accompanying text.
class Outline {
  data = '';
  x = 0;
  y = 0;

  to(cmd: string, x: number, y: number, ...args: number[]) {
    this.data += cmd + coords(...args, x, y);
    this.x = x; this.y = y;
  }
  line(x: number, y: number) { this.to(this.data ? 'L' : 'M', x, y); }
  rect(x: number, y: number, w: number, h: number, radius = 0) {
    const r = Math.min(radius, w / 2, h / 2);
    this.to('M', x + r, y);
    this.line(x + w - r, y);
    if (r) this.to('A', x + w, y + r, r, r, 0, 0, 1);
    this.line(x + w, y + h - r);
    if (r) this.to('A', x + w - r, y + h, r, r, 0, 0, 1);
    this.line(x + r, y + h);
    if (r) this.to('A', x, y + h - r, r, r, 0, 0, 1);
    this.line(x, y + r);
    if (r) this.to('A', x + r, y, r, r, 0, 0, 1);
    this.data += 'Z';
  }
  ellipse(x: number, y: number, rx: number, ry: number, start: number, end: number, ccw = false) {
    const sign = ccw ? -1 : 1, angle = sign * (end - start);
    const sweep = angle >= tau ? tau : (angle % tau + tau) % tau;
    this.line(x + rx * Math.cos(start), y + ry * Math.sin(start));
    // SVG needs two arcs to make a complete ellipse.
    const count = Math.ceil(sweep / Math.PI);
    for (let i = 1; i <= count; i++) {
      const t = start + sign * sweep * i / count;
      this.to('A', x + rx * Math.cos(t), y + ry * Math.sin(t), rx, ry, 0, 0, ccw ? 0 : 1);
    }
  }
  corner(x: number, y: number, nextX: number, nextY: number, r: number) {
    const a = Math.atan2(this.y - y, this.x - x), b = Math.atan2(nextY - y, nextX - x);
    const turn = Math.atan2(Math.sin(b - a), Math.cos(b - a));
    if (!r || Math.abs(Math.sin(turn)) < 1e-8) return this.line(x, y);
    const d = r / Math.tan(Math.abs(turn) / 2);
    this.line(x + d * Math.cos(a), y + d * Math.sin(a));
    this.to('A', x + d * Math.cos(b), y + d * Math.sin(b), r, r, 0, 0, turn < 0 ? 1 : 0);
  }
}

/** Let the board renderer do the real line breaking, text fitting and styling.
 * A private context supplies measurements and drawing state. Only the paint calls
 * go to SVG. Unsupported effects fall back as a unit, never as a partial drawing. */
export function vectorLayer(scene: Scene, prefix: string) {
  const ctx = document.createElement('canvas').getContext('2d')!;
  const root = svg('g'), stack: SVGGElement[] = [];
  let parent = root, path = new Outline(), clips = 0, supported = true;
  const fallback = () => { supported = false; };
  const transform = () => {
    const { a, b, c, d, e, f } = ctx.getTransform();
    return 'matrix(' + [a, b, c, d, e, f].join(' ') + ')';
  };
  function paint(el: SVGElement, stroke = false) {
    if (!ctx.globalAlpha) return;
    const color = stroke ? ctx.strokeStyle : ctx.fillStyle;
    if (typeof color !== 'string' || ctx.shadowBlur || ctx.shadowOffsetX || ctx.shadowOffsetY ||
        ctx.globalCompositeOperation !== 'source-over' || ctx.filter && ctx.filter !== 'none') return fallback();
    el.setAttribute('transform', transform());
    el.setAttribute('fill', stroke ? 'none' : color);
    if (ctx.globalAlpha !== 1) el.setAttribute('opacity', String(ctx.globalAlpha));
    if (stroke) {
      el.setAttribute('stroke', color);
      el.setAttribute('stroke-width', String(ctx.lineWidth));
      el.setAttribute('stroke-linecap', ctx.lineCap);
      el.setAttribute('stroke-linejoin', ctx.lineJoin);
      const dash = ctx.getLineDash();
      if (dash.length) el.setAttribute('stroke-dasharray', dash.join(' '));
    }
    parent.append(el);
  }

  const draw = {
    save() { ctx.save(); stack.push(parent); },
    restore() { ctx.restore(); parent = stack.pop() ?? root; },
    beginPath() { path = new Outline(); },
    moveTo(x: number, y: number) { path.to('M', x, y); },
    lineTo(x: number, y: number) { path.line(x, y); },
    closePath() { path.data += 'Z'; },
    rect(x: number, y: number, w: number, h: number) { path.rect(x, y, w, h); },
    roundRect(x: number, y: number, w: number, h: number, r = 0) {
      if (typeof r !== 'number') return fallback();
      path.rect(x, y, w, h, r);
    },
    bezierCurveTo(a: number,b: number,c: number,d: number,x: number,y: number) { path.to('C', x, y, a, b, c, d); },
    quadraticCurveTo(a: number,b: number,x: number,y: number) { path.to('Q', x, y, a, b); },
    ellipse(x: number,y: number,rx: number,ry: number,rot: number,a: number,b: number,ccw?: boolean) {
      if (rot) return fallback();
      path.ellipse(x, y, rx, ry, a, b, ccw);
    },
    arc(x: number,y: number,r: number,a: number,b: number,ccw?: boolean) { path.ellipse(x, y, r, r, a, b, ccw); },
    arcTo(x: number,y: number,nx: number,ny: number,r: number) { path.corner(x, y, nx, ny, r); },
    fill(rule?: CanvasFillRule | Path2D) {
      if (rule instanceof Path2D) return fallback();
      if (path.data) paint(svg('path', { d: path.data, 'fill-rule': rule ?? 'nonzero' }));
    },
    stroke(other?: Path2D) {
      if (other) return fallback();
      if (path.data) paint(svg('path', { d: path.data }), true);
    },
    fillRect(x: number,y: number,width: number,height: number) { paint(svg('rect', { x, y, width, height })); },
    clip(rule?: CanvasFillRule | Path2D) {
      if (rule instanceof Path2D) return fallback();
      const id = prefix + '-' + clips++;
      const clip = svg('clipPath', { id });
      clip.append(svg('path', { d: path.data, transform: transform(), 'clip-rule': rule ?? 'nonzero' }));
      const group = svg('g', { 'clip-path': 'url(#' + id + ')' });
      parent.append(clip, group);
      parent = group;
    },
    fillText(str: string, x: number, y: number, limit = Infinity) {
      if (!str || !ctx.globalAlpha) return;
      if (ctx.textBaseline !== 'alphabetic') return fallback();
      const metrics = ctx.measureText(str);
      const width = Math.min(metrics.width, limit);
      if (!(width > 0)) return;
      // SVG clipping alone would leave the hidden part of a line in the file.
      // Only export selectable text if the entire run is on the slide.
      const m = ctx.getTransform();
      for (const px of [x - metrics.actualBoundingBoxLeft, x + metrics.actualBoundingBoxRight]) {
        for (const py of [y - metrics.actualBoundingBoxAscent, y + metrics.actualBoundingBoxDescent]) {
          const point = m.transformPoint({ x: px, y: py });
          if (point.x < 0 || point.y < 0 || point.x > scene.width || point.y > scene.height) return fallback();
        }
      }
      const left = x - width * (ctx.textAlign === 'center' ? .5 : ctx.textAlign === 'right' ? 1 : 0);
      const text = svg('text', { x: left, y, textLength: width, lengthAdjust: 'spacingAndGlyphs' });
      text.style.font = ctx.font;
      text.textContent = str;
      paint(text);
    },
    drawImage: fallback, strokeText: fallback, strokeRect: fallback, clearRect: fallback, putImageData: fallback,
  };
  const recorder = new Proxy(ctx, {
    get(target, key) {
      if (Object.hasOwn(draw, key)) return draw[key as keyof typeof draw];
      const value = Reflect.get(target, key);
      return typeof value === 'function' ? value.bind(target) : value;
    },
    set(target, key, value) { return Reflect.set(target, key, value); },
  });
  drawSlide(recorder, scene);
  return supported ? root : null;
}
