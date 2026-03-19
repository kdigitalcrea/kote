'use strict';

/* ════════════════════════════════════════════════════════
   SECTIONS  — config form block registry
   Each entry: { html(prod, sel, db, entry) => string,
                 defaults?(prod, sel, db, entry) }
   ════════════════════════════════════════════════════════ */
const SECTIONS = (() => {
  const registry = {};
  const reg = (id, def) => { registry[id] = def; };

  /* ── Shared overflow state helper (used by chipList + pillList) ──
     Returns { visible, rest, selInRest, expanded } for any list > 6 items */
  function _overflowState(items, key, selVal) {
    const expanded  = !!curSel[key];
    const visible   = expanded ? items : items.slice(0, 5);
    const rest      = items.slice(5);
    const selInRest = !expanded && rest.some(it => it.id === selVal);
    return { expanded, visible, rest, selInRest };
  }

  /* Stable key from an onclick string — strips non-alphanum, caps at 12 chars */
  const _ovfKey = onclick => '_ovf_' + onclick.replace(/[^a-z0-9]/gi, '').slice(0, 12);

  /* ── Chip list (label + small dims line) with optional overflow ── */
  const chipList = (items, selVal, onclick, extraClass = '') => {
    const mkChip = it => {
      const dimsDisplay = (it.w && it.h) ? `${it.w}×${it.h} mm` : (it.dims || it.desc || '—');
      return `<div class="opt chip${selVal === it.id ? ' on' : ''} ${extraClass}" onclick="${onclick}('${it.id}')">
        <strong>${it.label}</strong><small>${dimsDisplay}</small>
      </div>`;
    };
    if (items.length <= 6) return `<div class="chips">${items.map(mkChip).join('')}</div>`;
    const key = _ovfKey(onclick);
    const { expanded, visible, rest, selInRest } = _overflowState(items, key, selVal);
    return `<div class="chips">
      ${visible.map(mkChip).join('')}
      ${!expanded ? `<div class="opt chip chip-spec-trigger${selInRest ? ' on' : ''}" onclick="UI.expandList('${key}')">
        <strong>+${rest.length} autres</strong>
      </div>` : ''}
    </div>`;
  };

  /* ── Pill list (label only) with optional overflow ── */
  const pillList = (items, selVal, onclick) => {
    const mkPill = it =>
      `<div class="opt pill${selVal === it.id ? ' on' : ''}" onclick="${onclick}('${it.id}')">${it.label}</div>`;
    if (items.length <= 6) return `<div class="pills">${items.map(mkPill).join('')}</div>`;
    const key = _ovfKey(onclick);
    const { expanded, visible, rest, selInRest } = _overflowState(items, key, selVal);
    return `<div class="pills">
      ${visible.map(mkPill).join('')}
      ${!expanded ? `<div class="opt pill${selInRest ? ' on' : ''}" onclick="UI.expandList('${key}')">+${rest.length} autres</div>` : ''}
    </div>`;
  };

  /* ── Custom size (mm) inputs ── */
  const customSizeInputs = (sel, wLabel = 'Largeur (mm)', hLabel = 'Hauteur (mm)', wPh = 'ex: 85', hPh = 'ex: 55') =>
    `<div class="custom-row">
      <div class="inp-wrap"><label class="inp-lbl">${wLabel}</label>
        <input type="number" class="inp" id="cW" placeholder="${wPh}" oninput="UI.customSizeMM()"
          value="${sel.sizeObj?.id === 'custom' ? sel.sizeObj.w || '' : ''}"></div>
      <div class="inp-wrap"><label class="inp-lbl">${hLabel}</label>
        <input type="number" class="inp" id="cH" placeholder="${hPh}" oninput="UI.customSizeMM()"
          value="${sel.sizeObj?.id === 'custom' ? sel.sizeObj.h || '' : ''}"></div>
    </div>`;

  /* ── Custom quantity slide-in block ── */
  const qtyCustomBlock = (sel, wrapId = 'qtyCustomWrap', inpId = 'qtyInp', onInput = 'UI.qtyCustom(this.value)') =>
    `<div class="disc on" id="${wrapId}" style="max-height:${sel.customQty ? '50px' : '0'};margin-top:.22rem">
      <div class="qty-custom-row">
        <span class="qty-custom-lbl">Quantité :</span>
        <input type="number" class="inp" style="flex:1" id="${inpId}" min="1" placeholder="ex: 750"
          value="${sel.customQty ? sel.quantity : ''}" oninput="${onInput}">
      </div>
    </div>`;

  /* ════════════════════════════════════════════════════════
     SIZE
  ════════════════════════════════════════════════════════ */
  reg('size', {
    html: (p, s, db, entry) => {
      const sizes = entry?.config?.items || p.sizes || [];
      return `<div>
        <div class="s-lbl">Format</div>
        ${chipList(sizes, s.size, "fSel.bind(null,'size')")}
        ${s.size === 'custom' ? customSizeInputs(s) : ''}
      </div>`;
    },
    defaults: (p, s, db, entry) => {
      const sizes = entry?.config?.items || p.sizes || [];
      if (!s.size && sizes.length) { s.size = sizes[0].id; s.sizeObj = sizes[0]; }
    }
  });

  /* ════════════════════════════════════════════════════════
     PAPER
  ════════════════════════════════════════════════════════ */
  reg('paper', {
    html: (p, s, db, entry) => {
      const cfg        = entry?.config || {};
      let allowedIds   = cfg.allowed != null ? cfg.allowed : (p.paper_stocks || []);
      let specialIds   = cfg.special != null ? cfg.special : (p.paper_stocks_special || []);

      // No restrictions configured → show all DB papers
      const noRestrictions = !allowedIds.length && !specialIds.length;
      if (noRestrictions) {
        allowedIds = db.paper_stocks.filter(x => !x.special).map(x => x.id);
        specialIds = db.paper_stocks.filter(x => x.special).map(x => x.id);
      }
      // Explicit product overrides: always show all papers for these products
      const showAll = noRestrictions || ['flyer', 'depliant'].includes(p.id);

      if (showAll) {
        const std      = db.paper_stocks.filter(ps => !ps.special);
        const spc      = db.paper_stocks.filter(ps => ps.special);
        const FEATURED = ['135g', '170g', '250g'];
        const featured    = std.filter(ps => FEATURED.some(g => ps.label.startsWith(g)));
        const others      = std.filter(ps => !FEATURED.some(g => ps.label.startsWith(g)));
        const allOthers   = [...others, ...spc];
        const othersOpen  = allOthers.some(ps => ps.id === s.paper) || !!s.specOpen;
        return `<div>
          <div class="s-lbl">Support papier</div>
          <div class="chips">
            ${featured.map(ps => `<div class="opt chip${s.paper === ps.id ? ' on' : ''}" onclick="fSel('paper','${ps.id}')">
              <strong>${ps.label}</strong><small>${ps.desc}</small></div>`).join('')}
            <div class="opt chip chip-spec-trigger${othersOpen ? ' on' : ''}" onclick="UI.toggleSpecPaper()">
              <strong>Autres…</strong>
            </div>
          </div>
          <div class="spec-sub${othersOpen ? ' on' : ''}">
            <div class="chips">${allOthers.map(ps =>
              `<div class="opt chip${ps.special ? ' chip-sp' : ''}${s.paper === ps.id ? ' on' : ''}" onclick="fSel('paper','${ps.id}')">
                <strong>${ps.label}</strong><small>${ps.desc}</small></div>`).join('')}
            </div>
          </div>
        </div>`;
      }

      const prodStd   = db.paper_stocks.filter(ps => !ps.special && allowedIds.includes(ps.id));
      const prodSpc   = db.paper_stocks.filter(ps => specialIds.includes(ps.id));
      const specOpen  = prodSpc.some(ps => ps.id === s.paper) || !!s.specOpen;

      if (!prodSpc.length) {
        return `<div><div class="s-lbl">Support papier</div>${chipList(prodStd, s.paper, "fSel.bind(null,'paper')")}</div>`;
      }
      return `<div>
        <div class="s-lbl">Support papier</div>
        <div class="chips">
          ${prodStd.map(ps => `<div class="opt chip${s.paper === ps.id ? ' on' : ''}" onclick="fSel('paper','${ps.id}')">
            <strong>${ps.label}</strong><small>${ps.desc}</small></div>`).join('')}
          <div class="opt chip chip-spec-trigger${specOpen ? ' on' : ''}" onclick="UI.toggleSpecPaper()" title="Papiers spéciaux">
            <strong>✶ Spéciaux</strong>
          </div>
        </div>
        <div class="spec-sub${specOpen ? ' on' : ''}">
          <div class="chips">${prodSpc.map(ps =>
            `<div class="opt chip chip-sp${s.paper === ps.id ? ' on' : ''}" onclick="fSel('paper','${ps.id}')">
              <strong>${ps.label}</strong><small>${ps.desc}</small></div>`).join('')}
          </div>
        </div>
      </div>`;
    }
  });

  // Paper defaults — attached after registration to keep html/defaults adjacent is less confusing
  // than a separate IIFE mutating the registry entry
  registry['paper'].defaults = (p, s, db, entry) => {
    if (s.paper) return;
    const cfg = entry?.config || {};
    let allowedIds = cfg.allowed != null ? cfg.allowed : (p.paper_stocks || []);
    if (!allowedIds.length) allowedIds = db.paper_stocks.filter(x => !x.special).map(x => x.id);
    const first = db.paper_stocks.find(ps => allowedIds.includes(ps.id));
    if (first) s.paper = first.id;
  };

  /* ════════════════════════════════════════════════════════
     SIDES
  ════════════════════════════════════════════════════════ */
  reg('sides', {
    html: (p, s, db, entry) => {
      // If entry.config.sides is explicitly set, respect it.
      // If the module is present but config is empty → show BOTH options
      // (admin intentionally placed it; product-level p.sides restriction is for products that truly have no choice)
      const cfgSides  = entry?.config?.sides;
      const sideCfg   = (cfgSides?.length ? cfgSides : null);
      const hasSingle = !sideCfg || sideCfg.includes('single');
      const hasDouble = !sideCfg || sideCfg.includes('double');
      return `<div><div class="s-lbl">Impression</div>
        <div class="seg">
          ${hasSingle ? `<button class="seg-btn${s.sides === 'single' ? ' on' : ''}" onclick="fSel('sides','single')">
            <span class="seg-ico"><span class="seg-p"></span></span>Recto
          </button>` : ''}
          ${hasDouble ? `<button class="seg-btn${s.sides === 'double' ? ' on' : ''}" onclick="fSel('sides','double')">
            <span class="seg-ico"><span class="seg-p"></span><span class="seg-p"></span></span>R/V
          </button>` : ''}
        </div></div>`;
    },
    defaults: (p, s, db, entry) => {
      const cfgSides = entry?.config?.sides;
      const sideCfg  = cfgSides?.length ? cfgSides : null;
      // Default to first configured option, or 'single' if both available
      s.sides = sideCfg?.[0] || 'single';
    }
  });

  /* ════════════════════════════════════════════════════════
     LAM
  ════════════════════════════════════════════════════════ */
  reg('lam', {
    html: (p, s, db, entry) => {
      let allowedIds = entry?.config?.allowed ?? (p.finishes_lam || []);
      if (!allowedIds.length) allowedIds = (db.finishes || []).filter(f => f.id !== 'none').map(f => f.id);
      const lamPills = allowedIds.map(id => db.finishes.find(x => x.id === id)).filter(Boolean);
      // Only show "Autre finitions" if there are actual addon items configured AND resolvable in DB
      const addonIds = entry?.config?.addon ?? (p.finishes_addon || []);
      const hasAddon = addonIds.length > 0 && (db.finishes_addon || []).some(f => addonIds.includes(f.id));
      return `<div>
        <div class="s-lbl">Finition</div>
        <div class="pills">
          ${lamPills.map(it => `<div class="opt pill${s.lam === it.id ? ' on' : ''}" onclick="fSel('lam','${it.id}')">${it.label}</div>`).join('')}
          ${hasAddon ? `<div class="opt pill${s.addonOpen ? ' on' : ''}" onclick="UI.toggleFinition()">Autre finitions</div>` : ''}
        </div>
      </div>`;
    },
    defaults: (p, s, db, entry) => {
      let allowedIds = entry?.config?.allowed ?? (p.finishes_lam || []);
      if (!allowedIds.length) allowedIds = (db.finishes || []).filter(f => f.id !== 'none').map(f => f.id);
      s.lam = allowedIds[0] || 'none';
    }
  });

  /* ════════════════════════════════════════════════════════
     ADDON
  ════════════════════════════════════════════════════════ */
  reg('addon', {
    html: (p, s, db, entry) => {
      const allowedIds = entry?.config?.allowed ?? (p.finishes_addon || []);
      const all     = (db.finishes_addon || []).filter(f => allowedIds.includes(f.id));
      const special = all.filter(f => f.group === 'special');
      const fac     = all.filter(f => f.group === 'faconnage');
      if (!all.length) return '';

      const specGrid = special.length ? `
        <div class="sg-lbl">Finitions spéciales</div>
        <div class="fin-grid-v2">${special.map(f => {
          const on = (s.addons || []).includes(f.id);
          const fc = s.addonFaces?.[f.id] || 1;
          return `<div class="opt fin-cell-v2${on ? ' on' : ''}">
            <div class="fin-cell-top" onclick="fSel('addon','${f.id}')">
              <span class="fin-cell-lbl">${f.label}</span>
              <div class="tog${on ? ' on' : ''}"></div>
            </div>
            ${on ? `<div class="fin-cell-faces">
              <div class="face-pill${fc === 1 ? ' on' : ''}" onclick="event.stopPropagation();UI.addonFaces('${f.id}',1)">1 face</div>
              <div class="face-pill${fc === 2 ? ' on' : ''}" onclick="event.stopPropagation();UI.addonFaces('${f.id}',2)">2 faces</div>
            </div>` : ''}
          </div>`;
        }).join('')}</div>` : '';

      const facGrid = fac.length ? `
        <div class="sg-lbl"${special.length ? ' style="margin-top:.45rem"' : ''}>Façonnage</div>
        <div class="fac-grid">${fac.map(f => {
          const on = (s.addons || []).includes(f.id);
          return `<div class="opt fac-cell${on ? ' on' : ''}" onclick="fSel('addon','${f.id}')">
            <span>${f.label}</span><div class="tog${on ? ' on' : ''}"></div></div>`;
        }).join('')}</div>` : '';

      const show = !!s.addonOpen;
      return `<div class="addon-wrap${show ? ' on' : ''}" id="addonWrap" style="max-height:${show ? '600px' : '0'}">
        <div>
          <div class="s-lbl">Finitions &amp; façonnage</div>
          <div class="fin-wrap"><div class="fin-section">${specGrid}${facGrid}</div></div>
        </div>
      </div>`;
    }
  });

  /* ════════════════════════════════════════════════════════
     QTY
  ════════════════════════════════════════════════════════ */
  reg('qty', {
    html: (p, s, db, entry) => {
      const all      = entry?.config?.items || p.quantities || [];
      const isCustom = s.customQty;

      // Offset pill — compute sheets to check eligibility
      const offPill = (() => {
        const off = db.offset;
        if (!off || off.enabled === false || !s.quantity) return { inline: '', below: '' };
        // Allow products to override offset min via qty entry config (e.g. sac starts at 500)
        const offMin = entry?.config?.offset_min ?? off.min_sheets ?? 1000;
        // Sac uses sacW/sacH directly, other products need sizeObj
        const isSac = p.id === 'sac-shopping' || p.product_type === 'sac';
        const fitW  = isSac ? (s.sacW || 0) : s.sizeObj?.w;
        const fitH  = isSac ? (s.sacH || 0) : s.sizeObj?.h;
        if (!isSac && !s.sizeObj) return { inline: '', below: '' };
        const isEnvLocal = p.id === 'enveloppe';
        const fit    = ((!fitW || !fitH) || isEnvLocal) ? { n: 1 } : CALC.sheetFit(fitW, fitH, db.sheet);
        const sheets = Math.ceil(s.quantity / fit.n);
        if (sheets < offMin) return { inline: '', below: '' };
        const active = !!s.useOffset;
        const pill   = `<button class="opt qty-btn offset-pill${active ? ' active' : ''}" onclick="UI.toggleOffset()" title="${active ? 'Basculer vers Numérique' : 'Basculer vers Offset'}">Offset</button>`;
        if (!active) return { inline: pill, below: '' };
        const colors      = s.offsetColors || 4;
        const colorPicker = `<div class="offset-colors">
          <div class="offset-colors-lbl">Nombre de couleurs :</div>
          <div class="seg">${[1,2,3,4,5,6].map(n =>
            `<button class="seg-btn${colors === n ? ' on' : ''}" onclick="UI.setOffsetColors(${n})" title="${n} couleur${n > 1 ? 's' : ''}">${n}</button>`
          ).join('')}</div>
        </div>`;
        return { inline: pill, below: colorPicker };
      })();

      const btns = (qtys, expanded, rest) => {
        const selInRest = !expanded && !isCustom && rest.includes(s.quantity);
        return `${qtys.map(q => `<button class="opt qty-btn${s.quantity === q && !isCustom ? ' on' : ''}" onclick="UI.qty(${q})">${fmtN(q)}</button>`).join('')}
          ${!expanded && rest.length ? `<button class="opt qty-btn${selInRest ? ' on' : ''}" onclick="UI.expandList('_qtyExpanded')">+${rest.length} autres</button>` : ''}
          <button class="opt qty-btn${isCustom ? ' on' : ''}" onclick="UI.qtyCustomOpen()">Personnalisé…</button>
          ${offPill.inline}`;
      };

      if (all.length <= 6) {
        return `<div>
          <div class="s-lbl">Quantité</div>
          <div class="qty-row">${btns(all, true, [])}</div>
          ${qtyCustomBlock(s)}
          ${offPill.below}
        </div>`;
      }
      const expanded = !!s._qtyExpanded;
      const visible  = expanded ? all : all.slice(0, 5);
      const rest     = all.slice(5);
      return `<div>
        <div class="s-lbl">Quantité</div>
        <div class="qty-row">${btns(visible, expanded, rest)}</div>
        ${qtyCustomBlock(s)}
        ${offPill.below}
      </div>`;
    },
    defaults: (p, s, db, entry) => {
      const qtys = entry?.config?.items || p.quantities || [];
      if (!s.quantity && qtys.length) s.quantity = qtys[0];
    }
  });

  /* ════════════════════════════════════════════════════════
     NOTES
  ════════════════════════════════════════════════════════ */
  reg('notes', {
    html: (p, s) => {
      const filled = !!(s.notes && s.notes.trim());
      return `<div>
        <div class="notes-acc${filled ? ' open' : ''}" id="notesAcc">
          <div class="notes-hdr" onclick="UI.toggleNotes()">
            <div class="notes-hdr-l">${IC['file-plus']} Notes &amp; instructions
              ${filled ? `<span style="font-size:.58rem;color:var(--bl);font-weight:600">(rempli)</span>` : ''}
            </div>
            <div class="notes-chev">${IC['chev-d']}</div>
          </div>
          <div class="notes-body"><div class="notes-inner">
            <textarea class="inp notes-ta" placeholder="Instructions, gabarit, Pantone, fichiers…"
              oninput="curSel.notes=this.value">${s.notes || ''}</textarea>
          </div></div>
        </div>
      </div>`;
    }
  });

  /* ════════════════════════════════════════════════════════
     DEPL-FORMAT
  ════════════════════════════════════════════════════════ */
  reg('depl-format', {
    html: (p, s, db, entry) => {
      const sizes = entry?.config?.items || p.sizes || [];
      return `<div>
        <div class="s-lbl">Format ouvert</div>
        ${chipList(sizes, s.size, "fSel.bind(null,'size')")}
        ${s.size === 'custom' ? customSizeInputs(s, 'Largeur ouvert (mm)', 'Hauteur (mm)', '420', '297') : ''}
        ${s.size ? `<div style="margin-top:.45rem">
          <div class="s-lbl">Pliage</div>
          ${chipList(p.fold_options || [], s.fold, "fSel.bind(null,'fold')")}
        </div>` : ''}
      </div>`;
    },
    defaults: (p, s, db, entry) => {
      const sizes = entry?.config?.items || p.sizes || [];
      if (sizes.length) { s.size = sizes[0].id; s.sizeObj = sizes[0]; }
      s.fold = (p.fold_options || [])[0]?.id;
    }
  });

  /* ════════════════════════════════════════════════════════
     CAT-PAGES
  ════════════════════════════════════════════════════════ */
  reg('cat-pages', {
    html: (p, s, db, entry) => {
      const all   = entry?.config?.items || p.page_options || [];
      const shown = all.slice(0, 4);
      const rest  = all.slice(4);
      const isC   = s.customPages;
      const showWarn = s.binding === 'pique' && s.pages && s.pages % 4 !== 0;
      return `<div>
        <div class="s-lbl">Nombre de pages <span style="font-weight:400;text-transform:none;font-size:.58rem;color:var(--t3)">(couverture incluse)</span></div>
        <div class="qty-row">
          ${shown.map(n => `<div class="opt qty-btn${s.pages === n && !isC ? ' on' : ''}" onclick="UI.catPages(${n})">${n}</div>`).join('')}
          <select class="opt qty-select${!isC && rest.includes(s.pages) ? ' on' : ''}" onchange="UI.catPagesSelect(this.value)">
            <option value="">Plus…</option>
            ${rest.map(n => `<option value="pg:${n}"${s.pages === n && !isC ? ' selected' : ''}>${n}</option>`).join('')}
            <option value="custom"${isC ? ' selected' : ''}>Personnalisé…</option>
          </select>
        </div>
        <div class="disc on" id="catPagesWrap" style="max-height:${isC ? '50px' : '0'};margin-top:.22rem">
          <div class="qty-custom-row">
            <span class="qty-custom-lbl">Pages :</span>
            <input type="number" class="inp" style="flex:1" min="4" step="4"
              placeholder="multiple de 4" value="${isC ? s.pages : ''}"
              oninput="UI.catPagesCustom(this.value)">
          </div>
        </div>
        ${showWarn ? `<div class="warn">${IC.alert} Piqûre à cheval : le nombre de pages doit être un multiple de 4.</div>` : ''}
      </div>`;
    },
    defaults: (p, s, db, entry) => {
      s.pages = (entry?.config?.items || p.page_options || [])[0] || 8;
    }
  });

  /* ════════════════════════════════════════════════════════
     CAT-INT
  ════════════════════════════════════════════════════════ */
  reg('cat-int', {
    html: (p, s, db, entry) => {
      const cfg    = entry?.config || {};
      const allowed = cfg.allowed ?? (p.paper_stocks || []);
      const lamIds  = cfg.lam     ?? (p.finishes_lam_int || []);
      const papers  = db.paper_stocks.filter(ps => allowed.includes(ps.id));
      const fins    = lamIds.map(id => db.finishes.find(x => x.id === id)).filter(Boolean);
      return `<div class="cat-block">
        <div class="cat-block-hdr">${IC.layers} Intérieur</div>
        <div class="s-lbl">Papier</div>
        ${chipList(papers, s.paper, "fSel.bind(null,'paper')")}
        ${fins.length ? `<div style="margin-top:.35rem">
          <div class="s-lbl">Pelliculage intérieur</div>
          ${pillList(fins, s.lamInterior, "fSel.bind(null,'lamInterior')")}
        </div>` : ''}
      </div>`;
    },
    defaults: (p, s, db, entry) => {
      const allowed = entry?.config?.allowed ?? (p.paper_stocks || []);
      if (!s.paper) s.paper = allowed[0] || null;
      s.lamInterior = 'none';
    }
  });

  /* ════════════════════════════════════════════════════════
     CAT-COV
  ════════════════════════════════════════════════════════ */
  reg('cat-cov', {
    html: (p, s, db, entry) => {
      const cfg      = entry?.config || {};
      const allowed  = cfg.allowed ?? (p.paper_stocks_cover || []);
      const lamIds   = cfg.lam     ?? (p.finishes_lam || []);
      const papers   = db.paper_stocks.filter(ps => allowed.includes(ps.id));
      const finPills = lamIds.map(id => db.finishes.find(x => x.id === id)).filter(Boolean);
      const hasAddonCov = (cfg.addon ?? (p.finishes_addon || [])).length > 0;
      return `<div class="cat-block">
        <div class="cat-block-hdr">${IC['file-plus']} Couverture</div>
        <div class="s-lbl">Papier</div>
        ${chipList(papers, s.paperCover, "fSel.bind(null,'paperCover')")}
        <div style="margin-top:.35rem">
          <div class="pills">
            ${finPills.map(it => `<div class="opt pill${s.lamCover === it.id ? ' on' : ''}" onclick="fSel('lamCover','${it.id}')">${it.label}</div>`).join('')}
            ${hasAddonCov ? `<div class="opt pill${s.addonOpen ? ' on' : ''}" onclick="UI.toggleFinition()">Autre finitions</div>` : ''}
          </div>
        </div>
      </div>`;
    },
    defaults: (p, s, db, entry) => {
      const allowed = entry?.config?.allowed ?? (p.paper_stocks_cover || []);
      if (!s.paperCover) s.paperCover = allowed[0] || null;
      s.lamCover = 'none';
    }
  });

  /* ════════════════════════════════════════════════════════
     CAT-BIND
  ════════════════════════════════════════════════════════ */
  reg('cat-bind', {
    html: (p, s, db) => {
      const showWarn = s.binding === 'pique' && s.pages && s.pages % 4 !== 0;
      return `<div>
        <div class="s-lbl">Reliure</div>
        ${chipList(db.binding_options || [], s.binding, "fSel.bind(null,'binding')")}
        ${showWarn ? `<div class="warn">${IC.alert} Piqûre à cheval requiert un multiple de 4 pages.</div>` : ''}
      </div>`;
    },
    defaults: (p, s, db) => { s.binding = (db.binding_options || [])[0]?.id || 'pique'; }
  });

  /* ════════════════════════════════════════════════════════
     GF-MATERIAL
  ════════════════════════════════════════════════════════ */
  reg('gf-material', {
    html: (p, s) => {
      const COLORS = ['#3B82F6','#10B981','#6366F1','#F59E0B','#EC4899','#8B5CF6','#06B6D4'];
      return `<div>
        <div class="s-lbl">Support</div>
        <div class="gf-mat-grid">${(p.gf_materials || []).map((m, i) =>
          `<div class="opt gf-mat-chip${s.gfMaterial === m.id ? ' on' : ''}" onclick="fSel('gfMaterial','${m.id}')">
            <div class="gf-mat-dot" style="background:${COLORS[i % COLORS.length]}"></div>
            <div style="flex:1;min-width:0">
              <div class="gf-mat-name">${m.label}</div>
              <div class="gf-mat-price">${m.desc}</div>
            </div>
          </div>`).join('')}
        </div>
      </div>`;
    }
  });

  /* ════════════════════════════════════════════════════════
     GF-DIMS
  ════════════════════════════════════════════════════════ */
  reg('gf-dims', {
    html: (p, s) => {
      const area = s.gfW && s.gfH ? (parseFloat(s.gfW) / 100 * parseFloat(s.gfH) / 100).toFixed(2) : null;
      return `<div>
        <div class="s-lbl">Dimensions</div>
        <div class="gf-dims-box">
          <div class="inp-wrap"><label class="inp-lbl">Larg. (cm)</label>
            <input type="number" class="inp" id="gfW" placeholder="ex: 150" oninput="UI.gfDims()" value="${s.gfW || ''}">
          </div>
          <div class="inp-wrap"><label class="inp-lbl">Haut. (cm)</label>
            <input type="number" class="inp" id="gfH" placeholder="ex: 100" oninput="UI.gfDims()" value="${s.gfH || ''}">
          </div>
          <div class="gf-area-badge">
            ${area
              ? `<div class="gf-area-val">${area}</div><div class="gf-area-lbl">m²</div>`
              : `<div class="gf-area-lbl" style="color:var(--t3)">Surface</div>`}
          </div>
        </div>
      </div>`;
    }
  });

  /* ════════════════════════════════════════════════════════
     GF-OPTIONS
  ════════════════════════════════════════════════════════ */
  reg('gf-options', {
    html: (p, s, db, entry) => {
      const allowedIds = entry?.config?.allowed ?? (p.gf_finish_options || []);
      const mat  = (p.gf_materials || []).find(m => m.id === s.gfMaterial);
      const opts = allowedIds.filter(fid => {
        if (!fid) return false;
        if ((fid === 'lam-mat' || fid === 'lam-gloss') && mat && !mat.laminage) return false;
        return true;
      }).map(fid => (db.gf_finishes || []).find(f => f.id === fid)).filter(Boolean);
      if (!opts.length) return '';
      return `<div>
        <div class="s-lbl">Options</div>
        <div class="pills">${opts.map(fo => {
          const on = (s.gfFinishes || []).includes(fo.id);
          return `<div class="opt pill${on ? ' on' : ''}" onclick="UI.gfFinish('${fo.id}')">${fo.label}</div>`;
        }).join('')}
        </div>
      </div>`;
    }
  });

  /* ════════════════════════════════════════════════════════
     ROLLUP-SIZE
  ════════════════════════════════════════════════════════ */
  reg('rollup-size', {
    html: (p, s, db, entry) => {
      const sizes = entry?.config?.items || p.sizes || [];
      return `<div>
        <div class="s-lbl">Format</div>
        <div class="ru-cards">${sizes.map(sz =>
          `<div class="opt ru-card${s.size === sz.id ? ' on' : ''}" onclick="fSel('size','${sz.id}')">
            <div style="font-weight:600">${sz.label}</div>
          </div>`).join('')}
        </div>
      </div>`;
    },
    defaults: (p, s, db, entry) => {
      const sizes = entry?.config?.items || p.sizes || [];
      if (sizes.length) { s.size = sizes[0].id; s.sizeObj = sizes[0]; }
    }
  });

  /* ════════════════════════════════════════════════════════
     ROLLUP-OPTIONS
  ════════════════════════════════════════════════════════ */
  reg('rollup-options', {
    html: (p, s) => `<div>
      <div class="s-lbl">Options</div>
      <div class="opt gf-opt-row${s.withSupport ? ' on' : ''}" onclick="fSel('withSupport',${!s.withSupport})">
        <div>
          <div class="gf-opt-name">${p.xbanner ? 'Avec support X-Banner' : 'Avec support aluminium'}</div>
        </div>
        <div class="tog${s.withSupport ? ' on' : ''}"></div>
      </div>
    </div>`
  });

  /* ════════════════════════════════════════════════════════
     CHEMISE-OPTIONS
  ════════════════════════════════════════════════════════ */
  reg('chemise-options', {
    html: (p, s) => {
      const btn = (label, on, handler) =>
        `<button class="opt qty-btn${on ? ' on' : ''}" onclick="${handler}"
          style="padding:5px 14px;font-size:.75rem;font-weight:600">
          ${label}
        </button>`;
      return `<div>
        <div class="s-lbl">Options rabat</div>
        <div style="display:flex;gap:.45rem;flex-wrap:wrap">
          ${btn('Rabat collé',   !!s.chemiseColle,   `fSel('chemiseColle',${!s.chemiseColle})`)}
          ${btn('Rabat imprimé', !!s.chemiseImprime, `fSel('chemiseImprime',${!s.chemiseImprime})`)}
        </div>
      </div>`;
    }
  });

  /* ════════════════════════════════════════════════════════
     PANCARTE-SUPPORT
  ════════════════════════════════════════════════════════ */
  reg('pancarte-support', {
    html: (p, s) => {
      const mats = p.pancarte_materials || [];
      return `<div>
        <div class="s-lbl">Support</div>
        <div class="pills">${mats.map(m =>
          `<div class="opt pill${s.pancarteMat === m.id ? ' on' : ''}" onclick="fSel('pancarteMat','${m.id}');UI.renderFooter()">
            ${m.label}${m.desc ? `<span style="opacity:.55;font-size:.6rem;margin-left:4px">${m.desc}</span>` : ''}
          </div>`).join('')}
        </div>
      </div>`;
    },
    defaults: (p, s) => {
      const mats = p.pancarte_materials || [];
      if (!s.pancarteMat && mats.length) s.pancarteMat = mats[0].id;
    }
  });

  /* ════════════════════════════════════════════════════════
     SAC-OPTIONS
  ════════════════════════════════════════════════════════ */
  reg('sac-format', {
    html: (p, s, db, entry) => {
      const W = s.sacW || 0;
      const H = s.sacH || 0;
      const S = s.sacSoufflet || 0;

      // Correct flat bag formula: width = 2L + 2S + 20mm / height = H + 60mm + S/2
      const flatW = W ? 2*W + 2*S + 20 : null;
      const flatH = H ? H + 60 + Math.round(S/2) : null;
      const showFlat = flatW && flatH;

      // Preset sizes — show as chips (name + dims below, like business card)
      const presets = (entry?.config?.items || p.sizes || []);

      // Is a preset currently selected?
      const selPreset = presets.find(sz => s.sacW === sz.w && s.sacH === sz.h);
      const isCustom  = !selPreset;

      const chipItems = [...presets, { id:'custom', label:'Sur mesure', dims:'mm personnalisé' }];
      const chips = chipItems.map(sz => {
        const on = sz.id === 'custom' ? isCustom : (s.sacW === sz.w && s.sacH === sz.h);
        const dims = sz.id === 'custom' ? 'mesures libres' : (sz.dims || `${sz.w}×${sz.h} mm`);
        const click = sz.id === 'custom'
          ? `fSel('sacW',0);fSel('sacH',0);fSel('sacSoufflet',0);UI.renderForm()`
          : `fSel('sacW',${sz.w});fSel('sacH',${sz.h});${sz.soufflet!=null?`fSel('sacSoufflet',${sz.soufflet});`:''}UI.renderForm();UI.renderFooter()`;
        return `<div class="opt chip${on ? ' on' : ''}" onclick="${click}">
          <strong>${sz.label}</strong><small>${dims}</small>
        </div>`;
      }).join('');

      // Custom inputs — narrow, only visible when Sur mesure active
      const customRow = isCustom ? `
        <div style="display:flex;gap:.4rem;align-items:flex-end;flex-wrap:wrap;margin-top:.45rem">
          ${['sacW','sacH','sacSoufflet'].map((id, i) => {
            const val = [W,H,S][i] || '';
            const ph  = ['240','320','80'][i];
            const lbl = ['Largeur','Hauteur','Soufflet'][i];
            return `<div style="display:flex;flex-direction:column;gap:2px">
              <span style="font-size:.58rem;font-weight:600;color:var(--t3);text-transform:uppercase;letter-spacing:.05em">${lbl} mm</span>
              <input type="number" class="inp" style="width:72px;text-align:center;font-size:.82rem;font-weight:700;padding:.38rem .25rem"
                min="0" placeholder="${ph}" value="${val}"
                onblur="(function(v){fSel('${id}',+v||0);UI.renderForm();UI.renderFooter()})(this.value)"
                onkeydown="if(event.key==='Enter'){this.blur()}"
                onclick="this.select()">
            </div>`;
          }).join(`<span style="font-size:.85rem;color:var(--t3);padding-bottom:.35rem">×</span>`)}
        </div>` : '';

      // Format ouvert — inline, auto-width
      const flatBox = showFlat
        ? `<div style="display:inline-flex;flex-direction:column;margin-top:.5rem;padding:.38rem .65rem;
            background:var(--bl-lt);border:1px solid var(--bl-md,#bfdbfe);border-radius:var(--r)">
            <span style="font-size:.68rem;color:var(--bl);font-weight:700">Format ouvert : ${flatW} × ${flatH} mm</span>
            <span style="font-size:.58rem;color:var(--t3)">(2×${W}+2×${S}+20) × (${H}+60+${Math.round(S/2)})</span>
          </div>`
        : '';

      return `<div>
        <div class="s-lbl">Format du sac</div>
        <div class="chips">${chips}</div>
        ${customRow}
        ${flatBox}
      </div>`;
    },
    defaults: (p, s, db, entry) => {
      const presets = entry?.config?.items || p.sizes || [];
      if (!s.sacW && presets.length) {
        s.sacW = presets[0].w || 0;
        s.sacH = presets[0].h || 0;
        if (presets[0].soufflet != null) s.sacSoufflet = presets[0].soufflet;
      }
      if (!s.sacSoufflet) s.sacSoufflet = 0;
    }
  });

  /* ════════════════════════════════════════════════════════
     SAC-CORDON — couleur du cordon (color picker)
  ════════════════════════════════════════════════════════ */
  reg('sac-cordon', {
    html: (p, s, db, entry) => {
      // Preset cordon colors defined in admin (entry.config.colors or product default)
      const presetColors = entry?.config?.colors || p.cordon_colors || [
        { id:'noir',   label:'Noir',     hex:'#0f172a' },
        { id:'blanc',  label:'Blanc',    hex:'#f8fafc' },
        { id:'kraft',  label:'Kraft',    hex:'#b5804d' },
        { id:'rouge',  label:'Rouge',    hex:'#dc2626' },
        { id:'bleu',   label:'Bleu',     hex:'#2563eb' },
        { id:'vert',   label:'Vert',     hex:'#16a34a' },
        { id:'custom', label:'Autre…',   hex:null       },
      ];
      const chosen = s.sacCordon || null;
      const customColor = s.sacCordonCustom || '#888888';

      return `<div>
        <div class="s-lbl">Couleur du cordon</div>
        <div style="display:flex;gap:.4rem;flex-wrap:wrap;align-items:center">
          ${presetColors.map(col => {
            const on = chosen === col.id;
            if (col.id === 'custom') {
              return `<label title="Couleur personnalisée" style="cursor:pointer;position:relative">
                <div style="width:28px;height:28px;border-radius:50%;border:2px solid ${on?'var(--bl)':'var(--bd)'};
                  background:conic-gradient(red,yellow,lime,cyan,blue,magenta,red);
                  display:flex;align-items:center;justify-content:center;overflow:hidden;cursor:pointer;
                  box-shadow:${on?'0 0 0 2px var(--bl)':'none'}">
                  <input type="color" value="${customColor}" style="opacity:0;position:absolute;inset:0;cursor:pointer;width:100%;height:100%;border:none;padding:0"
                    onchange="fSel('sacCordon','custom');fSel('sacCordonCustom',this.value);UI.renderForm()">
                </div>
                ${on?`<div style="font-size:.58rem;color:var(--bl);text-align:center;margin-top:2px;font-weight:600">${customColor}</div>`:''}
              </label>`;
            }
            return `<div title="${col.label}" onclick="fSel('sacCordon','${col.id}');UI.renderForm()"
              style="cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:2px">
              <div style="width:28px;height:28px;border-radius:50%;background:${col.hex};
                border:2px solid ${on?'var(--bl)':'rgba(0,0,0,.12)'};
                box-shadow:${on?'0 0 0 2px var(--bl)':'inset 0 0 0 1px rgba(0,0,0,.08)'};
                transition:all .14s;cursor:pointer">
              </div>
              ${on?`<div style="font-size:.58rem;color:var(--bl);font-weight:600">${col.label}</div>`:''}
            </div>`;
          }).join('')}
        </div>
        ${chosen && chosen !== 'custom'
          ? `<div style="margin-top:.4rem;font-size:.63rem;color:var(--t2)">
              Cordon sélectionné : <strong>${presetColors.find(c=>c.id===chosen)?.label||chosen}</strong>
            </div>`
          : chosen === 'custom' && s.sacCordonCustom
          ? `<div style="display:flex;align-items:center;gap:.4rem;margin-top:.4rem">
              <div style="width:14px;height:14px;border-radius:50%;background:${s.sacCordonCustom};border:1px solid var(--bd)"></div>
              <span style="font-size:.63rem;color:var(--t2)">Couleur personnalisée : <strong>${s.sacCordonCustom}</strong></span>
            </div>`
          : ''}
      </div>`;
    }
  });



  /* ════════════════════════════════════════════════════════
     SAC-OPTIONS — configurable à la carte options (admin sets name + price)
     ex: Cordon doré +2 DH, Fond renforcé +1.5 DH
  ════════════════════════════════════════════════════════ */
  reg('sac-options', {
    html: (p, s, db, entry) => {
      const opts = entry?.config?.options || p.sac_options || [];
      if (!opts.length) return '';
      const chosen = s.sacOptions || [];
      return `<div>
        <div class="s-lbl">Options</div>
        <div style="display:flex;flex-direction:column;gap:.35rem">
          ${opts.map((opt, i) => {
            const on = chosen.includes(opt.id || i);
            const id = opt.id || ('opt'+i);
            return `<div class="opt gf-opt-row${on?' on':''}" style="padding:.5rem .75rem"
              onclick="(function(){var c=curSel.sacOptions||[];var idx=c.indexOf('${id}');idx===-1?c.push('${id}'):c.splice(idx,1);curSel.sacOptions=[...c];UI.renderFooter();UI.renderForm()})()">
              <div>
                <div class="gf-opt-name">${opt.label}</div>
                ${opt.desc?`<div class="gf-opt-sub" style="font-size:.6rem;color:var(--t3)">${opt.desc}</div>`:''}
              </div>
              <div style="display:flex;align-items:center;gap:.5rem">
                ${opt.price ? `<span style="font-size:.68rem;font-weight:700;color:var(--bl)">+${opt.price} DH/u</span>` : ''}
                <div class="tog${on?' on':''}"></div>
              </div>
            </div>`;
          }).join('')}
        </div>
      </div>`;
    }
  });


  /* ════════════════════════════════════════════════════════
     GADGET-QTY
    html: (p, s, db, entry) => {
      const all      = entry?.config?.items || p.quantities || [];
      const isCustom = s.quantity && !all.includes(s.quantity);
      const uprice   = p.unit_price   || 0;
      const prcost   = p.print_cost   || 0;
      const total    = uprice + prcost;
      const mkBtn    = q => `<button class="opt qty-btn${s.quantity === q && !isCustom ? ' on' : ''}" onclick="UI.qty(${q})">${fmtN(q)}</button>`;
      const costHint = `<div style="display:flex;gap:.75rem;margin-top:.3rem;font-size:.63rem;color:var(--t3)">
        ${uprice ? `<span>Produit : <strong style="color:var(--t2)">${uprice} DH/u</strong></span>` : ''}
        ${prcost ? `<span>Impression : <strong style="color:var(--t2)">${prcost} DH/u</strong></span>` : ''}
        ${total  ? `<span style="color:var(--bl);font-weight:600">= ${total} DH/u</span>` : ''}
      </div>`;
      const customInp = isCustom || s._qtyCustomOpen
        ? `<div style="margin-top:.35rem;display:flex;align-items:center;gap:.4rem">
             <input type="number" class="inp" style="width:90px" placeholder="Quantité" min="1"
               value="${isCustom ? s.quantity : ''}" oninput="UI.qty(+this.value)">
           </div>`
        : '';
      return `<div>
        <div class="s-lbl">Quantité</div>
        <div class="qty-row">
          ${all.map(mkBtn).join('')}
          <button class="opt qty-btn${isCustom ? ' on' : ''}" onclick="UI.qtyCustomOpen()">Personnalisé…</button>
        </div>
        ${customInp}
        ${costHint}
      </div>`;
    },
    defaults: (p, s, db, entry) => {
      const items = entry?.config?.items || p.quantities || [];
      if (!s.quantity && items.length) s.quantity = items[0];
    }
  });

  /* ════════════════════════════════════════════════════════
     CONCEPTION-TYPE — multi-step brief form
     Step 1: product category
     Step 2: technical specs (dynamic per category)
     Step 3: assets + deadline
     Step 4: tier select + animated WA slot button
  ════════════════════════════════════════════════════════ */
  reg('conception-type', {
    html: (p, s, db) => {

      const step       = s.concStep || 1;
      const cat        = s.concCat  || null;
      const waDesigner = (db.contact?.designer_whatsapp || db.contact?.whatsapp || '').replace(/\D/g,'');
      const tiers      = db.contact?.design_tiers || [
        { id:'basic',   label:'Basic',   desc:'Mise en page soignée',             price:200 },
        { id:'pro',     label:'Pro',     desc:'Design créatif + retouches',        price:400 },
        { id:'premium', label:'Premium', desc:'Premium · déclinaisons · rush 48h', price:800 },
      ];
      const icoWA = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="14" height="14"><path d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z"/></svg>`;
      const icoCheck = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" width="10" height="10"><polyline points="20 6 9 17 4 12"/></svg>`;

      // ── Progress bar ──
      const progress = (currentStep, total) => {
        const pct = Math.round((currentStep / total) * 100);
        return `<div style="height:3px;background:var(--bd);border-radius:2px;margin-bottom:.9rem;overflow:hidden">
          <div style="height:100%;width:${pct}%;background:var(--bl);border-radius:2px;transition:width .3s ease"></div>
        </div>`;
      };

      // ── Back button ──
      const backBtn = `<button type="button" style="display:flex;align-items:center;gap:.3rem;background:none;border:none;font-size:.67rem;color:var(--t3);cursor:pointer;padding:0;font-family:inherit;margin-bottom:.7rem"
        onclick="event.stopPropagation();curSel.concStep=${step-1};UI.renderForm()">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="10" height="10"><polyline points="15 18 9 12 15 6"/></svg>
        Retour
      </button>`;

      // ── Product categories ──
      // Categories: use product conception_types if defined, otherwise default list
      const DEFAULT_CATS = [
        { id:'logo',      label:'Logo & Charte',      ico:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2"/>',         desc:'Logo, identité visuelle, guidelines couleurs/typo' },
        { id:'carte',     label:'Carte de visite',    ico:'<rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>',                                     desc:'Standard, carré, slim, recto ou recto-verso' },
        { id:'flyer',     label:'Flyer / Affiche',    ico:'<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/>',                         desc:'A6, A5, A4, format personnalisé' },
        { id:'depliant',  label:'Dépliant',           ico:'<path d="M4 4h6v16H4z"/><path d="M10 4h10v16H10z"/>',                                                                         desc:'2, 3 ou 4 volets, accordéon, roulé' },
        { id:'catalogue', label:'Catalogue / Livre',  ico:'<path d="M2 3h6a4 4 0 014 4v14a3 3 0 00-3-3H2z"/><path d="M22 3h-6a4 4 0 00-4 4v14a3 3 0 013-3h7z"/>',                       desc:'Mise en page complète, multipage' },
        { id:'chemise',   label:'Chemise / Plaquette',ico:'<path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"/>',                                           desc:'Chemise rabat + plaquette' },
        { id:'banner',    label:'Banner / Kakémono',  ico:'<rect x="6" y="2" width="12" height="20" rx="2"/><line x1="6" y1="8" x2="18" y2="8"/>',                                       desc:'Roll-up, kakémono, X-banner, bâche' },
        { id:'enveloppe', label:'Enveloppe',          ico:'<path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/>',desc:'Enveloppe DL, C5, C4 personnalisée' },
        { id:'sac',       label:'Sac / Packaging',   ico:'<path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/>',                             desc:'Sac shopping, emballage, pochette' },
        { id:'autre',     label:'Autre support',      ico:'<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',            desc:'Mug, stylo, t-shirt, autre objet' },
      ];
      // Merge with product conception_types if available (use their labels + add defaults)
      const concTypes = p.conception_types || [];
      const CATS = concTypes.length
        ? concTypes.map(ct => {
            const def = DEFAULT_CATS.find(d => d.id === ct.id) || DEFAULT_CATS.find(d => d.id === 'autre');
            return { id: ct.id, label: ct.label || def.label, ico: def.ico, desc: ct.note || def.desc };
          }).concat(DEFAULT_CATS.filter(d => !concTypes.find(ct => ct.id === d.id) && d.id === 'autre'))
        : DEFAULT_CATS;

      // ── Technical spec fields per category (richer brief collection) ──
      const SPECS = {
        logo: [
          { id:'concSecteur', type:'pills', label:'Secteur d-activité',   opts:['BTP / Artisan','Commerce / Retail','Services / Conseil','Santé / Bien-être','Technologie','Restauration','Mode / Luxe','Autre'] },
          { id:'concUsage',   type:'pills', label:'Usage principal',       opts:['Print uniquement','Digital uniquement','Print + Digital'] },
          { id:'concColors',  type:'pills', label:'Direction couleurs',    opts:['Couleurs imposées','Proposition libre','Monochrome / Épuré','Luxe / Doré'] },
          { id:'concDecl',    type:'pills', label:'Déclinaisons souhaitées',opts:['Logo simple','Logo + variante N&B','Logo + fond clair/foncé','Pack complet (toutes variantes)'] },
          { id:'concStyle',   type:'pills', label:'Style visuel',          opts:['Moderne & Minimaliste','Classique & Sérieux','Créatif & Dynamique','Luxe & Haut de gamme'] },
        ],
        carte: [
          { id:'concFormat',  type:'pills', label:'Format carte',          opts:['Standard 9×5,5 cm','Carré 6×6 cm','Slim 9×4 cm','Sur mesure'] },
          { id:'concSides',   type:'pills', label:'Impression',            opts:['Recto uniquement','Recto-Verso'] },
          { id:'concInfos',   type:'pills', label:'Informations à inclure',opts:['Nom + Titre + Tel','+ Email + Site','+ QR code','+ Réseaux sociaux'] },
          { id:'concStyle',   type:'pills', label:'Style souhaité',        opts:['Pro & Épuré','Coloré & Dynamique','Luxe & Premium','Identique à ma charte'] },
          { id:'concFinish',  type:'pills', label:'Finition envisagée',    opts:['Standard','Pelliculage mat','Pelliculage brillant','Soft Touch / Vernis'] },
        ],
        flyer: [
          { id:'concFormat',  type:'pills', label:'Format',                opts:['A6 (10×15 cm)','A5 (15×21 cm)','A4 (21×29,7 cm)','Format libre'] },
          { id:'concSides',   type:'pills', label:'Impression',            opts:['Recto uniquement','Recto-Verso'] },
          { id:'concObj',     type:'pills', label:'Objectif du flyer',     opts:['Promotion / Offre','Événement / Soirée','Menu / Carte','Services / Prestations','Lancement produit'] },
          { id:'concStyle',   type:'pills', label:'Ambiance visuelle',     opts:['Pro & Sobre','Festif & Coloré','Élégant & Luxe','Moderne & Graphique'] },
          { id:'concLang',    type:'pills', label:'Langue(s)',             opts:['Français','Arabe','Français + Arabe','Autre'] },
        ],
        depliant: [
          { id:'concFormat',  type:'pills', label:'Format fermé',          opts:['DL (10×21 cm)','A5 (15×21 cm)','A4 (21×29,7 cm)'] },
          { id:'concFold',    type:'pills', label:'Type de pliage',        opts:['2 volets (1 pli)','3 volets roulé','3 volets accordéon','4 volets portefeuille'] },
          { id:'concSides',   type:'pills', label:'Impression',            opts:['Recto uniquement','Recto-Verso'] },
          { id:'concObj',     type:'pills', label:'Contenu principal',     opts:['Présentation entreprise','Catalogue produits','Services + tarifs','Événement / Programme'] },
          { id:'concLang',    type:'pills', label:'Langue(s)',             opts:['Français','Arabe','Français + Arabe','Autre'] },
        ],
        catalogue: [
          { id:'concFormat',  type:'pills', label:'Format catalogue',      opts:['A5 (15×21 cm)','A4 (21×29,7 cm)','Carré 21×21 cm','Sur mesure'] },
          { id:'concPages',   type:'number',label:'Nombre de pages estimé',ph:'ex: 24', min:4 },
          { id:'concSections',type:'text',  label:'Sections / chapitres',  ph:'ex: Produits, Services, Équipe, Contact…' },
          { id:'concStyle',   type:'pills', label:'Style de mise en page', opts:['Corporate & Sobre','Produit Premium','Coloré & Commercial','Éditorial / Magazine'] },
          { id:'concLang',    type:'pills', label:'Langue(s)',             opts:['Français','Arabe','Bilingue','Autre'] },
        ],
        chemise: [
          { id:'concFormat',  type:'pills', label:'Format',                opts:['A4 standard','A4+ grande pochette','Sur mesure'] },
          { id:'concRabat',   type:'pills', label:'Type de rabat',         opts:['Rabat collé','Rabat imprimé','Sans rabat'] },
          { id:'concStyle',   type:'pills', label:'Style',                 opts:['Corporate & Sobre','Coloré & Dynamique','Luxe & Premium','Identique à charte'] },
        ],
        banner: [
          { id:'concType',    type:'pills', label:'Type de support',       opts:['Roll-up','Kakémono','X-Banner','Bâche grand format','Totem'] },
          { id:'concDims',    type:'text',  label:'Dimensions (cm)',       ph:'ex: 85×200 ou 100×300' },
          { id:'concObj',     type:'pills', label:'Objectif',              opts:['Salon / Événement','Point de vente','Façade / Vitrine','Promotionnel'] },
          { id:'concStyle',   type:'pills', label:'Style',                 opts:['Pro & Minimaliste','Coloré & Accrocheur','Luxe & Élégant','Identique à charte'] },
        ],
        enveloppe: [
          { id:'concFormat',  type:'pills', label:'Format',                opts:['DL (110×220 mm)','C5 (162×229 mm)','C4 (229×324 mm)'] },
          { id:'concSides',   type:'pills', label:'Impression',            opts:['Recto uniquement','Recto-Verso'] },
          { id:'concWindow',  type:'pills', label:'Fenêtre',               opts:['Sans fenêtre','Avec fenêtre transparente'] },
          { id:'concStyle',   type:'pills', label:'Style',                 opts:['Épuré + logo','Coloré','Coordonné papier entête'] },
        ],
        sac: [
          { id:'concDims',    type:'text',  label:'Dimensions (L×H×S cm)',  ph:'ex: 24×32×8 cm' },
          { id:'concSides',   type:'pills', label:'Impression',            opts:['Recto uniquement','Recto-Verso','Recto-Verso + fond'] },
          { id:'concStyle',   type:'pills', label:'Style packaging',       opts:['Minimaliste (logo seul)','Coloré + visuel','Premium / Luxe','Identique à charte'] },
          { id:'concHandle',  type:'pills', label:'Type d-anse',          opts:['Soufflets torsadés','Rubans','Sans anse (à préciser)'] },
        ],
        autre: [
          { id:'concSupport', type:'text',  label:'Support à concevoir',   ph:'ex: Mug, t-shirt, stylo, signalétique…' },
          { id:'concDims',    type:'text',  label:'Dimensions / Format',   ph:'ex: 210×297 mm ou A4' },
          { id:'concSides',   type:'pills', label:'Faces à imprimer',      opts:['1 face','2 faces','Tout autour'] },
          { id:'concStyle',   type:'pills', label:'Style',                 opts:['Pro & Sobre','Coloré & Dynamique','Luxe','Identique à charte'] },
        ],
      };
      // ── Render a spec field ──
      const specField = (field) => {
        const val = s[field.id] || '';
        if (field.type === 'pills') {
          return `<div style="margin-bottom:.6rem">
            <div style="font-size:.65rem;font-weight:600;color:var(--t2);margin-bottom:.3rem">${field.label}</div>
            <div class="pills" style="gap:.3rem">
              ${field.opts.map(o =>
                `<div class="opt pill${val===o?' on':''}" style="font-size:.68rem;padding:3px 10px;cursor:pointer"
                  onclick="event.stopPropagation();fSel('${field.id}','${o.replace(/'/g,"\\'")}');UI.renderForm()">
                  ${val===o?'<svg viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'currentColor\' stroke-width=\'2.5\' width=\'9\' height=\'9\' style=\'margin-right:2px\'><polyline points=\'20 6 9 17 4 12\'/></svg>':''}${o}
                </div>`
              ).join('')}
            </div>
          </div>`;
        }
        if (field.type === 'number') {
          return `<div style="margin-bottom:.6rem">
            <div style="font-size:.65rem;font-weight:600;color:var(--t2);margin-bottom:.3rem">${field.label}</div>
            <input type="number" class="inp" style="width:110px" min="${field.min||1}" placeholder="${field.ph||''}"
              value="${val||''}" onclick="event.stopPropagation()"
              oninput="event.stopPropagation();fSel('${field.id}',+this.value);UI.renderFooter()">
          </div>`;
        }
        // text
        return `<div style="margin-bottom:.6rem">
          <div style="font-size:.65rem;font-weight:600;color:var(--t2);margin-bottom:.3rem">${field.label}</div>
          <input type="text" class="inp" placeholder="${field.ph||''}"
            value="${val||''}" onclick="event.stopPropagation()"
            oninput="event.stopPropagation();fSel('${field.id}',this.value);UI.renderFooter()">
        </div>`;
      };

      // ── Build WA message from brief — complete structured brief ──
      function _buildWaMsg(tier) {
        const catLabel = CATS.find(x=>x.id===cat)?.label || cat || 'Conception';
        const lines = [
          'Bonjour, je souhaite confier une conception graphique.',
          '',
          `*Support : ${catLabel}*`,
          `Niveau : ${tier.label} (${tier.price} DH)`,
          '',
          '--- Spécifications techniques ---',
        ];
        const specFields = SPECS[cat] || [];
        specFields.forEach(f => { if (s[f.id]) lines.push(`${f.label} : ${s[f.id]}`); });
        lines.push('', '--- Contexte & Fichiers ---');
        if (s.concHasLogo)     lines.push(`Logo/charte existant(e) : ${s.concHasLogo==='oui'?'Oui':'Non'}${s.concCharteFmt?' ('+s.concCharteFmt+')':''}`);
        if (s.concHasContent)  lines.push(`Contenus/textes rédigés : ${s.concHasContent==='oui'?'Oui':'Non'}`);
        if (s.concTone)        lines.push(`Ton de communication : ${s.concTone}`);
        if (s.concRef)         lines.push(`Références / inspirations : ${s.concRef}`);
        if (s.concNote)        lines.push(`Informations complémentaires : ${s.concNote}`);
        if (s.concUrgent==='oui') {
          lines.push(`Urgence : Oui${s.concDeadline?' — '+s.concDeadline:''}`);
        }
        lines.push('', '(Brief généré automatiquement via le configurateur Kote)');
        return encodeURIComponent(lines.join('\n'));
      }

      // ── Tier pill with slot animation ──
      const tierPill = (t) => {
        const on = s.designTier === t.id;
        if (on && waDesigner) {
          const waUrl = `https://wa.me/${waDesigner}?text=${_buildWaMsg(t)}`;
          return `<div class="design-tier-pill on design-tier-wa-active">
            <div class="design-tier-slot-wrap">
              <div class="design-tier-slot-out">
                <span class="design-tier-pill-price">${fmt(t.price)} DH</span>
                <span class="design-tier-pill-name">${t.label}</span>
              </div>
              <a class="design-tier-slot-in" href="${waUrl}" target="_blank" rel="noopener" onclick="event.stopPropagation()">
                ${icoWA}<span>Envoyer le brief</span>
              </a>
            </div>
            <div class="design-tier-pill-desc">${t.desc}</div>
            <button class="design-tier-desel" onclick="event.stopPropagation();fSel('designTier',null);UI.renderForm()" title="Changer">✕</button>
          </div>`;
        }
        return `<div class="design-tier-pill${on?' on':''}"
          onclick="event.stopPropagation();fSel('designTier','${t.id}');UI.renderForm();UI.renderFooter()">
          <div class="design-tier-pill-top">
            <span style="width:10px">${on?icoCheck:''}</span>
            <span class="design-tier-pill-price">${fmt(t.price)} DH</span>
          </div>
          <div class="design-tier-pill-name">${t.label}</div>
          <div class="design-tier-pill-desc">${t.desc}</div>
        </div>`;
      };

      // ── STEP 1: Category ──
      if (step === 1) {
        return `<div class="conc-service-wrap">
          ${progress(1, 4)}
          <div class="s-lbl" style="margin-bottom:.55rem">Que souhaitez-vous créer ?</div>
          <div style="display:flex;flex-direction:column;gap:.35rem">
            ${CATS.map(cat => `
              <button type="button" style="display:flex;align-items:center;gap:.7rem;padding:.65rem .8rem;
                border:1.5px solid var(--bd);border-radius:var(--r);background:var(--sf);
                cursor:pointer;text-align:left;font-family:inherit;transition:all .14s;width:100%"
                onmouseover="this.style.borderColor='var(--bl)';this.style.background='var(--bl-lt)'"
                onmouseout="this.style.borderColor='var(--bd)';this.style.background='var(--sf)'"
                onclick="event.stopPropagation();fSel('concCat','${cat.id}');fSel('concStep',2);UI.renderForm()">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="18" height="18" style="color:var(--bl);flex-shrink:0">${cat.ico}</svg>
                <div style="flex:1;min-width:0">
                  <div style="font-size:.78rem;font-weight:600;color:var(--t1)">${cat.label}</div>
                  <div style="font-size:.62rem;color:var(--t3)">${cat.desc}</div>
                </div>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12" style="color:var(--t3);flex-shrink:0"><polyline points="9 18 15 12 9 6"/></svg>
              </button>`).join('')}
          </div>
        </div>`;
      }

      // ── STEP 2: Technical specs ──
      if (step === 2) {
        const catObj  = CATS.find(x=>x.id===cat);
        const fields  = SPECS[cat] || [];
        return `<div class="conc-service-wrap">
          ${progress(2, 4)}
          ${backBtn}
          <div style="display:flex;align-items:center;gap:.5rem;margin-bottom:.75rem;padding:.5rem .7rem;background:var(--bl-lt);border-radius:var(--r)">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="16" height="16" style="color:var(--bl);flex-shrink:0">${catObj?.ico||''}</svg>
            <span style="font-size:.76rem;font-weight:700;color:var(--bl)">${catObj?.label||cat}</span>
          </div>
          <div class="s-lbl" style="margin-bottom:.55rem">Spécifications techniques</div>
          ${fields.map(specField).join('')}
          <div style="margin-bottom:.6rem">
            <div style="font-size:.65rem;font-weight:600;color:var(--t2);margin-bottom:.3rem">Brief libre <span style="font-weight:400;color:var(--t3)">(facultatif)</span></div>
            <textarea class="inp" rows="3" placeholder="Style souhaité, couleurs, contraintes, références visuelles…"
              onclick="event.stopPropagation()"
              oninput="event.stopPropagation();curSel.concNote=this.value;UI.renderFooter()"
              style="resize:vertical">${s.concNote||''}</textarea>
          </div>
          <button type="button" class="btn btn-p" style="width:100%;justify-content:center;margin-top:.3rem"
            onclick="event.stopPropagation();fSel('concStep',3);UI.renderForm()">
            Suivant
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        </div>`;
      }

      // ── STEP 3: Assets & deadline ──
      if (step === 3) {
        const yesNo = (field, label, hint) => {
          const v = s[field];
          return `<div style="margin-bottom:.65rem">
            <div style="font-size:.65rem;font-weight:600;color:var(--t2);margin-bottom:.35rem">${label}</div>
            ${hint ? `<div style="font-size:.6rem;color:var(--t3);margin-bottom:.3rem">${hint}</div>` : ''}
            <div class="seg" style="display:inline-flex">
              ${['oui','non'].map(o =>
                `<button class="seg-btn${v===o?' on':''}" type="button"
                  onclick="event.stopPropagation();fSel('${field}','${o}');UI.renderForm()">
                  ${o.charAt(0).toUpperCase()+o.slice(1)}
                </button>`
              ).join('')}
            </div>
          </div>`;
        };
        const pill3 = (field, label, opts) => {
          const v = s[field];
          return `<div style="margin-bottom:.6rem">
            <div style="font-size:.65rem;font-weight:600;color:var(--t2);margin-bottom:.3rem">${label}</div>
            <div class="pills" style="gap:.3rem">
              ${opts.map(o => `<div class="opt pill${v===o?' on':''}" style="font-size:.67rem;padding:3px 9px;cursor:pointer"
                onclick="event.stopPropagation();fSel('${field}','${o.replace(/'/g,"\\'")}');UI.renderForm()">${o}</div>`).join('')}
            </div>
          </div>`;
        };
        return `<div class="conc-service-wrap">
          ${progress(3, 4)}
          ${backBtn}
          <div class="s-lbl" style="margin-bottom:.55rem">Contexte & fichiers</div>

          ${yesNo('concHasLogo','Avez-vous déjà un logo ou une charte graphique ?','Si oui, envoyez les fichiers dans la conversation WA')}
          ${s.concHasLogo==='oui' ? `
            ${pill3('concCharteFmt','Format des fichiers existants',['PDF / AI / EPS','PNG / JPG','Pas de vectoriel (à refaire)'])}
          ` : ''}

          ${yesNo('concHasContent','Avez-vous les textes / contenus déjà rédigés ?','Textes, slogan, coordonnées, descriptions…')}
          ${s.concHasContent==='non' ? `<div style="margin-bottom:.5rem;font-size:.65rem;color:var(--am);padding:.35rem .6rem;background:#fffbeb;border-radius:6px;border-left:2px solid var(--am)">
            Nos graphistes peuvent suggérer des accrochés. Décrivez votre activité dans le brief.
          </div>` : ''}

          ${pill3('concTone','Ton de communication',['Professionnel & Institutionnel','Chaleureux & Accessible','Dynamique & Moderne','Luxe & Exclusif','Humoristique & Décalé'])}

          <div style="margin-bottom:.6rem">
            <div style="font-size:.65rem;font-weight:600;color:var(--t2);margin-bottom:.3rem">Références visuelles <span style="font-weight:400;color:var(--t3)">(facultatif)</span></div>
            <input type="text" class="inp" placeholder="Liens, mots-clés, marques inspirantes…"
              value="${s.concRef||''}" onclick="event.stopPropagation()"
              oninput="event.stopPropagation();curSel.concRef=this.value">
          </div>

          ${yesNo('concUrgent','Délai urgent / contrainte de date ?','')}
          ${s.concUrgent==='oui' ? `<div style="margin-bottom:.6rem">
            <div style="font-size:.65rem;font-weight:600;color:var(--t2);margin-bottom:.3rem">Date souhaitée</div>
            <input type="text" class="inp" placeholder="ex: Avant le 30 mars, avant l'événement X"
              value="${s.concDeadline||''}" onclick="event.stopPropagation()"
              oninput="event.stopPropagation();curSel.concDeadline=this.value">
          </div>` : ''}

          <div style="margin-bottom:.6rem">
            <div style="font-size:.65rem;font-weight:600;color:var(--t2);margin-bottom:.3rem">Informations complémentaires <span style="font-weight:400;color:var(--t3)">(facultatif)</span></div>
            <textarea class="inp" rows="2" placeholder="Slogan, texte à inclure, contraintes spécifiques…"
              onclick="event.stopPropagation()"
              oninput="event.stopPropagation();curSel.concNote=this.value;UI.renderFooter()"
              style="resize:vertical">${s.concNote||''}</textarea>
          </div>

          <button type="button" class="btn btn-p" style="width:100%;justify-content:center;margin-top:.3rem"
            onclick="event.stopPropagation();fSel('concStep',4);UI.renderForm()">
            Choisir un niveau
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        </div>`;
      }

      // ── STEP 4: Tier select + WA ──
      // Build brief summary from all collected data
      const briefSummary = (() => {
        const catObj = CATS.find(x => x.id === cat);
        const rows = [];
        if (catObj) rows.push({ k: 'Support', v: catObj.label });
        const specFields = SPECS[cat] || [];
        specFields.forEach(f => { if (s[f.id]) rows.push({ k: f.label.replace(/\s*\(.*?\)/, ''), v: s[f.id] }); });
        if (s.concNote) rows.push({ k: 'Brief', v: s.concNote.slice(0, 80) + (s.concNote.length > 80 ? '…' : '') });
        if (s.concHasLogo) rows.push({ k: 'Logo existant', v: s.concHasLogo === 'oui' ? 'Oui' : 'Non' });
        if (s.concTone) rows.push({ k: 'Ton', v: s.concTone });
        if (s.concHasContent) rows.push({ k: 'Contenus rédigés', v: s.concHasContent === 'oui' ? 'Oui' : 'Non' });
        if (s.concRef) rows.push({ k: 'Références', v: s.concRef.slice(0, 60) + (s.concRef.length > 60 ? '…' : '') });
        if (s.concUrgent === 'oui') rows.push({ k: 'Urgence', v: s.concDeadline || 'Oui' });
        if (!rows.length) return '';
        return `<div style="margin-bottom:.85rem;border:1.5px solid var(--bd);border-radius:var(--r);overflow:hidden">
          <div style="display:flex;align-items:center;justify-content:space-between;padding:.4rem .65rem;background:var(--s2);border-bottom:1px solid var(--bd)">
            <span style="font-size:.63rem;font-weight:700;color:var(--t2)">Récapitulatif du brief</span>
            <button type="button" onclick="event.stopPropagation();fSel('concStep',1);UI.renderForm()"
              style="font-size:.6rem;color:var(--bl);background:none;border:none;cursor:pointer;font-family:inherit;font-weight:600;padding:0">
              Modifier
            </button>
          </div>
          <div style="padding:.4rem .65rem;display:flex;flex-direction:column;gap:.22rem">
            ${rows.map(r => `<div style="display:flex;gap:.5rem;font-size:.64rem;line-height:1.4">
              <span style="color:var(--t3);min-width:80px;flex-shrink:0">${r.k}</span>
              <span style="color:var(--t1);font-weight:500">${r.v}</span>
            </div>`).join('')}
          </div>
        </div>`;
      })();

      return `<div class="conc-service-wrap">
        ${progress(4, 4)}
        ${backBtn}
        ${briefSummary}
        <div class="s-lbl" style="margin-bottom:.45rem">Niveau de conception</div>
        <div style="font-size:.66rem;color:var(--t3);margin-bottom:.7rem;line-height:1.5">
          Choisissez votre niveau. Le bouton envoie le brief complet au graphiste via WhatsApp.
        </div>
        <div class="design-tier-row">${tiers.map(tierPill).join('')}</div>
        ${!s.designTier ? `<div class="design-wa-placeholder">Sélectionnez un niveau pour envoyer le brief</div>` : ''}
        <div style="margin-top:.75rem;padding:.5rem .7rem;background:var(--s2);border-radius:var(--r);font-size:.62rem;color:var(--t3);line-height:1.5">
          Le brief sera envoyé automatiquement via WhatsApp. Notre graphiste vous contacte pour affiner les détails artistiques.
        </div>
        ${ROLE === 'provider' ? `<div class="conc-custom-row${s.customPriceOpen?' open':''}" onclick="event.stopPropagation();UI.toggleConcCustom()" style="margin-top:.6rem">
          <span class="conc-custom-lbl">${IC['chev-d']} ${s.customPrice?'Prix personnalisé actif':'Personnaliser le prix'}</span>
          ${s.customPrice?`<span style="font-size:.67rem;font-weight:700;color:var(--pu)">${fmt(s.customPrice)} DH</span>`:''}
        </div>
        <div class="conc-custom-panel${s.customPriceOpen?' on':''}">
          <div class="inp-wrap">
            <label class="inp-lbl">Prix de vente HT (DH)</label>
            <input type="number" class="inp" min="0" placeholder="Prix libre…"
              value="${s.customPrice||''}" onclick="event.stopPropagation()"
              oninput="event.stopPropagation();curSel.customPrice=this.value?+this.value:null;UI.renderFooter()">
          </div>
        </div>` : ''}
      </div>`;
    },
    defaults: (p, s) => {
      if (!s.concStep) s.concStep = 1;
      if (!s.designTier) s.designTier = null;
    }
  });

  /* ════════════════════════════════════════════════════════
     CONCEPTION BRIEF MODULES — composable, placeable individually
     in the section builder. All share curSel state (concCat, concStep,
     designTier, concNote etc.) so they work together or standalone.
  ════════════════════════════════════════════════════════ */

  /* ── Helper: shared CATS + SPECS + WA builder (DRY ref) ── */
  /* ════════════════════════════════════════════════════════
     CONCEPTION BRIEF MODULES
     All rendering delegated to brief.js — BRIEF object.
  ════════════════════════════════════════════════════════ */

  /* ── MODULE 1: Category picker ── */
  reg('conc-brief-cat', {
    html: (p, s, db) => {
      // If the product has its own conception_types, use those as categories
      const concTypes = p.conception_types || [];
      const customCats = concTypes.length
        ? concTypes.map(ct => {
            const def = BRIEF.CATALOG.CATS.find(d => d.id === ct.id) || BRIEF.CATALOG.CATS[BRIEF.CATALOG.CATS.length-1];
            return { id:ct.id, label:ct.label||def.label, ico:def.ico };
          })
        : null;
      return BRIEF.catPicker(customCats, s);
    },
    defaults: (p, s) => { if (!s.concCat) s.concCat = null; }
  });

  /* ── MODULE 2: Technical specs (dynamic per concCat) ── */
  reg('conc-brief-specs', {
    html: (p, s) => {
      if (!s.concCat) return `<div style="font-size:.69rem;color:var(--t3);padding:.5rem .7rem;background:var(--s2);border-radius:var(--r)">Sélectionnez d'abord un support dans le module précédent.</div>`;
      return BRIEF.specs(s, s.concCat);
    }
  });

  /* ── MODULE 3: Context, files & deadline ── */
  reg('conc-brief-context', {
    html: (p, s) => BRIEF.context(s)
  });

  /* ── MODULE 4: Brief summary + tier + WA ── */
  /* ── MODULE 4: Brief summary + tier picker ── */
  reg('conc-brief-tier', {
    html: (p, s, db, entry) => {
      const catObj = BRIEF.CATALOG.CATS.find(x => x.id === s.concCat);
      return `<div>
        ${BRIEF.summary(s, catObj?.label)}
        ${BRIEF.tier(p, s, db, entry)}
      </div>`;
    },
    defaults: (p, s) => { if (!s.designTier) s.designTier = null; }
  });

  /* ════════════════════════════════════════════════════════
     DESIGN-TIER-NOPRICE — compact seg selector, no prices
  ════════════════════════════════════════════════════════ */
  reg('design-tier-noprice', {
    html: (p, s, db, entry) => {
      const tiers  = entry?.config?.tiers || db.contact?.design_tiers || BRIEF.CATALOG.DEFAULT_TIERS;
      const chosen = s.designTier || null;
      const wa     = (db.contact?.designer_whatsapp || db.contact?.whatsapp || '').replace(/\D/g,'');
      const icoWA  = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="13" height="13"><path d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z"/></svg>`;
      const t = chosen ? tiers.find(x => x.id === chosen) : null;
      const waUrl  = t ? BRIEF.buildWA(s, p.name||'support', t, wa) : '';
      return `<div>
        <div class="s-lbl" style="margin-bottom:.4rem">Niveau de service</div>
        <div class="seg">
          ${tiers.map(ti =>
            `<button class="seg-btn${chosen===ti.id?' on':''}" type="button"
              onclick="fSel('designTier','${ti.id}');UI.renderFooter()">${ti.label}</button>`
          ).join('')}
        </div>
        ${t ? `<div style="margin-top:.4rem;font-size:.63rem;color:var(--t3)">${t.desc||''}</div>
          ${waUrl ? `<a href="${waUrl}" target="_blank" rel="noopener"
            style="display:inline-flex;align-items:center;gap:.35rem;margin-top:.4rem;
              padding:.4rem .75rem;background:#25D366;color:#fff;border-radius:7px;
              font-size:.7rem;font-weight:700;text-decoration:none">
            ${icoWA} Contacter le graphiste</a>` : ''}` :
          `<div style="margin-top:.3rem;font-size:.62rem;color:var(--t3)">Choisissez un niveau pour continuer</div>`}
      </div>`;
    },
    defaults: (p, s) => { if (!s.designTier) s.designTier = null; }
  });

  /* ════════════════════════════════════════════════════════
     DESIGN-TIER-PICK — card tier selector with prices
  ════════════════════════════════════════════════════════ */
  reg('design-tier-pick', {
    html:     (p, s, db, entry) => BRIEF.tier(p, s, db, entry),
    defaults: (p, s) => { if (!s.designTier) s.designTier = null; }
  });

  /* ════════════════════════════════════════════════════════
     BRIEF-INLINE — standalone brief block for any product
     Place in any product composition to ask the brief
     questions (context: logo, textes, ton, refs, deadline).
     Complements design-file but also works standalone.
  ════════════════════════════════════════════════════════ */
  reg('brief-inline', {
    html: (p, s) => BRIEF.context(s),
    defaults: (p, s) => {}
  });

  /* ════════════════════════════════════════════════════════
     CARNET NCR SECTIONS
  ════════════════════════════════════════════════════════ */

  /* ── CARNET-FORMAT ── */
  reg('carnet-format', {
    html: (p, s) => {
      const sizes = p.sizes || [];
      return `<div>
        <div class="s-lbl">Format</div>
        ${chipList(sizes, s.size, "fSel.bind(null,'size')")}
        ${s.size === 'custom' ? customSizeInputs(s, 'Largeur (mm)', 'Hauteur (mm)', '148', '210') : ''}
      </div>`;
    },
    defaults: (p, s) => {
      const first = (p.sizes || [])[0];
      if (first) { s.size = first.id; s.sizeObj = first; }
    }
  });

  /* ── CARNET-PAGES ── */
  reg('carnet-pages', {
    html: (p, s) => {

      const opts = p.carnet_pages_options || [25, 50, 100];
      return `<div>
        <div class="s-lbl">Feuillets par carnet <span style="font-weight:400;text-transform:none;font-size:.58rem;color:var(--t3)">(couverture non comptée)</span></div>
        <div class="qty-row">
          ${opts.map(n =>
            `<button class="opt qty-btn${s.carnetPages === n ? ' on' : ''}"
               onclick="curSel.carnetPages=${n};UI.renderForm();UI.renderFooter()">${n}</button>`
          ).join('')}
        </div>
        <div style="margin-top:.3rem;font-size:.61rem;color:var(--t3)">
          Total impressions : ${s.carnetPages && s.carnetSouches && s.quantity
            ? fmtN(s.carnetPages * s.carnetSouches * s.quantity) + ' feuilles en offset'
            : '—'}
        </div>
      </div>`;
    },
    defaults: (p, s) => { s.carnetPages = (p.carnet_pages_options || [50])[0]; }
  });

  /* ── CARNET-SOUCHES ── */
  reg('carnet-souches', {
    html: (p, s) => {
      const opts   = p.carnet_souches_options || [2, 3, 4, 5];
      const COLORS = [
        { label:'Blanc', hex:'#ffffff', border:'#d1d5db' },
        { label:'Jaune', hex:'#fef08a', border:'#ca8a04' },
        { label:'Rose',  hex:'#fda4af', border:'#e11d48' },
        { label:'Vert',  hex:'#86efac', border:'#16a34a' },
        { label:'Bleu',  hex:'#93c5fd', border:'#2563eb' },
      ];
      const n    = s.carnetSouches || 2;
      const dots = COLORS.slice(0, n).map(c =>
        `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;
           background:${c.hex};border:1.5px solid ${c.border};flex-shrink:0" title="${c.label}"></span>`
      ).join('');
      return `<div>
        <div class="s-lbl">Nombre de souches</div>
        <div class="chips">
          ${opts.map(nb => {
            const cDots = COLORS.slice(0, nb).map(c =>
              `<span style="width:8px;height:8px;border-radius:50%;background:${c.hex};border:1px solid ${c.border};flex-shrink:0"></span>`
            ).join('');
            return `<div class="opt chip${s.carnetSouches === nb ? ' on' : ''}"
               onclick="curSel.carnetSouches=${nb};UI.renderForm();UI.renderFooter()">
              <strong>${nb} souches</strong>
              <small style="display:flex;gap:3px;align-items:center;margin-top:2px">${cDots}</small>
            </div>`;
          }).join('')}
        </div>
        ${n > 0 ? `<div style="margin-top:.35rem;display:flex;align-items:center;gap:5px;font-size:.63rem;color:var(--t2)">
          <span style="font-weight:600">Composition :</span>
          <span style="display:flex;gap:4px;align-items:center">${dots}</span>
          <span>${COLORS.slice(0, n).map(c => c.label).join(' + ')}</span>
        </div>` : ''}
      </div>`;
    },
    defaults: (p, s) => { s.carnetSouches = (p.carnet_souches_options || [2])[0]; }
  });

  /* ── CARNET-OPTIONS ── */
  reg('carnet-options', {
    html: (p, s) => {
      const colors = s.carnetColors || 4;
      return `<div>
        <div class="s-lbl">Couleurs d-impression offset</div>
        <div class="seg" style="margin-bottom:.55rem">
          ${[1,2,3,4].map(n =>
            `<button class="seg-btn${colors === n ? ' on' : ''}"
               onclick="curSel.carnetColors=${n};UI.renderForm();UI.renderFooter()"
               title="${n} couleur${n > 1 ? 's' : ''}">${n}c</button>`
          ).join('')}
        </div>
        <div class="s-lbl">Options</div>
        <div class="fac-grid">
          <div class="opt fac-cell${s.carnetNumero ? ' on' : ''}"
            onclick="curSel.carnetNumero=!curSel.carnetNumero;UI.renderForm();UI.renderFooter()">
            <span>Numérotation</span><div class="tog${s.carnetNumero ? ' on' : ''}"></div>
          </div>
          <div class="opt fac-cell${s.carnetPerfo ? ' on' : ''}"
            onclick="curSel.carnetPerfo=!curSel.carnetPerfo;UI.renderForm();UI.renderFooter()">
            <span>Perforage</span><div class="tog${s.carnetPerfo ? ' on' : ''}"></div>
          </div>
          <div class="opt fac-cell${s.carnetCover ? ' on' : ''}"
            onclick="curSel.carnetCover=!curSel.carnetCover;UI.renderForm();UI.renderFooter()">
            <span>Couverture imprimée</span><div class="tog${s.carnetCover ? ' on' : ''}"></div>
          </div>
        </div>
        ${s.carnetNumero ? `
        <div style="margin-top:.4rem;display:flex;align-items:center;gap:.5rem;flex-wrap:wrap">
          <span class="s-lbl" style="margin:0">N° de départ :</span>
          <input type="number" class="inp" style="width:90px;flex-shrink:0" min="1" step="1" placeholder="001"
            value="${s.carnetNumStart || 1}"
            oninput="curSel.carnetNumStart=+this.value||1;UI.renderFooter()">
          <span style="font-size:.6rem;color:var(--t3)">Chaque batch commence à ce numéro</span>
        </div>` : ''}
        ${s.carnetCover ? `
        <div style="margin-top:.3rem;font-size:.62rem;color:var(--t3)">
          ${IC.info} Couverture imprimée 1 face, sur papier standard — non comptée dans le nb de feuillets
        </div>` : ''}
      </div>`;
    },
    defaults: (p, s) => {
      s.carnetNumero   = false;
      s.carnetPerfo    = false;
      s.carnetCover    = false;
      s.carnetNumStart = 1;
      s.carnetColors   = 4;
    }
  });

  /* ════════════════════════════════════════════════════════
     ENVELOPE SECTIONS
  ════════════════════════════════════════════════════════ */

  /* ── ENV-SIZE — format chips from DB.envelope_formats ── */
  reg('env-size', {
    html: (p, s, db, entry) => {
      const fmts    = db.envelope_formats || [];
      const allowed = entry?.config?.allowed || null;
      const list    = allowed ? fmts.filter(f => allowed.includes(f.id)) : fmts;
      if (!list.length) return `<div><div class="s-lbl">Format</div><span class="info-tag">${IC.info} Aucun format — ajoutez-en dans Papiers → Enveloppes</span></div>`;
      // Chip layout: name on top, dims below — same as business card
      const chips = list.map(f => {
        const dims = (f.w && f.h) ? `${f.w}×${f.h} mm` : (f.dims || '');
        return `<div class="opt chip${s.envFormatId === f.id ? ' on' : ''}"
          onclick="curSel.envFormatId='${f.id}';curSel.envTypeId=null;UI.renderForm();UI.renderFooter()">
          <strong>${f.name}</strong><small>${dims}</small>
        </div>`;
      }).join('');
      return `<div>
        <div class="s-lbl">Format</div>
        <div class="chips">${chips}</div>
      </div>`;
    },
    defaults: (p, s, db) => { s.envFormatId = (db.envelope_formats || [])[0]?.id || null; }
  });

  /* ── ENV-SUPPORT — type chips from DB.envelope_types ── */
  reg('env-support', {
    html: (p, s, db, entry) => {
      const types   = db.envelope_types || [];
      const allowed = entry?.config?.allowed || null;
      const list    = allowed ? types.filter(t => allowed.includes(t.id)) : types;
      if (!list.length) return `<div><div class="s-lbl">Type</div><span class="info-tag">${IC.info} Aucun type — ajoutez-en dans Papiers → Enveloppes</span></div>`;
      return `<div>
        <div class="s-lbl">Type</div>
        <div class="pills">
          ${list.map(t => `<div class="opt pill${s.envTypeId === t.id ? ' on' : ''}"
            onclick="curSel.envTypeId='${t.id}';UI.renderForm();UI.renderFooter()">
            ${t.name}
          </div>`).join('')}
        </div>
      </div>`;
    },
    defaults: (p, s, db) => { s.envTypeId = (db.envelope_types || [])[0]?.id || null; }
  });

  /* ── ENV-OFFSET-COLORS — color count for envelope offset print ── */
  reg('env-offset-colors', {
    html: (p, s, db, entry) => {
      const paper    = (db.paper_stocks || []).find(e => e.id === s.paper && e.envelope);
      const thresh   = entry?.config?.threshold ?? paper?.print_threshold ?? 500;
      const qty      = s.quantity || 0;
      const eligible = qty >= thresh;
      const colors   = s.envColors || 1;
      const costPer  = paper?.print_cost_per_color || 0;
      // FIX: removed local `fmt` that was shadowing the global formatter
      const printCost = eligible ? costPer * colors * qty : 0;
      return `<div>
        <div class="s-lbl">Impression offset</div>
        ${!eligible
          ? `<span class="info-tag">${IC.info} Disponible à partir de ${thresh.toLocaleString('fr-FR')} pcs</span>`
          : `<div class="seg">
              ${[1,2,3,4].map(n => `<button class="seg-btn${colors === n ? ' on' : ''}" onclick="curSel.envColors=${n};UI.renderForm();UI.renderFooter()">${n} coul.</button>`).join('')}
            </div>
            ${costPer > 0 ? `<div style="font-size:.62rem;color:var(--bl);margin-top:.3rem">${fmt(costPer)} DH/coul × ${colors} = ${fmt(printCost)} DH</div>` : ''}`
        }
      </div>`;
    },
    defaults: (p, s) => { s.envColors = 1; }
  });

  /* ── ENV-FENETRE — window preference (no price impact) ── */
  reg('env-fenetre', {
    html: (p, s) => `<div>
      <div class="s-lbl">Fenêtre</div>
      <div class="seg">
        <button class="seg-btn${!s.envFenetre ? ' on' : ''}" onclick="curSel.envFenetre=false;UI.renderForm()">Sans fenêtre</button>
        <button class="seg-btn${s.envFenetre  ? ' on' : ''}" onclick="curSel.envFenetre=true;UI.renderForm()">Avec fenêtre</button>
      </div>
    </div>`,
    defaults: (p, s) => { s.envFenetre = false; }
  });

  /* ════════════════════════════════════════════════════════
     DESIGN-FILE  — file upload OR design service selector
     design_model in entry.config: 'tier' | 'multipage' | 'devis'
     curSel fields:
       designOption    : 'file' | 'service' | null
       designFileName  : string
       designFileSize  : string
       designTier      : tier id | null
       designPages     : number (multipage)
  ════════════════════════════════════════════════════════ */
  reg('design-file', {
    html: (p, s, db, entry) => {
      const opt   = s.designOption || null;
      const model = entry?.config?.design_model || 'tier';
      const waDesigner = (db.contact?.designer_whatsapp || db.contact?.whatsapp || '').replace(/\D/g,'');

      // Tiers — from entry.config first, then db.contact fallback
      const defaultTiers = model === 'multipage'
        ? [
            { id:'basic',   label:'Basic',   desc:'Mise en page soignée',       price_base:400,  price_per_page:50  },
            { id:'pro',     label:'Pro',     desc:'Design créatif + retouches', price_base:700,  price_per_page:80  },
            { id:'premium', label:'Premium', desc:'Premium · déclinaisons',     price_base:1200, price_per_page:120 },
          ]
        : (db.contact?.design_tiers) || [
            { id:'basic',   label:'Basic',   desc:'Mise en page soignée',       price:200 },
            { id:'pro',     label:'Pro',     desc:'Design créatif + retouches', price:400 },
            { id:'premium', label:'Premium', desc:'Premium · déclinaisons',     price:800 },
          ];
      const tiers      = entry?.config?.tiers || defaultTiers;
      const chosenTier = tiers.find(t => t.id === s.designTier);

      const icoUpload = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="13" height="13"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>`;
      const icoPen    = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="13" height="13"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/></svg>`;
      const icoWA     = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="14" height="14"><path d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z"/></svg>`;

      const tabBtn = (id, ico, label) =>
        `<button class="seg-btn${opt===id?' on':''}" onclick="fSel('designOption','${id}')" type="button">${ico} ${label}</button>`;

      const fileHints = [
        { ico:'<circle cx="12" cy="12" r="10"/><path d="M12 8v4l3 3"/>', txt:'Résolution minimale <strong>300 dpi</strong>' },
        { ico:'<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/>', txt:'Format <strong>PDF, AI ou EPS</strong> vectorisé' },
        { ico:'<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/>', txt:'<strong>3 mm</strong> de fond perdu + marges de sécurité' },
        { ico:'<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>', txt:'Couleurs en mode <strong>CMJN</strong> (pas RVB)' },
      ].map(h => `<div class="design-hint-row">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="11" height="11" style="flex-shrink:0;color:var(--bl);margin-top:.1rem">${h.ico}</svg>
        <span>${h.txt}</span>
      </div>`).join('');

      // ── Build WA URL from chosen tier ──
      function _waUrl(tier) {
        if (!waDesigner || !tier) return '';
        let msg = '';
        if (model === 'multipage') {
          const pages = s.designPages || 1;
          const cost  = (tier.price_base || 0) + (tier.price_per_page || 0) * pages;
          msg = 'Bonjour, je voudrais confier la conception de mon ' + (curProd?.name || 'imprimé') +
                ' (' + pages + ' pages) — Niveau ' + tier.label + ' (' + fmt(cost) + ' DH).';
        } else {
          const briefParts = [];
          ['dfSecteur','dfStyle','dfColors','dfObj','dfLang'].forEach(k => { if (s[k]) briefParts.push(s[k]); });
          if (s.dfRef) briefParts.push('Réf: ' + s.dfRef);
          const briefStr = briefParts.length ? ' · ' + briefParts.join(' · ') : '';
          msg = 'Bonjour, je confie la conception de mon ' + (curProd?.name || 'imprimé') +
                ' — Niveau ' + tier.label + ' (' + (tier.price || 0) + ' DH)' + briefStr + '.';
        }
        return 'https://wa.me/' + waDesigner + '?text=' + encodeURIComponent(msg);
      }

      // ── Tier pill: single button with animated slot switch when selected ──
      // First click → selects tier (shows price/name)
      // Selected state → button shows WA state with slide animation
      function _tierPill(t) {
        const on  = s.designTier === t.id;
        const url = on ? _waUrl(t) : '';
        let priceStr = '';
        if (model === 'multipage') {
          const pages = s.designPages || 1;
          priceStr = fmt((t.price_base || 0) + (t.price_per_page || 0) * pages) + ' DH';
        } else {
          priceStr = fmt(t.price || 0) + ' DH';
        }

        if (on && url) {
          // Selected + WA available → animated slot button morphing to WA
          return `<div class="design-tier-pill on design-tier-wa-active">
            <div class="design-tier-slot-wrap">
              <div class="design-tier-slot-out">
                <span class="design-tier-pill-price">${priceStr}</span>
                <span class="design-tier-pill-name">${t.label}</span>
              </div>
              <a class="design-tier-slot-in" href="${url}" target="_blank" rel="noopener"
                onclick="event.stopPropagation()">
                ${icoWA}<span>Engagez un graphiste</span>
              </a>
            </div>
            <div class="design-tier-pill-desc">${t.desc}</div>
            <button class="design-tier-desel" onclick="fSel('designTier',null)" title="Changer">✕</button>
          </div>`;
        }

        return `<div class="design-tier-pill${on ? ' on' : ''}"
          onclick="fSel('designTier','${t.id}')">
          <div class="design-tier-pill-top">
            <span style="width:10px"></span>
            <span class="design-tier-pill-price">${priceStr}</span>
          </div>
          <div class="design-tier-pill-name">${t.label}</div>
          <div class="design-tier-pill-desc">${t.desc}</div>
        </div>`;
      }

      let body = '';

      // ── FILE tab ──
      if (opt === 'file') {
        if (s.designFileName) {
          body = `<div class="design-file-chosen">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="15" height="15" style="color:var(--gn);flex-shrink:0"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
            <span class="design-file-name">${s.designFileName}</span>
            ${s.designFileSize ? `<span class="design-file-sz">${s.designFileSize}</span>` : ''}
            <button class="design-file-rm" onclick="DESIGN.clearFile()" type="button">✕</button>
          </div>
          <div class="design-hints" style="margin-top:.5rem">${fileHints}</div>
          <div style="font-size:.6rem;color:var(--t3);margin-top:.4rem">Envoyez votre fichier par WhatsApp ou email après la commande.</div>`;
        } else {
          body = `<div class="design-drop-zone" id="designDropZone"
            onclick="document.getElementById('designFileInput').click()"
            ondragover="event.preventDefault();this.classList.add('drag-over')"
            ondragleave="this.classList.remove('drag-over')"
            ondrop="DESIGN.onDrop(event)">
            ${icoUpload}
            <span>Glissez votre fichier ou <strong>cliquez pour parcourir</strong></span>
            <span class="design-drop-hint">PDF · AI · EPS · PSD · PNG — max 50 Mo</span>
          </div>
          <input type="file" id="designFileInput" style="display:none"
            accept=".pdf,.ai,.psd,.png,.jpg,.jpeg,.eps,.tiff,.tif"
            onchange="DESIGN.onFileInput(this)">
          <div class="design-hints" style="margin-top:.6rem">${fileHints}</div>`;
        }

      // ── SERVICE tab ──
      } else if (opt === 'service') {

        // ── SERVICE tab: product-specific brief + tier picker ──

        if (model === 'tier') {
          body = BRIEF.inline(p, s, db, entry?.config) + `<div class="design-tier-row">${tiers.map(_tierPill).join('')}</div>
            ${!chosenTier ? `<div class="design-wa-placeholder">Choisissez un niveau ci-dessus</div>` : ''}`;

        } else if (model === 'multipage') {
          const pages = s.designPages || 1;
          const pageInput = `<div class="design-pages-row">
            <span class="design-pages-lbl">Nombre de pages :</span>
            <div class="design-pages-ctrl">
              <button type="button" onclick="DESIGN.setPages(${Math.max(1,pages-1)})">−</button>
              <span class="design-pages-val">${pages}</span>
              <button type="button" onclick="DESIGN.setPages(${pages+1})">+</button>
            </div>
          </div>`;
          body = BRIEF.inline(p, s, db, entry?.config) + pageInput + `<div class="design-tier-row">${tiers.map(_tierPill).join('')}</div>
            ${!chosenTier ? `<div class="design-wa-placeholder">Choisissez un niveau ci-dessus</div>` : ''}`;

        } else if (model === 'devis') {
          const devisText = entry?.config?.devis_text ||
            'Conception sur mesure — tarif selon cahier des charges. Contactez-nous pour un devis gratuit.';
          const waDevisMsg = waDesigner
            ? 'https://wa.me/' + waDesigner + '?text=' + encodeURIComponent('Bonjour, je souhaite un devis de conception pour mon ' + (curProd?.name || 'imprimé') + '.')
            : '';
          body = `<div class="design-devis-block">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="18" height="18" style="color:var(--bl);flex-shrink:0"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/></svg>
            <p class="design-devis-txt">${devisText}</p>
          </div>
          ${waDevisMsg ? `<a class="design-wa-btn design-wa-slide" href="${waDevisMsg}" target="_blank" rel="noopener">
            ${icoWA}<span>Demander un devis</span>
          </a>` : ''}`;
        }
      }

      return `<div class="design-section">
        <div class="s-lbl">Conception & fichier</div>
        <div class="seg" style="margin-bottom:.65rem">
          ${tabBtn('file',    icoUpload, 'J\'ai mon fichier')}
          ${tabBtn('service', icoPen,    'Créer pour moi')}
        </div>
        ${body}
      </div>`;
    },
  });
  return registry;
})();

/* ════════════════════════════════════════════════════════
   DESIGN  — file picker helpers (global, called from inline events)
════════════════════════════════════════════════════════ */
const DESIGN = (() => {
  function _fmtSize(bytes) {
    if (bytes < 1024)       return bytes + ' o';
    if (bytes < 1048576)    return (bytes/1024).toFixed(0) + ' Ko';
    return (bytes/1048576).toFixed(1) + ' Mo';
  }
  function _apply(file) {
    if (!file) return;
    curSel.designOption   = 'file';
    curSel.designFileName = file.name;
    curSel.designFileSize = _fmtSize(file.size);
    curSel.designTier     = null;
    UI.renderForm();
    UI.renderFooter();
  }
  function onFileInput(input) {
    const file = input.files?.[0]; if (!file) return;
    _apply(file);
    input.value = '';
  }
  function onDrop(e) {
    e.preventDefault();
    document.getElementById('designDropZone')?.classList.remove('drag-over');
    const file = e.dataTransfer?.files?.[0]; if (!file) return;
    _apply(file);
  }
  function clearFile() {
    curSel.designFileName = null;
    curSel.designFileSize = null;
    UI.renderForm();
    UI.renderFooter();
  }
  function setPages(n) {
    curSel.designPages = Math.max(1, n);
    UI.renderForm();
    UI.renderFooter();
  }
  return { onFileInput, onDrop, clearFile, setPages };
})();
