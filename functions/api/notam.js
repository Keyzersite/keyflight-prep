// Relais NOTAM : interroge le service NOTAM public de la FAA (qui reçoit les NOTAM internationaux, dont la France)
// GET /api/notam?ids=LFPA,LFOB,LFFF  ->  { notams: [{ raw, loc }], source, fetchedAt }
const UA = { 'User-Agent': 'KeyFlightPrep/1.0 (personal flight planning tool)' };

function decode(s) {
  return s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\r/g, '').trim();
}

async function fromSearch(ids) {
  // recherche NOTAM de la FAA (JSON)
  const out = [];
  for (const id of ids) {
    const body = new URLSearchParams({ searchType: '0', designatorsForLocation: id, designatorForAccountable: '', latDegrees: '', latMinutes: '0', latSeconds: '0', longDegrees: '', longMinutes: '0', longSeconds: '0', radius: '10', sortColumns: '5 false', sortDirection: 'true', designatorForNotamNumberSearch: '', notamNumber: '', radiusSearchOnDesignator: 'false', radiusSearchDesignator: '', latitudeDirection: 'N', longitudeDirection: 'W', freeFormText: '', flightPathText: '', flightPathDivertAirfields: '', flightPathBuffer: '4', flightPathIncludeNavaids: 'true', flightPathIncludeArtcc: 'false', flightPathIncludeTfr: 'true', flightPathIncludeRegulatory: 'false', flightPathResultsType: 'All NOTAMs', archiveDate: '', archiveDesignator: '', offset: '0', notamsOnly: 'false', filters: '', minRunwayLength: '', minRunwayWidth: '', runwaySurfaceTypes: '', predefinedAbraka: '', predefinedDuplicateFilter: '', shapeDataFromServer: '' });
    const r = await fetch('https://notams.aim.faa.gov/notamSearch/search', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/x-www-form-urlencoded' }, UA), body, cf: { cacheTtl: 600, cacheEverything: true } });
    if (!r.ok) throw new Error('search HTTP ' + r.status);
    const j = await r.json();
    for (const n of j.notamList || []) if (n.icaoMessage) out.push({ raw: String(n.icaoMessage).trim(), loc: n.icaoId || id });
  }
  return out;
}

async function fromDins(ids) {
  // service DINS (texte brut au format OACI dans des blocs <PRE>)
  const u = 'https://www.notams.faa.gov/dinsQueryWeb/queryRetrievalMapAction.do?reportType=Raw&retrieveLocId=' + encodeURIComponent(ids.join(' ')) + '&actionType=notamRetrievalByICAOs&submit=View+NOTAMs';
  const r = await fetch(u, { headers: UA, cf: { cacheTtl: 600, cacheEverything: true } });
  if (!r.ok) throw new Error('DINS HTTP ' + r.status);
  const html = await r.text();
  const out = [];
  for (const m of html.matchAll(/<PRE>([\s\S]*?)<\/PRE>/gi)) {
    const raw = decode(m[1]);
    if (/\b[A-Z]\d{4}\/\d{2}\b/.test(raw)) out.push({ raw, loc: (raw.match(/A\)\s*([A-Z]{4})/) || [])[1] || '' });
  }
  return out;
}

export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const ids = (url.searchParams.get('ids') || '').toUpperCase().replace(/\s+/g, '').split(',').filter(x => /^[A-Z]{4}$/.test(x)).slice(0, 40);
  if (!ids.length) return json({ error: 'Paramètre ids invalide' }, 400);
  const errors = [];
  for (const [name, fn] of [['DINS', fromDins], ['FAA NOTAM Search', fromSearch]]) {
    try {
      const notams = await fn(ids);
      if (notams.length) return json({ notams, source: name, fetchedAt: new Date().toISOString() }, 200, 600);
      errors.push(name + ' : aucun NOTAM');
    } catch (e) { errors.push(name + ' : ' + e.message); }
  }
  return json({ notams: [], source: null, errors, fetchedAt: new Date().toISOString() }, 200, 120);
}

function json(obj, status, maxAge) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': maxAge ? `public, max-age=${maxAge}` : 'no-store' } });
}
