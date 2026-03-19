'use strict';

/* ════════════════════════════════════════════════════════
   ORDERS  — client order form + kote_orders Supabase push
   Used by client.html only (ROLE === 'client').

   Public API:
     ORDERS.open(quoteSnapshot)  — show order form with quote attached
     ORDERS.submit()             — validate + push + show confirmation
     ORDERS.close()              — dismiss overlay
   ════════════════════════════════════════════════════════ */
const ORDERS = (() => {

  let _q = null;   // quote snapshot passed from CART

  /* ── Supabase POST helper ── */
  async function _push(row) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/kote_orders`, {
      method: 'POST',
      headers: {
        'apikey':        SUPABASE_ANON_KEY,
        'Authorization': 'Bearer ' + SUPABASE_ANON_KEY,
        'Content-Type':  'application/json',
        'Prefer':        'return=minimal',
      },
      body: JSON.stringify(row),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status} — ${txt}`);
    }
  }

  /* ── Field value helper ── */
  const _val = id => ($('ord-' + id)?.value || '').trim();

  /* ── Resolve totals — city chosen in form overrides snapshot delivery fee ── */
  function _getTotals() {
    const sub    = _q?.totals?.sub    ?? (_q?.totals?.grand ?? 0);
    const surAmt = _q?.totals?.surAmt ?? 0;
    // City chosen in order form takes priority over cart snapshot estimate
    const del    = _ordCityChosen != null
                 ? (_ordCityChosen.fee || 0)
                 : (_q?.totals?.del ?? 0);
    const grand  = Math.round((sub + surAmt + del) * 100) / 100;
    const tva    = Math.round(grand * 0.20 * 100) / 100;
    const ttc    = Math.round((grand + tva) * 100) / 100;
    return { sub, surAmt, del, grand, tva, ttc };
  }

  /* ── Re-render totals strip live (called on city pick/clear) ── */
  function _refreshSummary() {
    const summaryEl = $('ordBox')?.querySelector('.ord-summary');
    if (!summaryEl) return;
    const { del, surAmt, grand, ttc } = _getTotals();
    const truckIco = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="11" height="11"><rect x="1" y="3" width="15" height="13" rx="1"/><path d="M16 8h4l3 3v5h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>`;
    const itemRows = (_q?.items || []).map(i => {
      const concLine = i.snap?.designOption === 'service' && i.snap?.designTier && i.snap?.designCost
        ? `<div class="ord-item-row ord-item-service">
             <span class="ord-item-name">
               <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="10" height="10" style="flex-shrink:0;margin-right:.3rem;color:var(--pu,#7c3aed)"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/></svg>
               Conception — ${ { basic:'Basic', pro:'Pro', premium:'Premium' }[i.snap.designTier] || i.snap.designTier }
             </span>
             <span class="ord-item-qty" style="color:var(--pu,#7c3aed);font-weight:700">${fmt(i.snap.designCost)} DH</span>
           </div>`
        : '';
      return `<div class="ord-item-row">
        <span class="ord-item-name">${i.prodName}</span>
        <span class="ord-item-spec">${i.specs || ''}</span>
        <span class="ord-item-qty">${fmtN(i.quantity)} × ${fmt(i.perUnit)} DH</span>
      </div>${concLine}`;
    }).join('');
    summaryEl.innerHTML = `
      <div class="ord-items">${itemRows}</div>
      <div class="ord-totals">
        ${surAmt > 0 ? `<div class="ord-total-row"><span style="color:var(--am)">Délai express</span><strong style="color:var(--am)">+${fmt(surAmt)} DH</strong></div>` : ''}
        ${del > 0 ? `<div class="ord-total-row"><span style="display:flex;align-items:center;gap:5px;color:var(--t2)">${truckIco}Livraison${_ordCityChosen ? ' — ' + _ordCityChosen.label : ''}</span><strong>+${fmt(del)} DH</strong></div>` : ''}
        <div class="ord-total-row"><span>Total HT</span><strong>${fmt(grand)} DH</strong></div>
        <div class="ord-total-row ord-total-ttc"><span>Total TTC (TVA 20%)</span><strong>${fmt(ttc)} DH</strong></div>
      </div>`;
  }

  /* ── Render form content ── */
  function _renderForm() {
    const box = $('ordBox');
    if (!box) return;

    const itemRows = (_q?.items || []).map(i => {
      const concLine = i.snap?.designOption === 'service' && i.snap?.designTier && i.snap?.designCost
        ? `<div class="ord-item-row ord-item-service">
             <span class="ord-item-name">
               <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="10" height="10" style="flex-shrink:0;margin-right:.3rem;color:var(--pu,#7c3aed)"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/></svg>
               Conception — ${ { basic:'Basic', pro:'Pro', premium:'Premium' }[i.snap.designTier] || i.snap.designTier }
             </span>
             <span class="ord-item-qty" style="color:var(--pu,#7c3aed);font-weight:700">${fmt(i.snap.designCost)} DH</span>
           </div>`
        : '';
      return `<div class="ord-item-row">
        <span class="ord-item-name">${i.prodName}</span>
        <span class="ord-item-spec">${i.specs || ''}</span>
        <span class="ord-item-qty">${fmtN(i.quantity)} × ${fmt(i.perUnit)} DH</span>
      </div>${concLine}`;
    }).join('');

    const { grand, del, surAmt, tva, ttc } = _getTotals();

    box.innerHTML = `
      <div class="ord-hdr">
        <div class="ord-hdr-ico">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
            style="width:15px;height:15px;color:var(--bl)">
            <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2"/>
            <rect x="9" y="3" width="6" height="4" rx="1"/>
            <line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="13" y2="16"/>
          </svg>
        </div>
        <div class="ord-hdr-text">
          <div class="ord-hdr-title">Confirmer la demande</div>
          <div class="ord-hdr-sub">Vos coordonnées · Réf ${_q?.ref || '—'}</div>
        </div>
        <button class="inv-x" onclick="ORDERS.close()" title="Fermer">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M18 6L6 18M6 6l12 12"/>
          </svg>
        </button>
      </div>

      <!-- Summary strip -->
      <div class="ord-summary">
        <div class="ord-items">${itemRows}</div>
        <div class="ord-totals">
          ${surAmt > 0 ? `<div class="ord-total-row"><span style="color:var(--am)">Délai express</span><strong style="color:var(--am)">+${fmt(surAmt)} DH</strong></div>` : ''}
          ${del > 0 ? `<div class="ord-total-row"><span style="display:flex;align-items:center;gap:5px;color:var(--t2)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="11" height="11"><rect x="1" y="3" width="15" height="13" rx="1"/><path d="M16 8h4l3 3v5h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>Livraison</span><strong>+${fmt(del)} DH</strong></div>` : ''}
          <div class="ord-total-row">
            <span>Total HT</span>
            <strong>${fmt(grand)} DH</strong>
          </div>
          <div class="ord-total-row ord-total-ttc">
            <span>Total TTC (TVA 20%)</span>
            <strong>${fmt(ttc)} DH</strong>
          </div>
        </div>
      </div>

      <!-- Client form -->
      <div class="ord-form">
        <div class="ord-form-title">Vos coordonnées</div>

        <div class="ord-field-row">
          <div class="ord-field">
            <label class="ord-lbl" for="ord-nom">Nom complet <span class="ord-req">*</span></label>
            <input id="ord-nom" class="ord-inp" type="text"
              placeholder="Prénom Nom / Raison sociale" autocomplete="name">
          </div>
          <div class="ord-field">
            <label class="ord-lbl" for="ord-tel">Téléphone <span class="ord-req">*</span></label>
            <input id="ord-tel" class="ord-inp" type="tel"
              placeholder="+212 6XX XXX XXX" autocomplete="tel">
          </div>
        </div>

        <div class="ord-field-row">
          <div class="ord-field">
            <label class="ord-lbl" for="ord-email">Email</label>
            <input id="ord-email" class="ord-inp" type="email"
              placeholder="exemple@domaine.ma" autocomplete="email">
          </div>
        </div>

        ${del > 0 ? `
        <div class="ord-city-banner" id="ordCityBanner">
          <div class="ord-city-banner-ico">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
              width="16" height="16" style="color:var(--bl)">
              <rect x="1" y="3" width="15" height="13" rx="1"/>
              <path d="M16 8h4l3 3v5h-7V8z"/>
              <circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>
            </svg>
          </div>
          <div style="flex:1;min-width:0">
            <div class="ord-city-banner-title">Choisissez votre ville de livraison</div>
            <div class="ord-city-banner-sub">Le tarif exact sera ajouté à votre commande</div>
          </div>
        </div>
        <div class="ord-field">
          <div class="ord-city-wrap" id="ordCityWrap">
            <div style="position:relative">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                style="position:absolute;left:.6rem;top:50%;transform:translateY(-50%);
                width:13px;height:13px;color:var(--t3);pointer-events:none">
                <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
              </svg>
              <input id="ord-ville" class="ord-inp" type="text" style="padding-left:2rem"
                placeholder="Rechercher votre ville…" autocomplete="off"
                oninput="ORDERS._filterCities(this.value)"
                onfocus="ORDERS._openCityDrop()">
            </div>
            <div class="ord-city-drop" id="ordCityDrop" style="display:none"></div>
            <div class="ord-city-chosen" id="ordCityChosen" style="display:none"></div>
            <div class="ord-delivery-hint" id="ordDeliveryHint" style="display:none">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
                width="12" height="12"><rect x="1" y="3" width="15" height="13" rx="1"/>
                <path d="M16 8h4l3 3v5h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/>
                <circle cx="18.5" cy="18.5" r="2.5"/></svg>
              <span id="ordDeliveryHintText"></span>
            </div>
          </div>
        </div>` : ''}

        ${del > 0 ? `<div class="ord-field">
          <label class="ord-lbl" for="ord-adresse">Adresse de livraison <span class="ord-req">*</span></label>
          <input id="ord-adresse" class="ord-inp" type="text"
            placeholder="N°, rue, quartier…" autocomplete="street-address">
        </div>` : ''}

        <div class="ord-field">
          <label class="ord-lbl" for="ord-note">Note additionnelle</label>
          <textarea id="ord-note" class="ord-inp ord-textarea"
            placeholder="Délai souhaité, informations complémentaires…"
            rows="2"></textarea>
        </div>

        <div class="ord-err" id="ordErr"></div>

        <div class="ord-actions">
          <button class="btn btn-outline" style="height:36px;font-size:.72rem"
            onclick="ORDERS.close()">Annuler</button>
          <button class="btn btn-p" id="ordSubmitBtn" style="height:36px;font-size:.72rem;min-width:160px;overflow:hidden;position:relative"
            onclick="ORDERS.submit()">
            <span class="btn-slot">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                style="width:13px;height:13px">
                <line x1="22" y1="2" x2="11" y2="13"/>
                <polygon points="22 2 15 22 11 13 2 9 22 2"/>
              </svg>
              Envoyer la demande
            </span>
          </button>
        </div>
      </div>`;
  }

  /* ── City picker state ── */
  let _ordCityChosen = null;

  function _openCityDrop() {
    _renderCityDrop('');
    const drop = $('ordCityDrop');
    if (drop) drop.style.display = 'block';
    setTimeout(() => {
      document.addEventListener('click', function _cc(e) {
        if (!e.target.closest('#ordCityWrap')) {
          const d = $('ordCityDrop'); if (d) d.style.display='none';
          document.removeEventListener('click', _cc);
        }
      });
    }, 0);
  }

  function _filterCities(q) {
    _renderCityDrop(q);
    const drop = $('ordCityDrop');
    if (drop) drop.style.display = 'block';
    // If cleared, un-choose
    if (!q.trim()) { _ordCityChosen=null; _updateCityChosen(); }
  }

  function _renderCityDrop(q) {
    const drop = $('ordCityDrop'); if (!drop) return;
    const cities = (typeof DB !== 'undefined' && DB.delivery_cities) || [];
    const sq = q.toLowerCase().trim();
    const results = sq ? cities.filter(c=>c.label.toLowerCase().includes(sq)).slice(0,20)
                       : cities.slice(0,20);
    drop.innerHTML = results.length
      ? results.map(c=>`<div class="ord-city-item" onclick="ORDERS._chooseCity('${c.id}')">
          <span>${c.label}</span>
          <span style="font-size:.65rem;font-weight:700;color:var(--bl)">${c.fee} DH</span>
        </div>`).join('')
      : `<div class="ord-city-empty">Aucune ville trouvée</div>`;
  }

  function _chooseCity(id) {
    const cities = (typeof DB !== 'undefined' && DB.delivery_cities) || [];
    _ordCityChosen = cities.find(c=>c.id===id) || null;
    const inp = $('ord-ville');
    if (inp && _ordCityChosen) inp.value = _ordCityChosen.label;
    const drop = $('ordCityDrop'); if (drop) drop.style.display='none';
    _updateCityChosen();
  }

  function _updateCityChosen() {
    const chosen = $('ordCityChosen');
    const hint   = $('ordDeliveryHint');
    const hintTxt= $('ordDeliveryHintText');
    if (!chosen) return;
    if (_ordCityChosen) {
      chosen.style.display = 'flex';
      chosen.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" width="10" height="10" style="color:var(--gn)"><polyline points="20 6 9 17 4 12"/></svg>
        <span>${_ordCityChosen.label}</span>
        <span style="font-weight:700;color:var(--bl)">${_ordCityChosen.fee} DH</span>
        <button onclick="ORDERS._clearCity()" style="margin-left:auto;background:none;border:none;cursor:pointer;color:var(--t3);font-size:.65rem">✕</button>`;
      if (hint && hintTxt) {
        hint.style.display='flex';
        hintTxt.textContent = _ordCityChosen.fee > 0
          ? `Livraison vers ${_ordCityChosen.label} : +${_ordCityChosen.fee} DH${_ordCityChosen.days ? ' · '+_ordCityChosen.days : ''}`
          : `Livraison gratuite vers ${_ordCityChosen.label}`;
      }
    } else {
      chosen.style.display = 'none';
      if (hint) hint.style.display='none';
    }
    // Refresh totals strip to reflect city change
    _refreshSummary();
  }

  function _clearCity() {
    _ordCityChosen = null;
    const inp = $('ord-ville'); if (inp) inp.value='';
    _updateCityChosen();
  }

  /* ── Open (intercepts for auth) ── */
  function open(quoteSnapshot) {
    _q = quoteSnapshot;

    // If user is already signed in, go straight to form
    if (typeof AUTH !== 'undefined' && AUTH.getUser()) {
      _openForm();
      return;
    }

    // Otherwise show sign-in prompt first
    if (typeof AUTH !== 'undefined') {
      AUTH.openSignIn(() => _openForm());
    } else {
      _openForm(); // fallback if AUTH not loaded
    }
  }

  function _openForm() {
    _renderForm();
    const ovl = $('ordOverlay');
    const box = $('ordBox');
    if (ovl) ovl.classList.add('open');
    if (box) { box.style.transform = 'translateY(0)'; }
    // Pre-fill from Google profile if signed in
    if (typeof AUTH !== 'undefined') {
      const user = AUTH.getUser();
      if (user) {
        const meta = user.user_metadata || {};
        const nomField   = $('ord-nom');
        const emailField = $('ord-email');
        if (nomField   && !nomField.value)   nomField.value   = meta.full_name || '';
        if (emailField && !emailField.value) emailField.value = user.email     || '';
      }
    }
    setTimeout(() => {
      const nom = $('ord-nom');
      if (nom && !nom.value) nom.focus();
      else $('ord-tel')?.focus();
    }, 120);
  }

  /* ── Close ── */
  function close() {
    $('ordOverlay')?.classList.remove('open');
  }

  /* ── Submit ── */
  async function submit() {
    const nom     = _val('nom');
    const tel     = _val('tel');
    const email   = _val('email');
    const ville   = _ordCityChosen ? _ordCityChosen.label : _val('ville');
    const adresse = _val('adresse');
    const note    = _val('note');

    /* Validate required fields */
    const { grand, del, surAmt, tva, ttc } = _getTotals();
    const err = $('ordErr');
    if (!nom)  { if (err) { err.textContent = 'Le nom est requis.'; err.classList.add('on'); } $('ord-nom')?.focus(); return; }
    if (!tel)  { if (err) { err.textContent = 'Le téléphone est requis.'; err.classList.add('on'); } $('ord-tel')?.focus(); return; }
    if ((del > 0 || _ordCityChosen) && !adresse) {
      if (err) { err.textContent = "L'adresse de livraison est requise."; err.classList.add('on'); }
      $('ord-adresse')?.focus(); return;
    }
    if (err) err.classList.remove('on');

    /* Loading state */
    const btn  = $('ordSubmitBtn');
    const slot = btn?.querySelector('.btn-slot');
    const origHTML = slot?.innerHTML;
    if (btn && slot) {
      btn.disabled = true;
      slot.classList.add('slide-out');
      const loading = document.createElement('span');
      loading.className = 'btn-slot-success';
      loading.textContent = '⏳ Envoi…';
      btn.appendChild(loading);
      requestAnimationFrame(() => loading.classList.add('slide-in'));
    }

    const row = {
      ref:            _q?.ref || ('KTE-' + Date.now().toString(36).toUpperCase().slice(-6)),
      status:         'nouveau',
      client_nom:     nom,
      client_tel:     tel,
      client_email:   email,
      client_ville:   ville,
      client_adresse: adresse,
      total_ht:       grand,
      total_ttc:      ttc,
      user_id:        (typeof AUTH !== 'undefined' ? AUTH.getUserId() : null),
      source:         (typeof ROLE !== 'undefined' && ROLE === 'provider') ? 'admin' : 'client',
      payload: {
        ..._q,
        client: { nom, tel, email, ville, adresse, note },
      },
    };

    try {
      await _push(row);
    } catch(e) {
      console.error('ORDERS.submit push failed:', e);
      if (btn && slot) {
        btn.disabled = false;
        slot.classList.remove('slide-out');
        btn.querySelector('.btn-slot-success')?.remove();
      }
      if (err) {
        err.textContent = `Erreur d'envoi — vérifiez votre connexion. (${e.message})`;
        err.classList.add('on');
      }
      return;
    }

    /* Show success animation on button briefly before navigating */
    if (btn && slot) {
      const loadingEl = btn.querySelector('.btn-slot-success');
      if (loadingEl) { loadingEl.textContent = '✓ Envoyé !'; }
    }
    await new Promise(r => setTimeout(r, 420));

    /* Build WhatsApp notification link for provider */
    const waPhone = (DB.contact?.whatsapp || '').replace(/\D/g, '');
    const d = new Date().toLocaleDateString('fr-MA', {day:'2-digit',month:'2-digit',year:'numeric'});
    const waLines = [
      `Kote Imprimerie — Nouvelle commande`,
      `Ref : ${row.ref}  |  ${d}`,
      ``,
      `Client : ${nom}`,
      `Tel    : ${tel}`,
      email   ? `Email  : ${email}`   : null,
      adresse ? `Adresse: ${adresse}${ville ? ', '+ville : ''}` : null,
      ``,
      `Produits`,
      `--------`,
      ...(_q?.items || []).map(i => `- ${fmtN(i.quantity)} x ${i.prodName} : ${fmt(i.baseTotal)} DH`),
      ``,
      // Design requests summary
      ...(_q?.items || []).flatMap(i => {
        if (!i.snap) return [];
        if (i.snap.designOption === 'service' && i.snap.designTier) {
          const tLabel = { basic:'Basic', pro:'Pro', premium:'Premium' }[i.snap.designTier] || i.snap.designTier;
          return [`Conception ${tLabel} (${i.snap.designCost || 0} DH) — ${i.prodName}`];
        }
        if (i.snap.designOption === 'file' && i.snap.designFileName) {
          return [`Fichier fourni : ${i.snap.designFileName} — ${i.prodName}`];
        }
        return [];
      }),
      `Total HT  : ${fmt(grand)} DH`,
      `Total TTC : ${fmt(ttc)} DH`,
      note ? `\nNote : ${note}` : null,
    ].filter(l => l !== null).join('\n');

    const waUrl = waPhone
      ? `https://wa.me/${waPhone}?text=${encodeURIComponent(waLines)}`
      : null;

    /* Close form overlay */
    close();

    /* Render success confirmation */
    _renderSuccess(row, waUrl, { nom, tel, email, ville, adresse, note });
    UI.show('vConfirm');
  }

  /* ── Success screen ── */
  function _renderSuccess(row, waUrl, client) {
    const grand  = row.total_ht;
    const ttc    = row.total_ttc;
    const del    = row.payload?.totals?.del   ?? 0;
    const surAmt = row.payload?.totals?.surAmt ?? 0;
    const d      = new Date().toLocaleDateString('fr-MA', {day:'2-digit',month:'2-digit',year:'numeric'});
    const truckSVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="11" height="11"><rect x="1" y="3" width="15" height="13" rx="1"/><path d="M16 8h4l3 3v5h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>`;

    $('confirmBox').innerHTML = `
      <div class="cf-ico" style="color:var(--gn)">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"
          style="width:28px;height:28px">
          <polyline points="20 6 9 17 4 12"/>
        </svg>
      </div>
      <h2 class="cf-title">Demande envoyée !</h2>
      <p class="cf-sub">
        Notre équipe vous contactera sous 24h au
        <strong>${client.tel}</strong>.
      </p>

      <div class="ref-box">
        <div class="ref-lbl">Référence</div>
        <div class="ref-val">${row.ref}</div>

        <!-- Items summary -->
        <table class="cf-table">
          <thead><tr>
            <th>Désignation</th>
            <th class="cf-td-num">Qté</th>
            <th class="cf-td-num">Total HT</th>
          </tr></thead>
          <tbody>
            ${(_q?.items || []).map(i => `
              <tr>
                <td>
                  <strong>${i.prodName}</strong>
                  ${i.specs ? `<br><span style="font-size:.59rem;color:var(--t2);font-weight:400">${i.specs}</span>` : ''}
                  ${i.notes ? `<br><em style="font-size:.57rem;color:var(--t3)">"${i.notes}"</em>` : ''}
                </td>
                <td class="cf-td-num">${fmtN(i.quantity)}</td>
                <td class="cf-td-num" style="color:var(--bl);font-weight:700">${fmt(i.baseTotal)} DH</td>
              </tr>`).join('')}
          </tbody>
          <tfoot>
            ${(_q?.items||[]).filter(i=>i.snap?.designOption==='service'&&i.snap?.designCost).map(i=>`
              <tr>
                <td style="color:var(--pu,#7c3aed)">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="9" height="9" style="vertical-align:middle;margin-right:3px"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/></svg>
                  Conception ${ { basic:'Basic', pro:'Pro', premium:'Premium' }[i.snap.designTier]||i.snap.designTier }
                </td>
                <td class="cf-td-num" colspan="1"></td>
                <td class="cf-td-num" style="color:var(--pu,#7c3aed);font-weight:700">${fmt(i.snap.designCost)} DH</td>
              </tr>`).join('')}
            ${surAmt > 0 ? `<tr><td style="text-align:right;color:var(--am)" colspan="2">Délai express</td><td class="cf-td-num" style="color:var(--am)">+${fmt(surAmt)} DH</td></tr>` : ''}
            ${del > 0 ? `<tr><td style="text-align:right;color:var(--t2)" colspan="2"><span style="display:inline-flex;align-items:center;gap:4px">${truckSVG}Livraison</span></td><td class="cf-td-num">+${fmt(del)} DH</td></tr>` : ''}
            <tr class="cf-total-row cf-ht-row">
              <td style="text-align:right;color:var(--t2)" colspan="2">Total HT</td>
              <td class="cf-td-num">${fmt(grand)} DH</td>
            </tr>
            <tr class="cf-tva-row">
              <td style="text-align:right;color:var(--t2)" colspan="2">TVA 20%</td>
              <td class="cf-td-num" style="color:var(--t2)">${fmt(ttc - grand)} DH</td>
            </tr>
            <tr class="cf-total-row">
              <td style="text-align:right" colspan="2">Total TTC</td>
              <td class="cf-td-num">${fmt(ttc)} DH</td>
            </tr>
          </tfoot>
        </table>

        <!-- Client details recap -->
        <div class="ord-recap">
          <div class="ord-recap-row">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
              style="width:11px;height:11px;color:var(--t3);flex-shrink:0">
              <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/>
              <circle cx="12" cy="7" r="4"/>
            </svg>
            <span>${client.nom}</span>
          </div>
          <div class="ord-recap-row">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
              style="width:11px;height:11px;color:var(--t3);flex-shrink:0">
              <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07A19.5 19.5 0 013.07 9.5 19.79 19.79 0 01.1 .86a2 2 0 012-2.18h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9c1.37 2.49 3.41 4.53 5.91 5.91l.79-.79a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z"/>
            </svg>
            <span>${client.tel}</span>
          </div>
          ${client.email ? `<div class="ord-recap-row">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
              style="width:11px;height:11px;color:var(--t3);flex-shrink:0">
              <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
              <polyline points="22,6 12,13 2,6"/>
            </svg>
            <span>${client.email}</span>
          </div>` : ''}
          ${client.adresse ? `<div class="ord-recap-row">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
              style="width:11px;height:11px;color:var(--t3);flex-shrink:0">
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/>
              <circle cx="12" cy="10" r="3"/>
            </svg>
            <span>${client.adresse}${client.ville ? ', '+client.ville : ''}</span>
          </div>` : `<div class="ord-recap-row">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
              style="width:11px;height:11px;color:var(--t3);flex-shrink:0">
              <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2"/>
              <rect x="9" y="3" width="6" height="4" rx="1"/>
            </svg>
            <span style="color:var(--t3)">Retrait en boutique</span>
          </div>`}
        </div>
      </div>

      <!-- Actions -->
      <div class="cf-btns">
        ${waUrl
          ? `<a class="cf-ico-btn cf-wa-btn" href="${waUrl}" target="_blank" rel="noopener">
               <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" style="width:15px;height:15px"><path d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z"/></svg>
               <span>Notifier par WhatsApp</span>
             </a>`
          : ''
        }
        ${(() => {
          // Designer WA button — only if order has a conception service item
          const designItems = (_q?.items || []).filter(i => i.snap?.designOption === 'service' && i.snap?.designTier);
          const waDesigner = (DB?.contact?.designer_whatsapp || '').replace(/\D/g, '');
          if (!designItems.length || !waDesigner) return '';
          const tierLabels = { basic:'Basic', pro:'Pro', premium:'Premium' };
          const lines = designItems.map(i => `${i.prodName} — Niveau ${tierLabels[i.snap.designTier] || i.snap.designTier} (${fmt(i.snap.designCost || 0)} DH)`).join(', ');
          const msg = encodeURIComponent(`Bonjour, je viens de passer une commande (réf: ${row.ref}) avec une demande de conception graphique : ${lines}. Pouvez-vous me contacter ?`);
          return `<a class="cf-ico-btn" href="https://wa.me/${waDesigner}?text=${msg}" target="_blank" rel="noopener"
            style="background:#f5f3ff;color:#7c3aed;border-color:#ddd6fe;text-decoration:none">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" style="width:15px;height:15px"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/></svg>
            <span>Contacter le graphiste</span>
          </a>`;
        })()}
        ${(typeof AUTH !== 'undefined' && AUTH.getUser())
          ? `<button class="cf-ico-btn" onclick="AUTH.openMyOrders()" style="background:#eff6ff;color:#2563eb;border-color:#bfdbfe">
               <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" style="width:15px;height:15px"><path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/></svg>
               <span>Mes commandes</span>
             </button>`
          : `<a class="cf-ico-btn" href="tracking.html?ref=${row.ref}" target="_blank" style="background:#eff6ff;color:#2563eb;border-color:#bfdbfe;text-decoration:none">
               <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" style="width:15px;height:15px"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
               <span>Suivre ma commande</span>
             </a>`
        }
      </div>

      <div style="margin-top:.7rem">
        <button class="btn-xs" onclick="afterCheckout()">← Faire une autre demande</button>
      </div>`;
  }

  return { open, openOrderForm: _openForm, close, submit, _filterCities, _openCityDrop, _chooseCity, _clearCity, _refreshSummary };
})();
