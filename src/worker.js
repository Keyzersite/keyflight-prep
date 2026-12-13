// Point d'entrée Cloudflare Worker : sert le site (fichiers statiques) et le relais météo /api/wx
import { onRequestGet as wx } from '../functions/api/wx.js';
import { onRequestGet as notam } from '../functions/api/notam.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/wx') {
      if (request.method !== 'GET') return new Response('Méthode non autorisée', { status: 405 });
      return wx({ request });
    }
    // relais de position : un téléphone avec GPS envoie, une tablette sans GPS lit (code de 6 caractères)
    const pm = url.pathname.match(/^\/api\/pos\/([A-Z0-9]{6})$/);
    if (pm) {
      if (!env.POS) return new Response(JSON.stringify({ error: 'relais indisponible' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
      const stub = env.POS.get(env.POS.idFromName(pm[1]));
      return stub.fetch(request);
    }
    if (url.pathname === '/api/notam') {
      if (request.method !== 'GET') return new Response('Méthode non autorisée', { status: 405 });
      return notam({ request });
    }
    return env.ASSETS.fetch(request);
  }
};

// Durable Object : garde la dernière position d'un appareil (30 min au plus)
export class PosRelay {
  constructor(state) { this.state = state; this.last = null; }
  async fetch(request) {
    const h = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    if (request.method === 'POST') {
      let p; try { p = await request.json(); } catch (e) { return new Response('{"error":"json"}', { status: 400, headers: h }); }
      const ok = n => typeof n === 'number' && Number.isFinite(n);
      if (!ok(p.lat) || !ok(p.lon) || Math.abs(p.lat) > 90 || Math.abs(p.lon) > 180) return new Response('{"error":"position"}', { status: 400, headers: h });
      this.last = { lat: p.lat, lon: p.lon, alt: ok(p.alt) ? p.alt : null, spd: ok(p.spd) ? p.spd : null, hdg: ok(p.hdg) ? p.hdg : null, acc: ok(p.acc) ? p.acc : null, t: ok(p.t) ? p.t : Date.now(), rx: Date.now() };
      await this.state.storage.put('last', this.last);
      return new Response('{"ok":true}', { headers: h });
    }
    if (!this.last) this.last = await this.state.storage.get('last') || null;
    if (!this.last || Date.now() - this.last.rx > 30 * 60e3) return new Response('{"pos":null}', { headers: h });
    return new Response(JSON.stringify({ pos: this.last, now: Date.now() }), { headers: h });
  }
}
