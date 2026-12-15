// Trafic en direct autour d'un point : GET /api/traffic?lat=49.1&lon=2.3&r=25 (rayon en NM, 50 max)
// Sources ouvertes : OGN (FLARM, planeurs, ULM, avions équipés) et ADS-B (adsb.lol).
// Indicatif : tous les aéronefs n'y sont pas. Rien n'est stocké.
const UA = { 'User-Agent': 'KeyFlightPrep/1.0 (personal flight planning tool)' };
const KM_NM = 1.852, M_FT = 3.28084, KMH_KT = 1 / 1.852;

async function withTimeout(p, ms) { return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('délai')), ms))]); }

// OGN : <m a="lat,lon,cn,immat,alt_m,hh:mm:ss,age_s,route,vitesse_kmh,vario_ms,type,récepteur,id_flarm,id"/>
export function parseOgn(xml) {
  const out = [];
  for (const m of String(xml).matchAll(/<m a="([^"]*)"/g)) {
    const f = m[1].split(',');
    const lat = +f[0], lon = +f[1];
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    out.push({ id: 'o' + (f[12] || f[13] || f[2]), src: 'OGN', reg: (f[3] || '').trim() || (f[2] || '').trim(), lat, lon,
      alt: Number.isFinite(+f[4]) ? Math.round(+f[4] * M_FT) : null, trk: +f[7] || 0, gs: Number.isFinite(+f[8]) ? Math.round(+f[8] * KMH_KT) : null,
      vs: Number.isFinite(+f[9]) ? Math.round(+f[9] * M_FT * 60) : null, age: +f[6] || 0, type: 'flarm' + (f[10] || '') });
  }
  return out;
}
// ADS-B (format readsb / adsb.lol v2)
export function parseAdsb(j) {
  return ((j && j.ac) || []).filter(a => Number.isFinite(a.lat) && Number.isFinite(a.lon)).map(a => ({
    id: 'a' + a.hex, src: 'ADS-B', reg: (a.r || a.flight || a.hex || '').trim(), lat: a.lat, lon: a.lon,
    alt: a.alt_baro === 'ground' ? 0 : Number.isFinite(a.alt_geom) ? a.alt_geom : Number.isFinite(a.alt_baro) ? a.alt_baro : null,
    trk: a.track || a.true_heading || 0, gs: Number.isFinite(a.gs) ? Math.round(a.gs) : null, vs: Number.isFinite(a.baro_rate) ? a.baro_rate : null,
    age: Math.round(a.seen_pos || a.seen || 0), type: a.t || a.category || '', ground: a.alt_baro === 'ground'
  }));
}

export async function traffic(request) {
  const u = new URL(request.url);
  const lat = +u.searchParams.get('lat'), lon = +u.searchParams.get('lon'), r = Math.min(50, Math.max(5, +u.searchParams.get('r') || 25));
  const h = { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=5' };
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) return new Response('{"error":"position"}', { status: 400, headers: h });
  const dLat = r / 60, dLon = r / 60 / Math.cos(lat * Math.PI / 180);
  const ogn = withTimeout(fetch(`https://live.glidernet.org/lxml.php?a=0&b=${(lat + dLat).toFixed(4)}&c=${(lat - dLat).toFixed(4)}&d=${(lon + dLon).toFixed(4)}&e=${(lon - dLon).toFixed(4)}`, { headers: UA }).then(x => x.ok ? x.text() : '').then(parseOgn), 6000);
  const adsb = withTimeout(fetch(`https://api.adsb.lol/v2/lat/${lat.toFixed(4)}/lon/${lon.toFixed(4)}/dist/${Math.round(r)}`, { headers: UA }).then(x => x.ok ? x.json() : {}).then(parseAdsb), 6000);
  const [a, b] = await Promise.allSettled([ogn, adsb]);
  const list = [], seen = new Set();
  // ADS-B d'abord, puis OGN sans doublon (même immatriculation)
  for (const t of [...(b.status === 'fulfilled' ? b.value : []), ...(a.status === 'fulfilled' ? a.value : [])]) {
    const k = (t.reg || t.id).toUpperCase().replace(/-/g, '');
    if (seen.has(k)) continue; seen.add(k); list.push(t);
  }
  return new Response(JSON.stringify({ now: Date.now(), ac: list, src: { ogn: a.status === 'fulfilled', adsb: b.status === 'fulfilled' } }), { headers: h });
}
