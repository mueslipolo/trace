// Draws Trace in a VS Code preview, with the engine (trace.browser.js) and elkjs loaded before it:
// - the Markdown preview: every .trace-block the Markdown plugin left (data-trace, the fence's text), drawn again
//   whenever the preview's content changes;
// - the preview of a .trace file: the text the extension posts, with its errors listed under the drawing.
/* global compile, measureText, diagramCSS, PALETTE, ELK, acquireVsCodeApi */
(function () {
  // the drawing's style under VS Code's theme (the body says which: vscode-light, vscode-dark, vscode-high-contrast)
  const style = document.createElement('style');
  // (under :where(), so the theme weighs no more than .dg itself and a hand-drawn drawing's own lettering still wins)
  const under = (p, body) => diagramCSS(PALETTE[p], `:where(body.${body}) .dg`);
  style.textContent = under('light', 'vscode-light') + under('dark', 'vscode-dark') + under('dark', 'vscode-high-contrast') + under('light', 'vscode-high-contrast-light');
  document.head.appendChild(style);
  const drawn = new Map();
  let n = 0;
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  async function draw(text) {
    if (drawn.has(text)) return drawn.get(text);
    let out;
    try {
      const r = await compile(text, measureText, ELK, { idPrefix: 'v' + (n++) });
      out = r.errors.length ? { errors: r.errors } : r.empty ? { errors: [{ line: 1, msg: 'There is nothing to draw: write at least one node or link (a -> b)' }] } : { svg: r.svg, warnings: r.warnings || [] };
    } catch (e) { out = { errors: [{ line: 0, msg: 'The layout engine could not place this diagram: ' + (e && e.message) }] }; }
    if (drawn.size > 50) drawn.clear();
    drawn.set(text, out);
    return out;
  }
  const errorList = errs => errs.map(e => `<li>${e.line ? 'Line ' + e.line + ': ' : ''}${esc(e.msg)}</li>`).join('');

  async function drawBlocks() {
    for (const el of document.querySelectorAll('.trace-block[data-trace]')) {
      const text = el.getAttribute('data-trace');
      if (el.dataset.drawn === text) continue;
      const out = await draw(text);
      el.dataset.drawn = text;
      el.innerHTML = out.svg || `<ul class="trace-errors">${errorList(out.errors)}</ul><pre><code>${esc(text)}</code></pre>`;
    }
  }
  window.addEventListener('vscode.markdown.updateContent', drawBlocks);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', drawBlocks); else drawBlocks();

  // the preview of a .trace file: keeps its last good drawing while the text has errors (faded, as the playground)
  const panel = document.getElementById('drawing');
  if (panel && typeof acquireVsCodeApi === 'function') {
    const vs = acquireVsCodeApi();
    let latest = 0;
    window.addEventListener('message', async ev => {
      if (!ev.data || ev.data.type !== 'source') return;
      const mine = ++latest, out = await draw(ev.data.text);
      if (mine !== latest) return;
      if (out.svg) panel.innerHTML = out.svg;
      panel.classList.toggle('stale', !out.svg);
      document.getElementById('errors').innerHTML = errorList(out.errors || out.warnings.map(w => ({ line: 0, msg: w })));
    });
    vs.postMessage({ type: 'ready' });
  }
})();
