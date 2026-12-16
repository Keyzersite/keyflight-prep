/* KeyFlight Prep — espaces aériens (export XML SIA) : zones sur la carte, analyse de la route,
   altitude maximale sans clairance, coupe verticale, bandeau de péremption. */
'use strict';

const KFZ = (function () {
  let DATA = null, META = null, layer = null, mode = 'route', lastSig = '';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const A = () => window.KFAPP;

  // ---------- chargement ----------
  async function load() {
    try {
      const [d, m] = await Promise.all([fetch('data/espaces.json').then(r => r.ok ? r.json() : null), fetch('data/sia-meta.json').then(r => r.ok ? r.json() : null)]);
      if (!d) return;
      META = m;
      d.box = d.polys.map(p => { let a = 90, b = 180, c = -90, e = -180; for (const [y, x] of p) { if (y < a) a = y; if (y > c) c = y; if (x < b) b = x; if (x > e) e = x; } return [a, b, c, e]; });
      DATA = d;
      banner(); refresh(true);
    } catch (e) { /* pas de données : rien à afficher */ }
  }

  // ---------- péremption ----------
  function banner() {
    const host = document.getElementById('zones-banner'); if (!host || !META || !META.eff) return;
    const eff = Date.parse(META.eff + 'T00:00:00'), end = Date.parse(META.end + 'T00:00:00'), now = Date.now();
    const d = s => new Date(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    let cls = 'ok', txt = `Espaces aériens et pistes : données SIA du cycle AIRAC du ${d(eff)}, valables jusqu’au ${d(end - 864e5)}.`;
    if (now < eff) { cls = 'warn'; txt = `Espaces aériens : données SIA valables à partir du ${d(eff)}. D’ici là, vérifie l’AIP en vigueur (des zones peuvent différer).`; }
    else if (now >= end) { cls = 'ko'; txt = `Espaces aériens PÉRIMÉS depuis le ${d(end)} : dépose le nouvel export XML SIA dans le dossier donnees-sia du dépôt. Ne te fie pas aux zones affichées.`; }
    else if (end - now < 5 * 864e5) { cls = 'warn'; txt = `Espaces aériens : le cycle se termine le ${d(end - 864e5)}. Télécharge le prochain export XML SIA et dépose-le dans donnees-sia.`; }
    host.className = 'zbanner ' + cls; host.textContent = txt; host.hidden = cls === 'ok' && sessionStorage.getItem('kf.zb') === '1';
    host.onclick = () => { if (cls === 'ok') { sessionStorage.setItem('kf.zb', '1'); host.hidden = true; } };
  }

  // ---------- géométrie ----------
  const NM = 1852;
  function proj(lat0) { const k = Math.cos(lat0 * Math.PI / 180); return (lat, lon) => [lon * 60 * k, lat * 60]; } // en NM
  function inPoly(pt, poly) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [yi, xi] = poly[i], [yj, xj] = poly[j];
      if ((yi > pt[0]) !== (yj > pt[0]) && pt[1] < (xj - xi) * (pt[0] - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  function segDist(P, A2, B) { // distance point-segment en NM (coordonnées projetées)
    const dx = B[0] - A2[0], dy = B[1] - A2[1], L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((P[0] - A2[0]) * dx + (P[1] - A2[1]) * dy) / L)) : 0;
    return Math.hypot(P[0] - A2[0] - t * dx, P[1] - A2[1] - t * dy);
  }
  // analyse d'une branche : pour chaque contour proche, distance minimale et portion traversée
  function legHits(a, b) {
    const pj = proj((a.lat + b.lat) / 2), PA = pj(a.lat, a.lon), PB = pj(b.lat, b.lon);
    const len = Math.hypot(PB[0] - PA[0], PB[1] - PA[1]);
    const pad = 3 / 60, bb = [Math.min(a.lat, b.lat) - pad, Math.min(a.lon, b.lon) - pad * 1.6, Math.max(a.lat, b.lat) + pad, Math.max(a.lon, b.lon) + pad * 1.6];
    const n = Math.max(2, Math.ceil(len / 0.25)), hits = {};
    DATA.box.forEach((x, gi) => {
      if (x[0] > bb[2] || x[2] < bb[0] || x[1] > bb[3] || x[3] < bb[1]) return;
      const poly = DATA.polys[gi];
      let inside = [], dmin = Infinity;
      for (let k = 0; k <= n; k++) {
        const f = k / n, p = [a.lat + (b.lat - a.lat) * f, a.lon + (b.lon - a.lon) * f];
        if (inPoly(p, poly)) inside.push(f * len);
      }
      if (inside.length) dmin = 0;
      else {
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const P = pj(poly[i][0], poly[i][1]);
          dmin = Math.min(dmin, segDist(P, PA, PB));
        }
      }
      if (dmin <= 2) hits[gi] = { d: dmin, from: inside.length ? Math.min(...inside) : null, to: inside.length ? Math.max(...inside) : null, len };
    });
    return { hits, len };
  }
  // altitudes en ft AMSL (approximation : FL × 100 ; ASFC ajouté au sol estimé)
  const ft = (h, gnd) => h.ref === 'SFC' ? (gnd || 0) : h.ref === 'FL' ? h.v * 100 : h.ref === 'ASFC' ? h.v + (gnd || 0) : h.v;
  const hTxt = h => h.ref === 'SFC' ? 'SFC' : h.ref === 'FL' ? 'FL' + String(h.v).padStart(3, '0') : h.v.toLocaleString('fr-FR') + ' ft' + (h.ref === 'ASFC' ? ' ASFC' : '');
  const TYPE_TXT = { P: 'Zone interdite', R: 'Zone réglementée', D: 'Zone dangereuse', CTR: 'Zone de contrôle', TMA: 'Région de contrôle terminale', CTA: 'Région de contrôle', SIV: 'Secteur d’information de vol', RMZ: 'Zone à radio obligatoire', TMZ: 'Zone à transpondeur obligatoire', 'RMZ-TMZ': 'Zone radio et transpondeur obligatoires', TRA: 'Zone réservée temporaire', Pje: 'Parachutage', PRN: 'Parc / réserve naturelle', FBZ: 'Zone de vol à vue réglementée', LTA: 'Région de contrôle (LTA)', Vol: 'Vol libre', AP: 'Zone aéroportuaire', FIR: 'FIR' };
  const zname = z => (z.t === 'P' || z.t === 'R' || z.t === 'D' ? 'LF-' + z.t + ' ' + z.n : z.t + ' ' + z.n) + (z.p ? ' ' + z.p : '');
  // espace qui impose une clairance ou une interdiction (pour l'altitude max sans clairance)
  const needsClr = z => z.t === 'P' || ((z.t === 'CTR' || z.t === 'TMA' || z.t === 'CTA' || z.t === 'LTA') && /[ABCD]/.test(z.cl || 'D'));
  const ZSTYLE = { P: '#d11', R: '#e0337a', D: '#f08a00', CTR: '#1b5fbf', TMA: '#1b5fbf', CTA: '#1b5fbf', LTA: '#1b5fbf', SIV: '#2a9d8f', RMZ: '#8a3ffc', TMZ: '#8a3ffc', 'RMZ-TMZ': '#8a3ffc', TRA: '#e0337a', Pje: '#c47f00', PRN: '#3a8d2f', FBZ: '#e0337a', Vol: '#3a8d2f', AP: '#1b5fbf' };

  // ---------- horaires : traduction lisible ----------
  function horFr(z) {
    if (z.hc === 'H24') return 'Active 24 h/24';
    let t = z.ht || ({ HX: 'Horaires variables', HO: 'Selon les besoins', TS: 'Horaires', NOTAM: 'Activée par NOTAM' }[z.hc] || z.hc || '');
    const R = [[/Possible activation:?/gi, 'Activation possible :'], [/\bMON\b/g, 'Lun'], [/\bTUE\b/g, 'Mar'], [/\bWED\b/g, 'Mer'], [/\bTHU\b/g, 'Jeu'], [/\bFRI\b/g, 'Ven'], [/\bSAT\b/g, 'Sam'], [/\bSUN\b/g, 'Dim'],
      [/\bHOL\b/g, 'jours fériés'], [/\bexcept\b/gi, 'sauf'], [/\band\b/gi, 'et'], [/\bSUM\s*:\s*-1\s*HR\.?/gi, '(heure d’été : 1 h plus tôt en UTC)'], [/\bSS\b/g, 'coucher du soleil'], [/\bSR\b/g, 'lever du soleil'], [/\bACT\b/g, 'active'], [/\bby NOTAM\b/gi, 'par NOTAM']];
    for (const [a, b] of R) t = t.replace(a, b);
    return t;
  }
  // fenêtre HHMM-HHMM UTC traduite en heure locale pour une date
  function localize(txt, date) {
    const off = -new Date(date || Date.now()).getTimezoneOffset() / 60;
    return txt.replace(/\b(\d{2})(\d{2})-(\d{2})(\d{2})\b/g, (m, h1, m1, h2, m2) => {
      const f = (h, mm) => String((+h + off + 24) % 24).padStart(2, '0') + ':' + mm;
      return `${m} UTC (${f(h1, m1)}–${f(h2, m2)} loc.)`;
    });
  }

  // ---------- analyse de la route ----------
  let ANA = null;
  function analyse() {
    const app = A(); if (!app || !DATA) return null;
    const S = app.S, pts = S.pts; if (pts.length < 2) return { legs: [] };
    const sig = pts.map(p => p.lat.toFixed(4) + ',' + p.lon.toFixed(4) + ',' + (p.alt || '')).join(';') + '|' + (S.p.alt || '');
    if (ANA && ANA.sig === sig) return ANA;
    const legs = [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const alt = parseFloat(b.alt) || parseFloat(S.p.alt) || 2500;
      const gnd = Math.max(a.elev || 0, b.elev || 0);
      const { hits, len } = legHits(a, b);
      const zones = [];
      DATA.z.forEach((z, zi) => {
        const h = hits[z.g]; if (!h) return;
        const lo = ft(z.lo, gnd), hi = ft(z.hi, gnd);
        zones.push({ zi, z, d: h.d, from: h.from, to: h.to, lo, hi, inAlt: alt >= lo && alt <= hi, crossed: h.d === 0 });
      });
      zones.sort((x, y) => x.d - y.d || x.lo - y.lo);
      // altitude max sans clairance : plus bas plancher des espaces contrôlés / interdits traversés
      const lim = zones.filter(x => x.crossed && needsClr(x.z) && x.lo > gnd + 1).sort((x, y) => x.lo - y.lo)[0];
      const blockSfc = zones.filter(x => x.crossed && needsClr(x.z) && x.lo <= gnd + 1);
      legs.push({ i, a, b, alt, len, zones, maxAlt: lim ? lim.lo : null, maxBy: lim ? lim.z : null, sfc: blockSfc.map(x => x.z) });
    }
    ANA = { sig, legs };
    return ANA;
  }

  // ---------- rendu carte ----------
  function popupHtml(zi, ctx) {
    const z = DATA.z[zi], d = ctx && ctx.d;
    const app = A(), dep = app && app.params().dep;
    let rel = '';
    if (ctx) rel = `<div class="zp-rel ${ctx.crossed ? (ctx.inAlt ? 'ko' : 'warn') : 'ok'}">${ctx.crossed ? (ctx.inAlt ? '⚠ Traversée à ton altitude' : 'Traversée, mais pas à ton altitude') : 'Non traversée'} — ${ctx.crossed ? 'sur ' + (ctx.to - ctx.from + 0.25).toFixed(1).replace('.', ',') + ' NM de la branche' : 'à ' + d.toFixed(1).replace('.', ',') + ' NM de ta route'}</div>`;
    const hor = horFr(z);
    return `<div class="zp"><div class="zp-h"><b>${esc(zname(z))}</b>${z.cl ? ` <span class="zp-cl">classe ${esc(z.cl)}</span>` : ''}</div>
      <small>${esc(TYPE_TXT[z.t] || z.t)}${z.u ? ' · ' + esc(z.u) : ''}</small>${rel}
      <div class="zp-v"><span>Plancher <b>${esc(hTxt(z.lo))}</b></span><span>Plafond <b>${esc(hTxt(z.hi))}</b></span></div>
      ${z.hc ? `<div class="zp-hor"><small>Horaires${dep ? ' — ton vol du ' + dep.toLocaleDateString('fr-FR') : ''}</small><pre>${esc(localize(hor, dep))}</pre></div>` : ''}
      ${z.act ? `<details><summary>Activité</summary><p>${esc(z.act)}</p></details>` : ''}
      ${z.rmk ? `<details${/pénétr|CAM|contact|auto/i.test(z.rmk) ? ' open' : ''}><summary>Conditions et remarques</summary><p>${esc(z.rmk)}</p></details>` : ''}
      ${(() => { const o = DATA.z.filter((y, j) => y.g === z.g && j !== zi); return o.length ? `<details><summary>Autres tranches de ce contour (${o.length})</summary><p>${o.map(y => esc(zname(y)) + ' : ' + esc(hTxt(y.lo)) + ' → ' + esc(hTxt(y.hi)) + (y.cl ? ' (classe ' + esc(y.cl) + ')' : '')).join('<br>')}</p></details>` : ''; })()}
      <small class="zp-src">Source : export XML SIA du ${esc(DATA.eff || '')} (texte officiel, horaires en UTC)</small></div>`;
  }
  function draw() {
    const app = A(); if (!app || !DATA || !app.map) return;
    const map = app.map;
    if (!layer) layer = L.layerGroup().addTo(map);
    layer.clearLayers();
    if (mode === 'none') return;
    let list;
    const ana = analyse();
    if (mode === 'route') {
      if (!ana || !ana.legs.length) return;
      const m = new Map();
      ana.legs.forEach(l => l.zones.forEach(x => { if (x.d <= 1 && !m.has(x.zi)) m.set(x.zi, x); }));
      list = [...m.values()];
    } else {
      const b = map.getBounds(), z = map.getZoom(); if (z < 8) return;
      list = [];
      DATA.z.forEach((zz, zi) => { const x = DATA.box[zz.g]; if (x[0] < b.getNorth() && x[2] > b.getSouth() && x[1] < b.getEast() && x[3] > b.getWest()) list.push({ zi, z: zz }); });
    }
    // un seul contour par géométrie (les tranches d'une même zone se superposent) : celle à ton altitude d'abord
    const byG = new Map();
    for (const x of list) {
      if (x.z.t === 'FIR') continue;
      const o = byG.get(x.z.g);
      if (!o || (x.inAlt && !o.inAlt) || (!!x.inAlt === !!o.inAlt && x.z.lo.v < o.z.lo.v && x.z.lo.ref === o.z.lo.ref)) byG.set(x.z.g, x);
    }
    const onSia = map.getContainer().classList.contains('on-sia');
    for (const x of byG.values()) {
      const z = x.z, c = ZSTYLE[z.t] || '#555';
      const strong = z.t === 'P' || z.t === 'R' || z.t === 'D' || z.t === 'TRA';
      // pas de voile coloré : la carte SIA dessine déjà les zones. Seules celles à ton altitude sont soulignées.
      const hot = x.inAlt && (strong || needsClr(z));
      const pl = L.polygon(DATA.polys[z.g], { color: c, weight: hot ? 3 : x.inAlt ? 2 : onSia ? 1 : 1.3, opacity: hot ? .95 : x.inAlt ? .75 : onSia ? .35 : .6, fillColor: c, fillOpacity: hot ? .07 : 0, dashArray: hot ? null : (z.t === 'SIV' || z.t === 'RMZ' || !x.inAlt ? '5 5' : null), className: 'zpoly' });
      pl.bindPopup(() => popupHtml(x.zi, x.d !== undefined ? x : null), { maxWidth: 340 });
      pl.bindTooltip(zname(z) + ' · ' + hTxt(z.lo) + ' / ' + hTxt(z.hi), { sticky: true, className: 'ztip' });
      layer.addLayer(pl);
    }
  }


  // ---------- styles du bloc « Espaces aériens sur la route » : compact, repliable, le log garde la place ----------
  (function () {
    const st = document.createElement('style');
    st.textContent = `
.log-zones { flex: 0 1 auto; max-height: 42%; overflow-y: auto; border-top: 1px solid var(--line); padding: 0 12px; }
.log-zones:empty { display: none; }
.legs { min-height: 40%; }
.zwrap > summary { display: flex; align-items: center; gap: 8px; cursor: pointer; position: sticky; top: 0; background: var(--surf); padding: 8px 0; z-index: 1; }
.zwrap > summary::marker, .zleg > summary::marker { content: ''; }
.log-zones h3 { font: 700 16px var(--cond); margin: 0; }
.zbadge { margin-left: auto; font: 700 12px var(--cond); padding: 2px 8px; border-radius: 999px; background: color-mix(in srgb, var(--go) 20%, transparent); color: var(--go); }
.zbadge.ko { background: color-mix(in srgb, var(--nogo) 20%, transparent); color: var(--nogo); }
.zleg { padding: 6px 8px; margin-bottom: 6px; }
.zleg-h { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: flex-start; gap: 2px 6px; font-size: 14px; cursor: pointer; color: var(--ink); } .zleg-h .zmax { margin-left: auto; }
.zleg-h .zwarn, .zleg-h .zok { flex-basis: 100%; margin: 0; } .zok { font-size: 12.5px; color: var(--muted); }
.zbody .note { padding: 0 0 10px; }
.zgrip { flex: none; height: 16px; display: flex; align-items: center; justify-content: center; gap: 6px; cursor: ns-resize; touch-action: none; border-top: 1px solid var(--line); background: var(--surf2); user-select: none; }
.zgrip::before { content: ''; width: 44px; height: 4px; border-radius: 4px; background: var(--muted); opacity: .6; }
.zgrip:hover::before, .zgrip.drag::before { background: var(--acc); opacity: 1; }
.log-zones.sized { max-height: none; flex: none; }
.zsize { display: inline-flex; gap: 2px; } .zsize button { border: 1px solid var(--line); background: var(--surf2); color: var(--ink); border-radius: 6px; font: 700 12px var(--cond); padding: 2px 7px; cursor: pointer; } .zsize button.on { border-color: var(--acc); color: var(--acc); }`;
    (document.head || document.documentElement).appendChild(st);
  })();

  // ---------- taille du bloc réglable : poignée à glisser entre le log et les espaces, ou boutons S / M / L ----------
  const ZH = 'kf.zh';
  function applyHeight(box, h) {
    const log = document.getElementById('log'); if (!box || !log) return;
    if (!h) { box.classList.remove('sized'); box.style.height = ''; return; }
    const max = Math.max(120, log.clientHeight - 160);
    box.classList.add('sized'); box.style.height = Math.max(48, Math.min(max, h)) + 'px';
  }
  function setupGrip() {
    const box = document.getElementById('log-zones'); if (!box || document.getElementById('zgrip')) return;
    const g = document.createElement('div'); g.id = 'zgrip'; g.className = 'zgrip'; g.title = 'Glisse pour agrandir ou réduire les espaces aériens';
    box.before(g);
    let h0 = 0; try { h0 = +localStorage.getItem(ZH) || 0; } catch (e) { /* */ }
    applyHeight(box, h0);
    let y0 = 0, hStart = 0;
    const move = e => { applyHeight(box, hStart + (y0 - e.clientY)); };
    const up = () => { g.classList.remove('drag'); document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); try { localStorage.setItem(ZH, String(box.getBoundingClientRect().height | 0)); } catch (e) { /* */ } const w = box.querySelector('.zwrap'); if (w && !w.open) w.open = true; };
    g.addEventListener('pointerdown', e => { e.preventDefault(); y0 = e.clientY; hStart = box.getBoundingClientRect().height; g.classList.add('drag'); document.addEventListener('pointermove', move); document.addEventListener('pointerup', up); });
    g.addEventListener('dblclick', () => { try { localStorage.removeItem(ZH); } catch (e) { /* */ } applyHeight(box, 0); });
    window.addEventListener('resize', () => { let h = 0; try { h = +localStorage.getItem(ZH) || 0; } catch (e) { /* */ } applyHeight(box, h); });
  }
  function sizePreset(k) {
    const box = document.getElementById('log-zones'), log = document.getElementById('log'); if (!box || !log) return;
    const H = log.clientHeight, h = k === 's' ? 150 : k === 'm' ? Math.round(H * 0.4) : Math.round(H - 170);
    try { localStorage.setItem(ZH, String(h)); } catch (e) { /* */ }
    applyHeight(box, h);
    const w = box.querySelector('.zwrap'); if (w) w.open = true;
  }

  // ---------- rendu du log : zones et altitude max par branche ----------
  function renderLog() {
    const box = document.getElementById('log-zones'); if (!box) return;
    if (!DATA) { box.innerHTML = ''; return; }
    const ana = analyse();
    if (!ana || !ana.legs.length) { box.innerHTML = ''; return; }
    // état des volets ouverts, gardé entre deux rendus
    const was = new Set([...box.querySelectorAll('details.zleg[open]')].map(d => d.dataset.k));
    let wrapOpen = false; try { wrapOpen = localStorage.getItem('kf.zopen') === '1'; } catch (e) { /* */ }
    let nKo = 0;
    const legs = ana.legs.map(l => {
      const nm = p => esc(p.icao || p.name);
      const crossed = l.zones.filter(x => x.crossed && x.z.t !== 'SIV' && x.z.t !== 'FIR' && x.lo <= l.alt + 2000);
      const above = l.zones.filter(x => x.crossed && x.z.t !== 'SIV' && x.z.t !== 'FIR' && x.lo > l.alt + 2000).length;
      const near = l.zones.filter(x => !x.crossed && x.d <= 1 && /^(P|R|D|CTR|TRA|Pje)$/.test(x.z.t));
      const conflict = crossed.filter(x => x.inAlt && (needsClr(x.z) || /^(R|D|TRA|Pje)$/.test(x.z.t)));
      if (conflict.length) nKo++;
      const chip = x => `<button class="zchip z-${esc(x.z.t)} ${x.inAlt ? 'alt' : ''}" data-zi="${x.zi}" title="${esc(TYPE_TXT[x.z.t] || '')}">${esc(zname(x.z))}<small>${esc(hTxt(x.z.lo))}–${esc(hTxt(x.z.hi))}${x.crossed ? '' : ' · ' + x.d.toFixed(1).replace('.', ',') + ' NM'}</small></button>`;
      const k = (l.a.icao || l.a.name) + '>' + (l.b.icao || l.b.name);
      const max = l.sfc.length ? 'Clairance dès le sol (' + esc(zname(l.sfc[0])) + ')' : l.maxAlt ? 'Max sans clairance : <b>' + (Math.floor(l.maxAlt / 100) * 100 - 100).toLocaleString('fr-FR') + ' ft</b>' : 'Pas d’espace contrôlé bas';
      return `<details class="zleg ${conflict.length ? 'ko' : ''}" data-k="${esc(k)}" ${was.has(k) ? 'open' : ''}><summary class="zleg-h"><b>${nm(l.a)} → ${nm(l.b)}</b>
        <span class="zmax">${max}</span>
        ${conflict.length ? `<span class="zwarn">⚠ À ${l.alt} ft : ${conflict.length} espace${conflict.length > 1 ? 's' : ''} à clairance ou à activité</span>` : `<span class="zok">${crossed.length + near.length} espace${crossed.length + near.length > 1 ? 's' : ''} sur la branche</span>`}</summary>
        ${conflict.length ? `<p class="zwarn">Tu entres dans ${conflict.map(x => esc(zname(x.z))).join(', ')}</p>` : ''}
        <div class="zchips">${crossed.map(chip).join('')}${near.map(chip).join('')}</div>${above ? `<small>+ ${above} espace(s) plus haut (plancher > ${(l.alt + 2000).toLocaleString('fr-FR')} ft)</small>` : ''}</details>`;
    }).join('');
    setupGrip();
    box.innerHTML = `<details class="zwrap" ${wrapOpen ? 'open' : ''}><summary><h3>Espaces aériens</h3>${nKo ? `<span class="zbadge ko">⚠ ${nKo} branche${nKo > 1 ? 's' : ''}</span>` : '<span class="zbadge">OK</span>'}<span class="zsize" title="Taille du bloc">${[['s', 'S'], ['m', 'M'], ['l', 'L']].map(([k, l]) => `<button type="button" data-zs="${k}">${l}</button>`).join('')}</span></summary>
      <div class="zbody">${legs}<p class="note">Touche une branche pour voir ses espaces. Glisse la barre au-dessus du bloc (ou S / M / L) pour régler sa taille, double-clic pour revenir à l’automatique. Zones : export XML SIA (AIRAC ${esc(DATA.eff || '')}). Plancher en FL converti à 100 ft par niveau. Vérifie activité et NOTAM.</p></div></details>`;
    box.querySelector('.zwrap').addEventListener('toggle', e => { try { localStorage.setItem('kf.zopen', e.target.open ? '1' : '0'); } catch (er) { /* */ } });
  }
  document.addEventListener('click', e => {
    const zs = e.target.closest('[data-zs]'); if (zs) { e.preventDefault(); sizePreset(zs.dataset.zs); return; }
    const b = e.target.closest('.zchip'); if (!b || !DATA) return;
    const app = A(), zi = +b.dataset.zi, z = DATA.z[zi];
    const ana = analyse(); let ctx = null;
    ana && ana.legs.forEach(l => l.zones.forEach(x => { if (x.zi === zi && (!ctx || x.d < ctx.d)) ctx = x; }));
    const poly = L.polygon(DATA.polys[z.g]);
    app.map.fitBounds(poly.getBounds().pad(0.2), { maxZoom: 11 });
    L.popup({ maxWidth: 340 }).setLatLng(poly.getBounds().getCenter()).setContent(popupHtml(zi, ctx)).openOn(app.map);
  });

  // ---------- coupe verticale ----------
  function section() {
    const box = document.getElementById('xsec-map'); if (!box || box.hidden) return;
    const ana = analyse();
    if (!DATA || !ana || !ana.legs.length) { box.innerHTML = '<p class="muted">Trace une route pour voir la coupe verticale des espaces aériens.</p>'; return; }
    const W = 1000, H = 230, pl = 46, pr = 10, pt = 22, pb = 26;
    const D = ana.legs.reduce((s, l) => s + l.len, 0) || 1;
    const maxAlt = Math.max(...ana.legs.map(l => l.alt));
    const top = Math.min(12000, Math.max(5000, Math.ceil((maxAlt + 2500) / 1000) * 1000));
    const X = d => pl + d / D * (W - pl - pr), Y = h => H - pb - Math.max(0, Math.min(h, top)) / top * (H - pt - pb);
    let g = '';
    for (let h = 0; h <= top; h += top > 6000 ? 2000 : 1000) g += `<line x1="${pl}" x2="${W - pr}" y1="${Y(h)}" y2="${Y(h)}" class="grid"/><text x="${pl - 5}" y="${Y(h) + 4}" class="ax" text-anchor="end">${h ? h / 1000 + 'k' : '0'}</text>`;
    let d0 = 0;
    const seen = [], boxes = [];
    ana.legs.forEach(l => {
      l.zones.filter(x => x.crossed && x.z.t !== 'FIR' && x.z.t !== 'SIV' && x.lo < top).sort((p, q) => q.lo - p.lo).forEach(x => {
        const c = ZSTYLE[x.z.t] || '#555', x0 = X(d0 + x.from), x1 = X(d0 + Math.min(l.len, x.to + 0.25));
        const y0 = Y(Math.min(x.hi, top)), y1 = Y(x.lo);
        g += `<rect x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${Math.max(2, x1 - x0).toFixed(1)}" height="${Math.max(1, y1 - y0).toFixed(1)}" fill="${c}" fill-opacity="${x.inAlt ? .32 : .14}" stroke="${c}" stroke-width="${x.inAlt ? 2 : 1}"><title>${esc(zname(x.z))} ${esc(hTxt(x.z.lo))}–${esc(hTxt(x.z.hi))}</title></rect>`;
        const lx = x0 + 4, ly = y1 - 4, lw = zname(x.z).length * 6.5;
        if (x1 - x0 > lw && y1 - y0 > 14 && !seen.includes(x.zi) && !boxes.some(b => lx < b[0] + b[2] && lx + lw > b[0] && Math.abs(ly - b[1]) < 14)) {
          seen.push(x.zi); boxes.push([lx, ly, lw]);
          g += `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" class="xz-l" fill="${c}">${esc(zname(x.z))}</text>`;
        }
      });
      g += `<line x1="${X(d0)}" x2="${X(d0 + l.len)}" y1="${Y(l.alt)}" y2="${Y(l.alt)}" class="xz-alt"/>`;
      g += `<line x1="${X(d0)}" x2="${X(d0)}" y1="${pt - 4}" y2="${H - pb}" class="xs-wp"/><text x="${X(d0) + 3}" y="${pt - 8}" class="xs-wpl">${esc(l.a.icao || l.a.name)}</text>`;
      if (l.maxAlt) g += `<line x1="${X(d0)}" x2="${X(d0 + l.len)}" y1="${Y(l.maxAlt)}" y2="${Y(l.maxAlt)}" class="xz-max"/>`;
      d0 += l.len;
    });
    const last = ana.legs[ana.legs.length - 1].b;
    g += `<line x1="${X(D)}" x2="${X(D)}" y1="${pt - 4}" y2="${H - pb}" class="xs-wp"/><text x="${X(D) - 3}" y="${pt - 8}" class="xs-wpl" text-anchor="end">${esc(last.icao || last.name)}</text>`;
    for (let d = 0; d <= D; d += D > 60 ? 20 : 10) g += `<text x="${X(d)}" y="${H - 8}" class="ax" text-anchor="middle">${d}</text>`;
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="xz" role="img" aria-label="Coupe verticale des espaces aériens">${g}</svg>
      <div class="xz-k"><span class="k k-alt">ton altitude</span><span class="k k-max">max sans clairance</span><span class="muted">rectangles : espaces traversés (plus foncé = à ton altitude)</span><button class="btn sm ghost" id="xsec-close">Fermer</button></div>`;
  }
  document.addEventListener('click', e => {
    if (e.target.id === 'btn-xsec') { const b = document.getElementById('xsec-map'); b.hidden = !b.hidden; e.target.classList.toggle('on', !b.hidden); section(); setTimeout(() => A().map.invalidateSize(), 50); }
    if (e.target.id === 'xsec-close') { document.getElementById('xsec-map').hidden = true; document.getElementById('btn-xsec').classList.remove('on'); setTimeout(() => A().map.invalidateSize(), 50); }
  });
  document.addEventListener('change', e => {
    if (e.target.id === 'zones-mode') { mode = e.target.value; try { localStorage.setItem('kf.zmode', mode); } catch (x) { /* */ } draw(); }
    if (e.target.id === 'map-layer') setTimeout(draw, 30);
  });

  function refresh() {
    if (!DATA) return;
    draw(); renderLog(); section();
  }
  function init() {
    try { mode = localStorage.getItem('kf.zmode') || 'route'; } catch (e) { /* */ }
    const sel = document.getElementById('zones-mode'); if (sel) sel.value = mode;
    document.addEventListener('kf:route', () => refresh());
    const app = A(); if (app && app.map) app.map.on('moveend', () => { if (mode === 'all') draw(); });
    load();
  }
  // zones traversées par la route (pour les NOTAM et le dossier)
  return { init, analyse, popupHtml, zname, hTxt, get data() { return DATA; }, get meta() { return META; }, refresh };
})();
window.KFZ = KFZ;
