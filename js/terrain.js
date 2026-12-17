/* KeyFlight Prep — fiche pratique des terrains de la nav (onglet Bilan) et de la carte.
   Pour chaque terrain, à l'heure prévue : risque de givrage carburateur (température et point de rosée,
   d'après le graphique de givrage carburateur de la CAA, Safety Sense 14), lien vers la VAC, et lien vers
   une fiche pratique externe (webcams, carburant disponible, restaurant, contacts). */
'use strict';
(function () {
  const A = () => window.KFAPP;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const infoUrl = icao => 'https://map.aerobreak.com/aerodrome-' + encodeURIComponent(icao) + '.html';

  // humidité relative (formule de Magnus)
  const rh = (t, td) => 100 * Math.exp(17.625 * td / (243.04 + td)) / Math.exp(17.625 * t / (243.04 + t));
  // zones approchées du graphique CAA (température / humidité)
  function carbIce(t, td) {
    if (!Number.isFinite(t) || !Number.isFinite(td)) return null;
    const h = rh(t, Math.min(td, t));
    if (t >= -5 && t <= 20 && h >= 80) return { lvl: 3, txt: 'Fort à toute puissance', tip: 'Réchauffage carbu régulier, même en croisière ; à fond avant de réduire et pendant la descente.' };
    if (t >= -10 && t <= 30 && h >= 60) return { lvl: 2, txt: 'Modéré en croisière, fort en descente', tip: 'Réchauffage carbu avant toute réduction de puissance et en descente, vérifier régulièrement en croisière.' };
    if (t >= -10 && t <= 30 && h >= 45) return { lvl: 1, txt: 'Fort en descente (gaz réduits)', tip: 'Réchauffage carbu avant de réduire et pendant la descente.' };
    if (t >= -15 && t <= 35 && h >= 30) return { lvl: 1, txt: 'Léger', tip: 'Surveille les signes (baisse de régime) et applique le réchauffage au moindre doute.' };
    return { lvl: 0, txt: 'Faible', tip: 'Garde le réflexe du réchauffage carbu avant la réduction des gaz.' };
  }
  // température et point de rosée à l'heure prévue : METAR si proche, sinon modèle
  function tempsAt(icao, t) {
    const app = A(), w = app.wxFor(icao), now = Date.now();
    if (w.metar && Number.isFinite(w.metar.temp) && Number.isFinite(w.metar.dew) && Math.abs(t - now) < 2 * 36e5) return { t: w.metar.temp, td: w.metar.dew, src: 'METAR' };
    const OM = app.OM, m = OM && OM.byKey && OM.byKey['ad:' + icao], s = m && typeof KFM !== 'undefined' && KFM.surfaceAt(m, t);
    if (s && Number.isFinite(s.temp) && Number.isFinite(s.dew)) return { t: Math.round(s.temp), td: Math.round(s.dew), src: 'modèle' };
    return null;
  }
  function card() {
    const host = document.getElementById('bilan'), app = A(); if (!host || !host.firstElementChild || !app || !app.S.pts.length) return;
    let el = document.getElementById('kt-card');
    if (!el) { el = document.createElement('section'); el.id = 'kt-card'; el.className = 'panel'; const anchor = document.getElementById('km-card') || document.getElementById('ks-sun') || host.querySelector('.kg-tools'); anchor ? anchor.after(el) : host.appendChild(el); }
    const hm = d => d ? String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') + 'Z' : 'maintenant';
    const ads = app.routeAds().filter((a, i, all) => all.findIndex(b => b.icao === a.icao && b.role === a.role) === i);
    el.innerHTML = `<h3>🛩 Terrains de la nav</h3><div class="kt-list">${ads.map(a => {
      const ad = app.AD.byId[a.icao]; if (!ad) return '';
      const tt = tempsAt(a.icao, a.eta ? a.eta.getTime() : Date.now()), ice = tt && carbIce(tt.t, tt.td);
      return `<div class="kt-ad"><div class="kt-h"><b>${esc(a.icao)}</b> <span>${esc(ad.n)}</span><small>${esc(a.role)} · ${hm(a.eta)}</small></div>
        <div class="kt-ice kt-i${ice ? ice.lvl : 'x'}"><span>❄ Givrage carbu</span><b>${ice ? esc(ice.txt) : 'données manquantes'}</b>
          ${ice ? `<small>${tt.t}°C / rosée ${tt.td}°C (${tt.src}) · humidité ${Math.round(rh(tt.t, Math.min(tt.td, tt.t)))} %</small><em>${esc(ice.tip)}</em>` : ''}</div>
        <div class="kt-act"><button class="btn sm" data-ktvac="${esc(a.icao)}">📄 VAC</button>
          <a class="btn sm" href="${infoUrl(a.icao)}" target="_blank" rel="noopener" title="Webcams, carburant, restaurant, contacts">📷 Webcams, carburant, infos ↗</a></div></div>`;
    }).join('')}</div>
    <p class="muted small">Givrage carburateur : zones approchées du graphique de la CAA (Safety Sense 14), selon la température et le point de rosée prévus. Le givrage peut survenir jusqu’à +30 °C par air humide : dans le doute, réchauffage carbu. Fiche pratique : site externe non officiel (webcams, carburant, restaurant), à recouper avec la VAC et l’exploitant.</p>`;
  }

  // popup des terrains sur la carte : lien vers la fiche pratique
  function hookPopups() {
    const app = A(); if (!app || !app.map) return setTimeout(hookPopups, 400);
    app.map.on('popupopen', e => {
      const el = e.popup.getElement && e.popup.getElement(), pop = el && el.querySelector('.pop'), act = pop && pop.querySelector('.pop-act');
      const icao = pop && pop.querySelector('b') && pop.querySelector('b').textContent.trim();
      if (!act || !/^[A-Z]{4}$/.test(icao || '') || act.querySelector('[data-ktinfo]')) return;
      const a = document.createElement('a'); a.className = 'btn sm'; a.dataset.ktinfo = '1'; a.href = infoUrl(icao); a.target = '_blank'; a.rel = 'noopener';
      a.textContent = '📷 Webcams, infos ↗'; a.title = 'Webcams, carburant, restaurant, contacts (site externe)';
      act.appendChild(a);
    });
  }

  const CSS = `
.kt-list { display: grid; grid-template-columns: repeat(auto-fit, minmax(270px, 1fr)); gap: 8px; }
.kt-ad { border: 1px solid var(--line); border-radius: 10px; padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; }
.kt-h { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px; } .kt-h b { font-family: var(--mono); color: var(--acc); } .kt-h small { color: var(--muted); margin-left: auto; }
.kt-ice { border-radius: 8px; padding: 6px 10px; display: flex; flex-direction: column; background: var(--surf2); border-left: 4px solid var(--kic); }
.kt-ice span { font-size: 12px; color: var(--muted); } .kt-ice b { color: var(--kic); } .kt-ice small { color: var(--muted); font-size: 12px; } .kt-ice em { font-style: normal; font-size: 12.5px; }
.kt-i0 { --kic: var(--go); } .kt-i1 { --kic: var(--warn); } .kt-i2 { --kic: #e2570f; } .kt-i3 { --kic: var(--nogo); } .kt-ix { --kic: var(--muted); }
.kt-act { display: flex; flex-wrap: wrap; gap: 6px; }
.leaflet-popup .pop-act { flex-wrap: wrap; }
.leaflet-popup .pop-act .btn { flex: 1 1 auto; justify-content: center; text-align: center; white-space: nowrap; }
.leaflet-popup .pop-act [data-ktinfo] { flex-basis: 100%; }`;
  function init() {
    const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
    const host = document.getElementById('bilan');
    if (host) {
      new MutationObserver(() => { if (!document.getElementById('kt-card') && host.firstElementChild) card(); }).observe(host, { childList: true });
      host.addEventListener('click', e => { const b = e.target.closest('[data-ktvac]'); if (b && window.KFVAC) KFVAC.viewer(b.dataset.ktvac); });
    }
    window.addEventListener('hashchange', () => { if (location.hash === '#bilan') setTimeout(card, 150); });
    document.addEventListener('kf:route', () => { if (location.hash === '#bilan') card(); });
    // la météo arrive après coup : on redessine quand elle change
    let sig = '';
    setInterval(() => {
      if (location.hash !== '#bilan' || !A()) return;
      let s = ''; try { s = A().routeAds().map(a => { const w = A().wxFor(a.icao); return a.icao + (w.metar ? w.metar.raw : ''); }).join('|') + (A().OM ? 'om' : ''); } catch (e) { return; }
      if (s !== sig) { sig = s; card(); }
    }, 4000);
    if (location.hash === '#bilan') setTimeout(card, 1700);
    hookPopups();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.KFTER = { carbIce, card };
})();
