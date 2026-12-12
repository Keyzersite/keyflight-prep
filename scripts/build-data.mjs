// Génère data/aerodromes.json depuis OurAirports (domaine public).
// Lancé par Cloudflare Pages à chaque déploiement (build command : node scripts/build-data.mjs).
// Usage local possible : node scripts/build-data.mjs <dossier contenant les CSV>
import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { buildSia } from './build-sia.mjs';

const SRC = 'https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/';
const local = process.argv[2];

async function load(name) {
  if (local) return readFile(`${local}/${name}`, 'utf8');
  const r = await fetch(SRC + name);
  if (!r.ok) throw new Error(`${name} : HTTP ${r.status}`);
  return r.text();
}

// Lecteur CSV minimal (champs entre guillemets, virgules et guillemets échappés)
function parseCsv(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const head = rows.shift();
  return rows.filter(r => r.length === head.length).map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

const [apCsv, rwCsv, fqCsv] = await Promise.all(['airports.csv', 'runways.csv', 'airport-frequencies.csv'].map(load));
const ap = {};
for (const r of parseCsv(apCsv)) {
  if (r.iso_country !== 'FR') continue;
  if (!['small_airport', 'medium_airport', 'large_airport'].includes(r.type)) continue;
  if (!/^LF[A-Z]{2}$/.test(r.ident)) continue;
  const la = +r.latitude_deg, lo = +r.longitude_deg;
  if (!(la > 41 && la < 51.5 && lo > -5.5 && lo < 10)) continue; // métropole
  ap[r.ident] = { i: r.ident, n: r.name, la: +la.toFixed(5), lo: +lo.toFixed(5), e: Math.round(+r.elevation_ft || 0), t: r.type[0] };
}
for (const r of parseCsv(rwCsv)) {
  const a = ap[r.airport_ident]; if (!a || r.closed === '1') continue;
  (a.r ||= []).push({ le: r.le_ident, he: r.he_ident, L: Math.round((+r.length_ft || 0) * 0.3048), s: r.surface, lh: r.le_heading_degT, hh: r.he_heading_degT });
}
for (const r of parseCsv(fqCsv)) {
  const a = ap[r.airport_ident]; if (!a) continue;
  (a.f ||= []).push({ t: r.type, f: r.frequency_mhz });
}
const out = Object.values(ap).sort((x, y) => x.i.localeCompare(y.i));
if (out.length < 200) throw new Error(`Seulement ${out.length} terrains : source suspecte, déploiement annulé`);
await mkdir('data', { recursive: true });
await writeFile('data/aerodromes.json', JSON.stringify(out));
await writeFile('data/meta.json', JSON.stringify({ builtAt: new Date().toISOString(), count: out.length, source: 'OurAirports' }));
console.log(`data/aerodromes.json : ${out.length} terrains`);

// Espaces aériens et pistes officielles (export XML SIA déposé dans donnees-sia/)
try { await buildSia(); } catch (e) { console.warn('Export SIA non converti : ' + e.message); }
