function diagramColors(root) {
  // Mermaid emits literal colours for classes and clusters, but uses nested
  // theme variables for ordinary nodes. Resolve them in this sandbox only.
  const probe = document.createElement('span');
  for (const key of root.style) {
    if (key.startsWith('--')) probe.style.setProperty(key, root.style.getPropertyValue(key));
  }
  const pixel = document.createElement('canvas');
  pixel.width = pixel.height = 1;
  const ctx = pixel.getContext('2d', { willReadFrequently: true });
  const colors = new Map();
  function color(e, key) {
    const value = e?.style.getPropertyValue(key) || e?.getAttribute(key);
    if (!value || value === 'none') return value || undefined;
    if (colors.has(value)) return colors.get(value);
    if (!CSS.supports('color', value)) return undefined;
    probe.style.color = value;
    document.body.append(probe);
    ctx.fillStyle = getComputedStyle(probe).color;
    probe.remove();
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillRect(0, 0, 1, 1);
    const rgba = ctx.getImageData(0, 0, 1, 1).data;
    const hex = '#' + Array.from(rgba, v => v.toString(16).padStart(2, '0')).join('');
    colors.set(value, hex);
    return hex;
  }
  return color;
}

// Runs inside the diagram sandbox. Pair layout with Mermaid's graph by id. Nothing from
// the SVG is mounted. Only plain labels, graph data, colours and numeric outlines cross the port.
function extractFlowchart(root, model) {
  const numbers = s => (s.match(/-?(?:\d*\.?\d+)(?:e[+-]?\d+)?/gi) || []).map(Number);
  const [x, y, w, h] = numbers(root.getAttribute('viewBox'));
  const attr = (e, k) => Number(e.getAttribute(k));
  const byId = selector => new Map(Array.from(root.querySelectorAll(selector), e => [e.getAttribute('data-id'), e]));
  const label = e => {
    const text = e?.querySelector('text');
    if (!text) return '';
    const lines = [...text.querySelectorAll('tspan[x][y]')];
    return lines.length ? lines.map(t => t.textContent).join('\n') : text.textContent;
  };
  function offset(e) {
    let x = 0, y = 0;
    for (; e && e !== root; e = e.parentElement) {
      const tr = e.getAttribute('transform');
      if (!tr) continue;
      if (!/^translate\([-\d.,\s]+\)$/.test(tr)) throw new Error();
      const [dx, dy = 0] = numbers(tr);
      x += dx; y += dy;
    }
    return [x, y];
  }

  // Keep exact corners and flatten only curved spans into scalable pen vertices.
  const curve = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  function pathPoints(path, route = false) {
    const xy = [];
    for (const [, op, args] of path.matchAll(/([a-df-z])([^a-df-z]*)/gi)) {
      const coords = numbers(args);
      if (op === 'Z' || op === 'z') continue;
      if (op === 'M' || op === 'L') { xy.push(...coords); continue; }
      if (!['Q', 'C', 'A'].includes(op) || !xy.length) throw new Error();
      if (route && op === 'A' && xy.length >= 4) {
        // The native elbow rounds its own corners. Keep just the bend, not the arc.
        const horizontal = Math.abs(xy.at(-1) - xy.at(-3)) < 0.05;
        if (horizontal) xy[xy.length - 2] = coords.at(-2);
        else xy[xy.length - 1] = coords.at(-1);
        continue;
      }
      curve.setAttribute('d', 'M' + xy.slice(-2).join(',') + op + args);
      const length = curve.getTotalLength();
      const count = Math.min(64, Math.max(8, Math.ceil(length / 4)));
      for (let i = 1; i <= count; i++) {
        const p = curve.getPointAtLength(length * i / count);
        xy.push(p.x, p.y);
      }
    }
    return xy;
  }
  function points(e) {
    const n = k => attr(e, k);
    if (e.localName === 'polygon') return [numbers(e.getAttribute('points'))];
    if (e.localName === 'path') return e.getAttribute('d').split(/(?=M)/).map(d => pathPoints(d));
    const xy = [];
    if (e.localName === 'rect') {
      const x = n('x'), y = n('y'), w = n('width'), h = n('height'), r = Math.min(n('rx'), w / 2, h / 2);
      if (!r) return [[x,y, x+w,y, x+w,y+h, x,y+h]];
      for (let j = 0; j < 4; j++) {
        const cx = j < 2 ? x+w-r : x+r, cy = j === 0 || j === 3 ? y+r : y+h-r;
        for (let i = 0; i <= 12; i++) {
          const a = (j - 1 + i / 12) * Math.PI / 2;
          xy.push(cx + r * Math.cos(a), cy + r * Math.sin(a));
        }
      }
    } else {
      for (let i = 0; i < 64; i++) {
        const a = i * Math.PI / 32;
        xy.push(n('cx') + (n('r') || n('rx')) * Math.cos(a), n('cy') + (n('r') || n('ry')) * Math.sin(a));
      }
    }
    return [xy];
  }
  const vertices = new Map(model.vertices.map(v => [v.id, v]));
  const groups = new Map(model.subgraphs.map(s => [s.id, s.nodes]));
  const clusters = byId('g.cluster[data-id]');
  const symbols = byId('g.node[data-id]');
  if (!symbols.size || [...vertices.keys()].some(id => !symbols.has(id) && !clusters.has(id)) ||
      [...groups.keys()].some(id => !clusters.has(id))) throw new Error();
  const color = diagramColors(root);
  const nodes = [];
  for (const [id, g] of [...clusters, ...symbols]) {
    const frame = clusters.has(id);
    const v = vertices.get(id);
    if ((!frame && !v) || g.querySelector('image, foreignObject, use, svg')) throw new Error();
    const elements = [...g.querySelectorAll('rect, ellipse, circle, polygon, path')];
    const parts = [];
    for (const e of elements) {
      const [dx, dy] = offset(e);
      const paint = e.getAttribute('fill') === 'none' ? (e.getAttribute('stroke') === 'none' ? 'box' : 'line')
        : e.getAttribute('stroke') === 'none' || (e.getAttribute('fill') === 'var(--_fsy)' && elements.length > 1) ? 'ink' : 'fill';
      for (const xy of points(e)) {
        if (paint === 'line' && (e.localName !== 'path' || /z\s*$/i.test(e.getAttribute('d')))) xy.push(xy[0], xy[1]);
        parts.push({ paint, xy: xy.map((v, i) => v + (i % 2 ? dy : dx)) });
      }
    }
    const first = elements.find(e => e.getAttribute('fill') !== 'none' || e.getAttribute('stroke') !== 'none') || elements[0];
    const caption = g.querySelector('text');
    const rows = caption ? [...caption.querySelectorAll('tspan[x][y]')] : [];
    const [dx, dy] = offset(caption);
    const tx = caption ? dx + attr(rows[0] || caption, 'x') : undefined;
    const ty = caption ? dy + (attr(rows[0] || caption, 'y') + attr(rows.at(-1) || caption, 'y')) / 2 - 4.62 : undefined;
    nodes.push({ id, kind: frame ? 'frame' : v.type || 'square', text: label(g), parts, tx, ty,
      members: groups.get(id), fill: color(first, 'fill'), stroke: color(first, 'stroke'),
      // With no explicit title colour, let the native text follow the board theme.
      ink: frame && caption?.getAttribute('fill') === 'var(--_tc)' && !caption.style.fill ? undefined : color(caption, 'fill'),
      radius: first && attr(first, 'rx') });
  }
  const lines = byId('g.edge[data-id]'), labels = byId('g.edgeLabel[data-id]');
  const edges = model.edges.filter(e => e.stroke !== 'invisible').map(e => {
    const path = lines.get(e.id)?.querySelector('path:not(.marker)');
    if (!path) throw new Error();
    const xy = pathPoints(path.getAttribute('d'), true);
    const [dx, dy] = offset(path);
    const tag = labels.get(e.id);
    if (e.text && !label(tag)) throw new Error();
    const box = tag?.querySelector('rect');
    return { from: e.start, to: e.end, type: e.type, stroke: e.stroke, text: label(tag),
      xy: xy.map((v, i) => v + (i % 2 ? dy : dx)),
      labelAt: box && [attr(box,'x') + attr(box,'width') / 2, attr(box,'y') + attr(box,'height') / 2] };
  });
  const title = root.querySelector('text.flowchartTitleText');
  const heading = title && { text: title.textContent, x: attr(title, 'x'), y: attr(title, 'y') };
  return { x, y, w, h, nodes, edges, heading };
}
