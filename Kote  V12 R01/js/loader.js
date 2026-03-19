'use strict';

/* ════════════════════════════════════════════════════════
   PRODUCT LOADER  — orchestrates loading a product into the configurator
   ════════════════════════════════════════════════════════ */

/* Load a product by id, optionally with a pre-built selection state (cart edit / conception shortcut) */
function loadProduct(id, presel = null) {
  // Deactivate all sidebar items and dashboard home button
  document.querySelectorAll('.sb-item').forEach(el => el.classList.remove('on'));
  $('sbHomeBtn')?.classList.remove('on');

  // Highlight the correct sidebar entry
  if (presel?.concType) {
    $('sb-conc-' + presel.concType)?.classList.add('on');
  } else {
    $('sb-' + id)?.classList.add('on');
  }
  UI.refreshGroupActive();

  curProd = DB.products.find(p => p.id === id);
  if (!curProd) return;

  if (presel) {
    // Restore a previous selection (cart edit) — deep-copy mutable arrays/objects
    curSel = {
      ...presel,
      addons:     [...(presel.addons     || [])],
      addonFaces: { ...(presel.addonFaces || {}) },
      gfFinishes: [...(presel.gfFinishes  || [])],
    };
    if (curSel.addons.length > 0) curSel.addonOpen = true;
  } else {
    // Fresh selection — start with structural base
    curSel = { sides: curProd.sides?.[0] || 'single', addons: [], addonFaces: {}, gfFinishes: [] };

    const _specialTypes = ['grand_format', 'rollup', 'pancarte', 'catalogue', 'carnet', 'gadget', 'conception'];
    const isStandard = !_specialTypes.includes(curProd.product_type);

    if (!isStandard) {
      _getComposition(curProd).forEach(entry => {
        const tid = typeof entry === 'string' ? entry : entry.type_id;
        SECTIONS[tid]?.defaults?.(curProd, curSel, DB, entry);
      });
      (curProd.default_addons || []).forEach(aid => {
        if (!curSel.addons.includes(aid)) { curSel.addons.push(aid); curSel.addonFaces[aid] = 1; }
      });
      if (!curSel.quantity && curProd.quantities?.length) curSel.quantity = curProd.quantities[0];
    } else {
      // Standard products: no pre-selected size/paper/lam/qty — user picks himself
      (curProd.default_addons || []).forEach(aid => {
        if (!curSel.addons.includes(aid)) { curSel.addons.push(aid); curSel.addonFaces[aid] = 1; }
      });
    }

    detailOpen = false;
  }

  UI.renderProductHeader();
  UI.renderForm();
  UI.renderFooter();
  UI.show('vCfg');

  // Close mobile nav if open
  $('sidebar')?.classList.remove('mob-open');
  $('mobSbOverlay')?.classList.remove('open');
}

/* Load the conception product with a specific service pre-selected (called from sidebar) */
function loadConception(concTypeId) {
  const concProd = DB.products.find(p => p.product_type === 'conception');
  if (!concProd) return;
  const ct = (concProd.conception_types || []).find(x => x.id === concTypeId);
  // For packages model, pre-select first package
  const concPackage = ct?.price_model === 'packages' || ct?.packages?.length
    ? (ct.packages?.[0]?.id || null)
    : null;
  loadProduct(concProd.id, {
    concType:    concTypeId,
    concPackage: concPackage,
    concFaces:   ct?.price_model === 'per_face' ? 1 : null,
    concPages:   ct?.min_pages || null,
    addons:      [],
    addonFaces:  {},
    gfFinishes:  [],
    quantity:    concProd.quantities?.[0] || 1,
  });
}

/* Reset cart and reload current product (or empty state) after a completed order */
function afterCheckout() {
  CART.clear();
  curProd ? loadProduct(curProd.id) : UI.show('vEmpty');
}
