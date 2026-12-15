/* KeyFlight Prep — trafic en direct sur la carte (OGN/FLARM + ADS-B), via /api/traffic.
   Indicatif seulement : beaucoup d'avions n'émettent ni FLARM ni ADS-B. Ne remplace jamais la veille visuelle. */
'use strict';
(function () {
  const A = () => window.KFAPP;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let on = false; try { on = localStorage.getItem('kf.traffic') === '1'; } catch (e) { /* */ }
  let map = null, layer = null, timer = 0, last = null, err = 0;
  // réglages : plafond d'affichage (ft, 0 = tout) et rayon de recherche (NM)
  const cfg = Object.assign({ ceil: 20000, r: 25 }, (() => { try { return JSON.parse(localStorage.getItem('kf.trafficCfg')) || {}; } catch (e) { return {}; } })());
  const saveCfg = () => { try { localStorage.setItem('kf.trafficCfg', JSON.stringify(cfg)); } catch (e) { /* */ } };
  const visible = t => !t.ground && !(t.gs !== null && t.gs < 25) && t.age <= 120 && !(cfg.ceil && t.alt !== null && t.alt > cfg.ceil);
  const warned = new Map();

  // position et altitude de l'avion (suivi de vol en cours), sinon centre de la carte
  function own() {
    try {
      const t = JSON.parse(localStorage.getItem('kf.trace') || 'null'), p = t && t.pts && t.pts[t.pts.length - 1];
      if (p && Date.now() - p[3] < 30e3 && document.body.classList.contains('kfv-on')) return { lat: p[0], lon: p[1], alt: p[2] };
    } catch (e) { /* */ }
    return null;
  }
  async function poll() {
    clearTimeout(timer);
    if (!on || !map) return;
    if (document.visibilityState === 'visible') {
      const me = own(), c = me || map.getCenter(), lat = me ? me.lat : c.lat, lon = me ? me.lon : c.lng;
      try {
        const r = await fetch(`api/traffic?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&r=${cfg.r}`, { cache: 'no-store' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        last = await r.json(); err = 0;
        if (!last.src || !last.src.adsb) await directAdsb(lat, lon); // le relais n'a pas eu l'ADS-B : on le demande depuis l'appareil
        draw(me);
      } catch (e) { if (++err === 2) toast('📡 Trafic indisponible pour le moment (réseau)'); setBtn(); }
    }
    timer = setTimeout(poll, document.body.classList.contains('kfv-on') ? 8000 : 15000);
  }
  // ADS-B demandé directement par le navigateur quand les sources refusent le relais (limites de requêtes)
  const HELI = /^(EC\d|H1[2-6]\d|H\d{3}|AS3\d|AS5\d|AS6\d|R22|R44|R66|B06|B47|B4\d\d|A10\d|A1[1-6]9|AW\d|S76|S92|EH10|NH90|SA3\d|BK17|UH\d|CABR|G2CA|EN28|EN48|MI\d|PUMA|TIGR|LYNX)/;
  const LIGHT = /^(C1\d\d|C2\d\d|P28|PA\d|DR\d|DV\d|BE[1-3]\d|M20|SR2\d|TB\d|TOBA|RALL|DA[24]\d|CAP\d|ATL|AT[3-9]|WT9|TL\d|PIVI|J3|HR\d|R2\d|D140|MCR|EVSS|S22|SV4|RV\d|C42|DYNA|VL3)/;
  const CATS = { A7: 'heli', B1: 'glider', B2: 'balloon', B3: 'para', B4: 'ulm', B6: 'drone', A5: 'heavy', A3: 'airliner', A4: 'airliner', A6: 'mil', A2: 'jet', A1: 'light' };
  let directOff = 0;
  async function directAdsb(lat, lon) {
    if (Date.now() < directOff) return;
    const L = lat.toFixed(4), O = lon.toFixed(4), R = cfg.r;
    for (const url of [`https://api.adsb.lol/v2/lat/${L}/lon/${O}/dist/${R}`, `https://api.airplanes.live/v2/point/${L}/${O}/${R}`]) {
      try {
        const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 5000);
        const x = await fetch(url, { signal: ctl.signal }); clearTimeout(to);
        if (!x.ok) continue;
        const j = await x.json();
        const add = (j.ac || j.aircraft || []).filter(a => Number.isFinite(a.lat) && Number.isFinite(a.lon) && !/^C/.test(a.category || '')).map(a => {
          const t = (a.t || '').toUpperCase();
          return { id: 'a' + a.hex, src: 'ADS-B', reg: (a.r || a.flight || a.hex || '').trim(), call: (a.flight || '').trim(), lat: a.lat, lon: a.lon,
            alt: a.alt_baro === 'ground' ? 0 : Number.isFinite(a.alt_baro) ? a.alt_baro : Number.isFinite(a.alt_geom) ? a.alt_geom : null,
            trk: a.track ?? a.true_heading ?? 0, gs: Number.isFinite(a.gs) ? Math.round(a.gs) : null, age: Math.round(a.seen_pos ?? a.seen ?? 0), type: a.t || '', desc: a.desc || '',
            cat: HELI.test(t) ? 'heli' : CATS[(a.category || '').toUpperCase()] || (LIGHT.test(t) ? 'light' : 'unknown'), ground: a.alt_baro === 'ground' };
        });
        // l'ADS-B identifie mieux le type : il remplace l'entrée OGN du même avion
        const byReg = new Map(add.map(t => [(t.reg || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), t]));
        last.ac = [...add, ...last.ac.filter(t => !byReg.has((t.reg || '').toUpperCase().replace(/[^A-Z0-9]/g, '')))];
        last.src = Object.assign(last.src || {}, { adsb: new URL(url).host + ' (appareil)' });
        return;
      } catch (e) { /* source suivante */ }
    }
    directOff = Date.now() + 60e3; // aucune source : on réessaie dans une minute
  }

  // silhouettes vues de dessus, nez vers le haut (viewBox 32×32) et taille à l'écran selon la catégorie
  const SHAPES = {
    light: { s: 26, d: 'M15 3.5c0-.8.4-1.5 1-1.5s1 .7 1 1.5V9h12v3.2l-12 1.3-.4 8.6 4.4.9v2.3l-5 .5-1 2-1-2-5-.5V23l4.4-.9-.4-8.6L3 12.2V9h12z' },
    glider: { s: 30, d: 'M15.4 4.5c0-.8.3-1.5.6-1.5s.6.7.6 1.5l.4 6.3 14.6 1.3v1.6l-14.6.9-.3 10.2 4.1.5v1.6h-9.6v-1.6l4.1-.5-.3-10.2L.4 13.7v-1.6L15 10.8z' },
    ulm: { s: 24, d: 'M16 6 30 20v2.4l-12.5-4.8-.5 7.4 2.6 1.6V28L16 27l-3.6 1v-1.4l2.6-1.6-.5-7.4L2 22.4V20z' },
    jet: { s: 30, d: 'M16 2c1 0 1.6 1.6 1.6 4v6.2l10 5.6v2.6l-10-3.2-.4 6.4 3.2 2.6v1.8L16 27l-4.4 1v-1.8l3.2-2.6-.4-6.4-10 3.2v-2.6l10-5.6V6C14.4 3.6 15 2 16 2z' },
    airliner: { s: 38, d: 'M16 1.5c1.1 0 1.8 1.8 1.8 4.2v6.4L30 19v2.6l-12.2-3.6-.5 6.8 3.6 2.8V29L16 27.8 11.1 29v-1.4l3.6-2.8-.5-6.8L2 21.6V19l12.2-6.9V5.7c0-2.4.7-4.2 1.8-4.2zM8.4 15.6h2.2v3.8H8.4zM21.4 15.6h2.2v3.8h-2.2z' },
    heavy: { s: 46, d: 'M16 1c1.2 0 1.9 1.9 1.9 4.4v6.4L31 19.4v2.8l-13.1-3.9-.5 7 3.8 2.9v1.5L16 28.4l-5.2 1.3v-1.5l3.8-2.9-.5-7L1 22.2v-2.8l13.1-7.6V5.4C14.1 2.9 14.8 1 16 1zM9.3 15.2h1.9v3.3H9.3zM5.3 17.6h1.9v3.3H5.3zM20.8 15.2h1.9v3.3h-1.9zM24.8 17.6h1.9v3.3h-1.9z' },
    mil: { s: 30, d: 'M16 1.5c.9 0 1.5 2 1.5 4.5v4l11.5 11v2.6l-11.5-4-.4 3.6 4.4 3.3v2l-5.5-1.4-5.5 1.4v-2l4.4-3.3-.4-3.6L3 23.6V21l11.5-11V6c0-2.5.6-4.5 1.5-4.5z' },
    heli: { s: 32, rotor: true, d: 'M16 5.5c2.2 0 3.8 2.4 3.8 5.8s-1.6 5.6-3.8 5.6-3.8-2.2-3.8-5.6 1.6-5.8 3.8-5.8zM15.2 16.5h1.6V26h-1.6zM12.5 25.3h7v1.5h-7z' },
    para: { s: 28, d: 'M3 12.5C6.5 7.5 25.5 7.5 29 12.5l-1.6 2.6C23.4 11 8.6 11 4.6 15.1zM14 21.5a2 2 0 1 0 4 0 2 2 0 1 0-4 0z', lines: true },
    balloon: { s: 24, d: 'M16 4a11 11 0 1 1 0 22 11 11 0 1 1 0-22z' },
    drone: { s: 22, d: 'M15 14h2v4h-2zM6.5 6.5a3.5 3.5 0 1 1 0 .01zM25.5 6.5a3.5 3.5 0 1 1 0 .01zM6.5 25.5a3.5 3.5 0 1 1 0 .01zM25.5 25.5a3.5 3.5 0 1 1 0 .01zM8 9.2l1.4-1.4 6.6 6.6 6.6-6.6 1.4 1.4-6.6 6.6 6.6 6.6-1.4 1.4-6.6-6.6-6.6 6.6L8 22.6l6.6-6.6z' },
    unknown: { s: 26, d: 'M16 3l4 12 9 4v2.6l-9-1.4-1.3 6.4 2.6 2.4V30L16 28.7 11.7 30v-1l2.6-2.4-1.3-6.4-9 1.4V19l9-4z' }
  };
  const NAMES = { light: 'Avion léger', glider: 'Planeur', ulm: 'ULM / delta', jet: 'Jet d’affaires', airliner: 'Avion de ligne', heavy: 'Gros porteur', mil: 'Militaire', heli: 'Hélicoptère', para: 'Parapente / para', balloon: 'Ballon', drone: 'Drone', unknown: 'Type inconnu' };
  function svg(cat, trk) {
    const S = SHAPES[cat] || SHAPES.unknown, rot = cat === 'balloon' || cat === 'drone' ? 0 : Math.round(trk || 0);
    return `<svg viewBox="0 0 32 32" width="${S.s}" height="${S.s}" style="transform:rotate(${rot}deg)">${S.rotor ? '<circle cx="16" cy="11.3" r="10" class="kt-rot"/>' : ''}${S.lines ? '<path d="M5 14.5 15 21M27 14.5 17 21M10.5 11.5 15.3 20M21.5 11.5 16.7 20" class="kt-ln"/>' : ''}<path d="${S.d}"/></svg>`;
  }
  function icon(t, cls, rel) {
    const S = SHAPES[t.cat] || SHAPES.unknown, h = S.s / 2;
    return L.divIcon({ className: 'kt-ac ' + cls, iconSize: [S.s, S.s], iconAnchor: [h, h],
      html: svg(t.cat, t.trk) + `<b style="left:${S.s - 2}px;top:${Math.max(0, h - 9)}px">${esc(rel)}</b>` });
  }
  function draw(me) {
    if (!layer) layer = L.layerGroup().addTo(map);
    layer.clearLayers();
    if (!last || !on) return;
    const myId = (A() && A().ac() && A().ac().id || '').replace(/-/g, '').toUpperCase();
    last.ac.forEach(t => {
      if (!visible(t)) return;
      if (myId && (t.reg || '').replace(/-/g, '').toUpperCase() === myId) return; // c'est nous
      let cls = 'far', rel = t.alt !== null ? Math.round(t.alt / 100) * 100 + ' ft' : '?';
      if (me && me.alt !== null && t.alt !== null) {
        const dz = t.alt - me.alt, d = map.distance([me.lat, me.lon], [t.lat, t.lon]) / 1852;
        rel = (dz >= 0 ? '+' : '−') + String(Math.round(Math.abs(dz) / 100)).padStart(2, '0');
        cls = Math.abs(dz) <= 1000 && d <= 3 ? 'near' : Math.abs(dz) <= 2000 && d <= 6 ? 'mid' : 'far';
        if (Math.abs(dz) <= 500 && d <= 2) alert(t, d, dz);
      }
      if (t.age > 45) cls += ' old';
      L.marker([t.lat, t.lon], { icon: icon(t, cls, rel), interactive: true, keyboard: false, zIndexOffset: 500 })
        .bindTooltip(`<b>${esc(t.reg || 'inconnu')}</b> ${esc(t.type || '')}${t.call && t.call !== t.reg ? ' · ' + esc(t.call) : ''}<br><small>${esc(t.desc || NAMES[t.cat] || '')}</small><br>${t.alt !== null ? t.alt + ' ft' : 'altitude inconnue'} · ${t.gs !== null ? t.gs + ' kt' : ''} · ${Math.round(t.trk)}°<br><small>${esc(t.src)} · il y a ${t.age} s</small>`, { direction: 'top' })
        .addTo(layer);
    });
    setBtn();
  }
  function alert(t, d, dz) {
    const k = t.id, w = warned.get(k);
    if (w && Date.now() - w < 60e3) return;
    warned.set(k, Date.now());
    toast(`⚠ Trafic proche : ${d.toFixed(1).replace('.', ',')} NM, ${dz >= 0 ? '+' : '−'}${Math.abs(Math.round(dz / 100) * 100)} ft (${t.reg || 'inconnu'}) — regarde dehors`);
  }
  const toast = m => { try { A().toast(m); } catch (e) { /* */ } };

  // ---------- boutons ----------
  function setBtn() {
    document.querySelectorAll('[data-traffic]').forEach(b => {
      b.classList.toggle('on', on);
      const n = last && on ? last.ac.filter(visible).length : 0;
      b.innerHTML = '📡 Trafic' + (on ? ` <small>${n}</small>` : '');
    });
  }
  function toggle() {
    on = !on; try { localStorage.setItem('kf.traffic', on ? '1' : '0'); } catch (e) { /* */ }
    if (on) {
      let seen = false; try { seen = localStorage.getItem('kf.trafficInfo') === '1'; localStorage.setItem('kf.trafficInfo', '1'); } catch (e) { /* */ }
      if (!seen) toast('📡 Trafic indicatif (FLARM/OGN et ADS-B) : beaucoup d’avions n’y sont pas. Ne remplace jamais la veille visuelle.');
      poll();
    } else { clearTimeout(timer); if (layer) layer.clearLayers(); }
    setBtn();
  }
  function hookButtons() {
    const vol = document.getElementById('btn-vol');
    if (vol && !document.querySelector('.toolbar [data-traffic]')) {
      const b = document.createElement('button'); b.className = 'btn ghost'; b.dataset.traffic = '1'; b.title = 'Trafic en direct (indicatif)';
      b.addEventListener('click', toggle); vol.after(b);
      const g = document.createElement('button'); g.className = 'btn ghost icon kt-gear'; g.title = 'Réglages du trafic'; g.textContent = '⚙';
      g.addEventListener('click', e => { e.stopPropagation(); settings(g); }); b.after(g);
    }
    const bot = document.querySelector('#kfv .kv-bot');
    if (bot && !bot.querySelector('[data-traffic]')) {
      const b = document.createElement('button'); b.dataset.traffic = '1'; b.addEventListener('click', e => { e.stopPropagation(); toggle(); });
      bot.insertBefore(b, bot.querySelector('[data-v=stop]'));
    }
    setBtn();
  }

  function settings(anchor) {
    let el = document.getElementById('kt-set');
    if (el) { el.remove(); return; }
    el = document.createElement('div'); el.id = 'kt-set';
    const ceils = [[3000, '3 000 ft'], [5000, '5 000 ft'], [10000, '10 000 ft'], [20000, '20 000 ft'], [30000, '30 000 ft'], [0, 'Tout afficher']];
    el.innerHTML = `<h4>📡 Trafic</h4>
      <label class="fld"><span>Ne pas montrer au-dessus de</span><select data-k="ceil">${ceils.map(([v, l]) => `<option value="${v}" ${cfg.ceil === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="fld"><span>Rayon autour de toi</span><select data-k="r">${[10, 25, 40].map(v => `<option value="${v}" ${cfg.r === v ? 'selected' : ''}>${v} NM</option>`).join('')}</select></label>
      <div class="kt-leg">${Object.keys(NAMES).map(k => `<span>${svg(k, 0)}${NAMES[k]}</span>`).join('')}</div>
      <p class="muted small">Couleur : <i class="kt-dot far"></i> loin · <i class="kt-dot mid"></i> à surveiller · <i class="kt-dot near"></i> proche (en vol). Type d’après l’ADS-B ou l’OGN : « inconnu » quand l’avion ne le transmet pas.</p>`;
    document.body.appendChild(el);
    const r = anchor.getBoundingClientRect();
    el.style.top = Math.round(r.bottom + 6) + 'px'; el.style.left = Math.round(Math.max(8, Math.min(innerWidth - 300, r.left - 120))) + 'px';
    el.addEventListener('change', e => { const k = e.target.dataset.k; if (!k) return; cfg[k] = +e.target.value; saveCfg(); if (on) { if (k === 'r') poll(); else draw(own()); } });
    setTimeout(() => document.addEventListener('click', function off(e) { if (!el.contains(e.target)) { el.remove(); document.removeEventListener('click', off); } }), 0);
  }

  const CSS = `
.kt-ac { position: relative; }
.kt-ac svg { display: block; overflow: visible; filter: drop-shadow(0 1px 2px rgb(0 0 0 / .55)); }
.kt-ac path, #kt-set svg path { fill: #1d2330; stroke: #fff; stroke-width: 1.4; stroke-linejoin: round; }
.kt-ac .kt-rot, #kt-set .kt-rot { fill: rgb(255 255 255 / .35); stroke: #1d2330; stroke-width: 1.6; stroke-dasharray: 3 2; }
.kt-ac .kt-ln, #kt-set .kt-ln { fill: none; stroke: #1d2330; stroke-width: 1; }
.kt-ac.mid path { fill: #e08a00; } .kt-ac.mid .kt-rot, .kt-ac.mid .kt-ln { stroke: #e08a00; }
.kt-ac.near path { fill: #e0241b; } .kt-ac.near .kt-rot, .kt-ac.near .kt-ln { stroke: #e0241b; }
.kt-ac.old { opacity: .45; }
.kt-ac b { position: absolute; font: 700 11px var(--mono); color: #fff; background: rgb(20 24 30 / .8); border-radius: 4px; padding: 0 3px; white-space: nowrap; pointer-events: none; }
.kt-ac.near b { background: #e0241b; } .kt-ac.mid b { background: #b86e00; }
[data-traffic].on { border-color: var(--acc); color: var(--acc); }
.kv-bot [data-traffic].on { background: #1f6fd6; color: #fff; }
[data-traffic] small { font-family: var(--mono); opacity: .8; }
.kt-gear { display: none; } body:has([data-traffic].on) .kt-gear { display: inline-flex; }
#kt-set { position: fixed; z-index: 4800; width: 290px; background: var(--surf); color: var(--ink); border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 12px 34px rgb(0 0 0 / .3); padding: 12px; display: flex; flex-direction: column; gap: 8px; }
#kt-set h4 { margin: 0; font-size: 16px; } #kt-set select { width: 100%; }
.kt-leg { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 8px; font-size: 12.5px; }
.kt-leg span { display: flex; align-items: center; gap: 6px; } .kt-leg svg { width: 22px; height: 22px; flex: none; }
.kt-dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: #1d2330; box-shadow: 0 0 0 1px #fff8; vertical-align: -1px; } .kt-dot.mid { background: #e08a00; } .kt-dot.near { background: #e0241b; }`;

  async function init() {
    const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
    let n = 0; while (!(A() && A().map) && n++ < 60) await new Promise(r => setTimeout(r, 250));
    map = A() && A().map; if (!map) return;
    hookButtons();
    new MutationObserver(hookButtons).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    const wrap = document.querySelector('.map-wrap'); if (wrap) new MutationObserver(hookButtons).observe(wrap, { childList: true });
    let t = 0; map.on('moveend', () => { if (!on || own()) return; clearTimeout(t); t = setTimeout(poll, 800); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && on) poll(); });
    if (on) poll();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.KFTRAFFIC = { toggle, get on() { return on; } };
})();
