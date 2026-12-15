/* KeyFlight Prep — trafic en direct sur la carte (OGN/FLARM + ADS-B), via /api/traffic.
   Indicatif seulement : beaucoup d'avions n'émettent ni FLARM ni ADS-B. Ne remplace jamais la veille visuelle. */
'use strict';
(function () {
  const A = () => window.KFAPP;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let on = false; try { on = localStorage.getItem('kf.traffic') === '1'; } catch (e) { /* */ }
  let map = null, layer = null, timer = 0, last = null, err = 0;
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
        const r = await fetch(`api/traffic?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&r=25`, { cache: 'no-store' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        last = await r.json(); err = 0; draw(me);
      } catch (e) { if (++err === 2) toast('📡 Trafic indisponible pour le moment (réseau)'); setBtn(); }
    }
    timer = setTimeout(poll, document.body.classList.contains('kfv-on') ? 8000 : 15000);
  }
  function icon(t, cls, rel) {
    return L.divIcon({ className: 'kt-ac ' + cls, iconSize: [30, 30], iconAnchor: [15, 15],
      html: `<svg viewBox="0 0 24 24" style="transform:rotate(${Math.round(t.trk || 0)}deg)"><path d="M12 2l3 9 7 3v2l-7-1-1 5 2 2v1l-4-1-4 1v-1l2-2-1-5-7 1v-2l7-3z"/></svg><b>${esc(rel)}</b>` });
  }
  function draw(me) {
    if (!layer) layer = L.layerGroup().addTo(map);
    layer.clearLayers();
    if (!last || !on) return;
    const myId = (A() && A().ac() && A().ac().id || '').replace(/-/g, '').toUpperCase();
    last.ac.forEach(t => {
      if (t.ground || (t.gs !== null && t.gs < 25) || t.age > 120) return;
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
        .bindTooltip(`<b>${esc(t.reg || 'inconnu')}</b> ${esc(t.type || '')}<br>${t.alt !== null ? t.alt + ' ft' : 'altitude inconnue'} · ${t.gs !== null ? t.gs + ' kt' : ''} · ${Math.round(t.trk)}°<br><small>${esc(t.src)} · il y a ${t.age} s</small>`, { direction: 'top' })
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
      const n = last && on ? last.ac.filter(t => !t.ground && t.age <= 120 && !(t.gs !== null && t.gs < 25)).length : 0;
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
    }
    const bot = document.querySelector('#kfv .kv-bot');
    if (bot && !bot.querySelector('[data-traffic]')) {
      const b = document.createElement('button'); b.dataset.traffic = '1'; b.addEventListener('click', e => { e.stopPropagation(); toggle(); });
      bot.insertBefore(b, bot.querySelector('[data-v=stop]'));
    }
    setBtn();
  }

  const CSS = `
.kt-ac { position: relative; }
.kt-ac svg { width: 30px; height: 30px; display: block; filter: drop-shadow(0 0 2px #fff) drop-shadow(0 1px 2px rgb(0 0 0 / .5)); }
.kt-ac path { fill: #1f6fd6; stroke: #fff; stroke-width: 1; }
.kt-ac.mid path { fill: #e08a00; } .kt-ac.near path { fill: #e0241b; }
.kt-ac.old { opacity: .45; }
.kt-ac b { position: absolute; left: 26px; top: 6px; font: 700 11px var(--mono); color: #fff; background: rgb(20 24 30 / .8); border-radius: 4px; padding: 0 3px; white-space: nowrap; }
.kt-ac.near b { background: #e0241b; } .kt-ac.mid b { background: #b86e00; }
[data-traffic].on { border-color: var(--acc); color: var(--acc); }
.kv-bot [data-traffic].on { background: #1f6fd6; color: #fff; }
[data-traffic] small { font-family: var(--mono); opacity: .8; }`;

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
