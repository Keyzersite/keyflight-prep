/* KeyFlight Prep — vecteur d'anticipation en mode vol.
   Au nez de l'avion : la trajectoire des prochaines minutes, avec un repère à chaque minute et la route
   magnétique suivie écrite en gros. En virage, le tracé se courbe selon le taux de virage mesuré au GPS
   (prolongé une minute au plus), pour voir où l'avion va. Touche l'étiquette pour changer la durée (1, 3, 5, 10 min). */
'use strict';
(function () {
  const A = () => window.KFAPP;
  const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
  const DUR = [1, 3, 5, 10];
  let dur = 3; try { dur = +localStorage.getItem('kf.anticip') || 3; } catch (e) { /* */ }
  let layer = null, line = null, ticks = null, label = null, hist = [];

  // point à une distance (NM) et une route (°) d'un point donné
  function dest(lat, lon, brg, nm) {
    const d = nm / 3440.065, b = rad(brg), p1 = rad(lat), l1 = rad(lon);
    const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
    const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
    return [deg(p2), deg(l2)];
  }
  const norm = a => ((a % 360) + 360) % 360;
  const diff = (a, b) => { let d = norm(b) - norm(a); if (d > 180) d -= 360; if (d < -180) d += 360; return d; };

  // taux de virage (°/s) sur les 8 dernières secondes : seulement si le virage est franc et régulier
  // (au moins 1,2°/s, tous les écarts dans le même sens), pour ne pas courber la ligne sur un bruit GPS
  function turnRate(f) {
    const now = Date.now();
    if (Number.isFinite(f.hdg) && (!hist.length || now - hist[hist.length - 1][0] > 700)) hist.push([now, f.hdg]);
    hist = hist.filter(h => now - h[0] < 8000);
    if (hist.length < 5 || hist[hist.length - 1][0] - hist[0][0] < 4000) return 0;
    const steps = hist.slice(1).map((h, i) => diff(hist[i][1], h[1]));
    const same = steps.every(d => d > 0.2) || steps.every(d => d < -0.2);
    if (!same) return 0;
    const r = steps.reduce((a, b) => a + b, 0) / ((hist[hist.length - 1][0] - hist[0][0]) / 1000);
    return Math.abs(r) < 1.2 ? 0 : Math.max(-6, Math.min(6, r));
  }
  function draw() {
    const app = A(), map = app && app.map;
    const f = window.KFV && KFV.on ? KFV.fix : null;
    if (!map || !f || !Number.isFinite(f.hdg) || !(f.spd > 25)) { clear(); return; }
    if (!layer) {
      layer = L.layerGroup().addTo(map);
      line = L.polyline([], { color: '#ff2fa0', weight: 5, opacity: .9, interactive: false, lineCap: 'round' }).addTo(layer);
      ticks = L.layerGroup().addTo(layer);
      label = L.marker([f.lat, f.lon], { interactive: true, keyboard: false, zIndexOffset: 2500, icon: L.divIcon({ className: 'ka-lbl', iconSize: null, html: '' }) }).addTo(layer);
      label.on('click', () => { dur = DUR[(DUR.indexOf(dur) + 1) % DUR.length]; try { localStorage.setItem('kf.anticip', String(dur)); } catch (e) { /* */ } draw(); });
    }
    const rate = turnRate(f), dm = KF.declination(f.lat, f.lon, new Date());
    // trajectoire pas à pas (5 s) : droite, ou arc de virage pendant une minute puis droite
    const pts = [[f.lat, f.lon]], marks = [];
    let lat = f.lat, lon = f.lon, h = f.hdg;
    const step = 5, n = Math.round(dur * 60 / step);
    for (let i = 1; i <= n; i++) {
      if (rate && i * step <= 60) h += rate * step; // virage prolongé 1 min au plus, puis tout droit
      [lat, lon] = dest(lat, lon, h, f.spd * step / 3600);
      pts.push([lat, lon]);
      if ((i * step) % 60 === 0) marks.push({ p: [lat, lon], m: i * step / 60 });
    }
    line.setLatLngs(pts);
    ticks.clearLayers();
    marks.forEach(k => L.circleMarker(k.p, { radius: 5, color: '#fff', weight: 2, fillColor: '#ff2fa0', fillOpacity: 1, interactive: false })
      .bindTooltip(k.m + "'", { permanent: k.m === dur || k.m === 1 || (dur >= 5 && k.m % 5 === 0), direction: 'right', className: 'ka-tick', offset: [6, 0] }).addTo(ticks));
    const m = d => String(Math.round(norm(d)) || 360).padStart(3, '0') + '°';
    const in30 = f.hdg + rate * 30;
    label.setLatLng(pts[Math.min(pts.length - 1, Math.max(2, Math.round(pts.length * 0.35)))]);
    label.setIcon(L.divIcon({ className: 'ka-lbl', iconSize: null, iconAnchor: [-14, 18],
      html: `<div><b>${m(f.hdg - dm)}</b><small>${rate ? `virage ${rate > 0 ? 'à droite' : 'à gauche'} ${Math.abs(rate).toFixed(1).replace('.', ',')}°/s · dans 30 s : ${m(in30 - dm)}` : 'route magnétique'} · ${Math.round(f.spd)} kt</small><em>${dur} min ▸</em></div>` }));
  }
  function clear() { if (layer) { layer.remove(); layer = null; line = ticks = label = null; } hist = []; }

  const CSS = `
.ka-lbl div { display: inline-flex; flex-direction: column; background: rgb(12 14 18 / .86); color: #fff; border: 2px solid #ff2fa0; border-radius: 10px; padding: 3px 9px; white-space: nowrap; cursor: pointer; box-shadow: 0 2px 10px rgb(0 0 0 / .4); }
.ka-lbl b { font: 700 22px/1.05 var(--mono); color: #ff7ac6; } .ka-lbl small { font-size: 11px; color: #d7dde4; } .ka-lbl em { font-style: normal; font-size: 10.5px; color: #9aa6b4; }
.ka-tick { background: rgb(12 14 18 / .8); color: #fff; border: 0; font: 700 11px var(--mono); padding: 0 4px; box-shadow: none; } .ka-tick::before { display: none; }
@media print { .ka-lbl { display: none; } }`;
  function init() {
    const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
    setInterval(() => { if (document.body.classList.contains('kfv-on')) draw(); else clear(); }, 1000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.KFANT = { draw };
})();
