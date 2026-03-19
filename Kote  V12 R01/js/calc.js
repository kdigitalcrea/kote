'use strict';

const CALC = (() => {

  /* ── Sheet imposition: best fit portrait vs landscape ── */
  function sheetFit(iW, iH, sh) {
    const uw = sh.w - sh.margin * 2, uh = sh.h - sh.margin * 2;
    const sW = iW + sh.bleed * 2,   sH = iH + sh.bleed * 2;
    const P = { cols: Math.floor(uw / sW), rows: Math.floor(uh / sH), rotated: false };
    const L = { cols: Math.floor(uw / sH), rows: Math.floor(uh / sW), rotated: true  };
    P.n = P.cols * P.rows;
    L.n = L.cols * L.rows;
    const best = L.n > P.n ? L : P;
    return { ...best, n: Math.max(best.n, 1) };
  }

  /* ── Quantity discount: find the highest tier the qty qualifies for ── */
  function qtyDisc(quantity, discounts) {
    return ([...discounts].reverse().find(d => quantity >= d.min)?.disc) || 0;
  }

  /* ── Addon line costs (setup_sheet | per_sheet | per_unit) ── */
  function addonLines(addons, addonFaces, sheets, quantity, db) {
    return (addons || []).map(id => {
      const f = (db.finishes_addon || []).find(x => x.id === id);
      if (!f) return { id, label: id, cost: 0 };
      const faces = addonFaces?.[id] || 1;
      let cost = 0;
      if      (f.pricing_model === 'setup_sheet') cost = f.cost_setup + f.cost_ps * sheets * faces;
      else if (f.pricing_model === 'per_sheet')   cost = f.cost_ps * sheets;
      else if (f.pricing_model === 'per_unit')    cost = f.cost_pu * quantity;
      return { id, label: f.label, model: f.pricing_model, cost, faces };
    });
  }

  /* ── Raw cost → selling price via profit margin ── */
  function applyMargin(raw, margin) {
    return raw / (1 - margin);
  }

  /* ── Main price dispatcher ── */
  function price(sel, db) {
    if (!curProd) return null;
    switch (curProd.product_type) {
      case 'catalogue':    return _priceCatalogue(sel, db);
      case 'grand_format': return _priceGF(sel, db);
      case 'rollup':       return _priceRollup(sel, db);
      case 'pancarte':     return _pricePancarte(sel, db);
      case 'conception':   return _priceConception(sel);
      case 'gadget':       return _priceGadget(sel, db); // FIX: was missing db param
      case 'carnet':       return _priceCarnet(sel, db);
      default:             return _priceStandard(sel, db);
    }
  }

  /* ── Standard offset / digital pricer (also handles envelopes) ── */
  function _priceStandard(sel, db) {
    const { sizeObj, paper, sides = 'single', addons = [], addonFaces = {}, quantity } = sel;
    if (!quantity) return null;

    const pr = db.pricing;

    // Envelope mode: uses envFormatId + envTypeId instead of paper_stocks / sizeObj
    const isEnv = !!(sel.envFormatId || sel.envTypeId) || curProd?.id === 'enveloppe';

    if (!isEnv) {
      if (!paper) return null;
      // Sac products use sacW/sacH from sac-format section — no sizeObj needed
      const isSacCheck = curProd?.id === 'sac-shopping' || curProd?.product_type === 'sac';
      if (!isSacCheck && (!sizeObj || (sizeObj.id === 'custom' && (!sizeObj.w || !sizeObj.h)))) return null;
      if (isSacCheck && !(sel.sacW || sizeObj?.w)) return null;
    }

    const pObj = (!isEnv && paper) ? db.paper_stocks.find(p => p.id === paper) : null;
    if (!isEnv && !pObj) return null;

    const lamId = sel.lam || 'none';
    const lamF  = db.finishes.find(f => f.id === lamId) || { id: 'none', cost_ps: 0 };
    const dbl   = sides === 'double';

    // Sac shopping: open format = (2W + 2S) x (H + S)
    // sac-format section stores sacW, sacH, sacSoufflet directly on sel
    const isSac = curProd?.id === 'sac-shopping' || curProd?.product_type === 'sac';
    const sacW  = isSac ? (sel.sacW || sizeObj?.w || 0) : 0;
    const sacH  = isSac ? (sel.sacH || sizeObj?.h || 0) : 0;
    const sacS  = isSac ? (sel.sacSoufflet || 0) : 0;
    const fitW  = isSac ? (sacS ? 2 * sacW + 2 * sacS : sacW) : sizeObj?.w;
    const fitH  = isSac ? (sacS ? sacH + sacS : sacH)         : sizeObj?.h;

    const fit    = isEnv ? { cols: 1, rows: 1, n: 1, rotated: false } : sheetFit(fitW, fitH, db.sheet);
    const sheets = isEnv ? quantity : Math.ceil(quantity / fit.n);

    // Offset eligibility
    const off         = db.offset;
    const offEligible = off && off.enabled !== false && sheets >= (off.min_sheets || 1000);
    const useOffset   = offEligible && !!sel.useOffset;
    const colorCount  = useOffset ? (sel.offsetColors || 4) : 0;

    // Envelope-specific lookups
    const envFmt    = isEnv ? (db.envelope_formats || []).find(f => f.id === sel.envFormatId) : null;
    const envType   = isEnv ? (db.envelope_types   || []).find(t => t.id === sel.envTypeId)   : null;
    const envColors = sel.envColors || 1;
    const envThresh = 500;

    const paperCost = isEnv
      ? (envFmt?.cost || 0) * quantity
      : sheets * (pObj.cost_per_sheet || 0);

    const envPrintCost = isEnv && envType
      ? (quantity >= envThresh
          ? ((envType.cost_per_piece || 0) + (envType.cost_per_color || 0) * envColors) * quantity
          : (envType.cost_per_piece || 0) * quantity)
      : 0;

    const printCost = isEnv
      ? envPrintCost
      : (useOffset
          ? sheets * (dbl ? (off.print_double || off.print_single) : off.print_single)
          : sheets * (dbl ? pr.print_double : pr.print_single));

    const setupCost   = useOffset ? (off.setup_cost || 0)       : 0;
    const plateCost   = useOffset ? colorCount * (off.cost_per_plate || 0) : 0;
    const lamCost     = (!isEnv && lamF?.cost_ps) ? sheets * lamF.cost_ps * (dbl && lamF.per_side ? 2 : 1) : 0;
    const lines       = addonLines(addons, addonFaces, sheets, quantity, db);
    const addonCost   = lines.reduce((s, l) => s + l.cost, 0);
    const cutFee      = isEnv ? 0 : pr.cutting_fee;
    const chemiseCost = curProd?.id === 'chemise-rabat'
      ? ((sel.chemiseColle   ? (curProd.rabat_colle_cost   ?? 0.8) : 0)
       + (sel.chemiseImprime ? (curProd.rabat_imprime_cost ?? 0.5) : 0)) * quantity
      : 0;

    const raw     = paperCost + printCost + setupCost + plateCost + lamCost + addonCost + cutFee + chemiseCost;
    const disc    = qtyDisc(quantity, pr.qty_discounts);
    const discAmt = raw * disc;
    const selling = applyMargin(raw - discAmt, pr.profit_margin);

    // Design service surcharge — flat (tier) or base+per-page (multipage). Not margin/discount subject.
    const _designEntry = _getComposition(curProd).find(e => (typeof e === 'string' ? e : e.type_id) === 'design-file');
    const _designModel = _designEntry?.config?.design_model || 'tier';
    const _designTiers = _designEntry?.config?.tiers
      || (db.contact?.design_tiers)
      || [{ id:'basic', price:200 }, { id:'pro', price:400 }, { id:'premium', price:800 }];
    let designCost = 0;
    if (sel.designOption === 'service' && sel.designTier) {
      const dt = _designTiers.find(t => t.id === sel.designTier);
      if (dt) {
        if (_designModel === 'multipage') {
          const pages = sel.designPages || 1;
          designCost = (dt.price_base || 0) + (dt.price_per_page || 0) * pages;
        } else {
          designCost = dt.price || 0;
        }
      }
    }

    return {
      baseTotal: selling + designCost, perUnit: (selling + designCost) / quantity,
      paperCost, printCost, setupCost, plateCost, colorCount, lamCost, addonCost, addonLines: lines, cutFee, chemiseCost,
      raw, discAmt, disc, profit: selling - (raw - discAmt), designCost,
      sheets, unitsPerSheet: fit.n, fit, pObj: pObj || envFmt, lamF,
      isEnv, offEligible, isOffset: useOffset,
      envFmt, envType, envColors,
    };
  }

  /* ── Catalogue pricer ── */
  function _priceCatalogue(sel, db) {
    const { sizeObj, paper, paperCover, pages, binding, lamCover = 'none', lamInterior = 'none', quantity } = sel;
    if (!sizeObj || !paper || !paperCover || !pages || !binding || !quantity) return null;
    if (sizeObj.id === 'custom' && (!sizeObj.w || !sizeObj.h)) return null;

    const pr      = db.pricing;
    const pObj    = db.paper_stocks.find(p => p.id === paper);      if (!pObj)    return null;
    const covObj  = db.paper_stocks.find(p => p.id === paperCover); if (!covObj)  return null;
    const bindObj = (db.binding_options || []).find(b => b.id === binding); if (!bindObj) return null;
    const lamCovF = db.finishes.find(f => f.id === lamCover)    || { id: 'none', cost_ps: 0 };
    const lamIntF = db.finishes.find(f => f.id === lamInterior) || { id: 'none', cost_ps: 0 };

    const w = sizeObj.w || 148, h = sizeObj.h || 210;
    const pps      = sizeObj.pps || 4;
    const intSheets = Math.ceil(pages / pps);
    const intTotal  = intSheets * quantity;
    const covFit    = sheetFit(w * 2, h, db.sheet);
    const covTotal  = Math.ceil(quantity / Math.max(covFit.n, 1));

    const intPaper = intTotal * pObj.cost_per_sheet;
    const covPaper = covTotal * covObj.cost_per_sheet;
    const intPrint = intTotal * pr.print_double;
    const covPrint = covTotal * pr.print_double;
    const intLam   = lamIntF.cost_ps ? intTotal * lamIntF.cost_ps : 0;
    const covLam   = lamCovF.cost_ps ? covTotal * lamCovF.cost_ps : 0;
    const bindCost = bindObj.cost_flat + bindObj.cost_per_copy * quantity;
    const cutFee   = pr.cutting_fee;
    const raw      = intPaper + covPaper + intPrint + covPrint + intLam + covLam + bindCost + cutFee;
    const disc     = qtyDisc(quantity, pr.qty_discounts);
    const discAmt  = raw * disc;
    const selling  = applyMargin(raw - discAmt, pr.profit_margin);
    const fit      = sheetFit(w, h, db.sheet);

    return {
      baseTotal: selling, perUnit: selling / quantity,
      intPaper, covPaper, intPrint, covPrint, intLam, covLam, bindCost, cutFee,
      addonLines: [], addonCost: 0,
      raw, discAmt, disc, profit: selling - (raw - discAmt),
      intSheets, intTotal, covTotal, pages, unitsPerSheet: fit.n, fit,
      pObj, covObj, lamCovF, lamIntF, bindObj,
    };
  }

  /* ── Grand format pricer ── */
  function _priceGF(sel, db) {
    const { gfMaterial, gfW, gfH, gfFinishes = [], quantity } = sel;
    if (!gfMaterial || !gfW || !gfH || !quantity) return null;

    const mat = (curProd.gf_materials || []).find(m => m.id === gfMaterial); if (!mat) return null;

    const area    = (parseFloat(gfW) / 100) * (parseFloat(gfH) / 100);
    const matCost = area * mat.cost_per_sqm * quantity;
    let finCost   = 0;
    const finLines = gfFinishes.map(fid => {
      const fo = (db.gf_finishes || []).find(f => f.id === fid); if (!fo) return null;
      const c  = fo.cost_flat
        ? fo.cost_flat * quantity
        : (fo.cost_per_sqm ? fo.cost_per_sqm * area * quantity : 0);
      finCost += c;
      return { label: fo.label, cost: c };
    }).filter(Boolean);

    const raw     = matCost + finCost;
    const selling = applyMargin(raw, db.pricing.profit_margin);

    return {
      baseTotal: selling, perUnit: selling / quantity,
      matCost, finCost, finLines, raw, discAmt: 0, disc: 0, profit: selling - raw,
      addonLines: [], addonCost: 0, cutFee: 0, sheets: quantity, unitsPerSheet: 1,
      fit: { cols: 1, rows: 1, n: 1, rotated: false }, mat, lamF: { id: 'none', cost_ps: 0 },
    };
  }

  /* ── Roll-up pricer ── */
  function _priceRollup(sel, db) {
    const { sizeObj, withSupport, quantity } = sel;
    if (!sizeObj || !quantity) return null;

    const printCost   = sizeObj.cost_base
      ? sizeObj.cost_base * quantity
      : (sizeObj.w / 100) * (sizeObj.h / 100) * 40 * quantity;
    const supportCost = withSupport ? (curProd.rollup_support_cost || 350) * quantity : 0;
    const raw         = printCost + supportCost;
    const selling     = applyMargin(raw, db.pricing.profit_margin);

    return {
      baseTotal: selling, perUnit: selling / quantity,
      printCost, supportCost, raw, discAmt: 0, disc: 0, profit: selling - raw,
      addonLines: [], addonCost: 0, cutFee: 0, sheets: quantity, unitsPerSheet: 1,
      fit: sheetFit(sizeObj.w, sizeObj.h, db.sheet), sizeObj, lamF: { id: 'none', cost_ps: 0 },
    };
  }

  /* ── Pancarte (rigid support) pricer — area-based cost in m² ── */
  function _pricePancarte(sel, db) {
    const { sizeObj, pancarteMat, quantity } = sel;
    if (!sizeObj || !quantity) return null;
    if (sizeObj.id === 'custom' && (!sizeObj.w || !sizeObj.h)) return null;

    const mats = curProd.pancarte_materials || [];
    const mat  = mats.find(m => m.id === (pancarteMat || mats[0]?.id)); if (!mat) return null;
    const area = (sizeObj.w / 1000) * (sizeObj.h / 1000); // mm² → m²
    const raw  = area * mat.cost_per_sqm * quantity;
    const selling = applyMargin(raw, db.pricing.profit_margin);

    return {
      baseTotal: selling, perUnit: selling / quantity,
      matCost: raw, raw, discAmt: 0, disc: 0, profit: selling - raw,
      addonLines: [], addonCost: 0, cutFee: 0, sheets: quantity, unitsPerSheet: 1,
      fit: { cols: 1, rows: 1, n: 1, rotated: false }, mat,
      lamF: { id: 'none', cost_ps: 0 }, isPancarte: true,
    };
  }

  /* ── Conception pricer ── */
  function _priceConception(sel) {
    const { concType, concPages, concFaces, customPrice } = sel;
    if (!concType) return null;

    // Logo is a special flat-rate type
    if (concType === 'logo') {
      const base = (curProd.logo_price > 0) ? curProd.logo_price : 1200;
      const raw  = customPrice > 0 ? customPrice : base;
      return _concResult(raw, { id: 'logo', label: 'Design Logo' }, customPrice > 0);
    }

    const ct = (curProd.conception_types || []).find(x => x.id === concType); if (!ct) return null;
    if (customPrice > 0) return _concResult(customPrice, ct, true);

    let raw = 0;
    if      (ct.price)                           raw = ct.price;
    else if (ct.price_base && ct.price_per_page) { if (!concPages || concPages < 1) return null; raw = ct.price_base + ct.price_per_page * concPages; }
    else if (ct.price_per_face)                  { if (!concFaces || concFaces < 1) return null; raw = ct.price_per_face * concFaces; }

    return raw ? _concResult(raw, ct, false) : null;
  }

  /* ── Conception result builder — ct is always an object at all call sites ── */
  function _concResult(total, ct, isCustom) {
    return {
      baseTotal: total, perUnit: total, raw: total,
      discAmt: 0, disc: 0, profit: 0,
      addonLines: [], addonCost: 0, cutFee: 0, sheets: 0, unitsPerSheet: 1,
      fit: { cols: 1, rows: 1, n: 1, rotated: false }, lamF: { id: 'none', cost_ps: 0 },
      concType: ct,
      isCustomPrice: isCustom,
    };
  }

  /* ── Gadget pricer — (unit_price + print_cost) × quantity + margin ── */
  function _priceGadget(sel, db) {
    const { quantity } = sel;
    if (!quantity || !curProd) return null;
    const uprice  = curProd.unit_price  || 0;
    const prcost  = curProd.print_cost  || 0;
    const total   = uprice + prcost;
    if (!total) return null;
    const pr      = db.pricing;
    const raw     = total * quantity;
    const disc    = qtyDisc(quantity, pr.qty_discounts);
    const discAmt = raw * disc;
    const selling = applyMargin(raw - discAmt, pr.profit_margin);

    return {
      baseTotal: selling, perUnit: selling / quantity,
      raw, discAmt, disc, profit: selling - (raw - discAmt),
      unitPrice: uprice, printCostPerUnit: prcost, addonLines: [], addonCost: 0, cutFee: 0,
      sheets: quantity, unitsPerSheet: 1, fit: { cols: 1, rows: 1, n: 1, rotated: false },
      lamF: { id: 'none', cost_ps: 0 }, isGadget: true,
    };
  }

  /* ── Carnet NCR pricer ──────────────────────────────────────
     Total NCR sets     = carnetPages × quantity  (1 set = all souches of 1 feuillet)
     Total print sheets = carnetPages × souches × qty  (each layer printed separately)
     Press sheets       = ceil(total_print_sheets / fit.n)
     ─────────────────────────────────────────────────────────── */
  function _priceCarnet(sel, db) {
    const { sizeObj, carnetPages, carnetSouches, quantity } = sel;
    if (!sizeObj || !carnetPages || !carnetSouches || !quantity) return null;
    if (sizeObj.id === 'custom' && (!sizeObj.w || !sizeObj.h)) return null;

    const cp  = curProd.carnet_pricing || {};
    const off = db.offset || {};
    const pr  = db.pricing;

    // NCR paper — cost keyed by number of souches
    const ncrCostPerSet    = (cp.ncr_cost_per_set || {})[String(carnetSouches)] || 0.5;
    const totalSets        = carnetPages * quantity;
    const ncrCost          = totalSets * ncrCostPerSet;

    // Offset press sheets
    const totalPrintSheets = carnetPages * carnetSouches * quantity;
    const fit              = sheetFit(sizeObj.w, sizeObj.h, db.sheet);
    const pressSheets      = Math.ceil(totalPrintSheets / fit.n);
    const printCost        = pressSheets * (off.print_single ?? pr.print_single);
    const setupCost        = off.setup_cost || 0;
    const colorCount       = sel.carnetColors || 4;
    const plateCost        = colorCount * (off.cost_per_plate || 0);

    // Optional cover — same format/dimensions as body, so reuse fit
    let coverCost = 0, covPressSheets = 0;
    if (sel.carnetCover) {
      const covPaper = cp.cover_paper_id
        ? db.paper_stocks.find(p => p.id === cp.cover_paper_id)
        : null;
      // FIX: was re-computing sheetFit with identical args — reuse fit
      covPressSheets     = Math.ceil(quantity / Math.max(fit.n, 1));
      const covPaperCost = covPaper ? covPressSheets * covPaper.cost_per_sheet : 0;
      const covPrintCost = covPressSheets * (cp.cover_print_cost_per_sheet ?? pr.print_single);
      coverCost = covPaperCost + covPrintCost;
    }

    const staplingCost = (cp.stapling_cost_per_carnet    || 0) * quantity; // mandatory
    const numeroCost   = sel.carnetNumero ? (cp.numbering_cost_per_carnet    || 0) * quantity : 0;
    const perfoCost    = sel.carnetPerfo  ? (cp.perforation_cost_per_carnet  || 0) * quantity : 0;

    const raw     = ncrCost + printCost + setupCost + plateCost + coverCost + staplingCost + numeroCost + perfoCost;
    const disc    = qtyDisc(quantity, pr.qty_discounts);
    const discAmt = raw * disc;
    const selling = applyMargin(raw - discAmt, pr.profit_margin);

    return {
      baseTotal: selling, perUnit: selling / quantity,
      ncrCost, printCost, setupCost, plateCost, coverCost, staplingCost, numeroCost, perfoCost,
      raw, discAmt, disc, profit: selling - (raw - discAmt),
      pressSheets, totalPrintSheets, totalSets, fit,
      carnetPages, carnetSouches, colorCount,
      isCarnet: true,
    };
  }

  /* ── Cart grand total (subtotal + turnaround surcharge + delivery) ── */
  function cartTotal(items, opts, pr, deliveryCities) {
    const sub    = items.reduce((s, i) => s + i.baseTotal, 0);
    const sur    = (pr.turnaround_sur || {})[opts.turnaround] || 0;
    const surAmt = sub * sur;
    let del = 0;
    if (opts.deliveryCityId) {
      // Exact city fee chosen by user
      const city = (deliveryCities || []).find(c => c.id === opts.deliveryCityId);
      del = city ? (city.fee || 0) : 0;
    } else if (opts.delivery) {
      // Toggle ON but no city chosen yet — show minimum fee as estimate
      const fees = (deliveryCities || []).map(c => c.fee).filter(Boolean);
      del = fees.length ? Math.min(...fees) : (pr.delivery_fee || 0);
    }
    return { sub, surAmt, del, grand: sub + surAmt + del };
  }

  return { sheetFit, price, cartTotal };
})();
