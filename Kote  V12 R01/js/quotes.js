'use strict';

const QUOTES = (() => {

  let _abortCtrl = null;   // tracks in-flight fetch so we can cancel on close
  let _isOpen    = false;  // explicit open state — prevents duplicate opens

  /* ── Supabase helper (with abort + 12s timeout) ── */
  async function _req(method, path, body, signal) {
    const timeout = new AbortController();
    const timer   = setTimeout(() => timeout.abort(), 12000);
    const combined = signal
      ? { signal: AbortSignal.any
            ? AbortSignal.any([signal, timeout.signal])
            : signal }               // fallback: prefer caller signal
      : { signal: timeout.signal };
    try {
      return await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
        method,
        headers: {
          'apikey':        SUPABASE_ANON_KEY,
          'Authorization': 'Bearer ' + SUPABASE_ANON_KEY,
          'Content-Type':  'application/json',
          'Prefer':        method === 'POST' ? 'return=minimal' : '',
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        ...combined,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  /* ── Save to kote_quotes with full payload (fire-and-forget) ── */
  async function save(ref, items, cartOpts, totals, ta) {
    const d = new Date().toLocaleDateString('fr-MA',{day:'2-digit',month:'2-digit',year:'numeric'});
    const tva = Math.round((totals.grand||0)*0.20*100)/100;
    const ttc = Math.round(((totals.grand||0)+tva)*100)/100;
    const payload = {
      ref, date: d,
      items: items.map(i=>({prodName:i.prodName,specs:i.specs||'',notes:i.notes||'',
        quantity:i.quantity,perUnit:i.perUnit,baseTotal:i.baseTotal})),
      totals: {sub:totals.sub,surAmt:totals.surAmt,del:totals.del,grand:totals.grand,tva,ttc},
      ta: ta||{}, shop: (typeof DB!=='undefined'&&DB?.shop)||{},
      waUrl: null, client: null, docType: 'devis',
    };
    try {
      await _req('POST', 'kote_quotes', {
        ref, status:'devis', client_nom:'', client_ice:'',
        total_ht: totals.grand||0, total_ttc: ttc, payload,
      });
    } catch(e) {
      if (e.name !== 'AbortError') console.warn('QUOTES.save failed:', e);
    }
  }

  /* ── Load last 80 quotes — Supabase or embedded JSON fallback ── */
  async function _load() {
    // Cancel any previous in-flight request
    if (_abortCtrl) _abortCtrl.abort();
    _abortCtrl = new AbortController();
    const signal = _abortCtrl.signal;

    const body = $('histBody');
    body.innerHTML = `<div class="hist-state">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"
        style="width:20px;height:20px;opacity:.4;animation:spin 1s linear infinite">
        <path d="M21 12a9 9 0 11-6.219-8.56"/>
      </svg>
      Chargement…
    </div>`;

    /* JSON mode — use embedded _quotes if available */
    if (DB_MOD.getSource() !== 'supabase') {
      if (window._jsonQuotes?.length) {
        _render(window._jsonQuotes);
      } else {
        body.innerHTML = `<div class="hist-state">Aucun devis dans ce fichier JSON.<br>
          <small style="font-weight:400;margin-top:.2rem;display:block;color:var(--t3)">
            Exportez depuis le mode Supabase pour inclure l'historique.</small></div>`;
      }
      return;
    }

    try {
      const res = await _req('GET', 'kote_quotes?select=*&order=created_at.desc&limit=80', null, signal);
      if (!res.ok) throw new Error(`Supabase ${res.status}`);
      const quotes = await res.json();
      if (!_isOpen) return;   // panel was closed while loading — discard
      _render(quotes);
    } catch(e) {
      if (e.name === 'AbortError') return;   // clean cancel — do nothing
      if (!_isOpen) return;
      body.innerHTML = `<div class="hist-state hist-err">
        ${IC.alert} Impossible de charger l'historique.<br>
        <small style="font-weight:400;margin-top:.25rem;display:block">${e.message}</small>
        <button class="btn btn-outline" style="margin-top:.6rem;font-size:.65rem;height:28px"
          onclick="QUOTES._reload()">Réessayer</button>
      </div>`;
    }
  }

  /* ── Render the quotes list ── */
  function _render(quotes) {
    const body = $('histBody');
    if (!quotes.length) {
      body.innerHTML = `<div class="hist-state">Aucun devis enregistré.</div>`;
      return;
    }
    body.innerHTML = quotes.map(q => {
      const payload = q.payload || {};
      const items   = Array.isArray(payload.items) ? payload.items
                    : Array.isArray(q.items)        ? q.items : [];
      const d = new Date(q.created_at).toLocaleDateString('fr-MA',
        {day:'2-digit', month:'2-digit', year:'numeric'});
      const t = new Date(q.created_at).toLocaleTimeString('fr-MA',
        {hour:'2-digit', minute:'2-digit'});
      const ttc = q.total_ttc || (q.total_ht * 1.20);
      const statusColor = q.status==='facture' ? 'var(--bl)' : 'var(--t3)';
      const itemsHtml = items.map(i => `
        <div class="hq-item">
          <span class="hq-item-name">
            <span class="hq-item-qty">${fmtN(i.quantity)}</span> ${i.prodName}
          </span>
          <span class="hq-item-price">${fmt(i.baseTotal)} DH</span>
        </div>`).join('');
      const clientLine = q.client_nom
        ? `<span class="hq-meta" style="color:var(--t2);font-weight:600">${q.client_nom}${q.client_ice?' · ICE '+q.client_ice:''}</span>`
        : '';
      const payloadEnc = encodeURIComponent(JSON.stringify({...payload, _dbId: q.id}));
      return `
        <div class="hq-card" id="hqc-${q.id}">
          <div class="hq-top" onclick="document.getElementById('hqc-${q.id}').classList.toggle('open')">
            <div class="hq-left">
              <span class="hq-ref">${q.ref}
                <span style="font-size:.58rem;font-weight:600;color:${statusColor};margin-left:4px;text-transform:capitalize">${q.status||'devis'}</span>
              </span>
              ${clientLine}
              <span class="hq-meta">${d} · ${t}</span>
            </div>
            <div class="hq-right">
              <span class="hq-ht">${fmt(q.total_ht)} DH HT</span>
              <span class="hq-ttc">${fmt(ttc)} DH TTC</span>
            </div>
          </div>
          <div class="hq-items" onclick="event.stopPropagation()">
            ${itemsHtml}
            <div style="display:flex;justify-content:flex-end;padding-top:.3rem;margin-top:.15rem;border-top:1px solid var(--bd)">
              <button onclick="QUOTES.openDoc('${q.id}')" style="background:var(--bl);color:#fff;border:none;border-radius:6px;
                padding:5px 12px;font-size:.65rem;font-weight:700;cursor:pointer;
                display:flex;align-items:center;gap:4px;font-family:inherit">
                <svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'
                  width='11' height='11' stroke-linecap='round' stroke-linejoin='round'>
                  <path d='M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z'/>
                  <polyline points='14 2 14 8 20 8'/>
                </svg>
                Ouvrir dans l'aperçu
              </button>
            </div>
          </div>
        </div>`;
    }).join('');
  }

  /* ── Open a saved quote in the Invoice previewer ── */
  function openDoc(dbId) {
    QUOTES.close();
    // Find the row we already have in memory (rendered list) — re-fetch if not
    _req('GET', `kote_quotes?id=eq.${dbId}&select=*&limit=1`)
      .then(r=>r.json())
      .then(rows=>{
        const row = rows[0]; if(!row) return;
        const p = row.payload||{};
        const opts = { dbId: row.id, docType: row.status||'devis' };
        if(p.client && (p.client.nom||p.client.id)) opts.client = p.client;
        INVOICE.open(p, opts);
      })
      .catch(e=>console.error('[QUOTES.openDoc]',e));
  }

  /* ── Open ── */
  function open() {
    if (_isOpen) return;   // already open — ignore duplicate calls
    _isOpen = true;
    $('histOverlay').classList.add('open');
    $('histDrawer').classList.add('open');
    _load();
  }

  /* ── Close ── */
  function close() {
    if (!_isOpen) return;
    _isOpen = false;
    // Cancel any pending fetch immediately
    if (_abortCtrl) { _abortCtrl.abort(); _abortCtrl = null; }
    $('histOverlay').classList.remove('open');
    $('histDrawer').classList.remove('open');
  }

  /* ── Reload (retry button) ── */
  function _reload() { _load(); }

  /* ── Escape key to close ── */
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && _isOpen) close(); });

  /* ── Stop clicks inside the drawer from hitting the overlay ── */
  document.addEventListener('DOMContentLoaded', () => {
    const drawer = $('histDrawer');
    if (drawer) drawer.addEventListener('click', e => e.stopPropagation());
  });

  return { save, open, close, openDoc, _reload };
})();
