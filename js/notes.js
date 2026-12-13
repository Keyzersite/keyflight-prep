/* KeyFlight Prep — bloc-notes clairances, en mode vol.
   Gros boutons pour noter l'ATIS, le QNH, le code transpondeur, la fréquence et les instructions reçues.
   Le QNH et le code restent affichés sur l'écran de vol. Tout est gardé sur l'appareil. */
'use strict';
(function () {
  const KEY = 'kf.notes';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const utc = (t = Date.now()) => { const d = new Date(t); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); };
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  let N = Object.assign({ atis: '', rwy: '', wind: '', qnh: '', sq: '', fq: '', txt: '', log: [] }, load());
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(N)); } catch (e) { /* */ } chip(); };

  const QUICK = ['Rappelez verticale', 'Rappelez vent arrière', 'Rappelez en finale', 'Rappelez entrée de zone', 'Rappelez point N', 'Rappelez point S',
    'Maintenez 1 500 ft', 'Maintenez 2 500 ft', 'Autorisé à traverser', 'Autorisé à l’atterrissage', 'Numéro 2', 'Prolongez vent arrière',
    'Contactez', 'Squawk', 'Circuit à droite', 'Circuit à gauche'];

  const CSS = `
#kn { position: fixed; inset: 0; z-index: 4500; background: rgb(10 12 16 / .97); color: #fff; overflow-y: auto; padding: max(12px, env(safe-area-inset-top)) 12px max(16px, env(safe-area-inset-bottom)); }
#kn .kn-box { max-width: 980px; margin: 0 auto; display: flex; flex-direction: column; gap: 12px; }
#kn .kn-head { display: flex; align-items: center; gap: 10px; }
#kn .kn-head h2 { margin: 0; flex: 1; font: 700 24px var(--cond); }
#kn .kn-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
#kn label.kn-f { display: flex; flex-direction: column; gap: 4px; background: #1a1f27; border-radius: 12px; padding: 8px 10px; }
#kn label.kn-f small { font: 700 12px var(--cond); letter-spacing: .06em; text-transform: uppercase; color: #9aa6b4; }
#kn input, #kn textarea { width: 100%; border: 0; border-radius: 8px; background: #0e1115; color: #fff; font: 700 26px var(--mono); padding: 8px 10px; min-height: 52px; }
#kn textarea { font: 500 18px/1.4 'Barlow', system-ui, sans-serif; min-height: 84px; resize: vertical; }
#kn input:focus, #kn textarea:focus { outline: 2px solid #ff7a2f; }
#kn .kn-big { grid-column: span 2; }
#kn .kn-q { display: flex; flex-wrap: wrap; gap: 6px; }
#kn button { min-height: 48px; padding: 0 14px; border-radius: 12px; border: 0; background: #262d38; color: #fff; font: 700 15px 'Barlow', system-ui, sans-serif; cursor: pointer; }
#kn button.sq { min-width: 76px; font-family: var(--mono); }
#kn button.sq.em { background: #cc2b23; }
#kn button.pri { background: #e2570f; }
#kn button.ghost { background: transparent; border: 1px solid #39424f; }
#kn .kn-log { display: flex; flex-direction: column; gap: 6px; }
#kn .kn-log div { display: flex; gap: 10px; padding: 8px 10px; border-radius: 10px; background: #1a1f27; font-size: 16px; }
#kn .kn-log b { font-family: var(--mono); color: #ffb36b; flex: none; }
#kn .kn-sub { font: 700 13px var(--cond); letter-spacing: .06em; text-transform: uppercase; color: #9aa6b4; margin-top: 4px; }
.kn-chip { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.kn-chip span { background: rgb(12 14 18 / .86); color: #fff; border-radius: 10px; padding: 6px 10px; font: 700 15px var(--mono); }
.kn-chip span small { font: 700 11px var(--cond); color: #9aa6b4; letter-spacing: .05em; margin-right: 6px; text-transform: uppercase; }
.kn-chip span.em { background: #cc2b23; }
@media (max-width: 600px) { #kn .kn-big { grid-column: 1 / -1; } #kn input { font-size: 22px; } }
@media print { #kn, .kn-chip { display: none !important; } }`;

  // ---------- panneau ----------
  function open() {
    if (document.getElementById('kn')) return;
    const el = document.createElement('div'); el.id = 'kn';
    const f = (k, label, ph, mode, cls) => `<label class="kn-f ${cls || ''}"><small>${label}</small><input data-n="${k}" value="${esc(N[k])}" placeholder="${ph}" inputmode="${mode}" autocomplete="off"></label>`;
    el.innerHTML = `<div class="kn-box">
      <div class="kn-head"><h2>📝 Bloc-notes</h2><button class="pri" data-kn="close">✓ Retour au vol</button></div>
      <div class="kn-sub">ATIS / AFIS</div>
      <div class="kn-grid">${f('atis', 'Information', 'B', 'text')}${f('rwy', 'Piste', '23', 'numeric')}${f('wind', 'Vent', '240/12', 'text')}${f('qnh', 'QNH', '1018', 'numeric')}</div>
      <div class="kn-sub">Transpondeur et fréquence</div>
      <div class="kn-grid">${f('sq', 'Code', '7000', 'numeric')}${f('fq', 'Fréquence', '119.505', 'decimal')}</div>
      <div class="kn-q">${['7000', '7600', '7700'].map(c => `<button class="sq ${c !== '7000' ? 'em' : ''}" data-sq="${c}">${c}</button>`).join('')}</div>
      <div class="kn-sub">Clairance, instruction</div>
      <label class="kn-f"><small>Ce qu’on m’a dit (je le collationne)</small><textarea data-n="txt" placeholder="Ex. : rappelez point N, 1 500 ft, QNH 1018">${esc(N.txt)}</textarea></label>
      <div class="kn-q">${QUICK.map(q => `<button class="ghost" data-qk="${esc(q)}">${esc(q)}</button>`).join('')}</div>
      <div class="kn-q"><button class="pri" data-kn="add">＋ Noter avec l’heure</button><button class="ghost" data-kn="clr">Effacer le texte</button></div>
      <div class="kn-sub">Journal du vol</div>
      <div class="kn-log">${N.log.length ? N.log.slice().reverse().map(x => `<div><b>${esc(x.t)}Z</b><span>${esc(x.s)}</span></div>`).join('') : '<div><span style="color:#9aa6b4">Rien encore. Chaque note est horodatée en UTC.</span></div>'}</div>
      <div class="kn-q"><button class="ghost" data-kn="new">🗑 Nouveau vol (tout effacer)</button></div>
    </div>`;
    document.body.appendChild(el);
    el.addEventListener('input', e => { const k = e.target.dataset.n; if (k) { N[k] = e.target.value; save(); } });
    el.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const ta = el.querySelector('[data-n=txt]');
      if (b.dataset.sq) { N.sq = b.dataset.sq; el.querySelector('[data-n=sq]').value = N.sq; addLog('Transpondeur ' + N.sq); return; }
      if (b.dataset.qk) { ta.value = (ta.value.trim() ? ta.value.trim() + ', ' : '') + b.dataset.qk; N.txt = ta.value; save(); ta.focus(); return; }
      const v = b.dataset.kn;
      if (v === 'close') close();
      if (v === 'clr') { ta.value = ''; N.txt = ''; save(); }
      if (v === 'add') {
        const parts = [N.txt.trim()];
        if (!parts[0]) { const kv = [N.atis && 'Info ' + N.atis.toUpperCase(), N.rwy && 'piste ' + N.rwy, N.wind && 'vent ' + N.wind, N.qnh && 'QNH ' + N.qnh, N.fq && 'fréq ' + N.fq].filter(Boolean); parts[0] = kv.join(' · '); }
        if (parts[0]) { addLog(parts[0]); ta.value = ''; N.txt = ''; save(); }
      }
      if (v === 'new' && confirmInline(b)) { N = { atis: '', rwy: '', wind: '', qnh: '', sq: '', fq: '', txt: '', log: [] }; save(); close(); open(); }
    });
  }
  // double appui pour confirmer (pas de boîte de dialogue du navigateur)
  function confirmInline(b) {
    if (b.dataset.armed) return true;
    b.dataset.armed = '1'; const t = b.textContent; b.textContent = 'Appuie encore pour confirmer';
    setTimeout(() => { delete b.dataset.armed; b.textContent = t; }, 3000); return false;
  }
  function addLog(s) {
    N.log.push({ t: utc(), s }); save();
    const el = document.getElementById('kn'); if (el) { close(); open(); }
  }
  function close() { const el = document.getElementById('kn'); if (el) el.remove(); }

  // ---------- intégration à l'écran de vol ----------
  function chip() {
    const hud = document.getElementById('kfv'); if (!hud) return;
    const host = hud.firstElementChild; if (!host) return;
    let c = host.querySelector('.kn-chip');
    if (!c) { c = document.createElement('div'); c.className = 'kn-chip'; host.appendChild(c); }
    const it = [];
    if (N.qnh) it.push(`<span><small>QNH</small>${esc(N.qnh)}</span>`);
    if (N.sq) it.push(`<span class="${/^7[67]00$/.test(N.sq) ? 'em' : ''}"><small>Squawk</small>${esc(N.sq)}</span>`);
    if (N.fq) it.push(`<span><small>Fréq</small>${esc(N.fq)}</span>`);
    if (N.atis || N.rwy) it.push(`<span><small>Info</small>${esc((N.atis || '').toUpperCase())}${N.rwy ? ' · ' + esc(N.rwy) : ''}</span>`);
    const last = N.log[N.log.length - 1];
    if (last) it.push(`<span><small>${esc(last.t)}Z</small>${esc(last.s.length > 38 ? last.s.slice(0, 37) + '…' : last.s)}</span>`);
    c.innerHTML = it.join('');
  }
  function hook() {
    const bot = document.querySelector('#kfv .kv-bot');
    if (bot && !bot.querySelector('[data-kn-open]')) {
      const b = document.createElement('button'); b.dataset.knOpen = '1'; b.textContent = '📝 Notes'; b.title = 'Bloc-notes : ATIS, QNH, transpondeur, clairances';
      b.addEventListener('click', e => { e.stopPropagation(); open(); });
      const stop = bot.querySelector('[data-v=stop]'); bot.insertBefore(b, stop || null);
      chip();
    }
    if (!document.getElementById('kfv')) close();
  }
  function init() {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    new MutationObserver(hook).observe(document.body, { attributes: true, attributeFilter: ['class'], childList: true, subtree: false });
    const wrap = document.querySelector('.map-wrap'); if (wrap) new MutationObserver(hook).observe(wrap, { childList: true });
    hook();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.KFNOTES = { open, get: () => N };
})();
