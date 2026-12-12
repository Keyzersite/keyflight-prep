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
    const w = KF.wind(rv, p.tas, p.wdir, p.wspd);
    const rm = norm360(rv - p.dm);
    const cm = norm360(w.cv - p.dm);
    const t = w.gs > 0 ? dist / w.gs * 60 : NaN;
    const f = t * p.conso / 60;
    cumT += t; cumD += dist; cumF += f;
    legs.push({ from: a, to: b, rv, rm, x: w.x, cv: w.cv, cm, gs: w.gs, dist, t, f, cumT, cumD, cumF,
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
KF.COVER = COVER;
