// Cloudflare Pages Function : relais METAR / TAF (NOAA Aviation Weather Center)
// GET /api/wx?ids=LFPA,LFOB  ->  { metar: [...], taf: [...] }
export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const ids = (url.searchParams.get('ids') || '').toUpperCase().replace(/\s+/g, '');
  if (!/^[A-Z0-9]{4}(,[A-Z0-9]{4}){0,29}$/.test(ids)) {
    return json({ error: 'Paramètre ids invalide (codes OACI séparés par des virgules)' }, 400);
  }
  const base = 'https://aviationweather.gov/api/data/';
  const get = async (kind, extra) => {
    const r = await fetch(`${base}${kind}?ids=${ids}&format=json${extra || ''}`, {
      headers: { 'User-Agent': 'KeyFlightPrep/1.0 (personal flight planning tool)' },
      cf: { cacheTtl: 300, cacheEverything: true }
    });
    if (r.status === 204) return [];
    if (!r.ok) throw new Error(kind + ' HTTP ' + r.status);
    return r.json();
  };
  try {
    const [metar, taf] = await Promise.all([get('metar', '&hours=24'), get('taf')]);
    // METAR le plus récent par terrain + historique 24 h (brut, décodé côté page)
    const latest = {}, hist = {};
    for (const m of metar || []) {
      const k = m.icaoId, t = typeof m.obsTime === 'number' ? m.obsTime * 1000 : Date.parse(String(m.reportTime || '').replace(' ', 'T') + 'Z') || 0;
      (hist[k] = hist[k] || []).push({ t, raw: m.rawOb });
      if (!latest[k] || t > latest[k]._t) latest[k] = Object.assign(m, { _t: t });
    }
    for (const k in hist) hist[k].sort((a, b) => a.t - b.t);
    return json({ metar: Object.values(latest), taf: taf || [], hist, fetchedAt: new Date().toISOString() }, 200, 300);
  } catch (e) {
    return json({ error: 'Source météo indisponible : ' + e.message }, 502);
  }
}
function json(obj, status, maxAge) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': maxAge ? `public, max-age=${maxAge}` : 'no-store'
    }
  });
}
