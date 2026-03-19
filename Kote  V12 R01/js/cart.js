'use strict';

const CART = (() => {
  let items = [];
  let opts  = { turnaround: 'standard', delivery: false, deliveryCityId: null };
  let _lastCheckoutText = '';

  /* ── Badge update ── */
  function _badge() {
    const n = items.length;
    const el = $('cartBadge');
    el.textContent = n;
    el.classList.toggle('on', n > 0);
    $('cartCount').textContent = n;
  }

  /* ── Build specs summary string from a selection state ── */
  function _specs(s) {
    const parts = [];
    const pObj  = DB.paper_stocks.find(p => p.id === s.paper);
    if (s.sizeObj)    parts.push(s.sizeObj.dims || s.sizeObj.label);
    if (s.fold)       parts.push(s.fold.replace('-', ' '));
    if (pObj)         parts.push(pObj.label);
    if (s.paperCover) { const c = DB.paper_stocks.find(p => p.id === s.paperCover); if (c) parts.push('Couv.' + c.label); }
    if (s.lam && s.lam !== 'none') { const lf = DB.finishes.find(f => f.id === s.lam); if (lf) parts.push(lf.label); }
    if (s.lamCover && s.lamCover !== 'none') { const lf = DB.finishes.find(f => f.id === s.lamCover); if (lf) parts.push(lf.label + ' cov.'); }
    (s.addons || []).forEach(id => { const f = (DB.finishes_addon || []).find(x => x.id === id); if (f) parts.push(f.label); });
    if (s.sides === 'double') parts.push('R/V');
    if (s.pages)      parts.push(s.pages + 'p.');
    if (s.binding)    { const b = (DB.binding_options || []).find(x => x.id === s.binding); if (b) parts.push(b.label); }
    if (s.gfMaterial) { const m = (curProd?.gf_materials || []).find(x => x.id === s.gfMaterial); if (m) parts.push(m.label); }
    if (s.gfW && s.gfH) parts.push(s.gfW + '×' + s.gfH + ' cm');
    if (s.concType) {
      if (s.concType === 'logo') {
        parts.push('Design Logo');
      } else {
        const ct = (curProd?.conception_types || []).find(x => x.id === s.concType); if (ct) parts.push(ct.label);
      }
    }
    if (s.withSupport)    parts.push('avec support');
    if (s.gfFinishes?.length) s.gfFinishes.forEach(id => { const f = (DB.gf_finishes || []).find(x => x.id === id); if (f) parts.push(f.label); });
    if (s.pancarteMat)    { const pm = (curProd?.pancarte_materials || []).find(x => x.id === s.pancarteMat); if (pm) parts.push(pm.label); }
    if (s.chemiseColle)   parts.push('Rabat collé');
    if (s.chemiseImprime) parts.push('Rabat imprimé');
    if (s.sacSoufflet > 0) parts.push('Soufflet ' + s.sacSoufflet + ' mm');
    if (s.carnetPages && s.carnetSouches) {
      parts.push(`${s.carnetPages} f. × ${s.carnetSouches} souches`);
      if (s.carnetNumero) parts.push('Numéroté');
      if (s.carnetPerfo)  parts.push('Perforé');
      if (s.carnetCover)  parts.push('Couv. imprimée');
    }
    if (s.designOption === 'file' && s.designFileName) parts.push('Fichier : ' + s.designFileName);
    if (s.designOption === 'service' && s.designTier) {
      const tierLabel = { basic:'Basic', pro:'Pro', premium:'Premium' }[s.designTier] || s.designTier;
      parts.push('Conception ' + tierLabel);
    }
    return parts.join(' · ');
  }

  /* ── Shared clipboard helper — writes text, falls back to execCommand ──
     onSuccess called in both the async success and the fallback path. */
  function _copy(text, onSuccess) {
    navigator.clipboard.writeText(text).then(onSuccess).catch(() => {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
      onSuccess();
    });
  }

  /* ── Build shared quote payload (used by both checkout paths) ──
     Returns everything both checkout() and checkoutInvoice() need so
     the ~20 duplicated lines don't drift apart. */
  function _buildPayload() {
    const ref  = 'KTE-' + Date.now().toString(36).toUpperCase().slice(-6);
    const { sub, surAmt, del, grand } = CALC.cartTotal(items, opts, DB.pricing, DB.delivery_cities);
    const ta   = DB.turnaround_options.find(t => t.id === opts.turnaround);
    const tva  = Math.round(grand * 0.20 * 100) / 100;
    const ttc  = Math.round((grand + tva) * 100) / 100;
    const d    = new Date().toLocaleDateString('fr-MA', { day:'2-digit', month:'2-digit', year:'numeric' });
    const waPhone = (DB.contact?.whatsapp || '').replace(/\D/g, '');
    const waLines = [`*Devis KOTE — ${ref}*`, `Date : ${d}`, ''];
    items.forEach(i => waLines.push(`• ${fmtN(i.quantity)} × ${i.prodName} — ${fmt(i.baseTotal)} DH`));
    waLines.push('', `*Total TTC : ${fmt(ttc)} DH*`, `Délai : ${ta?.days || ta?.label || ''}`);
    const waUrl = waPhone ? `https://wa.me/${waPhone}?text=${encodeURIComponent(waLines.join('\n'))}` : null;
    const itemsSnap = items.map(i => ({
      prodName: i.prodName, specs: i.specs || '', notes: i.notes || '',
      quantity: i.quantity, perUnit: i.perUnit, baseTotal: i.baseTotal,
      snap: {
        designOption:   i.snap?.designOption   || null,
        designTier:     i.snap?.designTier     || null,
        designFileName: i.snap?.designFileName || null,
        designCost:     i.snap?.designCost     || null,
      },
    }));
    // Snapshot the selected delivery city so it's readable in orders
    const deliveryCity = (DB.delivery_cities || []).find(c => c.id === opts.deliveryCityId) || null;
    return { ref, d, sub, surAmt, del, grand, tva, ttc, ta, waUrl, itemsSnap, deliveryCity };
  }

  /* ── CRUD ── */
  function add(res) {
    if (!res) return;
    items.push({
      id: Date.now(), prodId: curProd.id, prodName: curProd.name, prodIcon: curProd.icon,
      specs: _specs(curSel), notes: curSel.notes || '',
      baseTotal: res.baseTotal, perUnit: res.perUnit, quantity: curSel.quantity,
      snap: { ...JSON.parse(JSON.stringify(curSel)), designCost: res.designCost || 0 },
    });
    _badge();
    // Option A: green button flash + flying dot → badge pop
    const btn = document.querySelector('#cfgFooter .btn-p');
    if (btn && !btn._flashing) {
      btn._flashing = true;
      if (!btn.querySelector('.btn-slot')) btn.innerHTML = `<span class="btn-slot">${btn.innerHTML}</span>`;
      const slot     = btn.querySelector('.btn-slot');
      const origHTML = slot.innerHTML;
      const succ     = document.createElement('span');
      succ.className = 'btn-slot-success';
      succ.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="#1a5c00" stroke-width="2.5" width="13" height="13" stroke-linecap="round"><polyline points="20 6 9 17 4 12"/></svg> Ajouté !`;
      btn.appendChild(succ);
      btn.disabled = true;
      requestAnimationFrame(() => {
        slot.classList.add('slide-out');
        btn.classList.add('success-state');
        setTimeout(() => {
          succ.classList.add('slide-in');
          // Launch flying dot toward the cart badge in the header
          _flyToBadge(btn);
          setTimeout(() => {
            succ.classList.remove('slide-in'); succ.classList.add('slide-out');
            btn.classList.remove('success-state');
            setTimeout(() => {
              slot.innerHTML = origHTML; slot.classList.remove('slide-out');
              succ.remove(); btn.disabled = false; btn._flashing = false;
            }, 300);
          }, 800);
        }, 30);
      });
    }
  }

  let _undoItem = null, _undoIdx = -1, _undoTimer = null;

  function _showUndo(item, idx) {
    _undoItem = item; _undoIdx = idx;
    clearTimeout(_undoTimer);
    document.querySelector('.cart-undo-toast')?.remove();
    const toast = document.createElement('div');
    toast.className = 'cart-undo-toast';
    toast.innerHTML = `<span>${item.prodName} supprimé</span><button onclick="CART.undoRemove()">Annuler</button>`;
    $('cartDrawer').appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('show'));
    _undoTimer = setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 280); _undoItem = null; }, 4000);
  }

  function undoRemove() {
    if (!_undoItem) return;
    clearTimeout(_undoTimer);
    items.splice(_undoIdx, 0, _undoItem);
    _undoItem = null; _undoIdx = -1;
    document.querySelector('.cart-undo-toast')?.remove();
    _badge(); _renderDrawer();
  }

  function remove(id) {
    const idx = items.findIndex(i => i.id === id); if (idx < 0) return;
    const [item] = items.splice(idx, 1);
    _badge(); _renderDrawer(); _showUndo(item, idx);
  }
  function clear()   { items = []; _badge(); _renderDrawer(); }
  function edit(id) {
    const item = items.find(i => i.id === id); if (!item) return;
    editId = id; close(); loadProduct(item.prodId, item.snap);
    $('editBanner').classList.add('on');
  }
  function update(id, res) {
    if (!res) return;
    const idx = items.findIndex(i => i.id === id); if (idx < 0) return;
    items[idx] = { ...items[idx], specs: _specs(curSel), notes: curSel.notes || '',
      baseTotal: res.baseTotal, perUnit: res.perUnit, quantity: curSel.quantity,
      snap: JSON.parse(JSON.stringify(curSel)) };
    editId = null;
    $('editBanner').classList.remove('on');
    _badge(); UI.renderFooter(); open();
  }

  /* ── Drawer ── */
  function open()   { $('cartOverlay').classList.add('open');    $('cartDrawer').classList.add('open');    _renderDrawer(); }
  function close()  { $('cartOverlay').classList.remove('open'); $('cartDrawer').classList.remove('open'); }
  function resume() { close(); UI.show(curProd ? 'vCfg' : 'vEmpty'); }

  function _renderDrawer() {
    const body   = $('cartBody');
    const optsEl = $('cartOpts');
    const footer = $('cartFooter');

    if (!items.length) {
      body.innerHTML = `<div class="cart-empty">${IC.cart}<span class="cart-empty-txt">Panier vide</span></div>`;
      optsEl.style.display = 'none';
      footer.innerHTML = `<button class="btn-resume" onclick="CART.resume()">${IC['arrow-l']} Continuer</button>`;
      return;
    }

    body.innerHTML = items.map(item => `
      <div class="ci">
        <div class="ci-ico">${IC[item.prodIcon] || IC.layout}</div>
        <div class="ci-body">
          <div class="ci-name"><span class="ci-qty">${fmtN(item.quantity)}</span> ${item.prodName}</div>
          <div class="ci-specs">${item.specs}</div>
          ${item.notes ? `<div class="ci-notes">"${item.notes}"</div>` : ''}
          <div class="ci-price">${fmt(item.baseTotal)} DH</div>
          <div class="ci-unit">${fmt(item.perUnit)} DH / unité</div>
        </div>
        <div class="ci-acts">
          <button class="ci-btn ed" title="Modifier" onclick="CART.edit(${item.id})">${IC.edit}</button>
          <button class="ci-btn rm" title="Supprimer" onclick="CART.remove(${item.id})">${IC.trash}</button>
        </div>
      </div>`).join('');

    optsEl.style.display = 'flex';
    _renderOpts();
    _renderFooter();
  }

  function _renderOpts() {
    const cities = DB.delivery_cities || [];
    const minFee = cities.length ? Math.min(...cities.map(c => c.fee)) : (DB.pricing?.delivery_fee || 25);

    $('cartOpts').innerHTML = `
      <div>
        <div class="s-lbl">Délai de production</div>
        <div class="ta-pills">${DB.turnaround_options.map(t => {
          const cls = t.sur === 0 ? 's0' : t.id === 'same-day' ? 'sh' : 'sp-';
          const lbl = t.sur === 0 ? 'Inclus' : `+${Math.round(t.sur * 100)}%`;
          return `<div class="opt ta-p${opts.turnaround === t.id ? ' on' : ''}" onclick="CART.selTA('${t.id}')">
            <div class="ta-p-name">${t.label}</div>
            <div class="ta-p-days">${t.days}</div>
            <div class="ta-p-sur ${cls}">${lbl}</div>
          </div>`;
        }).join('')}</div>
      </div>
      <div class="opt del-row${opts.delivery ? ' on' : ''}" onclick="CART.toggleDel()">
        <div class="del-l">
          <span style="width:15px;height:15px;display:flex;align-items:center;justify-content:center;flex-shrink:0;color:var(--t2)">${IC.truck.replace('<svg ', '<svg width="15" height="15" ')}</span>
          <div>
            <div class="del-name">Livraison en ville</div>
            <div class="del-sub">Domicile ou bureau</div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:.35rem">
          <span class="del-price">À partir de ${minFee} DH</span>
          <div class="tog${opts.delivery ? ' on' : ''}"></div>
        </div>
      </div>`;
  }
  function _renderFooter() {
    const footer = $('cartFooter');
    const { sub, surAmt, del, grand } = CALC.cartTotal(items, opts, DB.pricing, DB.delivery_cities);
    const ta = DB.turnaround_options.find(t => t.id === opts.turnaround);
    footer.innerHTML = `
      ${surAmt > 0 ? `<div class="sp"><span class="k">${ta.label} (+${Math.round(ta.sur * 100)}%)</span><span class="v wa">+${fmt(surAmt)} DH</span></div>` : ''}
      ${del > 0 ? (() => {
        const cities = DB.delivery_cities || [];
        const city   = cities.find(c => c.id === opts.deliveryCityId);
        const lbl    = city ? ' — ' + city.label : opts.delivery ? ' (estimation)' : '';
        const cls    = city ? '' : ' mu';
        return `<div class="sp"><span class="k">Livraison${lbl}</span><span class="v${cls}">+${fmt(del)} DH</span></div>`;
      })() : ''}
      <div class="grand-row">
        <span class="grand-lbl">Total HT</span>
        <span class="grand-val">${fmt(grand)} <span class="cur">DH</span></span>
      </div>
      ${ROLE === 'provider'
        ? `<div style="display:flex;gap:.4rem">
             <button class="btn btn-outline btn-h" style="flex:1;justify-content:center" onclick="CART.checkout()">${IC['file-text']} Résumé</button>
             <button class="btn btn-p btn-h" style="flex:1;justify-content:center" onclick="CART.checkoutInvoice()">${IC.printer} Devis PDF</button>
           </div>`
        : `<button class="btn btn-p btn-h" style="width:100%;justify-content:center" onclick="CART.checkout()">${IC['file-text']} Envoyer ma demande</button>`
      }
      <button class="btn-resume" onclick="CART.resume()">${IC['arrow-l']} Continuer mes achats</button>
      <button class="btn-xs" onclick="CART.clear()">Vider le panier</button>`;
  }

  /* ── Checkout — résumé screen + save to Supabase ── */
  function checkout() {
    close();

    /* CLIENT: hand off to order form — skip provider quote flow */
    if (ROLE === 'client') {
      const { ref, d, sub, surAmt, del, grand, tva, ttc, ta, itemsSnap } = _buildPayload();
      ORDERS.open({ ref, date: d, items: itemsSnap, totals: { sub, surAmt, del, grand, tva, ttc }, ta, shop: DB.shop || {} });
      return;
    }

    /* PROVIDER: save + show on-screen résumé */
    const { ref, d, sub, surAmt, del, grand, tva, ttc, ta, waUrl, itemsSnap } = _buildPayload();
    QUOTES.save(ref, items, opts, { sub, surAmt, del, grand }, ta);

    /* Plain-text summary for clipboard */
    const lines = ['=== DEVIS KOTE ===', `Réf : ${ref}`, `Date : ${d}`, '', '── PRODUITS ──'];
    items.forEach((item, i) => {
      lines.push(`${i + 1}. ${fmtN(item.quantity)} × ${item.prodName}`);
      lines.push(`   ${item.specs}`);
      if (item.notes) lines.push(`   Note : ${item.notes}`);
      lines.push(`   Sous-total : ${fmt(item.baseTotal)} DH  (${fmt(item.perUnit)} DH/u)`);
    });
    lines.push('', '── TOTAUX ──');
    if (surAmt > 0) lines.push(`${ta.label} (+${Math.round(ta.sur * 100)}%) : +${fmt(surAmt)} DH`);
    if (del > 0)    lines.push(`Livraison : +${fmt(del)} DH`);
    lines.push(`Total HT  : ${fmt(grand)} DH`, `TVA 20%   : ${fmt(tva)} DH`, `Total TTC : ${fmt(ttc)} DH`);
    lines.push('', `Délai : ${ta.days || ta.label}`, '======================');
    _lastCheckoutText = lines.join('\n');

    /* DF lines */
    const dfLines = items.map(item =>
      `<li><span>${fmtN(item.quantity)} × <strong>${item.prodName}</strong>${item.specs ? ' — ' + item.specs : ''}${item.notes ? ' (' + item.notes + ')' : ''}</span></li>`
    ).join('');
    const dfText = items.map(item =>
      `• ${fmtN(item.quantity)} × ${item.prodName}${item.specs ? ' — ' + item.specs : ''}${item.notes ? ' (' + item.notes + ')' : ''}`
    ).join('\n');

    $('confirmBox').innerHTML = `
      <div class="cf-ico">${IC.check}</div>
      <h2 class="cf-title">Devis validé !</h2>
      <p class="cf-sub">Référence enregistrée · Notre équipe vous contacte sous 24h.</p>
      <div class="ref-box">
        <div class="ref-lbl">Référence</div>
        <div class="ref-val">${ref}</div>
        <table class="cf-table">
          <thead><tr>
            <th>Désignation</th><th class="cf-td-num">Qté</th><th class="cf-td-num">PU HT</th><th class="cf-td-num">Total HT</th>
          </tr></thead>
          <tbody>
            ${items.map(item => `
              <tr>
                <td>
                  <strong>${item.prodName}</strong>
                  ${item.specs ? `<br><span style="font-size:.59rem;color:var(--t2);font-weight:400">${item.specs}</span>` : ''}
                  ${item.notes ? `<br><em style="font-size:.57rem;color:var(--t3)">"${item.notes}"</em>` : ''}
                </td>
                <td class="cf-td-num">${fmtN(item.quantity)}</td>
                <td class="cf-td-num" style="color:var(--t2)">${fmt(item.perUnit)}</td>
                <td class="cf-td-num" style="color:var(--bl);font-weight:700">${fmt(item.baseTotal)} DH</td>
              </tr>`).join('')}
          </tbody>
          <tfoot>
            ${surAmt > 0 ? `<tr><td style="text-align:right;color:var(--t2)" colspan="3">${ta.label} (+${Math.round(ta.sur * 100)}%)</td><td class="cf-td-num" style="color:var(--am)">+${fmt(surAmt)} DH</td></tr>` : ''}
            ${del > 0    ? `<tr><td style="text-align:right;color:var(--t2)" colspan="3">Livraison</td><td class="cf-td-num">+${fmt(del)} DH</td></tr>` : ''}
            <tr class="cf-total-row cf-ht-row">
              <td style="text-align:right;color:var(--t2)" colspan="3">Total HT</td>
              <td class="cf-td-num">${fmt(grand)} DH</td>
            </tr>
            <tr class="cf-tva-row">
              <td style="text-align:right;color:var(--t2)" colspan="3">TVA 20%</td>
              <td class="cf-td-num" style="color:var(--t2)">${fmt(tva)} DH</td>
            </tr>
            <tr class="cf-total-row">
              <td style="text-align:right" colspan="3">Total TTC</td>
              <td class="cf-td-num">${fmt(ttc)} DH</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <div class="cf-btns">
        <button class="cf-ico-btn" id="cfCopyBtn" onclick="CART.copyText()" title="Copier le résumé">
          ${IC['file-text']}<span>Copier</span>
        </button>
        ${waUrl
          ? `<a class="cf-ico-btn cf-wa-btn" href="${waUrl}" target="_blank" rel="noopener" title="Envoyer par WhatsApp">${IC.whatsapp}<span>WhatsApp</span></a>`
          : `<button class="cf-ico-btn cf-wa-btn" onclick="ADMIN.open();ADMIN.selectTab('contact')" title="Configurer WhatsApp">${IC.whatsapp}<span>WhatsApp</span></button>`
        }
        ${ROLE === 'provider' ? `
        <button class="cf-ico-btn cf-pdf-btn" onclick="INVOICE.open(window._koteLastQuote)" title="Créer le devis PDF">
          ${IC.printer}<span>Devis PDF</span>
        </button>
        <button class="cf-ico-btn" id="cfDfBtn" onclick="CART.toggleCfDF()" title="Dossier de fabrication">
          ${IC['scroll']}<span>DF</span>
        </button>` : ''}
      </div>
      <div class="df-panel" id="cfDfPanel" style="margin-top:.5rem;text-align:left">
        <div class="df-hdr">
          <span class="df-ttl">Dossier de fabrication</span>
          <button class="btn-ghost" style="font-size:.6rem" onclick="CART.copyDF('${encodeURIComponent(dfText)}',this)">Copier ↗</button>
        </div>
        <ul class="df-list">${dfLines}</ul>
      </div>
      <div style="margin-top:.55rem">
        <button class="btn-xs" onclick="afterCheckout()">← Nouveau devis</button>
      </div>`;

    window._koteLastQuote = {
      ref, date: d, items: itemsSnap, totals: { sub, surAmt, del, grand, tva, ttc },
      ta, shop: DB.shop || {}, waUrl,
    };
    UI.show('vConfirm');
  }

  /* ── Direct-to-Invoice checkout (skips résumé screen) ── */
  function checkoutInvoice() {
    close();
    const { ref, d, sub, surAmt, del, grand, tva, ttc, ta, waUrl, itemsSnap } = _buildPayload();
    QUOTES.save(ref, items, opts, { sub, surAmt, del, grand }, ta);
    window._koteLastQuote = {
      ref, date: d, items: itemsSnap, totals: { sub, surAmt, del, grand, tva, ttc },
      ta, shop: DB.shop || {}, waUrl,
    };
    INVOICE.open(window._koteLastQuote);
  }

  /* ── Clipboard helpers ── */
  function copyText() {
    const btn   = $('cfCopyBtn');
    const reset = () => { if (btn) { btn.innerHTML = `${IC['file-text']}<span>Copier</span>`; btn.style.background = ''; } };
    _copy(_lastCheckoutText, () => {
      if (btn) { btn.textContent = '✓ Copié !'; btn.style.background = 'var(--gn)'; setTimeout(reset, 2200); }
    });
  }

  function copyDF(encoded, triggerEl) {
    const reset = () => { if (triggerEl) triggerEl.textContent = 'Copier ↗'; };
    _copy(decodeURIComponent(encoded), () => {
      if (triggerEl) { triggerEl.textContent = '✓ Copié !'; setTimeout(reset, 2000); }
    });
  }

  function toggleCfDF() {
    const panel = $('cfDfPanel'), btn = $('cfDfBtn');
    const on = panel.classList.toggle('on');
    if (btn) btn.classList.toggle('on', on);
  }

  let _delOpen = false;      // kept for compat
  let _delDropOpen = false;  // city search dropdown state
  function selTA(id)         { opts.turnaround = id;        _renderOpts(); _renderFooter(); }
  function toggleDel() {
    opts.delivery = !opts.delivery;
    if (!opts.delivery) opts.deliveryCityId = null; // clear city when toggling off
    _renderOpts(); _renderFooter();
  }
  function selCity(id) {
    opts.deliveryCityId = id;
    opts.delivery = true;
    _delDropOpen = false;
    _renderOpts(); _renderFooter();
  }
  function clearCity() {
    opts.deliveryCityId = null;
    _delDropOpen = false;
    _renderOpts(); _renderFooter();
  }
  function toggleDelSection() { _delDropOpen = !_delDropOpen; _renderOpts(); }
  function openCityDrop() {
    _delDropOpen = true;
    _renderDrop('');
    // Close on outside click
    setTimeout(() => {
      document.addEventListener('click', function _close(e) {
        if (!e.target.closest('.del-search-wrap')) {
          _delDropOpen = false;
          document.removeEventListener('click', _close);
          _renderOpts();
        }
      });
    }, 0);
  }
  function filterCities(q) {
    _delDropOpen = true;
    _renderDrop(q);
  }
  function _renderDrop(q) {
    const drop = $('delCityDrop');
    if (!drop) return;
    const cities = DB.delivery_cities || [];
    const sq = (q||'').toLowerCase().trim();
    const results = sq
      ? cities.filter(c => c.label.toLowerCase().includes(sq)).slice(0, 30)
      : cities.slice(0, 30);
    if (!results.length) {
      drop.innerHTML = `<div class="del-drop-empty">Aucune ville trouvée</div>`;
      return;
    }
    drop.innerHTML = results.map(c => `
      <div class="del-drop-item${opts.deliveryCityId===c.id?' on':''}" onclick="CART.selCity('${c.id}')">
        <span class="del-drop-name">${c.label}</span>
        <span class="del-drop-fee">${fmt(c.fee)} DH</span>
      </div>`).join('');
  }


  /* ── Option A: fly dot from add-button to cart badge ── */
  function _flyToBadge(btn) {
    const badge = $('cartBadge');
    if (!badge || !btn) return;
    const bR = btn.getBoundingClientRect();
    const baBadge = badge.getBoundingClientRect();
    const dot = document.createElement('div');
    dot.style.cssText = [
      'position:fixed',
      `left:${bR.left + bR.width / 2 - 5}px`,
      `top:${bR.top + bR.height / 2 - 5}px`,
      'width:10px', 'height:10px',
      'border-radius:50%',
      'background:#2563eb',
      'pointer-events:none',
      'z-index:9999',
      'transition:none',
    ].join(';');
    document.body.appendChild(dot);
    const dx = (baBadge.left + baBadge.width / 2) - (bR.left + bR.width / 2);
    const dy = (baBadge.top  + baBadge.height / 2) - (bR.top  + bR.height / 2);
    requestAnimationFrame(() => {
      dot.style.transition = 'transform .48s cubic-bezier(.4,0,.2,1), opacity .48s ease';
      dot.style.transform  = `translate(${dx}px,${dy}px) scale(.35)`;
      dot.style.opacity    = '0';
    });
    setTimeout(() => {
      dot.remove();
      // Badge pop
      badge.classList.remove('badge-pop');
      void badge.offsetWidth;
      badge.classList.add('badge-pop');
      setTimeout(() => badge.classList.remove('badge-pop'), 400);
    }, 460);
  }

  return { add, remove, undoRemove, edit, update, clear, open, close, resume, checkout, checkoutInvoice, copyText, toggleCfDF, copyDF, selTA, toggleDel, selCity, clearCity, toggleDelSection, filterCities, openCityDrop, _renderDrop };
})();
