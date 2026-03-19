'use strict';

const UI = (() => {

  /* ── View switcher ── */
  const VIEWS = ['vDB', 'vEmpty', 'vDash', 'vCfg', 'vConfirm'];
  function show(id) {
    VIEWS.forEach(v => {
      const el = $(v); if (!el) return;
      el.style.display = v === id ? 'flex' : 'none';
      if (v === id && v === 'vCfg') el.style.flexDirection = 'column';
    });
  }

  /* ── Sidebar ── */
  let _sbTabs = []; // [{h, l}] for one-open-at-a-time accordion

  // Icon map for well-known conception type IDs
  const CONC_ICON_MAP = {
    'logo':'pen-tool', 'carte':'credit-card', 'charte':'layers',
    'catalogue-conc':'book', 'catalogue':'book', 'mockup':'image',
    'flyer':'layout', 'affiche':'image', 'autre':'file-text',
  };

  function _sbItem(id, label, icon, sub, onClick) {
    const el  = document.createElement('div');
    el.className = 'sb-item sb-item-conc';
    el.id        = 'sb-' + id;
    const ico    = IC[icon] || IC['pen-tool'];
    el.innerHTML = `<div class="sb-ico">${ico}</div>
      <div class="sb-lbl-wrap">
        <span class="sb-lbl">${label}</span>
        ${sub ? `<span class="sb-sub">${sub}</span>` : ''}
      </div>`;
    el.onclick = onClick;
    return el;
  }

  function buildSidebar() {
    const sb   = $('sidebar');
    const foot = $('sbFoot');
    sb.querySelectorAll('.sb-sec').forEach(e => e.remove());
    _sbTabs = [];

    const groups = (DB.sidebar_groups || [{ id:'all', label:'Produits', products: DB.products.map(p => p.id) }])
      .filter(grp => grp.id !== 'signalétique' && grp.id !== 'signaletique');

    const _renderedPids = new Set(); // prevent duplicate DOM nodes when a product appears in multiple groups

    groups.forEach(grp => {
      const sec  = document.createElement('div'); sec.className = 'sb-sec';
      const hdr  = document.createElement('div'); hdr.className = 'sb-grp';
      const list = document.createElement('div'); list.className = 'sb-list';

      hdr.innerHTML = `<span class="sb-grp-lbl">${grp.label}</span><span class="sb-chev">${IC['chev-r']}</span>`;
      hdr.onclick = () => {
        const isOpen = hdr.classList.contains('open');
        _sbTabs.forEach(({ h, l }) => { h.classList.remove('open'); l.classList.remove('open'); });
        if (!isOpen) { hdr.classList.add('open'); list.classList.add('open'); }
      };

      grp.products.forEach(pid => {
        const p = DB.products.find(x => x.id === pid); if (!p) return;
        if (_renderedPids.has(pid)) return;
        _renderedPids.add(pid);

        if (p.product_type === 'conception') {
          // All services come from DB — no hardcoded logo
          (p.conception_types || []).forEach(ct => {
            const icon  = ct.icon || CONC_ICON_MAP[ct.id] || 'pen-tool';
            const model = ct.price_model
              || (ct.packages?.length ? 'packages'
                : ct.price_base != null ? 'per_layout_page'
                : ct.price_per_face != null ? 'per_face' : 'flat');
            let sub = '';
            if (model === 'packages') {
              const prices = (ct.packages || []).map(pk => pk.price).filter(Boolean);
              if (prices.length) sub = 'Dès ' + fmt(Math.min(...prices)) + ' DH';
            } else if (model === 'per_face') {
              sub = fmt(ct.price_per_face || 0) + ' DH/face';
            } else if (model === 'per_layout_page') {
              const base = ct.price_per_layout || ct.price_base || 0;
              sub = base ? 'Dès ' + fmt(base) + ' DH' : '';
            } else {
              sub = ct.price ? fmt(ct.price) + ' DH' : '';
            }
            list.appendChild(_sbItem('conc-' + ct.id, ct.label, icon, sub, () => loadConception(ct.id)));
          });
        } else {
          const el  = document.createElement('div');
          el.className = 'sb-item';
          el.id        = 'sb-' + p.id;
          el.innerHTML = `<div class="sb-ico">${IC[p.icon] || IC.layout}</div><span class="sb-lbl">${p.name}</span>`;
          el.onclick   = () => loadProduct(p.id);
          list.appendChild(el);
        }
      });

      _sbTabs.push({ h: hdr, l: list });
      sec.appendChild(hdr);
      sec.appendChild(list);
      sb.insertBefore(sec, foot);
    });

    // Open first group by default
    if (_sbTabs.length) { _sbTabs[0].h.classList.add('open'); _sbTabs[0].l.classList.add('open'); }
    if (ROLE === 'provider' && $('adminBtn'))  $('adminBtn').style.display  = 'flex';
    if (ROLE === 'provider' && $('sbHomeBtn')) $('sbHomeBtn').style.display = 'flex';
  }

  // No-op stub — kept so external callers don't break
  function _refreshGroupActive() {}

  /* ── Product header ── */
  function renderProductHeader() {
    const isCatAdmin = typeof ADMIN !== 'undefined' && ADMIN._catalogueMode;
    const backBtn = isCatAdmin
      ? `<button class="adm-cat-back-btn" onclick="ADMIN.openCatSheet()">
           <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="13" height="13"><polyline points="15 18 9 12 15 6"/></svg>
           Catalogue
         </button>`
      : '';
    $('cfgHdr').innerHTML = `
      ${backBtn}
      <div class="cfg-hdr-ico">${IC[curProd.icon] || IC.layout}</div>
      <div>
        <div class="cfg-hdr-title">${curProd.name}</div>
        <div class="cfg-hdr-sub">${editId ? 'Modification en cours' : 'Configurez vos spécifications'}</div>
      </div>`;
  }

  /* ── Form render ── */
  function renderForm() {
    $('cfgScroll').innerHTML =
      _getComposition(curProd).map(entry => {
        const tid = typeof entry === 'string' ? entry : entry.type_id;
        return SECTIONS[tid]?.html(curProd, curSel, DB, entry) || '';
      }).join('');
  }

  /* ── Footer / price panel ── */
  function renderFooter() {
    const footer = $('cfgFooter');
    const res    = CALC.price(curSel, DB);
    const isEdit = !!editId;
    const ctaLbl = isEdit ? 'Mettre à jour' : 'Ajouter au panier';
    const ctaFn  = isEdit
      ? `CART.update(${editId},CALC.price(curSel,DB))`
      : 'CART.add(CALC.price(curSel,DB))';

    if (!res) {
      footer.innerHTML = `
        <div class="q-hint">Complétez toutes les options pour voir le tarif</div>
        <div class="q-row">
          <div class="q-price"><div class="q-lbl">Total HT</div><div class="q-total">— <span class="cur">DH</span></div></div>
          <button class="btn btn-p" disabled>${IC.cart} ${ctaLbl}</button>
        </div>`;
      return;
    }

    if (ROLE === 'provider') {
      const isCatMode = typeof ADMIN !== 'undefined' && ADMIN._catalogueMode;
      const open      = isCatMode ? true : detailOpen;
      const toggleBtn = isCatMode ? '' : `
        <button class="btn-ghost${open ? ' open' : ''}" id="dtog" onclick="UI.toggleDetail()">
          ${open ? 'Masquer' : 'Voir le détail'} ${IC['chev-d']}
        </button>`;
      footer.innerHTML = `
        <div class="q-meta">
          <div class="q-lbl">${isEdit ? 'Nouveau sous-total' : 'Total HT estimé'}</div>
          ${toggleBtn}
        </div>
        <div class="dp${open ? ' open' : ''}" id="dp">
          <div class="di"><div class="di-grid">
            <div class="di-left">${_detailLeft(res)}</div>
            <div class="di-right">${_detailRows(res)}</div>
          </div></div>
        </div>
        <div class="q-row">
          <div class="q-price">
            <div class="q-total">${fmt(res.baseTotal)} <span class="cur">DH</span></div>
            <div class="q-unit">${fmt(res.perUnit)} <strong>DH / unité</strong></div>
          </div>
          <button class="btn btn-p" onclick="${ctaFn}">${IC.cart} ${ctaLbl}</button>
        </div>`;
    } else {
      /* CLIENT — price + add-to-cart only, no cost breakdown */
      footer.innerHTML = `
        <div class="q-row">
          <div class="q-price">
            <div class="q-lbl">${isEdit ? 'Nouveau sous-total' : 'Prix estimé'}</div>
            <div class="q-total">${fmt(res.baseTotal)} <span class="cur">DH</span></div>
            <div class="q-unit">${fmt(res.perUnit)} <strong>DH / unité</strong></div>
          </div>
          <button class="btn btn-p" onclick="${ctaFn}">${IC.cart} ${ctaLbl}</button>
        </div>`;
    }
  }

  function _detailRows(res) {
    const type       = curProd?.product_type;
    const isCat      = type === 'catalogue';
    const isGF       = type === 'grand_format';
    const isRU       = type === 'rollup';
    const isConc     = type === 'conception';
    const isGadget   = type === 'gadget';
    const isPancarte = type === 'pancarte';
    const isCarnet   = type === 'carnet';
    const dbl  = curSel.sides === 'double';
    const row  = (k, v, cls = '') => `<div class="sp"><span class="k">${k}</span><span class="v${cls ? ' ' + cls : ''}">${v}</span></div>`;
    const sep  = lbl => `<div class="di-sep">${lbl}</div>`;
    let rows = '';

    if (isCat) {
      rows += sep(`Intérieur (${res.pages} pages)`);
      rows += row(`Papier ${res.pObj.label} × ${res.intTotal} f.`, fmt(res.intPaper) + ' DH');
      rows += row(`Impression R/V × ${res.intTotal} f.`, fmt(res.intPrint) + ' DH');
      if (res.intLam > 0) rows += row(res.lamIntF.label, fmt(res.intLam) + ' DH');
      rows += sep('Couverture');
      rows += row(`Papier ${res.covObj.label} × ${res.covTotal} f.`, fmt(res.covPaper) + ' DH');
      rows += row(`Impression R/V × ${res.covTotal} f.`, fmt(res.covPrint) + ' DH');
      if (res.covLam > 0) rows += row(res.lamCovF.label, fmt(res.covLam) + ' DH');
      rows += sep('Reliure');
      rows += row(res.bindObj.label, fmt(res.bindCost) + ' DH');
      rows += row('Coupe', fmt(res.cutFee) + ' DH');
    } else if (isGF) {
      const area = (parseFloat(curSel.gfW || 0) / 100 * parseFloat(curSel.gfH || 0) / 100).toFixed(2);
      rows += row(`Matière — ${res.mat?.label}`, fmt(res.matCost) + ' DH');
      rows += row(`Surface ${area} m² × ${fmtN(curSel.quantity)} ex`, '');
      res.finLines?.forEach(l => { rows += row(l.label, fmt(l.cost) + ' DH'); });
    } else if (isRU) {
      rows += row(`Impression ${curSel.sizeObj?.label}`, fmt(res.printCost) + ' DH');
      if (res.supportCost > 0) rows += row(`Support ${curProd.xbanner ? 'X-Banner' : 'aluminium'}`, fmt(res.supportCost) + ' DH');
    } else if (isConc) {
      const pkgLabel = res.concPackage ? ` — ${res.concPackage.label}` : '';
      rows += row(`${res.concType?.label}${pkgLabel}`, fmt(res.raw) + ' DH');
      // Show package includes as bullet list
      if (res.concPackage?.includes?.length) {
        rows += `<div class="sp" style="flex-direction:column;align-items:flex-start;gap:2px;padding:.15rem 0">
          ${res.concPackage.includes.map(inc => `<span style="font-size:.6rem;color:var(--t2)">· ${inc}</span>`).join('')}
        </div>`;
      }
      if (res.isCustomPrice) rows += `<div class="sp"><span class="k" style="font-style:italic;color:var(--pu)">Prix personnalisé</span><span class="v" style="color:var(--pu)">✓</span></div>`;
      if (curSel.concNote)   rows += `<div class="sp" style="flex-direction:column;align-items:flex-start;gap:2px"><span class="k">Brief</span><span style="font-size:.61rem;color:var(--t2);font-style:italic">${curSel.concNote}</span></div>`;
      rows += `<div class="hr"></div>${row('Total', fmt(res.baseTotal) + ' DH', 'bl')}`;
    } else if (isGadget) {
      rows += row('Prix unitaire', fmt(res.unitPrice) + ' DH');
      rows += row('Quantité', fmtN(curSel.quantity) + ' unités');
    } else if (isPancarte) {
      const w = curSel.sizeObj?.w, h = curSel.sizeObj?.h;
      const area = w && h ? ((w / 1000) * (h / 1000)).toFixed(4) : '—';
      rows += row(`Support — ${res.mat?.label}`, `${res.mat?.cost_per_sqm} DH/m²`);
      rows += row(`Surface ${area} m² × ${fmtN(curSel.quantity)} ex`, fmt(res.matCost) + ' DH');
    } else if (isCarnet) {
      const SOUCHE_COLORS = ['Blanc','Jaune','Rose','Vert','Bleu'];
      rows += sep(`NCR — ${res.carnetPages} feuillets × ${res.carnetSouches} souches`);
      rows += row(`Papier NCR (${SOUCHE_COLORS.slice(0, res.carnetSouches).join(' + ')})`, fmt(res.ncrCost) + ' DH');
      rows += row(`${res.totalPrintSheets} feuilles → ${res.pressSheets} f. presse`, '');
      rows += row(`Impression offset × ${res.pressSheets} f.`, fmt(res.printCost) + ' DH');
      if (res.setupCost > 0) rows += row('Calage offset', fmt(res.setupCost) + ' DH');
      if (res.plateCost > 0) rows += row(`Plaques offset × ${res.colorCount} couleurs`, fmt(res.plateCost) + ' DH');
      rows += sep('Finition');
      rows += row('Agrafage', fmt(res.staplingCost) + ' DH');
      if (res.coverCost  > 0) rows += row('Couverture imprimée', fmt(res.coverCost) + ' DH');
      if (res.numeroCost > 0) rows += row('Numérotation', fmt(res.numeroCost) + ' DH');
      if (res.perfoCost  > 0) rows += row('Perforage', fmt(res.perfoCost) + ' DH');
    } else {
      // Standard / envelope
      const techLabel = res.isOffset ? 'Offset' : (dbl ? 'R/V' : 'Recto');
      rows += row(`Papier ${res.pObj.label} × ${res.sheets} f.`, fmt(res.paperCost) + ' DH');
      rows += row(`Impression ${techLabel} × ${res.sheets} f.`, fmt(res.printCost) + ' DH');
      if (res.isOffset && res.setupCost > 0) rows += row('Calage offset', fmt(res.setupCost) + ' DH');
      if (res.isOffset && res.plateCost > 0) rows += row(`Plaques × ${res.colorCount} couleurs`, fmt(res.plateCost) + ' DH');
      if (res.lamCost > 0) rows += row(`${res.lamF.label}${dbl ? ' × 2 faces' : ''}`, fmt(res.lamCost) + ' DH');
      res.addonLines.filter(l => l.cost > 0).forEach(l => {
        let det = '';
        if      (l.model === 'setup_sheet') det = ` — film + ${res.sheets}f × ${l.faces === 1 ? '1 face' : '2 faces'}`;
        else if (l.model === 'per_sheet')   det = ` — ${res.sheets} feuilles`;
        else if (l.model === 'per_unit')    det = ` — ${fmtN(curSel.quantity)} unités`;
        rows += row(l.label + det, fmt(l.cost) + ' DH');
      });
      if (curProd?.id !== 'enveloppe') rows += row('Coupe + conditionnement', fmt(res.cutFee) + ' DH');
      if (res.chemiseCost > 0) {
        const opts = [curSel.chemiseColle ? 'Rabat collé' : '', curSel.chemiseImprime ? 'Rabat imprimé' : ''].filter(Boolean).join(' + ');
        rows += row(opts, fmt(res.chemiseCost) + ' DH');
      }
      if (curProd?.id === 'sac-shopping' && curSel.sacSoufflet > 0 && curSel.sizeObj?.w) {
        const openW = curSel.sizeObj.w + curSel.sacSoufflet * 2;
        rows += `<div class="sp" style="font-size:.63rem;color:var(--bl);font-style:italic"><span>Format ouvert</span><span>${openW}×${curSel.sizeObj.h} mm</span></div>`;
      }
    }

    if (!isConc && !isGadget && !isPancarte) {
      if (res.discAmt > 0) rows += `<div class="hr"></div>${row(`Remise (${Math.round(res.disc * 100)}%)`, '−' + fmt(res.discAmt) + ' DH', 'hi')}`;
      const marginPct = DB.pricing?.profit_margin > 0 ? Math.round(DB.pricing.profit_margin * 100) : '—';
      rows += `<div class="hr"></div>${row(`Marge (${marginPct}%)`, '+' + fmt(res.profit) + ' DH', 'hi')}`;
      rows += `<div class="sp" style="margin-top:.08rem"><span style="font-weight:600">Sous-total</span><span class="v bl">${fmt(res.baseTotal)} DH</span></div>`;
      rows += `<div class="sp" style="margin-top:.02rem"><span style="font-size:.63rem;color:var(--t3)">Délai &amp; livraison dans le panier</span></div>`;
    }
    return rows;
  }

  function _detailLeft(res) {
    const type       = curProd?.product_type;
    const isGadget   = type === 'gadget';
    const isPancarte = type === 'pancarte';
    const isCarnet   = type === 'carnet';
    const isCat      = type === 'catalogue';
    const isGF       = type === 'grand_format';
    const isRU       = type === 'rollup';
    const isConc     = type === 'conception';
    const sh         = DB.sheet;
    const iconBox = (icon, bg = 'var(--s2)', color = '') =>
      `<div style="width:98px;height:62px;background:${bg};${color ? '' : 'border:1.5px solid var(--bd);'}border-radius:5px;display:flex;align-items:center;justify-content:center${color ? ';color:' + color : ''}">${icon}</div>`;
    const legend = (bold, line2) =>
      `<div class="di-legend"><b>${bold}</b>${line2}</div>`;

    if (isCat) {
      const w = curSel.sizeObj?.w || 148, h = curSel.sizeObj?.h || 210;
      const cf  = CALC.sheetFit(w, h, sh);
      const ppp = res.pages > 0 ? fmt(res.baseTotal / res.pages) : '—';
      return sheetSVG(cf, w, h, sh) + legend(`${cf.n}×/feuille`, `${cf.cols}×${cf.rows}<br>${res.intTotal + res.covTotal} f. · ${ppp} DH/p.`);
    }
    if (isGF)   return iconBox(IC.image)  + legend(`${curSel.gfW || '—'}×${curSel.gfH || '—'} cm`, `Grand format<br>${fmtN(curSel.quantity || 0)} ex`);
    if (isRU)   return iconBox(IC.scroll) + legend(curSel.sizeObj?.label || '—', `${curProd.xbanner ? 'X-Banner' : 'Roll-up'}<br>${fmtN(curSel.quantity || 0)} ex`);
    if (isConc) {
      const concIcon = IC[res.concType?.icon || 'pen-tool'] || IC['pen-tool'];
      const concSub  = res.concPackage ? res.concPackage.label : (res.concType?.label || '');
      return iconBox(`<span style="transform:scale(.5);display:flex">${concIcon}</span>`, 'var(--pu-lt)', 'var(--pu)')
        + legend(res.concType?.label || 'Conception', concSub);
    }
    if (isGadget) {
      const gIco = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="width:24px;height:24px"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`;
      return iconBox(gIco, '#fdf4ff', '#a855f7') + legend(fmtN(curSel.quantity || 0) + ' unités', `${fmt(res.unitPrice || 0)} DH/u`);
    }
    if (isPancarte) {
      const w = curSel.sizeObj?.w, h = curSel.sizeObj?.h;
      const area = w && h ? ((w / 1000) * (h / 1000)).toFixed(3) : '—';
      return iconBox(IC.layout || '', '#fff7ed', '#f97316') + legend(curSel.sizeObj?.label || '—', `${area} m² · ${res.mat?.label || ''}`);
    }
    if (isCarnet) {
      const carnetSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="width:26px;height:26px"><path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/><line x1="12" y1="8" x2="16" y2="8"/><line x1="12" y1="12" x2="16" y2="12"/></svg>`;
      const n = curSel.carnetSouches || 2;
      return iconBox(carnetSvg, '#f0fdf4', '#16a34a')
        + legend(`${fmtN(curSel.quantity || 0)} carnets × ${n}s`, `${curSel.carnetPages || 0} f. · ${fmtN(res.totalPrintSheets || 0)} imp.`);
    }
    if (curSel.sizeObj?.w && curSel.sizeObj?.h) {
      if (curProd?.id === 'enveloppe') {
        const envSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="width:28px;height:28px;color:var(--bl)"><rect x="2" y="4" width="20" height="16" rx="2"/><polyline points="2,4 12,13 22,4"/></svg>`;
        return iconBox(envSvg, 'var(--bl-lt)') + legend(`${fmtN(res.sheets)} env.`, `Impression individuelle<br>${res.pObj?.label || ''}`);
      }
      const foldMap = { '2volets':2, '3volets':3, '4volets':4 };
      const nFolds  = curSel.fold ? foldMap[curSel.fold] || 1 : 1;
      const svg     = sheetSVG(res.fit, curSel.sizeObj.w, curSel.sizeObj.h, sh, nFolds > 1 ? { folds: nFolds } : {});
      const grid    = `${res.fit.cols}×${res.fit.rows}${res.fit.rotated ? ' ↻' : ''}`;
      return svg + legend(`${res.unitsPerSheet}×/feuille`, `${grid}<br>${res.sheets} feuilles`);
    }
    return '';
  }

  function toggleDetail() {
    detailOpen = !detailOpen;
    $('dp')?.classList.toggle('open', detailOpen);
    const b = $('dtog');
    if (b) { b.classList.toggle('open', detailOpen); b.innerHTML = `${detailOpen ? 'Masquer' : 'Voir le détail'} ${IC['chev-d']}`; }
  }

  /* ── Edit / cancel ── */
  function cancelEdit() {
    editId = null;
    $('editBanner').classList.remove('on');
    const sub = $('cfgHdr')?.querySelector('.cfg-hdr-sub');
    if (sub) sub.textContent = 'Configurez vos spécifications';
    renderFooter();
  }

  /* ── Input handlers ── */
  function customSizeMM() {
    const w = parseFloat($('cW')?.value), h = parseFloat($('cH')?.value);
    if (w > 0 && h > 0) { curSel.sizeObj = { id:'custom', label:'Sur mesure', dims:`${w}×${h} mm`, w, h }; renderFooter(); }
  }
  function gfDims() {
    curSel.gfW = $('gfW')?.value;
    curSel.gfH = $('gfH')?.value;
    renderForm(); renderFooter();
  }
  function gfFinish(id) {
    if (!curSel.gfFinishes) curSel.gfFinishes = [];
    const i = curSel.gfFinishes.indexOf(id);
    if (i >= 0) curSel.gfFinishes.splice(i, 1); else curSel.gfFinishes.push(id);
    renderForm(); renderFooter();
  }
  function qty(v) {
    curSel.quantity  = v;
    curSel.customQty = false;
    curSel.useOffset = false; // reset offset toggle; pill reappears if still eligible
    renderForm(); renderFooter();
  }
  function qtyCustomOpen() { curSel.customQty = true; renderForm(); renderFooter(); setTimeout(() => $('qtyInp')?.focus(), 0); }
  function qtySelect(v) {
    if (!v) return;
    if (v === 'custom') { curSel.customQty = true; renderForm(); renderFooter(); setTimeout(() => $('qtyInp')?.focus(), 0); }
    else if (v.startsWith('qty:')) { curSel.quantity = +v.slice(4); curSel.customQty = false; renderForm(); renderFooter(); }
  }
  function qtyCustom(v) {
    const n = parseInt(v);
    if (n >= 1) { curSel.quantity = n; curSel.customQty = true; renderFooter(); }
  }
  function catPages(n) { curSel.pages = n; curSel.customPages = false; renderForm(); renderFooter(); }
  function catPagesSelect(v) {
    if (!v) return;
    if (v === 'custom') { curSel.customPages = true; renderForm(); setTimeout(() => $('catPagesWrap')?.querySelector('input')?.focus(), 0); return; }
    if (v.startsWith('pg:')) { curSel.pages = +v.slice(3); curSel.customPages = false; renderForm(); renderFooter(); }
  }
  // FIX: was setting curSel.customQty instead of curSel.customPages — caused custom-pages input to never collapse
  function catPagesCustom(v) {
    const n = parseInt(v);
    if (n >= 4) { curSel.pages = n; curSel.customPages = true; renderFooter(); }
  }
  function addonFaces(id, n) {
    if (!curSel.addonFaces) curSel.addonFaces = {};
    curSel.addonFaces[id] = n;
    renderForm(); renderFooter();
  }
  function toggleFinition()   { curSel.addonOpen        = !curSel.addonOpen;        renderForm(); }
  function toggleSpecPaper()  { curSel.specOpen          = !curSel.specOpen;          renderForm(); }
  function toggleConcCustom() { curSel.customPriceOpen   = !curSel.customPriceOpen;   renderForm(); }
  function toggleNotes()      { $('notesAcc')?.classList.toggle('open'); }
  function expandList(key)    { curSel[key] = true; renderForm(); }
  function toggleOffset() {
    curSel.useOffset = !curSel.useOffset;
    if (curSel.useOffset && !curSel.offsetColors) curSel.offsetColors = 4;
    renderForm(); renderFooter();
  }
  function setOffsetColors(n) { curSel.offsetColors = n; renderForm(); renderFooter(); }

  function toggleMobileMenu() {
    const sb   = $('sidebar');
    const ov   = $('mobSbOverlay');
    const open = sb?.classList.toggle('mob-open');
    ov?.classList.toggle('open', open);
  }

  /* ── Swipe-right to open sidebar (mobile) ── */
  (function _initSwipe() {
    let _tx = 0, _ty = 0, _tracking = false;
    const EDGE  = 28;  // px from left edge to start swipe zone
    const MIN   = 52;  // minimum horizontal distance to trigger
    const MAX_V = 60;  // maximum vertical drift allowed

    document.addEventListener('touchstart', e => {
      const t = e.changedTouches[0];
      if (t.clientX > EDGE) { _tracking = false; return; }
      _tx = t.clientX; _ty = t.clientY; _tracking = true;
    }, { passive: true });

    document.addEventListener('touchend', e => {
      if (!_tracking) return;
      _tracking = false;
      const t  = e.changedTouches[0];
      const dx = t.clientX - _tx;
      const dy = Math.abs(t.clientY - _ty);
      if (dx > MIN && dy < MAX_V) {
        const sb = $('sidebar');
        if (sb && !sb.classList.contains('mob-open')) toggleMobileMenu();
      }
    }, { passive: true });
  })();

  /* ── Dashboard home shortcut ── */
  function showDash() {
    document.querySelectorAll('.sb-item').forEach(el => el.classList.remove('on'));
    _refreshGroupActive();
    $('sbHomeBtn')?.classList.add('on');
    show('vDash');
    if (typeof DASHBOARD !== 'undefined') DASHBOARD.refresh();
    $('sidebar')?.classList.remove('mob-open');
    $('mobSbOverlay')?.classList.remove('open');
  }

  /* ── Landing page helpers ── */
  function openFirstProduct() {
    if (!DB?.products?.length) return;
    const first = DB.products.find(p => p.product_type !== 'conception') || DB.products[0];
    if (!first) return;
    if (first.product_type === 'conception') {
      const ct = (first.conception_types || [])[0];
      ct ? loadConception(ct.id) : loadProduct(first.id);
    } else {
      loadProduct(first.id);
    }
  }

  function openProductByType(typeHint) {
    if (!DB?.products?.length) return;
    const p = DB.products.find(x => x.id === typeHint)
           || DB.products.find(x => x.product_type === typeHint)
           || DB.products.find(x => x.name?.toLowerCase().includes(typeHint))
           || DB.products.find(x => x.id?.toLowerCase().includes(typeHint));
    if (p) {
      if (p.product_type === 'conception') {
        const first = (p.conception_types || [])[0];
        first ? loadConception(first.id) : loadProduct(p.id);
      } else {
        loadProduct(p.id);
      }
    } else {
      openFirstProduct();
    }
  }

  return {
    show, buildSidebar, renderProductHeader, renderForm, renderFooter,
    toggleDetail, cancelEdit, showDash,
    customSizeMM, gfDims, gfFinish,
    qty, qtySelect, qtyCustom, qtyCustomOpen,
    catPages, catPagesSelect, catPagesCustom,
    addonFaces, toggleFinition, toggleSpecPaper, toggleConcCustom, toggleNotes, expandList, toggleOffset, setOffsetColors,
    refreshGroupActive: _refreshGroupActive,
    toggleMobileMenu,
    openFirstProduct, openProductByType,
  };
})();
