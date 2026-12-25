// Only the parent supplies the bundled library, once. Diagram text arrives
// separately on the private port and is never interpolated into HTML.
const mermaidNonce = document.currentScript.nonce;
window.addEventListener('message', function connect(event) {
  if (event.source !== parent || event.data?.type !== 'connect' || !event.ports[0]) return;
  window.removeEventListener('message', connect);
  const port = event.ports[0];
  const script = document.createElement('script');
  script.nonce = mermaidNonce;
  script.textContent = event.data.script;
  document.body.appendChild(script);
  script.remove();
  let last = 0;
  port.onmessage = async ({ data: { code, id, convert } }) => {
    last = id;
    try {
      mermaid.initialize({
        startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true, maxTextSize: 50000,
        htmlLabels: false, flowchart: { htmlLabels: false }, theme: 'default',
      });
      const prepared = convert ? await mermaid.prepare(code) : null;
      const { svg } = await mermaid.render('diagram' + id, code);
      if (last !== id) return;
      // Neither the SVG nor any Mermaid-supplied markup leaves the sandbox.
      const xml = new DOMParser().parseFromString(svg, 'image/svg+xml');
      const root = xml.documentElement;
      if (convert) {
        const { diagramType:type, parse:{ model } } = prepared;
        const flow = type === 'sequence' ? extractSequence(root,model)
          : /^flowchart(?:-v2|-elk)?$/.test(type) ? extractFlowchart(root,model)
          : extractDiagram(root,type,model);
        const series = diagramSeries(type,model);
        if (series) flow.chartData = series;
        port.postMessage({ id, flow });
        return;
      }
      const [, , w, h] = root.getAttribute('viewBox').trim().split(/[\s,]+/).map(Number);
      if (!(w > 0 && h > 0 && Number.isFinite(w + h))) throw new Error();
      const scale = Math.min(3, 2400 / Math.max(w, h), Math.sqrt(3200000 / (w * h)));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(w * scale));
      canvas.height = Math.max(1, Math.ceil(h * scale));
      root.setAttribute('width', String(canvas.width));
      root.setAttribute('height', String(canvas.height));
      root.style.maxWidth = 'none';
      const img = new Image();
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(root));
      await img.decode();
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      port.postMessage({ id, preview: canvas.toDataURL(), w, h });
    } catch (err) {
      const line = /(?:line|строк[ае])\s+(\d+)/i.exec(String(err))?.[1];
      port.postMessage({ id, error: typeof mermaid === 'undefined' ? 'load' : 'code', line });
    }
  };
});
