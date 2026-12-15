// Relais des cartes VAC officielles du SIA (PDF) : GET /api/vac/LFPA
// Le cycle AIRAC en vigueur est calculé ici ; si le PDF n'y est pas encore, on prend le cycle précédent.
const AIRAC_REF = Date.UTC(2026, 10, 26); // 26 NOV 2026
const MOIS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
function cycle(offset) {
  const n = Math.floor((Date.now() - AIRAC_REF) / (28 * 864e5)) + offset;
  const d = new Date(AIRAC_REF + n * 28 * 864e5);
  return String(d.getUTCDate()).padStart(2, '0') + '_' + MOIS[d.getUTCMonth()] + '_' + d.getUTCFullYear();
}
export async function vac(icao) {
  if (!/^LF[A-Z]{2}$/.test(icao)) return new Response('Code OACI invalide', { status: 400 });
  for (const off of [0, -1]) {
    const c = cycle(off);
    const url = `https://www.sia.aviation-civile.gouv.fr/media/dvd/eAIP_${c}/Atlas-VAC/PDF_AIPparSSection/VAC/AD/AD-2.${icao}.pdf`;
    let r;
    try { r = await fetch(url, { headers: { 'User-Agent': 'KeyFlightPrep/1.0 (personal flight planning tool)' }, cf: { cacheTtl: 86400, cacheEverything: true } }); } catch (e) { continue; }
    const type = r.headers.get('content-type') || '';
    if (r.ok && type.includes('pdf')) {
      return new Response(r.body, { headers: { 'Content-Type': 'application/pdf', 'Cache-Control': 'public, max-age=21600', 'X-AIRAC': c, 'Access-Control-Expose-Headers': 'X-AIRAC' } });
    }
  }
  return new Response('VAC introuvable pour ' + icao, { status: 404 });
}
