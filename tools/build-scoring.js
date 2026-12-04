// Writes docs/how-scoring-works.md: every term of the drawing's cost (drawingCost in src/trace.js), with a small
// picture of the fault and of the same thing without it. Part of npm run build:docs; a change to the score changes
// the TERMS below in the same commit.
const fs = require('fs');
const path = require('path');
const { toPng, available } = require('./png.js');
const { sketch } = require('./algorithm-sketches.js');

const root = path.join(__dirname, '..');
const imgDir = path.join(root, 'docs/images/score');
const O = { orange: true };
const guide = { orange: true, dashed: true, noArrow: true };
const D = { dashed: true }, DO = { dashed: true, orange: true };

// [id, title, price, explanation, [costly sketch, its caption], [clear sketch, its caption]]
const TERMS = [
  ['Links', null],
  ['ink', 'How much line is drawn', '1 for every 100px', 'Less line reads calmer. A crossing (5) is worth a detour of 500px. The links of one bus share their bus line and trunk, drawn once and counted once.',
    [{ nodes: [['A', 40, 30], ['B', 40, 75], ['C', 40, 120], ['Log', 225, 75]], links: [[[[62, 30], [160, 30], [160, 72], [203, 72]], DO], [[[62, 75], [150, 75], [150, 75], [203, 75]], DO], [[[62, 120], [170, 120], [170, 78], [203, 78]], DO]] }, 'three lines all the way, about 500px: costs 5'],
    [{ nodes: [['A', 40, 30], ['B', 40, 75], ['C', 40, 120], ['Log', 225, 75]], links: [[[[62, 30], [110, 30], [110, 120], [62, 120]], { ...D, noArrow: true }], [[[62, 75], [110, 75]], { ...D, noArrow: true }], [[[110, 75], [203, 75]], D]], dots: [[110, 75]] }, 'one bus, about 330px: costs 3']],
  ['bend', 'A bend', '1 for each bend', 'Every turn is one more thing for the eye to follow.',
    [{ nodes: [['A', 50, 40], ['B', 210, 110]], links: [[[[72, 40], [130, 40], [130, 110], [188, 110]], O]] }, '2 bends: costs 2'],
    [{ nodes: [['A', 50, 75], ['B', 210, 75]], links: [[[[72, 75], [188, 75]]]] }, 'straight: costs 0']],
  ['crossing', 'Two links crossing', '5 for each crossing', 'The fault people notice first, and the one that most often makes a drawing worse than its numbers say. Links that share a box are not counted: they meet there anyway.',
    [{ nodes: [['A', 50, 40], ['B', 50, 110], ['C', 210, 40], ['D', 210, 110]], links: [[[[72, 40], [130, 40], [130, 110], [188, 110]], O], [[[72, 110], [110, 110], [110, 75], [150, 75], [150, 40], [188, 40]], O]] }, '1 crossing: costs 5 (and 6 for the bends)'],
    [{ nodes: [['A', 50, 40], ['B', 50, 110], ['C', 210, 40], ['D', 210, 110]], links: [[[[72, 40], [188, 40]]], [[[72, 110], [188, 110]]]] }, 'no crossing: costs 0']],
  ['through', 'A link through a box', '10', 'The box hides where the link goes, and the link seems to start or end at that box.',
    [{ nodes: [['A', 40, 75], ['B', 130, 75, 44, 22, O], ['C', 220, 75]], links: [[[[62, 75], [198, 75]], O]] }, 'A to C through B: costs 10'],
    [{ nodes: [['A', 40, 75], ['B', 130, 75], ['C', 220, 75]], links: [[[[40, 64], [40, 35], [220, 35], [220, 64]]]] }, 'round B: costs 2 (its bends)']],
  ['border', 'A link along a zone border', '5', 'Closer than 8px to the border for over 20px, the link reads as part of the border.',
    [{ frames: [[20, 30, 220, 90, 'zone']], nodes: [['A', 70, 75], ['B', 190, 75]], links: [[[[70, 86], [70, 118], [190, 118], [190, 86]], O]] }, 'along the bottom border: costs 5'],
    [{ frames: [[20, 30, 220, 90, 'zone']], nodes: [['A', 70, 75], ['B', 190, 75]], links: [[[[92, 75], [168, 75]]]] }, 'inside the zone: costs 0']],
  ['overlap', 'Two links on top of each other', '5', 'Closer than 8px for over 8px, two links read as one. Branches of one bus, and two links between the same boxes, are not counted.',
    [{ nodes: [['A', 50, 40], ['B', 50, 110], ['C', 210, 75]], links: [[[[72, 40], [140, 40], [140, 73], [188, 73]], O], [[[72, 110], [143, 110], [143, 77], [188, 77]], O]] }, 'one shared stretch: costs 5'],
    [{ nodes: [['A', 50, 40], ['B', 50, 110], ['C', 210, 75]], links: [[[[72, 40], [120, 40], [120, 68], [188, 68]]], [[[72, 110], [160, 110], [160, 82], [188, 82]]]] }, 'apart: costs 0']],
  ['point', 'Two links at one point of a box', '5', 'Two links leaving or reaching a box at the same point read as one line. A bus, and links meeting a table row on purpose, are not counted.',
    [{ nodes: [['A', 50, 40], ['B', 50, 110], ['C', 210, 75]], links: [[[[72, 40], [140, 40], [140, 75], [188, 75]], O], [[[72, 110], [140, 110], [140, 75], [188, 75]], O]] }, 'one arrowhead for two links: costs 5'],
    [{ nodes: [['A', 50, 40], ['B', 50, 110], ['C', 210, 75]], links: [[[[72, 40], [140, 40], [140, 69], [188, 69]]], [[[72, 110], [150, 110], [150, 81], [188, 81]]]] }, 'two arrowheads: costs 0']],
  ['long', 'A link longer than half the drawing', '3', 'Longer than half the drawing\'s width plus height, a link sent round the whole drawing is hard to follow.',
    [{ nodes: [['A', 50, 40], ['B', 130, 40], ['C', 210, 40], ['D', 50, 110]], links: [[[[72, 40], [108, 40]]], [[[152, 40], [188, 40]]], [[[232, 40], [248, 40], [248, 135], [50, 135], [50, 121]], O]] }, 'C back to D round everything: costs 3'],
    [{ nodes: [['A', 50, 40], ['B', 130, 40], ['C', 210, 40], ['D', 210, 110]], links: [[[[72, 40], [108, 40]]], [[[152, 40], [188, 40]]], [[[210, 51], [210, 99]]]] }, 'D next to C: costs 0']],
  ['label', 'A label crossed by a link', '3', 'A label with a line through it can no longer be read cleanly, its own link included (a label lying across its own line). When the engine chooses between drawings, the one with the fewest crossed labels comes first, whatever the rest costs. A label with no room beside its link goes on it instead, its ground breaking the line: that is not a crossing, but it reads less easily than a label beside its link, so it has a price of its own: turned along an upright stretch, 1; a number on the link, its text listed under the drawing, 2.',
    [{ nodes: [['A', 40, 50], ['B', 220, 50], ['C', 130, 125]], links: [[[[62, 50], [198, 50]], { label: { text: '443/tcp', at: [130, 46] } }], [[[130, 20], [130, 114]], O]] }, 'the label under the line: costs 3'],
    [{ nodes: [['A', 40, 50], ['B', 220, 50], ['C', 130, 125]], links: [[[[62, 50], [198, 50]], { label: { text: '443/tcp', at: [170, 46] } }], [[[130, 20], [130, 114]]]] }, 'the label beside it: costs 0']],
  ['backward', 'A link against the written order', '10', 'You write the boxes in an order, and a reader expects the drawing to read the same way. A link from a box written earlier to one written later that the drawing runs backwards (up, going down; left, going right) stops the reader as much as a link through a box. A strip folded into rows reads row by row, like lines of text.',
    [{ nodes: [['Raw', 60, 115], ['Clean', 130, 75], ['Train', 200, 35]], links: [[[[82, 115], [100, 115], [100, 75], [108, 75]], O], [[[152, 75], [160, 75], [160, 35], [178, 35]], O]], texts: [['written: Raw, Clean, Train', 130, 140]] }, 'drawn bottom to top, going down: costs 20'],
    [{ nodes: [['Raw', 130, 30], ['Clean', 130, 75], ['Train', 130, 120]], links: [[[[130, 41], [130, 64]]], [[[130, 86], [130, 109]]]], texts: [['written: Raw, Clean, Train', 130, 145]] }, 'top to bottom, as written: costs 0']],
  ['Order', null],
  ['lines', 'Boxes lined up', '3 for each line', 'Count the different places where boxes start: their left edges, and their top edges. Boxes that share a left edge (or a top edge) share one line. Each line costs as much as a crossing, so a drawing whose boxes stand in a few rows and columns, like a grid, costs less than one whose boxes are scattered.',
    [{ nodes: [['A', 50, 35], ['B', 160, 50], ['C', 80, 115], ['D', 205, 100]], links: [[[[28, 10], [28, 145]], guide], [[[138, 10], [138, 145]], guide], [[[58, 10], [58, 145]], guide], [[[183, 10], [183, 145]], guide]] }, '4 different left edges (and 4 tops): costs 24'],
    [{ nodes: [['A', 70, 40], ['B', 190, 40], ['C', 70, 110], ['D', 190, 110]], links: [[[[48, 10], [48, 145]], guide], [[[168, 10], [168, 145]], guide]] }, '2 left edges (and 2 tops): costs 12']],
  ['spread', 'Boxes evenly spread', '1.5 × the boxes × how uneven the gaps are', 'For each box, measure the gap to its nearest neighbour. When every box has about the same gap the drawing reads calm; when some boxes huddle and others stand far off, it looks careless. The cost grows with how much those gaps differ (their standard deviation divided by their average) and with the number of boxes.',
    [{ nodes: [['A', 35, 75, 40], ['B', 82, 75, 40], ['C', 225, 75, 40]], links: [[[[55, 92], [62, 92]], { ...guide, label: { text: '7', at: [58, 106] } }], [[[102, 92], [205, 92]], { ...guide, label: { text: '103', at: [153, 106] } }]] }, 'gaps of 7, 7 and 103: costs about 5'],
    [{ nodes: [['A', 50, 75, 40], ['B', 130, 75, 40], ['C', 210, 75, 40]], links: [[[[70, 92], [110, 92]], { ...guide, label: { text: '40', at: [90, 106] } }], [[[150, 92], [190, 92]], { ...guide, label: { text: '40', at: [170, 106] } }]] }, 'gaps of 40, 40 and 40: costs 0']],
  ['Zone titles', null],
  ['title', 'A zone title with no place with room', '3', 'A title stands in a corner, or turned up the zone\'s side, never in between: a title along an edge with a link between it and the border reads as that link\'s label. Its place keeps 8px from boxes and links, 6px from labels and 14px from a box standing on the border. Zones at one depth of nesting take the same orientation and, where they can, the same place. A title with no such place is squeezed (3), or, with no place at all, drawn over the links on its own ground (5, as a crossing).',
    [{ frames: [[20, 20, 220, 110, '']], nodes: [['A', 90, 80], ['B', 190, 80]], links: [[[[170, 0], [170, 69]]]], texts: [['zone', 150, 36, 'end', true]] }, 'beside the link, as if its label: costs 3'],
    [{ frames: [[20, 20, 220, 110, '']], nodes: [['A', 90, 80], ['B', 190, 80]], links: [[[[170, 0], [170, 69]]]], texts: [['zone', 34, 56, 'middle', false, true]] }, 'turned up the side: costs 0']],
  ['size', 'A drawing bigger than its boxes need', '8 each time the area doubles', 'Compare the drawing\'s area with the area its boxes take. A drawing that spreads its boxes far apart, or leaves large empty corners, reads as scattered: each time its area doubles against its boxes, it costs 8 more (priced like the shape below).',
    [{ nodes: [['A', 30, 25, 40], ['B', 100, 60, 40], ['C', 170, 95, 40], ['D', 235, 130, 40]], links: [[[[50, 25], [100, 25], [100, 49]]], [[[120, 60], [170, 60], [170, 84]]], [[[190, 95], [235, 95], [235, 119]]]] }, 'a staircase, its corners empty: costs more'],
    [{ nodes: [['A', 70, 50, 40], ['B', 130, 50, 40], ['C', 190, 50, 40], ['D', 130, 105, 40]], links: [[[[90, 50], [110, 50]]], [[[150, 50], [170, 50]]], [[[190, 61], [190, 105], [150, 105]]]] }, 'the same boxes close together: costs less']],
  ['Shape', null],
  ['shape', 'A drawing too wide or too tall', '8 × log2(width ÷ height ÷ 3) when wider than 3:1; 8 × log2(0.8 ÷ (width ÷ height)) when taller than 1:1.25', 'A long strip fits neither a page nor a screen.',
    [{ nodes: [['A', 22, 75, 30], ['B', 70, 75, 30], ['C', 118, 75, 30], ['D', 166, 75, 30], ['E', 214, 75, 30]], links: [[[[37, 75], [55, 75]]], [[[85, 75], [103, 75]]], [[[133, 75], [151, 75]]], [[[181, 75], [199, 75]]]] }, 'about 6:1: costs 8'],
    [{ nodes: [['A', 70, 40, 30], ['B', 130, 40, 30], ['C', 190, 40, 30], ['D', 100, 110, 30], ['E', 160, 110, 30]], links: [[[[85, 40], [115, 40]]], [[[145, 40], [175, 40]]], [[[190, 51], [190, 75], [160, 75], [160, 99]]], [[[145, 110], [115, 110]]]] }, 'about 2:1: costs 0']],
];

function build() {
  fs.mkdirSync(imgDir, { recursive: true });
  const md = ['# How Trace scores a drawing', '',
    'Trace often draws a diagram several ways (going down or going right, zones side by side or stacked, and the tuner\'s many tries) and keeps the clearest one. "Clearest" is one number, the drawing\'s **cost** (`drawingCost` in `src/trace.js`): every fault adds to it, and the lowest cost wins. The same number judges a change to the engine: on the held-out diagrams (`npm run metrics`), a change may not raise the total.', '',
    'A rail, and the boxes in it, stand outside the layout: they take no part in the cost. The cost is the sum of the faults below. A crossing, 5, is the fault priced highest of the common ones; most others are priced against it. Links are scored as they are drawn: the links of one bus share stretches (the bus line, the trunk, a zone\'s line), drawn once, so a shared bend, length or crossing is counted once. In each picture, the fault is in orange; the dashed orange lines are only there to show what is counted.', ''];
  for (const t of TERMS) {
    if (t[1] === null) { md.push(`## ${t[0]}`, ''); continue; }
    const [id, title, price, why, [bad, badCap], [good, goodCap]] = t;
    md.push(`### ${title}: ${price}`, '', why, '');
    if (available()) {
      fs.writeFileSync(path.join(imgDir, `${id}.costly.png`), toPng(sketch(bad), { zoom: 1.5 }));
      fs.writeFileSync(path.join(imgDir, `${id}.clear.png`), toPng(sketch(good), { zoom: 1.5 }));
    }
    md.push('<table><tr>',
      `<td valign="top" width="50%"><img src="images/score/${id}.costly.png" alt="${title}: the fault" width="100%"><br><sub>${badCap}</sub></td>`,
      `<td valign="top" width="50%"><img src="images/score/${id}.clear.png" alt="${title}: without it" width="100%"><br><sub>${goodCap}</sub></td>`,
      '</tr></table>', '');
  }
  md.push('## Where the score is used', '',
    '- **Choosing a layout.** When nothing written decides it (the direction, zones side by side, how cycles are broken), the engine draws the diagram more than one way and keeps the lowest cost. Going down is kept unless going right costs over 3 less.',
    '- **Tuning.** `npm run tune` and the playground\'s Tune button search the layout knobs for the lowest cost (see [how tuning works](how-tuning-works.md)).',
    '- **Judging a change.** `npm run metrics -- --check` fails when the held-out set\'s total cost, or any hard fault, is higher than the saved baseline. When the score itself changes, the baseline\'s drawings are scored again with the new one (`TRACE_SCORER`), so the totals compare like with like.',
    '- **Comparing with Mermaid.** See below.', '');
  // Mermaid's drawings of the held-out flowcharts, scored alike (npm run score:mermaid writes metrics/mermaid.json)
  const mm = JSON.parse(fs.readFileSync(path.join(root, 'metrics/mermaid.json'), 'utf8'));
  const tot = k => Math.round(mm.rows.reduce((t, r) => t + (r[k] || 0), 0));
  md.push('## Trace and Mermaid scored alike', '',
    '`npm run score:mermaid` has Mermaid (the version the comparison page loads) draw every held-out flowchart in a headless',
    'browser, reads its drawing back (boxes, zones, links, labels) and scores it with the same `drawingCost`. The results',
    'are kept in `metrics/mermaid.json`; `npm run metrics` prints Trace\'s totals beside them over the same diagrams, and',
    'the comparison page gives both scores under each diagram.', '',
    'So that both are judged alike:', '',
    '- Mermaid draws its links as curves. They are scored as Trace scores its own curves (a data model\'s links): no bends,',
    '  a crossing wherever two lines meet.',
    '- Mermaid\'s labels sit on their link, and are scored as Trace\'s own labels on a link.',
    '- A flow written bottom to top or right to left is mirrored first, so a link against the written order counts the same.',
    '- Zone titles are not judged on either side: Mermaid always puts its own at the top centre.', '',
    'Left out: sequence and architecture diagrams (only flowcharts are read back). Text widths come from the fonts of the',
    'machine\'s browser, so the numbers can move a little from one machine to another. The tool needs Playwright and a',
    'Chromium (dev dependencies only; `--chromium <path>` names one).', '',
    `Mermaid ${mm.mermaid}'s drawings of the ${mm.rows.length} held-out flowcharts cost ${tot('cost')} in all, with ${tot('through')} links through a box and ${tot('labels')} labels crossed by a`,
    'link; the README gives Trace\'s beside them.', '');
  fs.writeFileSync(path.join(root, 'docs/how-scoring-works.md'), md.join('\n'));
  console.log(`wrote docs/how-scoring-works.md: ${TERMS.filter(t => t[1] !== null).length} terms`);
}

if (require.main === module) build();
module.exports = { TERMS };
