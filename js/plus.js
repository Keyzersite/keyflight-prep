/* KeyFlight Prep — onglet Bilan et outils de préparation :
   bilan GO / NO GO, fréquences dans l'ordre du vol, messages radio préparés, altitudes conseillées,
   dégagement, carton de genou A5, préparation hors ligne, carnet de vol, partage d'une navigation.
   S'appuie sur window.KFAPP (app.js), KF (calc.js), KFZ (airspace.js), KFP (perf.js), KFN (notam.js), KFX (extras.js). */
'use strict';

const KFG = (function () {
  const A = () => window.KFAPP;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v, d) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : d; };
  const d3 = v => Number.isFinite(v) ? String(Math.round(((v % 360) + 360) % 360) || 360).padStart(3, '0') + '°' : '—';
  const hhmm = t => { if (!t) return '—'; const d = new Date(t); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') + 'Z'; };
  const loc = t => t ? new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '—';
  const f1 = v => Number.isFinite(v) ? v.toFixed(1).replace('.', ',') : '—';
  const mins = m => !Number.isFinite(m) ? '—' : m >= 60 ? Math.floor(m / 60) + 'h' + String(Math.round(m % 60)).padStart(2, '0') : Math.round(m) + ' min';
  const rad = d => d * Math.PI / 180;
  const nm = p => p.icao || p.name;

  // ---------- données complémentaires ----------
  let FQ = null, VFR = null;
  const ready = Promise.all([
    fetch('data/frequences.json').then(r => r.ok ? r.json() : {}).catch(() => ({})).then(j => { FQ = j; }),
    fetch('data/vfr.json').then(r => r.ok ? r.json() : []).catch(() => []).then(j => { VFR = j; })
  ]);

  // ---------- géométrie ----------
  function inPoly(y, x, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [yi, xi] = poly[i], [yj, xj] = poly[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
  const ftOf = (h, top) => !h ? 0 : h.ref === 'SFC' ? 0 : h.ref === 'FL' ? h.v * 100 : h.ref === 'ASFC' ? h.v + (top ? 1500 : 0) : h.v;
  const DIRS = ['au nord', 'au nord-est', 'à l’est', 'au sud-est', 'au sud', 'au sud-ouest', 'à l’ouest', 'au nord-ouest'];
  const cleanName = n => String(n || '').replace(/\s+(airfield|airport|aerodrome|aérodrome|air base|ulm)$/i, '').replace(/\s+airport$/i, '');
  function where(p) {
    const app = A(); let best = null;
    for (const a of app.AD.list) { const d = KF.leg(p, { lat: a.la, lon: a.lo }).dist; if (d < 20 && (!best || d < best.d)) best = { a, d }; }
    if (!best) return `à ${p.lat.toFixed(2)}N ${p.lon.toFixed(2)}E`;
    const name = cleanName(best.a.n).split(/[-–]/)[0].trim() || best.a.i;
    if (best.d < 1.5) return 'à la verticale de ' + name;
    const br = KF.leg({ lat: best.a.la, lon: best.a.lo }, p).rv;
    return `à ${Math.round(best.d)} NM ${DIRS[Math.round(br / 45) % 8]} de ${name}`;
  }
  function vfrNear(p, max) {
    if (!VFR) return null; let best = null;
    for (const v of VFR) { const d = KF.leg(p, { lat: v[1], lon: v[2] }).dist; if (d <= (max || 2) && (!best || d < best.d)) best = { v, d }; }
    return best;
  }

  // ---------- route échantillonnée ----------
  function samples(step) {
    const app = A(), S = app.S, p = app.params(), res = KF.computeLog(S.pts, p);
    const out = []; let d0 = 0;
    res.legs.forEach((lg, i) => {
      const n = Math.max(1, Math.ceil(lg.dist / (step || 0.5)));
      const alt = num(S.pts[i + 1].alt, num(S.p.alt, 2500));
      const t0 = p.dep ? p.dep.getTime() + ((lg.cumT || 0) - (Number.isFinite(lg.t) ? lg.t : 0)) * 6e4 : null;
      for (let k = i ? 1 : 0; k <= n; k++) {
        const f = k / n;
        out.push({ leg: i, d: d0 + lg.dist * f, lat: lg.from.lat + (lg.to.lat - lg.from.lat) * f, lon: lg.from.lon + (lg.to.lon - lg.from.lon) * f, alt, t: t0 !== null && Number.isFinite(lg.t) ? t0 + lg.t * f * 6e4 : null });
      }
      d0 += lg.dist;
    });
    return { out, res, total: d0 };
  }

  // ---------- 2. service radio en un point ----------
  const sivFreq = z => { const m = String(z.act || '').match(/([A-Z][A-Z' ]+?)\s*(\d{3}\.\d{2,3})/); return m ? [m[1].trim().replace(/\bINFO\b/, 'Info'), m[2]] : null; };
  const KEEP = new Set(['SIV', 'ATIS', 'VDF', 'CTR', 'TMA', 'FIS']);
  const pretty = s => String(s).replace(/^(APP|TWR|AFIS|FIS|ACS|A\/A)\s+/, '').replace(/[A-ZÀ-Ý][A-ZÀ-Ý'-]+/g, w => KEEP.has(w) ? w : w[0] + w.slice(1).toLowerCase());
  function serviceAt(lat, lon, alt) {
    const Z = window.KFZ && KFZ.data; if (!Z) return null;
    let best = null;
    Z.z.forEach(z => {
      const bx = Z.box[z.g]; if (!bx || lat < bx[0] || lat > bx[2] || lon < bx[1] || lon > bx[3]) return;
      const lo = ftOf(z.lo, false), hi = ftOf(z.hi, true);
      if (alt < lo - 100 || alt > hi + 100) return;
      if (!inPoly(lat, lon, Z.polys[z.g])) return;
      let rank = 0, f = null, kind = '';
      if ((z.t === 'CTR' || z.t === 'TMA' || z.t === 'CTA') && /[CD]/.test(z.cl || '') && z.fr) {
        const pick = z.fr.find(x => /^(TWR|APP)/.test(x[0])) || z.fr[0];
        if (pick && /^(TWR|APP)/.test(pick[0])) { rank = z.t === 'CTR' ? 5 : 4; f = pick; kind = /^TWR/.test(pick[0]) ? 'TWR' : 'APP'; }
      } else if (z.t === 'SIV') { const s = sivFreq(z); if (s) { rank = 2; f = [s[0], s[1]]; kind = 'FIS'; } }
      else if (z.t === 'FIR' && z.fr) { const pick = z.fr.find(x => /^FIS/.test(x[0])); if (pick) { rank = 1; f = pick; kind = 'FIS'; } }
      if (rank && (!best || rank > best.rank)) best = { rank, name: f[0], f: f[1], kind, z };
    });
    return best;
  }
  function adService(icao) {
    const app = A(), list = (FQ && FQ[icao]) || [];
    const pick = list.find(x => /^TWR/.test(x[0])) || list.find(x => /^AFIS/.test(x[0])) || list.find(x => /^A\/A/.test(x[0]));
    const atis = list.find(x => /^ATIS/.test(x[0]));
    if (pick) return { name: pick[0], f: pick[1], kind: /^TWR/.test(pick[0]) ? 'TWR' : /^AFIS/.test(pick[0]) ? 'AFIS' : 'AA', atis };
    const a = app.AD.byId[icao];
    // tour rattachée à la CTR du terrain (cas de Beauvais, par exemple)
    if (a) { const sv = serviceAt(a.la, a.lo, (a.e || 0) + 300); if (sv && sv.kind === 'TWR') return { name: sv.name, f: sv.f, kind: 'TWR', atis }; }
    const of = a && (a.f || []).find(x => /TWR|AFIS|CTAF|A\/A|INFO|RDO/i.test(x.t));
    if (of) return { name: of.t + ' ' + cleanName(a.n), f: of.f, kind: /TWR/i.test(of.t) ? 'TWR' : /AFIS|INFO/i.test(of.t) ? 'AFIS' : 'AA', atis };
    return { name: 'Auto-information ' + icao, f: '123.500', kind: 'AA', atis, guess: true };
  }
  function freqPlan() {
    const app = A(), S = app.S; if (S.pts.length < 2 || !window.KFZ || !KFZ.data) return null;
    const { out, res, total } = samples(0.5);
    const dep = S.pts[0], arr = S.pts[S.pts.length - 1];
    const segs = [];
    const push = (svc, s, role) => {
      const key = svc.name + svc.f;
      const last = segs[segs.length - 1];
      if (last && last.key === key) { last.d1 = s.d; return; }
      segs.push({ key, name: svc.name, f: svc.f, kind: svc.kind, atis: svc.atis, role, d0: s.d, d1: s.d, lat: s.lat, lon: s.lon, t: s.t, alt: s.alt, z: svc.z, guess: svc.guess });
    };
    const depR = Math.min(4, total / 3), arrR = Math.min(8, total / 3);
    for (const s of out) {
      if (dep.icao && s.d <= depR) { push(adService(dep.icao), s, 'dep'); continue; }
      if (arr.icao && s.d >= total - arrR) { push(adService(arr.icao), s, 'arr'); continue; }
      const sv = serviceAt(s.lat, s.lon, s.alt);
      if (sv) push(sv, s, 'enr');
      else push({ name: 'Paris Info (SIV)', f: '—', kind: 'FIS', guess: true }, s, 'enr');
    }
    // segments trop courts (< 1 NM) : fusion avec le précédent
    for (let i = segs.length - 2; i > 0; i--) if (segs[i].d1 - segs[i].d0 < 1 && segs[i].role === 'enr') { segs[i - 1].d1 = segs[i].d1; segs.splice(i, 1); }
    for (let i = segs.length - 1; i > 0; i--) if (segs[i].key === segs[i - 1].key) { segs[i - 1].d1 = segs[i].d1; segs.splice(i, 1); }
    segs.forEach(sg => { sg.where = where(sg); const v = vfrNear(sg, 2.5); if (v) sg.vrp = v.v; });
    return { segs, total, res };
  }

  // ---------- 3. messages radio ----------
  function messages(sg, plan, i) {
    const app = A(), S = app.S, ac = app.ac(), cs = ac.id, type = ac.type || 'avion';
    const dep = S.pts[0], arr = S.pts[S.pts.length - 1];
    const depN = cleanName(app.AD.byId[dep.icao] ? app.AD.byId[dep.icao].n : nm(dep)), arrN = cleanName(app.AD.byId[arr.icao] ? app.AD.byId[arr.icao].n : nm(arr));
    const call = pretty(sg.name.replace(/\s+\.$/, '')).trim();
    const alt = Math.round(sg.alt) + ' ft';
    const pos = sg.vrp ? `${sg.where} (point ${sg.vrp[0]})` : sg.where;
    const next = plan.segs[i + 1];
    const eArr = plan.res.legs.length && plan.res.legs[plan.res.legs.length - 1].eta;
    const m = [];
    if (sg.role === 'dep') {
      if (sg.kind === 'TWR') m.push(`${call}, ${cs}, bonjour, ${type} au parking, VFR à destination de ${arrN}, avec l’information ___ , pour rouler.`);
      else if (sg.kind === 'AFIS') m.push(`${call}, ${cs}, bonjour, ${type} au parking, VFR à destination de ${arrN}, pour rouler.`);
      else m.push(`${depN}, ${cs}, roule vers le point d’arrêt piste ___ .`, `${depN}, ${cs}, s’aligne et décolle piste ___ , départ vers ${nm(S.pts[1])}.`);
    } else if (sg.role === 'arr') {
      const est = eArr ? ` Estimons le terrain à ${hhmm(eArr)}.` : '';
      if (sg.atis) m.push(`Avant le contact : écoute l’ATIS ${sg.atis[1]} et note la lettre, la piste et le QNH.`);
      if (sg.kind === 'TWR') m.push(`${call}, ${cs}, bonjour.`, `${cs}, ${type}, en provenance de ${depN}, ${pos}, ${alt} au QNH ___ , avec l’information ___ , pour un complet.${est}`);
      else if (sg.kind === 'AFIS') m.push(`${call}, ${cs}, bonjour.`, `${cs}, ${type}, en provenance de ${depN}, ${pos}, ${alt} QNH ___ , pour une intégration et un complet.${est}`);
      else m.push(`${arrN}, ${cs}, ${type}, ${pos}, ${alt}, pour une verticale et une intégration, atterrissage piste ___ .`);
    } else if (sg.kind === 'APP' || sg.kind === 'TWR') {
      const zn = sg.z ? KFZ.zname(sg.z) : 'la zone';
      m.push(`${call}, ${cs}, bonjour.`, `${cs}, ${type}, VFR de ${depN} vers ${arrN}, ${pos}, ${alt} QNH ___ , transpondeur 7000, demandons le transit de la ${zn} à ${alt}.`);
    } else {
      m.push(`${call}, ${cs}, bonjour.`, `${cs}, ${type}, de ${depN} à destination de ${arrN}, ${pos}, ${alt} QNH ___ , transpondeur 7000, pour une information de vol.${eArr ? ` Estimons ${arrN} à ${hhmm(eArr)}.` : ''}`);
    }
    if (next && sg.role !== 'arr' && sg.kind !== 'AA') m.push(`${call}, ${cs}, quittons la fréquence pour ${pretty(next.name)} ${next.f}, au revoir.`);
    return m;
  }

  // ---------- 6. altitudes conseillées ----------
  let ALT = null, altBusy = null;
  async function elevations(pts) {
    const out = [];
    for (let i = 0; i < pts.length; i += 100) {
      const ch = pts.slice(i, i + 100);
      const u = 'https://api.open-meteo.com/v1/elevation?latitude=' + ch.map(p => p.lat.toFixed(4)).join(',') + '&longitude=' + ch.map(p => p.lon.toFixed(4)).join(',');
      const j = await fetch(u).then(r => r.json());
      (j.elevation || []).forEach(e => out.push(e * 3.28084));
    }
    return out;
  }
  async function altitudes() {
    const app = A(), S = app.S; if (S.pts.length < 2) return null;
    const sig = S.pts.map(p => p.lat.toFixed(3) + ',' + p.lon.toFixed(3)).join(';');
    if (ALT && ALT.sig === sig) return ALT;
    if (altBusy && altBusy.sig === sig) return altBusy.p;
    const p = (async () => {
      const { out, res } = samples(1);
      let el = []; try { el = await elevations(out); } catch (e) { el = []; }
      const obst = window.KFX && KFX.obstacles ? await KFX.obstacles() : [];
      const legs = res.legs.map((lg, i) => {
        const ss = out.map((s, k) => ({ s, e: el[k] })).filter(x => x.s.leg === i);
        const gnd = Math.max(0, ...ss.map(x => x.e).filter(Number.isFinite), lg.from.elev || 0, lg.to.elev || 0);
        let ob = null;
        const lat0 = (lg.from.lat + lg.to.lat) / 2, kx = Math.cos(rad(lat0)) * 60;
        const ax = lg.from.lon * kx, ay = lg.from.lat * 60, bx = lg.to.lon * kx, by = lg.to.lat * 60, dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9;
        for (const o of obst || []) {
          const px = o[1] * kx, py = o[0] * 60; if (Math.abs(py - (ay + by) / 2) > Math.abs(dy) / 2 + 2 || Math.abs(px - (ax + bx) / 2) > Math.abs(dx) / 2 + 2) continue;
          const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2)), d = Math.hypot(px - ax - t * dx, py - ay - t * dy);
          if (d <= 1 && (!ob || o[2] > ob[2])) ob = o;
        }
        return { i, lg, gnd: Math.round(gnd), ob };
      });
      ALT = { sig, legs }; altBusy = null; return ALT;
    })();
    altBusy = { sig, p };
    return p;
  }
  function suggest(L, ana) {
    const app = A(), S = app.S;
    const top = Math.max(L.gnd, L.ob ? L.ob[2] : 0);
    const legal = Math.ceil((top + 500) / 100) * 100, reco = Math.ceil((top + 1000) / 100) * 100;
    const al = ana && ana.legs[L.i];
    let ceil = null, by = '', own = '';
    if (al) {
      // la CTR du terrain de départ ou d'arrivée ne compte pas : on y entre avec la tour
      const pts = S.pts, ends = [L.i === 0 ? pts[0] : null, L.i === pts.length - 2 ? pts[pts.length - 1] : null].filter(p => p && p.icao);
      const Z = KFZ.data, isOwn = x => x.z.t === 'CTR' && ends.some(p => inPoly(p.lat, p.lon, Z.polys[x.z.g]));
      const nc = z => z.t === 'P' || ((z.t === 'CTR' || z.t === 'TMA' || z.t === 'CTA' || z.t === 'LTA') && /[ABCD]/.test(z.cl || 'D'));
      const gnd = Math.max(al.a.elev || 0, al.b.elev || 0);
      const cz = al.zones.filter(x => x.crossed && nc(x.z));
      const mine = cz.filter(isOwn); if (mine.length) own = KFZ.zname(mine[0].z);
      const other = cz.filter(x => !isOwn(x));
      const sfc = other.filter(x => x.lo <= gnd + 1), lim = other.filter(x => x.lo > gnd + 1).sort((a, b) => a.lo - b.lo)[0];
      if (sfc.length) { ceil = -1; by = KFZ.zname(sfc[0].z); }
      else if (lim) { ceil = Math.floor(lim.lo / 100) * 100 - 100; by = KFZ.zname(lim.z); }
    }
    const hi = ceil === null ? 5500 : ceil, pref = num(S.p.alt, 2500), rm = L.lg.rm;
    let alt = null, note = '', lvl = 'ok';
    if (ceil === -1) { lvl = 'ko'; note = 'Espace contrôlé dès le sol : clairance nécessaire ou contournement.'; }
    else if (hi < legal) { lvl = 'ko'; alt = hi; note = 'Impossible de respecter 500 ft au-dessus des obstacles sous le plafond : contourne ou demande une clairance.'; }
    else if (hi < reco) { lvl = 'warn'; alt = hi; note = 'Moins de 1 000 ft de marge au-dessus du relief et des obstacles : vérifie sur la carte (agglomérations : 1 000 ft obligatoires).'; }
    else {
      alt = Math.min(Math.max(pref, reco), hi);
      if (alt >= 3000) {
        // au-dessus de 3 000 ft : altitudes semi-circulaires VFR (route magnétique 000-179 : impair + 500, 180-359 : pair + 500)
        const opts = (rm < 180 ? [3500, 5500] : [4500, 6500]).filter(v => v >= reco && v <= hi);
        const below = Math.min(hi, 2900);
        if (opts.length) alt = opts.reduce((b, v) => Math.abs(v - alt) < Math.abs(b - alt) ? v : b, opts[0]);
        else if (below >= reco) alt = Math.floor(below / 100) * 100;
        else { lvl = 'warn'; note = 'Aucune altitude semi-circulaire possible sous le plafond : reste sous 3 000 ft si le relief le permet.'; }
      }
      alt = Math.round(alt / 100) * 100;
    }
    if (own) note = (note ? note + ' ' : '') + `Entrée dans la ${own} : contacte la tour avant la limite, elle peut imposer une altitude.`;
    return { legal, reco, ceil, by, alt, note, lvl, top };
  }

  // ---------- 7. dégagement ----------
  function altnInfo() {
    const app = A(), S = app.S; if (!S.altn || S.pts.length < 1) return null;
    const a = app.AD.byId[S.altn]; if (!a) return null;
    const arr = S.pts[S.pts.length - 1], to = { lat: a.la, lon: a.lo, name: a.n, icao: a.i, elev: a.e };
    const r = KF.computeLog([arr, to], app.params());
    const lg = r.legs[0]; if (!lg) return null;
    return { a, lg, fuel: lg.f, t: lg.t };
  }
  function setAltn(icao) {
    const app = A(), S = app.S;
    S.altn = icao || null;
    if (S.altn) {
      const info = altnInfo();
      if (info && Number.isFinite(info.t)) S.fuel.alt = Math.max(10, Math.ceil(info.t + 5));
      S.vacExtra = [...new Set([...(S.vacExtra || []), S.altn])];
    }
    app.save(); app.updateStatus(); drawAltn(); render();
  }
  let altnLayer = null;
  function drawAltn() {
    const app = A(); if (!app || !app.map) return;
    if (!altnLayer) altnLayer = L.layerGroup().addTo(app.map);
    altnLayer.clearLayers();
    const info = altnInfo(); if (!info) return;
    const arr = app.S.pts[app.S.pts.length - 1];
    L.polyline([[arr.lat, arr.lon], [info.a.la, info.a.lo]], { color: '#b86e00', weight: 3, dashArray: '8 8', opacity: .9 }).addTo(altnLayer)
      .bindTooltip(`Dégagement ${info.a.i} · ${d3(info.lg.cm)} · ${Math.round(info.lg.dist)} NM · ${Math.round(info.t)}′`, { sticky: true });
  }

  // ---------- 1. bilan ----------
  function checks() {
    const app = A(), S = app.S, out = [];
    const add = (lvl, k, title, txt, go) => out.push({ lvl, k, title, txt, go });
    const pts = S.pts;
    if (pts.length < 2) { add('ko', 'route', 'Route', 'Trace ta route dans l’onglet Carte.', '#carte'); return out; }
    const dep = pts[0], arr = pts[pts.length - 1];
    add(dep.icao && arr.icao ? 'ok' : 'warn', 'route', 'Route', `${nm(dep)} → ${nm(arr)} · ${pts.length - 2} point(s) tournant(s)` + (dep.icao && arr.icao ? '' : ' · départ ou arrivée qui n’est pas un aérodrome'), '#carte');
    // météo
    if (!S.wxAt) add('warn', 'wx', 'Météo', 'Pas encore chargée : ouvre l’onglet Météo.', '#meteo');
    else {
      const age = Math.round((Date.now() - S.wxAt) / 6e4), lvl = { good: 'ok', marginal: 'warn', poor: 'ko' }[S.wxCat] || 'warn';
      add(age > 90 && lvl === 'ok' ? 'warn' : lvl, 'wx', 'Météo', ({ ok: 'Rien de bloquant à l’heure de tes passages', warn: 'Points d’attention sur la route', ko: 'Conditions défavorables au VFR' }[lvl]) + ` · relevée il y a ${age < 60 ? age + ' min' : Math.round(age / 60) + ' h'}` + (age > 90 ? ' : actualise-la' : ''), '#meteo');
    }
    // avion, carburant
    try {
      const st = app.mbState(), fuelIssue = st.issues.filter(x => /Carburant/.test(x)), mcIssue = st.issues.filter(x => !/Carburant/.test(x));
      add(mcIssue.length ? 'ko' : 'ok', 'mc', 'Masse et centrage', mcIssue.length ? mcIssue.join(' · ') : `${Math.round(st.to.mass)} kg au décollage (max ${st.a.mtow}) · CG ${st.to.cg.toFixed(3)} m dans les limites`, '#avion');
      add(fuelIssue.length ? 'ko' : (st.fuelL - st.fp.need < 10 ? 'warn' : 'ok'), 'fuel', 'Carburant', fuelIssue.length ? fuelIssue[0] : `${Math.round(st.fuelL)} L embarqués pour ${Math.round(st.fp.need)} L nécessaires (réserve et dégagement compris) · marge ${Math.round(st.fuelL - st.fp.need)} L`, '#avion');
    } catch (e) { /* */ }
    // performances
    try { const ps = window.KFP ? KFP.status() : ''; add(ps === 'ok' ? 'ok' : ps === 'ko' ? 'ko' : 'warn', 'perf', 'Performances', ps === 'ok' ? 'Distances de décollage et d’atterrissage suffisantes' : ps === 'ko' ? 'Piste trop courte avec les marges' : ps === 'warn' ? 'Marge réduite, vent arrière ou vent de travers à vérifier' : 'Pas calculées (départ et arrivée doivent être des aérodromes)', '#perfs'); } catch (e) { /* */ }
    // NOTAM
    try {
      const n = window.KFN ? KFN.list.length : 0, ns = window.KFN ? KFN.status() : '';
      add(!n ? 'warn' : ns === 'warn' ? 'warn' : 'ok', 'notam', 'NOTAM', !n ? 'Aucun NOTAM chargé : colle-les depuis SOFIA dans l’onglet NOTAM.' : ns === 'warn' ? `${n} NOTAM, dont certains touchent ta route (zones, pistes, terrain)` : `${n} NOTAM chargés, rien de bloquant repéré`, '#notam');
    } catch (e) { /* */ }
    // espaces
    try {
      const ana = window.KFZ && KFZ.data ? KFZ.analyse() : null;
      if (ana) {
        const conf = []; ana.legs.forEach(l => l.zones.forEach(x => { if (x.crossed && x.inAlt && /^(P|R|TRA|D)$/.test(x.z.t)) conf.push(KFZ.zname(x.z)); }));
        const clr = ana.legs.filter(l => l.sfc.length || (l.maxAlt && l.alt > Math.floor(l.maxAlt / 100) * 100 - 100)).length;
        add(conf.length ? 'warn' : clr ? 'warn' : 'ok', 'zones', 'Espaces aériens', conf.length ? 'À ton altitude, tu traverses ' + [...new Set(conf)].join(', ') + ' : vérifie leur activité' : clr ? `${clr} branche(s) au-dessus du plafond sans clairance : clairance de transit ou altitude à revoir` : 'Pas d’espace à clairance ni de zone réglementée à ton altitude', '#carte');
        const m = KFZ.meta;
        if (m && m.eff) { const eff = Date.parse(m.eff + 'T00:00:00'), end = Date.parse(m.end + 'T00:00:00'); if (Date.now() >= end) add('ko', 'sia', 'Données SIA', 'Cycle AIRAC périmé : dépose le nouvel export du SIA', '#carte'); else if (Date.now() < eff) add('warn', 'sia', 'Données SIA', 'Le cycle chargé n’entre en vigueur que le ' + new Date(eff).toLocaleDateString('fr-FR') + ' : vérifie l’AIP en vigueur', '#carte'); }
      }
    } catch (e) { /* */ }
    // nuit
    try {
      const p = app.params(), res = KF.computeLog(pts, p);
      if (p.dep) {
        const a = app.AD.byId[arr.icao] || null, d = app.AD.byId[dep.icao] || null;
        const tA = res.legs.length ? res.legs[res.legs.length - 1].eta : null;
        const night = (ad, t) => { if (!ad || !t) return false; const s = KF.sun(ad.la, ad.lo, t); return s.nightStart && (t > s.nightStart || t < s.nightEnd); };
        const nd = night(d, p.dep), na = night(a, tA);
        const sA = a && tA ? KF.sun(a.la, a.lo, tA) : null;
        add(nd || na ? 'ko' : (sA && sA.nightStart && tA && sA.nightStart - tA < 30 * 6e4 ? 'warn' : 'ok'), 'night', 'Jour / nuit', nd || na ? 'Départ ou arrivée de nuit aéronautique' : `Arrivée ${hhmm(tA)}, nuit aéronautique à ${sA && sA.nightStart ? hhmm(sA.nightStart) : '—'}`, '#meteo');
      }
    } catch (e) { /* */ }
    // dégagement
    add(S.altn ? 'ok' : 'warn', 'altn', 'Dégagement', S.altn ? `${S.altn} prévu, carburant de dégagement mis à jour` : 'Aucun terrain de dégagement choisi (plus bas sur cette page)', '#bilan-altn');
    return out;
  }
  const MANUAL = [
    ['sofia', 'NOTAM et SUP AIP officiels consultés sur SOFIA Briefing'],
    ['vac', 'Cartes VAC du départ, de l’arrivée et du dégagement lues'],
    ['wxoff', 'Météo officielle vue (Aeroweb : TEMSI, WINTEM, TAF)'],
    ['zones', 'Activité des zones R / TRA vérifiée (SIV, NOTAM, AZBA)'],
    ['docs', 'Papiers de l’avion et du pilote à bord (licence ou carnet élève, médical)'],
    ['fuelv', 'Carburant vérifié visuellement avant le vol'],
    ['plan', 'Plan de vol déposé si nécessaire, heure de retour donnée à quelqu’un']
  ];

  let lastAna = null;
  async function render() {
    const box = document.getElementById('bilan'); if (!box || document.getElementById('view-bilan').hidden) return;
    const app = A(), S = app.S; await ready;
    S.chk ||= {};
    const items = checks(), ko = items.some(x => x.lvl === 'ko'), warn = items.some(x => x.lvl === 'warn');
    const done = MANUAL.filter(m => S.chk[m[0]]).length;
    const lvl = ko ? 'nogo' : warn || done < MANUAL.length ? 'warn' : 'go';
    const icon = { ok: '✓', warn: '!', ko: '✕' };
    const plan = freqPlan();
    const ana = window.KFZ && KFZ.data ? KFZ.analyse() : null; lastAna = ana;
    const info = altnInfo();
    // terrains proposés pour le dégagement : les plus proches de l'arrivée, avec une piste
    let altnChips = '';
    if (S.pts.length > 1) {
      const arr = S.pts[S.pts.length - 1];
      const near = app.AD.list.filter(a => a.i !== arr.icao && (a.r || []).some(r => r.L >= 600)).map(a => ({ a, d: KF.leg(arr, { lat: a.la, lon: a.lo }).dist })).sort((x, y) => x.d - y.d).slice(0, 5);
      altnChips = near.map(x => `<button class="btn sm ${S.altn === x.a.i ? 'primary' : ''}" data-altn="${esc(x.a.i)}">${esc(x.a.i)} <small>${esc(cleanName(x.a.n))} · ${Math.round(x.d)} NM</small></button>`).join('');
    }
    box.innerHTML = `
      <div class="vd ${lvl}"><b>${{ go: 'GO', warn: 'ATTENTION', nogo: 'NO GO' }[lvl]}</b><div><strong>${lvl === 'go' ? 'Tout est vert : bon vol' : lvl === 'nogo' ? 'Au moins un point bloque le vol' : 'Points à vérifier avant de partir'}</strong>
        <small>Synthèse de tous les onglets. Le dernier mot reste au commandant de bord. ${MANUAL.length - done ? (MANUAL.length - done) + ' vérification(s) manuelle(s) à cocher.' : ''}</small></div></div>
      <div class="row-actions kg-tools"><button class="btn" data-kg="knee">🖨 Carton de genou (A5)</button><button class="btn" data-kg="offline">⬇ Préparer hors ligne</button><button class="btn" data-kg="share">🔗 Partager la nav</button><button class="btn ghost" data-kg="logbook">📒 Carnet de vol</button></div>
      <div id="kg-offline"></div>
      <div class="kg-grid">
        <section class="panel"><h3>Bilan automatique</h3><ul class="kg-list">${items.map(x => `<li class="kg-${x.lvl}"><i>${icon[x.lvl]}</i><div><b>${esc(x.title)}</b><span>${esc(x.txt)}</span></div>${x.go ? `<a class="btn sm ghost" href="${x.go}">Voir</a>` : ''}</li>`).join('')}</ul></section>
        <section class="panel"><h3>À vérifier toi-même <small class="small">${done}/${MANUAL.length}</small></h3><div class="kg-chk">${MANUAL.map(m => `<label class="${S.chk[m[0]] ? 'on' : ''}"><input type="checkbox" data-chk="${m[0]}" ${S.chk[m[0]] ? 'checked' : ''}> ${esc(m[1])}</label>`).join('')}</div>
          <button class="btn sm ghost" data-kg="unchk">Tout décocher</button></section>
      </div>
      <section class="panel" id="bilan-freq"><h3>Fréquences dans l’ordre du vol</h3>${plan ? freqHtml(plan) : '<p class="muted">Trace ta route : les fréquences à contacter apparaîtront ici, dans l’ordre.</p>'}</section>
      <section class="panel" id="bilan-alt"><h3>Altitudes conseillées par branche</h3><div id="kg-alt"><p class="muted">${S.pts.length > 1 ? 'Calcul du relief et des obstacles…' : 'Trace ta route d’abord.'}</p></div></section>
      <section class="panel" id="bilan-altn"><h3>Dégagement</h3>
        <div class="row-actions">${altnChips}<input id="kg-altn" class="txt" maxlength="4" placeholder="Autre terrain (code OACI)" style="max-width:220px">${S.altn ? '<button class="btn sm danger" data-altn="">Retirer</button>' : ''}</div>
        ${info ? `<div class="kg-altn"><div><small>Terrain</small><b>${esc(info.a.i)}</b><em>${esc(cleanName(info.a.n))} · ${info.a.e} ft</em></div><div><small>Cap magnétique</small><b>${d3(info.lg.cm)}</b><em>route ${d3(info.lg.rm)}</em></div><div><small>Distance</small><b>${f1(info.lg.dist)} NM</b><em>depuis ${esc(nm(S.pts[S.pts.length - 1]))}</em></div><div><small>Temps</small><b>${mins(info.t)}</b><em>${f1(info.fuel)} L</em></div><div><small>Fréquence</small><b>${esc(adService(info.a.i).f)}</b><em>${esc(pretty(adService(info.a.i).name))}</em></div></div>
          <p class="muted small">Le carburant de dégagement (onglet Avion) est passé à ${S.fuel.alt} min, la VAC de ${esc(info.a.i)} est ajoutée au dossier, et la branche apparaît en pointillés orange sur la carte.</p>` : '<p class="muted small">Choisis un terrain : le cap, la distance, le temps et le carburant de dégagement sont calculés, et sa VAC rejoint le dossier.</p>'}
      </section>`;
    document.getElementById('st-bilan') && (document.getElementById('st-bilan').className = 'dot ' + (lvl === 'go' ? 'ok' : lvl === 'nogo' ? 'ko' : 'warn'));
    // altitudes (asynchrone : relief Open-Meteo)
    if (S.pts.length > 1) altitudes().then(al => {
      const host = document.getElementById('kg-alt'); if (!host || !al) return;
      const rows = al.legs.map(L2 => ({ L: L2, s: suggest(L2, lastAna) }));
      host.innerHTML = `<div class="scroll"><table class="tbl kg-alt"><thead><tr><th>Branche</th><th>Relief max</th><th>Obstacle max</th><th>Plafond sans clairance</th><th>Mini légal / conseillé</th><th>Conseillée</th><th>Prévue</th><th></th></tr></thead><tbody>${rows.map(({ L: L2, s }) => {
        const cur = num(S.pts[L2.i + 1].alt, num(S.p.alt, 2500));
        return `<tr class="kg-r-${s.lvl}"><td><b>${esc(nm(L2.lg.from))} → ${esc(nm(L2.lg.to))}</b><br><small>Rm ${d3(L2.lg.rm)}</small></td><td>${L2.gnd} ft</td><td>${L2.ob ? Math.round(L2.ob[2]) + ' ft <small>' + esc(L2.ob[4] || '') + '</small>' : '—'}</td><td>${s.ceil === -1 ? 'dès le sol' : s.ceil === null ? 'aucun bas' : s.ceil + ' ft'}${s.by ? '<br><small>' + esc(s.by) + '</small>' : ''}</td><td>${s.legal} / ${s.reco} ft</td><td><b>${s.alt !== null ? s.alt + ' ft' : '—'}</b></td><td>${cur} ft</td><td>${s.alt !== null && s.alt !== cur ? `<button class="btn sm" data-setalt="${L2.i + 1}:${s.alt}">Appliquer</button>` : ''}</td></tr>${s.note ? `<tr class="kg-r-${s.lvl}"><td colspan="8" class="wrap"><small>${esc(s.note)}</small></td></tr>` : ''}`;
      }).join('')}</tbody></table></div>
        <div class="row-actions"><button class="btn sm" data-kg="altall">Appliquer à toutes les branches</button></div>
        <p class="muted small">Relief : modèle Open-Meteo le long de l’axe. Obstacles : base SIA à moins de 1 NM. Mini légal : 500 ft au-dessus de l’obstacle le plus haut (1 000 ft au-dessus des agglomérations). Conseillée : au moins 1 000 ft de marge, sous le plafond sans clairance (moins 100 ft), et au-dessus de 3 000 ft à une altitude semi-circulaire (route magnétique 000–179 : 3 500, 5 500 ft ; 180–359 : 4 500, 6 500 ft). Vérifie toujours sur la carte.</p>`;
      host.dataset.sugg = JSON.stringify(rows.filter(r => r.s.alt !== null).map(r => [r.L.i + 1, r.s.alt]));
    }).catch(() => { const host = document.getElementById('kg-alt'); if (host) host.innerHTML = '<p class="muted">Relief indisponible (pas de réseau ?).</p>'; });
  }
  function freqHtml(plan) {
    return `<ol class="kg-freq">${plan.segs.map((sg, i) => `<li class="kg-f-${sg.kind}">
        <div class="kg-fh"><b class="kg-fq">${esc(sg.f)}</b><div><strong>${esc(pretty(sg.name))}</strong><small>${sg.role === 'dep' ? 'Départ' : sg.role === 'arr' ? 'Arrivée' : `à partir du NM ${Math.round(sg.d0)}`}${sg.t ? ' · vers ' + hhmm(sg.t) : ''} · ${esc(sg.where)}${sg.vrp ? ' · point ' + esc(sg.vrp[0]) : ''}${sg.guess ? ' · <em>fréquence à vérifier sur la carte</em>' : ''}</small></div><span class="kg-kind">${{ TWR: 'Tour', APP: 'Approche', AFIS: 'AFIS', FIS: 'Info', AA: 'Auto-info' }[sg.kind] || ''}</span></div>
        ${sg.atis ? `<p class="small">ATIS ${esc(sg.atis[1])} à écouter avant.</p>` : ''}
        <details><summary>Messages radio préparés</summary><ol class="kg-msg">${messages(sg, plan, i).map(m => `<li>${esc(m)}</li>`).join('')}</ol></details></li>`).join('')}</ol>
      <p class="muted small">Calculé avec l’export SIA : tour ou approche quand tu traverses une CTR ou TMA de classe C ou D à ton altitude, sinon le SIV (Paris Info…). Les « ___ » sont à compléter en vol (QNH, ATIS, piste). Vérifie les fréquences sur la carte et les VAC.</p>`;
  }

  // ---------- 4. préparer hors ligne ----------
  async function offline() {
    const host = document.getElementById('kg-offline'); if (!host) return;
    const app = A(), S = app.S, ptsAll = S.pts.slice();
    if (S.altn && app.AD.byId[S.altn]) { const a = app.AD.byId[S.altn]; ptsAll.push({ lat: a.la, lon: a.lo }); }
    if (!ptsAll.length) { host.innerHTML = '<p class="nt-err">Trace ta route d’abord.</p>'; return; }
    const pad = 20 / 60; let s = 90, n = -90, w = 180, e = -180;
    ptsAll.forEach(p => { s = Math.min(s, p.lat); n = Math.max(n, p.lat); w = Math.min(w, p.lon); e = Math.max(e, p.lon); });
    s -= pad; n += pad; w -= pad * 1.5; e += pad * 1.5;
    const tx = (lon, z) => Math.floor((lon + 180) / 360 * 2 ** z), ty = (lat, z) => Math.floor((1 - Math.log(Math.tan(rad(lat)) + 1 / Math.cos(rad(lat))) / Math.PI) / 2 * 2 ** z);
    const urls = [];
    for (let z = 7; z <= 12; z++) for (let x = tx(w, z); x <= tx(e, z); x++) for (let y = ty(n, z); y <= ty(s, z); y++) urls.push(`tiles/sia-rp/${z}/${x}/${y}.webp`);
    ['data/aerodromes.json', 'data/espaces.json', 'data/pistes-sia.json', 'data/obstacles.json', 'data/frequences.json', 'data/vfr.json', 'data/sia-meta.json'].forEach(u => urls.push(u));
    let done = 0, ok = 0, bytes = 0;
    host.innerHTML = `<div class="kg-off"><b>Préparation hors ligne…</b><div class="bar ok"><i style="width:0%"></i></div><small id="kg-offt">0 / ${urls.length}</small></div>`;
    const bar = host.querySelector('i'), txt = host.querySelector('#kg-offt');
    let i = 0;
    const worker = async () => { while (i < urls.length) { const u = urls[i++]; try { const r = await fetch(u, { cache: 'reload' }); if (r.ok) { ok++; const b = await r.blob(); bytes += b.size; } } catch (err) { /* */ } done++; bar.style.width = (done / urls.length * 100).toFixed(1) + '%'; txt.textContent = `${done} / ${urls.length}`; } };
    await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
    const sw = 'serviceWorker' in navigator && navigator.serviceWorker.controller;
    host.innerHTML = `<div class="kg-off ok"><b>✓ Prêt pour le vol hors ligne</b><small>${ok} fichiers gardés sur cet appareil (${(bytes / 1048576).toFixed(1)} Mo) : carte SIA de ta route à tous les zooms (±20 NM), zones, terrains, obstacles.${sw ? '' : ' ⚠ Le mode hors ligne n’est pas actif dans ce navigateur : ouvre le site une deuxième fois puis relance.'} Les fonds IGN, la météo et le GPS relais demandent toujours le réseau. Hors de la carte SIA Région Parisienne, pas de carte hors ligne.</small></div>`;
  }

  // ---------- 5. carton de genou A5 ----------
  function kneeboard() {
    const app = A(), S = app.S, p = app.params(), res = KF.computeLog(S.pts, p), st = app.mbState();
    if (S.pts.length < 2) { app.toast('Trace ta route d’abord'); return; }
    const plan = freqPlan(), info = altnInfo(), ac = app.ac();
    const fqOf = i => { if (!plan) return ''; const d = res.legs.slice(0, i).reduce((s, l) => s + l.dist, 0) + res.legs[i].dist / 2; const sg = plan.segs.find(x => d >= x.d0 && d <= x.d1 + 0.01) || plan.segs[0]; return sg ? sg.f : ''; };
    let fuel = st.fuelL - st.fp.taxiL;
    const rows = res.legs.map((lg, i) => { fuel -= Number.isFinite(lg.f) ? lg.f : 0; return `<tr><td class="l"><b>${esc(nm(lg.to))}</b></td><td class="cm">${d3(lg.cm)}</td><td>${esc(S.pts[i + 1].alt || S.p.alt || 2500)}</td><td>${f1(lg.dist)}</td><td>${Math.round(lg.t)}′</td><td>${hhmm(lg.eta)}</td><td class="w"></td><td>${Math.round(fuel)}</td><td class="fq">${esc(fqOf(i))}</td></tr>`; }).join('');
    const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Carton de genou · ${esc(S.name || nm(S.pts[0]) + ' → ' + nm(S.pts[S.pts.length - 1]))}</title>
<style>@page{size:A5 portrait;margin:7mm}*{box-sizing:border-box}body{font:11pt/1.3 Arial,Helvetica,sans-serif;color:#000;margin:0}h1{font-size:15pt;margin:0 0 2mm}table{width:100%;border-collapse:collapse;margin:2mm 0}th,td{border:1px solid #000;padding:1.6mm 1.2mm;text-align:center;font-size:10.5pt}th{font-size:8.5pt;background:#eee}td.l{text-align:left}td.cm{font-weight:bold;font-size:12.5pt}td.w{min-width:15mm}td.fq{font-size:9pt}small{display:block;font-size:8pt;color:#333}.g{display:grid;grid-template-columns:repeat(4,1fr);gap:1.5mm;margin:2mm 0}.g div{border:1px solid #000;padding:1mm 1.5mm;min-height:11mm}.g b{display:block;font-size:7.5pt;text-transform:uppercase}.f{font-size:9.5pt;columns:2;column-gap:4mm;margin:1mm 0}.f div{break-inside:avoid;margin-bottom:.8mm}.f b{display:inline-block;min-width:15mm}.n{border:1px solid #000;min-height:22mm;padding:1mm;font-size:8pt}.m{font-size:8.5pt;margin:1mm 0}.np{margin:4mm 0;text-align:center}@media print{.np{display:none}}</style></head><body>
<div class="np"><button onclick="print()" style="font-size:16px;padding:10px 18px">🖨 Imprimer (A5)</button></div>
<h1>${esc(nm(S.pts[0]))} → ${esc(nm(S.pts[S.pts.length - 1]))} <small style="display:inline;font-size:9pt">${esc(ac.id)} · ${p.dep ? p.dep.toLocaleDateString('fr-FR') + ' · départ ' + hhmm(p.dep) : ''} · TAS ${Math.round(p.tas)} kt · ${f1(res.totD)} NM · ${Math.round(res.totT)} min</small></h1>
<div class="g"><div><b>ATIS / info départ</b></div><div><b>QNH départ</b></div><div><b>Heure bloc / décollage</b></div><div><b>Transpondeur</b>7000</div></div>
<table><thead><tr><th>Vers</th><th>Cap mag</th><th>Alt</th><th>NM</th><th>Tps</th><th>HE</th><th>HR</th><th>Carbu L</th><th>Fréq</th></tr></thead><tbody>
<tr><td class="l"><b>${esc(nm(S.pts[0]))}</b><small>départ</small></td><td></td><td></td><td></td><td></td><td>${hhmm(p.dep)}</td><td class="w"></td><td>${Math.round(st.fuelL - st.fp.taxiL)}</td><td class="fq">${plan && plan.segs[0] ? esc(plan.segs[0].f) : ''}</td></tr>${rows}</tbody></table>
${plan ? `<div class="f">${plan.segs.map(sg => `<div><b>${esc(sg.f)}</b> ${esc(pretty(sg.name))}${sg.role === 'enr' ? ' <small style="display:inline">NM ' + Math.round(sg.d0) + '</small>' : ''}</div>`).join('')}</div>` : ''}
<div class="g"><div><b>ATIS / info arrivée</b></div><div><b>QNH arrivée</b></div><div><b>Piste</b></div><div><b>Atterrissage</b></div></div>
${info ? `<p class="m"><b>Dégagement ${esc(info.a.i)}</b> : Cm ${d3(info.lg.cm)} · ${f1(info.lg.dist)} NM · ${Math.round(info.t)} min · ${f1(info.fuel)} L · ${esc(adService(info.a.i).f)}</p>` : ''}
<p class="m">Carburant : ${Math.round(st.fuelL)} L embarqués, ${Math.round(st.fp.need)} L nécessaires · conso ${st.fp.conso} L/h · autonomie ${mins(st.fuelL / st.fp.conso * 60)}</p>
<div class="n">Notes / clairances</div>
<p style="font-size:7pt;margin-top:2mm">KeyFlight Prep, outil fait maison non officiel : ne remplace pas la préparation réglementaire.</p></body></html>`;
    const w = window.open('', '_blank');
    if (!w) { app.toast('Le navigateur a bloqué la fenêtre : autorise les fenêtres pour ce site'); return; }
    w.document.open(); w.document.write(html); w.document.close();
  }

  // ---------- 10. partager ----------
  const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const ub64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  async function pack(obj) {
    const raw = new TextEncoder().encode(JSON.stringify(obj));
    if ('CompressionStream' in window) { const st = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw')); return 'z' + b64u(await new Response(st).arrayBuffer()); }
    return 'j' + b64u(raw);
  }
  async function unpack(s) {
    const kind = s[0], bytes = ub64(s.slice(1));
    if (kind === 'z') { const st = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')); return JSON.parse(await new Response(st).text()); }
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  async function share() {
    const app = A(), S = app.S;
    if (S.pts.length < 2) { app.toast('Trace ta route d’abord'); return; }
    const p = Object.assign({}, S.p);
    const data = { v: 1, name: S.name || (nm(S.pts[0]) + ' → ' + nm(S.pts[S.pts.length - 1])), pts: S.pts.map(x => ({ lat: +x.lat.toFixed(5), lon: +x.lon.toFixed(5), name: x.name, icao: x.icao, elev: x.elev, alt: x.alt, stop: x.stop })), p, acId: S.acId, ac: app.ac(), load: S.load, fuelL: S.fuelL, fuel: S.fuel, notes: S.notes, altn: S.altn, vacExtra: S.vacExtra, perf: S.perf };
    const url = location.origin + location.pathname + '#nav=' + await pack(data);
    const box = document.getElementById('modal');
    document.getElementById('modal-title').textContent = 'Partager la navigation';
    document.getElementById('modal-body').innerHTML = `<p>Ce lien ouvre <b>${esc(data.name)}</b> chez la personne qui le reçoit : route, altitudes, avion (${esc(data.ac.id)}), chargement, carburant, notes et dégagement. Rien n’est stocké sur un serveur : tout est dans le lien.</p>
      <textarea class="txt" style="width:100%;min-height:90px;font:12px var(--mono)" readonly>${esc(url)}</textarea>`;
    const act = document.getElementById('modal-actions'); act.innerHTML = '';
    const mk = (l, c, fn) => { const b = document.createElement('button'); b.className = 'btn ' + c; b.textContent = l; b.onclick = fn; act.appendChild(b); };
    mk('Fermer', 'ghost', () => { box.hidden = true; });
    mk('Copier le lien', '', async () => { try { await navigator.clipboard.writeText(url); app.toast('Lien copié'); } catch (e) { const t = box.querySelector('textarea'); t.select(); document.execCommand('copy'); app.toast('Lien copié'); } });
    if (navigator.share) mk('Envoyer…', 'primary', () => navigator.share({ title: 'Navigation ' + data.name, text: 'Ma navigation KeyFlight Prep : ' + data.name, url }).catch(() => {}));
    box.hidden = false;
  }
  async function importShared() {
    const h = location.hash; if (!h.startsWith('#nav=')) return;
    let d; try { d = await unpack(h.slice(5)); } catch (e) { A() && A().toast('Lien de navigation illisible'); history.replaceState(null, '', location.pathname + '#carte'); return; }
    const box = document.getElementById('modal');
    document.getElementById('modal-title').textContent = 'Navigation partagée';
    document.getElementById('modal-body').innerHTML = `<p>Ouvrir <b>${esc(d.name || '')}</b> (${(d.pts || []).length} points, avion ${esc(d.ac ? d.ac.id : d.acId)}) ?</p><p class="muted small">Elle remplace la navigation en cours sur cet appareil. Si tu veux garder la tienne, enregistre-la d’abord (onglet Dossier).</p>`;
    const act = document.getElementById('modal-actions'); act.innerHTML = '';
    const mk = (l, c, fn) => { const b = document.createElement('button'); b.className = 'btn ' + c; b.textContent = l; b.onclick = fn; act.appendChild(b); };
    mk('Annuler', 'ghost', () => { box.hidden = true; history.replaceState(null, '', location.pathname + '#carte'); });
    mk('Ouvrir', 'primary', () => {
      try {
        const cur = JSON.parse(localStorage.getItem('kf.current') || '{}');
        const next = Object.assign(cur, { name: d.name, pts: d.pts, p: d.p, acId: d.acId, load: d.load, fuelL: d.fuelL, fuel: d.fuel, notes: d.notes, altn: d.altn, vacExtra: d.vacExtra, perf: d.perf, wx: null, wxAt: null, legW: null, chk: {} });
        localStorage.setItem('kf.current', JSON.stringify(next));
        if (d.ac && d.ac.id) { const list = JSON.parse(localStorage.getItem('kf.aircraft') || 'null') || (typeof DEFAULT_AIRCRAFT !== 'undefined' ? DEFAULT_AIRCRAFT : []); if (!list.some(a => a.id === d.ac.id)) { list.push(d.ac); localStorage.setItem('kf.aircraft', JSON.stringify(list)); } }
      } catch (e) { /* */ }
      location.replace(location.pathname + '#carte'); setTimeout(() => location.reload(), 50);
    });
    box.hidden = false;
  }

  // ---------- 8. carnet de vol ----------
  const LB = 'kf.logbook';
  const lbGet = () => { try { return JSON.parse(localStorage.getItem(LB) || '[]'); } catch (e) { return []; } };
  const lbSet = l => { try { localStorage.setItem(LB, JSON.stringify(l)); } catch (e) { A().toast('Mémoire pleine : supprime d’anciens vols du carnet'); } };
  let flightStart = 0, simFlight = false;
  function onFlightEnd() {
    let t; try { t = JSON.parse(localStorage.getItem('kf.trace') || 'null'); } catch (e) { t = null; }
    const pts = t && t.pts ? t.pts.filter(p => p[3] >= flightStart - 60e3) : [];
    if (simFlight || pts.length < 10) return;
    // vitesses entre points successifs
    const sp = pts.map((p, i) => i ? KF.leg({ lat: pts[i - 1][0], lon: pts[i - 1][1] }, { lat: p[0], lon: p[1] }).dist / Math.max(1e-6, (p[3] - pts[i - 1][3]) / 36e5) : 0);
    const moving = sp.map(v => v > 40);
    const i0 = moving.indexOf(true), i1 = moving.lastIndexOf(true);
    if (i0 < 0 || (pts[i1][3] - pts[i0][3]) < 3 * 6e4) return;
    let ldg = 0; for (let i = i0 + 1; i <= Math.min(pts.length - 1, i1 + 2); i++) if (moving[i - 1] && !moving[i] && sp[i] < 30) ldg++;
    ldg = Math.max(1, ldg);
    const app = A(), near = p => { let b = null; for (const a of app.AD.list) { const d = KF.leg({ lat: p[0], lon: p[1] }, { lat: a.la, lon: a.lo }).dist; if (d < 3 && (!b || d < b.d)) b = { a, d }; } return b ? b.a.i : '?'; };
    const step = Math.max(1, Math.floor(pts.length / 400));
    const e = { id: Date.now(), date: new Date(pts[i0][3]).toISOString(), ac: app.ac().id, from: near(pts[0]), to: near(pts[pts.length - 1]), off: pts[i0][3], on: pts[i1][3], min: Math.round((pts[i1][3] - pts[i0][3]) / 6e4), ldg, nav: app.S.name || '', trace: pts.filter((_, i) => i % step === 0).map(p => [p[0], p[1], p[2], p[3]]) };
    const l = lbGet(); l.unshift(e); lbSet(l);
    app.toast(`Vol ajouté au carnet : ${e.from} → ${e.to}, ${mins(e.min)}, ${ldg} atterrissage(s)`);
  }
  function logbook() {
    const l = lbGet(), tot = l.reduce((s, e) => s + e.min, 0), ldg = l.reduce((s, e) => s + e.ldg, 0);
    const box = document.getElementById('modal');
    document.getElementById('modal-title').textContent = 'Carnet de vol';
    document.getElementById('modal-body').innerHTML = `<div class="kg-lbtot"><div><small>Total</small><b>${mins(tot)}</b></div><div><small>Vols</small><b>${l.length}</b></div><div><small>Atterrissages</small><b>${ldg}</b></div></div>
      ${l.length ? `<table class="tbl"><thead><tr><th>Date</th><th>Trajet</th><th>Avion</th><th>Temps</th><th>Att.</th><th></th></tr></thead><tbody>${l.map((e, i) => `<tr><td>${new Date(e.date).toLocaleDateString('fr-FR')}<br><small>${hhmm(e.off)} → ${hhmm(e.on)}</small></td><td>${esc(e.from)} → ${esc(e.to)}</td><td>${esc(e.ac)}</td><td>${mins(e.min)}</td><td>${e.ldg}</td><td><button class="btn sm ghost" data-lbgpx="${i}" title="Trace GPX">⤓</button><button class="btn sm danger" data-lbdel="${i}" title="Supprimer">✕</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Aucun vol pour l’instant. Chaque vol suivi avec « ✈ Vol » (GPS ou téléphone) s’ajoute ici tout seul à la fin : heures de décollage et d’atterrissage, temps de vol, atterrissages, trace.</p>'}
      <p class="muted small">Temps de vol mesuré par le GPS (vitesse sol > 40 kt), indicatif : ton carnet officiel fait foi. Gardé sur cet appareil seulement.</p>`;
    const act = document.getElementById('modal-actions'); act.innerHTML = '';
    const mk = (lab, c, fn) => { const b = document.createElement('button'); b.className = 'btn ' + c; b.textContent = lab; b.onclick = fn; act.appendChild(b); };
    if (l.length) mk('Exporter (tableur CSV)', '', () => { const csv = 'date;depart;arrivee;avion;decollage_utc;atterrissage_utc;temps_min;atterrissages;nav\n' + l.map(e => [new Date(e.date).toLocaleDateString('fr-FR'), e.from, e.to, e.ac, hhmm(e.off), hhmm(e.on), e.min, e.ldg, (e.nav || '').replace(/;/g, ',')].join(';')).join('\n'); dl('carnet-de-vol.csv', '﻿' + csv, 'text/csv'); });
    mk('Fermer', 'primary', () => { box.hidden = true; });
    box.hidden = false;
    document.getElementById('modal-body').onclick = ev => {
      const g = ev.target.closest('[data-lbgpx]'), d = ev.target.closest('[data-lbdel]');
      if (g) { const e = lbGet()[+g.dataset.lbgpx]; dl('vol-' + new Date(e.date).toISOString().slice(0, 10) + '.gpx', `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="KeyFlight Prep" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${esc(e.from + ' → ' + e.to)}</name><trkseg>\n` + e.trace.map(p => `<trkpt lat="${p[0]}" lon="${p[1]}">${p[2] !== null ? `<ele>${(p[2] / 3.28084).toFixed(0)}</ele>` : ''}<time>${new Date(p[3]).toISOString()}</time></trkpt>`).join('\n') + '\n</trkseg></trk></gpx>\n', 'application/gpx+xml'); }
      if (d) { const l2 = lbGet(); l2.splice(+d.dataset.lbdel, 1); lbSet(l2); logbook(); }
    };
  }
  function dl(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }

  // ---------- fréquence en vol (dans le suivi GPS) ----------
  let inflight = null;
  function inflightFreq() {
    const hud = document.getElementById('kfv'); if (!hud) return;
    let el = hud.querySelector('.kg-ff');
    if (!el) { el = document.createElement('div'); el.className = 'kg-ff'; const top = hud.firstElementChild; top && top.appendChild(el); }
    let t; try { t = JSON.parse(localStorage.getItem('kf.trace') || 'null'); } catch (e) { t = null; }
    const p = t && t.pts && t.pts[t.pts.length - 1]; if (!p) { el.textContent = ''; return; }
    const sv = serviceAt(p[0], p[1], p[2] ?? num(A().S.p.alt, 2500));
    const plan = inflight || (inflight = freqPlan());
    let next = '';
    if (plan) {
      const { out } = samples(0.5); let bi = 0, bd = Infinity;
      out.forEach((s, k) => { const d = KF.leg({ lat: p[0], lon: p[1] }, s).dist; if (d < bd) { bd = d; bi = k; } });
      const dAlong = out[bi] ? out[bi].d : 0, nx = plan.segs.find(sg => sg.d0 > dAlong + 0.3);
      if (nx) next = ` · ensuite ${pretty(nx.name)} ${nx.f} dans ${Math.max(0, Math.round(nx.d0 - dAlong))} NM`;
    }
    el.textContent = sv ? `📻 ${pretty(sv.name)} ${sv.f}${next}` : (next ? '📻' + next : '');
  }

  // ---------- onglet Bilan (en plus des onglets existants) ----------
  function route() {
    const on = location.hash === '#bilan' || location.hash.startsWith('#bilan-');
    const v = document.getElementById('view-bilan'); if (!v) return;
    if (on) {
      document.querySelectorAll('main > .view').forEach(x => { x.hidden = x.id !== 'view-bilan'; });
      document.querySelectorAll('.tab').forEach(a => a.classList.toggle('active', a.dataset.tab === 'bilan'));
      render().then(() => { if (location.hash.startsWith('#bilan-')) { const t = document.getElementById(location.hash.slice(1)); t && t.scrollIntoView({ block: 'start' }); } });
    } else { v.hidden = true; const t = document.querySelector('.tab[data-tab=bilan]'); t && t.classList.remove('active'); }
  }
  function statusDot() {
    const dot = document.getElementById('st-bilan'); if (!dot || !A()) return;
    try { const it = checks(); dot.className = 'dot ' + (it.some(x => x.lvl === 'ko') ? 'ko' : it.some(x => x.lvl === 'warn') ? 'warn' : 'ok'); } catch (e) { /* */ }
  }
  function injectButtons() {
    const row = document.querySelector('#view-dossier .row-actions');
    if (row && !row.querySelector('[data-kg]')) {
      row.insertAdjacentHTML('beforeend', '<button class="btn ghost" data-kg="knee">🖨 Carton A5</button><button class="btn ghost" data-kg="share">🔗 Partager</button>');
    }
    const ta = document.querySelector('.top-actions'), navs = document.getElementById('btn-navs');
    if (ta && navs && !document.getElementById('btn-logbook')) {
      const b = document.createElement('button'); b.className = 'btn ghost'; b.id = 'btn-logbook'; b.title = 'Carnet de vol'; b.innerHTML = '📒<span class="hide-s"> Carnet</span>';
      b.onclick = logbook; ta.insertBefore(b, navs);
    }
  }

  document.addEventListener('click', e => {
    const k = e.target.closest('[data-kg]');
    if (k) {
      const v = k.dataset.kg;
      if (v === 'knee') kneeboard();
      if (v === 'offline') offline();
      if (v === 'share') share();
      if (v === 'logbook') logbook();
      if (v === 'unchk') { A().S.chk = {}; A().save(); render(); }
      if (v === 'altall') { const host = document.getElementById('kg-alt'); const s = JSON.parse(host.dataset.sugg || '[]'); s.forEach(([i, alt]) => { A().S.pts[i].alt = String(alt); }); A().changed(false); render(); A().toast('Altitudes conseillées appliquées'); }
      return;
    }
    const sa = e.target.closest('[data-setalt]');
    if (sa) { const [i, alt] = sa.dataset.setalt.split(':'); A().S.pts[+i].alt = alt; A().changed(false); render(); return; }
    const an = e.target.closest('[data-altn]');
    if (an) { setAltn(an.dataset.altn); return; }
  });
  document.addEventListener('change', e => {
    const c = e.target.dataset && e.target.dataset.chk;
    if (c) { const S = A().S; S.chk ||= {}; S.chk[c] = e.target.checked; A().save(); render(); }
  });
  document.addEventListener('keydown', e => {
    if (e.target.id !== 'kg-altn' || e.key !== 'Enter') return;
    const v = e.target.value.trim().toUpperCase();
    if (!A().AD.byId[v]) { A().toast('Terrain inconnu : ' + v); return; }
    setAltn(v);
  });
  document.addEventListener('kf:route', () => { inflight = null; ALT = null; drawAltn(); statusDot(); if (location.hash.startsWith('#bilan')) route(); });
  window.addEventListener('hashchange', () => setTimeout(route, 0));

  function init() {
    injectButtons();
    const mo = new MutationObserver(() => {
      const on = document.body.classList.contains('kfv-on');
      if (on && !flightStart) { flightStart = Date.now(); simFlight = false; setTimeout(() => { const t = document.querySelector('#kfv .kv-bot button[disabled]'); simFlight = !!(t && /SIMULATION/.test(t.textContent)); }, 100); inflight = null; }
      if (!on && flightStart) { onFlightEnd(); flightStart = 0; }
    });
    mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    setInterval(() => { if (document.body.classList.contains('kfv-on')) inflightFreq(); }, 3000);
    importShared();
    setTimeout(() => { route(); statusDot(); drawAltn(); }, 400);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  return { render, freqPlan, serviceAt, messages, altitudes, suggest, kneeboard, offline, share, logbook, setAltn };
})();
window.KFG = KFG;
