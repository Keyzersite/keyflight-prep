// Point d'entrée Cloudflare Worker : sert le site (fichiers statiques) et le relais météo /api/wx
import { onRequestGet as wx } from '../functions/api/wx.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/wx') {
      if (request.method !== 'GET') return new Response('Méthode non autorisée', { status: 405 });
      return wx({ request });
    }
    return env.ASSETS.fetch(request);
  }
};
