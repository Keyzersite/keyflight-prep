/* KeyFlight Prep — performances décollage / atterrissage (abaques du manuel de vol HR 200/120 B, section 5)
   et schéma de chargement. S'appuie sur window.KFAPP exposé par app.js. */
'use strict';

const KFP = (function () {
  // ---------------------------------------------------------------------
  // Abaques numérisés (manuel de vol HR 200/120 B, édition 5, pages 5.04, 5.05, 5.10, 5.11)
  // lines : distance (m) à 600 kg en fonction de la température, pour 0 / 4000 / 8000 ft (droites de -20 à +50 °C)
  // guides : courbes de report vers la masse réelle, valeurs (m) aux masses de "masses"
  // Contrôle : exemples imprimés du manuel retrouvés à ±2 % (530 m décollage 15 m ; 475 m atterrissage 15 m).
  // ---------------------------------------------------------------------
  const CHARTS = {
    toRoll: { name: 'Roulage au décollage', page: '5.04', lines: { 0: [94, 156], 4000: [135, 219], 8000: [192, 321] },
      masses: [600, 637.5, 700, 745, 780], guides: [[122, 138, 172, 203, 230], [166, 192, 244, 285, 312], [228, 265, 340, 391, 430]], grass: 1.07 },
    to15: { name: 'Décollage, passage des 15 m', page: '5.05', lines: { 0: [210, 356], 4000: [304, 494], 8000: [437, 735] },
      masses: [600, 637.5, 700, 745, 780], guides: [[289, 323, 403, 468, 522], [380, 443, 547, 646, 722], [519, 608, 759, 911, 1025]], grass: 1.07 },
    ld15: { name: 'Atterrissage, passage des 15 m', page: '5.10', lines: { 0: [325, 415], 4000: [366, 467], 8000: [412, 533] },
      masses: [600, 637.5, 700, 745, 780], guides: [[367, 384, 416, 437, 453], [402, 418, 452, 476, 494], [441, 458, 492, 517, 545]], grass: 1.20 },
    ldRoll: { name: 'Roulage à l’atterrissage', page: '5.11', lines: { 0: [142, 187], 4000: [158, 224], 8000: [189, 260] },
      masses: [600, 700, 780], guides: [[162, 187, 213], [184, 208, 240], [211, 238, 272], [223, 250, 291]], grass: 1.20 }
  };
  const lerp = (a, b, f) => a + (b - a) * f;
  function onLine(xs, ys, x) { // linéaire par morceaux avec extrapolation
    let i = 0;
    while (i < xs.length - 2 && x > xs[i + 1]) i++;
    return lerp(ys[i], ys[i + 1], (x - xs[i]) / (xs[i + 1] - xs[i]));
  }
  // distance brute du manuel (piste en dur, sèche, plane, vent nul)
  function chartDist(c, tempC, paFt, mass) {
    const at = alt => { const l = c.lines[alt]; return lerp(l[0], l[1], (tempC + 20) / 70); };
    const d600 = onLine([0, 4000, 8000], [at(0), at(4000), at(8000)], paFt);
    const m = Math.max(600, mass), G = c.guides, M = c.masses;
    const g0 = G.map(g => g[0]), gm = G.map(g => onLine(M, g, m));
    if (d600 <= g0[0]) return d600 * gm[0] / g0[0];
    if (d600 >= g0[g0.length - 1]) return d600 * gm[gm.length - 1] / g0[g0.length - 1];
    let i = 0;
    while (d600 > g0[i + 1]) i++;
    const f = (d600 - g0[i]) / (g0[i + 1] - g0[i]);
    return lerp(gm[i], gm[i + 1], f);
  }
  // corrections : vent (manuel : face ×0,9 par 4 kt), surface (manuel), pente et vent arrière (estimations prudentes)
  function corrected(c, base, o) {
    let d = base, notes = [];
    if (o.head > 0) { const hw = o.head * 0.5; d *= Math.pow(0.9, hw / 4); notes.push(`vent de face ${Math.round(o.head)} kt compté à 50 % : ×${Math.pow(0.9, hw / 4).toFixed(2)}`); }
    if (o.head < 0) { const tw = -o.head * 1.5; d *= 1 + 0.10 * tw / 2; notes.push(`vent arrière ${Math.round(-o.head)} kt compté à 150 % : +${Math.round(5 * tw)} % (estimation, hors manuel)`); }
    if (o.grass) { d *= c.grass; notes.push(`herbe sèche : +${Math.round((c.grass - 1) * 100)} % (manuel)`); }
    if (o.wet) {
      const k = o.grass ? (o.kind === 'ld' ? 1.35 / 1.15 : 1.30 / 1.20) : (o.kind === 'ld' ? 1.15 : 1);
      if (k > 1) { d *= k; notes.push(`piste mouillée : +${Math.round((k - 1) * 100)} % (CAA Safety Sense 7)`); }
    }
    if (o.slope) { const s = o.slope; d *= 1 + 0.05 * s; notes.push(`pente ${s > 0 ? 'montante' : 'descendante'} ${Math.abs(s)} % : ${s > 0 ? '+' : ''}${Math.round(5 * s)} % (estimation)`); }
    return { d, notes };
  }
  // pression et température : altitude-pression (ft)
  const pressAlt = (elev, qnh) => elev + (1013.25 - (qnh || 1013.25)) * 27.3;

  // ---------------------------------------------------------------------
  // Conditions à l'heure de passage sur un terrain
  // ---------------------------------------------------------------------
  const NB = {}; // METAR de terrains voisins : icao -> {at, metar}
  let SIA = null; // pistes officielles (export XML SIA)
  fetch('data/pistes-sia.json').then(r => r.ok ? r.json() : null).then(j => { SIA = j; render(); }).catch(() => {});
  // distances déclarées (TODA, ASDA, LDA) lues chaque semaine dans le tableau de la VAC en vigueur : elles priment
  let VACD = null;
  fetch('data/vac-geo.json').then(r => r.ok ? r.json() : null).then(j => { VACD = j; render(); }).catch(() => {});
  function vacEnd(icao, id) {
    const d = VACD && VACD.ad && VACD.ad[icao] && VACD.ad[icao].d; if (!d) return null;
    const r = d.r.find(x => x.id === id); if (!r) return null;
    return { toda: r.toda || null, asda: r.asda || null, lda: r.lda || null, note: r.f ? (d.n || []).join(' · ') || 'voir la VAC' : '', airac: VACD.airac || '' };
  }
  // piste officielle correspondant à une extrémité : longueur, LDA, revêtement, pente dans le sens de la piste
  function siaEnd(icao, e) {
    const ad = SIA && SIA[icao]; if (!ad) return null;
    const ids = e.pair.split('/');
    const r = ad.r.find(x => x.rwy && (x.rwy === e.pair || x.rwy.split('/').sort().join('/') === ids.slice().sort().join('/')));
    if (!r || !r.L) return null;
    const first = r.rwy.split('/')[0] === e.id;
    const zA = first ? r.z1 : r.z2, zB = first ? r.z2 : r.z1;
    return { L: r.L, lda: (first ? r.lda1 : r.lda2) || r.L, surf: /non rev|gazon|herbe|terre/i.test(r.s || '') ? 'herbe' : r.s ? 'dur' : null, rawSurf: r.s,
      slope: zA && zB ? Math.round((zB - zA) * 0.3048 / r.L * 1000) / 10 : null, width: r.w };
  }
  let nbBusy = false;
  function nearestMetarAd(A, ad, maxNm) {
    let best = null;
    for (const b of A.AD.list) {
      if (b.t !== 'l' && b.t !== 'm') continue;
      if (b.i === ad.i) continue;
      const d = KF.leg({ lat: ad.la, lon: ad.lo }, { lat: b.la, lon: b.lo }).dist;
      if (d <= maxNm && (!best || d < best.d)) best = { b, d };
    }
    return best;
  }
  function conditions(A, ad, t) {
    const S = A.S, w = A.wxFor(ad.i), now = Date.now();
    const out = { wind: null, windSrc: '', temp: null, tempSrc: '', qnh: null };
    const hour = w.taf && KF.tafHours(w.taf, 40).find(h => t >= h.t.getTime() && t < h.t.getTime() + 36e5);
    const recent = w.metar && Math.abs(t - now) < 2 * 36e5;
    if (recent && w.metar.wind) { out.wind = w.metar.wind; out.windSrc = 'METAR ' + ad.i; }
    else if (hour && hour.cond.wind) { out.wind = hour.cond.wind; out.windSrc = 'TAF ' + ad.i; }
    if (w.metar && w.metar.temp !== null && Math.abs(t - now) < 3 * 36e5) { out.temp = w.metar.temp; out.tempSrc = 'METAR'; }
    if (w.metar && w.metar.qnh) out.qnh = w.metar.qnh;
    // modèle au terrain (vent, température) si rien d'officiel
    const OM = A.OM, pt = OM && OM.byKey && OM.byKey['ad:' + ad.i];
    const s = pt ? KFM.surfaceAt(pt, t) : null;
    // terrain voisin avec METAR (vent estimé)
    if (!out.wind) {
      const nb = nearestMetarAd(A, ad, 30);
      const m = nb && (A.wxFor(nb.b.i).metar || (NB[nb.b.i] && NB[nb.b.i].metar));
      if (m && m.wind && Math.abs(t - now) < 3 * 36e5) { out.wind = m.wind; out.windSrc = `estimé : vent de ${nb.b.i} à ${Math.round(nb.d)} NM`; if (out.temp === null && m.temp !== null) { out.temp = m.temp; out.tempSrc = nb.b.i; } if (!out.qnh && m.qnh) out.qnh = m.qnh; }
      else if (s) { out.wind = { dir: Math.round(s.wdir), spd: Math.round(s.wspd), gust: s.gust > s.wspd + 8 ? Math.round(s.gust) : null }; out.windSrc = 'modèle Open-Meteo'; }
    }
    if (out.temp === null && s && Number.isFinite(s.temp)) { out.temp = Math.round(s.temp); out.tempSrc = 'modèle'; }
    if (out.temp === null) { out.temp = Math.round(15 - 2 * (ad.e || 0) / 1000); out.tempSrc = 'atmosphère standard'; }
    return out;
  }
  async function fetchNeighbors(A) {
    if (nbBusy) return;
    const need = [];
    for (const r of A.routeAds().filter(a => a.idx >= 0)) {
      const ad = A.AD.byId[r.icao]; if (!ad || A.wxFor(ad.i).metar) continue;
      const nb = nearestMetarAd(A, ad, 30);
      if (nb && !A.wxFor(nb.b.i).metar && !(NB[nb.b.i] && Date.now() - NB[nb.b.i].at < 15 * 6e4)) need.push(nb.b.i);
    }
    const ids = [...new Set(need)];
    if (!ids.length) return;
    nbBusy = true;
    try {
      const r = await fetch('api/wx?ids=' + ids.join(','));
      if (r.ok) { const j = await r.json(); for (const m of j.metar || []) NB[m.icaoId] = { at: Date.now(), metar: KF.parseMetar(m.rawOb) }; render(); }
    } catch (e) { /* hors ligne */ }
    nbBusy = false;
  }

  // ---------------------------------------------------------------------
  // Calcul par terrain et par piste
  // ---------------------------------------------------------------------
  const SURF = s => { s = (s || '').toUpperCase(); return /ASP|CON|PEM|BIT|PAV/.test(s) ? 'dur' : /GR|TURF|UNPAVED|DIRT|GRASS/.test(s) ? 'herbe' : 'inconnue'; };
  function settings(A) {
    const S = A.S;
    S.perf = Object.assign({ fTo: 1.33, fLd: 1.43, surf: {}, slope: {}, lock: {}, wet: {} }, S.perf || {});
    S.perf.lock ||= {}; S.perf.wet ||= {};
    return S.perf;
  }
  function stopMass(A, st, idx) {
    // masse au passage du point idx : masse au décollage moins le carburant consommé jusque-là
    const res = KF.computeLog(A.S.pts, A.params()), dens = st.a.fuel.density || 0.72;
    const burned = idx > 0 && res.legs[idx - 1] ? res.legs[idx - 1].cumF : 0;
    return st.to.mass - (Number.isFinite(burned) ? burned * dens : 0);
  }
  function evalAd(A, r, st) {
    const ad = A.AD.byId[r.icao]; if (!ad) return null;
    const P = settings(A), last = r.idx === A.S.pts.length - 1, first = r.idx === 0;
    const stop = A.S.pts[r.idx].stop || 'none';
    const doTo = first || (!last && (stop === 'touch' || stop === 'full'));
    const doLd = last || (!first && (stop === 'touch' || stop === 'full'));
    if (!doTo && !doLd) return null;
    const t = r.eta ? r.eta.getTime() : Date.now();
    const cond = conditions(A, ad, t);
    const pa = pressAlt(ad.e || 0, cond.qnh);
    const mLd = last ? st.ld.mass : stopMass(A, st, r.idx), mTo = first ? st.to.mass : mLd;
    const rows = [];
    for (const e of KFM.runwayEnds(ad)) {
      const rw = (ad.r || []).find(x => x.le + '/' + x.he === e.pair) || {};
      const off = siaEnd(ad.i, e);
      const surfKey = P.surf[ad.i + ':' + e.pair] || (off && off.surf) || SURF(rw.s);
      const slopeSet = P.slope[ad.i + ':' + e.id];
      const slope = slopeSet !== undefined && slopeSet !== '' ? num(slopeSet, 0) : (off && off.slope) || 0;
      const comp = cond.wind && cond.wind.spd ? (cond.wind.dir === null ? { head: -cond.wind.spd, cross: cond.wind.spd } : KF.components(e.hdg, cond.wind.dir, cond.wind.spd)) : { head: 0, cross: 0 };
      const gustX = cond.wind && cond.wind.gust && cond.wind.dir !== null ? Math.abs(KF.components(e.hdg, cond.wind.dir, cond.wind.gust).cross) : Math.abs(comp.cross);
      const o = { head: comp.head, grass: surfKey === 'herbe', slope, wet: !!P.wet[ad.i], kind: 'to' };
      const row = { id: e.id, pair: e.pair, L: off ? off.L : e.L, lda: off ? off.lda : e.L, official: !!off, rawSurf: off && off.rawSurf, surf: surfKey, head: comp.head, cross: comp.cross, gustX, slope, slopeAuto: slopeSet === undefined || slopeSet === '' };
      const vd = vacEnd(ad.i, e.id);
      row.toda = (vd && vd.toda) || row.L; if (vd && vd.lda) row.lda = vd.lda; row.vac = !!vd; row.vnote = vd ? vd.note : '';
      if (doTo) {
        const roll = corrected(CHARTS.toRoll, chartDist(CHARTS.toRoll, cond.temp, pa, mTo), o);
        const d15 = corrected(CHARTS.to15, chartDist(CHARTS.to15, cond.temp, pa, mTo), o);
        row.to = { roll: roll.d, d15: d15.d, need: d15.d * P.fTo, notes: d15.notes, raw15: chartDist(CHARTS.to15, cond.temp, pa, mTo), rawRoll: chartDist(CHARTS.toRoll, cond.temp, pa, mTo) };
      }
      if (doLd) {
        const o2 = Object.assign({}, o, { slope: -slope, kind: 'ld' }); // pente montante au décollage = descendante dans l'autre sens ; ici pente de la piste dans le sens d'atterrissage
        const roll = corrected(CHARTS.ldRoll, chartDist(CHARTS.ldRoll, cond.temp, pa, mLd), o2);
        const d15 = corrected(CHARTS.ld15, chartDist(CHARTS.ld15, cond.temp, pa, mLd), o2);
        row.ld = { roll: roll.d, d15: d15.d, need: d15.d * P.fLd, notes: d15.notes, raw15: chartDist(CHARTS.ld15, cond.temp, pa, mLd), rawRoll: chartDist(CHARTS.ldRoll, cond.temp, pa, mLd) };
      }
      const rTo = row.to ? row.to.need / row.toda : 0, rLd = row.ld ? row.ld.need / row.lda : 0, worst = Math.max(rTo, rLd);
      row.ok = row.L ? (worst <= 1 ? (worst <= 0.85 ? 'ok' : 'tight') : 'ko') : 'unk';
      if (row.head < -0.5 && row.ok === 'ok') row.ok = 'tight';
      if (gustX > num(A.ac().xwind, 15)) row.ok = row.ok === 'ko' ? 'ko' : 'tight';
      rows.push(row);
    }
    const rank = { ok: 0, tight: 1, unk: 2, ko: 3 };
    rows.sort((a, b) => (rank[a.ok] - rank[b.ok]) || (Math.round(b.head) - Math.round(a.head)) || ((a.surf === 'dur' ? 0 : 1) - (b.surf === 'dur' ? 0 : 1)) || ((b.lda || 0) - (a.lda || 0)));
    const locked = P.lock[ad.i] && rows.find(w => w.id === P.lock[ad.i]);
    const best = locked || rows[0];
    if (best) { rows.splice(rows.indexOf(best), 1); rows.unshift(best); }
    return { ad, r, cond, pa, mTo, mLd, doTo, doLd, rows, best, locked: !!locked, wet: !!P.wet[ad.i], lvl: !rows.length ? 'unk' : best.ok };
  }

  // ---------------------------------------------------------------------
  // Rendu
  // ---------------------------------------------------------------------
  const num = (v, d) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : d; };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const m0 = v => Number.isFinite(v) ? Math.round(v) + ' m' : '—';
  const TIP = {
    torr: 'TORR, distance de roulement au décollage : du lâcher des freins jusqu’à la rotation (90 km/h). Abaque 5.04 du manuel, corrigé du vent, de la surface et de la pente.',
    todr: 'TODR, distance de décollage jusqu’au passage des 15 m (50 ft) à 130 km/h. Abaque 5.05, corrigé, puis multiplié par le facteur de sécurité : c’est ce nombre qu’on compare à la longueur de piste disponible.',
    ldr: 'LDR, distance d’atterrissage depuis le passage des 15 m (125 km/h) jusqu’à l’arrêt. Abaque 5.10, corrigé, puis multiplié par le facteur de sécurité et comparé à la longueur disponible.',
    ldroll: 'Roulement à l’atterrissage : du toucher (105 km/h) à l’arrêt, freinage en bon état. Abaque 5.11.',
    vr: 'Vitesse de rotation du manuel HR 200 : 90 km/h (49 kt). Montée initiale jusqu’aux 15 m à 130 km/h (70 kt).',
    vapp: 'Vitesse d’approche du manuel : 125 km/h (67 kt), volets atterrissage. Vs0 indicative 96 km/h (52 kt) : vérifie dans ta section 4/5 du manuel.',
    factor: 'Facteurs de sécurité recommandés pour l’aviation légère (UK CAA, Safety Sense 7) : ×1,33 au décollage, ×1,43 à l’atterrissage. Ils couvrent un avion moins neuf, un pilotage moins parfait et les imprécisions de lecture.'
  };
  const tip = k => `<button class="tipb" type="button" data-tip="${k}" aria-label="Explication">i</button>`;
  function card(A, ev) {
    const { ad, r, cond } = ev, P = settings(A);
    const wind = cond.wind ? (cond.wind.spd === 0 ? 'calme' : (cond.wind.dir === null ? 'VRB' : String(cond.wind.dir).padStart(3, '0') + '°') + ' / ' + cond.wind.spd + ' kt' + (cond.wind.gust ? ' G' + cond.wind.gust : '')) : 'inconnu';
    const head = `<header><h3>${esc(ad.i)}</h3><div class="wxc-name"><b>${esc(ad.n)}</b><small>${esc(r.role)}${r.eta ? ' · ' + KFM.hm(r.eta) : ''} · ${ad.e} ft</small></div>
      <span class="pf-badge pf-${ev.lvl}">${{ ok: 'GO', tight: 'LIMITE', ko: 'NO GO', unk: '?' }[ev.lvl]}</span></header>`;
    const env = `<div class="pf-env">
      <div><small>Vent</small><b>${esc(wind)}</b><em>${esc(cond.windSrc || 'aucune donnée')}</em></div>
      <div><small>Température</small><b>${cond.temp}°C</b><em>${esc(cond.tempSrc)}</em></div>
      <div><small>Altitude-pression</small><b>${Math.round(ev.pa / 10) * 10} ft</b><em>QNH ${cond.qnh || '1013 (std)'}</em></div>
      <div><small>Masse</small><b>${ev.doTo ? Math.round(ev.mTo) : Math.round(ev.mLd)} kg</b><em>${ev.doTo ? 'au décollage' : 'à l’atterrissage'}</em></div></div>`;
    const tiles = ev.rows.length ? `<div class="pf-tiles">${ev.rows.slice().sort((x, y) => x.id.localeCompare(y.id)).map(w => `<button class="pf-tile ${w === ev.best ? 'sel' : ''} pf-${w.ok}" data-lock="${esc(ad.i + ':' + w.id)}">
        <span class="pf-tag ${w.surf === 'herbe' ? 'g' : 'd'}">${w.surf === 'herbe' ? 'HERBE' : w.surf === 'dur' ? 'DUR' : '?'}</span><b>${esc(w.id)}</b>
        <small>${w.L ? 'T:' + (w.toda || w.L) + ' · L:' + w.lda + ' m' : 'longueur ?'}</small><small class="${w.slope > 0 ? 'up' : w.slope < 0 ? 'dn' : ''}">${w.slope ? (w.slope > 0 ? '↗ ' : '↘ ') + Math.abs(w.slope).toString().replace('.', ',') + ' %' : 'plane'}</small></button>`).join('')}</div>
      <label class="chk pf-wet"><input type="checkbox" data-wet="${esc(ad.i)}" ${ev.wet ? 'checked' : ''}> 💧 Piste mouillée</label>
      <p class="pf-why">${ev.locked ? `Piste ${esc(ev.best.id)} choisie par toi. Touche-la à nouveau pour laisser KeyFlight choisir.` : `${esc(ev.best.id)} choisie automatiquement : ${!cond.wind ? 'vent inconnu, piste en dur la plus longue' : ev.best.head >= 0 ? 'face au vent' : 'la moins défavorable au vent'}${ev.best.ok === 'ok' ? ', distances suffisantes' : ''}. Touche une autre piste pour la garder.`} Sens du tour de piste : voir la VAC.</p>` : '';
    const rwys = ev.rows.length ? ev.rows.slice(0, 1).map((w, i) => {
      const hw = w.head >= 0 ? `▲ ${Math.round(w.head)} kt face` : `<span class="bad">▼ ${Math.round(-w.head)} kt arrière</span>`;
      const xw = `⟷ ${Math.round(Math.abs(w.cross))} kt${w.gustX > Math.abs(w.cross) + 1 ? ' (raf. ' + Math.round(w.gustX) + ')' : ''}`;
      const k = ad.i + ':' + w.pair;
      const bar = (need, label, avail, what) => {
        const pct = avail ? Math.min(100, need / avail * 100) : 0;
        return `<div class="pf-bar ${need > avail ? 'ko' : need > avail * 0.85 ? 'tight' : 'ok'}"><i style="width:${pct.toFixed(1)}%"></i><span>${label} ${m0(need)} / ${what} ${m0(avail)}</span></div>`;
      };
      return `<div class="pf-rwy ${i === 0 ? 'best' : ''} pf-${w.ok}">
        <div class="pf-rh"><b class="qfu">${esc(w.id)}</b><span>${w.L ? w.L + ' m' : 'longueur ?'}${w.vac ? ` · TODA ${w.toda} · LDA ${w.lda} <em class="off" title="Distances déclarées de la carte VAC en vigueur">VAC</em>` : w.official ? ' <em class="off">SIA</em>' : ''}${w.rawSurf ? ' · ' + esc(w.rawSurf) : ''}</span>
          <select data-surf="${esc(k)}" aria-label="Surface"><option value="dur"${w.surf === 'dur' ? ' selected' : ''}>dur</option><option value="herbe"${w.surf === 'herbe' ? ' selected' : ''}>herbe sèche</option>${w.surf === 'inconnue' ? '<option value="inconnue" selected>surface ?</option>' : ''}</select>
          <span class="pf-w">${hw} · ${xw}</span>
          <label class="pf-slope">pente <input type="number" step="0.5" data-slope="${esc(ad.i + ':' + w.id)}" value="${w.slopeAuto ? '' : w.slope}" placeholder="${w.slopeAuto ? (w.slope > 0 ? '+' : '') + String(w.slope).replace('.', ',') : '0'}">%</label></div>
        <div class="pf-grid">
          ${w.to ? `<div><small>TORR ${tip('torr')}</small><b>${m0(w.to.roll)}</b><em>manuel brut ${m0(w.to.rawRoll)}</em></div>
          <div><small>TODR ${tip('todr')}</small><b>${m0(w.to.d15)} → ${m0(w.to.need)}</b><em>×${P.fTo} sécurité</em></div>` : ''}
          ${w.ld ? `<div><small>LDR ${tip('ldr')}</small><b>${m0(w.ld.d15)} → ${m0(w.ld.need)}</b><em>×${P.fLd} sécurité</em></div>
          <div><small>Roulement ${tip('ldroll')}</small><b>${m0(w.ld.roll)}</b><em>manuel brut ${m0(w.ld.rawRoll)}</em></div>` : ''}
          ${w.to ? `<div><small>Vr ${tip('vr')}</small><b>49 kt</b><em>90 km/h, rotation</em></div>` : ''}
          ${w.ld ? `<div><small>Vapp / Vs0 ${tip('vapp')}</small><b>67 / 52 kt</b><em>125 / 96 km/h</em></div>` : ''}
        </div>
        ${w.L ? (w.to ? bar(w.to.need, 'Décollage', w.toda, w.vac ? 'TODA' : 'piste') : '') + (w.ld ? bar(w.ld.need, 'Atterrissage', w.lda, 'LDA') : '') : '<p class="muted small">Longueur de piste inconnue : vérifie sur la carte VAC.</p>'}
        ${w.vnote ? `<p class="pf-notes">⚠ Note de la VAC : ${esc(w.vnote)}</p>` : ''}
        ${(w.to || w.ld).notes.length ? `<p class="pf-notes">${esc((w.to || w.ld).notes.join(' · '))}</p>` : ''}
      </div>`;
    }).join('') : '<p class="muted">Pistes inconnues dans la base : consulte la carte VAC.</p>';
    return `<article class="wxc pf-card v-${ev.lvl === 'ok' ? 'good' : ev.lvl === 'tight' ? 'marginal' : ev.lvl === 'ko' ? 'poor' : ''}">${head}${env}${tiles}${rwys}</article>`;
  }

  let lastLvl = null;
  function compute() {
    const A = window.KFAPP; if (!A) return null;
    const st = A.mbState();
    const pts = A.S.pts, rs = A.routeAds().filter(r => r.idx >= 0 && A.AD.byId[r.icao]);
    // départ ou arrivée posés sur la carte (ou déplacés) : on prend l'aérodrome le plus proche, à moins de 2 NM
    if (pts.length > 1) {
      const res = KF.computeLog(pts, A.params()), dep = A.params().dep;
      [0, pts.length - 1].forEach(i => {
        if (rs.some(r => r.idx === i)) return;
        const p = pts[i]; let best = null;
        for (const a of A.AD.list) { const d = KF.leg({ lat: p.lat, lon: p.lon }, { lat: a.la, lon: a.lo }).dist; if (d <= 2 && (!best || d < best.d)) best = { a, d }; }
        if (best) rs.push({ icao: best.a.i, idx: i, eta: i === 0 ? dep : res.legs[i - 1] && res.legs[i - 1].eta, role: (i === 0 ? 'Départ' : 'Arrivée') + ' (point le plus proche)', s: '' });
      });
      rs.sort((a, b) => a.idx - b.idx);
    }
    const evs = rs.map(r => evalAd(A, r, st)).filter(Boolean);
    return { A, st, evs };
  }
  function status() {
    const c = compute(); if (!c || !c.evs.length) return '';
    const l = c.evs.map(e => e.lvl);
    return l.includes('ko') ? 'ko' : l.includes('tight') || l.includes('unk') ? 'warn' : 'ok';
  }
  function render() {
    const box = document.getElementById('perfs'); if (!box) return;
    try { renderIn(box); } catch (e) {
      console.error(e);
      box.innerHTML = `<div class="vd nogo"><b>ERREUR</b><div><strong>Les performances n’ont pas pu s’afficher</strong><small>${esc(e.message)} — envoie une capture de ce message pour que je corrige.</small></div></div>`;
    }
  }
  function renderIn(box) {
    const c = compute(); if (!c) { box.innerHTML = '<div class="empty-card">Chargement…</div>'; return; }
    const { A, evs } = c, P = settings(A);
    fetchNeighbors(A);
    if (!evs.length) {
      const pts = A.S.pts, d = p => p ? esc(p.icao || p.name || 'point') + (p.icao ? (A.AD.byId[p.icao] ? '' : ' (absent de la base des terrains)') : ' (point posé sur la carte, pas un aérodrome)') : '—';
      box.innerHTML = `<div class="empty-card">Il faut un aérodrome au départ et à l’arrivée pour calculer les performances.<br><small>Ta route : départ ${d(pts[0])} · arrivée ${pts.length > 1 ? d(pts[pts.length - 1]) : '—'} (${pts.length} point${pts.length > 1 ? 's' : ''}).<br>Dans l’onglet Carte, cherche le terrain (ex. LFPA) et ajoute-le, ou touche le terrain sur la carte puis « Ajouter à la route ».</small></div>`;
      return;
    }
    const lv = status();
    const issues = evs.filter(e => e.best && e.best.ok !== 'ok').map(e => `${e.ad.i} piste ${e.best.id} : ${e.best.ok === 'ko' ? 'distance nécessaire supérieure à la piste' : e.best.head < -0.5 ? 'vent arrière' : e.best.gustX > num(A.ac().xwind, 15) ? 'vent de travers au-delà de la limite' : 'marge inférieure à 15 %'}`);
    box.innerHTML = `<div class="vd ${lv === 'ok' ? 'go' : lv === 'warn' ? 'warn' : 'nogo'}"><b>${lv === 'ok' ? 'GO' : lv === 'warn' ? 'ATTENTION' : 'NO GO'}</b><div><strong>${lv === 'ok' ? 'Performances OK sur la meilleure piste de chaque terrain' : 'Performances à vérifier'}</strong><small>${esc(issues.join(' · ') || 'Abaques du manuel HR 200/120 B, corrigés du vent, de la surface et de la pente, avec facteurs de sécurité.')}</small></div></div>
      <div class="row-actions pf-set"><label class="fld"><span>Sécurité décollage</span><input type="number" step="0.01" id="pf-fto" value="${P.fTo}"><em>×</em></label>
        <label class="fld"><span>Sécurité atterrissage</span><input type="number" step="0.01" id="pf-fld" value="${P.fLd}"><em>×</em></label> ${tip('factor')}</div>
      <div class="wx-list">${evs.map(e => card(A, e)).join('')}</div>
      <details class="gl"><summary>D’où viennent ces chiffres</summary><div>
        <p>Les quatre abaques de la section 5 du manuel de vol HR 200/120 B (pages 5.04, 5.05, 5.10 et 5.11) ont été numérisés : distance selon la température, l’altitude-pression et la masse, pour une piste en dur, sèche et plane, par vent nul. Les exemples imprimés du manuel (530 m au décollage, 475 m à l’atterrissage) sont retrouvés à ±2 %.</p>
        <ul><li><b>Vent de face</b> : ×0,9 par tranche de 4 kt (manuel), compté à 50 % par prudence.</li><li><b>Vent arrière</b> : le manuel ne le traite pas ; estimation prudente de +10 % par 2 kt, compté à 150 %.</li>
        <li><b>Herbe sèche</b> : +7 % au décollage, +20 % à l’atterrissage (manuel). Herbe mouillée ou longue : non couverte, prévois beaucoup plus.</li><li><b>Pente</b> : estimation de 5 % par 1 % de pente montante (décollage) ou descendante (atterrissage).</li>
        <li><b>Conditions</b> : METAR du terrain si ton passage est proche, sinon TAF, sinon METAR d’un terrain voisin à moins de 30 NM, sinon modèle. Les distances déclarées (TODA pour le décollage, LDA pour l’atterrissage) viennent du tableau de la carte VAC en vigueur, relu chaque semaine (repère « VAC »). Longueur, revêtement et pente viennent de l’export officiel du SIA (repère « SIA ») ; sinon de la base OurAirports. La pente est calculée depuis l’altitude des seuils et reste modifiable. Vérifie toujours sur la carte VAC.</li></ul></div></details>`;
  }
  document.addEventListener('change', e => {
    const A = window.KFAPP; if (!A) return;
    const t = e.target, P = settings(A);
    if (t.dataset.wet) { P.wet[t.dataset.wet] = t.checked; A.save(); render(); A.updateStatus(); }
    else if (t.dataset.surf) { P.surf[t.dataset.surf] = t.value; A.save(); render(); A.updateStatus(); }
    else if (t.dataset.slope !== undefined) { P.slope[t.dataset.slope] = t.value; A.save(); render(); A.updateStatus(); }
    else if (t.id === 'pf-fto' || t.id === 'pf-fld') { P[t.id === 'pf-fto' ? 'fTo' : 'fLd'] = num(t.value, t.id === 'pf-fto' ? 1.33 : 1.43); A.save(); render(); A.updateStatus(); }
  });
  document.addEventListener('click', e => {
    const lk = e.target.closest('[data-lock]');
    if (lk && window.KFAPP) { const A = window.KFAPP, P = settings(A), [ic, id] = lk.dataset.lock.split(':'); P.lock[ic] = P.lock[ic] === id ? undefined : id; if (!P.lock[ic]) delete P.lock[ic]; A.save(); render(); A.updateStatus(); return; }
    const b = e.target.closest('.tipb'); if (!b) return;
    const open = document.querySelector('.tippop');
    if (open) { const same = open.dataset.k === b.dataset.tip && open._b === b; open.remove(); if (same) return; }
    const p = document.createElement('div'); p.className = 'tippop'; p.dataset.k = b.dataset.tip; p._b = b; p.textContent = TIP[b.dataset.tip];
    document.body.appendChild(p);
    const r = b.getBoundingClientRect();
    p.style.left = Math.max(8, Math.min(window.innerWidth - p.offsetWidth - 8, r.left - 20)) + 'px';
    p.style.top = (r.bottom + window.scrollY + 6) + 'px';
  });
  document.addEventListener('scroll', () => { const o = document.querySelector('.tippop'); if (o) o.remove(); }, true);

  // ---------------------------------------------------------------------
  // Schéma de chargement (vue de dessus du HR 200, deux places côte à côte)
  // ---------------------------------------------------------------------
  function schema() {
    const A = window.KFAPP; if (!A) return;
    const host = document.getElementById('ac-load'); if (!host) return;
    let box = document.getElementById('ac-schema');
    if (!box) { box = document.createElement('div'); box.id = 'ac-schema'; host.parentNode.insertBefore(box, host); }
    const S = A.S, a = A.ac(), st = A.mbState();
    const L = id => num(S.load[id], 0), has = id => a.stations.some(s => s.id === id);
    const fuel = Math.min(num(S.fuelL, 0), a.fuel.capacity), fpct = a.fuel.capacity ? fuel / a.fuel.capacity : 0;
    const seat = (x, y, lbl, kg) => `<g class="sc-seat ${kg > 0 ? 'on' : ''}"><rect x="${x}" y="${y}" width="62" height="58" rx="12"/><text x="${x + 31}" y="${y + 24}" class="sc-l">${lbl}</text><text x="${x + 31}" y="${y + 44}" class="sc-v">${Math.round(kg)} kg</text></g>`;
    box.innerHTML = `<svg viewBox="0 0 220 330" class="sc" role="img" aria-label="Schéma de chargement">
      <path d="M110 8 C126 8 134 30 136 62 L138 120 L214 150 L214 176 L138 172 L134 250 L168 272 L168 288 L110 282 L52 288 L52 272 L86 250 L82 172 L6 176 L6 150 L82 120 L84 62 C86 30 94 8 110 8 Z" class="sc-body"/>
      <rect x="92" y="2" width="36" height="5" rx="2" class="sc-prop"/>
      <rect x="83" y="70" width="54" height="34" rx="6" class="sc-fuel"/><rect x="83" y="${70 + 34 * (1 - fpct)}" width="54" height="${34 * fpct}" rx="6" class="sc-fuelf"/>
      <text x="110" y="85" class="sc-l">Carburant</text><text x="110" y="99" class="sc-v">${Math.round(fuel)} L · ${Math.round(fuel * (a.fuel.density || 0.72))} kg</text>
      ${seat(46, 112, 'Pilote', L('pilot'))}${seat(112, 112, 'Passager', L('pax'))}
      ${has('bag') ? `<g class="sc-seat ${L('bag') > 0 ? 'on' : ''}"><rect x="72" y="182" width="76" height="46" rx="10"/><text x="110" y="201" class="sc-l">Bagages</text><text x="110" y="218" class="sc-v">${Math.round(L('bag'))} kg</text></g>` : ''}
      <text x="110" y="312" class="sc-t">${Math.round(st.to.mass)} kg · CG ${st.to.cg.toFixed(3)} m</text>
    </svg>`;
  }

  function dossierHtml() {
    const c = compute(); if (!c || !c.evs.length) return '';
    return '<table class="tbl"><thead><tr><th>Terrain</th><th>Piste</th><th>Vent</th><th>TODR ×' + settings(c.A).fTo + '</th><th>LDR ×' + settings(c.A).fLd + '</th><th>Dispo</th><th>Statut</th></tr></thead><tbody>' +
      c.evs.map(e => { const w = e.best; if (!w) return ''; return `<tr><td><b>${esc(e.ad.i)}</b> ${esc(e.r.role)}</td><td>${esc(w.id)}${e.wet ? ' 💧' : ''}</td><td>${Math.round(w.head)} kt face · ${Math.round(Math.abs(w.cross))} travers</td><td>${w.to ? m0(w.to.need) : '—'}</td><td>${w.ld ? m0(w.ld.need) : '—'}</td><td>${w.L ? (w.toda || w.L) + ' / ' + w.lda + ' m' : '?'}</td><td>${{ ok: '✓ GO', tight: '! limite', ko: '✗ NO GO', unk: '?' }[w.ok]}</td></tr>`; }).join('') + '</tbody></table>';
  }
  return { render, status, schema, dossierHtml, CHARTS, chartDist };
})();
window.KFP = KFP;
// erreurs affichées à l'écran (pour pouvoir les signaler)
window.addEventListener('error', e => { if (e.message && window.KFAPP) KFAPP.toast('Erreur : ' + e.message + (e.filename ? ' (' + e.filename.split('/').pop() + ':' + e.lineno + ')' : '')); });
