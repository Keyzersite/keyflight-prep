/* KeyFlight Prep — minimums personnels (onglet Bilan).
   Tu fixes tes limites une fois (vent, rafales, vent de travers et arrière, plafond, visibilité), en solo et
   avec instructeur. Pour chaque terrain de la nav, à l'heure prévue, le site compare la météo (TAF, sinon
   METAR) à tes limites et dit clairement « dans tes limites » ou « hors limites ». */
'use strict';
(function () {
  const A = () => window.KFAPP;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v, d) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : d; };
  const KEY = 'kf.minis';
  const FIELDS = [
    ['wind', 'Vent moyen max', 'kt'], ['gust', 'Rafales max', 'kt'], ['xw', 'Vent de travers max', 'kt'],
    ['tail', 'Vent arrière max', 'kt'], ['ceil', 'Plafond mini', 'ft sol'], ['vis', 'Visibilité mini', 'km']
  ];
  const DEF = { solo: { wind: 20, gust: 25, xw: 10, tail: 5, ceil: 1500, vis: 8 }, dc: { wind: 25, gust: 30, xw: 15, tail: 10, ceil: 1000, vis: 5 } };
  const cfg = (() => { try { const c = JSON.parse(localStorage.getItem(KEY)); if (c && c.solo) return c; } catch (e) { /* */ } return { p: 'solo', solo: { ...DEF.solo }, dc: { ...DEF.dc } }; })();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { /* */ } };
  const lim = () => cfg[cfg.p];

  // conditions à évaluer : TAF à l'heure de passage (et son TEMPO/PROB), sinon METAR si l'heure est proche
  function conds(icao, t) {
    const w = A().wxFor(icao), out = [];
    const h = w.taf && KF.tafHours(w.taf, 40).find(x => t >= x.t.getTime() && t < x.t.getTime() + 36e5);
    if (h) {
      out.push({ src: 'TAF', wind: h.cond.wind, ceil: h.ceiling, vis: h.cond.vis });
      if (h.tmp) out.push({ src: h.tmp.type === 'TEMPO' ? 'TEMPO' : 'PROB ' + (h.tmp.prob || ''), wind: h.tmp.cond.wind, ceil: h.tmp.ceiling, vis: h.tmp.cond.vis, tmp: true });
    } else if (w.metar && Math.abs(t - Date.now()) < 2 * 36e5) out.push({ src: 'METAR', wind: w.metar.wind, ceil: w.metar.ceiling, vis: w.metar.vis });
    else {
      // pas de TAF ni de METAR (petit terrain) : vent du modèle seulement
      const OM = A().OM, m = OM && OM.byKey && OM.byKey['ad:' + icao], sf = m && typeof KFM !== 'undefined' && KFM.surfaceAt(m, t);
      if (sf && Number.isFinite(sf.wspd)) out.push({ src: 'modèle météo (pas de plafond : à vérifier)', wind: { dir: sf.wdir, spd: Math.round(sf.wspd), gust: sf.gust > sf.wspd + 8 ? Math.round(sf.gust) : null }, ceil: null, vis: Number.isFinite(sf.vis) ? sf.vis : NaN, model: true });
    }
    return out;
  }
  function check(ad, c) {
    const L = lim(), items = [], wind = c.wind;
    if (wind) {
      items.push({ k: 'Vent', v: `${wind.dir === null ? 'VRB' : String(wind.dir).padStart(3, '0')}° ${wind.spd} kt`, ko: wind.spd > L.wind, l: L.wind + ' kt' });
      if (wind.gust) items.push({ k: 'Rafales', v: wind.gust + ' kt', ko: wind.gust > L.gust, l: L.gust + ' kt' });
      const comps = KFM.components(ad, wind);
      if (comps.length) {
        // la piste la plus favorable pour tes limites
        const ok = r => r.crossG <= L.xw && (r.head === null || -r.head <= L.tail);
        const r = comps.find(ok) || comps[0];
        items.push({ k: 'Travers', v: `${Math.round(r.crossG)} kt (piste ${r.id})`, ko: r.crossG > L.xw, l: L.xw + ' kt' });
        if (r.head !== null && r.head < -0.5) items.push({ k: 'Arrière', v: `${Math.round(-r.head)} kt (piste ${r.id})`, ko: -r.head > L.tail, l: L.tail + ' kt' });
      }
    }
    if (c.ceil !== null && c.ceil !== undefined) items.push({ k: 'Plafond', v: c.ceil + ' ft', ko: c.ceil < L.ceil, l: L.ceil + ' ft' });
    if (Number.isFinite(c.vis)) items.push({ k: 'Visibilité', v: c.vis >= 9999 ? '10 km et +' : (Math.round(c.vis / 100) / 10).toLocaleString('fr-FR') + ' km', ko: c.vis < L.vis * 1000, l: L.vis + ' km' });
    return items;
  }
  function evaluate() {
    const app = A(), now = Date.now();
    return app.routeAds().filter(a => a.idx >= 0).map(a => {
      const ad = app.AD.byId[a.icao], t = a.eta ? a.eta.getTime() : now;
      const cs = ad ? conds(a.icao, t) : [];
      const res = cs.map(c => ({ c, items: check(ad, c) }));
      const base = res.filter(r => !r.c.tmp), tmp = res.filter(r => r.c.tmp);
      const ko = base.some(r => r.items.some(i => i.ko)), tko = tmp.some(r => r.items.some(i => i.ko));
      return { a, ad, res, verdict: !res.length ? 'na' : ko ? 'ko' : tko ? 'warn' : res.every(r => r.c.model) ? 'part' : 'ok' };
    });
  }

  function card() {
    const host = document.getElementById('bilan'), app = A(); if (!host || !host.firstElementChild || !app || !app.S.pts.length) return;
    let el = document.getElementById('km-card');
    if (!el) { el = document.createElement('section'); el.id = 'km-card'; el.className = 'panel'; const anchor = document.getElementById('ks-sun') || document.getElementById('kr-card') || host.querySelector('.kg-tools'); anchor ? anchor.after(el) : host.appendChild(el); }
    let ev = []; try { ev = evaluate(); } catch (e) { console.error(e); }
    const all = ev.filter(e => e.verdict !== 'na');
    const g = !ev.length ? 'na' : ev.some(e => e.verdict === 'ko') ? 'ko' : ev.some(e => e.verdict === 'warn') ? 'warn' : all.length < ev.length ? 'na' : ev.some(e => e.verdict === 'part') ? 'part' : 'ok';
    const head = { ok: '✅ Dans tes limites', warn: '⚠ Dans tes limites, sauf en TEMPO / PROB', ko: '⛔ Hors de tes limites', na: '❔ Météo incomplète pour juger', part: '✅ Dans tes limites · plafond à vérifier (modèle)' }[g];
    const L = lim(), hm = d => d ? String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') + 'Z' : 'maintenant';
    el.innerHTML = `<h3>🎯 Mes minimums</h3>
      <div class="km-top"><div class="km-seg">${[['solo', 'Solo'], ['dc', 'Avec instructeur']].map(([k, l]) => `<button class="${cfg.p === k ? 'on' : ''}" data-p="${k}">${l}</button>`).join('')}</div>
        <div class="km-verdict km-${g}">${head}</div></div>
      <div class="km-list">${ev.map(e => `<div class="km-ad km-${e.verdict}"><div class="km-h"><b>${esc(e.a.icao)}</b> <small>${esc(e.a.role)} · ${hm(e.a.eta)}</small><span>${{ ok: '✅', warn: '⚠', ko: '⛔', na: '❔', part: '🌬' }[e.verdict]}</span></div>
        ${e.res.length ? e.res.map(r => `<div class="km-src">${esc(r.c.src)}</div><div class="km-items">${r.items.map(i => `<span class="${i.ko ? 'ko' : ''}" title="limite ${esc(i.l)}">${esc(i.k)} <b>${esc(i.v)}</b>${i.ko ? ` <em>> ${esc(i.l)}</em>` : ''}</span>`).join('')}</div>`).join('')
          : '<div class="km-src">Ni TAF ni METAR pour cette heure : juge avec la prévision du modèle et les terrains voisins.</div>'}</div>`).join('')}</div>
      <details class="km-set"><summary>Mes limites · ${cfg.p === 'solo' ? 'solo' : 'avec instructeur'} : vent ${L.wind} kt, rafales ${L.gust}, travers ${L.xw}, arrière ${L.tail}, plafond ${L.ceil} ft, visi ${L.vis} km</summary>
        <div class="km-form">${FIELDS.map(([k, l, u]) => `<label><span>${l}</span><input type="number" inputmode="numeric" data-k="${k}" value="${L[k]}"><small>${u}</small></label>`).join('')}</div>
        <p class="muted small">Vent de travers maximal démontré de l’avion (fiche avion) : ${num(app.ac().xwind, 15)} kt. Tes limites d’élève sont celles que tu fixes avec ton instructeur : elles peuvent être plus basses.</p></details>`;
  }
  const CSS = `
.km-top { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between; }
.km-seg { display: inline-flex; border: 1px solid var(--line); border-radius: 10px; overflow: hidden; } .km-seg button { border: 0; background: var(--surf2); color: var(--ink); padding: 8px 14px; font: 600 14px inherit; cursor: pointer; } .km-seg button.on { background: var(--acc); color: #fff; }
.km-verdict { font-weight: 700; font-size: 16px; padding: 6px 12px; border-radius: 10px; }
.km-ok { --kmc: var(--go); } .km-warn { --kmc: var(--warn); } .km-ko { --kmc: var(--nogo); } .km-na { --kmc: var(--muted); } .km-part { --kmc: var(--go); }
.km-verdict { background: color-mix(in srgb, var(--kmc) 18%, transparent); color: var(--kmc); }
.km-list { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 8px; margin-top: 8px; }
.km-ad { border: 1px solid var(--line); border-left: 4px solid var(--kmc); border-radius: 10px; padding: 8px 10px; display: flex; flex-direction: column; gap: 4px; }
.km-h { display: flex; align-items: center; gap: 6px; } .km-h b { font-family: var(--mono); color: var(--acc); } .km-h small { color: var(--muted); } .km-h span { margin-left: auto; }
.km-src { font-size: 12px; color: var(--muted); }
.km-items { display: flex; flex-wrap: wrap; gap: 4px; } .km-items span { font-size: 13px; padding: 2px 8px; border-radius: 6px; background: var(--surf2); } .km-items span.ko { background: color-mix(in srgb, var(--nogo) 20%, var(--surf2)); } .km-items em { color: var(--nogo); font-style: normal; font-weight: 700; }
.km-set { margin-top: 8px; } .km-set summary { cursor: pointer; color: var(--muted); font-size: 13.5px; }
.km-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; margin: 8px 0; } .km-form label { display: flex; flex-direction: column; gap: 2px; font-size: 13px; } .km-form input { font: 700 16px var(--mono); width: 100%; } .km-form small { color: var(--muted); }`;
  function init() {
    const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
    const host = document.getElementById('bilan');
    if (host) {
      new MutationObserver(() => { if (!document.getElementById('km-card') && host.firstElementChild) card(); }).observe(host, { childList: true });
      host.addEventListener('click', e => { const b = e.target.closest('#km-card [data-p]'); if (b) { cfg.p = b.dataset.p; save(); card(); } });
      host.addEventListener('change', e => { const i = e.target.closest('#km-card [data-k]'); if (i) { lim()[i.dataset.k] = num(i.value, lim()[i.dataset.k]); save(); card(); const d = document.querySelector('#km-card .km-set'); if (d) d.open = true; } });
    }
    window.addEventListener('hashchange', () => { if (location.hash === '#bilan') setTimeout(card, 120); });
    // la météo arrive après coup : on redessine quand elle change
    let sig = '';
    setInterval(() => {
      if (location.hash !== '#bilan' || !A()) return;
      let s = ''; try { s = A().routeAds().map(a => { const w = A().wxFor(a.icao); return a.icao + (w.metar ? w.metar.raw : '') + (w.rawTaf || ''); }).join('|') + (A().OM ? 'om' : ''); } catch (e) { return; }
      if (s !== sig) { sig = s; card(); }
    }, 4000);
    document.addEventListener('kf:route', () => { if (location.hash === '#bilan') card(); });
    if (location.hash === '#bilan') setTimeout(card, 1600);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.KFMIN = { evaluate, card };
})();
