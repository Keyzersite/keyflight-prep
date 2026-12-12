/* KeyFlight Prep — compléments : menu des points sur la carte, fiche de branche (relief, obstacles,
   altitude de sécurité, zones, NOTAM), onglets Aller / Retour, détail du centrage. */
'use strict';

const KFX = (function () {
  const A = () => window.KFAPP;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f1 = v => Number.isFinite(v) ? v.toFixed(1).replace('.', ',') : '—';
  const r0 = v => Number.isFinite(v) ? Math.round(v) : '—';
  const deg3 = v => Number.isFinite(v) ? String(Math.round(v) % 360 || 360).padStart(3, '0') + '°' : '—';
  const fmtFt = v => Number.isFinite(v) ? Math.round(v).toLocaleString('fr-FR') + ' ft' : '—';
  const nm = p => p.icao || p.name;

  // ---------------------------------------------------------------------
  // Géométrie
  // ---------------------------------------------------------------------
  function distToLeg(la, lo, a, b) { // distance (NM) d'un point à la branche a→b, et position le long (0..1)
    const k = Math.cos((a.lat + b.lat) / 2 * Math.PI / 180);
    const ax = a.lon * 60 * k, ay = a.lat * 60, bx = b.lon * 60 * k, by = b.lat * 60, px = lo * 60 * k, py = la * 60;
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
    return { d: Math.hypot(px - ax - t * dx, py - ay - t * dy), t };
  }

  // ---------------------------------------------------------------------
  // Obstacles (export SIA) et relief (Open-Meteo, modèle numérique de terrain)
  // ---------------------------------------------------------------------
  let OBST = null, obstP = null;
  function obstacles() {
    if (OBST) return Promise.resolve(OBST);
    if (!obstP) obstP = fetch('data/obstacles.json').then(r => r.ok ? r.json() : []).then(j => (OBST = j)).catch(() => (OBST = []));
    return obstP;
  }
  const RELIEF = {};
  async function relief(a, b) {
    const key = [a.lat, a.lon, b.lat, b.lon].map(v => v.toFixed(3)).join(',');
    if (RELIEF[key]) return RELIEF[key];
    const len = distToLeg(b.lat, b.lon, a, a).d, n = Math.min(80, Math.max(10, Math.ceil(len / 0.5)));
    const pts = [];
    for (let k = 0; k <= n; k++) {
      const f = k / n;
      pts.push([a.lat + (b.lat - a.lat) * f, a.lon + (b.lon - a.lon) * f]);
    }
    const out = [];
    for (let i = 0; i < pts.length; i += 100) {
      const ch = pts.slice(i, i + 100);
      const r = await fetch('https://api.open-meteo.com/v1/elevation?latitude=' + ch.map(p => p[0].toFixed(4)).join(',') + '&longitude=' + ch.map(p => p[1].toFixed(4)).join(','));
      if (!r.ok) throw new Error('relief HTTP ' + r.status);
      const j = await r.json();
      (j.elevation || []).forEach((m, k) => out.push({ f: (i + k) / n, ft: m * 3.28084 }));
    }
    RELIEF[key] = out;
    return out;
  }

  // ---------------------------------------------------------------------
  // Menu d'un point de la route (bulle sur la carte)
  // ---------------------------------------------------------------------
  function pointMenu(i) {
    const app = A(), S = app.S, p = S.pts[i]; if (!p) return;
    const last = S.pts.length - 1;
    const div = document.createElement('div'); div.className = 'pm';
    div.innerHTML = `<div class="pm-h"><b>${i === 0 ? 'Départ' : i === last ? 'Arrivée' : p.icao ? 'Escale' : 'Point tournant ' + i}</b>${p.icao ? ' <span class="pm-ic">' + esc(p.icao) + '</span>' : ''}</div>
      <label class="pm-f"><span>Nom</span><input data-pm="name" value="${esc(p.name)}"></label>
      ${i > 0 ? `<label class="pm-f"><span>Altitude de la branche ${esc(nm(S.pts[i - 1]))} → ici</span><input data-pm="alt" type="number" step="500" inputmode="numeric" value="${esc(p.alt || '')}" placeholder="${esc(S.p.alt || 2500)}"><em>ft</em></label>` : ''}
      <div class="pm-b">
        ${S.pts.length > 1 ? `<button class="btn sm" data-pa="split">✂ Couper la branche</button>` : ''}
        ${i > 0 ? `<button class="btn sm" data-pa="sheet">📋 Fiche de branche</button>` : ''}
        ${i < last ? `<button class="btn sm" data-pa="sheetn">📋 Branche suivante</button>` : ''}
        <button class="btn sm danger" data-pa="del">🗑 Supprimer</button>
      </div>`;
    div.addEventListener('change', e => {
      const k = e.target.dataset.pm; if (!k) return;
      p[k] = e.target.value; app.changed(false);
    });
    div.addEventListener('click', e => {
      const a = e.target.closest('[data-pa]'); if (!a) return;
      const act = a.dataset.pa; app.map.closePopup();
      if (act === 'del') { S.pts.splice(i, 1); app.changed(false); app.toast('Point supprimé'); }
      if (act === 'split') {
        const j = i < last ? i : i - 1, q = S.pts[j], r = S.pts[j + 1];
        S.pts.splice(j + 1, 0, { lat: (q.lat + r.lat) / 2, lon: (q.lon + r.lon) / 2, name: 'PT ' + (S.pts.filter(x => !x.icao).length + 1), alt: r.alt });
        app.changed(false); app.toast('Branche coupée : déplace le nouveau point');
      }
      if (act === 'sheet') legSheet(i - 1);
      if (act === 'sheetn') legSheet(i);
    });
    L.popup({ maxWidth: 300, className: 'pm-pop' }).setLatLng([p.lat, p.lon]).setContent(div).openOn(app.map);
  }

  // ---------------------------------------------------------------------
  // Fiche de branche
  // ---------------------------------------------------------------------
  function closeSheet() { const s = document.getElementById('kfx-sheet'); if (s) s.remove(); }
  async function legSheet(li) {
    const app = A(), S = app.S, a = S.pts[li], b = S.pts[li + 1]; if (!a || !b) return;
    const res = KF.computeLog(S.pts, app.params()), lg = res.legs[li];
    const alt = parseFloat(b.alt) || parseFloat(S.p.alt) || 2500;
    closeSheet();
    const box = document.createElement('div'); box.id = 'kfx-sheet'; box.className = 'kfx-sheet';
    box.innerHTML = `<div class="ks-card" role="dialog" aria-label="Fiche de branche"><header><h3>Branche ${li + 1} · ${esc(nm(a))} → ${esc(nm(b))}</h3><button class="btn sm ghost" data-ks="close" aria-label="Fermer">✕</button></header>
      <div class="ks-sum"><span>Rv <b>${deg3(lg.rv)}</b></span><span>Cm <b>${deg3(lg.cm)}</b></span><span><b>${f1(lg.dist)}</b> NM</span><span><b>${r0(lg.t)}</b> min</span><span>Vs <b>${r0(lg.gs)}</b> kt</span>${lg.wind ? `<span>Vent <b>${deg3(lg.wind.dir)}/${lg.wind.spd}</b></span>` : ''}</div>
      <label class="ks-alt">Altitude de la branche <input type="number" step="500" inputmode="numeric" value="${alt}" data-ks="alt"> ft</label>
      <div class="ks-body"><p class="muted">Calcul du relief et des obstacles…</p></div></div>`;
    document.body.appendChild(box);
    box.addEventListener('click', e => { if (e.target === box || e.target.dataset.ks === 'close') closeSheet(); });
    box.querySelector('[data-ks=alt]').addEventListener('change', e => { b.alt = e.target.value; app.changed(false); legSheet(li); });
    const body = box.querySelector('.ks-body');
    const obs = await obstacles();
    let rel = null, relErr = '';
    try { rel = await relief(a, b); } catch (e) { relErr = e.message; }
    if (!document.body.contains(box)) return;

    // obstacles près de la branche
    const near = [];
    const pad = 6 / 60;
    for (const o of obs) {
      if (o[0] < Math.min(a.lat, b.lat) - pad || o[0] > Math.max(a.lat, b.lat) + pad || o[1] < Math.min(a.lon, b.lon) - pad * 1.6 || o[1] > Math.max(a.lon, b.lon) + pad * 1.6) continue;
      const d = distToLeg(o[0], o[1], a, b);
      if (d.d <= 5) near.push({ la: o[0], lo: o[1], amsl: o[2], agl: o[3], type: o[4], lit: o[5], id: o[6], d: d.d, t: d.t });
    }
    near.sort((x, y) => y.amsl - x.amsl);
    const corridor = near.filter(o => o.d <= 2);
    const topObs = corridor[0];
    const relMax = rel && rel.length ? rel.reduce((m, r) => r.ft > m.ft ? r : m, rel[0]) : null;
    const highest = Math.max(topObs ? topObs.amsl : 0, relMax ? relMax.ft : 0, a.elev || 0, b.elev || 0);
    const msa = Math.ceil((highest + 1000) / 100) * 100;
    const ok = alt >= msa;

    // zones
    let zonesHtml = '';
    const ana = window.KFZ && KFZ.data && KFZ.analyse();
    const zl = ana && ana.legs[li];
    if (zl) {
      const crossed = zl.zones.filter(x => x.crossed && x.z.t !== 'SIV' && x.z.t !== 'FIR' && x.lo <= alt + 2000);
      const atAlt = crossed.filter(x => x.inAlt);
      const near2 = zl.zones.filter(x => !x.crossed && x.d <= 2 && /^(P|R|D|CTR|TRA|Pje)$/.test(x.z.t));
      zonesHtml = `<section><h4>Espaces aériens</h4>
        <div class="ks-row"><span>Max sans clairance</span><b>${zl.sfc.length ? 'clairance dès le sol' : zl.maxAlt ? fmtFt(Math.floor(zl.maxAlt / 100) * 100 - 100) : 'pas de limite basse'}</b></div>
        ${atAlt.length ? `<p class="ks-ko">⚠ À ${fmtFt(alt)} tu es dans : ${atAlt.map(x => esc(KFZ.zname(x.z))).join(', ')}</p>` : '<p class="ks-ok">✓ Aucune zone contrôlée, interdite ou réglementée à ton altitude</p>'}
        <ul class="ks-list">${crossed.map(x => `<li class="${x.inAlt ? 'hit' : ''}"><span>${esc(KFZ.zname(x.z))}</span><em>${esc(KFZ.hTxt(x.z.lo))} → ${esc(KFZ.hTxt(x.z.hi))}</em></li>`).join('')}
        ${near2.map(x => `<li><span>${esc(KFZ.zname(x.z))} <small>non traversée, à ${f1(x.d)} NM</small></span><em>${esc(KFZ.hTxt(x.z.lo))} → ${esc(KFZ.hTxt(x.z.hi))}</em></li>`).join('')}</ul></section>`;
    }
    // NOTAM sur la branche
    let notHtml = '';
    if (window.KFN && KFN.list.length) {
      const ln = KFN.list.filter(n => n.lat !== undefined && distToLeg(n.lat, n.lon, a, b).d - (n.r || 0) <= 3 && (n.lo === undefined || n.lo <= alt + 1000));
      notHtml = `<section><h4>NOTAM sur la branche</h4>${ln.length ? '<ul class="ks-list">' + ln.slice(0, 8).map(n => `<li><span>${esc(n.a)} ${esc(n.id)} — ${esc(KFN.title(n))}</span><em>${esc(KFN.translate(n.e)).slice(0, 120)}</em></li>`).join('') + '</ul>' : '<p class="muted">Aucun NOTAM chargé ne touche cette branche.</p>'}</section>`;
    }
    body.innerHTML = `<section><h4>Altitude de sécurité</h4>
        <div class="ks-row"><span>Point le plus haut à ±2 NM</span><b>${fmtFt(highest)}</b></div>
        <div class="ks-row"><span>Relief max sur l'axe</span><b>${relMax ? fmtFt(relMax.ft) : relErr ? 'indisponible' : '—'}</b></div>
        <div class="ks-row"><span>Obstacle le plus haut (couloir ±2 NM)</span><b>${topObs ? esc(topObs.type) + ' ' + fmtFt(topObs.amsl) : 'aucun'}</b></div>
        <div class="ks-row big"><span>Altitude de sécurité (point le plus haut + 1 000 ft)</span><b>${fmtFt(msa)}</b></div>
        <p class="${ok ? 'ks-ok' : 'ks-ko'}">${ok ? '✓ Ton altitude (' + fmtFt(alt) + ') est au-dessus' : '⚠ Ton altitude (' + fmtFt(alt) + ') est sous l’altitude de sécurité de la branche'}</p></section>
      <section><h4>Obstacles <small>${near.length} à ±5 NM</small></h4>
        ${near.length ? '<ul class="ks-list">' + near.slice(0, 6).map(o => `<li><span>${esc(o.type)} ${esc(o.id)} <small>à ${f1(o.d)} NM${o.lit ? ' · balisé nuit' : ''}</small></span><em>${fmtFt(o.amsl)} AMSL · ${o.agl} ft sol</em></li>`).join('') + '</ul>' : '<p class="muted">Aucun obstacle publié à ±5 NM.</p>'}
        ${near.length > 6 ? `<details><summary>voir tout (${near.length - 6} de plus)</summary><ul class="ks-list">${near.slice(6).map(o => `<li><span>${esc(o.type)} ${esc(o.id)} <small>à ${f1(o.d)} NM</small></span><em>${fmtFt(o.amsl)}</em></li>`).join('')}</ul></details>` : ''}</section>
      ${zonesHtml}${notHtml}
      <p class="note">Relief : modèle numérique de terrain (Open-Meteo, Copernicus 90 m), le long de l’axe seulement. Obstacles : export SIA (AIRAC ${esc(window.KFZ && KFZ.data ? KFZ.data.eff : '')}). Règle KeyFlight : +1 000 ft au-dessus du point le plus haut à ±2 NM. Vérifie sur la carte.</p>`;
    if (!near.length && !rel) body.insertAdjacentHTML('afterbegin', '<p class="ks-ko">Données obstacles et relief indisponibles : dépose l’export SIA et vérifie ta connexion.</p>');
  }

  // ---------------------------------------------------------------------
  // Onglets Aller / Retour dans le log
  // ---------------------------------------------------------------------
  function dirTabs() {
    const head = document.querySelector('#log .log-head'); if (!head) return;
    let t = document.getElementById('kfx-dir');
    if (!t) { t = document.createElement('div'); t.id = 'kfx-dir'; t.className = 'kfx-dir'; head.insertBefore(t, head.firstChild); }
    const S = A().S, d = S.dir || 'aller';
    t.innerHTML = ['aller', 'retour'].map(k => `<button class="${d === k ? 'on' : ''}" data-dir="${k}">✈ ${k === 'aller' ? 'Aller' : 'Retour'}</button>`).join('');
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-dir]'); if (!b) return;
    const app = A(), S = app.S;
    if ((S.dir || 'aller') === b.dataset.dir) return;
    S.dir = b.dataset.dir; S.pts.reverse(); app.changed(true);
    app.toast(S.dir === 'retour' ? 'Retour : route inversée (altitudes à vérifier, hémisphériques et zones changent)' : 'Aller');
  });

  // ---------------------------------------------------------------------
  // Centrage : zone, marges chiffrées, détail par poste, effets
  // ---------------------------------------------------------------------
  const EFFECTS = {
    avant: [['▲', 'ok', 'Stabilité longitudinale accrue'], ['▼', 'warn', 'Rotation et arrondi plus durs (profondeur moins efficace)'], ['▼', 'warn', 'Vitesse de décrochage un peu plus haute'], ['▼', 'warn', 'Consommation un peu plus forte']],
    optimal: [['▲', 'ok', 'Bon compromis stabilité / maniabilité'], ['▲', 'ok', 'Efforts aux commandes normaux']],
    arriere: [['▼', 'warn', 'Stabilité réduite, avion plus « vif »'], ['▲', 'ok', 'Maniabilité accrue'], ['▲', 'ok', 'Vitesse de décrochage plus basse'], ['▲', 'ok', 'Consommation réduite'], ['💡', 'tip', 'Sortie de décrochage ou de vrille plus délicate'], ['💡', 'tip', 'Plus sensible en turbulence : tenir les commandes']]
  };
  function zoneOf(cg, lim) {
    if (!lim) return null;
    const f = (cg - lim.fwd) / (lim.aft - lim.fwd);
    return f < 1 / 3 ? 'avant' : f > 2 / 3 ? 'arriere' : 'optimal';
  }
  function mc() {
    const app = A(); if (!app) return;
    const host = document.getElementById('ac-cg'); if (!host) return;
    let box = document.getElementById('kfx-mc');
    if (!box) { box = document.createElement('div'); box.id = 'kfx-mc'; host.parentNode.insertBefore(box, host.nextSibling); }
    const st = app.mbState(), a = st.a;
    const rows = [['Avion vide', a.emptyMass, a.emptyArm]].concat(a.stations.map(s => [s.label, parseFloat(String(app.S.load[s.id] ?? 0).replace(',', '.')) || 0, s.arm]));
    const fuelTo = (st.to.mass - st.zf.mass), fuelLd = (st.ld.mass - st.zf.mass);
    rows.push(['Carburant au décollage (' + f1(fuelTo / (a.fuel.density || 0.72)) + ' L)', fuelTo, a.fuel.arm]);
    const line = (lbl, m, arm) => `<tr><td>${esc(lbl)}</td><td>${f1(m)}</td><td>${arm.toFixed(3)}</td><td>${f1(m * arm)}</td></tr>`;
    const marg = p => {
      const lim = KF.limitsAt(a.envelope, p.mass);
      return lim ? { fwd: (p.cg - lim.fwd) * 1000, aft: (lim.aft - p.cg) * 1000, mass: a.mtow - p.mass, lim, zone: zoneOf(p.cg, lim) } : null;
    };
    const mt = marg(st.to), ml = marg(st.ld);
    const tight = m => m && (m.fwd < 20 || m.aft < 20 || m.mass < 10);
    const z = mt && mt.zone;
    const ZL = { avant: 'AVANT', optimal: 'OPTIMAL', arriere: 'ARRIÈRE' };
    box.innerHTML = `<div class="mc-zone mc-${z || 'x'}"><b>${z ? ZL[z] : 'HORS LIMITES'}</b><span>zone du centrage au décollage${mt ? ` · limites à ${r0(st.to.mass)} kg : ${mt.lim.fwd.toFixed(3)} → ${mt.lim.aft.toFixed(3)} m (plage ${Math.round((mt.lim.aft - mt.lim.fwd) * 1000)} mm)` : ''}</span></div>
      <details class="gl"${tight(mt) || tight(ml) ? ' open' : ''}><summary>Marges chiffrées ${tight(mt) || tight(ml) ? '<span class="mc-tight">● marge serrée</span>' : ''}</summary><div>
        <table class="tbl"><thead><tr><th></th><th>Décollage</th><th>Atterrissage</th></tr></thead><tbody>
        <tr><td>Marge avant</td><td>${mt ? r0(mt.fwd) + ' mm' : '—'}</td><td>${ml ? r0(ml.fwd) + ' mm' : '—'}</td></tr>
        <tr><td>Marge arrière</td><td>${mt ? r0(mt.aft) + ' mm' : '—'}</td><td>${ml ? r0(ml.aft) + ' mm' : '—'}</td></tr>
        <tr><td>Marge de masse</td><td>${mt ? f1(mt.mass) + ' kg' : '—'}</td><td>${ml ? f1(ml.mass) + ' kg' : '—'}</td></tr>
        <tr><td>Carburant consommé</td><td colspan="2">${f1((fuelTo - fuelLd) / (a.fuel.density || 0.72))} L : le CG avance de ${r0((st.to.cg - st.ld.cg) * 1000)} mm</td></tr></tbody></table>
        <p class="note">Marges en millimètres entre le centrage et les limites de l’enveloppe à la masse considérée. En dessous de 20 mm, la marge est signalée comme serrée.</p></div></details>
      <details class="gl"><summary>Détail du calcul par poste (vérification manuel de vol)</summary><div>
        <table class="tbl"><thead><tr><th>Poste</th><th>Masse kg</th><th>Bras m</th><th>Moment m·kg</th></tr></thead><tbody>${rows.map(r => line(r[0], r[1], r[2])).join('')}</tbody>
        <tfoot><tr><td>Total décollage</td><td>${f1(st.to.mass)}</td><td>${st.to.cg.toFixed(4)}</td><td>${f1(st.to.moment)}</td></tr></tfoot></table>
        <p class="note">Bras de levier mesurés depuis la référence de la fiche de pesée. CG = somme des moments ÷ masse totale.</p></div></details>
      ${z ? `<details class="gl mc-eff" open><summary>Zone ${ZL[z]} : effets en vol</summary><ul>${EFFECTS[z].map(e => `<li class="e-${e[1]}"><i>${e[0]}</i>${e[2]}</li>`).join('')}</ul></details>` : ''}`;
  }

  document.addEventListener('kf:route', () => { dirTabs(); });
  return { pointMenu, legSheet, mc, dirTabs, zoneOf, obstacles };
})();
window.KFX = KFX;
