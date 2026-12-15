/* KeyFlight Prep — jour aéronautique au départ et à l'arrivée (onglet Bilan) : de 30 min avant le lever
   à 30 min après le coucher du soleil, plus les heures de lever et de coucher. */
'use strict';
(function () {
  const A = () => window.KFAPP;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function card() {
    const host = document.getElementById('bilan'), app = A(); if (!host || !host.firstElementChild || !app) return;
    const pts = app.S.pts; if (!pts.length) return;
    const p = app.params(), day = p.dep ? new Date(p.dep) : new Date();
    const list = [pts[0], pts.length > 1 ? pts[pts.length - 1] : null].filter(Boolean).filter((x, i, a) => i === 0 || (x.lat !== a[0].lat || x.lon !== a[0].lon));
    let el = document.getElementById('ks-sun');
    if (!el) { el = document.createElement('section'); el.id = 'ks-sun'; el.className = 'panel'; const anchor = document.getElementById('kr-card') || host.querySelector('.kg-tools'); anchor ? anchor.after(el) : host.appendChild(el); }
    const t = d => d ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '—';
    const z = d => d ? String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') + ' UTC' : '';
    el.innerHTML = `<h3>☀ Jour aéronautique <small class="muted small">${day.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</small></h3>
      <div class="ks-sun">${list.map((x, i) => {
        // nuit aéronautique en France : de 30 min après le coucher à 30 min avant le lever (même calcul que le reste du site)
        const s = KF.sun(x.lat, x.lon, day);
        return `<div><b>${esc(x.icao || x.name)} <small>${i === 0 ? 'départ' : 'arrivée'}</small></b>
          <span>☀ Vol possible dès <b>${t(s.nightEnd)}</b> <small>${z(s.nightEnd)}</small></span>
          <span>☾ Posé au plus tard <b>${t(s.nightStart)}</b> <small>${z(s.nightStart)}</small></span>
          <em>Lever ${t(s.rise)} · coucher ${t(s.set)} (heure locale)</em></div>`; }).join('')}</div>
      <p class="muted small">Sans qualification de vol de nuit, tu voles entre 30 min avant le lever et 30 min après le coucher du soleil (nuit aéronautique en France). En hiver, il fait déjà sombre avant la limite : garde de la marge.</p>`;
  }
  const CSS = `
.ks-sun { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 8px; }
.ks-sun > div { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border-radius: 10px; background: var(--surf2); }
.ks-sun > div > b { color: var(--acc); font-family: var(--mono); } .ks-sun > div > b small { color: var(--muted); font: 500 12px inherit; } .ks-sun em { color: var(--muted); font-style: normal; font-size: 12.5px; }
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
})();
