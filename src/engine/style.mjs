import { r1 } from './svg-util.mjs';


// ---------------------------------------------------------------- rendering

const PALETTE = {
  light: {
    fg: '#1d2330', muted: '#5d6677', panel: '#ffffff', box: '#ffffff', line: '#1d2330', engine: '#f2f3f5',
    storeFill: '#fff8db', storeLine: '#9a6700', ok: '#1a7f37', bad: '#c62a2f', soft: '#9aa1ad',
    zones: { green: ['#eef7f1', '#7fb38f', '#3f7a52'], blue: ['#eef2f8', '#8aa0c2', '#4a6491'], orange: ['#fbf1e6', '#d0a06a', '#9a6427'], purple: ['#f3effb', '#a78fd6', '#7d62b8'], grey: ['#f4f5f7', '#b5bac4', '#6b7280'] },
  },
  dark: {
    fg: '#e3e6ec', muted: '#9aa3b2', panel: '#181b21', box: '#1b1e25', line: '#c9ced8', engine: '#23262d',
    storeFill: '#33290f', storeLine: '#e5b94e', ok: '#5cc97a', bad: '#ff7b7b', soft: '#6b7385',
    zones: { green: ['#15241b', '#4f8a62', '#7fc497'], blue: ['#18202d', '#4f6a94', '#8fb0e0'], orange: ['#2a1f14', '#a3743d', '#e0a868'], purple: ['#211a33', '#7d62b8', '#b39ce8'], grey: ['#1d2027', '#4a505c', '#a3aab6'] },
  },
};

function diagramCSS(p, scope) {
  const s = scope ? scope + ' ' : '';
  const css = baseCSS(p, s);
  // the hand-drawn style (style hand): zones washed lighter under their hachure (its lettering: handCSS)
  const h = scope ? `${scope}.hand ` : '.hand ';
  return css + `${h}.zone{fill-opacity:.5}${h}.hach{fill:none;stroke-width:.7;opacity:.4}${h}.sk2{fill:none!important}`;
}
// The hand-drawn style's fonts (Google Fonts, all under the SIL Open Font License), each drawn at the size where its
// words take the room Inter's measures gave them (the widest of a set of labels, regular and bold, at most 98% of
// Inter's), so the layout is the plain style's whatever the font. Kalam unless the author names another (the owner,
// December 2026). bold: the font has a bold of its own (else the browser thickens it).
const HAND_FONTS = {
  'Kalam': { scale: 1.025, bold: true }, 'Shantell Sans': { scale: 0.816, bold: true }, 'Patrick Hand': { scale: 1.204 },
  'Architects Daughter': { scale: 0.936 }, 'Gochi Hand': { scale: 1.07 }, 'Caveat': { scale: 1.266, bold: true },
  'Comic Neue': { scale: 1.06, bold: true }, 'Handlee': { scale: 1.077 }, 'Mali': { scale: 0.887, bold: true },
  'Indie Flower': { scale: 1.099 }, 'Itim': { scale: 1.008 },
};
const handSlug = f => 'hand-' + f.toLowerCase().replace(/\s+/g, '-');
// a drawing's lettering in its hand font: carried in the drawing itself, scoped to its font, so drawings in different
// fonts can share a page; the font is asked from Google Fonts (where it cannot load, the system's hand font stands in)
function handCSS(font) {
  const f = HAND_FONTS[font], h = `.${handSlug(font)} `;
  const sized = (baseCSS(PALETTE.light, '').match(/[^{}]+\{[^}]*font-size:[^}]*\}/g) || []).map(rule => {
    const [sel, body] = rule.split('{'), px = +body.match(/font-size:([\d.]+)px/)[1];
    return sel.split(',').map(x => h + x.trim()).join(',') + `{font-size:${r1(px * f.scale)}px}`;
  }).join('');
  return `@import url('https://fonts.googleapis.com/css2?family=${font.replace(/ /g, '+')}${f.bold ? ':wght@400;700' : ''}&display=swap');` +
    `${h}text{font-family:'${font}',"Segoe Print","Comic Sans MS",cursive;font-size:${r1(12 * f.scale)}px}` + sized;
}
function baseCSS(p, s) {
  const z = Object.entries(p.zones).map(([k, [f, st, ink]]) => `${s}.zone-${k}{fill:${f};stroke:${st}}${s}.mki.ink-${k}{stroke:${ink}}`).join('');
  return `${s}text{font:12px Inter,system-ui,-apple-system,"Segoe UI",sans-serif}` +
    `${s}.fg{fill:${p.fg}}${s}.muted{fill:${p.muted}}` +
    `${s}.dtitle{font-size:16px;font-weight:700}${s}.cap{font-size:12px}${s}.ck{font-size:10.5px}${s}.cv{font-size:11px;font-weight:600}${s}.name{font-size:13px;font-weight:600}${s}.note{font-size:11px;font-weight:400}${s}.ztitle{font-size:11.5px;font-weight:600}` +
    `${s}.halo{paint-order:stroke;stroke:${p.panel};stroke-width:4px;stroke-linejoin:round}` +
    `${s}.labbg{fill:${p.panel}}` +
    `${s}.box{fill:${p.box};stroke:${p.line};stroke-width:1.2}` +
    `${s}.box.engine{fill:${p.engine}}${s}.box.store{fill:${p.storeFill};stroke:${p.storeLine};stroke-width:1.4}` +
    `${s}.box.ok{stroke:${p.ok};stroke-width:1.6}${s}.box.bad{stroke:${p.bad};stroke-width:1.6}` +
    `${s}.box.muted{stroke:${p.soft}}${s}.dashed{stroke-dasharray:4 3}` +
    `${s}.dot{fill:${p.line}}` +
    `${s}.ntext{fill:${p.muted};font-size:12px;font-style:italic}${s}.nline{fill:none;stroke:${p.soft};stroke-width:0.8}${s}.npin{fill:${p.soft}}` +
    `${s}.nnum{fill:${p.line}}${s}.nnumt{fill:${p.panel};font-size:9px;font-weight:700}${s}.nnumlist{fill:${p.fg};font-size:14px;font-weight:700}${s}.ntextlist{fill:${p.fg};font-size:14px}${s}.nrule{stroke:${p.soft};stroke-width:0.6;opacity:.6}` +
    `${s}.nhalo{fill:none;stroke:${p.fg};stroke-width:1.5;stroke-dasharray:3 3;opacity:0;transition:opacity .2s}` +
    `${s}.nlinehi{fill:none;stroke:${p.fg};stroke-width:1.2;opacity:0;transition:opacity .2s}` +
    `${s}.npin,${s}.nnumg,${s}.ntext,${s}.ntextlist,${s}.nnumlist{transform-box:fill-box;transition:transform .2s,fill .2s}${s}.npin,${s}.nnumg{transform-origin:center}${s}.ntext,${s}.ntextlist,${s}.nnumlist{transform-origin:left center}` +
    `${s}.nnote:hover .nhalo,${s}.nnote:focus .nhalo{opacity:.6}${s}.nnote:hover .nlinehi,${s}.nnote:focus .nlinehi{opacity:.8}` +
    `${s}.nnote:hover .npin,${s}.nnote:focus .npin{transform:scale(2)}${s}.nnote:hover .nnumg,${s}.nnote:focus .nnumg{transform:scale(1.35)}` +
    `${s}.nnote:hover .ntext{fill:${p.fg}}` +
    `@media (prefers-reduced-motion:reduce){${s}.nnote *{transition:none}}` +
    `${s}.sheet{fill:none;stroke:${p.soft};stroke-width:1.1}${s}.sheeto{fill:none;stroke:${p.soft};stroke-width:0.6;opacity:.6}${s}.tbcell{fill:${p.panel};stroke:${p.soft};stroke-width:0.8}` +
    `${s}.card{fill:none;stroke:${p.line};stroke-width:1.2}${s}.cardo{fill:${p.panel};stroke:${p.line};stroke-width:1.2}` +
    `${s}.thead{fill:${p.engine}}${s}.tsep{fill:none;stroke:${p.soft};stroke-width:1}${s}.sbar{fill:none;stroke:${p.soft};stroke-width:1}${s}.sdot{fill:${p.soft}}${s}.tframe{fill:none;stroke:${p.line};stroke-width:1.2}` +
    `${s}.tframe.ok{stroke:${p.ok};stroke-width:1.6}${s}.tframe.bad{stroke:${p.bad};stroke-width:1.6}${s}.tframe.muted{stroke:${p.soft}}` +
    `${s}.mk{font-size:9px;font-weight:700;letter-spacing:.03em}${s}.cn{font-size:12px;font-weight:400}${s}.cn.pk{font-weight:700}${s}.ct{font-size:11px}` +
    `${s}.keyf circle{fill:${p.line};stroke:${p.line};stroke-width:1.2}${s}.keyo circle{fill:${p.panel};stroke:${p.line};stroke-width:1.2}${s}.keyf path,${s}.keyo path{fill:none;stroke:${p.line};stroke-width:1.3}` +
    `${s}.ico{fill:none;stroke:${p.line};stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round}` +
    `${s}.logo{fill:${p.line};stroke:none}${s}.logo-soft{fill:${p.muted};stroke:none}` +
    `${s}.mki{fill:none;stroke:${p.muted};stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}` +
    `${s}.zone{stroke-width:1}${z}${s}.zground{stroke:none}` +
    `${s}.arrow{fill:none;stroke:${p.line};stroke-width:1.2}${s}.arrow.ok{stroke:${p.ok}}${s}.arrow.bad{stroke:${p.bad}}${s}.arrow.muted{stroke:${p.soft}}${s}.arrow.main{stroke-width:2.4}` +
    `${s}.xm{fill:none;stroke:${p.line};stroke-width:1.6;stroke-linecap:round}${s}.xm.head-ok{stroke:${p.ok}}${s}.xm.head-bad{stroke:${p.bad}}${s}.xm.head-muted{stroke:${p.soft}}` +
    `${s}.head{fill:${p.line}}${s}.head-ok{fill:${p.ok}}${s}.head-bad{fill:${p.bad}}${s}.head-muted{fill:${p.soft}}`;
}

// the weight and slant each text class sets (read from the style itself, so the two never disagree): [classes, weight,
// italic], a rule of more classes after those of fewer, as CSS weighs them
function textFaces() {
  const rules = [];
  for (const [, sel, body] of baseCSS(PALETTE.light, '').matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const w = body.match(/font-weight:(\d+)/), it = body.match(/font-style:(\w+)/);
    if (!w && !it) continue;
    for (const one of sel.split(',')) {
      if (!/^(\.[\w-]+)+$/.test(one.trim())) continue;
      rules.push({ classes: one.trim().slice(1).split('.'), weight: w ? +w[1] : null, italic: it ? it[1] === 'italic' : null });
    }
  }
  return rules.sort((a, b) => a.classes.length - b.classes.length);
}

// theme 'light' or 'dark' fixes the palette; without one the SVG follows prefers-color-scheme
function standaloneCSS(theme) {
  if (theme === 'light' || theme === 'dark') return diagramCSS(PALETTE[theme], '');
  return diagramCSS(PALETTE.light, '') + `@media (prefers-color-scheme: dark){${diagramCSS(PALETTE.dark, '')}}`;
}
export { HAND_FONTS, PALETTE, diagramCSS, handCSS, handSlug, standaloneCSS, textFaces };
