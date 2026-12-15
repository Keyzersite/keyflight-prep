/* KeyFlight Prep — synchronisation entre appareils (tablette, téléphone, PC) avec un code perso.
   Pas de compte ni de mot de passe : un code de 12 caractères relie tes appareils.
   Données synchronisées : nav en cours, navs enregistrées, avions, carnet de vol, quiz, NOTAM collés, notes de vol.
   Chaque clé garde l'heure de sa dernière modification : la plus récente gagne. */
'use strict';
(function () {
  const A = () => window.KFAPP;
  const KEYS = ['kf.current', 'kf.navs', 'kf.aircraft', 'kf.logbook', 'kf.quiz', 'kf.quizcfg', 'kf.resUser', 'kf.notam', 'kf.wxdocs', 'kf.notes'];
  const UNION = ['kf.navs', 'kf.logbook']; // listes fusionnées quand on relie un appareil
  const RELOAD = ['kf.current', 'kf.aircraft']; // l'application doit se recharger pour les prendre en compte
  const MAX = 900e3;
  const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LS = window.localStorage;
  const set0 = Storage.prototype.setItem, rem0 = Storage.prototype.removeItem;
  const raw = k => { try { return LS.getItem(k); } catch (e) { return null; } };
  const put = (k, v) => { try { v === null ? rem0.call(LS, k) : set0.call(LS, k, v); } catch (e) { /* plein */ } };
  const J = (k, d) => { try { return JSON.parse(raw(k)) ?? d; } catch (e) { return d; } };

  let st = Object.assign({ code: '', last: 0, pushT: 0, meta: {} }, J('kf.sync', {}));
  const saveSt = () => put('kf.sync', JSON.stringify(st));
  let timer = 0, busy = false, status = '', pending = false;
  const fmtCode = c => c.replace(/(.{4})(.{4})(.{4})/, '$1-$2-$3');
  const cleanCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');

  // ---------- suivi des modifications locales ----------
  Storage.prototype.setItem = function (k, v) { set0.call(this, k, v); if (this === LS && KEYS.includes(k)) touched(k); };
  Storage.prototype.removeItem = function (k) { rem0.call(this, k); if (this === LS && KEYS.includes(k)) touched(k); };
  function touched(k) { st.meta[k] = Date.now(); saveSt(); if (st.code) { clearTimeout(timer); timer = setTimeout(push, 4000); } }

  // ---------- échanges avec le serveur ----------
  const api = code => 'api/sync/' + code;
  async function push(all) {
    if (!st.code || busy) { pending = true; return; }
    busy = true;
    try {
      const keys = {};
      KEYS.forEach(k => { const t = st.meta[k] || 0; if (all || t > st.pushT) { const v = raw(k); if (v === null || v.length < MAX) keys[k] = { v, t: t || Date.now() }; } });
      if (!Object.keys(keys).length) { busy = false; return; }
      const r = await fetch(api(st.code), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ keys }) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      st.pushT = Math.max(...Object.values(keys).map(x => x.t)); saveSt(); setStatus('ok');
    } catch (e) { setStatus('off'); }
    busy = false;
    if (pending) { pending = false; setTimeout(push, 500); }
  }
  // récupère les changements des autres appareils ; renvoie la liste des clés appliquées
  async function pull(opts = {}) {
    if (!st.code) return [];
    try {
      const r = await fetch(api(st.code) + '?since=' + (opts.full ? 0 : st.last), { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = await r.json(), got = [];
      for (const [k, rec] of Object.entries(d.keys || {})) {
        if (!KEYS.includes(k)) continue;
        if (opts.union && UNION.includes(k)) { put(k, union(raw(k), rec.v)); st.meta[k] = Date.now(); got.push(k); continue; }
        if (rec.t > (st.meta[k] || 0) && rec.v !== raw(k)) { put(k, rec.v); st.meta[k] = rec.t; got.push(k); }
      }
      st.last = Math.max(st.last, d.now || 0); saveSt(); setStatus('ok');
      return got;
    } catch (e) { setStatus('off'); return null; }
  }
  // fusion de deux listes (navs enregistrées, carnet) sans doublon
  function union(a, b) {
    let x = [], y = [];
    try { x = JSON.parse(a) || []; } catch (e) { /* */ } try { y = JSON.parse(b) || []; } catch (e) { /* */ }
    if (!Array.isArray(x) || !Array.isArray(y)) return b;
    const seen = new Set(), out = [];
    [...y, ...x].forEach(it => { const k = JSON.stringify([it.name, it.at, it.t, it.date, it.dep]); if (!seen.has(k)) { seen.add(k); out.push(it); } });
    out.sort((p, q) => (q.at || q.t || 0) - (p.at || p.t || 0));
    return JSON.stringify(out);
  }
  function applied(got, how) {
    if (!got || !got.length) return;
    const needReload = got.some(k => RELOAD.includes(k));
    if (!needReload) { toast('🔄 Synchronisé depuis un autre appareil'); return; }
    if (document.body.classList.contains('kfv-on')) { pendingBanner(); return; } // jamais pendant un vol
    if (how === 'banner') { pendingBanner(); return; }
    try { sessionStorage.setItem('kf.syncReload', '1'); } catch (e) { /* */ }
    toast('🔄 Nav mise à jour depuis un autre appareil');
    setTimeout(() => location.reload(), 900);
  }
  function pendingBanner() {
    if (document.getElementById('ks-ban')) return;
    const b = document.createElement('div'); b.id = 'ks-ban';
    b.innerHTML = '🔄 Ta nav a été modifiée sur un autre appareil. <button class="btn primary">Mettre à jour</button><button class="btn ghost" data-x>Plus tard</button>';
    b.addEventListener('click', e => { if (e.target.closest('[data-x]')) b.remove(); else if (e.target.closest('button')) location.reload(); });
    document.body.appendChild(b);
  }
  const toast = m => { try { A().toast(m); } catch (e) { /* */ } };

  // ---------- état et bouton ----------
  function setStatus(s) { status = s; const b = document.getElementById('btn-sync'); if (b) { b.classList.toggle('ks-off', s === 'off'); b.classList.toggle('ks-on', !!st.code && s !== 'off'); b.title = !st.code ? 'Synchroniser mes appareils' : s === 'off' ? 'Synchro : pas de connexion, réessai automatique' : 'Synchro active'; } }
  function button() {
    const ta = document.querySelector('.top-actions'); if (!ta || document.getElementById('btn-sync')) return;
    const b = document.createElement('button'); b.className = 'btn ghost icon'; b.id = 'btn-sync'; b.setAttribute('aria-label', 'Synchroniser mes appareils');
    b.innerHTML = '<span>🔄</span><i></i>'; b.addEventListener('click', () => panel());
    ta.insertBefore(b, document.getElementById('btn-theme') || null);
    setStatus(status);
  }

  // ---------- panneau ----------
  function ago(t) { if (!t) return 'jamais'; const s = (Date.now() - t) / 1000; return s < 60 ? 'à l’instant' : s < 3600 ? 'il y a ' + Math.round(s / 60) + ' min' : s < 86400 ? 'il y a ' + Math.round(s / 3600) + ' h' : new Date(t).toLocaleDateString('fr-FR'); }
  function panel(pref) {
    close();
    const el = document.createElement('div'); el.id = 'ks'; el.className = 'ks-wrap';
    const link = location.origin + location.pathname + '#sync=' + st.code;
    el.innerHTML = `<div class="ks-box" role="dialog" aria-label="Synchroniser mes appareils">
      <div class="ks-head"><h2>🔄 Synchroniser mes appareils</h2><button class="btn ghost icon" data-ks="close" aria-label="Fermer">✕</button></div>
      ${st.code ? `
        <p>Cet appareil est relié. Tes navs, avions, carnet de vol et quiz se retrouvent sur tous les appareils reliés avec ce code.</p>
        <div class="ks-code">${fmtCode(st.code)}</div>
        <div class="ks-row"><button class="btn" data-ks="copy">📋 Copier le lien</button><button class="btn primary" data-ks="now">Synchroniser maintenant</button></div>
        <p class="muted small">Dernière synchro : ${ago(st.last)}${status === 'off' ? ' · <b style="color:var(--warn)">pas de connexion, nouvel essai automatique</b>' : ''}.</p>
        <p class="muted small">Sur l’autre appareil : touche 🔄 puis « J’ai déjà un code », ou ouvre le lien copié.</p>
        <div class="ks-row"><button class="btn ghost danger" data-ks="unlink">Délier cet appareil</button></div>`
      : `
        <p>Prépare ta nav sur le PC et retrouve-la sur la tablette au club : <b>nav en cours, navs enregistrées, avions, carnet de vol, quiz</b>. Pas de compte, pas de mot de passe : un code perso relie tes appareils.</p>
        <div class="ks-row"><button class="btn primary" data-ks="create">Créer mon code</button></div>
        <div class="ks-or">ou</div>
        <label class="ks-join"><span>J’ai déjà un code (créé sur un autre appareil)</span>
          <span class="ks-row"><input id="ks-in" class="txt" placeholder="XXXX-XXXX-XXXX" autocapitalize="characters" autocomplete="off" value="${esc(pref ? fmtCode(pref) : '')}"><button class="btn primary" data-ks="join">Relier</button></span></label>`}
      <p class="ks-warn">🔒 Garde ce code pour toi : toute personne qui l’a peut voir et modifier tes navs. Les données sont stockées chez Cloudflare (hébergeur du site), sans nom ni adresse e-mail.</p>
    </div>`;
    document.body.appendChild(el);
    el.addEventListener('click', async e => {
      if (e.target === el) { close(); return; }
      const b = e.target.closest('[data-ks]'); if (!b) return;
      const v = b.dataset.ks;
      if (v === 'close') close();
      if (v === 'create') {
        const c = Array.from(crypto.getRandomValues(new Uint8Array(12)), x => ALPHA[x % ALPHA.length]).join('');
        st = { code: c, last: 0, pushT: 0, meta: st.meta || {} }; saveSt();
        b.disabled = true; b.textContent = 'Envoi…';
        await push(true); await pull();
        panel(); toast('Code créé : relie tes autres appareils avec');
      }
      if (v === 'join') {
        const c = cleanCode(document.getElementById('ks-in').value);
        if (c.length !== 12) { toast('Le code fait 12 caractères'); return; }
        b.disabled = true; b.textContent = 'Connexion…';
        const prev = st; st = { code: c, last: 0, pushT: 0, meta: {} };
        const got = await pull({ full: true, union: true });
        if (got === null) { st = prev; saveSt(); toast('Connexion impossible : vérifie le réseau'); panel(pref); return; }
        if (!got.length) { st = prev; saveSt(); toast('Aucune donnée pour ce code : vérifie-le'); panel(c); return; }
        saveSt(); await push(true);
        close(); applied(got);
      }
      if (v === 'now') { b.disabled = true; await push(); const got = await pull(); panel(); applied(got, 'banner'); if (got && !got.length) toast('Tout est à jour'); }
      if (v === 'copy') { try { await navigator.clipboard.writeText(link); toast('Lien copié : ouvre-le sur l’autre appareil'); } catch (er) { prompt('Copie ce lien :', link); } }
      if (v === 'unlink') {
        if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Appuie encore pour délier'; return; }
        st = { code: '', last: 0, pushT: 0, meta: st.meta }; saveSt(); setStatus(''); panel(); toast('Appareil délié (tes données restent sur cet appareil)');
      }
    });
  }
  function close() { const e = document.getElementById('ks'); if (e) e.remove(); }

  const CSS = `
#btn-sync { position: relative; }
#btn-sync i { position: absolute; right: 5px; top: 5px; width: 8px; height: 8px; border-radius: 50%; background: transparent; }
#btn-sync.ks-on i { background: var(--go); } #btn-sync.ks-off i { background: var(--warn); }
.ks-wrap { position: fixed; inset: 0; z-index: 5000; background: rgb(8 10 14 / .55); display: grid; place-items: center; padding: 16px; }
.ks-box { width: min(480px, 100%); background: var(--surf); color: var(--ink); border-radius: 16px; box-shadow: 0 18px 50px rgb(0 0 0 / .45); padding: 18px; display: flex; flex-direction: column; gap: 12px; max-height: 92vh; overflow: auto; }
.ks-box p { margin: 0; line-height: 1.5; }
.ks-head { display: flex; align-items: center; gap: 8px; } .ks-head h2 { margin: 0; flex: 1; font: 700 22px var(--cond); }
.ks-code { font: 700 clamp(26px, 7vw, 36px) var(--mono); letter-spacing: .08em; text-align: center; padding: 14px; border-radius: 12px; background: var(--surf2); color: var(--acc); user-select: all; }
.ks-row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; } .ks-row .btn { min-height: 46px; }
.ks-row input { flex: 1; min-width: 180px; min-height: 46px; font: 700 18px var(--mono); letter-spacing: .06em; text-transform: uppercase; }
.ks-join { display: flex; flex-direction: column; gap: 6px; font-weight: 600; }
.ks-or { text-align: center; color: var(--muted); font-size: 13px; }
.ks-warn { font-size: 13px; color: var(--muted); padding: 10px 12px; border-radius: 10px; background: var(--surf2); }
#ks-ban { position: fixed; left: 50%; top: 70px; transform: translateX(-50%); z-index: 4800; background: var(--surf); color: var(--ink); border: 1px solid var(--acc); border-radius: 12px; box-shadow: 0 10px 30px rgb(0 0 0 / .3); padding: 10px 12px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; max-width: calc(100vw - 20px); font-weight: 600; }
.kfv-on #ks-ban { display: none; }
@media print { #ks, #ks-ban { display: none !important; } }`;

  // ---------- démarrage ----------
  async function init() {
    const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
    button();
    // lien de liaison : #sync=CODE
    const m = location.hash.match(/^#sync=([A-Za-z0-9-]{12,16})$/);
    if (m) { history.replaceState(null, '', location.pathname + '#carte'); setTimeout(() => { if (st.code === cleanCode(m[1])) toast('Cet appareil est déjà relié'); else panel(cleanCode(m[1])); }, 900); }
    if (!st.code) return;
    let reloaded = false; try { reloaded = sessionStorage.getItem('kf.syncReload') === '1'; sessionStorage.removeItem('kf.syncReload'); } catch (e) { /* */ }
    const got = await pull();
    if (!reloaded) applied(got); else if (got && got.length) applied(got, 'banner');
    push();
    // au retour sur l'onglet : récupère et recharge si besoin ; sinon vérification toutes les 2 min
    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState === 'visible') applied(await pull());
      else if (st.code) push();
    });
    setInterval(async () => { if (document.visibilityState === 'visible' && st.code) applied(await pull(), 'banner'); }, 120e3);
    window.addEventListener('online', () => { push(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.KFSYNC = { panel, push, pull, get code() { return st.code; } };
})();
