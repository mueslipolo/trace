// ```trace fences drawn in Markdown, with remark (unified), when the site is built: each code block in trace becomes
// an HTML node holding an <img> with its SVG (its fonts in it, following the reader's light or dark setting), or the
// text and what to write instead when it cannot be drawn.
//
//   import { remark } from 'remark';
//   import remarkTrace from 'trace-diagrams/remark';
//   const file = await remark().use(remarkTrace).process(text);
//
// With remark-rehype, pass { allowDangerousHtml: true } (and rehype-raw or rehype-stringify's allowDangerousHtml) so
// the HTML is kept. Options: { theme, fonts, lang: ['trace'] }, as the markdown-it plugin.
import node from './node.js';

export default function remarkTrace(options = {}) {
  const { lang = ['trace'], ...render } = options;
  return async tree => {
    const found = [];
    (function walk(n) {
      for (const [i, c] of (n.children || []).entries()) {
        if (c.type === 'code' && lang.includes(c.lang)) found.push([n, i, c]);
        else walk(c);
      }
    })(tree);
    const drawn = new Map();
    for (const [, , c] of found) if (!drawn.has(c.value)) drawn.set(c.value, (await node.traceImg(c.value, render)).html);
    for (const [parent, i, c] of found) parent.children[i] = { type: 'html', value: drawn.get(c.value), position: c.position };
  };
}
