/* KeyFlight Prep — calculs (navigation, vent, masse et centrage, météo) */
'use strict';

const KF = {};
const R_NM = 3440.065; // rayon terrestre en NM
const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
const norm360 = a => ((a % 360) + 360) % 360;

// Route vraie initiale et distance orthodromique (NM)
KF.leg = function (a, b) {
  const p1 = rad(a.lat), p2 = rad(b.lat), dl = rad(b.lon - a.lon);
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  const rv = norm360(deg(Math.atan2(y, x)));
  const h = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  const dist = 2 * R_NM * Math.asin(Math.min(1, Math.sqrt(h)));
  return { rv, dist };
};

// Triangle des vitesses. wdir = direction d'où vient le vent (vrai), wspd en kt.
// Retourne dérive X (°, + = correction à droite), Cv, Vs.
KF.wind = function (rv, tas, wdir, wspd) {
  if (!wspd || !tas) return { x: 0, cv: rv, gs: tas || 0 };
  const th = rad(wdir - rv);
  const s = (wspd * Math.sin(th)) / tas;
  if (Math.abs(s) >= 1) return { x: NaN, cv: NaN, gs: NaN }; // vent trop fort
  const x = Math.asin(s);
  const gs = tas * Math.cos(x) - wspd * Math.cos(th);
  return { x: deg(x), cv: norm360(rv + deg(x)), gs };
};

// Composantes vent / piste (face +, travers + = depuis la droite)
KF.components = function (rwyHdg, wdir, wspd) {
  const th = rad(wdir - rwyHdg);
  return { head: wspd * Math.cos(th), cross: wspd * Math.sin(th) };
};

// Calcul complet du log
// pts : [{lat, lon, name, icao?, alt?, stop?}], p : {tas, wdir, wspd, dm, conso, dep(Date)}
KF.computeLog = function (pts, p) {
  const legs = [];
  let cumT = 0, cumD = 0, cumF = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const { rv, dist } = KF.leg(a, b);
    const lw = p.legWinds && p.legWinds[i - 1];
    const w = lw ? KF.wind(rv, p.tas, lw.dir, lw.spd) : KF.wind(rv, p.tas, p.wdir, p.wspd);
    const dm = p.dmAt ? p.dmAt((a.lat + b.lat) / 2, (a.lon + b.lon) / 2) : p.dm;
    const rm = norm360(rv - dm);
    const cm = norm360(w.cv - dm);
    const t = w.gs > 0 ? dist / w.gs * 60 : NaN;
    const f = t * p.conso / 60;
    cumT += t; cumD += dist; cumF += f;
    legs.push({ from: a, to: b, rv, rm, x: w.x, cv: w.cv, cm, gs: w.gs, dist, t, f, cumT, cumD, cumF, wind: lw || null, dm,
      eta: p.dep ? new Date(p.dep.getTime() + cumT * 6e4) : null });
  }
  return { legs, totT: cumT, totD: cumD, totF: cumF };
};

// Minutes de sol / intégrations ajoutées par les escales intermédiaires
// stop : 'none' (point tournant) | 'vertical' | 'touch' | 'full'
KF.stopsExtra = function (pts, integ, taxi) {
  let integN = 0, taxiN = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const s = pts[i].stop;
    if (s === 'touch') integN++;
    if (s === 'full') { integN++; taxiN++; }
  }
  return { min: integN * integ + taxiN * taxi, integN, taxiN };
};

// Masse et centrage. items : [{mass, arm}]
KF.mb = function (items) {
  let m = 0, mo = 0;
  for (const it of items) { m += it.mass; mo += it.mass * it.arm; }
  return { mass: m, moment: mo, cg: m ? mo / m : 0 };
};

// Point dans l'enveloppe (polygone [bras, masse])
KF.inEnvelope = function (env, cg, mass) {
  let inside = false;
  for (let i = 0, j = env.length - 1; i < env.length; j = i++) {
    const [xi, yi] = env[i], [xj, yj] = env[j];
    if (((yi > mass) !== (yj > mass)) && (cg < (xj - xi) * (mass - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
};

// Limites avant/arrière de l'enveloppe à une masse donnée
KF.limitsAt = function (env, mass) {
  const xs = [];
  for (let i = 0, j = env.length - 1; i < env.length; j = i++) {
    const [xi, yi] = env[i], [xj, yj] = env[j];
    if ((yi <= mass && yj >= mass) || (yj <= mass && yi >= mass)) {
      if (yi === yj) { xs.push(xi, xj); } else xs.push(xi + (mass - yi) * (xj - xi) / (yj - yi));
    }
  }
  if (!xs.length) return null;
  return { fwd: Math.min(...xs), aft: Math.max(...xs) };
};

// ---------- METAR / TAF ----------
const COVER = { FEW: 'Peu', SCT: 'Épars', BKN: 'Fragmenté', OVC: 'Couvert', VV: 'Ciel invisible' };
KF.parseMetar = function (raw) {
  const r = { raw, wind: null, vis: null, clouds: [], temp: null, dew: null, qnh: null, cavok: false, wx: [] };
  if (!raw) return r;
  const tk = raw.replace(/=$/, '').split(/\s+/);
  for (const t of tk) {
    if (/^(TEMPO|BECMG|NOSIG|RMK|TREND)$/.test(t)) break; // fin de l'observation
    let m;
    if ((m = t.match(/^(VRB|\d{3})(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)$/))) {
      const k = m[4] === 'MPS' ? 1.944 : 1;
      r.wind = { dir: m[1] === 'VRB' ? null : +m[1], spd: Math.round(+m[2] * k), gust: m[3] ? Math.round(+m[3] * k) : null };
    } else if ((m = t.match(/^(\d{3})V(\d{3})$/)) && r.wind) {
      r.wind.var = [+m[1], +m[2]];
    } else if (t === 'CAVOK') {
      r.cavok = true; r.vis = 10000;
    } else if (/^\d{4}$/.test(t) && r.vis === null) {
      r.vis = +t === 9999 ? 10000 : +t;
    } else if ((m = t.match(/^(\d+)SM$/)) && r.vis === null) {
      r.vis = Math.round(+m[1] * 1609);
    } else if ((m = t.match(/^(FEW|SCT|BKN|OVC|VV)(\d{3}|\/\/\/)(CB|TCU)?$/))) {
      r.clouds.push({ cover: m[1], base: m[2] === '///' ? null : +m[2] * 100, type: m[3] || '' });
    } else if ((m = t.match(/^(M?\d{2})\/(M?\d{2})?$/))) {
      const v = s => s ? (s[0] === 'M' ? -(+s.slice(1)) : +s) : null;
      r.temp = v(m[1]); r.dew = v(m[2]);
    } else if ((m = t.match(/^Q(\d{4})$/))) {
      r.qnh = +m[1];
    } else if ((m = t.match(/^A(\d{4})$/))) {
      r.qnh = Math.round(+m[1] / 100 * 33.8639);
    } else if (/^(\+|-|VC)?(MI|BC|PR|DR|BL|SH|TS|FZ)?(DZ|RA|SN|SG|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|SQ|FC|SS|DS)+$/.test(t) || /^(\+|-)?TS$/.test(t)) {
      r.wx.push(t);
    }
  }
  // Plafond : première couche BKN/OVC/VV
  const ceil = r.clouds.find(c => ['BKN', 'OVC', 'VV'].includes(c.cover) && c.base !== null);
  r.ceiling = r.cavok ? null : ceil ? ceil.base : null;
  r.cb = r.clouds.some(c => c.type);
  return r;
};

// Catégorie indicative (seuils prudents VFR) : good / marginal / poor
KF.category = function (m) {
  if (m.vis === null) return 'unknown';
  const v = m.vis, c = m.ceiling;
  if (v < 5000 || (c !== null && c < 1500)) return 'poor';
  if (v < 8000 || (c !== null && c < 3000) || m.cb || m.wx.some(w => /TS/.test(w))) return 'marginal';
  return 'good';
};

KF.wxText = function (w) {
  const D = { MI: 'mince', BC: 'bancs de', PR: 'partiel', DR: 'chasse basse', BL: 'chasse haute', SH: 'averses', TS: 'orage', FZ: 'givrant' };
  const P = { DZ: 'bruine', RA: 'pluie', SN: 'neige', SG: 'neige en grains', PL: 'granules de glace', GR: 'grêle', GS: 'grésil', BR: 'brume', FG: 'brouillard', FU: 'fumée', VA: 'cendres', DU: 'poussière', SA: 'sable', HZ: 'brume sèche', SQ: 'grains', FC: 'trombe', SS: 'tempête de sable', DS: 'tempête de poussière', UP: 'précipitation' };
  const m = w.match(/^(\+|-|VC)?(MI|BC|PR|DR|BL|SH|TS|FZ)?((?:[A-Z]{2})*)$/);
  if (!m) return w;
  const ph = (m[3].match(/.{2}/g) || []).map(x => P[x] || x).join(' et ');
  let t = !m[2] ? ph : m[2] === 'FZ' ? ph + ' givrant' : m[2] === 'TS' ? 'orage' + (ph ? ' avec ' + ph : '') : D[m[2]] + (ph ? ' de ' + ph : '');
  if (m[1] === '-') t += ' (faible)'; else if (m[1] === '+') t += ' (fort)'; else if (m[1] === 'VC') t += ' au voisinage';
  return t.charAt(0).toUpperCase() + t.slice(1);
};

// ---------- catégories de vol (VFR / MVFR / IFR / LIFR, seuils OACI usuels) ----------
// plafond en ft sol, visibilité en m
KF.flightCat = function (vis, ceiling) {
  if (vis === null || vis === undefined) return 'UNK';
  const c = ceiling === null || ceiling === undefined ? 99999 : ceiling;
  if (vis < 1600 || c < 500) return 'LIFR';
  if (vis < 5000 || c < 1000) return 'IFR';
  if (vis <= 8000 || c <= 3000) return 'MVFR';
  return 'VFR';
};
KF.CAT_ORDER = { VFR: 0, MVFR: 1, IFR: 2, LIFR: 3, UNK: -1 };
KF.worstCat = (a, b) => (KF.CAT_ORDER[a] ?? -1) >= (KF.CAT_ORDER[b] ?? -1) ? a : b;
// verdict prudent pour un pilote VFR : good / marginal / poor
KF.verdictOf = function (cat, cb, ts) {
  if (cat === 'UNK') return 'unknown';
  if (cat === 'IFR' || cat === 'LIFR') return 'poor';
  if (cat === 'MVFR' || cb || ts) return 'marginal';
  return 'good';
};
KF.category = m => KF.verdictOf(KF.flightCat(m.vis, m.ceiling), m.cb, m.wx.some(w => /TS/.test(w)));

// ---------- altitudes pression et densité (ft) ----------
KF.densityAlt = function (elevFt, qnh, tempC) {
  if (!Number.isFinite(qnh) || !Number.isFinite(tempC)) return null;
  const pa = elevFt + (1013.25 - qnh) * 27.3;
  const isa = 15 - 1.98 * pa / 1000;
  return { pa, da: pa + 118.8 * (tempC - isa), isaDev: tempC - isa };
};

// ---------- lever / coucher du soleil (algorithme NOAA, précision ~1 min) ----------
KF.sun = function (lat, lon, date) {
  const d0 = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const calc = rising => {
    const N = Math.floor((d0 - Date.UTC(date.getUTCFullYear(), 0, 0)) / 864e5);
    const lngH = lon / 15, t = N + ((rising ? 6 : 18) - lngH) / 24;
    const M = 0.9856 * t - 3.289;
    let L = norm360(M + 1.916 * Math.sin(rad(M)) + 0.020 * Math.sin(rad(2 * M)) + 282.634);
    let RA = norm360(deg(Math.atan(0.91764 * Math.tan(rad(L)))));
    RA = (RA + Math.floor(L / 90) * 90 - Math.floor(RA / 90) * 90) / 15;
    const sinDec = 0.39782 * Math.sin(rad(L)), cosDec = Math.cos(Math.asin(sinDec));
    const cosH = (Math.cos(rad(90.833)) - sinDec * Math.sin(rad(lat))) / (cosDec * Math.cos(rad(lat)));
    if (cosH > 1 || cosH < -1) return null;
    const H = (rising ? 360 - deg(Math.acos(cosH)) : deg(Math.acos(cosH))) / 15;
    const T = H + RA - 0.06571 * t - 6.622;
    const UT = ((T - lngH) % 24 + 24) % 24;
    return new Date(d0 + UT * 36e5);
  };
  const rise = calc(true), set = calc(false);
  // nuit aéronautique en France : coucher + 30 min jusqu'au lever − 30 min
  return { rise, set, nightStart: set && new Date(set.getTime() + 30 * 6e4), nightEnd: rise && new Date(rise.getTime() - 30 * 6e4) };
};

// ---------- groupes météo communs METAR / TAF (seulement ce qui est écrit) ----------
function groups(tokens) {
  const g = {};
  for (const t of tokens) {
    let m;
    if ((m = t.match(/^(VRB|\d{3})(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)$/))) {
      const k = m[4] === 'MPS' ? 1.944 : 1;
      g.wind = { dir: m[1] === 'VRB' ? null : +m[1], spd: Math.round(+m[2] * k), gust: m[3] ? Math.round(+m[3] * k) : null };
    } else if (t === 'CAVOK') { g.cavok = true; g.vis = 10000; g.clouds = []; g.wx = []; }
    else if (/^\d{4}$/.test(t) && g.vis === undefined) g.vis = +t === 9999 ? 10000 : +t;
    else if ((m = t.match(/^P?(\d+)SM$/)) && g.vis === undefined) g.vis = Math.round(+m[1] * 1609);
    else if ((m = t.match(/^(FEW|SCT|BKN|OVC|VV)(\d{3}|\/\/\/)(CB|TCU)?$/))) {
      (g.clouds = g.clouds || []).push({ cover: m[1], base: m[2] === '///' ? null : +m[2] * 100, type: m[3] || '' });
      g.cavok = false;
    } else if (t === 'NSC' || t === 'SKC' || t === 'CLR') g.clouds = [];
    else if (t === 'NSW') g.wx = [];
    else if (/^(\+|-|VC)?(MI|BC|PR|DR|BL|SH|TS|FZ)?(DZ|RA|SN|SG|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|SQ|FC|SS|DS)+$/.test(t) || /^(\+|-|VC)?TS$/.test(t)) (g.wx = g.wx || []).push(t);
  }
  return g;
}
function merge(base, ch) {
  const r = Object.assign({}, base);
  for (const k of ['wind', 'vis', 'clouds', 'wx', 'cavok']) if (ch[k] !== undefined) r[k] = ch[k];
  if (ch.cavok) { r.vis = 10000; r.clouds = []; r.wx = []; }
  return r;
}
KF.condSummary = function (c) {
  const clouds = c.clouds || [];
  const ceilL = clouds.find(x => ['BKN', 'OVC', 'VV'].includes(x.cover) && x.base !== null);
  const ceiling = c.cavok ? null : ceilL ? ceilL.base : null;
  const cb = clouds.some(x => x.type), ts = (c.wx || []).some(w => /TS/.test(w));
  const cat = KF.flightCat(c.vis === undefined ? null : c.vis, ceiling);
  return { ceiling, cb, ts, cat };
};

// ---------- TAF ----------
// Retourne { issued, from, to, base, changes:[{type, prob, from, to, cond}], tx, tn }
KF.parseTaf = function (raw, ref) {
  if (!raw) return null;
  ref = ref || new Date();
  const tk = raw.replace(/=$/, '').trim().split(/\s+/);
  let i = 0;
  while (i < tk.length && /^(TAF|AMD|COR|RTD)$/.test(tk[i])) i++;
  const icao = tk[i++];
  let issued = null;
  const mkDate = (day, hour, min) => {
    let y = ref.getUTCFullYear(), mo = ref.getUTCMonth();
    if (day - ref.getUTCDate() > 15) mo--; else if (ref.getUTCDate() - day > 15) mo++;
    return new Date(Date.UTC(y, mo, day, hour, min || 0));
  };
  if (/^\d{6}Z$/.test(tk[i])) { issued = mkDate(+tk[i].slice(0, 2), +tk[i].slice(2, 4), +tk[i].slice(4, 6)); i++; }
  const per = s => { const m = s.match(/^(\d{2})(\d{2})\/(\d{2})(\d{2})$/); return m ? [mkDate(+m[1], +m[2]), mkDate(+m[3], +m[4])] : null; };
  let validity = per(tk[i] || '');
  if (validity) i++;
  if (!validity) return null;
  if (validity[1] <= validity[0]) validity[1] = new Date(validity[1].getTime() + 30 * 864e5); // passage de mois
  // découpe en segments
  const segs = [{ type: 'BASE', from: validity[0], to: validity[1], tokens: [] }];
  let tx = null, tn = null;
  for (; i < tk.length; i++) {
    const t = tk[i]; let m;
    if (t === 'RMK') break;
    if ((m = t.match(/^T([XN])(M?\d{2})\/(\d{2})(\d{2})Z$/))) {
      const v = { t: m[2][0] === 'M' ? -(+m[2].slice(1)) : +m[2], at: mkDate(+m[3], +m[4]) };
      if (m[1] === 'X') tx = v; else tn = v; continue;
    }
    if ((m = t.match(/^FM(\d{2})(\d{2})(\d{2})$/))) { segs.push({ type: 'FM', from: mkDate(+m[1], +m[2], +m[3]), to: validity[1], tokens: [] }); continue; }
    if (t === 'BECMG' || t === 'TEMPO' || /^PROB\d{2}$/.test(t)) {
      let prob = null, type = t;
      if (/^PROB/.test(t)) { prob = +t.slice(4); type = tk[i + 1] === 'TEMPO' ? (i++, 'TEMPO') : 'PROB'; }
      const p = per(tk[i + 1] || '');
      if (p) i++;
      segs.push({ type, prob, from: p ? p[0] : validity[0], to: p ? p[1] : validity[1], tokens: [] });
      continue;
    }
    segs[segs.length - 1].tokens.push(t);
  }
  const base = merge({ wind: null, vis: null, clouds: [], wx: [], cavok: false }, groups(segs[0].tokens));
  const changes = segs.slice(1).map(s => ({ type: s.type, prob: s.prob, from: s.from, to: s.to, cond: groups(s.tokens), raw: s.tokens.join(' ') }));
  return { icao, raw, issued, from: validity[0], to: validity[1], base, changes, tx, tn };
};

// Conditions heure par heure : prévision dominante + temporaire (TEMPO/PROB)
KF.tafHours = function (taf, maxH) {
  if (!taf) return [];
  const out = [];
  const t0 = Math.floor(taf.from.getTime() / 36e5) * 36e5;
  for (let t = t0; t < taf.to.getTime() && out.length < (maxH || 30); t += 36e5) {
    const at = t + 30 * 6e4; // milieu de l'heure
    let cur = taf.base, before = null, becoming = false;
    for (const c of taf.changes) {
      if (c.type === 'FM' && c.from.getTime() <= at) cur = merge(taf.base, c.cond);
      if (c.type === 'BECMG') {
        if (c.to.getTime() <= at) cur = merge(cur, c.cond);
        else if (c.from.getTime() <= at) { before = cur; cur = merge(cur, c.cond); becoming = true; }
      }
    }
    let catMain = KF.condSummary(cur).cat;
    if (becoming && before) catMain = KF.worstCat(catMain, KF.condSummary(before).cat);
    const temps = taf.changes.filter(c => (c.type === 'TEMPO' || c.type === 'PROB') && c.from.getTime() <= at && c.to.getTime() > at);
    let tmp = null;
    for (const c of temps) {
      const cond = merge(cur, c.cond), s = KF.condSummary(cond);
      if (!tmp || KF.CAT_ORDER[s.cat] > KF.CAT_ORDER[tmp.cat] || (s.ts && !tmp.ts)) tmp = Object.assign({ cond, type: c.type, prob: c.prob }, s);
    }
    out.push({ t: new Date(t), cond: cur, becoming, ...KF.condSummary(cur), cat: catMain, tmp });
  }
  return out;
};

// ---------- vent en altitude : interpolation linéaire (composantes u/v) ----------
// levels : [{h (ft AMSL), dir, spd, temp}] triés ou non
KF.windAt = function (levels, hFt) {
  const L = levels.filter(l => Number.isFinite(l.h) && Number.isFinite(l.spd) && Number.isFinite(l.dir)).sort((a, b) => a.h - b.h);
  if (!L.length) return null;
  const uv = l => ({ u: -l.spd * Math.sin(rad(l.dir)), v: -l.spd * Math.cos(rad(l.dir)) });
  let a = L[0], b = L[L.length - 1];
  if (hFt <= a.h) b = a; else if (hFt >= b.h) a = b;
  else for (let k = 1; k < L.length; k++) if (L[k].h >= hFt) { a = L[k - 1]; b = L[k]; break; }
  const f = b.h === a.h ? 0 : (hFt - a.h) / (b.h - a.h);
  const A = uv(a), B = uv(b), u = A.u + (B.u - A.u) * f, v = A.v + (B.v - A.v) * f;
  const temp = Number.isFinite(a.temp) && Number.isFinite(b.temp) ? a.temp + (b.temp - a.temp) * f : null;
  return { dir: norm360(deg(Math.atan2(-u, -v))), spd: Math.hypot(u, v), temp };
};
// ---------- déclinaison magnétique : modèle magnétique mondial WMM2025 (NOAA/BGS, domaine public), valide 2025-2030 ----------
(function () {
  const G = [-29351.8,-1410.8,-2556.6,2951.1,1649.3,1361,-2404.1,1243.8,453.6,895,799.5,55.7,-281.1,12.1,-233.2,368.9,187.2,-138.7,-142,20.9,64.4,63.8,76.9,-115.7,-40.9,14.9,-60.7,79.5,-77,-8.8,59.3,15.8,2.5,-11.1,14.2,23.2,10.8,-17.5,2,-21.7,16.9,15,-16.8,0.9,4.6,7.8,3,-0.2,-2.5,-13.1,2.4,8.6,-8.7,-12.9,-1.3,-6.4,0.2,2,-1,-0.6,-0.9,1.5,0.9,-2.7,-3.9,2.9,-1.5,-2.5,2.4,-0.6,-0.1,-0.6,-0.1,1.1,-1,-0.2,2.6,-2,-0.2,0.3,1.2,-1.3,0.6,0.6,0.5,-0.1,-0.4,-0.2,-1.3,-0.7];
  const H = [0,4545.4,0,-3133.6,-815.1,0,-56.6,237.5,-549.5,0,278.6,-133.9,212,-375.6,0,45.4,220.2,-122.9,43,106.1,0,-18.4,16.8,48.8,-59.8,10.9,72.7,0,-48.9,-14.4,-1,23.4,-7.4,-25.1,-2.3,0,7.1,-12.6,11.4,-9.7,12.7,0.7,-5.2,3.9,0,-24.8,12.2,8.3,-3.3,-5.2,7.2,-0.6,0.8,10,0,3.3,0,2.4,5.3,-9.1,0.4,-4.2,-3.8,0.9,-9.1,0,0,2.9,-0.6,0.2,0.5,-0.3,-1.2,-1.7,-2.9,-1.8,-2.3,0,-1.3,0.7,1,-1.4,0,0.6,-0.1,0.8,0.1,-1,0.1,0.2];
  const GD = [12,9.7,-11.6,-5.2,-8,-1.3,-4.2,0.4,-15.6,-1.6,-2.4,-6,5.6,-7,0.6,1.4,0,0.6,2.2,0.9,-0.2,-0.4,0.9,1.2,-0.9,0.3,0.9,0,-0.1,-0.1,0.5,-0.1,-0.8,-0.8,0.8,-0.1,0.2,0,0.5,-0.1,0.3,0.2,0,0.2,0,-0.1,0.1,0.3,-0.3,0,0.3,-0.1,0.1,-0.1,0.1,0,0.1,0.1,0,-0.3,0,-0.1,-0.1,0,0,0,0,0,0,0,-0.1,0,0,-0.1,-0.1,-0.1,-0.1,0,0,0,0,0,0,0.1,0,0,0,-0.1,0,-0.1];
  const HD = [0,-21.5,0,-27.7,-12.1,0,4,-0.3,-4.1,0,-1.1,4.1,1.6,-4.4,0,-0.5,2.2,0.4,1.7,1.9,0,0.3,-1.6,-0.4,0.9,0.7,0.9,0,0.6,0.5,-0.8,0,-1,0.6,-0.2,0,-0.2,0.5,-0.4,0.4,-0.5,-0.6,0.3,0.2,0,-0.3,0.3,-0.3,0.3,0.2,-0.1,-0.2,0.4,0.1,0,0,0,-0.2,0.1,-0.1,0.1,0,-0.1,0.2,0,0,0,0.1,0,0.1,0,0,0.1,0,0,0,0,0,0,0,-0.1,0.1,0,0,0,0,0,0,0,-0.1];
  const N = 12, fact = [1];
  for (let i = 1; i <= 2 * N; i++) fact[i] = fact[i - 1] * i;
  KF.declination = function (lat, lon, date) {
    date = date || new Date();
    const y0 = Date.UTC(date.getUTCFullYear(), 0, 1), y1 = Date.UTC(date.getUTCFullYear() + 1, 0, 1);
    const dt = date.getUTCFullYear() + (date.getTime() - y0) / (y1 - y0) - 2025.0;
    // géodésique WGS84 -> géocentrique (altitude 0)
    const A = 6378.137, F = 1 / 298.257223563, E2 = F * (2 - F), RE = 6371.2;
    const phi = rad(lat), lam = rad(lon), sp = Math.sin(phi);
    const Rc = A / Math.sqrt(1 - E2 * sp * sp);
    const p = Rc * Math.cos(phi), z = Rc * (1 - E2) * sp, r = Math.hypot(p, z), phic = Math.asin(z / r);
    const x = Math.sin(phic), c = Math.cos(phic);
    // fonctions de Legendre associées (non normalisées, sans facteur de Condon-Shortley)
    const P = [];
    for (let n = 0; n <= N; n++) P.push(new Array(N + 1).fill(0));
    P[0][0] = 1;
    for (let m = 0; m <= N; m++) {
      if (m > 0) P[m][m] = P[m - 1][m - 1] * (2 * m - 1) * c;
      if (m + 1 <= N) P[m + 1][m] = x * (2 * m + 1) * P[m][m];
      for (let n = m + 2; n <= N; n++) P[n][m] = ((2 * n - 1) * x * P[n - 1][m] - (n + m - 1) * P[n - 2][m]) / (n - m);
    }
    let X = 0, Y = 0, Z = 0, k = 0;
    for (let n = 1; n <= N; n++) {
      const ar = Math.pow(RE / r, n + 2);
      for (let m = 0; m <= n; m++, k++) {
        const S = Math.sqrt((m ? 2 : 1) * fact[n - m] / fact[n + m]);
        const Pn = S * P[n][m], dPn = S * ((n + m) * (n > m ? P[n - 1][m] : 0) - n * x * P[n][m]) / c;
        const g = G[k] + GD[k] * dt, h = H[k] + HD[k] * dt, cm = Math.cos(m * lam), sm = Math.sin(m * lam);
        X -= ar * (g * cm + h * sm) * dPn;
        Y += ar * m * (g * sm - h * cm) * Pn / c;
        Z -= (n + 1) * ar * (g * cm + h * sm) * Pn;
      }
    }
    const psi = phic - phi;
    const Xg = X * Math.cos(psi) - Z * Math.sin(psi), Zg = X * Math.sin(psi) + Z * Math.cos(psi);
    KF._lastField = { X: Xg, Y, Z: Zg };
    return deg(Math.atan2(Y, Xg)); // positif = Est
  };
})();
KF.COVER = COVER;
KF.mergeCond = merge;
