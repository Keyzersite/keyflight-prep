// Convertit l'export « XML SIA » (zip déposé dans donnees-sia/) en fichiers légers pour le site :
//   data/espaces.json : espaces aériens utiles au VFR (P, R, D, CTR, TMA, CTA, SIV, RMZ/TMZ, parachutage…)
//   data/pistes-sia.json : pistes officielles (longueur, revêtement, LDA, pente)
//   data/sia-meta.json : date d'entrée en vigueur et fin du cycle AIRAC
//   data/frequences.json, data/vfr.json : fréquences officielles des terrains, points de report VFR
// Sans dépendance : lecture du zip avec zlib, analyse XML par expressions régulières (format SIA stable, « non évolutif »).
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { join } from 'node:path';

const DIR = 'donnees-sia';
const OUT = 'data';

function unzipEntry(buf, test) {
  // fin du répertoire central
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('zip illisible');
  const n = buf.readUInt16LE(e + 10);
  let p = buf.readUInt32LE(e + 16);
  for (let i = 0; i < n; i++) {
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42), name = buf.toString('latin1', p + 46, p + 46 + nlen);
    p += 46 + nlen + xlen + clen;
    if (!test(name)) continue;
    const lh = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const data = buf.subarray(lh, lh + csize);
    return { name, data: method === 0 ? data : inflateRawSync(data) };
  }
  return null;
}

const tag = (s, t) => { const m = s.match(new RegExp('<' + t + '>([\\s\\S]*?)</' + t + '>')); return m ? m[1].trim() : null; };
const clean = s => s == null ? null : s.replace(/\r/g, '').replace(/#/g, '\n').replace(/\n{2,}/g, '\n').trim();

// Douglas-Peucker en degrés (approximation locale)
function simplify(pts, tol) {
  if (pts.length < 4) return pts;
  // anneau fermé : on coupe au point le plus éloigné du départ, sinon Douglas-Peucker n'a pas de segment de référence
  const f = pts[0], l = pts[pts.length - 1];
  if (Math.abs(f[0] - l[0]) < 1e-9 && Math.abs(f[1] - l[1]) < 1e-9) {
    let mi = 1, md = -1;
    for (let i = 1; i < pts.length - 1; i++) { const d = (pts[i][0] - f[0]) ** 2 + (pts[i][1] - f[1]) ** 2; if (d > md) { md = d; mi = i; } }
    if (mi > 0 && mi < pts.length - 1) return simplifyOpen(pts.slice(0, mi + 1), tol).concat(simplifyOpen(pts.slice(mi), tol).slice(1));
  }
  return simplifyOpen(pts, tol);
}
function simplifyOpen(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); let md = 0, mi = -1;
    const [ay, ax] = pts[a], [by, bx] = pts[b], k = Math.cos(ay * Math.PI / 180);
    const dx = (bx - ax) * k, dy = by - ay, L = Math.hypot(dx, dy) || 1e-12;
    for (let i = a + 1; i < b; i++) {
      const px = (pts[i][1] - ax) * k, py = pts[i][0] - ay;
      const d = Math.abs(dx * py - dy * px) / L;
      if (d > md) { md = d; mi = i; }
    }
    if (md > tol) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const TYPES = new Set(['P', 'R', 'D', 'CTR', 'TMA', 'CTA', 'SIV', 'RMZ', 'TMZ', 'RMZ-TMZ', 'TRA', 'Pje', 'PRN', 'FBZ', 'LTA', 'Vol', 'AP', 'FIR']);
const toFt = (v, ref) => { if (ref === 'SFC') return { v: 0, ref: 'SFC' }; if (ref === 'FL') return { v: +v, ref: 'FL' }; return { v: +v, ref: ref === 'ft ASFC' ? 'ASFC' : 'AMSL' }; };
const ftAbs = h => h.ref === 'FL' ? h.v * 100 : h.v; // approximation ft (QNH ~ 1013)

export function buildSia() {
  // le zip peut être dans donnees-sia/ ou directement à la racine du dépôt (plus simple à envoyer depuis une tablette)
  const found = [];
  if (existsSync(DIR)) readdirSync(DIR).filter(f => /\.zip$/i.test(f)).forEach(f => found.push({ f, p: join(DIR, f) }));
  readdirSync('.').filter(f => /^export_xml.*\.zip$/i.test(f)).forEach(f => found.push({ f, p: f }));
  if (!found.length) { console.log('Aucun zip SIA (donnees-sia/ ou racine) : espaces aériens non générés'); return false; }
  found.sort((a, b) => a.f.localeCompare(b.f));
  const zips = found.map(z => z.f), file = found[found.length - 1].p;
  const ent = unzipEntry(readFileSync(file), n => /^XML_SIA.*\.xml$/i.test(n.split('/').pop()));
  if (!ent) throw new Error('XML_SIA introuvable dans ' + file);
  const x = ent.data.toString('latin1');
  const sit = x.match(/<Situation pubDate="([^"]+)" effDate="([^"]+)"/);
  const eff = sit ? sit[2] : null;

  // espaces
  const espaces = {};
  for (const m of x.matchAll(/<Espace pk="(\d+)" lk="\[LF\]\[[^"]*">([\s\S]*?)<\/Espace>/g)) {
    const t = tag(m[2], 'TypeEspace');
    if (TYPES.has(t)) espaces[m[1]] = { t, n: tag(m[2], 'Nom') };
  }
  const parties = {};
  for (const m of x.matchAll(/<Partie pk="(\d+)" lk="\[LF\][^"]*">([\s\S]*?)<\/Partie>/g)) {
    const esp = m[2].match(/<Espace pk="(\d+)"/); if (!esp || !espaces[esp[1]]) continue;
    const g = tag(m[2], 'Geometrie'); if (!g) continue;
    let pts = g.split('\n').map(l => l.trim().split(',').map(Number)).filter(p => p.length === 2 && p.every(Number.isFinite));
    if (pts.length < 3) continue; // points isolés (ex. petits terrains)
    pts = simplify(pts, 0.0009).map(p => [Math.round(p[0] * 1e4) / 1e4, Math.round(p[1] * 1e4) / 1e4]);
    parties[m[1]] = { e: esp[1], p: tag(m[2], 'NomPartie'), u: tag(m[2], 'NomUsuel'), poly: pts };
  }
  // services et fréquences (rattachés à un espace ou à un aérodrome)
  const svc = {};
  for (const m of x.matchAll(/<Service pk="(\d+)" lk="([^"]*)">\s*<(Espace|Ad) pk="(\d+)"/g)) {
    const name = (m[2].match(/\[([^\]]*)\]$/) || [])[1] || '';
    svc[m[1]] = { name: name.replace(/\s+\.$/, ''), kind: m[3], ref: m[4] };
  }
  const fqE = {}, fqA = {};
  for (const m of x.matchAll(/<Frequence pk="\d+" lk="\[LF\][^"]*">\s*<Service pk="(\d+)"[^>]*\/>\s*<Frequence>([^<]+)<\/Frequence>([\s\S]*?)<\/Frequence>/g)) {
    const sv = svc[m[1]]; if (!sv) continue;
    const rest = m[3], f = m[2].trim();
    const e = [sv.name, f]; const hc = tag(rest, 'HorCode'); if (hc && hc !== 'H24') e.push(hc);
    const tgt = sv.kind === 'Espace' ? fqE : fqA;
    (tgt[sv.ref] = tgt[sv.ref] || []);
    if (!tgt[sv.ref].some(y => y[0] === e[0] && y[1] === e[1])) tgt[sv.ref].push(e);
  }
  const out = [], polys = [], polyIdx = {};
  for (const m of x.matchAll(/<Volume pk="(\d+)" lk="\[LF\][^"]*">([\s\S]*?)<\/Volume>/g)) {
    const pa = m[2].match(/<Partie pk="(\d+)"/); const P = pa && parties[pa[1]]; if (!P) continue;
    const E = espaces[P.e];
    const lo = toFt(tag(m[2], 'Plancher'), tag(m[2], 'PlancherRefUnite')), hi = toFt(tag(m[2], 'Plafond'), tag(m[2], 'PlafondRefUnite'));
    if (ftAbs(lo) > 12500) continue; // au-dessus du VFR courant
    if (polyIdx[pa[1]] === undefined) { polyIdx[pa[1]] = polys.length; polys.push(P.poly); }
    const z = { t: E.t, n: E.n, g: polyIdx[pa[1]], lo, hi };
    if (P.p && P.p !== '.') z.p = P.p;
    if (P.u) z.u = P.u;
    const cl = tag(m[2], 'Classe'); if (cl) z.cl = cl;
    const hc = tag(m[2], 'HorCode'); if (hc) z.hc = hc;
    const ht = clean(tag(m[2], 'HorTxt')); if (ht && ht !== hc) z.ht = ht;
    const act = clean(tag(m[2], 'Activite')); if (act) z.act = act.split('\\\\')[0].trim();
    const rmk = clean(tag(m[2], 'Remarque')); if (rmk) z.rmk = rmk;
    if (tag(m[2], 'Rtba')) z.rtba = 1;
    if (fqE[P.e]) z.fr = fqE[P.e].slice(0, 4);
    out.push(z);
  }

  // pistes
  const ads = {};
  for (const m of x.matchAll(/<Ad pk="(\d+)" lk="\[LF\]\[(\w\w)\]">([\s\S]*?)<\/Ad>/g)) ads[m[1]] = { icao: 'LF' + m[2], st: tag(m[3], 'AdStatut'), mv: +tag(m[3], 'AdMagVar') || null, el: +tag(m[3], 'AdRefAltFt') || null };
  const rwys = {};
  for (const m of x.matchAll(/<Rwy pk="\d+" lk="\[LF\]\[\w\w\]\[[^"]*">([\s\S]*?)\n\s*<\/Rwy>/g)) {
    const ad = m[1].match(/<Ad pk="(\d+)"/); const A = ad && ads[ad[1]]; if (!A) continue;
    const r = { rwy: tag(m[1], 'Rwy'), L: +tag(m[1], 'Longueur') || null, w: +tag(m[1], 'Largeur') || null, s: tag(m[1], 'Revetement'),
      lda1: +tag(m[1], 'Lda1') || null, lda2: +tag(m[1], 'Lda2') || null, z1: +tag(m[1], 'AltFtThr1') || null, z2: +tag(m[1], 'AltFtThr2') || null,
      qfu: +tag(m[1], 'OrientationGeo') || null, main: tag(m[1], 'Principale') === 'oui' };
    (rwys[A.icao] = rwys[A.icao] || { st: A.st, mv: A.mv, el: A.el, r: [] }).r.push(r);
  }

  // obstacles (pour la fiche de branche : obstacle le plus haut près de la route)
  const obst = [];
  for (const m of x.matchAll(/<Obstacle pk="\d+" lk="\[LF\][^"]*">([\s\S]*?)<\/Obstacle>/g)) {
    const la = +tag(m[1], 'Latitude'), lo = +tag(m[1], 'Longitude'), h = +tag(m[1], 'AmslFt');
    if (!Number.isFinite(la) || !Number.isFinite(lo) || !h || la < 41 || la > 52 || lo < -6 || lo > 10) continue;
    const ty = (tag(m[1], 'TypeObst') || '').replace(/\(s\)/g, '');
    obst.push([Math.round(la * 1e4) / 1e4, Math.round(lo * 1e4) / 1e4, h, +tag(m[1], 'AglFt') || 0, ty, /nuit/i.test(tag(m[1], 'Balisage') || '') ? 1 : 0, tag(m[1], 'NumeroNom') || '']);
  }

  // fréquences officielles des aérodromes
  const adFreq = {};
  for (const [pk, a] of Object.entries(ads)) if (fqA[pk]) adFreq[a.icao] = fqA[pk];
  // points de report VFR
  const vfr = [];
  for (const m of x.matchAll(/<NavFix pk="\d+" lk="\[LF\][^"]*">([\s\S]*?)<\/NavFix>/g)) {
    if (tag(m[1], 'NavType') !== 'VFR') continue;
    const la = +tag(m[1], 'Latitude'), lo = +tag(m[1], 'Longitude');
    if (!Number.isFinite(la) || !Number.isFinite(lo)) continue;
    vfr.push([tag(m[1], 'Ident') || '', Math.round(la * 1e5) / 1e5, Math.round(lo * 1e5) / 1e5, (tag(m[1], 'Description') || '').replace(/^VRP-/, '')]);
  }

  if (!existsSync(OUT)) mkdirSync(OUT);
  writeFileSync(join(OUT, 'frequences.json'), JSON.stringify(adFreq));
  writeFileSync(join(OUT, 'vfr.json'), JSON.stringify(vfr));
  writeFileSync(join(OUT, 'obstacles.json'), JSON.stringify(obst));
  writeFileSync(join(OUT, 'espaces.json'), JSON.stringify({ eff, polys, z: out }));
  writeFileSync(join(OUT, 'pistes-sia.json'), JSON.stringify(rwys));
  const end = eff ? new Date(Date.parse(eff + 'T00:00:00Z') + 28 * 864e5).toISOString().slice(0, 10) : null;
  writeFileSync(join(OUT, 'sia-meta.json'), JSON.stringify({ source: zips[zips.length - 1], eff, end, built: new Date().toISOString(), zones: out.length, polys: polys.length }));
  console.log(`SIA ${eff} : ${out.length} volumes, ${polys.length} contours, ${Object.keys(rwys).length} terrains avec pistes, ${obst.length} obstacles, ${vfr.length} points VFR, ${Object.keys(adFreq).length} terrains avec fréquences`);
  return true;
}

if (process.argv[1] && process.argv[1].endsWith('build-sia.mjs')) buildSia();
