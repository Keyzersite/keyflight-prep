/* KeyFlight Prep — aides à la navigation en vol et sur la carte.
   1. Début de descente (TOD) : pour arriver à l'altitude du tour de piste avant le terrain, à 500 ft/min.
   2. Compte à rebours vers le prochain point de report, avec le message radio à faire au passage.
   3. Point de non-retour (PNR) : au-delà, on ne peut plus revenir au départ en gardant la réserve du club
      (45 min). Les trois réglages (hauteur du tour de piste, taux de descente, marge) sont modifiables. */
'use strict';
(function () {
  const A = () => window.KFAPP;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v, d) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : d; };
  const rad = d => d * Math.PI / 180;
  const KEY = 'kf.navplus';
  const cfg = Object.assign({ tdp: 1000, rate: 500, before: 2 }, (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } })());
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { /* */ } };
  const RESERVE_MIN = 45, UNUSABLE = 2;
  const mmss = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const hhmmZ = t => { const d = new Date(t); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); };
  const ft = v => (Math.round(v / 50) * 50).toLocaleString('fr-FR') + ' ft';
  const toast = m => { try { A().toast(m); } catch (e) { /* */ } };

  // point situé à une distance (NM) avant la fin d'une suite de points, en remontant la route
  function backAlong(pts, nm) {
    for (let i = pts.length - 1; i > 0; i--) {
      const a = pts[i - 1], b = pts[i], d = KF.leg(a, b).dist;
      if (nm <= d) { const f = 1 - nm / d; return { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f }; }
      nm -= d;
    }
    return null;
  }
  function alongRoute(pts, nm) {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], d = KF.leg(a, b).dist;
      if (nm <= d) { const f = nm / d; return { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f, i }; }
      nm -= d;
    }
    return null;
  }
  // terrain d'arrivée : dernier point (s'il s'agit d'un aérodrome)
  function arrival(app) {
    const pts = app.S.pts, last = pts[pts.length - 1];
    const ad = last && last.icao && app.AD.byId[last.icao];
    return ad ? { icao: ad.i, name: ad.n, elev: ad.e || 0, lat: ad.la, lon: ad.lo } : (last ? { icao: last.name, name: last.name, elev: last.elev || 0, lat: last.lat, lon: last.lon } : null);
  }
  const tdpAlt = arr => (arr.elev || 0) + cfg.tdp;
  // distance du TOD avant le terrain : marge + distance parcourue pendant la descente
  const todDist = (alt, arr, gs) => cfg.before + Math.max(0, alt - tdpAlt(arr)) / cfg.rate * gs / 60;

  // ---------- point de non-retour (préparation) ----------
  function pnr(app) {
    const S = app.S, pts = S.pts; if (pts.length < 2) return null;
    const p = app.params(), res = KF.computeLog(pts, p), conso = num(S.fuel.conso, 25), tas = num(p.tas, 100);
    const usable = num(S.fuelL, 0) - UNUSABLE - num(S.fuel.taxi, 7);
    const E = (usable - RESERVE_MIN * conso / 60) / conso * 60; // minutes de vol possibles avant d'entamer la réserve
    if (!(E > 0)) return { none: true, E };
    // temps aller + temps retour au départ depuis la distance s le long de la route
    const legs = res.legs.map(l => ({ d: l.dist, gs: l.gs > 20 ? l.gs : tas }));
    const cost = s => {
      let tOut = 0, tRet = 0, left = s;
      for (const l of legs) {
        const d = Math.min(left, l.d); if (d <= 0) break;
        const gsR = Math.max(30, 2 * tas - l.gs); // vent de face à l'aller = vent arrière au retour
        tOut += d / l.gs * 60; tRet += d / gsR * 60; left -= d;
      }
      return tOut + tRet;
    };
    const tot = legs.reduce((a, l) => a + l.d, 0);
    if (cost(tot) <= E) return { beyond: true, E, tot };
    let lo = 0, hi = tot;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (cost(m) <= E) lo = m; else hi = m; }
    const pt = alongRoute(pts, lo);
    return pt ? { s: lo, pt, E, tot, tOut: (() => { let t = 0, left = lo; for (const l of legs) { const d = Math.min(left, l.d); if (d <= 0) break; t += d / l.gs * 60; left -= d; } return t; })() } : null;
  }

  // ---------- repères sur la carte : TOD prévu et PNR ----------
  let marks = null;
  const icon = (cls, txt) => L.divIcon({ className: 'kn-mk ' + cls, iconSize: null, iconAnchor: [10, 10], html: `<i></i><b>${txt}</b>` });
  function drawMarks() {
    const app = A(); if (!app || !app.map) return;
    if (!marks) marks = L.layerGroup().addTo(app.map);
    marks.clearLayers();
    const pts = app.S.pts; if (pts.length < 2) return;
    const arr = arrival(app), p = app.params(), res = KF.computeLog(pts, p);
    const lastLeg = res.legs[res.legs.length - 1], gs = lastLeg && lastLeg.gs > 20 ? lastLeg.gs : num(p.tas, 100);
    const alt = num(pts[pts.length - 1].alt, num(app.S.p.alt, 2500)) || num(app.S.p.alt, 2500);
    if (arr && alt - tdpAlt(arr) > 200) {
      const d = todDist(alt, arr, gs), q = backAlong(pts, d);
      if (q) L.marker([q.lat, q.lon], { icon: icon('kn-tod', 'TOD'), interactive: true, keyboard: false })
        .bindTooltip(`Début de descente : ${(Math.round(d * 10) / 10).toLocaleString('fr-FR')} NM avant ${esc(arr.icao)}, de ${ft(alt)} à ${ft(tdpAlt(arr))} (tour de piste) à ${cfg.rate} ft/min`, { direction: 'top' }).addTo(marks);
    }
    const n = pnr(app);
    if (n && n.pt) L.marker([n.pt.lat, n.pt.lon], { icon: icon('kn-pnr', 'PNR'), interactive: true, keyboard: false })
      .bindTooltip(`Point de non-retour : après ${Math.round(n.tOut)} min de vol, le retour au départ entamerait la réserve de ${RESERVE_MIN} min du club (carburant de la préparation, vent compris)`, { direction: 'top' }).addTo(marks);
  }

  // ---------- en vol : TOD et compte à rebours ----------
  let k = 1, warned = {}, lastTop = '';
  function geom(a, b, p) {
    const lat0 = (a.lat + b.lat) / 2, kx = Math.cos(rad(lat0)) * 60;
    const ax = a.lon * kx, ay = a.lat * 60, bx = b.lon * kx, by = b.lat * 60, px = p.lon * kx, py = p.lat * 60;
    const dx = bx - ax, dy = by - ay, L2 = Math.hypot(dx, dy) || 1e-9;
    return { along: ((px - ax) * dx + (py - ay) * dy) / L2, len: L2, xte: ((px - ax) * dy - (py - ay) * dx) / L2 };
  }
  // branche la plus proche (au démarrage, ou si l'avion est loin de la branche suivie)
  function pick(pts, f) {
    let best = 1, bd = Infinity;
    for (let i = 1; i < pts.length; i++) {
      const g = geom(pts[i - 1], pts[i], f), al = Math.max(0, Math.min(g.len, g.along));
      const d = Math.hypot(g.along - al, g.xte);
      if (d < bd - 0.05) { bd = d; best = i; }
    }
    return best;
  }
  function advance(pts, f) {
    if (k < 1 || k > pts.length - 1) k = 1;
    const g0 = geom(pts[k - 1], pts[k], f);
    if (Math.abs(g0.xte) > 3 || g0.along < -2 || g0.along > g0.len + 2) k = pick(pts, f);
    while (k < pts.length - 1) {
      const g = geom(pts[k - 1], pts[k], f), dB = KF.leg(f, pts[k]).dist;
      if (dB < 0.6 || (g.along > g.len - 0.2 && Math.abs(g.xte) < 3)) k++; else break;
    }
  }
  function bar() {
    let el = document.getElementById('kn-bar');
    const host = document.querySelector('#kfv > div:first-child');
    if (!host) return null;
    if (!el || el.parentNode !== host) { if (el) el.remove(); el = document.createElement('div'); el.id = 'kn-bar'; host.appendChild(el); }
    return el;
  }
  function tick() {
    if (!document.body.classList.contains('kfv-on')) { k = 1; warned = {}; const e = document.getElementById('kn-bar'); if (e) e.remove(); return; }
    const app = A(), f = window.KFV && KFV.fix, el = bar(); if (!el || !app) return;
    if (!f || !(f.spd > 30)) { el.innerHTML = ''; return; }
    const pts = app.S.pts, dir = KFV.direct, html = [];
    advance(pts, f);
    const gs = f.spd;
    // compte à rebours vers le prochain point de report (hors direct et hors terrain d'arrivée)
    if (!dir && k < pts.length - 1) {
      const nx = pts[k], d = KF.leg(f, nx).dist, s = d / gs * 3600, name = nx.icao || nx.name;
      if (s <= 180) {
        const after = pts[k + 1], tAfter = Date.now() + (s + KF.leg(nx, after).dist / gs * 3600) * 1000;
        const id = (app.ac().id || 'F-GMXK'), alt = f.alt !== null ? ft(Math.round(f.alt / 100) * 100) : '___ ft';
        html.push(`<div class="kn-rep ${s <= 30 ? 'now' : ''}"><span>⏱ <b>${esc(name)}</b> dans <b class="kn-t">${mmss(s)}</b></span>
          <small>📻 Au passage : « ${esc(id)}, ${esc(name)}, ${alt}, estimons ${esc(after.icao || after.name)} à ${hhmmZ(tAfter)} »</small></div>`);
        const key = name + k;
        if (s <= 10 && lastTop !== key) { lastTop = key; if (navigator.vibrate) navigator.vibrate([200, 100, 200]); toast(`⏱ Top ${name} : note l’heure, report radio`); }
      }
    }
    // début de descente vers l'altitude du tour de piste
    const arr = dir ? { icao: dir.i, name: dir.n, elev: (app.AD.byId[dir.i] || {}).e || 0 } : arrival(app);
    if (arr && f.alt !== null) {
      const target = tdpAlt(arr), dh = f.alt - target;
      let rest = dir ? KF.leg(f, { lat: dir.lat, lon: dir.lon }).dist : KF.leg(f, pts[k]).dist;
      if (!dir) for (let i = k; i < pts.length - 1; i++) rest += KF.leg(pts[i], pts[i + 1]).dist;
      if (dh > 200) {
        const dT = todDist(f.alt, arr, gs), s = (rest - dT) / gs * 3600;
        const vsNeeded = rest > cfg.before ? dh / ((rest - cfg.before) / gs * 60) : Infinity;
        if (s <= 0) html.push(`<div class="kn-tod late"><span>↘ <b>Descends maintenant</b> vers ${ft(target)}</span><small>tour de piste ${esc(arr.icao)} · il faut ${Number.isFinite(vsNeeded) ? Math.round(vsNeeded / 50) * 50 : '—'} ft/min pour y être ${cfg.before} NM avant</small></div>`);
        else if (s <= 300) html.push(`<div class="kn-tod"><span>↘ Descente dans <b class="kn-t">${mmss(s)}</b></span><small>de ${ft(f.alt)} à ${ft(target)} (tour de piste ${esc(arr.icao)}) à ${cfg.rate} ft/min</small></div>`);
        const key = 'tod' + arr.icao;
        if (s <= 60 && s > -30 && !warned[key]) { warned[key] = 1; if (navigator.vibrate) navigator.vibrate([300, 120, 300]); toast(`↘ Début de descente dans 1 min vers ${ft(target)} (${arr.icao})`); }
      }
    }
    el.innerHTML = html.join('');
  }

  // ---------- réglages (dans l'onglet Bilan) ----------
  function card() {
    const host = document.getElementById('bilan'), app = A(); if (!host || !host.firstElementChild || !app || app.S.pts.length < 2) return;
    let el = document.getElementById('kn-card');
    if (!el) { el = document.createElement('section'); el.id = 'kn-card'; el.className = 'panel'; const anchor = document.getElementById('kt-card') || document.getElementById('km-card') || host.querySelector('.kg-tools'); anchor ? anchor.after(el) : host.appendChild(el); }
    const n = pnr(app), arr = arrival(app), p = app.params(), res = KF.computeLog(app.S.pts, p);
    const alt = num(app.S.pts[app.S.pts.length - 1].alt, num(app.S.p.alt, 2500)) || num(app.S.p.alt, 2500);
    const gs = res.legs.length && res.legs[res.legs.length - 1].gs > 20 ? res.legs[res.legs.length - 1].gs : num(p.tas, 100);
    const dT = arr ? todDist(alt, arr, gs) : null;
    el.innerHTML = `<h3>↘ Descente et point de non-retour</h3>
      <div class="kn-grid">
        <div><small>Début de descente (TOD)</small><b>${arr && alt - tdpAlt(arr) > 200 ? (Math.round(dT * 10) / 10).toLocaleString('fr-FR') + ' NM avant ' + esc(arr.icao) : '—'}</b><em>${arr ? `de ${ft(alt)} au tour de piste ${ft(tdpAlt(arr))}, ${cfg.rate} ft/min, ${cfg.before} NM de marge` : ''}</em></div>
        <div><small>Point de non-retour (PNR)</small><b>${!n ? '—' : n.none ? 'carburant insuffisant' : n.beyond ? 'aucun sur la route' : Math.round(n.tOut) + ' min après le départ'}</b><em>${!n ? '' : n.none ? 'pas assez pour garder 45 min de réserve' : n.beyond ? 'demi-tour possible jusqu’à l’arrivée en gardant 45 min' : `à ${Math.round(n.s)} NM du départ (repère PNR sur la carte)`}</em></div>
      </div>
      <details class="kn-set"><summary>Réglages</summary><div class="kn-form">
        <label><span>Tour de piste au-dessus du terrain</span><input type="number" step="100" data-n="tdp" value="${cfg.tdp}"><small>ft</small></label>
        <label><span>Taux de descente</span><input type="number" step="50" data-n="rate" value="${cfg.rate}"><small>ft/min</small></label>
        <label><span>Arriver à l’altitude</span><input type="number" step="0.5" data-n="before" value="${cfg.before}"><small>NM avant le terrain</small></label></div>
        <p class="muted small">Vérifie sur la VAC l’altitude du tour de piste et de l’intégration (souvent 1 000 ft au-dessus du terrain, parfois moins). PNR : carburant de ta préparation moins le roulage et 2 L inutilisables, réserve du club de 45 min gardée, vent de la préparation (le vent de face à l’aller devient arrière au retour).</p></details>`;
  }

  const CSS = `
.kn-mk { display: flex; align-items: center; gap: 4px; } .kn-mk i { width: 14px; height: 14px; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 1px 4px rgb(0 0 0 / .5); display: block; flex: none; }
.kn-mk b { font: 700 11px var(--mono); color: #fff; padding: 1px 5px; border-radius: 5px; white-space: nowrap; box-shadow: 0 1px 4px rgb(0 0 0 / .4); }
.kn-tod i, .kn-tod b { background: #1f6fd6; } .kn-pnr i, .kn-pnr b { background: #cc2b23; }
#kn-bar { display: flex; flex-direction: column; gap: 6px; margin-top: 6px; }
#kn-bar > div { padding: 8px 12px; border-radius: 10px; color: #fff; display: flex; flex-direction: column; box-shadow: 0 4px 16px rgb(0 0 0 / .35); }
#kn-bar span { font-size: 17px; font-weight: 700; } #kn-bar small { font-size: 13px; opacity: .92; } .kn-t { font-family: var(--mono); font-size: 20px; }
.kn-rep { background: #2a3442; } .kn-rep.now { background: #e2570f; animation: knp 1s ease-in-out infinite alternate; }
.kn-tod { background: #1f6fd6; } .kn-tod.late { background: #b86e00; }
@keyframes knp { to { filter: brightness(1.25); } }
.kn-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 8px; } .kn-grid div { background: var(--surf2); border-radius: 10px; padding: 8px 12px; display: flex; flex-direction: column; } .kn-grid small, .kn-grid em { color: var(--muted); font-style: normal; font-size: 12.5px; } .kn-grid b { font: 700 18px var(--mono); }
.kn-set { margin-top: 8px; } .kn-set summary { cursor: pointer; color: var(--muted); font-size: 13.5px; }
.kn-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 8px; margin: 8px 0; } .kn-form label { display: flex; flex-direction: column; gap: 2px; font-size: 13px; } .kn-form input { font: 700 16px var(--mono); width: 100%; } .kn-form small { color: var(--muted); }
.kn-aeroweb { margin-left: auto; }
@media print { .kn-mk, #kn-bar { display: none !important; } }`;

  // bouton Aéroweb (Météo-France) dans l'onglet Météo
  function aeroweb() {
    const row = document.querySelector('#view-meteo .row-actions'); if (!row || row.querySelector('.kn-aeroweb')) return;
    const a = document.createElement('a'); a.className = 'btn kn-aeroweb'; a.href = 'https://aeroweb.meteo.fr/#/menu/data'; a.target = '_blank'; a.rel = 'noopener';
    a.textContent = 'Aéroweb ↗'; a.title = 'Ouvrir Aéroweb (Météo-France) : TEMSI, WINTEM, cartes et dossiers de vol, avec ton compte';
    row.appendChild(a);
  }

  function init() {
    const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
    aeroweb();
    document.addEventListener('kf:route', () => { drawMarks(); if (location.hash === '#bilan') card(); });
    const host = document.getElementById('bilan');
    if (host) {
      new MutationObserver(() => { if (!document.getElementById('kn-card') && host.firstElementChild) card(); }).observe(host, { childList: true });
      host.addEventListener('change', e => { const i = e.target.closest('#kn-card [data-n]'); if (i) { cfg[i.dataset.n] = num(i.value, cfg[i.dataset.n]); save(); card(); drawMarks(); const d = document.querySelector('#kn-card .kn-set'); if (d) d.open = true; } });
    }
    window.addEventListener('hashchange', () => { if (location.hash === '#bilan') setTimeout(card, 160); });
    let n = 0; const wait = setInterval(() => { if ((A() && A().map) || ++n > 60) { clearInterval(wait); drawMarks(); } }, 250);
    setInterval(tick, 1000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.KFNAV = { pnr, drawMarks, cfg };
})();
