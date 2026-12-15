/* KeyFlight Prep — heures de lever et de coucher du soleil au départ et à l'arrivée (onglet Bilan). */
'use strict';
(function () {
  const A = () => window.KFAPP;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // lever / coucher (minutes UTC depuis 00:00 du jour), algorithme NOAA simplifié, à ±2 min
  function sun(date, lat, lon, rise) {
    const R = Math.PI / 180, d0 = Date.UTC(date.getUTCFullYear(), 0, 1), N = Math.floor((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - d0) / 864e5) + 1;
    const lngH = lon / 15, t = N + ((rise ? 6 : 18) - lngH) / 24, M = 0.9856 * t - 3.289;
    let L = M + 1.916 * Math.sin(M * R) + 0.020 * Math.sin(2 * M * R) + 282.634; L = (L + 360) % 360;
    let RA = Math.atan(0.91764 * Math.tan(L * R)) / R; RA = (RA + 360) % 360;
    RA = (RA + Math.floor(L / 90) * 90 - Math.floor(RA / 90) * 90) / 15;
    const sinD = 0.39782 * Math.sin(L * R), cosD = Math.cos(Math.asin(sinD));
    const cosH = (Math.cos(90.833 * R) - sinD * Math.sin(lat * R)) / (cosD * Math.cos(lat * R));
    if (cosH > 1 || cosH < -1) return null;
    let H = Math.acos(cosH) / R; H = (rise ? 360 - H : H) / 15;
    const T = H + RA - 0.06571 * t - 6.622;
    return ((((T - lngH) % 24) + 24) % 24) * 60;
  }
  const utc = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(Math.round(m % 60) % 60).padStart(2, '0');
  const loc = (day, m) => { const d = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()) + m * 6e4); return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); };

  function card() {
    const host = document.getElementById('bilan'), app = A(); if (!host || !host.firstElementChild || !app) return;
    const pts = app.S.pts; if (!pts.length) return;
    const p = app.params(), day = p.dep ? new Date(p.dep) : new Date();
    const list = [pts[0], pts.length > 1 ? pts[pts.length - 1] : null].filter(Boolean).filter((x, i, a) => i === 0 || (x.lat !== a[0].lat || x.lon !== a[0].lon));
    let el = document.getElementById('ks-sun');
    if (!el) { el = document.createElement('section'); el.id = 'ks-sun'; el.className = 'panel'; const anchor = document.getElementById('kr-card') || host.querySelector('.kg-tools'); anchor ? anchor.after(el) : host.appendChild(el); }
    el.innerHTML = `<h3>☀ Soleil <small class="muted small">${day.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</small></h3>
      <div class="ks-sun">${list.map(x => { const r = sun(day, x.lat, x.lon, true), s = sun(day, x.lat, x.lon, false);
        return `<div><b>${esc(x.icao || x.name)}</b><span>🌅 Lever <b>${r === null ? '—' : loc(day, r)}</b> <small>${r === null ? '' : utc(r) + ' UTC'}</small></span><span>🌇 Coucher <b>${s === null ? '—' : loc(day, s)}</b> <small>${s === null ? '' : utc(s) + ' UTC'}</small></span></div>`; }).join('')}</div>`;
  }
  const CSS = `
.ks-sun { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 8px; }
.ks-sun > div { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border-radius: 10px; background: var(--surf2); }
.ks-sun > div > b { color: var(--acc); font-family: var(--mono); }
.ks-sun span b { font-family: var(--mono); font-size: 18px; } .ks-sun small { color: var(--muted); }
#ks-sun h3 small { font-weight: 500; }`;
  function init() {
    const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
    const host = document.getElementById('bilan');
    if (host) new MutationObserver(() => { if (!document.getElementById('ks-sun') && host.firstElementChild) card(); }).observe(host, { childList: true });
    window.addEventListener('hashchange', () => { if (location.hash === '#bilan') setTimeout(card, 80); });
    document.addEventListener('kf:route', () => { if (location.hash === '#bilan') card(); });
    if (location.hash === '#bilan') setTimeout(card, 1500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.KFSUN = { sun };
})();
