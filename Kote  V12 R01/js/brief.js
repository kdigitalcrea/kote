'use strict';

/* ════════════════════════════════════════════════════════
   BRIEF  — Centralized design briefing system
   ────────────────────────────────────────────────────────
   Single source of truth for all brief fields, renders,
   and WA message building.

   Public API:
     BRIEF.inline(p, s, db)      — compact brief inside design-file
                                    "Créer pour moi" tab; skips fields
                                    already collected in the product form
     BRIEF.specs(s, catId)       — pill fields for a given category
     BRIEF.context(s)            — logo/textes/ton/refs/deadline block
     BRIEF.tier(p, s, db, entry) — tier picker + WA slot-morph button
     BRIEF.buildWA(s, prodName, tier, waPhone) — WA message string
     BRIEF.CATALOG               — raw field definitions (keyed by id)
════════════════════════════════════════════════════════ */
const BRIEF = (() => {

  /* ── Shared SVGs ── */
  const icoWA = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="14" height="14"><path d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z"/></svg>`;

  /* ════════════════════════════════════════════════════════
     CATALOG — field definitions
     Two key namespaces:
       byProduct  — keyed by p.id → inline mode (skips form fields)
       byCategory — keyed by conception category id → full wizard mode
  ════════════════════════════════════════════════════════ */

  /* ── Shared field pools ── */
  const F = {
    secteur:   { id:'bfSecteur',  label:'Secteur d\'activité',  opts:['Commerce','Services','BTP / Artisan','Santé','Tech','Restauration','Mode / Luxe','Autre'] },
    style:     { id:'bfStyle',    label:'Style souhaité',       opts:['Pro & Épuré','Coloré & Dynamique','Luxe & Premium','Identique à ma charte'] },
    styleGen:  { id:'bfStyle',    label:'Style',                opts:['Moderne & Minimal','Classique & Sérieux','Créatif & Dynamique','Luxe & Premium'] },
    colors:    { id:'bfColors',   label:'Direction couleurs',   opts:['Couleurs imposées','Libre créatif','Monochrome','Palette charte existante'] },
    lang:      { id:'bfLang',     label:'Langue(s)',            opts:['Français','Arabe','Bilingue','Trilingue'] },
    obj_flyer: { id:'bfObj',      label:'Objectif',             opts:['Promo / Offre','Événement / Soirée','Menu / Carte','Services / Prestations','Lancement produit'] },
    obj_cat:   { id:'bfObj',      label:'Contenu principal',    opts:['Présentation entreprise','Catalogue produits','Services + tarifs','Programme / Événement'] },
    obj_aff:   { id:'bfObj',      label:'Objectif',             opts:['Événement','Publicitaire','Informatif','Décoratif'] },
    styleFlyer:{ id:'bfStyle',    label:'Ambiance visuelle',    opts:['Pro & Sobre','Festif & Coloré','Élégant & Luxe','Moderne & Graphique'] },
    styleCat:  { id:'bfStyle',    label:'Style mise en page',   opts:['Corporate & Sobre','Produit Premium','Coloré & Commercial','Éditorial / Magazine'] },
    usage:     { id:'bfUsage',    label:'Usage',                opts:['Print uniquement','Digital uniquement','Print + Digital'] },
    decl:      { id:'bfDecl',     label:'Déclinaisons',         opts:['Logo simple','+ Version N&B','+ Fond clair/foncé','Pack complet'] },
    format_carte: { id:'bfFormat',label:'Format',               opts:['Standard 9×5,5 cm','Carré 6×6 cm','Slim 9×4 cm','Sur mesure'] },
    sides:     { id:'bfSides',    label:'Impression',           opts:['Recto','Recto-Verso'] },
    finish:    { id:'bfFinish',   label:'Finition',             opts:['Standard','Mat','Brillant','Soft Touch'] },
    format_flyer:{ id:'bfFormat', label:'Format',               opts:['A6','A5','A4','Libre'] },
    format_dep:  { id:'bfFormat', label:'Format ouvert',        opts:['DL (10×21 cm)','A5','A4','Sur mesure'] },
    fold:      { id:'bfFold',     label:'Pliage',               opts:['2 volets','3 volets roulé','3 volets accordéon','4 volets'] },
    format_cat:  { id:'bfFormat', label:'Format',               opts:['A5','A4','Carré 21×21','Sur mesure'] },
    banner_type: { id:'bfType',   label:'Type',                 opts:['Roll-up','Kakémono','X-Banner','Bâche','Totem'] },
    styleBanner: { id:'bfStyle',  label:'Style',                opts:['Pro & Minimal','Coloré & Accrocheur','Luxe','Identique charte'] },
    styleSac:  { id:'bfStyle',    label:'Style packaging',      opts:['Minimaliste (logo)','Coloré & Festif','Premium & Luxe','Identique à charte'] },
    styleAff:  { id:'bfStyle',    label:'Style',                opts:['Pro & Sobre','Festif','Élégant','Graphique / Illustré'] },
    format_aff:{ id:'bfFormat',   label:'Format',               opts:['A3','A2','A1','40×60 cm','Libre'] },
  };

  /* ── byProduct: fields for "Créer pour moi" inline mode
        RULE: never repeat format/paper/sides/finish — those are already in the product form ── */
  const BY_PRODUCT = {
    'business-card': [ F.secteur, F.style, F.colors ],
    'flyer':         [ F.obj_flyer, F.styleFlyer, F.lang ],
    'depliant':      [ F.obj_flyer, F.style, F.lang ],
    'catalogue':     [ F.obj_cat,   F.styleCat,   F.lang ],
    'affiche':       [ F.obj_aff,   F.styleAff ],
    'sac-shopping':  [ F.styleSac,  F.colors ],
    'chemise-rabat': [ F.style ],
    'pancarte':      [ F.styleGen ],
    'rollup':        [ F.styleBanner ],
    'carte-visite':  [ F.secteur, F.style, F.colors ],
    'envelope':      [ F.style ],
    'enveloppe':     [ F.style ],
  };

  /* ── byCategory: fields for standalone conception wizard
        Here format/sides ARE included — user hasn't filled any product form ── */
  const BY_CAT = {
    logo:      [ F.secteur, F.usage,        F.styleGen,   F.decl ],
    carte:     [ F.format_carte, F.sides,   F.style,      F.finish ],
    flyer:     [ F.format_flyer, F.sides,   F.obj_flyer,  F.styleFlyer, F.lang ],
    depliant:  [ F.format_dep,  F.fold,     F.sides,      F.lang ],
    catalogue: [ F.format_cat,  F.styleCat, F.lang ],
    banner:    [ F.banner_type, F.styleBanner ],
    sac:       [ F.sides,       F.styleSac,  F.colors ],
    affiche:   [ F.format_aff,  F.obj_aff,   F.styleAff ],
    autre:     [ F.style ],
  };

  /* ── Category metadata for wizard step 1 ── */
  const CATS = [
    { id:'logo',      label:'Logo & Charte',     ico:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2"/>' },
    { id:'carte',     label:'Carte de visite',   ico:'<rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>' },
    { id:'flyer',     label:'Flyer / Affiche',   ico:'<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/>' },
    { id:'depliant',  label:'Dépliant',          ico:'<path d="M4 4h6v16H4z"/><path d="M10 4h10v16H10z"/>' },
    { id:'catalogue', label:'Catalogue / Livre', ico:'<path d="M2 3h6a4 4 0 014 4v14a3 3 0 00-3-3H2z"/><path d="M22 3h-6a4 4 0 00-4 4v14a3 3 0 013-3h7z"/>' },
    { id:'banner',    label:'Banner / Roll-up',  ico:'<rect x="6" y="2" width="12" height="20" rx="2"/><line x1="6" y1="8" x2="18" y2="8"/>' },
    { id:'affiche',   label:'Affiche',           ico:'<rect x="3" y="3" width="18" height="18" rx="2"/><polyline points="21 15 16 10 5 21"/>' },
    { id:'sac',       label:'Sac / Packaging',   ico:'<path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/>' },
    { id:'autre',     label:'Autre support',     ico:'<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>' },
  ];

  /* ── Default tiers ── */
  const DEFAULT_TIERS = [
    { id:'basic',   label:'Basic',   price:200, desc:'Mise en page soignée' },
    { id:'pro',     label:'Pro',     price:400, desc:'Design créatif + retouches' },
    { id:'premium', label:'Premium', price:800, desc:'Premium · déclinaisons' },
  ];

  /* ════════════════════════════════════════════════════════
     HELPERS
  ════════════════════════════════════════════════════════ */

  function _pill(field, s) {
    const v = s[field.id] || '';
    return `<div style="margin-bottom:.5rem">
      <div style="font-size:.62rem;font-weight:600;color:var(--t2);margin-bottom:.26rem">${field.label}</div>
      <div class="pills" style="gap:.25rem;flex-wrap:wrap">
        ${field.opts.map(o =>
          `<div class="opt pill${v===o?' on':''}" style="font-size:.66rem;padding:3px 9px;cursor:pointer"
            onclick="event.stopPropagation();fSel('${field.id}','${o.replace(/'/g,"\\'")}');UI.renderForm()">
            ${o}
          </div>`
        ).join('')}
      </div>
    </div>`;
  }

  function _refInput(s) {
    return `<div style="margin-top:.35rem">
      <div style="font-size:.62rem;font-weight:600;color:var(--t2);margin-bottom:.22rem">
        Références / inspirations <span style="font-weight:400;color:var(--t3)">(facultatif)</span>
      </div>
      <input type="text" class="inp" style="font-size:.75rem" placeholder="Liens, mots-clés, marques inspirantes…"
        value="${s.bfRef||''}" onclick="event.stopPropagation()"
        oninput="event.stopPropagation();curSel.bfRef=this.value">
    </div>`;
  }

  function _noteInput(s) {
    return `<div style="margin-top:.4rem">
      <div style="font-size:.62rem;font-weight:600;color:var(--t2);margin-bottom:.22rem">
        Brief libre <span style="font-weight:400;color:var(--t3)">(facultatif)</span>
      </div>
      <textarea class="inp" rows="2" placeholder="Style, couleurs, contraintes, inspirations…"
        onclick="event.stopPropagation()"
        oninput="event.stopPropagation();curSel.concNote=this.value;UI.renderFooter()">${s.concNote||''}</textarea>
    </div>`;
  }

  function _yesNo(field, label, s) {
    const v = s[field];
    return `<div style="margin-bottom:.6rem">
      <div style="font-size:.63rem;font-weight:600;color:var(--t2);margin-bottom:.3rem">${label}</div>
      <div class="seg" style="display:inline-flex">
        ${['Oui','Non'].map(o =>
          `<button class="seg-btn${v===o.toLowerCase()?' on':''}" type="button"
            onclick="event.stopPropagation();fSel('${field}','${o.toLowerCase()}');UI.renderForm()">
            ${o}
          </button>`
        ).join('')}
      </div>
    </div>`;
  }

  /* Get tiers from db or product config */
  function _getTiers(p, db, entryCfg) {
    return entryCfg?.tiers || p.design_tiers || db.contact?.design_tiers || DEFAULT_TIERS;
  }

  /* Get designer WA number */
  function _getWA(db) {
    return (db.contact?.designer_whatsapp || db.contact?.whatsapp || '').replace(/\D/g,'');
  }

  /* Context bar: shows already-collected form values as blue pills */
  function _ctxBar(p, s, db) {
    const items = [];
    if (s.sizeObj?.label && s.sizeObj.id !== 'custom') items.push(s.sizeObj.label);
    if (s.paper) { const pObj = (db.paper_stocks||[]).find(x=>x.id===s.paper); if (pObj) items.push(pObj.label); }
    if (s.sides) items.push(s.sides==='double'?'Recto-Verso':'Recto');
    if (s.lam && s.lam!=='none') { const lObj = (db.finishes||[]).find(f=>f.id===s.lam); if (lObj) items.push(lObj.label); }
    if (!items.length) return '';
    return `<div style="margin-bottom:.5rem;display:flex;flex-wrap:wrap;gap:.3rem">
      ${items.map(v => `<span style="font-size:.61rem;padding:2px 8px;background:var(--bl-lt);color:var(--bl);border-radius:20px;font-weight:600">${v}</span>`).join('')}
    </div>`;
  }

  /* ════════════════════════════════════════════════════════
     WA MESSAGE BUILDER
  ════════════════════════════════════════════════════════ */
  function buildWA(s, prodName, tier, waPhone) {
    if (!waPhone || !tier) return '';
    const parts = [];
    // Product context fields (inline mode)
    ['bfSecteur','bfStyle','bfColors','bfObj','bfLang','bfUsage','bfDecl','bfType','bfFold','bfSides','bfFinish','bfFormat'].forEach(k => {
      if (s[k]) parts.push(s[k]);
    });
    // Conception wizard fields
    ['concFormat','concSides','concStyle','concFinish','concObj','concFold','concDecl','concUsage','concSecteur','concLang','concType'].forEach(k => {
      if (s[k]) parts.push(s[k]);
    });
    if (s.bfRef)    parts.push('Réf: ' + s.bfRef);
    if (s.concNote) parts.push(s.concNote);
    const specs = parts.length ? '\n' + parts.map(p => '• ' + p).join('\n') : '';
    const priceStr = tier.price ? ' (' + tier.price + ' DH)' : '';
    const msg = 'Bonjour, je souhaite confier la conception de mon ' + prodName +
                ' — Niveau ' + tier.label + priceStr + '.' + specs;
    return 'https://wa.me/' + waPhone + '?text=' + encodeURIComponent(msg);
  }

  /* ════════════════════════════════════════════════════════
     RENDER: INLINE
     For use inside design-file "Créer pour moi" tab.
     Shows: context bar (already-filled) + product-specific
     brief fields + refs input + tier picker.
  ════════════════════════════════════════════════════════ */
  function inline(p, s, db, entryCfg) {
    const fields = BY_PRODUCT[p.id] || [];
    const tiers  = _getTiers(p, db, entryCfg);
    const wa     = _getWA(db);
    if (!fields.length) return '';

    return `<div style="margin-bottom:.65rem;padding:.55rem .7rem;background:var(--s2);border-radius:var(--r);border-left:2px solid var(--bl)">
      <div style="font-size:.6rem;font-weight:700;color:var(--bl);text-transform:uppercase;letter-spacing:.06em;margin-bottom:.45rem">
        Brief pour le graphiste
      </div>
      ${_ctxBar(p, s, db)}
      ${fields.map(f => _pill(f, s)).join('')}
      ${_refInput(s)}
    </div>`;
  }

  /* ════════════════════════════════════════════════════════
     RENDER: SPECS (for conc-brief-specs module)
     Dynamic pill fields based on chosen category.
  ════════════════════════════════════════════════════════ */
  function specs(s, catId) {
    const fields = BY_CAT[catId] || BY_CAT.autre;
    const catObj = CATS.find(c => c.id === catId);
    return `<div>
      ${catObj ? `<div style="display:flex;align-items:center;gap:.45rem;margin-bottom:.6rem;padding:.35rem .6rem;
          background:var(--bl-lt);border-radius:6px">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="13" height="13"
            style="color:var(--bl);flex-shrink:0">${catObj.ico}</svg>
          <span style="font-size:.7rem;font-weight:700;color:var(--bl)">${catObj.label}</span>
        </div>` : ''}
      <div class="s-lbl" style="margin-bottom:.5rem">Spécifications</div>
      ${fields.map(f => _pill(f, s)).join('')}
      ${catId==='catalogue' ? `<div style="margin-bottom:.55rem">
        <div style="font-size:.63rem;font-weight:600;color:var(--t2);margin-bottom:.28rem">Nombre de pages</div>
        <input type="number" class="inp" style="width:110px" min="4" placeholder="ex: 24"
          value="${s.concPages||''}" onclick="event.stopPropagation()"
          oninput="event.stopPropagation();fSel('concPages',+this.value);UI.renderFooter()">
      </div>` : ''}
      ${_noteInput(s)}
    </div>`;
  }

  /* ════════════════════════════════════════════════════════
     RENDER: CONTEXT (for conc-brief-context module)
     Logo/charte, textes rédigés, ton, refs, deadline.
  ════════════════════════════════════════════════════════ */
  function context(s) {
    const toneOpts = ['Professionnel & Institutionnel','Chaleureux & Accessible','Dynamique & Moderne','Luxe & Exclusif','Humoristique & Décalé'];
    const toneV = s.concTone || '';
    return `<div>
      <div class="s-lbl" style="margin-bottom:.5rem">Contexte & fichiers</div>

      ${_yesNo('concHasLogo','Logo / charte existant(e) ?', s)}
      ${s.concHasLogo==='oui' ? `<div style="margin-bottom:.5rem;font-size:.63rem;color:var(--t3);
          padding:.35rem .55rem;background:var(--bl-lt);border-radius:6px;border-left:2px solid var(--bl)">
          Envoyez vos fichiers (AI, EPS, PDF vectoriel) dans la conversation WhatsApp.
        </div>` : ''}

      ${_yesNo('concHasContent','Textes / contenus rédigés ?', s)}
      ${s.concHasContent==='non' ? `<div style="margin-bottom:.5rem;font-size:.63rem;color:var(--am);
          padding:.3rem .55rem;background:#fffbeb;border-radius:6px;border-left:2px solid var(--am)">
          Nos graphistes peuvent suggérer des accrochés. Décrivez votre activité dans le brief.
        </div>` : ''}

      <div style="margin-bottom:.55rem">
        <div style="font-size:.63rem;font-weight:600;color:var(--t2);margin-bottom:.28rem">Ton de communication</div>
        <div class="pills" style="gap:.28rem;flex-wrap:wrap">
          ${toneOpts.map(o =>
            `<div class="opt pill${toneV===o?' on':''}" style="font-size:.65rem;padding:3px 9px;cursor:pointer"
              onclick="event.stopPropagation();fSel('concTone','${o.replace(/'/g,"\\'")}');UI.renderForm()">${o}</div>`
          ).join('')}
        </div>
      </div>

      ${_yesNo('concUrgent','Délai urgent / contrainte de date ?', s)}
      ${s.concUrgent==='oui' ? `<div style="margin-bottom:.5rem">
        <div style="font-size:.63rem;font-weight:600;color:var(--t2);margin-bottom:.28rem">Date souhaitée</div>
        <input type="text" class="inp" placeholder="ex: Avant le 30 mars, avant l'événement X"
          value="${s.concDeadline||''}" onclick="event.stopPropagation()"
          oninput="event.stopPropagation();curSel.concDeadline=this.value">
      </div>` : ''}

      <div>
        <div style="font-size:.63rem;font-weight:600;color:var(--t2);margin-bottom:.28rem">
          Références visuelles <span style="font-weight:400;color:var(--t3)">(facultatif)</span>
        </div>
        <input type="text" class="inp" placeholder="Liens, mots-clés, marques inspirantes…"
          value="${s.concRef||''}" onclick="event.stopPropagation()"
          oninput="event.stopPropagation();curSel.concRef=this.value">
      </div>
    </div>`;
  }

  /* ════════════════════════════════════════════════════════
     RENDER: TIER PICKER (for conc-brief-tier + design-file)
     Card-style with price + WA slot-morph on selection.
  ════════════════════════════════════════════════════════ */
  function tier(p, s, db, entryCfg) {
    const tiers  = _getTiers(p, db, entryCfg);
    const wa     = _getWA(db);
    const icoChk = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" width="10" height="10"><polyline points="20 6 9 17 4 12"/></svg>`;

    const tierPill = (t) => {
      const on  = s.designTier === t.id;
      const priceStr = t.price != null ? fmt(t.price) + ' DH' : '';
      const waUrl = on ? buildWA(s, p.name||'support', t, wa) : '';

      if (on && waUrl) {
        return `<div class="design-tier-pill on design-tier-wa-active">
          <div class="design-tier-slot-wrap">
            <div class="design-tier-slot-out">
              <span class="design-tier-pill-price">${priceStr}</span>
              <span class="design-tier-pill-name">${t.label}</span>
            </div>
            <a class="design-tier-slot-in" href="${waUrl}" target="_blank" rel="noopener" onclick="event.stopPropagation()">
              ${icoWA}<span>Engagez un graphiste</span>
            </a>
          </div>
          <div class="design-tier-pill-desc">${t.desc||''}</div>
          <button class="design-tier-desel" onclick="event.stopPropagation();fSel('designTier',null);UI.renderForm()" title="Changer">✕</button>
        </div>`;
      }

      return `<div class="design-tier-pill${on?' on':''}"
        onclick="event.stopPropagation();fSel('designTier','${t.id}');UI.renderForm();UI.renderFooter()">
        <div class="design-tier-pill-top">
          <span style="width:10px">${on?icoChk:''}</span>
          <span class="design-tier-pill-price">${priceStr}</span>
        </div>
        <div class="design-tier-pill-name">${t.label}</div>
        <div class="design-tier-pill-desc">${t.desc||''}</div>
      </div>`;
    };

    return `<div>
      <div class="s-lbl" style="margin-bottom:.4rem">Niveau de conception</div>
      <div class="design-tier-row">${tiers.map(tierPill).join('')}</div>
      ${!s.designTier ? `<div class="design-wa-placeholder">Sélectionnez un niveau pour envoyer le brief</div>` : ''}
    </div>`;
  }

  /* ════════════════════════════════════════════════════════
     RENDER: SUMMARY CARD (brief recap before WA)
  ════════════════════════════════════════════════════════ */
  function summary(s, catLabel) {
    const rows = [];
    const labels = {
      bfSecteur:'Secteur', bfStyle:'Style', bfColors:'Couleurs', bfObj:'Objectif',
      bfLang:'Langue', bfUsage:'Usage', bfDecl:'Déclinaisons', bfType:'Type',
      bfFold:'Pliage', bfSides:'Impression', bfFinish:'Finition', bfFormat:'Format',
      bfRef:'Références',
      concSecteur:'Secteur', concStyle:'Style', concObj:'Objectif',
      concFormat:'Format', concSides:'Impression', concFinish:'Finition',
      concFold:'Pliage', concLang:'Langue', concDecl:'Déclinaisons',
      concUsage:'Usage', concType:'Type', concTone:'Ton', concNote:'Brief libre',
      concRef:'Références',
    };
    Object.entries(labels).forEach(([k,l]) => { if (s[k]) rows.push({ k:l, v:s[k] }); });
    if (!rows.length) return '';
    return `<div style="margin-bottom:.5rem;padding:.4rem .6rem;background:var(--s2);border-radius:var(--r)">
      <div style="font-size:.58rem;font-weight:700;color:var(--t3);text-transform:uppercase;letter-spacing:.06em;margin-bottom:.3rem">
        ${catLabel||'Brief'} récapitulatif
      </div>
      ${rows.map(r => `<div style="display:flex;gap:.4rem;font-size:.65rem;padding:.1rem 0">
        <span style="color:var(--t3);min-width:70px">${r.k}</span>
        <span style="color:var(--t1);font-weight:600">${r.v}</span>
      </div>`).join('')}
    </div>`;
  }

  /* ════════════════════════════════════════════════════════
     RENDER: CATEGORY PICKER (for conc-brief-cat module)
  ════════════════════════════════════════════════════════ */
  function catPicker(customCats, s) {
    const list = customCats?.length ? customCats : CATS;
    return `<div>
      <div class="s-lbl" style="margin-bottom:.4rem">Support à concevoir</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.35rem">
        ${list.map(cat => {
          const on = s.concCat === cat.id;
          return `<button type="button" style="display:flex;align-items:center;gap:.55rem;padding:.55rem .7rem;
            border:1.5px solid ${on?'var(--bl)':'var(--bd)'};border-radius:var(--r);
            background:${on?'var(--bl-lt)':'var(--sf)'};cursor:pointer;font-family:inherit;
            text-align:left;transition:all .14s"
            onclick="event.stopPropagation();fSel('concCat','${cat.id}');UI.renderForm()">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="16" height="16"
              style="color:${on?'var(--bl)':'var(--t3)'};flex-shrink:0">${cat.ico}</svg>
            <span style="font-size:.72rem;font-weight:600;color:${on?'var(--bl)':'var(--t1)'}">${cat.label}</span>
          </button>`;
        }).join('')}
      </div>
    </div>`;
  }

  return {
    inline, specs, context, tier, summary, catPicker, buildWA,
    CATALOG: { BY_PRODUCT, BY_CAT, CATS, DEFAULT_TIERS },
  };
})();
