// Mermaid's sequence model knows who is talking. Its rendered coordinates give
// the timing, nesting, label positions and lifeline lengths. Never mount the SVG.
function extractSequence(root, model) {
  const color = diagramColors(root);
  const numbers = s => s.match(/-?(?:\d*\.?\d+)(?:e[+-]?\d+)?/gi).map(Number);
  const [x, y, w, h] = numbers(root.getAttribute('viewBox'));
  const n = (e, k) => Number(e.getAttribute(k));
  const text = e => e?.querySelector('tspan') ? Array.from(e.querySelectorAll('tspan'), t => t.textContent).join('\n') : e?.textContent || '';
  const nodes = [], edges = [], lanes = new Map(), messages = new Map();
  function collect(statements) {
    for (const s of statements) {
      if (s.kind === 'message') messages.set(s.ast, s);
      if (s.statements) collect(s.statements);
      for (const section of s.sections || []) collect(section.statements);
    }
  }
  collect(model.statements);
  function add(kind, xy, props) {
    const node = { id: 'n' + nodes.length, kind, text: '', parts: [{ xy, paint: 'fill' }], ...props };
    nodes.push(node);
    return node;
  }
  function box(e, label, props) {
    const x = n(e,'x'), y = n(e,'y');
    return add('rect', [x,y, x+n(e,'width'),y+n(e,'height')], {
      text: text(label), ink: color(label,'fill'), fill: color(e,'fill') || 'none', stroke: color(e,'stroke') || 'none',
      radius: n(e,'rx'), ...props,
    });
  }
  function caption(e, group) {
    if (!text(e)) return;
    const rows = e.querySelectorAll('tspan');
    const cx = n(rows[0] || e, 'x'), cy = (n(rows[0] || e, 'y') + n(rows[rows.length-1] || e, 'y')) / 2 - 4.6;
    add('text', [cx-1,cy-1,cx+1,cy+1], { text: text(e), ink: color(e,'fill'), group });
  }
  // A lifeline spans multiple phases. Use rectangles, since a Plan frame
  // would mask messages from columns whose centre lies in another phase.
  for (const e of root.querySelectorAll('.box > rect, .rects > rect')) box(e, null, { kind: 'phase' });
  for (const e of root.querySelectorAll('.box > text, .sequenceTitle')) caption(e);
  for (const g of root.querySelectorAll('g.fragment')) {
    const lines = g.querySelectorAll(':scope > line.loopLine');
    if (lines.length < 4) throw new Error();
    const stroke = color(lines[0], 'stroke');
    const left = n(lines[0],'x1'), right = n(lines[0],'x2');
    add('fragment', [left,n(lines[0],'y1'),right,n(lines[2],'y1')], { stroke, fill: 'none' });
    for (const rule of g.querySelectorAll('.loopSection > line.loopLine')) {
      const y = n(rule, 'y1');
      add('separator', [n(rule,'x1'),y-1,n(rule,'x2'),y+1], { stroke });
    }
  }
  for (const g of root.querySelectorAll('g.participant')) {
    const id = g.getAttribute('data-id'), group = 'column:' + id;
    const line = g.querySelector('line.actor-line'), cx = n(line,'x1');
    const lane = add('lifeline', [cx-1,n(line,'y1'),cx+1,n(line,'y2')], { group, fill: color(line,'stroke'), stroke: 'none' });
    lanes.set(id, { cx, group, id: lane.id });
    for (const header of g.querySelectorAll('.actor-top,.actor-bottom')) {
      const rect = header.querySelector('rect.actor'), title = header.querySelector('text.actor');
      if (rect) { box(rect, title, { group }); continue; }
      const head = header.querySelector('circle');
      if (!head || !header.classList.contains('actor-man')) throw new Error();
      const parts = Array.from(header.querySelectorAll('line'), l => ({
        xy: [n(l,'x1'),n(l,'y1'),n(l,'x2'),n(l,'y2')], paint: 'line',
      }));
      const xy = [];
      for (let i=0; i<40; i++) {
        const a = Math.PI * i / 20;
        xy.push(n(head,'cx')+n(head,'r')*Math.cos(a), n(head,'cy')+n(head,'r')*Math.sin(a));
      }
      parts.push({ xy, paint:'fill' });
      add('actor', xy, { parts, group, fill: color(head.parentElement,'fill'), stroke: color(head.parentElement,'stroke') });
      caption(title, group);
    }
  }
  if (!lanes.size || lanes.size !== model.participants.length) throw new Error();
  for (const e of root.querySelectorAll('.activations > rect')) {
    const cx = n(e,'x')+n(e,'width')/2;
    const lane = [...lanes.values()].reduce((a,b) => Math.abs(a.cx-cx) <= Math.abs(b.cx-cx) ? a : b);
    box(e, null, { group: lane.group, weight: 1 });
  }
  for (const e of root.querySelectorAll('polygon.labelBox')) {
    const label = e.parentElement.querySelector('.labelText');
    add('tab', numbers(e.getAttribute('points')), { text: text(label), ink: color(label,'fill'),
      fill: color(e,'fill'), stroke: color(e,'stroke'), weight: 1.5 });
  }
  for (const e of root.querySelectorAll('.loopText,.sectionTitle')) caption(e);
  for (const e of root.querySelectorAll('rect.note')) box(e, e.parentElement.querySelector('.noteText'), { weight: 1 });
  for (const g of root.querySelectorAll('g.message')) {
    const msg = messages.get(g.getAttribute('data-ast'));
    const a = lanes.get(msg.from), b = lanes.get(msg.to);
    const line = g.querySelector('.messageLine0,.messageLine1');
    let xy;
    if (line.localName === 'path' && a === b) {
      // A self-message is an editable return bend with two distinct ports.
      const [x1,y1,cx1,,cx2,,x2,y2] = numbers(line.getAttribute('d'));
      const lane = (x1+x2 + 3*(cx1+cx2))/8;
      xy = [x1,y1,lane,y1,lane,y2,x2,y2];
    } else if (line.localName === 'line') {
      xy = [n(line,'x1'),n(line,'y1'),n(line,'x2'),n(line,'y2')];
    } else throw new Error();
    const label = text(g.querySelector('.messageText'));
    if (msg.text && !label) throw new Error();
    const type = msg.arrow.endsWith('_open') ? 'arrow_open' : msg.arrow.endsWith('_cross') ? 'arrow_cross'
      : msg.arrow.startsWith('bidir') ? 'double_point' : msg.arrow.endsWith('_point') ? 'arrow_point_open' : 'arrow_point';
    edges.push({ from:a.id, to:b.id, type, xy, text:label, color:color(line,'stroke'),
      stroke: line.hasAttribute('stroke-dasharray') ? 'dotted' : 'normal' });
    const dot = g.querySelector('circle.sequenceNumberCircle');
    if (dot) {
      const label = g.querySelector('.sequenceNumber'), cx=n(dot,'cx'), cy=n(dot,'cy'), r=n(dot,'r');
      add('circle', [cx-r,cy-r,cx+r,cy+r], { text:text(label), fill:color(dot,'fill'), stroke:'none',
        ink:color(label,'fill'), fs:n(label,'font-size') || 12, group:a.group });
    }
  }
  if (edges.length !== messages.size) throw new Error();
  return { x,y,w,h,sequence:true,nodes,edges };
}
