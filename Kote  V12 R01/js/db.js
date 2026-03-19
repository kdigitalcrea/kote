'use strict';

const DB_MOD = (() => {

  let _source = DEFAULT_SOURCE; // runtime active source

  /* ── JSON button dual-state: "JSON" when loaded, "Charger" when not ── */
  function _updateJsonBtn(state) {
    const btn = $('dbBtnJson');
    if (!btn) return;
    if (_source !== 'json') {
      /* Supabase mode — restore default label, normal toggle behaviour */
      btn.textContent = 'JSON';
      btn.onclick = () => DB_MOD.setSource('json');
      return;
    }
    if (state === 'on') {
      /* JSON loaded fine — show "JSON", click re-fetches */
      btn.textContent = 'JSON';
      btn.onclick = () => DB_MOD.setSource('json');
    } else {
      /* Not loaded / error — show "Charger", click opens file picker */
      btn.textContent = 'Charger';
      btn.onclick = () => $('dbFile')?.click();
    }
  }

  /* ── Toggle UI sync ── */
  function _syncToggleUI() {
    const bjson = $('dbBtnJson'), bsupa = $('dbBtnSupa');
    if (!bjson || !bsupa) return;
    bjson.classList.toggle('on', _source === 'json');
    bsupa.classList.toggle('on', _source === 'supabase');
    /* On source switch, reset JSON button to pending state if switching to JSON */
    if (_source === 'json') _updateJsonBtn('');
    // Update empty-state content to match active source
    const isSupa = _source === 'supabase';
    const title = $('vDBTitle'), sub = $('vDBSub'), btn = $('vDBBtn');
    if (title) title.textContent = isSupa ? 'Connexion Supabase…' : 'Aucune base chargée';
    if (sub)   sub.innerHTML     = isSupa
      ? 'Connexion en cours à <strong>Supabase</strong>…'
      : 'Chargez votre fichier <strong>data.json</strong>';
    if (btn) {
      btn.style.display = isSupa ? 'none' : 'inline-flex';
    }
  }

  /* ── Status helper ── */
  function _status(text, state = '') {
    const st  = $('dbStatus'); if (!st) return;
    const dot = $('dbDot');
    st.textContent = text;
    st.title = text;
    st.className = 'sb-db-st' + (state ? ' ' + state : '');
    if (dot) {
      dot.className = 'sb-db-dot';
      if      (state === 'on')  dot.classList.add('connected');
      else if (state === 'err') dot.classList.add('error');
      else                      dot.classList.add('pending');
    }
    _updateJsonBtn(state);
    if (typeof ADMIN !== 'undefined' && ADMIN.syncDbDot) ADMIN.syncDbDot();
  }

  /* ── Apply parsed DB object ── */
  function _apply(parsed, label) {
    DB = parsed;
    _migrateDB(DB);
    window._jsonClients = Array.isArray(parsed._clients) ? parsed._clients : null;
    window._jsonQuotes  = Array.isArray(parsed._quotes)  ? parsed._quotes  : null;
    _status(label, 'on');
    _updateJsonBtn('on');
    if (ROLE === 'provider') {
      const tag = $('admSourceTag');
      if (tag) tag.textContent = DB_MOD.getSource() === 'supabase' ? 'Supabase' : 'JSON local';
      // Go to dashboard — ADMIN.goToDash handles all display logic
      if (typeof ADMIN !== 'undefined') {
        ADMIN.goToDash();
      } else {
        // Fallback if ADMIN not loaded yet
        $('vDB').style.display   = 'none';
        $('vDash').style.display = 'flex';
      }
      UI.buildSidebar();
      DASHBOARD.load();
    } else {
      UI.buildSidebar();
      UI.show('vEmpty');
      if (typeof AUTH !== 'undefined') AUTH.init();
    }
  }

  /* ── Session persistence ── */
  function _save(raw, name) {
    try {
      sessionStorage.setItem('kote_db',        raw);
      sessionStorage.setItem('kote_db_name',   name);
      sessionStorage.setItem('kote_db_source', _source);
    } catch (_) {}
  }

  /* ── Manual file upload ── */
  function onFile(input) {
    const file = input.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = e => {
      let parsed;
      try { parsed = JSON.parse(e.target.result); }
      catch { alert('JSON invalide.'); return; }
      _source = 'json';
      _syncToggleUI();
      _apply(parsed, file.name);
      _save(e.target.result, file.name);
    };
    reader.readAsText(file);
    input.value = '';
  }

  /* ── Fetch data.json — falls back to file upload prompt if not found ── */
  async function _fetchJSON() {
    _status('Chargement…', 'pending');
    try {
      const res = await fetch('./data.json');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const parsed = await res.json();
      _apply(parsed, 'data.json');
      _save(JSON.stringify(parsed), 'data.json');
    } catch(e) {
      _status('data.json introuvable', 'err');
      console.warn('DB_MOD: data.json fetch failed', e);
      /* Show file upload prompt prominently */
      const title = $('vDBTitle'), sub = $('vDBSub'), btn = $('vDBBtn');
      if (title) title.textContent = 'Aucune base chargée';
      if (sub)   sub.innerHTML = 'Chargez votre fichier <strong>data.json</strong>';
      if (btn) {
        btn.style.display = 'inline-flex';
        btn.onclick = () => $('dbFile').click();
      }
    }
  }

  /* ── Fetch Supabase kote_config view ── */
  async function _fetchSupabase() {
    _status('Connexion…', 'pending');
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/kote_config?select=*&id=eq.1`,
        { headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': 'Bearer ' + SUPABASE_ANON_KEY } }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rows = await res.json();
      if (!rows || !rows.length) throw new Error('Aucun résultat');
      const parsed = rows[0];
      _apply(parsed, 'Supabase');
      _save(JSON.stringify(parsed), 'Supabase');
    } catch(e) {
      _status('Supabase erreur', 'err');
      console.warn('DB_MOD: Supabase fetch failed', e);
      // Update empty state to show error + retry
      const title = $('vDBTitle'), sub = $('vDBSub'), btn = $('vDBBtn');
      if (title) title.textContent = 'Connexion Supabase échouée';
      if (sub)   sub.innerHTML = 'Impossible de joindre la base.<br>Vérifiez vos identifiants ou chargez un fichier JSON.';
      if (btn) { btn.style.display = 'inline-flex'; btn.textContent = 'Charger data.json'; btn.onclick = () => $('dbFile').click(); }
    }
  }

  /* ── Source toggle (called by UI buttons) ── */
  function setSource(src) {
    _source = src;
    _syncToggleUI();
    if (src === 'json')      _fetchJSON();
    else                     _fetchSupabase();
  }

  /* ── Session restore ── */
  function tryRestore() {
    _syncToggleUI();
    try {
      if (sessionStorage.getItem('kote_version') !== APP_VERSION) {
        sessionStorage.clear();
        sessionStorage.setItem('kote_version', APP_VERSION);
        // Fall through to auto-boot
      } else {
        const raw  = sessionStorage.getItem('kote_db');
        const name = sessionStorage.getItem('kote_db_name') || 'data.json';
        const src  = sessionStorage.getItem('kote_db_source') || DEFAULT_SOURCE;
        if (raw) {
          _source = src; _syncToggleUI();
          _apply(JSON.parse(raw), name);
          return;
        }
      }
    } catch (_) {}
    // Auto-boot from DEFAULT_SOURCE
    if (DEFAULT_SOURCE === 'supabase') _fetchSupabase();
    else                               _fetchJSON();
  }

  /* ── Persist after admin edits ── */
  function persistCurrent() {
    try { sessionStorage.setItem('kote_db', JSON.stringify(DB)); } catch (_) {}
  }

  async function pushToSupabase() {
    const body = {};
    Object.keys(DB).forEach(k => { if (k !== 'id') body[k] = DB[k]; });
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/kote_config?id=eq.1`,
        {
          method:  'PATCH',
          headers: {
            'apikey':        SUPABASE_ANON_KEY,
            'Authorization': 'Bearer ' + SUPABASE_ANON_KEY,
            'Content-Type':  'application/json',
            'Prefer':        'return=representation',
          },
          body: JSON.stringify(body),
        }
      );

      const rawText = await res.text();

      if (res.status === 403 || res.status === 401) return { ok: false, reason: 'permission' };
      if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };

      let rows;
      try { rows = JSON.parse(rawText); } catch(_) { rows = null; }
      if (!rows || !rows.length) return { ok: false, reason: 'no_rows' };

      return { ok: true };
    } catch(e) {
      console.warn('DB_MOD: network error', e);
      return { ok: false, reason: 'network' };
    }
  }

  function getSource() { return _source; }

  return { onFile, tryRestore, persistCurrent, setSource, pushToSupabase, getSource };
})();
