'use strict';

/* ════════════════════════════════════════════════════════
   SELECTION DISPATCHER  — maps field name → state mutation
   ════════════════════════════════════════════════════════ */
const SEL = {
  size: v => {
    curSel.size = v;
    // Look up from composition config.items first, then p.sizes
    const allSizes = _getComposition(curProd)
      .flatMap(e => e?.config?.items || [])
      .concat(curProd.sizes || []);
    curSel.sizeObj = allSizes.find(s => s.id === v);
  },
  paper:       v => { curSel.paper = v; },
  paperCover:  v => { curSel.paperCover = v; },
  sides:       v => { curSel.sides = String(v); },
  lam:         v => { curSel.lam = v; },
  lamCover:    v => { curSel.lamCover = v; },
  lamInterior: v => { curSel.lamInterior = v; },
  binding:     v => { curSel.binding = v; },
  fold:        v => { curSel.fold = v; },
  gfMaterial:  v => { curSel.gfMaterial = v; },
  withSupport: v => { curSel.withSupport = v === 'true' || v === true; },
  concType:    v => { curSel.concType = v; curSel.concPages = null; curSel.concFaces = null; curSel.customPrice = null; curSel.customPriceOpen = false; curSel.concNote = ''; curSel.logoTier = null; },
  logoTier:    v => { curSel.logoTier = v; curSel.customPrice = null; curSel.customPriceOpen = false; },
  addon:       v => {
    if (!curSel.addons)      curSel.addons = [];
    if (!curSel.addonFaces)  curSel.addonFaces = {};
    const i = curSel.addons.indexOf(v);
    if (i >= 0) { curSel.addons.splice(i, 1); delete curSel.addonFaces[v]; }
    else        { curSel.addons.push(v); curSel.addonFaces[v] = 1; }
  },
};

// Global dispatcher (called from inline event handlers in section HTML)
function fSel(field, val) {
  if (SEL[field]) SEL[field](val);
  else curSel[field] = val;   // generic fallback for custom fields (chemiseColle, pancarteMat, etc.)
  UI.renderForm();
  UI.renderFooter();
}
