// Loaded as raw JS only in the existing sandbox, on conversion. Never attach the
// supplied SVG. Rebuild a small, inert measurement tree from drawing primitives.
// No links, images, foreign content, events, filters or external styles.
function measureDiagram(root) {
  const ns = 'http://www.w3.org/2000/svg';
  const tags = new Set('svg g rect circle ellipse line polygon polyline path text tspan'.split(' '));
  const attrs = new Set(('x y x1 x2 y1 y2 dx dy r rx ry cx cy width height points d transform ' +
    'fill fill-opacity stroke stroke-opacity stroke-width stroke-dasharray opacity text-anchor ' +
    'dominant-baseline font-size font-family font-weight font-style letter-spacing').split(' '));
  const copies = new Map();
  let length = 0;
  function copy(e, depth) {
    if (['title','desc','defs','metadata'].includes(e.localName)) return;
    if (!tags.has(e.localName) || (depth && e.localName === 'svg') ||
        depth > 64 || copies.size > 5000) throw new Error();
    const node = document.createElementNS(ns, e.localName);
    copies.set(e, node);
    for (const a of e.attributes) {
      if (!attrs.has(a.name)) continue;
      length += a.value.length;
      if (length > 1500000) throw new Error();
      // Plan has flat paints. Use the first stop for a local gradient (Sankey).
      const ref = /^url\(#([\w-]+)\)$/.exec(a.value);
      let value = a.value;
      if (ref) value = root.ownerDocument.getElementById(ref[1])?.querySelector('stop')?.getAttribute('stop-color') || 'none';
      if (!/url\s*\(/i.test(value)) node.setAttribute(a.name, value);
    }
    for (const key of e.style) {
      if (!key.startsWith('--') && !attrs.has(key)) continue;
      const value = e.style.getPropertyValue(key);
      if (!/url\s*\(/i.test(value)) node.style.setProperty(key, value);
    }
    for (const child of e.childNodes) {
      if (child.nodeType === 3 && /^(text|tspan)$/.test(e.localName)) node.append(child.textContent);
      if (child.nodeType !== 1) continue;
      const clone = copy(child, depth + 1);
      if (clone) node.append(clone);
    }
    return node;
  }
  const stage = copy(root, 0);
  stage.setAttribute('width', '960');
  stage.setAttribute('height', '720');
  document.body.append(stage);
  try {
    const inverse = stage.getScreenCTM().inverse();
    const pixel = document.createElement('canvas');
    pixel.width = pixel.height = 1;
    const ctx = pixel.getContext('2d', { willReadFrequently:true });
    const cache = new Map();
    function color(value, opacity) {
      if (!value || value === 'none' || !opacity) return 'none';
      if (!CSS.supports('color', value)) throw new Error();
      const key = value + '/' + opacity;
      if (!cache.has(key)) {
        ctx.clearRect(0,0,1,1);
        ctx.globalAlpha = opacity;
        ctx.fillStyle = value;
        ctx.fillRect(0,0,1,1);
        const rgba = ctx.getImageData(0,0,1,1).data;
        cache.set(key, !rgba[3] ? 'none' : '#' + [...rgba].map(v => v.toString(16).padStart(2,'0')).join(''));
      }
      return cache.get(key);
    }
    const out = new Map();
    for (const [e, node] of copies) {
      if (['svg','g'].includes(node.localName)) continue;
      const matrix = inverse.multiply(node.getScreenCTM());
      const at = (x,y) => [matrix.a*x+matrix.c*y+matrix.e, matrix.b*x+matrix.d*y+matrix.f];
      const style = getComputedStyle(node);
      let opacity = 1;
      for (let p = node; p && p !== stage.parentNode; p = p.parentNode) opacity *= Number(getComputedStyle(p).opacity);
      const weight = parseFloat(style.strokeWidth) * Math.hypot(matrix.a,matrix.b);
      const fill = color(style.fill, opacity * Number(style.fillOpacity));
      const stroke = weight ? color(style.stroke, opacity * Number(style.strokeOpacity)) : 'none';
      out.set(e, { at, fill, stroke, weight, box:node.getBBox(), matrix, dashed:style.strokeDasharray !== 'none',
        fs:parseFloat(style.fontSize), bold:Number(style.fontWeight) >= 600 });
    }
    return out;
  } finally { stage.remove(); }
}

// Preserve exact corners of polylines. For curves sample SVG arc lengths; separate
// move commands must never introduce diagonal strokes across a table or icon.
function diagramPaths(e, at) {
  if (e.localName === 'line') return [[...at(+e.getAttribute('x1'), +e.getAttribute('y1')), ...at(+e.getAttribute('x2'), +e.getAttribute('y2'))]];
  if (e.localName !== 'path') return [[...e.points].flatMap(p => at(p.x, p.y))];
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  const parts = (e.getAttribute('d') || '').trim().split(/(?=M)/);
  if (parts.length > 1024) throw new Error();
  return parts.filter(Boolean).map(d => {
    if (/^M[MLZz\d.,\s+-]+$/.test(d)) {
      const values = d.match(/-?(?:\d*\.)?\d+/g)?.map(Number) || [];
      const xy = [];
      for (let i = 0; i < values.length; i += 2) xy.push(...at(values[i],values[i+1]));
      if (/z\s*$/i.test(d)) xy.push(...xy.slice(0,2));
      return xy;
    }
    path.setAttribute('d',d);
    const length = path.getTotalLength();
    const steps = Math.min(512, Math.max(10, Math.ceil(length / 3)));
    const xy = [];
    for (let i = 0; i <= steps; i++) {
      const p = path.getPointAtLength(i * length / steps);
      xy.push(...at(p.x,p.y));
    }
    return xy;
  });
}

// Promote relations only when both ends, the route and the matching model
// record are known. Keep other decorations and non-graph lines as editable ink.
function diagramRelations(root, type, model, metrics, anchors) {
  const records = new Map();
  const cardinality = { onlyOne:'1', zeroOrOne:'0..1', oneOrMore:'1..*', zeroOrMore:'0..*' };
  if (type === 'stateDiagram') for (const r of model.transitions)
    records.set(r.ast, { from:r.from, to:r.to });
  if (type === 'classDiagram') for (const r of model.relations) {
    const a = r.start.type !== 'none', b = r.end.type !== 'none';
    // Keep diamonds on the drawing when a Plan arrow cannot express the relationship.
    if ([r.start.type,r.end.type].some(t => !['none','dependency','extension'].includes(t))) continue;
    records.set(r.ast, { from:r.start.id, to:r.end.id, type:a && b ? 'double_point' : a ? 'start_point' : b ? 'arrow_point' : 'arrow_open',
      left:r.start.multiplicity, right:r.end.multiplicity });
  }
  if (type === 'er') for (const r of model.relationships) {
    const left = cardinality[r.from.cardinality], right = cardinality[r.to.cardinality];
    if (left && right) records.set(r.id, { from:r.from.name, to:r.to.name, type:'arrow_open', left, right });
  }
  if (type === 'c4' || type === 'c4beta') for (const r of model.relations) {
    const reverse = r.start === 'arrow';
    records.set(r.ast, { from:r.from, to:r.to, type:r.kind === 'birel' || (reverse && r.end === 'arrow')
      ? 'double_point' : reverse ? 'start_point' : 'arrow_point' });
  }
  if (type === 'block') for (const r of model.edges)
    records.set(r.ast, { from:r.start, to:r.end, type:r.arrowTypeStart === 'arrow_open'
      ? r.arrowTypeEnd : r.arrowTypeEnd === 'arrow_open' ? 'start_point' : 'double_point' });
  if (type === 'requirement') for (const r of model.relations)
    records.set(r.ast, { from:r.src, to:r.dst });
  if (type === 'usecase') for (const r of model.relationships)
    records.set(r.astId, { from:r.source, to:r.target, type:r.arrowType === 'open' ? 'arrow_open' : 'arrow_point' });
  if (type === 'agentflow' || type === 'swimlane') for (const r of model.edges)
    records.set(r.ast, { from:r.start, to:r.end, type:r.type });
  if (type === 'architecture') for (const r of model.edges)
    records.set(r.astId, { from:'service:'+r.lhsId, to:'service:'+r.rhsId,
      type:r.lhsInto ? (r.rhsInto ? 'double_point' : 'start_point') : r.rhsInto ? 'arrow_point' : 'arrow_open' });
  const edges = [], skip = new Set();
  const id = e => e.getAttribute('data-id');
  const labels = new Map([...root.querySelectorAll('g.edgeLabel')].map(e => [id(e),e]));
  const terminals = new Map([...root.querySelectorAll('g.edgeTerminals')].map(e => [id(e),e]));
  // In a JSON/YAML tree the row path is also the id of the child box.
  if (type === 'json' || type === 'yaml') {
    const ports = new Map();
    const key = (x,y) => Math.round(x*10)+':'+Math.round(y*10);
    for (const port of root.querySelectorAll('.json-port')) {
      const {at,box} = metrics.get(port);
      const p = at(box.x+box.width/2,box.y+box.height/2);
      const parent = port.closest('.json-box'), row = port.closest('.json-row');
      if (parent && row) ports.set(key(...p),[id(parent),id(row)]);
    }
    for (const path of root.querySelectorAll('path.json-edge')) {
      const [xy] = diagramPaths(path,metrics.get(path).at);
      const ends = xy && ports.get(key(xy[0],xy[1]));
      if (!ends || !ends.every(k => anchors.has(k))) continue;
      edges.push({from:anchors.get(ends[0]),to:anchors.get(ends[1]),type:'arrow_open',stroke:'normal',text:'',xy});
      skip.add(path);
    }
  }
  for (const e of root.querySelectorAll('[data-ast]')) {
    const r = records.get(e.getAttribute('data-ast'));
    if (!r || !anchors.has(r.from) || !anchors.has(r.to)) continue;
    const path = e.localName === 'path' ? e : e.querySelector('path:not(.marker)');
    if (!path || skip.has(path)) continue;
    const paths = diagramPaths(path, metrics.get(path).at);
    if (paths.length !== 1 || paths[0].length < 4) continue;
    if (type === 'block' && paths[0].length === 4 && paths[0][0] === paths[0][2] && paths[0][1] === paths[0][3]) {
      const marker = path.nextElementSibling;
      if (marker?.matches('path.marker')) paths[0].splice(2,2,...diagramPaths(marker,metrics.get(marker).at)[0].slice(0,2));
    }
    const tag = labels.get(id(e));
    const caption = [...(tag?.querySelectorAll('text') || [])].map(t => t.textContent).join('\n');
    const text = [r.left,caption,r.right].filter(Boolean).join(' · ');
    let labelAt;
    if (tag?.querySelector('text')) {
      const {box,at} = metrics.get(tag.querySelector('text'));
      labelAt = at(box.x+box.width/2, box.y+box.height/2);
    }
    const dashed = metrics.get(path).dashed || e.classList.contains('edge-pattern-dashed');
    edges.push({from:anchors.get(r.from), to:anchors.get(r.to), type:r.type || 'arrow_point',
      text, labelAt, stroke:dashed ? 'dotted' : 'normal', xy:paths[0]});
    skip.add(e);
    if (tag) skip.add(tag);
    if (terminals.has(id(e))) skip.add(terminals.get(id(e)));
    if (e.localName === 'path') {
      if (e.nextElementSibling?.classList.contains('marker')) skip.add(e.nextElementSibling);
      if (e.previousElementSibling?.classList.contains('marker') && r.type === 'start_point') skip.add(e.previousElementSibling);
    }
  }
  return {edges,skip};
}

function extractDiagram(root, type, model) {
  const [x,y,w,h] = root.getAttribute('viewBox').trim().split(/[\s,]+/).map(Number);
  const metrics = measureDiagram(root);
  const nodes = [], anchors = new Map(), groups = new Map();
  const rect = (x,y,w,h) => [x,y,x+w,y+h];
  let total = 0;
  function add(kind, xy, options, line = false) {
    total += xy.length;
    if (nodes.length >= 1000 || total > 500000 || xy.length > 8192) throw new Error();
    const id = 'part' + nodes.length;
    const parts = [{xy,paint:line ? 'line' : 'fill'}];
    nodes.push({id,kind,text:'',parts,...options});
    return id;
  }
  const boxes = e => {
    const {at,box:b} = metrics.get(e);
    return [...at(b.x,b.y),...at(b.x+b.width,b.y+b.height)];
  };
  if (type === 'mindmap') {
    const items = new Map([...root.querySelectorAll('g.mindmap-node')].map(g => [g.getAttribute('data-ast'),g]));
    for (const n of model.nodes) {
      const g = items.get(n.ast), shape = g?.querySelector('.node-bkg');
      if (!shape) throw new Error();
      const text = [...g.querySelectorAll('text')].map(t => t.textContent).join('\n');
      const {fill,stroke} = metrics.get(shape);
      add('topic', boxes(shape), {text,fill,stroke,parent:n.parent == null ? undefined : 'part'+n.parent});
    }
    return {x,y,w,h,nodes,edges:[]};
  }
  const pending = [];
  for (const [e,m] of metrics) {
    const tag = e.localName;
    if (tag === 'tspan') continue;
    const {fill,stroke,weight,dashed,at,box:b,matrix} = m;
    const host = e.closest('g.node, g.architecture-service, g.legend, g.cluster, g.c4-shape, g.json-box, g.timeline-node, g.zenuml-participant-box, g.zenuml-message');
    if (host && !groups.has(host)) groups.set(host,'g'+groups.size);
    const group = type === 'gantt' && e.matches('.task,.taskText,[class*=taskTextOutside]') ? 'task:'+e.getAttribute('data-id') : groups.get(host);
    const start = nodes.length;
    if (tag === 'text') {
      const rows = [...e.querySelectorAll('tspan[x][y]')];
      for (const row of rows.length > 1 && rows.every(t => t.parentElement === e) ? rows : [e]) {
        const {matrix:t,at:pos,box,fs,fill:ink,bold} = metrics.get(row);
        if (!row.textContent.trim() || ink === 'none') continue;
        const [cx,cy] = pos(box.x+box.width/2,box.y+box.height/2);
        const width = Math.max(1,box.width * Math.hypot(t.a,t.b));
        const height = Math.max(1,box.height * Math.hypot(t.c,t.d));
        add('text',rect(cx-width/2,cy-height/2,width,height),{text:row.textContent,ink,fs:fs*Math.hypot(t.a,t.b),
          fill:'none',stroke:'none',group,bold,angle:Math.atan2(t.b,t.a)*180/Math.PI});
      }
    } else if (fill !== 'none' || stroke !== 'none') {
      const opts = {fill,stroke,weight:weight || undefined,dashed,group};
      if (type === 'venn' && tag === 'path' && e.getAttribute('d').split('A').length === 3 &&
          Math.abs(b.width-b.height) < 0.01 && b.width > 0) {
        add('ellipse',boxes(e),opts);
      } else if (['circle','rect','ellipse'].includes(tag)) {
        if (b.width <= 0 || b.height <= 0) continue;
        // A Gantt milestone is a rotated square. Rectangles and ellipses
        // keep their native rotation without sampling a detached SVG shape.
        const sx = Math.hypot(matrix.a,matrix.b), sy = Math.hypot(matrix.c,matrix.d);
        if (!sx || !sy) continue;
        const [cx,cy] = at(b.x+b.width/2,b.y+b.height/2);
        const w = b.width*sx, h = b.height*sy;
        const angle = Math.atan2(matrix.b,matrix.a)*180/Math.PI;
        if (Math.abs(matrix.a*matrix.c+matrix.b*matrix.d) < 1e-5*sx*sy) {
          add(tag === 'rect' ? 'rect' : 'ellipse',rect(cx-w/2,cy-h/2,w,h),{
            ...opts,angle:angle || undefined,radius:(parseFloat(e.getAttribute('rx')) || 0)*sx,
          });
        } else {
          const points = [];
          if (tag === 'rect') {
            points.push(...at(b.x,b.y),...at(b.x+b.width,b.y),...at(b.x+b.width,b.y+b.height),...at(b.x,b.y+b.height));
          } else {
            for(let i = 0; i < 64; i++) {
              const t = i*Math.PI/32;
              points.push(...at(b.x+b.width*(1+Math.cos(t))/2,b.y+b.height*(1+Math.sin(t))/2));
            }
          }
          add('outline',points,opts);
        }
      } else {
        for (const xy of diagramPaths(e,at)) {
          if (xy.length < 4) continue;
          const closed = Math.hypot(xy[0]-xy.at(-2),xy[1]-xy.at(-1)) < .01;
          const solid = fill !== 'none' && xy.length >= 6 && tag !== 'line' && (closed || tag === 'polygon' || stroke === 'none');
          if (solid) {
            if (xy.length > 6 && closed) xy.splice(-2);
            add('outline',xy,opts);
          } else if (stroke !== 'none') {
            if (tag === 'polygon') xy.push(...xy.slice(0,2));
            // Expand Sankey ribbons into filled outlines with flat ends.
            if (type === 'sankey' && weight > 2) {
              const top = [], bottom = [];
              for (let i=0;i<xy.length;i+=2) {
                top.push(xy[i],xy[i+1]-weight/2);
                bottom.unshift(xy[i],xy[i+1]+weight/2);
              }
              add('outline',[...top,...bottom],{fill:stroke,stroke:'none'});
            } else add('stroke',xy,opts,true);
          }
        }
      }
    }
    for (let i=start;i<nodes.length;i++) {
      const n = nodes[i];
      if (host && n.kind !== 'text' && n.kind !== 'stroke' && !anchors.has(host.getAttribute('data-id')))
        anchors.set(host.getAttribute('data-id'),n.id);
      pending.push([e,n]);
    }
  }
  const {edges,skip} = diagramRelations(root,type,model,metrics,anchors);
  const kept = pending.filter(([e]) => {
    for (let p=e;p;p=p.parentElement) if (skip.has(p)) return false;
    return true;
  }).map(([,n]) => n);
  // Make simple cards a single double-clickable shape. Multiple fields (ER,
  // classes, C4) remain separately editable within their original group.
  const parts = new Map();
  for (const n of kept) if (n.group) {
    if (!parts.has(n.group)) parts.set(n.group,[]);
    parts.get(n.group).push(n);
  }
  const merged = new Set();
  for (const members of parts.values()) {
    if (members.length !== 2) continue;
    const [shape,label] = members;
    if (shape.angle || !['rect','ellipse'].includes(shape.kind) || label.kind !== 'text' || label.angle) continue;
    const [x0,y0,x1,y1] = shape.parts[0].xy, [l,t,r,b] = label.parts[0].xy;
    if (l < x0-1 || r > x1+1 || t < y0-2 || b > y1+2 || Math.abs((l+r-x0-x1)/2)>4 || Math.abs((t+b-y0-y1)/2)>4) continue;
    Object.assign(shape,{text:label.text,ink:label.ink,fs:label.fs,bold:label.bold,group:undefined});
    merged.add(label);
  }
  return {x,y,w,h,nodes:kept.filter(n => !merged.has(n)),edges};
}

// Keep the vector layout for diagrams outside Plan's chart limits. Send only
// plain category labels and numbers, never the Mermaid model itself.
function diagramSeries(type, model) {
  const title = model.title || '';
  if (type === 'pie') return {
    title, labels:model.sections.map(s => s.label),
    series:[{kind:'pie',name:title,values:model.sections.map(s => s.value)}],
  };
  if (type === 'radar') return {
    title, labels:model.axes.map(a => a.label || a.name),
    series:model.curves.map(c => ({kind:'radar',name:c.label || c.name,values:c.entries.map(e => e.value)})),
  };
  if (type !== 'xychart' || !model.plots.length) return;
  const labels = model.plots[0].data.map(p => String(p.x));
  if (model.plots.some(s => s.data.length !== labels.length ||
      s.data.some((p,i) => String(p.x) !== labels[i]))) return;
  return {title,labels,x:model.xAxis.title || '',y:model.yAxis.title || '',
    series:model.plots.map(s => ({kind:s.kind,name:s.name || '',values:s.data.map(p => p.y)}))};
}
