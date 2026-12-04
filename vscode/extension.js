// Trace in VS Code: ```trace blocks drawn in the Markdown preview, and a preview beside a .trace file.
// The drawing is made in the preview itself (media/preview.js, with the engine and elkjs from media/, which
// tools/build-vscode.js copies there), as the playground draws it: nothing is sent anywhere. (The vscode module is
// required where it is used, so the Markdown part can be tested outside VS Code.)

// a ```trace fence becomes a place for the preview script to draw in, its text kept beside it (escaped)
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function extendMarkdownIt(md) {
  const fence = md.renderer.rules.fence || ((tokens, i, opts, env, self) => self.renderToken(tokens, i, opts));
  md.renderer.rules.fence = (tokens, i, opts, env, self) => {
    const t = tokens[i];
    if (String(t.info || '').trim().split(/\s+/)[0] !== 'trace') return fence(tokens, i, opts, env, self);
    return `<div class="trace-block" data-trace="${esc(t.content)}"><pre class="trace-wait"><code>${esc(t.content)}</code></pre></div>\n`;
  };
  return md;
}

// the preview of a .trace file: one panel per file, drawn again as it is edited
const panels = new Map();
function showPreview(context) {
  const vscode = require('vscode');
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.document.languageId !== 'trace') return;
  const doc = editor.document, key = doc.uri.toString();
  if (panels.has(key)) { panels.get(key).reveal(vscode.ViewColumn.Beside); return; }
  const media = vscode.Uri.joinPath(context.extensionUri, 'media');
  const panel = vscode.window.createWebviewPanel('trace.preview', 'Preview ' + doc.fileName.split(/[\\/]/).pop(), vscode.ViewColumn.Beside,
    { enableScripts: true, localResourceRoots: [media] });
  const uri = f => panel.webview.asWebviewUri(vscode.Uri.joinPath(media, f));
  const nonce = Math.random().toString(36).slice(2);
  panel.webview.html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${panel.webview.cspSource} data: https:; style-src ${panel.webview.cspSource} 'unsafe-inline'; font-src ${panel.webview.cspSource} data:; script-src 'nonce-${nonce}'; connect-src https://cdn.jsdelivr.net;">
<link rel="stylesheet" href="${uri('preview.css')}"></head>
<body class="trace-file"><div class="trace-block" id="drawing"></div><ul class="trace-errors" id="errors"></ul>
<script nonce="${nonce}" src="${uri('elk.bundled.js')}"></script><script nonce="${nonce}" src="${uri('trace.browser.js')}"></script>
<script nonce="${nonce}" src="${uri('preview.js')}"></script></body></html>`;
  const send = () => panel.webview.postMessage({ type: 'source', text: doc.getText() });
  const sub = vscode.workspace.onDidChangeTextDocument(e => { if (e.document.uri.toString() === key) send(); });
  panel.webview.onDidReceiveMessage(m => { if (m && m.type === 'ready') send(); });
  panel.onDidDispose(() => { sub.dispose(); panels.delete(key); });
  panels.set(key, panel);
}

function activate(context) {
  const vscode = require('vscode');
  context.subscriptions.push(vscode.commands.registerCommand('trace.showPreview', () => showPreview(context)));
  return { extendMarkdownIt };
}
function deactivate() {}

module.exports = { activate, deactivate, extendMarkdownIt };
