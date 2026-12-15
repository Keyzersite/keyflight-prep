// Trafic en direct autour d'un point : GET /api/traffic?lat=49.1&lon=2.3&r=25 (rayon en NM, 50 max)
// Sources ouvertes : OGN (FLARM, planeurs, ULM, avions équipés) et ADS-B (adsb.lol, sinon airplanes.live, sinon adsb.fi).
// Indicatif : tous les aéronefs n'y sont pas. Rien n'est stocké.
const UA = { 'User-Agent': 'KeyFlightPrep/1.0 (personal flight planning tool)', 'Accept': 'application/json' };
const M_FT = 3.28084, KMH_KT = 1 / 1.852;

async function withTimeout(p, ms) { return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('délai')), ms))]); }

// catégorie d'affichage : light, glider, heli, ulm, para, jet, airliner, heavy, mil, balloon, drone, unknown
const HELI = /^(EC\d|H1[2-6]\d|H\d{3}|AS3\d|AS5\d|AS6\d|R22|R44|R66|B06|B47|B4\d\d|A10\d|A1[1-6]9|AW\d|S76|S92|EH10|NH90|SA3\d|SA34|SA36|ALO\d|BK17|UH\d|CABR|G2CA|EN28|EN48|MI\d|PUMA|TIGR|LYNX)/;
const LIGHT = /^(C1\d\d|C2\d\d|C3\d\d|C4\d\d|P28|PA\d|DR\d|DV\d|BE[1-3]\d|M20|SR2\d|TB\d|TOBA|RALL|DA[24]\d|CAP\d|ATL|AT[3-9]|WT9|TL\d|PIVI|J3|HR\d|R200|R300|R2\d|D140|MCR|AQUI|EVSS|B2[0-9]|S22|SV4|TAMP|DA62|AA5|GLAS|RV\d|C42|DYNA|FDCT|VL3|AR10|E\d{3}A?$)/;
function catFrom(o) {
  const t = (o.t || '').toUpperCase(), c = (o.cat || '').toUpperCase();
  if (HELI.test(t)) return 'heli';
  if (c === 'A7') return 'heli';
  if (c === 'B1') return 'glider';
  if (c === 'B2') return 'balloon';
  if (c === 'B3') return 'para';
  if (c === 'B4') return 'ulm';
  if (c === 'B6') return 'drone';
  if (c === 'A5') return 'heavy';
  if (c === 'A3' || c === 'A4') return 'airliner';
  if (c === 'A6') return 'mil';
  if (c === 'A2') return 'jet';
  if (c === 'A1' || LIGHT.test(t)) return 'light';
  return 'unknown';
}
// codes OGN : 1 planeur, 2 remorqueur, 3 hélico, 4 parachutiste, 5 avion largueur, 6 delta, 7 parapente,
// 8 avion à moteur, 9 avion à réaction, 11 ballon, 12 dirigeable, 13 drone
const OGN_CAT = { 1: 'glider', 2: 'light', 3: 'heli', 4: 'para', 5: 'light', 6: 'ulm', 7: 'para', 8: 'light', 9: 'jet', 11: 'balloon', 12: 'balloon', 13: 'drone' };

// OGN : <m a="lat,lon,cn,immat,alt_m,hh:mm:ss,age_s,route,vitesse_kmh,vario_ms,type,récepteur,id_flarm,id"/>
export function parseOgn(xml) {
  const out = [];
  for (const m of String(xml).matchAll(/<m a="([^"]*)"/g)) {
    const f = m[1].split(',');
    const lat = +f[0], lon = +f[1];
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const gs = Number.isFinite(+f[8]) ? Math.round(+f[8] * KMH_KT) : null, alt = Number.isFinite(+f[4]) ? Math.round(+f[4] * M_FT) : null;
    let cat = OGN_CAT[+f[10]] || 'unknown';
    if (cat === 'jet' && gs !== null && gs > 260 && alt > 9000) cat = 'airliner'; // jet rapide et haut : probablement un avion de ligne
    if (cat === 'unknown' && gs !== null && gs > 280) cat = 'airliner';
    if (+f[10] === 14) continue; // balise fixe
    out.push({ id: 'o' + (f[12] || f[13] || f[2]), src: 'OGN', reg: (f[3] || '').trim() || (f[2] || '').trim(), lat, lon,
      alt, trk: +f[7] || 0, gs, vs: Number.isFinite(+f[9]) ? Math.round(+f[9] * M_FT * 60) : null, age: +f[6] || 0, type: '', cat });
  }
  return out;
}
// ADS-B (format readsb : adsb.lol, airplanes.live, adsb.fi)
export function parseAdsb(j) {
  return ((j && (j.ac || j.aircraft)) || []).filter(a => Number.isFinite(a.lat) && Number.isFinite(a.lon) && !/^C/.test(a.category || '')).map(a => ({
    id: 'a' + a.hex, src: 'ADS-B', reg: (a.r || a.flight || a.hex || '').trim(), call: (a.flight || '').trim(), lat: a.lat, lon: a.lon,
    alt: a.alt_baro === 'ground' ? 0 : Number.isFinite(a.alt_baro) ? a.alt_baro : Number.isFinite(a.alt_geom) ? a.alt_geom : null,
    trk: a.track ?? a.true_heading ?? 0, gs: Number.isFinite(a.gs) ? Math.round(a.gs) : null, vs: Number.isFinite(a.baro_rate) ? a.baro_rate : null,
    age: Math.round(a.seen_pos ?? a.seen ?? 0), type: a.t || '', desc: a.desc || '', cat: catFrom({ t: a.t, cat: a.category }), ground: a.alt_baro === 'ground'
  }));
}
async function adsb(lat, lon, r) {
  const L = lat.toFixed(4), O = lon.toFixed(4), R = Math.round(r), why = [];
  for (const url of [`https://api.adsb.lol/v2/lat/${L}/lon/${O}/dist/${R}`, `https://api.airplanes.live/v2/point/${L}/${O}/${R}`, `https://opendata.adsb.fi/api/v2/lat/${L}/lon/${O}/dist/${R}`]) {
    const host = new URL(url).host;
    try {
      const x = await withTimeout(fetch(url, { headers: UA }), 5000);
      if (!x.ok) { why.push(host + ' ' + x.status); continue; }
      const list = parseAdsb(await x.json());
      return { list, host, why };
    } catch (e) { why.push(host + ' ' + e.message); }
  }
  return { list: [], host: null, why };
}

export async function traffic(request) {
  const u = new URL(request.url);
  const lat = +u.searchParams.get('lat'), lon = +u.searchParams.get('lon'), r = Math.min(50, Math.max(5, +u.searchParams.get('r') || 25));
  const h = { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=5' };
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) return new Response('{"error":"position"}', { status: 400, headers: h });
  const dLat = r / 60, dLon = r / 60 / Math.cos(lat * Math.PI / 180);
  // petit cache partagé (8 s) par zone : moins d'appels aux sources, qui limitent le nombre de requêtes
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const ck = new Request(`https://cache.keyflight/traffic/${(Math.round(lat * 20) / 20).toFixed(2)}/${(Math.round(lon * 20) / 20).toFixed(2)}/${r}`);
  if (cache) { const hit = await cache.match(ck); if (hit) return new Response(hit.body, { headers: h }); }
  const ogn = withTimeout(fetch(`https://live.glidernet.org/lxml.php?a=0&b=${(lat + dLat).toFixed(4)}&c=${(lat - dLat).toFixed(4)}&d=${(lon + dLon).toFixed(4)}&e=${(lon - dLon).toFixed(4)}`, { headers: { ...UA, Accept: 'text/xml,*/*' } })
    .then(x => { if (!x.ok) throw new Error('HTTP ' + x.status); return x.text(); }).then(parseOgn), 8000);
  const [a, b] = await Promise.allSettled([ogn, adsb(lat, lon, r)]);
  const A = b.status === 'fulfilled' ? b.value : { list: [], host: null, why: [String(b.reason)] };
  const list = [], seen = new Map();
  const key = t => (t.reg || t.id).toUpperCase().replace(/[^A-Z0-9]/g, '');
  // ADS-B d'abord (meilleure identification du type), puis OGN sans doublon (même immatriculation)
  for (const t of [...A.list, ...(a.status === 'fulfilled' ? a.value : [])]) {
    const k = key(t);
    if (seen.has(k)) { const o = seen.get(k); if (o.cat === 'unknown' && t.cat !== 'unknown') o.cat = t.cat; continue; }
    seen.set(k, t); list.push(t);
  }
  const body = JSON.stringify({ now: Date.now(), ac: list, src: { ogn: a.status === 'fulfilled', ognErr: a.status === 'rejected' ? String(a.reason && a.reason.message || a.reason) : '', adsb: A.host, adsbErr: A.why } });
  if (cache && list.length) await cache.put(ck, new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=8' } })).catch(() => {});
  return new Response(body, { headers: h });
}
