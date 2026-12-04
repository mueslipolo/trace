// ```trace fences drawn in Markdown, with markdown-it, when the site is built: each becomes an <img> holding its
// SVG (its fonts in it, following the reader's light or dark setting), or the text and what to write instead when it
// cannot be drawn. Laying out is asynchronous and markdown-it renders synchronously, so the drawings are made first:
//
//   const md = require('markdown-it')().use(require('trace-diagrams/markdown-it'));
//   const html = await md.renderAsync(text);          // the plugin adds renderAsync; md.render alone leaves the
//                                                      // fences as code
//
// Options: md.use(plugin, { theme: 'dark', fonts: false, lang: ['trace'] }), the options of renderTrace and the
// fence names to draw.
const { traceImg } = require('./node.js');

function traceMarkdownIt(md, options = {}) {
  const { lang = ['trace'], ...render } = options;
  const isTrace = info => lang.includes(String(info || '').trim().split(/\s+/)[0]);
  const fence = md.renderer.rules.fence || ((tokens, i, opts, env, self) => self.renderToken(tokens, i, opts));
  md.renderer.rules.fence = (tokens, i, opts, env, self) => {
    const t = tokens[i], drawn = env && env.traceDrawn;
    if (isTrace(t.info) && drawn && drawn.has(t.content)) return drawn.get(t.content) + '\n';
    return fence(tokens, i, opts, env, self);
  };
  // every fence drawn (each text once), then the page rendered with them
  md.renderAsync = async (src, env = {}) => {
    const drawn = new Map();
    for (const t of md.parse(src, env)) {
      if (t.type !== 'fence' || !isTrace(t.info) || drawn.has(t.content)) continue;
      drawn.set(t.content, (await traceImg(t.content, render)).html);
    }
    return md.render(src, { ...env, traceDrawn: drawn });
  };
}

module.exports = traceMarkdownIt;
module.exports.default = traceMarkdownIt;
