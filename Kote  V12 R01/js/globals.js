'use strict';


/* ════════════════════════════════════════════════════════
   CONSTANTS & GLOBALS
   ════════════════════════════════════════════════════════ */
const APP_VERSION = 'kote-v9.6';

// Shared mutable state — kept minimal and explicit
let DB       = null;   // loaded data.json
let curProd  = null;   // currently configured product
let curSel   = {};     // current selection state
let editId   = null;   // cart item being edited (null = new)
let detailOpen = false;

/* DOM shortcut */
const $ = id => document.getElementById(id);

/* ════════════════════════════════════════════════════════
   FORMATTERS  (pure, no side-effects)
   ════════════════════════════════════════════════════════ */
const fmt  = n => n.toLocaleString('fr-MA', {minimumFractionDigits:2, maximumFractionDigits:2});
const fmtN = n => n.toLocaleString('fr-FR').replace(/\u202F/g, '\u00A0');

/* ════════════════════════════════════════════════════════
   ICONS  (SVG sprite map, keyed by name)
   ════════════════════════════════════════════════════════ */
const IC = (() => {
  const s = (d, sw=1.75) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}">${d}</svg>`;
  return {
    'credit-card': s('<rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>'),
    'file-text':   s('<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>'),
    'layout':      s('<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="13" y1="21" x2="13" y2="9"/>'),
    'book-open':   s('<path d="M2 3h6a4 4 0 014 4v14a3 3 0 00-3-3H2z"/><path d="M22 3h-6a4 4 0 00-4 4v14a3 3 0 013-3h7z"/>'),
    'book':        s('<path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/>'),
    'tag':         s('<path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/>'),
    'image':       s('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>'),
    'scroll':      s('<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z"/><polyline points="14 2 14 8 20 8"/>'),
    'flag':        s('<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/>'),
    'pen-tool':    s('<path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/>'),
    'check':       s('<polyline points="20 6 9 17 4 12"/>', 2.5),
    'cart':        s('<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 001.99 1.61h9.72a2 2 0 001.99-1.61L23 6H6"/>', 2),
    'chev-r':      s('<path d="M9 18l6-6-6-6"/>', 2),
    'chev-d':      s('<path d="M6 9l6 6 6-6"/>', 2),
    'trash':       s('<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/><path d="M10 11v6M14 11v6M9 6V4h6v2"/>', 1.8),
    'edit':        s('<path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 013 3L12 15l-4 1 1-4z"/>', 1.8),
    'truck':       s('<rect x="1" y="3" width="15" height="13" rx="1"/><path d="M16 8h4l3 3v5h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>', 1.8),
    'arrow-l':     s('<path d="M19 12H5M12 5l-7 7 7 7"/>', 2),
    'info':        s('<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>', 2),
    'plus':        s('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>', 2),
    'alert':       s('<path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>', 2),
    'file-plus':   s('<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><line x1="9" y1="15" x2="15" y2="15"/>', 1.8),
    'layers':      s('<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>'),
    'printer':     s('<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>'),
    'clock':       s('<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>'),
    'wifi-off':    s('<line x1="1" y1="1" x2="23" y2="23"/><path d="M16.72 11.06A10.94 10.94 0 0119 12.55M5 12.55a10.94 10.94 0 015.17-2.39M10.71 5.05A16 16 0 0122.56 9M1.42 9a15.91 15.91 0 014.7-2.88M8.53 16.11a6 6 0 016.95 0M12 20h.01"/>'),
    'whatsapp':    s('<path d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z"/>', 1.8),
    'mail':        s('<path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/>', 1.8),
  };
})();

/* ════════════════════════════════════════════════════════
   SECTION_CATALOG  — master vocabulary of all section types
   Used by the admin section builder + DB migration
   ════════════════════════════════════════════════════════ */
const SECTION_CATALOG = [
  { id:'size',            label:'Formats / Tailles',      icon:'layout',    group:'structure',  configurable:true,  desc:'Sélection du format'              },
  { id:'paper',           label:'Papier',                 icon:'file-text', group:'materials',  configurable:true,  desc:'Papier standard + spéciaux'       },
  { id:'sides',           label:'Recto / Recto-Verso',    icon:'layers',    group:'structure',  configurable:false, desc:'Mode d\'impression'               },
  { id:'lam',             label:'Pelliculage',             icon:'tag',       group:'finish',     configurable:true,  desc:'Finition de surface'              },
  { id:'addon',           label:'Façonnage & finitions',  icon:'flag',      group:'finish',     configurable:true,  desc:'Options spéciales'                },
  { id:'qty',             label:'Quantité',               icon:'scroll',    group:'order',      configurable:true,  desc:'Paliers de quantité'              },
  { id:'notes',           label:'Notes & instructions',   icon:'file-plus', group:'order',      configurable:false, desc:'Champ texte libre'                },
  { id:'depl-format',     label:'Format dépliant',        icon:'scroll',    group:'structure',  configurable:true,  desc:'Format ouvert + pliage'           },
  { id:'cat-pages',       label:'Nombre de pages',        icon:'book',      group:'structure',  configurable:true,  desc:'Sélecteur de pages catalogue'     },
  { id:'cat-int',         label:'Intérieur catalogue',    icon:'layers',    group:'materials',  configurable:true,  desc:'Papier + finition intérieur'      },
  { id:'cat-cov',         label:'Couverture catalogue',   icon:'book-open', group:'materials',  configurable:true,  desc:'Papier + finition couverture'     },
  { id:'cat-bind',        label:'Reliure',                icon:'book',      group:'structure',  configurable:false, desc:'Type de reliure'                  },
  { id:'gf-material',     label:'Matière grand format',   icon:'image',     group:'materials',  configurable:false, desc:'Support d\'impression GF'         },
  { id:'gf-dims',         label:'Dimensions libres',      icon:'layout',    group:'structure',  configurable:false, desc:'Largeur × hauteur en cm'          },
  { id:'gf-options',      label:'Options grand format',   icon:'flag',      group:'finish',     configurable:true,  desc:'Finitions grand format'           },
  { id:'rollup-size',     label:'Format roll-up',         icon:'scroll',    group:'structure',  configurable:true,  desc:'Format prédéfini roll-up'         },
  { id:'rollup-options',  label:'Options roll-up',        icon:'flag',      group:'structure',  configurable:false, desc:'Support aluminium'                },
  { id:'chemise-options', label:'Options chemise',         icon:'folder',    group:'finish',     configurable:false, desc:'Rabat collé / rabat imprimé'      },
  { id:'pancarte-support',label:'Support rigide',          icon:'layers',    group:'materials',  configurable:false, desc:'Forex / Plexiglass / MDF'         },
  { id:'sac-format',      label:'Format sac (L×H×S)',      icon:'package',   group:'structure',  configurable:true,  desc:'Largeur × Hauteur × Soufflet + format ouvert calculé. Tailles prédéfinies configurables' },
  { id:'sac-cordon',     label:'Couleur du cordon',       icon:'tag',       group:'finish',     configurable:true,  desc:'Palette de couleurs de cordon + color picker libre' },
  { id:'sac-options',    label:'Options sac (à la carte)',icon:'plus-circle',group:'finish',    configurable:true,  desc:'Options configurables avec nom et prix (ex: Cordon doré +2 DH)' },
  { id:'gadget-qty',      label:'Quantité gadget',         icon:'package',   group:'order',      configurable:true,  desc:'Quantités fixes — gadgets'        },
  { id:'conception-type', label:'Prestation conception',  icon:'pen-tool',  group:'conception', configurable:false, desc:'Type de prestation conception — formulaire 4 étapes intégré'    },
  { id:'conc-brief-cat',  label:'Brief · Support',        icon:'pen-tool',  group:'conception', configurable:false, desc:'Sélecteur de catégorie de conception (logo, carte, flyer…)'     },
  { id:'conc-brief-specs',label:'Brief · Spécifications', icon:'layers',    group:'conception', configurable:false, desc:'Champs techniques dynamiques selon le support choisi'            },
  { id:'conc-brief-context',label:'Brief · Contexte',     icon:'file-text', group:'conception', configurable:false, desc:'Logo existant, textes, ton, références, deadline'               },
  { id:'conc-brief-tier', label:'Brief · Niveau + WA',    icon:'send',      group:'conception', configurable:false, desc:'Récapitulatif + choix du niveau + bouton WhatsApp graphiste'    },
  { id:'design-tier-noprice', label:'Niveau sans prix',  icon:'layers',    group:'design',     configurable:true,  desc:'Sélecteur Basic/Pro/Premium en style seg — sans affichage de prix' },
  { id:'design-tier-pick',    label:'Niveau avec prix',  icon:'layers',    group:'design',     configurable:true,  desc:'Sélecteur de niveau avec prix configurable + bouton WA graphiste'  },
  { id:'brief-inline',        label:'Brief contexte',    icon:'file-text', group:'design',     configurable:false, desc:'Questions contexte : logo existant, textes, ton, références, deadline — placeable dans tout produit' },
  { id:'carnet-format',   label:'Format carnet',           icon:'book',      group:'structure',  configurable:false, desc:'Format du carnet NCR'             },
  { id:'carnet-pages',    label:'Feuillets par carnet',    icon:'book-open', group:'structure',  configurable:false, desc:'Nombre de feuillets (hors couv.)' },
  { id:'carnet-souches',  label:'Nombre de souches',       icon:'layers',    group:'materials',  configurable:false, desc:'2 à 5 souches NCR couleurs'       },
  { id:'carnet-options',  label:'Options carnet',          icon:'flag',      group:'finish',     configurable:false, desc:'Numérotation, perfo, couverture'  },
  { id:'env-fenetre',      label:'Fenêtre enveloppe',        icon:'credit-card',group:'materials', configurable:false, desc:'Avec / sans fenêtre (choix client)'},
  { id:'env-size',         label:'Format enveloppe',          icon:'layout',     group:'structure', configurable:true,  desc:'Formats DL / C6 / C5… sélectionnables'},
  { id:'env-support',      label:'Support enveloppe',         icon:'credit-card',group:'materials', configurable:true,  desc:'Autodex / Normal / Spécial'},
  { id:'env-offset-colors',label:'Couleurs offset env.',      icon:'layers',     group:'finish',    configurable:true,  desc:'Impression offset — nb couleurs'},
  { id:'design-file',      label:'Conception & fichier',      icon:'pen-tool',   group:'design',    configurable:true,  desc:'Upload fichier client + niveaux de conception graphique'},
];

/* ── Helper: normalise product sections → composition array ── */
function _getComposition(p) {
  if (p.composition) return p.composition;
  return (p.sections || []).map(s => ({ type_id: s, config: {} }));
}

/* ── DB migration: convert old flat arrays → composition ── */
function _migrateDB(db) {
  if (!db?.products) return;
  db.products.forEach(p => {
    if (p.composition) return;   // already new format
    const sections = p.sections || [];
    p.composition = sections.map(sid => {
      const entry = { type_id: sid, config: {} };
      switch (sid) {
        case 'paper':
          entry.config = {
            allowed: [...(p.paper_stocks || [])],
            special: [...(p.paper_stocks_special || [])],
          };
          break;
        case 'lam':
          entry.config = { allowed: [...(p.finishes_lam || [])] };
          break;
        case 'addon':
          entry.config = { allowed: [...(p.finishes_addon || [])] };
          break;
        case 'cat-int':
          entry.config = {
            allowed: [...(p.paper_stocks || [])],
            lam:     [...(p.finishes_lam_int || [])],
          };
          break;
        case 'cat-cov':
          entry.config = {
            allowed: [...(p.paper_stocks_cover || [])],
            lam:     [...(p.finishes_lam || [])],
          };
          break;
        case 'gf-options':
          entry.config = { allowed: [...(p.gf_finish_options || [])] };
          break;
        default:
          entry.config = {};
      }
      return entry;
    });
  });
}
