/* KeyFlight Prep — points de report VFR (export SIA) sur la carte, et accroche du tracé.
   En mode Tracer, un toucher près d'un point de report pose le point tournant exactement dessus. */
'use strict';
(function () {
  const A = () => window.KFAPP;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SNAP_PX = 22, MIN_Z = 9;
  let PTS = null, layer = null, map = null;

  const heli = id => /-H|BH\d|RH\d|-H\d/.test(id);
  // « OB-S » → terrain LFOB, point S
  const split = id => { const m = String(id).match(/^([A-Z]{2})-(.+)$/); return m ? { ad: 'LF' + m[1], p: m[2] } : { ad: '', p: id }; };
  const drawing = () => { const b = document.getElementById('btn-draw'); return !!(b && b.classList.contains('on')); };

  function icon(id, big) {
    const s = split(id).p;
    return L.divIcon({ className: 'kp-ico' + (big ? ' big' : ''), html: `<i></i><b>${esc(s)}</b>`, iconSize: [16, 16], iconAnchor: [8, 8] });
  }
  function render() {
    if (!map || !PTS) return;
    const z = map.getZoom();
    if (!layer) layer = L.layerGroup().addTo(map);
    layer.clearLayers();
    if (z < MIN_Z) return;
    const b = map.getBounds().pad(0.1);
    PTS.forEach(([id, lat, lon, desc]) => {
      if (!b.contains([lat, lon])) return;
      if (heli(id) && z < 12) return;
      const sp = split(id), ad = A() && A().AD.byId[sp.ad];
      L.marker([lat, lon], { icon: icon(id, z >= 11), keyboard: false, riseOnHover: true, zIndexOffset: -200 })
        .on('click', ev => {
          L.DomEvent.stopPropagation(ev);
          if (drawing()) { add(id, lat, lon, desc); return; }
          L.popup({ maxWidth: 260 }).setLatLng([lat, lon]).setContent(`<div class="kp-pop"><b>${esc(id)}</b>${ad ? ` <small>· ${esc(ad.i)} ${esc(ad.n)}</small>` : ''}<p>${esc(desc || 'Point de report VFR')}</p><button class="btn sm primary" data-kp-add="${esc(id)}">＋ Ajouter à la route</button></div>`).openOn(map);
        })
        .bindTooltip(`${esc(id)} · ${esc(desc || '')}`, { direction: 'top', offset: [0, -8] })
        .addTo(layer);
    });
  }
  function add(id, lat, lon, desc) {
    const app = A(); if (!app) return;
    app.S.pts.push({ lat, lon, name: id, vrp: desc || '' });
    app.changed(false);
    app.toast('Point de report ' + id + ' ajouté');
  }
  // accroche : si le point posé par le clic est près d'un point de report, on le recale dessus
  function snap(e) {
    const app = A(); if (!app || !PTS || !drawing()) return;
    setTimeout(() => {
      const pts = app.S.pts, last = pts[pts.length - 1];
      if (!last || Math.abs(last.lat - e.latlng.lat) > 1e-9 || Math.abs(last.lon - e.latlng.lng) > 1e-9) return;
      const cp = map.latLngToContainerPoint(e.latlng); let best = null;
      PTS.forEach(([id, lat, lon, desc]) => {
        if (heli(id) && map.getZoom() < 12) return;
        const d = map.latLngToContainerPoint([lat, lon]).distanceTo(cp);
        if (d < SNAP_PX && (!best || d < best.d)) best = { d, id, lat, lon, desc };
      });
      if (!best || map.getZoom() < MIN_Z) return;
      Object.assign(last, { lat: best.lat, lon: best.lon, name: best.id, vrp: best.desc || '' });
      app.changed(false);
      app.toast('Accroché au point de report ' + best.id);
    }, 0);
  }

  const CSS = `
.kp-ico { display: flex; align-items: center; gap: 3px; white-space: nowrap; pointer-events: auto; }
.kp-ico i { width: 0; height: 0; border-left: 7px solid transparent; border-right: 7px solid transparent; border-bottom: 12px solid #1f5fbf; filter: drop-shadow(0 0 1.5px #fff) drop-shadow(0 0 1px #fff); flex: none; }
.kp-ico b { font: 700 11px var(--mono); color: #1f3f8f; background: rgb(255 255 255 / .85); border-radius: 4px; padding: 0 3px; line-height: 14px; }
.kp-ico.big i { border-left-width: 8px; border-right-width: 8px; border-bottom-width: 14px; }
.kp-ico.big b { font-size: 12px; }
.kp-pop p { margin: 6px 0 8px; } .kp-pop small { color: var(--muted); }
.kfv-on .kp-ico b { display: none; }`;

  async function init() {
    const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
    let n = 0;
    while (!(A() && A().map) && n++ < 60) await new Promise(r => setTimeout(r, 250));
    map = A() && A().map; if (!map) return;
    try { const r = await fetch('data/vfr.json'); if (r.ok) PTS = await r.json(); } catch (e) { /* hors ligne sans cache */ }
    if (!PTS) return;
    map.on('moveend zoomend', render);
    map.on('click', snap);
    map.on('popupopen', ev => {
      // en mode Tracer, toucher l'intérieur d'un espace aérien pose un point (au lieu d'ouvrir sa fiche)
      const src = ev.popup._source;
      if (drawing() && src && src.options && /zpoly/.test(src.options.className || '')) {
        const ll = ev.popup.getLatLng(); map.closePopup(); map.fire('click', { latlng: ll, containerPoint: map.latLngToContainerPoint(ll) }); return;
      }
      const b = ev.popup.getElement().querySelector('[data-kp-add]'); if (!b) return;
      b.addEventListener('click', () => { const p = PTS.find(x => x[0] === b.dataset.kpAdd); if (p) add(...p); map.closePopup(); });
    });
    render();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.KFVRP = { get count() { return PTS ? PTS.length : 0; } };
})();
