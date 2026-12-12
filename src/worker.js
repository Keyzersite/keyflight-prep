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
    if (url.pathname === '/api/notam') {
      if (request.method !== 'GET') return new Response('Méthode non autorisée', { status: 405 });
      return notam({ request });
    }
    return env.ASSETS.fetch(request);
  }
};
