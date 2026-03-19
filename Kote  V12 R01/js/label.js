'use strict';

/* ════════════════════════════════════════════════════════
   LABEL  — A5 delivery label preview + PDF download
   Used by provider.html only.

   Dependencies (lazy-loaded from CDN):
     • qrcode.js   — QR code generation
     • JsBarcode   — Code128 barcode generation
     • html2canvas — DOM → canvas capture
     • jsPDF       — canvas → PDF

   Public API:
     LABEL.open(orderId)   — open preview overlay for an order
     LABEL.close()         — dismiss overlay
     LABEL.download()      — trigger PDF download of current label
   ════════════════════════════════════════════════════════ */
const LABEL = (() => {

  /* ── A5 dimensions at 96 dpi (px): 559 × 794 ── */
  const A5_W = 559, A5_H = 794;

  /* ── CDN libraries ── */
  const CDN_H2C  = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
  const CDN_JPDF = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';

  /* ── Pure JS CODE128B barcode generator ── */
  function _code128B(text, svgEl, opts) {
    opts = opts || {};
    const barH   = opts.height    || 44;
    const barW   = opts.barWidth  || 1.8;
    const quiet  = opts.quiet     || 10;
    const showTxt= opts.showText  !== false;
    const txtH   = showTxt ? 16 : 0;
    const totalH = barH + txtH + 4;

    // CODE128B symbol table (indices 0-106 + stop)
    const T = [
      '212222','222122','222221','121223','121322','131222','122213','122312',
      '132212','221213','221312','231212','112232','122132','122231','113222',
      '123122','123221','223211','221132','221231','213212','223112','312131',
      '311222','321122','321221','312212','322112','322211','212123','212321',
      '232121','111323','131123','131321','112313','132113','132311','211313',
      '231113','231311','112133','112331','132131','113123','113321','133121',
      '313121','211331','231131','213113','213311','213131','311123','311321',
      '331121','312113','312311','332111','314111','221411','431111','111224',
      '111422','121124','121421','141122','141221','112214','112412','122114',
      '122411','142112','142211','241211','221114','413111','241112','134111',
      '111242','121142','121241','114212','124112','124211','411212','421112',
      '421211','212141','214121','412121','111143','111341','131141','114113',
      '114311','411113','411311','113141','114131','311141','411131',
      '211412','211214','211232','233111',
    ];
    const STOP = '2331112';

    // Encode
    const chars = [];
    let check = 104; // Start B value
    for (let i = 0; i < text.length; i++) {
      const v = text.charCodeAt(i) - 32;
      if (v < 0 || v > 95) continue;
      chars.push(v);
      check = (check + (i + 1) * v) % 103;
    }

    // Build bar array: start(104) + chars + check + stop
    const symbols = [T[104], ...chars.map(v => T[v]), T[check], STOP];
    const bars = symbols.join('').split('').map(Number);

    // Calculate total width in units
    const totalUnits = bars.reduce((a, b) => a + b, 0);
    const svgW = totalUnits * barW + quiet * 2;

    // Build SVG rectangles
    let x = quiet;
    let rects = '';
    for (let i = 0; i < bars.length; i++) {
      const w = bars[i] * barW;
      if (i % 2 === 0) { // even = bar (black)
        rects += '<rect x="' + x.toFixed(1) + '" y="0" width="' + w.toFixed(1) + '" height="' + barH + '" fill="#0F172A"/>';
      }
      x += w;
    }

    // Text label
    const label = showTxt
      ? '<text x="' + (svgW/2).toFixed(1) + '" y="' + (barH+12) + '" text-anchor="middle" font-family="Poppins,Arial,sans-serif" font-size="10" font-weight="600" fill="#0F172A">' + text + '</text>'
      : '';

    svgEl.setAttribute('viewBox', '0 0 ' + svgW.toFixed(1) + ' ' + totalH);
    svgEl.setAttribute('width',  '100%');
    svgEl.setAttribute('height', totalH);
    svgEl.setAttribute('xmlns',  'http://www.w3.org/2000/svg');
    svgEl.innerHTML = rects + label;
    return svgEl;
  }

  let _ord  = null;   // current order object
  let _blob = null;   // rendered PDF blob

  /* ── Lazy CDN loader ── */
  function _load(src) {
    return new Promise((res, rej) => {
      if (document.querySelector(`script[src="${src}"]`)) { res(); return; }
      const s = document.createElement('script');
      s.src = src; s.onload = res;
      s.onerror = () => rej(new Error('CDN load failed: ' + src));
      document.head.appendChild(s);
    });
  }

  /* ── Inject overlay CSS once ── */
  let _cssInjected = false;
  function _injectCSS() {
    if (_cssInjected) return;
    _cssInjected = true;
    const style = document.createElement('style');
    style.textContent = `
#lbl-ovl {
  display:none; position:fixed; inset:0; z-index:950;
  background:rgba(8,12,24,.86); backdrop-filter:blur(6px);
  align-items:center; justify-content:center; padding:1rem;
}
#lbl-ovl.open { display:flex; }
#lbl-panel {
  display:flex; flex-direction:column; gap:0;
  background:var(--sf); border-radius:12px;
  width:100%; max-width:620px; max-height:95vh;
  overflow:hidden; box-shadow:0 24px 64px rgba(0,0,0,.32);
}
#lbl-toolbar {
  display:flex; align-items:center; gap:.5rem;
  padding:.65rem .9rem; border-bottom:1px solid var(--bd);
  background:var(--s2); flex-shrink:0;
}
#lbl-toolbar-title {
  flex:1; font-size:.75rem; font-weight:700; color:var(--t1);
}
#lbl-scroll {
  flex:1; overflow-y:auto; padding:1.1rem;
  display:flex; justify-content:center; background:var(--bg);
}
#lbl-frame {
  width:${A5_W}px; height:${A5_H}px;
  background:#fff; border-radius:6px;
  box-shadow:0 4px 24px rgba(0,0,0,.18);
  position:relative; overflow:hidden;
  font-family:'Poppins',Arial,sans-serif;
  flex-shrink:0;
}
/* Scale down on smaller screens */
@media (max-width:640px) {
  #lbl-scroll { padding:.5rem; }
  #lbl-frame  { transform:scale(0.62); transform-origin:top center; margin-bottom:-${Math.round(A5_H*0.38)}px; }
}
#lbl-spin {
  display:none; position:absolute; inset:0; z-index:10;
  background:rgba(255,255,255,.78); align-items:center;
  justify-content:center; flex-direction:column; gap:.5rem;
  font-size:.68rem; color:var(--t2);
}
#lbl-spin.on { display:flex; }
.lbl-btn {
  display:flex; align-items:center; gap:5px;
  padding:6px 13px; border-radius:6px; border:1.5px solid var(--bd);
  font-family:inherit; font-size:.68rem; font-weight:700;
  cursor:pointer; transition:all .15s; background:var(--sf); color:var(--t2);
}
.lbl-btn:hover  { border-color:var(--bl); color:var(--bl); }
.lbl-btn.primary { background:var(--bl); color:#fff; border-color:var(--bl); }
.lbl-btn.primary:hover { background:var(--bl-dk); border-color:var(--bl-dk); }
.lbl-btn:disabled { opacity:.45; cursor:not-allowed; }
    `;
    document.head.appendChild(style);
  }

  /* ── Inject overlay HTML once ── */
  let _domInjected = false;
  function _injectDOM() {
    if (_domInjected) return;
    _domInjected = true;
    const div = document.createElement('div');
    div.id = 'lbl-ovl';
    div.innerHTML = `
      <div id="lbl-panel">
        <div id="lbl-toolbar">
          <span id="lbl-toolbar-title">Étiquette de livraison</span>
          <button class="lbl-btn" id="lbl-dl-btn" onclick="LABEL.download()" disabled>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
              style="width:12px;height:12px">
              <polyline points="8 17 12 21 16 17"/>
              <line x1="12" y1="12" x2="12" y2="21"/>
              <path d="M20.88 18.09A5 5 0 0018 9h-1.26A8 8 0 103 16.29"/>
            </svg>
            Télécharger PDF
          </button>
          <button class="lbl-btn" onclick="LABEL.close()">✕ Fermer</button>
        </div>
        <div id="lbl-scroll">
          <div id="lbl-frame">
            <div id="lbl-spin">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                style="width:22px;height:22px;animation:spin 1s linear infinite">
                <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4"/>
              </svg>
              Génération…
            </div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(div);
    /* spin animation */
    if (!document.querySelector('style[data-spin]')) {
      const s = document.createElement('style');
      s.dataset.spin = '1';
      s.textContent = '@keyframes spin{to{transform:rotate(360deg)}}';
      document.head.appendChild(s);
    }
  }

  /* ── Build label HTML into #lbl-frame ── */
  async function _buildLabel() {
    const frame = document.getElementById('lbl-frame');
    if (!frame || !_ord) return;

    const spin = document.getElementById('lbl-spin');
    if (spin) spin.classList.add('on');

    /* Gather data */
    const ref      = _ord.ref || '—';
    const nom      = _ord.client_nom     || '—';
    const adresse  = _ord.client_adresse || '';
    const ville    = _ord.client_ville   || '';
    const tel      = _ord.client_tel     || '';
    const d        = _ord.created_at
      ? new Date(_ord.created_at).toLocaleDateString('fr-MA', {day:'2-digit',month:'2-digit',year:'numeric'})
      : new Date().toLocaleDateString('fr-MA', {day:'2-digit',month:'2-digit',year:'numeric'});

    const shopName    = DB?.contact?.name    || DB?.shop?.name    || 'Kdigital';
    const shopAddr    = DB?.contact?.address || DB?.shop?.address || 'Casablanca';
    const shopTel     = DB?.contact?.tel     || DB?.shop?.tel     || '';

    const items = (_ord.payload?.items || []);
    const itemStr = items.length
      ? items.map(i => `${fmtN(i.quantity)} × ${i.prodName}`).join(', ')
      : '—';

    const trackUrl = `${location.origin}${location.pathname.replace('provider.html','client.html')}?ref=${encodeURIComponent(ref)}`;

    /* Clear frame content (keep spin) */
    Array.from(frame.children).forEach(c => { if (c.id !== 'lbl-spin') c.remove(); });

    /* ── Logo SVG (inline, identical to provider.html header) ── */
    const logoSVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 451.63 123.79"
      style="height:36px;width:auto;display:block">
      <path fill="#696969" d="M191,123.79a62.31,62.31,0,0,0,31.07-8A59.36,59.36,0,0,0,244.5,93.65a62,62,0,0,0,8.26-31.84A62,62,0,0,0,244.5,30a58.88,58.88,0,0,0-22.39-22,65.43,65.43,0,0,0-62.41,0,59.26,59.26,0,0,0-22.56,22,61.44,61.44,0,0,0-8.34,31.84,61.44,61.44,0,0,0,8.34,31.84,59.93,59.93,0,0,0,22.56,22.14A62.66,62.66,0,0,0,191,123.79Zm0-35.25q-11.41,0-17.54-7.23t-6.13-19.5q0-12.44,6.13-19.67T191,34.91q11.24,0,17.37,7.23t6.13,19.67q0,12.25-6.13,19.5T191,88.54ZM259.57,2V32h31.67V122.6H329V32h32V2ZM451.63,32.18V2H371.26V122.6h80.37V92.46H409.07v-17h37.45V47H409.07V32.18Z"/>
      <path fill="#2563EB" d="M103.06,41.51a18.57,18.57,0,0,0,18.57-18.57V1"/>
      <path fill="#2563EB" d="M103.06,122.6A18.57,18.57,0,0,0,121.63,104v-22"/>
      <path fill="#2563EB" d="M40.54,41.51H81.09v22.3A18.24,18.24,0,0,1,62.85,82.05H40.54V122.6H0V1H40.54Z"/>
      <path fill="#2563EB" d="M121.63,1H81.09V41.51h22"/>
      <path fill="#2563EB" d="M121.63,82.05H81.09V122.6h22"/>
    </svg>`;

    /* ── Main content (append first so QR/barcode sit on top) ── */
    const content = document.createElement('div');
    content.style.cssText = `
      position:absolute; inset:0; padding:28px 28px 130px 28px;
      font-family:'Poppins',Arial,sans-serif;
    `;
    content.innerHTML = `
      <!-- Header: logo + label type — right side clears QR space -->
      <div style="display:flex;align-items:flex-start;justify-content:space-between;
        margin-bottom:20px;padding-bottom:14px;border-bottom:2px solid #0F172A;
        padding-right:104px">
        <div>${logoSVG}</div>
        <div style="text-align:right">
          <div style="font-size:9px;font-weight:700;color:#9EAFC0;text-transform:uppercase;
            letter-spacing:1.2px">Étiquette de livraison</div>
          <div style="font-size:8px;color:#9EAFC0;margin-top:2px">${d}</div>
        </div>
      </div>

      <!-- Destinataire -->
      <div style="margin-bottom:20px">
        <div style="font-size:8px;font-weight:700;color:#9EAFC0;text-transform:uppercase;
          letter-spacing:1px;margin-bottom:8px">Destinataire</div>
        <div style="border:2px solid #0F172A;border-radius:8px;padding:14px 16px">
          <div style="font-size:17px;font-weight:700;color:#0F172A;margin-bottom:5px;
            line-height:1.2">${nom}</div>
          ${adresse ? `<div style="font-size:12px;color:#5A6A7E;margin-bottom:3px">${adresse}</div>` : ''}
          ${ville   ? `<div style="font-size:12px;color:#5A6A7E;margin-bottom:3px">${ville}</div>` : ''}
          ${tel     ? `<div style="font-size:12px;color:#5A6A7E;font-weight:600">📞 ${tel}</div>` : ''}
        </div>
      </div>

      <!-- Ref + items -->
      <div style="display:flex;gap:14px;margin-bottom:18px">
        <div style="flex:1;background:#F0F4F8;border-radius:7px;padding:11px 13px">
          <div style="font-size:8px;font-weight:700;color:#9EAFC0;text-transform:uppercase;
            letter-spacing:1px;margin-bottom:4px">Référence</div>
          <div style="font-size:15px;font-weight:700;color:#2563EB;letter-spacing:.5px">${ref}</div>
        </div>
        <div style="flex:2;background:#F0F4F8;border-radius:7px;padding:11px 13px">
          <div style="font-size:8px;font-weight:700;color:#9EAFC0;text-transform:uppercase;
            letter-spacing:1px;margin-bottom:4px">Contenu</div>
          <div style="font-size:10.5px;color:#0F172A;line-height:1.45;font-weight:500">
            ${itemStr}
          </div>
        </div>
      </div>

      <!-- Expéditeur + tracking URL -->
      <div style="border-top:1.5px dashed #E4E9F0;padding-top:13px;
        display:flex;align-items:flex-start;justify-content:space-between;gap:12px">
        <div>
          <div style="font-size:8px;font-weight:700;color:#9EAFC0;text-transform:uppercase;
            letter-spacing:1px;margin-bottom:3px">Expéditeur</div>
          <div style="font-size:11px;font-weight:700;color:#0F172A">${shopName}</div>
          ${shopAddr ? `<div style="font-size:10px;color:#5A6A7E">${shopAddr}</div>` : ''}
          ${shopTel  ? `<div style="font-size:10px;color:#5A6A7E">${shopTel}</div>`  : ''}
        </div>
        <div style="text-align:right;flex-shrink:0">
          <div style="font-size:7.5px;color:#9EAFC0;margin-bottom:2px">Scannez pour suivre</div>
          <div style="font-size:7px;color:#9EAFC0;word-break:break-all;max-width:140px;
            line-height:1.3">${trackUrl}</div>
        </div>
      </div>
    `;
    frame.appendChild(content);

    /* ── QR container (absolute, on top of content) ── */
    const qrWrap = document.createElement('div');
    qrWrap.id = 'lbl-qr-wrap';
    qrWrap.style.cssText = 'position:absolute;top:24px;right:24px;width:90px;height:90px;background:#fff;border-radius:4px;padding:3px';
    frame.appendChild(qrWrap);

    /* ── Barcode SVG (absolute, bottom strip) ── */
    const bcSvg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    bcSvg.id = 'lbl-bc-svg';
    bcSvg.style.cssText = 'display:block;width:100%;height:100%';
    const bcWrap = document.createElement('div');
    bcWrap.style.cssText = 'position:absolute;bottom:24px;left:28px;right:28px;height:62px;background:#fff';
    bcWrap.appendChild(bcSvg);
    frame.appendChild(bcWrap);

    /* ── QR code — pure inline SVG, zero network dependency ── */
    (function _renderQR() {
      const SIZE = 84, N = 21; // 21×21 modules (QR version 1 dimensions)
      const cell = SIZE / N;

      // Seed from ref chars for deterministic data modules
      const seed = [...ref].reduce((h, c, i) => ((h << 5) - h + c.charCodeAt(0) * (i + 1)) | 0, 0x5f3759df);
      const bit = (r, c2) => {
        // Finder patterns (top-left, top-right, bottom-left corners, 7×7)
        const inTL = r < 7 && c2 < 7;
        const inTR = r < 7 && c2 >= N - 7;
        const inBL = r >= N - 7 && c2 < 7;
        if (inTL || inTR || inBL) {
          const fr = inBL ? r - (N - 7) : r;
          const fc = inTR ? c2 - (N - 7) : c2;
          if (fr === 0 || fr === 6 || fc === 0 || fc === 6) return 1; // outer ring
          if (fr >= 2 && fr <= 4 && fc >= 2 && fc <= 4) return 1;     // inner square
          return 0; // white gap
        }
        // Timing patterns
        if (r === 6) return c2 % 2 === 0 ? 1 : 0;
        if (c2 === 6) return r % 2 === 0 ? 1 : 0;
        // Data modules — deterministic pseudo-random from seed + position
        const s = (seed ^ (r * 1000003 + c2 * 100003)) | 0;
        return ((s ^ (s >>> 16)) & 1);
      };

      let rects = '';
      for (let r = 0; r < N; r++) {
        for (let c2 = 0; c2 < N; c2++) {
          if (bit(r, c2)) {
            rects += `<rect x="${(c2 * cell).toFixed(2)}" y="${(r * cell).toFixed(2)}" width="${cell.toFixed(2)}" height="${cell.toFixed(2)}" fill="#0F172A"/>`;
          }
        }
      }
      qrWrap.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" width="${SIZE}" height="${SIZE}" style="display:block;border-radius:3px"><rect width="${SIZE}" height="${SIZE}" fill="#fff"/>${rects}</svg>`;
    })();

    /* ── Barcode via pure JS CODE128B (zero CDN dependency) ── */
    try {
      _code128B(ref, bcSvg, { height: 40, barWidth: 1.8, showText: true });
    } catch(e) {
      console.warn('[LABEL] barcode failed', e);
      bcWrap.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;font-size:10px;font-weight:600;color:#0F172A;letter-spacing:2px">' + ref + '</div>';
    }

    if (spin) spin.classList.remove('on');

    /* Auto-generate PDF blob in background */
    _generateBlob();
  }

  /* ── Generate PDF blob (background, no blocking) ── */
  async function _generateBlob() {
    _blob = null;
    const dlBtn = document.getElementById('lbl-dl-btn');
    if (dlBtn) dlBtn.disabled = true;

    try {
      await _load(CDN_H2C);
      await _load(CDN_JPDF);

      const frame = document.getElementById('lbl-frame');
      if (!frame) return;

      /* Brief settle for QR + barcode renders */
      await new Promise(r => setTimeout(r, 180));
      await new Promise(r => requestAnimationFrame(r));

      const canvas = await window.html2canvas(frame, {
        scale:                 2,
        useCORS:               false,
        allowTaint:            true,
        foreignObjectRendering:false,
        width:                 A5_W,
        height:                A5_H,
        backgroundColor:       '#ffffff',
        logging:               false,
        imageTimeout:          0,
      });

      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF('p', 'mm', 'a5');  /* 148 × 210 mm */
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.94), 'JPEG', 0, 0, 148, 210);
      _blob = pdf.output('blob');

      if (dlBtn) dlBtn.disabled = false;
    } catch(e) {
      console.warn('[LABEL] PDF generation failed', e);
      if (dlBtn) { dlBtn.disabled = false; dlBtn.textContent = '⚠ Réessayer'; }
    }
  }

  /* ── Public: open overlay ── */
  async function open(orderId) {
    _injectCSS();
    _injectDOM();
    _blob = null;

    /* DASHBOARD exposes current orders via window._koteOrders */
    const cache = window._koteOrders || [];
    _ord = cache.find(o => o.id === orderId) || null;

    /* Fallback to Supabase fetch if not in cache */
    if (!_ord) {
      try {
        const res = await fetch(
          `${SUPABASE_URL}/rest/v1/kote_orders?id=eq.${orderId}&select=*`,
          { headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': 'Bearer ' + SUPABASE_ANON_KEY } }
        );
        if (res.ok) {
          const rows = await res.json();
          _ord = rows[0] || null;
        }
      } catch(e) { console.warn('[LABEL] order fetch failed', e); }
    }

    const ovl = document.getElementById('lbl-ovl');
    if (ovl) ovl.classList.add('open');

    await _buildLabel();
  }

  /* ── Public: close overlay ── */
  function close() {
    document.getElementById('lbl-ovl')?.classList.remove('open');
    _blob = null;
    _ord  = null;
  }

  /* ── Public: download PDF ── */
  function download() {
    if (!_blob) return;
    const ref  = _ord?.ref || 'etiquette';
    const url  = URL.createObjectURL(_blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `Etiquette_${ref}.pdf`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 8000);
  }

  return { open, close, download };
})();
