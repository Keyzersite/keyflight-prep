/* KeyFlight Prep — jauge carburant estimée, de la mise en route à l'arrêt du moteur.
   Le carburant est décompté selon la phase (sol, montée, croisière) détectée au GPS, avec les consommations
   du manuel de vol HR200/120B (montée 30 L/h, croisière celle de ta préparation). Elle prévient avant
   d'entamer la réserve du club : 45 min de carburant au retour, moteur coupé. Estimation : la jauge et le
   bilan carburant de ta préparation font foi. */
'use strict';
(function () {
  const A = () => window.KFAPP;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v, d) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : d; };
  const UNUSABLE = 2;      // litres inutilisables (manuel, section 2)
  const RESERVE_MIN = 45;  // règle du club
  const KEY = 'kf.fuelrun', CFG = 'kf.fuelcfg';
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* */ } };
  let run = load(KEY, null);
  if (run && run.on && Date.now() - run.last > 6 * 36e5) { run.on = false; store(KEY, run); } // décompte oublié la veille
  const cfg = Object.assign({ sol: 12, climb: 30 }, load(CFG, {}));
  const toast = m => { try { A().toast(m); } catch (e) { /* */ } };
  const hm = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const dur = m => !Number.isFinite(m) ? '—' : m < 0 ? '−' + dur(-m) : m >= 60 ? Math.floor(m / 60) + ' h ' + String(Math.floor(m % 60)).padStart(2, '0') : Math.floor(m) + ' min';
  const cruise = () => { try { return num(A().S.fuel.conso, 25); } catch (e) { return 25; } };
  const onboard = () => { try { return Math.round(num(A().S.fuelL, 0)); } catch (e) { return 0; } };

  // ---------- phase de vol d'après le GPS ----------
  const alts = [];
  function phase() {
    const f = window.KFV && KFV.on ? KFV.fix : null;
    if (!f) return null;
    if (f.alt !== null) { alts.push([Date.now(), f.alt]); while (alts.length && Date.now() - alts[0][0] > 40e3) alts.shift(); }
    if ((f.spd || 0) < 35) return 'sol';
    if (alts.length > 3) {
      const [t0, a0] = alts[0], [t1, a1] = alts[alts.length - 1];
      if (t1 - t0 > 10e3 && (a1 - a0) / ((t1 - t0) / 6e4) > 250) return 'montee';
    }
    return 'croisiere';
  }
  const rateOf = ph => ph === 'sol' ? cfg.sol : ph === 'montee' ? cfg.climb : cruise();
  const NAMES = { sol: 'au sol', montee: 'en montée', croisiere: 'en croisière' };

  // ---------- état ----------
  function start(L0, t0) {
    const now = Date.now();
    t0 = t0 || now;
    run = { on: true, t0, L0, used: (now - t0) / 36e5 * cfg.sol, last: now, ph: { sol: (now - t0) / 6e4, montee: 0, croisiere: 0 }, cur: 'sol', warned: {} };
    store(KEY, run); hideAsk(); refresh();
  }
  function integrate() {
    if (!run || !run.on) return;
    const now = Date.now(), dt = now - run.last;
    if (dt < 500) return;
    // longue coupure (appareil en veille) : on compte la conso de croisière, plus prudente
    const ph = dt > 60e3 ? 'croisiere' : (phase() || 'croisiere');
    run.used += dt / 36e5 * rateOf(ph);
    run.ph[ph] = (run.ph[ph] || 0) + dt / 6e4;
    run.cur = phase() ? ph : null;
    run.last = now;
    store(KEY, run);
    alerts();
  }
  function status() {
    if (!run || !run.on) return null;
    const left = run.L0 - run.used, usable = left - UNUSABLE, c = cruise();
    const reserveL = RESERVE_MIN * c / 60, toReserve = (usable - reserveL) / c * 60;
    return { left, usable, reserveL, toReserve, endurance: usable / c * 60, limit: Date.now() + toReserve * 6e4, since: (Date.now() - run.t0) / 6e4, rate: run.cur ? rateOf(run.cur) : c };
  }
  function alerts() {
    const s = status(); if (!s) return;
    for (const m of [30, 15, 5, 0]) {
      if (s.toReserve <= m && !run.warned[m]) {
        run.warned[m] = 1; store(KEY, run);
        if (s.toReserve < m - 10) continue; // seuil déjà dépassé au lancement : on ne prévient que du plus proche
        toast(m === 0 ? `⛽ Réserve du club atteinte : il reste environ ${Math.round(s.usable)} L utilisables (45 min). Pose-toi.` : `⛽ Plus que ${m} min avant d’entamer la réserve des 45 min (vers ${hm(s.limit)}).`);
        if (navigator.vibrate) navigator.vibrate(m <= 5 ? [400, 150, 400, 150, 400] : [250, 120, 250]);
      }
    }
  }
  function stop() {
    integrate();
    const s = status(); if (!s) return;
    const sum = { at: Date.now(), t0: run.t0, bloc: Math.round(s.since), used: Math.round(run.used * 10) / 10, left: Math.round(s.left), L0: run.L0 };
    run.on = false; run.sum = sum; store(KEY, run);
    // on note le bilan dans le dernier vol du carnet (s'il vient d'être enregistré)
    try {
      const lb = JSON.parse(localStorage.getItem('kf.logbook') || '[]');
      if (lb[0] && Date.now() - lb[0].id < 3 * 36e5) { lb[0].fuel = sum; localStorage.setItem('kf.logbook', JSON.stringify(lb)); }
    } catch (e) { /* */ }
    toast(`Moteur coupé à ${hm(sum.at)} : bloc ${dur(sum.bloc)}, environ ${Math.round(sum.used)} L consommés, ${sum.left} L restants (estimation).`);
    refresh();
  }

  // ---------- affichage dans le mode vol ----------
  function cell(mk) {
    integrate();
    const s = status();
    if (!s) return mk('Carburant', '⛽ ?', 'touche ⛽ à la mise en route', '');
    const cls = s.toReserve <= 15 ? 'kv-late' : s.toReserve <= 30 ? 'kv-warnf' : '';
    return mk('Carburant ' + (run.cur ? NAMES[run.cur] : ''), Math.max(0, Math.round(s.usable)) + ' L',
      s.toReserve > 0 ? 'réserve 45 min dans ' + dur(s.toReserve) : 'réserve entamée', cls);
  }
  function hook() {
    const bot = document.querySelector('#kfv .kv-bot');
    if (bot && !bot.querySelector('[data-fuel]')) {
      const b = document.createElement('button'); b.dataset.fuel = '1'; b.title = 'Carburant';
      b.addEventListener('click', e => { e.stopPropagation(); panel(); });
      bot.insertBefore(b, bot.querySelector('[data-v=stop]'));
    }
    const b = bot && bot.querySelector('[data-fuel]');
    if (b) { const s = status(); b.textContent = s ? '⛽ ' + Math.max(0, Math.round(s.usable)) + ' L' : '⛽ Moteur'; b.classList.toggle('on', !!s && s.toReserve <= 30); }
    if (document.body.classList.contains('kfv-on') && !(run && run.on)) askStart(); else hideAsk();
  }
  // proposition de lancer le décompte au début du mode vol
  let asked = false;
  function askStart() {
    if (asked || document.getElementById('kc-ask')) return;
    const wrap = document.querySelector('#kfv'); if (!wrap) return;
    const el = document.createElement('div'); el.id = 'kc-ask';
    el.innerHTML = `<b>⛽ Moteur en route ?</b><label>À bord <input type="number" inputmode="numeric" min="0" max="120" value="${onboard()}"> L</label><button data-k="go">Lancer le décompte</button><button data-k="no" title="Plus tard">✕</button>
      <small>Il se lance aussi tout seul dès que l’avion roule.</small>`;
    el.addEventListener('click', e => {
      const k = e.target.dataset.k; if (!k) return;
      e.stopPropagation();
      if (k === 'go') start(Math.min(120, num(el.querySelector('input').value, onboard())));
      else { asked = true; el.remove(); }
    });
    wrap.appendChild(el);
  }
  function hideAsk() { const e = document.getElementById('kc-ask'); if (e) e.remove(); }
  // démarrage automatique : l'avion roule alors que rien n'est lancé (mise en route supposée 3 min plus tôt)
  function auto() {
    if (run && run.on) return;
    const f = window.KFV && KFV.on ? KFV.fix : null;
    if (f && (f.spd || 0) >= 4) {
      start(onboard(), Date.now() - 3 * 6e4);
      toast(`⛽ Décompte carburant lancé (l’avion roule) avec ${onboard()} L à bord et une mise en route il y a 3 min. Corrige avec le bouton ⛽ si besoin.`);
    }
  }

  // ---------- panneau carburant ----------
  function panel() {
    close();
    integrate();
    const s = status(), el = document.createElement('div'); el.id = 'kc';
    const c = cruise();
    const body = s ? `
      <div class="kc-big ${s.toReserve <= 15 ? 'ko' : s.toReserve <= 30 ? 'warn' : ''}"><small>Carburant utilisable estimé</small><b>${Math.max(0, Math.round(s.usable))} L</b><em>${dur(s.endurance)} d’autonomie à ${c} L/h</em></div>
      <div class="kc-grid">
        <div><small>Réserve du club (45 min)</small><b>${Math.round(s.reserveL)} L</b></div>
        <div><small>Avant la réserve</small><b>${s.toReserve > 0 ? dur(s.toReserve) : 'entamée'}</b><em>${s.toReserve > 0 ? 'jusqu’à ' + hm(s.limit) : ''}</em></div>
        <div><small>Moteur en route depuis</small><b>${hm(run.t0)}</b><em>${dur(s.since)}</em></div>
        <div><small>Consommé</small><b>${Math.round(run.used)} L</b><em>sur ${run.L0} L au départ</em></div>
      </div>
      <p class="kc-ph">Sol ${dur(run.ph.sol || 0)} à ${cfg.sol} L/h · montée ${dur(run.ph.montee || 0)} à ${cfg.climb} L/h · croisière ${dur(run.ph.croisiere || 0)} à ${c} L/h</p>
      <div class="kc-row"><label>La jauge indique <input type="number" inputmode="numeric" data-g min="0" max="120" placeholder="${Math.round(s.left)}"> L</label><button class="btn" data-k="recal">Recaler</button></div>
      <div class="kc-row"><button class="btn primary kc-stop" data-k="stop">■ Moteur coupé</button></div>`
      : `${run && run.sum ? `<p class="kc-sum">Dernier vol : moteur de ${hm(run.sum.t0)} à ${hm(run.sum.at)} (bloc ${dur(run.sum.bloc)}), environ <b>${Math.round(run.sum.used)} L</b> consommés, <b>${run.sum.left} L</b> restants.</p>` : ''}
      <div class="kc-row"><label>Carburant à bord <input type="number" inputmode="numeric" data-l min="0" max="120" value="${onboard()}"> L</label><button class="btn primary" data-k="go">🔑 Moteur en route</button></div>
      <p class="muted small">Le décompte se lance aussi tout seul dès que l’avion roule en mode vol.</p>`;
    el.innerHTML = `<div class="kc-box"><header><h3>⛽ Carburant</h3><button class="btn ghost icon" data-k="x" aria-label="Fermer">✕</button></header>${body}
      <details><summary>Consommations utilisées</summary><div class="kc-row">
        <label>Au sol <input type="number" step="1" data-c="sol" value="${cfg.sol}"> L/h</label>
        <label>Montée <input type="number" step="1" data-c="climb" value="${cfg.climb}"> L/h</label>
        <span>Croisière <b>${c} L/h</b> (ta préparation)</span></div>
        <p class="muted small">Montée : 30 L/h d’après le manuel du HR200 (temps de montée). Au sol : valeur moyenne roulage et essais, à ajuster. 2 L inutilisables sont déduits.</p></details>
      <p class="muted small">Estimation à partir du temps moteur et du GPS. La jauge, ton bilan carburant et la règle du club (45 min au retour, moteur coupé) font foi.</p></div>`;
    document.body.appendChild(el);
    el.addEventListener('click', e => {
      const k = e.target.dataset.k; if (!k && e.target !== el) return;
      if (!k || k === 'x') return close();
      if (k === 'go') { start(Math.min(120, num(el.querySelector('[data-l]').value, onboard()))); panel(); }
      if (k === 'recal') { const g = num(el.querySelector('[data-g]').value, NaN); if (Number.isFinite(g)) { run.used = run.L0 - g; run.warned = {}; store(KEY, run); toast('Décompte recalé sur la jauge : ' + g + ' L'); panel(); } }
      if (k === 'stop') { stop(); panel(); }
    });
    el.addEventListener('change', e => { const k = e.target.dataset.c; if (k) { cfg[k] = num(e.target.value, cfg[k]); store(CFG, cfg); } });
  }
  function close() { const e = document.getElementById('kc'); if (e) e.remove(); }
  function refresh() { hook(); }

  // fin du mode vol avec le moteur toujours « en route » : proposer de l'arrêter
  let wasOn = false;
  function watchFlight() {
    const isOn = document.body.classList.contains('kfv-on');
    if (wasOn && !isOn && run && run.on) {
      const b = document.createElement('div'); b.id = 'kc-ban';
      b.innerHTML = '⛽ Le moteur est coupé ? <button class="btn primary" data-k="stop">Oui, arrêter le décompte</button><button class="btn ghost" data-k="keep">Non, je repars</button>';
      b.addEventListener('click', e => { const k = e.target.dataset.k; if (!k) return; if (k === 'stop') stop(); b.remove(); });
      document.body.appendChild(b); setTimeout(() => b.remove(), 120e3);
    }
    if (!isOn) asked = false;
    wasOn = isOn;
  }

  const CSS = `
#kc-ask { pointer-events: auto; position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); background: rgb(12 14 18 / .92); color: #fff; border-radius: 14px; padding: 14px 16px; display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: center; max-width: min(520px, calc(100vw - 24px)); box-shadow: 0 10px 30px rgb(0 0 0 / .4); }
#kc-ask b { font-size: 18px; } #kc-ask input { width: 70px; font: 700 18px var(--mono); padding: 6px; border-radius: 8px; border: 0; text-align: center; }
#kc-ask button { min-height: 46px; padding: 0 16px; border-radius: 10px; border: 0; font: 700 15px inherit; cursor: pointer; background: #e2570f; color: #fff; }
#kc-ask button[data-k=no] { background: #333; min-width: 46px; padding: 0; } #kc-ask small { width: 100%; text-align: center; opacity: .75; }
.kv-c.kv-warnf b { color: #ffb020; }
#kc { position: fixed; inset: 0; z-index: 4900; background: rgb(8 10 14 / .6); display: grid; place-items: center; padding: 10px; }
.kc-box { width: min(520px, 100%); max-height: 96vh; overflow: auto; background: var(--surf); color: var(--ink); border-radius: 16px; padding: 14px; display: flex; flex-direction: column; gap: 10px; }
.kc-box header { display: flex; align-items: center; } .kc-box h3 { margin: 0; font: 700 22px var(--cond); } .kc-box header .btn { margin-left: auto; }
.kc-big { border-radius: 12px; padding: 12px 14px; background: color-mix(in srgb, var(--go) 18%, var(--surf2)); display: flex; flex-direction: column; }
.kc-big.warn { background: color-mix(in srgb, var(--warn) 25%, var(--surf2)); } .kc-big.ko { background: color-mix(in srgb, var(--nogo) 28%, var(--surf2)); }
.kc-big b { font: 700 40px var(--mono); } .kc-big small, .kc-big em, .kc-grid small, .kc-grid em { color: var(--muted); font-style: normal; }
.kc-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .kc-grid div { background: var(--surf2); border-radius: 10px; padding: 8px 10px; display: flex; flex-direction: column; } .kc-grid b { font: 700 20px var(--mono); }
.kc-ph { margin: 0; font-size: 13px; color: var(--muted); }
.kc-row { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; } .kc-row input { width: 76px; font: 700 16px var(--mono); }
.kc-stop { background: #cc2b23 !important; border-color: #cc2b23 !important; width: 100%; min-height: 50px; font-size: 17px; }
.kc-sum { margin: 0; padding: 10px 12px; border-radius: 10px; background: var(--surf2); }
#kc-ban { position: fixed; left: 50%; top: 70px; transform: translateX(-50%); z-index: 4800; background: var(--surf); color: var(--ink); border: 1px solid var(--acc); border-radius: 12px; box-shadow: 0 10px 30px rgb(0 0 0 / .3); padding: 10px 12px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; font-weight: 600; max-width: calc(100vw - 20px); }
@media print { #kc, #kc-ban, #kc-ask { display: none !important; } }`;

  function init() {
    const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
    new MutationObserver(() => { watchFlight(); hook(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    const wrap = document.querySelector('.map-wrap'); if (wrap) new MutationObserver(hook).observe(wrap, { childList: true });
    setInterval(() => { auto(); integrate(); hook(); }, 2000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.KFFUEL = { cell, status, start, stop, panel, get run() { return run; } };
})();
