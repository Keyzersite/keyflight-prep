// Point d'entrée Cloudflare Worker : sert le site (fichiers statiques) et le relais météo /api/wx
import { onRequestGet as wx } from '../functions/api/wx.js';
import { onRequestGet as notam } from '../functions/api/notam.js';
import { vac } from '../functions/api/vac.js';
import { traffic } from '../functions/api/traffic.js';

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
    // synchronisation entre appareils : code perso de 12 caractères
    const sm = url.pathname.match(/^\/api\/sync\/([A-Z0-9]{12})$/);
    if (sm) {
      if (!env.POS) return new Response(JSON.stringify({ error: 'synchro indisponible' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
      return env.POS.get(env.POS.idFromName('sync:' + sm[1])).fetch(request);
    }
    // cartes VAC du SIA (PDF), pour l'affichage sur la carte
    const vm = url.pathname.match(/^\/api\/vac\/([A-Z]{4})$/);
    if (vm) return vac(vm[1]);
    // trafic en direct (OGN + ADS-B)
    if (url.pathname === '/api/traffic') return traffic(request);
    if (url.pathname === '/api/notam') {
      if (request.method !== 'GET') return new Response('Méthode non autorisée', { status: 405 });
      return notam({ request });
    }
    return env.ASSETS.fetch(request);
  }
};

// Durable Object : garde la dernière position d'un appareil (30 min au plus)
// et, pour les codes de synchro, les données partagées entre les appareils d'un même pilote
export class PosRelay {
  constructor(state) { this.state = state; this.last = null; }
  async fetch(request) {
    const h = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    if (new URL(request.url).pathname.startsWith('/api/sync/')) return this.sync(request, h);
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

  // synchro : chaque clé garde { v : valeur, t : heure de modification sur l'appareil, s : heure de réception }
  async sync(request, h) {
    const st = this.state.storage, json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: h });
    if (request.method === 'GET') {
      const since = Number(new URL(request.url).searchParams.get('since')) || 0;
      const all = await st.list({ prefix: 'k:' }), keys = {};
      for (const [k, rec] of all) if ((rec.s || 0) > since) keys[k.slice(2)] = { v: rec.v, t: rec.t };
      return json({ now: Date.now(), keys });
    }
    if (request.method !== 'POST') return json({ error: 'méthode' }, 405);
    const txt = await request.text();
    if (txt.length > 4e6) return json({ error: 'trop volumineux' }, 413);
    let body; try { body = JSON.parse(txt); } catch (e) { return json({ error: 'json' }, 400); }
    const entries = Object.entries((body && body.keys) || {});
    if (entries.length > 40) return json({ error: 'trop de clés' }, 400);
    const now = Date.now();
    for (const [k, rec] of entries) {
      if (!/^kf\.[a-zA-Z0-9.]{1,40}$/.test(k) || !rec || typeof rec.t !== 'number') continue;
      if (rec.v !== null && (typeof rec.v !== 'string' || rec.v.length > 1.5e6)) continue;
      const old = await st.get('k:' + k);
      if (!old || rec.t > old.t) await st.put('k:' + k, { v: rec.v, t: rec.t, s: now });
    }
    return json({ ok: true, now });
  }
}
