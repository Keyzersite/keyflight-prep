/* KeyFlight Prep — débriefing après le vol.
   La trace GPS du vol est comparée à la route préparée : heures prévues et réelles à chaque point,
   écart de route, profil d'altitude ; le log du club se réimprime avec les heures réelles. */
'use strict';
(function () {
  const A = () => window.KFAPP;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LB = 'kf.logbook';
  const lbGet = () => { try { return JSON.parse(localStorage.getItem(LB) || '[]'); } catch (e) { return []; } };
  const lbSet = l => { try { localStorage.setItem(LB, JSON.stringify(l)); } catch (e) { /* plein */ } };
  const hm = t => { if (!t) return '—'; const d = new Date(t); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); };
  const f1 = v => (Math.round(v * 10) / 10).toLocaleString('fr-FR');
  const mins = m => m >= 60 ? Math.floor(m / 60) + ' h ' + String(Math.round(m % 60)).padStart(2, '0') : Math.round(m) + ' min';
  const nm = (a, b) => KF.leg({ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] }).dist;

  // ---------- à la fin du vol : on garde la route préparée avec le vol du carnet ----------
  let wasOn = false;
  function watchFlight() {
    const isOn = document.body.classList.contains('kfv-on');
    if (wasOn && !isOn) setTimeout(attachPlan, 1500);
    wasOn = isOn;
  }
  function attachPlan() {
    const l = lbGet(), e = l[0], app = A();
    if (!e || e.plan || Date.now() - e.id > 5 * 60e3 || !app || app.S.pts.length < 2) return;
    let legT = []; try { legT = KF.computeLog(app.S.pts, app.params()).legs.map(x => x.t); } catch (er) { /* */ }
    e.plan = { pts: app.S.pts.map(p => ({ lat: p.lat, lon: p.lon, name: p.name, icao: p.icao, alt: p.alt, elev: p.elev })), legT, alt: app.S.p.alt };
    lbSet(l);
    banner(0);
  }
  function banner(i) {
    if (document.getElementById('kd-ban')) return;
    const b = document.createElement('div'); b.id = 'kd-ban';
    b.innerHTML = '✈ Vol enregistré dans le carnet. <button class="btn primary">🎞 Voir le débriefing</button><button class="btn ghost" data-x>Plus tard</button>';
    b.addEventListener('click', ev => { if (ev.target.closest('[data-x]')) b.remove(); else if (ev.target.closest('button')) { b.remove(); open(i); } });
    document.body.appendChild(b); setTimeout(() => b.remove(), 60e3);
  }

  // ---------- analyse ----------
  function analyse(e) {
    const tr = (e.trace || []).filter(p => p[3] >= e.off - 60e3 && p[3] <= e.on + 60e3);
    const T = tr.length ? tr : e.trace || [];
    let dist = 0, altMax = 0; for (let i = 1; i < T.length; i++) { dist += nm(T[i - 1], T[i]); if (T[i][2] !== null) altMax = Math.max(altMax, T[i][2]); }
    const out = { T, dist, altMax, gs: dist / Math.max(1, e.min) * 60, wpts: [], legs: [] };
    const plan = e.plan; if (!plan || plan.pts.length < 2) return out;
    // heures prévues : décollage réel + temps corrigés de la préparation
    let t = e.off; const planned = [t];
    plan.legT.forEach(x => { t += (x || 0) * 60e3; planned.push(t); });
    // passages : point le plus proche de chaque point tournant, dans l'ordre
    let k = 0; const pass = [{ i: 0, t: e.off, d: 0 }];
    for (let w = 1; w < plan.pts.length; w++) {
      const P = [plan.pts[w].lat, plan.pts[w].lon]; let best = null;
      for (let j = k; j < T.length; j++) { const d = nm(T[j], P); if (!best || d < best.d) best = { j, d }; }
      if (best && best.d <= 2) { pass.push({ i: best.j, t: T[best.j][3], d: best.d }); k = best.j; } else pass.push({ i: null, t: null, d: best ? best.d : null });
    }
    out.wpts = plan.pts.map((p, w) => ({ name: p.icao || p.name, plan: planned[w] || null, real: pass[w].t, d: pass[w].d, diff: pass[w].t && planned[w] ? (pass[w].t - planned[w]) / 6e4 : null }));
    // écart latéral max par branche (projection plane locale)
    for (let w = 1; w < plan.pts.length; w++) {
      const a = plan.pts[w - 1], b = plan.pts[w], i0 = pass[w - 1].i ?? 0, i1 = pass[w].i ?? (w === plan.pts.length - 1 ? T.length - 1 : null);
      if (i1 === null) { out.legs.push({ xte: null }); continue; }
      const kx = Math.cos(a.lat * Math.PI / 180) * 60, ky = 60;
      const bx = (b.lon - a.lon) * kx, by = (b.lat - a.lat) * ky, L = Math.hypot(bx, by) || 1;
      let mx = 0, side = 0, altS = 0, altN = 0;
      for (let j = i0; j <= i1; j++) {
        const px = (T[j][1] - a.lon) * kx, py = (T[j][0] - a.lat) * ky, x = (px * by - py * bx) / L;
        if (Math.abs(x) > Math.abs(mx)) { mx = x; side = x > 0 ? 'droite' : 'gauche'; }
        if (T[j][2] !== null && j > i0 + 2 && j < i1 - 2) { altS += T[j][2]; altN++; }
      }
      out.legs.push({ xte: Math.abs(mx), side, alt: altN ? altS / altN : null, palt: parseFloat(b.alt) || parseFloat(plan.alt) || null });
    }
    return out;
  }

  // ---------- profil d'altitude ----------
  function profile(e, R) {
    const T = R.T.filter(p => p[2] !== null); if (T.length < 5) return '<p class="muted small">Pas d’altitude GPS dans la trace.</p>';
    const W = 760, H = 170, pl = 46, pb = 22, t0 = T[0][3], t1 = T[T.length - 1][3];
    const aMax = Math.max(...T.map(p => p[2]), ...(R.legs.map(l => l.palt || 0))) * 1.1 + 200;
    const X = t => pl + (t - t0) / (t1 - t0 || 1) * (W - pl - 6), Y = a => H - pb - a / aMax * (H - pb - 8);
    const path = T.map((p, i) => (i ? 'L' : 'M') + X(p[3]).toFixed(1) + ',' + Y(p[2]).toFixed(1)).join('');
    let steps = '';
    R.wpts.forEach((w, i) => { if (!i || !R.legs[i - 1] || !R.legs[i - 1].palt) return; const a = R.wpts[i - 1].real || R.wpts[i - 1].plan, b = w.real || w.plan; if (a && b) steps += `<line x1="${X(a)}" x2="${X(b)}" y1="${Y(R.legs[i - 1].palt)}" y2="${Y(R.legs[i - 1].palt)}" class="kd-pl"/>`; });
    const stp = aMax > 6000 ? 2000 : aMax > 3000 ? 1000 : 500, lv = []; for (let a = 0; a <= aMax; a += stp) lv.push(a);
    const ticks = lv.map(a => { return `<text x="${pl - 6}" y="${Y(a) + 4}" text-anchor="end">${a}</text><line x1="${pl}" x2="${W - 6}" y1="${Y(a)}" y2="${Y(a)}" class="kd-grid"/>`; }).join('');
    const marks = R.wpts.filter(w => w.real).map(w => `<line x1="${X(w.real)}" x2="${X(w.real)}" y1="8" y2="${H - pb}" class="kd-wp"/><text x="${X(w.real) + (X(w.real) > W - 60 ? -3 : 3)}" y="18" text-anchor="${X(w.real) > W - 60 ? 'end' : 'start'}">${esc(w.name)}</text>`).join('');
    return `<svg viewBox="0 0 ${W} ${H}" class="kd-prof">${ticks}${marks}${steps}<path d="${path}" class="kd-alt"/><text x="${pl}" y="${H - 6}">${hm(t0)}Z</text><text x="${W - 6}" y="${H - 6}" text-anchor="end">${hm(t1)}Z</text></svg>
      <p class="muted small">Altitude GPS (ft) en bleu, altitude prévue en pointillés orange.</p>`;
  }

  // ---------- écran ----------
  let dmap = null;
  function open(i) {
    close();
    const e = lbGet()[i]; if (!e) return;
    const R = analyse(e), el = document.createElement('div'); el.id = 'kd';
    el.innerHTML = `<div class="kd-box">
      <header><h2>🎞 Débriefing · ${esc(e.from)} → ${esc(e.to)}</h2><span class="muted">${new Date(e.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} · ${esc(e.ac)}</span><button class="btn ghost icon" data-d="x" aria-label="Fermer">✕</button></header>
      <div class="kd-kpi"><div><small>Décollage</small><b>${hm(e.off)}Z</b></div><div><small>Atterrissage</small><b>${hm(e.on)}Z</b></div><div><small>Temps de vol</small><b>${mins(e.min)}</b></div><div><small>Distance</small><b>${f1(R.dist)} NM</b></div><div><small>Vitesse sol moy.</small><b>${Math.round(R.gs)} kt</b></div><div><small>Altitude max</small><b>${R.altMax ? Math.round(R.altMax / 10) * 10 + ' ft' : '—'}</b></div></div>
      <div class="kd-main"><div id="kd-map"></div>
        <div class="kd-side">${e.plan ? `<table class="tbl kd-t"><thead><tr><th>Point</th><th>Prévu</th><th>Réel</th><th>Écart</th></tr></thead><tbody>${R.wpts.map((w, j) => `<tr><td><b>${esc(w.name)}</b>${j && w.d !== null ? `<small>${w.real ? 'passé à ' + f1(w.d) + ' NM' : 'non survolé (' + f1(w.d) + ' NM)'}</small>` : ''}</td><td>${hm(w.plan)}</td><td><b>${hm(w.real)}</b></td><td class="${w.diff === null ? '' : Math.abs(w.diff) <= 2 ? 'ok' : Math.abs(w.diff) <= 5 ? 'warn' : 'ko'}">${w.diff === null ? '' : (w.diff > 0 ? '+' : '') + Math.round(w.diff) + ' min'}</td></tr>${j < R.wpts.length - 1 && R.legs[j] && R.legs[j].xte !== null ? `<tr class="kd-leg"><td colspan="4">↓ écart de route max <b>${f1(R.legs[j].xte)} NM</b> à ${R.legs[j].side}${R.legs[j].alt ? ` · altitude moyenne ${Math.round(R.legs[j].alt / 50) * 50} ft${R.legs[j].palt ? ' (prévu ' + R.legs[j].palt + ')' : ''}` : ''}</td></tr>` : ''}`).join('')}</tbody></table>
          <p class="muted small">Heures prévues : décollage réel + temps corrigés de ta préparation. Un point est « passé » si la trace s’en approche à moins de 2 NM.</p>`
          : '<p class="muted">La route préparée n’a pas été gardée pour ce vol (vol enregistré avant cette fonction, ou sans route). Tu vois la trace et le profil.</p>'}</div></div>
      <h3>Profil d’altitude</h3>${profile(e, R)}
      <div class="row-actions">${e.plan ? '<button class="btn primary" data-d="log">🖨 Log de nav avec heures réelles</button>' : ''}<button class="btn" data-d="gpx">⤓ Trace GPX</button><button class="btn ghost" data-d="x">Fermer</button></div>
      <p class="muted small">Trace GPS indicative, pour le débriefing avec ton instructeur. Elle ne remplace pas le carnet de vol officiel.</p></div>`;
    document.body.appendChild(el);
    el.addEventListener('click', ev => {
      const b = ev.target.closest('[data-d]'); if (!b && ev.target !== el) return;
      const v = b ? b.dataset.d : 'x';
      if (v === 'x') close();
      if (v === 'log' && window.KFL) KFL.lognav({ pts: e.plan.pts, dep: e.off, real: R.wpts.map(w => w.real) });
      if (v === 'gpx') gpx(e);
    });
    // carte du débriefing, même fond que la carte principale
    setTimeout(() => {
      dmap = L.map('kd-map', { zoomControl: true, attributionControl: false });
      const bases = []; A().map.eachLayer(l => { if (l instanceof L.TileLayer) bases.push(l); });
      bases.forEach(b => L.tileLayer(b._url, Object.assign({}, b.options)).addTo(dmap)); // mêmes fonds que la carte principale
      const g = [];
      if (e.plan) {
        const P = e.plan.pts.map(p => [p.lat, p.lon]); g.push(...P);
        L.polyline(P, { color: '#e2247a', weight: 3, dashArray: '8 6' }).addTo(dmap);
        e.plan.pts.forEach((p, j) => L.circleMarker([p.lat, p.lon], { radius: 5, color: '#e2247a', fillColor: '#fff', fillOpacity: 1, weight: 2 }).bindTooltip(esc(p.icao || p.name)).addTo(dmap));
      }
      const T = R.T.map(p => [p[0], p[1]]); g.push(...T);
      if (T.length) L.polyline(T, { color: '#1f6fd6', weight: 3 }).addTo(dmap);
      R.wpts.forEach(w => { if (!w.real) return; const p = R.T.find(q => q[3] === w.real); if (p) L.circleMarker([p[0], p[1]], { radius: 4, color: '#1f6fd6', fillColor: '#1f6fd6', fillOpacity: 1 }).bindTooltip(`${esc(w.name)} : ${hm(w.real)}Z`).addTo(dmap); });
      if (g.length) dmap.fitBounds(L.latLngBounds(g).pad(0.12)); else dmap.setView([46.6, 2.4], 6);
    }, 30);
  }
  function close() { if (dmap) { dmap.remove(); dmap = null; } const e = document.getElementById('kd'); if (e) e.remove(); }
  function gpx(e) {
    const x = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="KeyFlight Prep" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${esc(e.from + ' → ' + e.to)}</name><trkseg>\n` + (e.trace || []).map(p => `<trkpt lat="${p[0]}" lon="${p[1]}">${p[2] !== null ? `<ele>${(p[2] / 3.28084).toFixed(0)}</ele>` : ''}<time>${new Date(p[3]).toISOString()}</time></trkpt>`).join('\n') + '\n</trkseg></trk></gpx>\n';
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([x], { type: 'application/gpx+xml' })); a.download = 'vol-' + new Date(e.date).toISOString().slice(0, 10) + '.gpx'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ---------- bouton 🎞 dans le carnet de vol ----------
  function hookLogbook() {
    const t = document.getElementById('modal-title'), body = document.getElementById('modal-body');
    if (!t || t.textContent !== 'Carnet de vol' || !body) return;
    body.querySelectorAll('[data-lbgpx]').forEach(g => {
      if (g.parentElement.querySelector('[data-kd]')) return;
      const b = document.createElement('button'); b.className = 'btn sm primary'; b.dataset.kd = g.dataset.lbgpx; b.title = 'Débriefing'; b.textContent = '🎞';
      b.addEventListener('click', ev => { ev.stopPropagation(); document.getElementById('modal').hidden = true; open(+b.dataset.kd); });
      g.before(b);
    });
  }

  const CSS = `
#kd { position: fixed; inset: 0; z-index: 4900; background: rgb(8 10 14 / .6); display: grid; place-items: center; padding: 10px; }
.kd-box { width: min(1180px, 100%); max-height: 97vh; overflow: auto; background: var(--surf); color: var(--ink); border-radius: 16px; padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.kd-box > * { flex-shrink: 0; }
.kd-box header { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; } .kd-box h2 { margin: 0; font: 700 24px var(--cond); } .kd-box header .btn { margin-left: auto; }
.kd-box h3 { margin: 4px 0 0; }
.kd-kpi { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 8px; }
.kd-kpi div { padding: 8px 12px; border-radius: 10px; background: var(--surf2); display: flex; flex-direction: column; } .kd-kpi small { color: var(--muted); } .kd-kpi b { font: 700 20px var(--mono); }
.kd-main { display: grid; grid-template-columns: 1.3fr 1fr; gap: 12px; }
#kd-map { min-height: 420px; border-radius: 12px; overflow: hidden; }
.kd-side { overflow: auto; max-height: 460px; }
.kd-t td small { display: block; color: var(--muted); font-size: 12px; }
.kd-t td.ok { color: var(--go); font-weight: 700; } .kd-t td.warn { color: var(--warn); font-weight: 700; } .kd-t td.ko { color: var(--nogo); font-weight: 700; }
.kd-leg td { font-size: 13px; color: var(--muted); background: var(--surf2); }
.kd-prof { display: block; width: 100%; height: auto; aspect-ratio: 760 / 170; background: var(--surf2); border-radius: 10px; }
.kd-prof text { font: 11px var(--mono); fill: var(--muted); }
.kd-alt { fill: none; stroke: #1f6fd6; stroke-width: 2; } .kd-pl { stroke: #e08a00; stroke-width: 2; stroke-dasharray: 6 4; }
.kd-grid { stroke: var(--line); stroke-width: 1; } .kd-wp { stroke: #e2247a; stroke-width: 1; stroke-dasharray: 3 3; }
#kd-ban { position: fixed; left: 50%; bottom: 90px; transform: translateX(-50%); z-index: 4800; background: var(--surf); color: var(--ink); border: 1px solid var(--acc); border-radius: 12px; box-shadow: 0 10px 30px rgb(0 0 0 / .3); padding: 10px 12px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; font-weight: 600; max-width: calc(100vw - 20px); }
@media (max-width: 800px) { .kd-main { grid-template-columns: 1fr; } #kd-map { min-height: 300px; } .kd-side { max-height: none; } }
@media print { #kd, #kd-ban { display: none !important; } }`;

  function init() {
    const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
    new MutationObserver(watchFlight).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    const mb = document.getElementById('modal-body'); if (mb) new MutationObserver(hookLogbook).observe(mb, { childList: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.KFDEB = { open, analyse };
})();
