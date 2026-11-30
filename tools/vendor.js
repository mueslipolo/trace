// Makes a page self-contained for a site that cannot reach a CDN: the pinned elkjs script comes from vendor/ next to
// the page (tools/build-pages.js copies it there) and the Google Fonts links go (the page falls back to the system's
// fonts). Throws when the elkjs tag is not found, so a template change cannot leave a CDN reference behind.
// Templates may have LF or CRLF line ends.
const ELK_TAG = /<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/elkjs@[\d.]+\/lib\/elk\.bundled\.js"><\/script>/;
const FONT_LINES = /^<link rel="(?:preconnect"|stylesheet") href="https:\/\/fonts\.(?:googleapis|gstatic)\.com[^\n]*\r?\n/gm;

function localise(html) {
  if (!ELK_TAG.test(html)) throw new Error('vendor: no jsDelivr elkjs <script> in the page: update tools/vendor.js to the template');
  return html.replace(ELK_TAG, '<script src="vendor/elk.bundled.js"></script>').replace(FONT_LINES, '');
}
module.exports = { localise };
