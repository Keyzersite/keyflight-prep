/* KeyFlight Prep — application */
'use strict';
(function () {

// ---------- utilitaires ----------
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r0 = v => Number.isFinite(v) ? Math.round(v) : '—';
const f1 = v => Number.isFinite(v) ? v.toFixed(1).replace('.', ',') : '—';
const deg3 = v => Number.isFinite(v) ? String(Math.round(v) % 360 || 360).padStart(3, '0') + '°' : '—';
const mins = v => Number.isFinite(v) ? (v >= 60 ? Math.floor(v / 60) + 'h' + String(Math.round(v % 60)).padStart(2, '0') : Math.round(v) + ' min') : '—';
const hhmmZ = d => d ? String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') + 'Z' : '—';
const num = (v, d) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : d; };
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* stockage indisponible */ } }
};
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => { t.hidden = true; }, 2600);
}
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

// ---------- état ----------
const AD = { list: [], byId: {} };
let aircraft = store.get('kf.aircraft', null) || JSON.parse(JSON.stringify(DEFAULT_AIRCRAFT));
const defaults = () => {
  const ac = aircraft[0];
  const dep = new Date(); dep.setMinutes(0, 0, 0); dep.setHours(dep.getHours() + 1);
  return {
    name: '', notes: '', pts: [],
    p: { tas: ac.tas, wdir: '', wspd: '', dm: 2, dep: localInput(dep), wmode: 'forecast', dmMode: 'auto' },
    acId: ac.id,
    load: Object.fromEntries(ac.stations.map(s => [s.id, s.def || 0])),
    fuelL: ac.fuel.capacity,
    fuel: { conso: ac.conso, taxi: 7, integ: 7, alt: 10, res: 30, extra: 0 },
    wxExtra: [], wx: null, wxAt: null
  };
};
function localInput(d) {
  const p = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
}
let S = Object.assign(defaults(), store.get('kf.current', {}));
// vent prévu et déclinaison calculée par défaut (aussi pour les navs enregistrées avant)
if (!S.p.wmode) S.p.wmode = 'forecast';
if (!S.p.dmMode) S.p.dmMode = 'auto';
const dmCache = {};
function dmAuto(la, lo) {
  const k = la.toFixed(1) + ',' + lo.toFixed(1);
  return dmCache[k] ?? (dmCache[k] = Math.round(KF.declination(la, lo, new Date()) * 10) / 10);
}
const save = () => store.set('kf.current', S);
const ac = () => aircraft.find(a => a.id === S.acId) || aircraft[0];
const params = () => ({
  tas: num(S.p.tas, 100), wdir: num(S.p.wdir, 0), wspd: num(S.p.wspd, 0), dm: num(S.p.dm, 0),
  conso: num(S.fuel.conso, 25), dep: S.p.dep ? new Date(S.p.dep) : null,
  dmAt: S.p.dmMode === 'manual' ? null : dmAuto,
  legWinds: S.p.wmode === 'forecast' && Array.isArray(S.legW) && S.legW.length === Math.max(0, S.pts.length - 1) ? S.legW : null
});

// ---------- onglets ----------
const TABS = ['carte', 'meteo', 'avion', 'perfs', 'notam', 'dossier'];
function route() {
  const t = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'carte';
  TABS.forEach(id => { $('#view-' + id).hidden = id !== t; });
  document.querySelectorAll('.tab').forEach(a => a.classList.toggle('active', a.dataset.tab === t));
  if (t === 'carte' && map) setTimeout(() => map.invalidateSize(), 50);
  if (t === 'avion') renderAvion();
  if (t === 'meteo') { renderMeteo(); if (!S.wx || Date.now() - (S.wxAt || 0) > 10 * 6e4) fetchWx(); }
  if (t === 'perfs' && window.KFP) KFP.render();
  if (t === 'notam' && window.KFN) KFN.render();
  if (t === 'dossier') renderDossier();
}
window.addEventListener('hashchange', route);

// ---------- thème ----------
$('#btn-theme').onclick = () => {
  const cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const nx = cur === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = nx;
  try { localStorage.setItem('kf.theme', nx); } catch (e) { /* */ }
};

// ---------- horloge ----------
function tick() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  $('#clk-loc').textContent = p(d.getHours()) + ':' + p(d.getMinutes());
  $('#clk-utc').textContent = p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
}
tick(); setInterval(tick, 15000);

// ---------- modale ----------
function modal(title, bodyHtml, actions) {
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = bodyHtml;
  const box = $('#modal-actions'); box.innerHTML = '';
  (actions || [{ label: 'Fermer' }]).forEach(a => {
    const b = document.createElement('button');
    b.className = 'btn ' + (a.cls || ''); b.textContent = a.label;
    b.onclick = () => { if (a.fn && a.fn() === false) return; closeModal(); };
    box.appendChild(b);
  });
  $('#modal').hidden = false;
}
function closeModal() { $('#modal').hidden = true; }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });

const DISCLAIMER = `<p><b>KeyFlight Prep est un outil fait maison, non officiel et non certifié.</b></p>
<ul><li>Il ne remplace pas la préparation réglementaire sur documents officiels : cartes et VAC du SIA, manuel de vol, briefing météo et NOTAM officiels (Aeroweb, SOFIA-Briefing).</li>
<li>Les données (terrains, fréquences, pistes, météo) peuvent être incomplètes, fausses ou périmées.</li>
<li>Les calculs (navigation, carburant, masse et centrage) sont indicatifs et doivent être vérifiés.</li>
<li>Le commandant de bord reste seul responsable de la décision d'entreprendre et de poursuivre le vol.</li></ul>`;
function showDisclaimer(first) {
  modal('Avertissement', DISCLAIMER, [{ label: first ? "J'ai compris" : 'Fermer', cls: 'primary', fn: () => store.set('kf.disc', 1) }]);
}
$('#lnk-disc').onclick = e => { e.preventDefault(); showDisclaimer(false); };

// =====================================================================
// CARTE
// =====================================================================
let map, baseLayer, underLayer, routeLine, routeLayer, adLayer, drawMode = true;

function initMap() {
  map = L.map('map', { zoomControl: true, attributionControl: true, tap: true }).setView([49.0, 2.3], 9);
  setLayer(store.get('kf.layer', 'sia'));
  adLayer = L.layerGroup().addTo(map);
  routeLayer = L.layerGroup().addTo(map);
  map.on('click', e => {
    if (!drawMode) return;
    addPoint({ lat: e.latlng.lat, lon: e.latlng.lng, name: 'PT ' + (S.pts.filter(p => !p.icao).length + 1) });
  });
  map.on('moveend', drawAerodromes);
}
function tileLayer(l, extra) {
  return L.tileLayer(l.url, Object.assign({ attribution: l.attr, maxZoom: l.maxZoom || 18, maxNativeZoom: l.maxNativeZoom, minNativeZoom: l.minNativeZoom, subdomains: 'abc' }, extra || {}));
}
function setLayer(k) {
  if (!MAP_LAYERS[k]) k = 'plan';
  const l = MAP_LAYERS[k];
  if (baseLayer) map.removeLayer(baseLayer);
  if (underLayer) { map.removeLayer(underLayer); underLayer = null; }
  // un fond libre sous la carte SIA, visible hors de sa zone de couverture
  if (l.under) underLayer = tileLayer(MAP_LAYERS[l.under], { attribution: '' }).addTo(map);
  baseLayer = tileLayer(l).addTo(map);
  $('#map-layer').value = k; store.set('kf.layer', k);
  map.getContainer().classList.toggle('on-sia', k === 'sia');
  if (l.meta && !l._meta) {
    fetch(l.meta).then(r => r.ok ? r.json() : null).then(m => {
      if (!m) return; l._meta = m;
      l.attr = 'Carte SIA 1/250 000 ' + (m.title || '').replace(/^PARIS\s*/, '') + (m.in_force ? ', en vigueur ' + m.in_force : '') + ' — Licence Ouverte SIA';
      if (baseLayer && $('#map-layer').value === k) { map.attributionControl.removeAttribution(baseLayer.options.attribution); baseLayer.options.attribution = l.attr; map.attributionControl.addAttribution(l.attr); }
    }).catch(() => {});
  }
}
$('#map-layer').onchange = e => setLayer(e.target.value);

function adIcon(a) {
  const big = a.t === 'l' || a.t === 'm';
  return L.divIcon({ className: 'ad-ico' + (big ? ' big' : ''), html: '<i></i><span>' + esc(a.i) + '</span>', iconSize: null });
}
function drawAerodromes() {
  if (!map) return;
  adLayer.clearLayers();
  const z = map.getZoom(), b = map.getBounds().pad(0.2);
  if (z < 7) return;
  for (const a of AD.list) {
    if (!b.contains([a.la, a.lo])) continue;
    const m = L.marker([a.la, a.lo], { icon: adIcon(a), keyboard: false });
    m.on('click', ev => { L.DomEvent.stopPropagation(ev); m.bindPopup(adPopup(a), { maxWidth: 280 }).openPopup(); });
    adLayer.addLayer(m);
  }
}
function rwyText(a) {
  return (a.r || []).filter(r => r.L > 0).map(r => esc(r.le + '/' + r.he) + ' · ' + r.L + ' m' + (surf(r.s) ? ' · ' + esc(surf(r.s)) : '')).join('<br>');
}
function surf(s) {
  s = (s || '').toUpperCase();
  if (/ASP|CON|PEM|BIT/.test(s)) return 'dur';
  if (/GR|TURF|UNPAVED|DIRT/.test(s)) return 'herbe';
  if (!s || /UNK/.test(s)) return '';
  return s.toLowerCase();
}
function freqText(a) {
  return (a.f || []).map(f => esc(f.t) + ' ' + esc(f.f)).join(' · ');
}
function adPopup(a) {
  const d = document.createElement('div'); d.className = 'pop';
  d.innerHTML = `<b>${esc(a.i)}</b> ${esc(a.n)}<br><small>Altitude ${a.e} ft</small>
    <div class="pop-rw">${rwyText(a) || '<small>Pistes : voir VAC</small>'}</div>
    ${a.f ? '<div class="pop-f">' + freqText(a) + '</div>' : ''}
    <div class="pop-act"><button class="btn sm primary" data-a="add">+ Ajouter à la route</button>
    <a class="btn sm" href="${vacUrl(a.i)}" target="_blank" rel="noopener">VAC SIA</a></div>`;
  d.querySelector('[data-a=add]').onclick = () => { addAerodrome(a.i); map.closePopup(); };
  return d;
}

function addAerodrome(icao, at) {
  const a = AD.byId[icao]; if (!a) return toast('Terrain inconnu : ' + icao);
  addPoint({ lat: a.la, lon: a.lo, name: a.n, icao: a.i, elev: a.e, stop: 'none' }, at);
}
function addPoint(p, at) {
  if (at === undefined) S.pts.push(p); else S.pts.splice(at, 0, p);
  changed(true);
}
function changed(fit) {
  save(); drawRoute(fit); renderLog(); updateStatus(); scheduleWinds();
}

const routeIcon = (n, cls) => L.divIcon({ className: 'wp-ico ' + cls, html: '<b>' + n + '</b>', iconSize: [26, 26], iconAnchor: [13, 13] });
function drawRoute(fit) {
  if (!map) return;
  routeLayer.clearLayers();
  const pts = S.pts;
  $('#map-hint').hidden = pts.length > 0;
  if (!pts.length) return;
  const ll = pts.map(p => [p.lat, p.lon]);
  routeLine = L.polyline(ll, { color: 'var(--route)', weight: 4, opacity: .95, className: 'route-line' }).addTo(routeLayer);
  const res = KF.computeLog(pts, params());
  // étiquettes de branche + poignées d'insertion
  res.legs.forEach((lg, i) => {
    const a = pts[i], b = pts[i + 1];
    const mid = [(a.lat + b.lat) / 2, (a.lon + b.lon) / 2];
    L.marker(mid, { icon: L.divIcon({ className: 'leg-lbl', html: `<span title="Fiche de la branche">${deg3(lg.cm)} · ${r0(lg.dist)} NM · ${r0(lg.t)}'</span>`, iconSize: null }), interactive: true, zIndexOffset: 200 })
      .on('click', ev => { L.DomEvent.stopPropagation(ev); if (window.KFX) KFX.legSheet(i); }).addTo(routeLayer);
    const h = L.marker(mid, { icon: L.divIcon({ className: 'mid-ico', iconSize: [18, 18], iconAnchor: [9, 9] }), draggable: true, zIndexOffset: -100 }).addTo(routeLayer);
    h.on('dragend', ev => { const q = ev.target.getLatLng(); addPoint({ lat: q.lat, lon: q.lng, name: 'PT ' + (S.pts.filter(p => !p.icao).length + 1) }, i + 1); });
  });
  pts.forEach((p, i) => {
    const cls = i === 0 ? 'dep' : i === pts.length - 1 ? 'arr' : (p.icao ? 'ad' : '');
    const m = L.marker([p.lat, p.lon], { icon: routeIcon(i === 0 ? 'D' : i === pts.length - 1 && pts.length > 1 ? 'A' : i, cls), draggable: true, zIndexOffset: 500 }).addTo(routeLayer);
    m.bindTooltip(esc(p.icao || p.name), { direction: 'top', offset: [0, -12] });
    m.on('click', ev => { L.DomEvent.stopPropagation(ev); if (window.KFX) KFX.pointMenu(i); });
    m.on('dragend', ev => {
      const q = ev.target.getLatLng();
      Object.assign(p, { lat: q.lat, lon: q.lng });
      if (p.icao) { delete p.icao; delete p.elev; p.name = 'PT ' + (S.pts.filter(x => !x.icao).length); }
      changed(false);
    });
  });
  if (fit && pts.length > 1) map.fitBounds(L.latLngBounds(ll).pad(0.25), { maxZoom: 11 });
  else if (fit) map.setView(ll[0], Math.max(map.getZoom(), 10));
}

$('#btn-draw').onclick = e => { drawMode = !drawMode; e.currentTarget.classList.toggle('on', drawMode); toast(drawMode ? 'Mode tracé : touche la carte pour poser un point' : 'Mode tracé désactivé'); };
$('#btn-clear').onclick = () => modal('Effacer la route ?', '<p>Tous les points de la navigation en cours seront supprimés.</p>',
  [{ label: 'Annuler' }, { label: 'Effacer', cls: 'danger', fn: () => { S.pts = []; changed(false); } }]);
$('#btn-reverse').onclick = () => { S.pts.reverse(); changed(false); toast('Route inversée'); };
$('#log-toggle').onclick = () => { $('#log').classList.toggle('closed'); setTimeout(() => map.invalidateSize(), 250); };

// paramètres nav
function bindParam(id, obj, key) {
  const el = $(id); el.value = obj[key] ?? '';
  el.addEventListener('input', () => {
    if ((id === '#p-wdir' || id === '#p-wspd') && S.p.wmode === 'forecast') {
      S.p.wmode = 'manual'; S.p.wdir = $('#p-wdir').value; S.p.wspd = $('#p-wspd').value; toast('Vent saisi à la main : vent prévu désactivé');
    }
    if (id === '#p-dm') S.p.dmMode = 'manual';
    obj[key] = el.value; save(); drawRoute(false); renderLog(); updateStatus(); if (id === '#p-dep' || id === '#p-tas') scheduleWinds();
  });
}
bindParam('#p-tas', S.p, 'tas'); bindParam('#p-wdir', S.p, 'wdir'); bindParam('#p-wspd', S.p, 'wspd');
bindParam('#p-dm', S.p, 'dm'); bindParam('#p-dep', S.p, 'dep');

// recherche aérodrome
function searchAd(q) {
  q = q.trim().toUpperCase(); if (q.length < 2) return [];
  const nq = q.normalize('NFD').replace(/[̀-ͯ]/g, '');
  return AD.list.filter(a => a.i.startsWith(q) || a.n.toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(nq)).slice(0, 8);
}
function bindSearch(input, list, onPick) {
  input.addEventListener('input', () => {
    const r = searchAd(input.value);
    list.innerHTML = r.map(a => `<li data-i="${esc(a.i)}"><b>${esc(a.i)}</b> ${esc(a.n)}</li>`).join('');
    list.hidden = !r.length;
  });
  list.addEventListener('click', e => {
    const li = e.target.closest('li'); if (!li) return;
    onPick(li.dataset.i); input.value = ''; list.hidden = true;
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') { const r = searchAd(input.value); if (r[0]) { onPick(r[0].i); input.value = ''; list.hidden = true; } }
    if (e.key === 'Escape') list.hidden = true;
  });
  input.addEventListener('blur', () => setTimeout(() => { list.hidden = true; }, 200));
}
bindSearch($('#ad-search'), $('#ad-results'), i => addAerodrome(i));

// ---------- champs Vent et Dm calculés automatiquement ----------
function updateAutoFields(res) {
  const fc = S.p.wmode === 'forecast', da = S.p.dmMode !== 'manual';
  $('#btn-wfc').classList.toggle('on', fc);
  $('#btn-dm-auto').classList.toggle('on', da);
  $('#fld-wind').classList.toggle('auto', fc);
  $('#fld-dm').classList.toggle('auto', da);
  if (fc && document.activeElement !== $('#p-wdir') && document.activeElement !== $('#p-wspd')) {
    // vent moyen de la route (moyenne vectorielle pondérée par le temps de chaque branche)
    let u = 0, v = 0, tt = 0;
    res.legs.forEach(lg => { if (!lg.wind || !Number.isFinite(lg.t)) return; u += -lg.wind.spd * Math.sin(lg.wind.dir * Math.PI / 180) * lg.t; v += -lg.wind.spd * Math.cos(lg.wind.dir * Math.PI / 180) * lg.t; tt += lg.t; });
    if (tt) { u /= tt; v /= tt; $('#p-wdir').value = String(Math.round(((Math.atan2(-u, -v) * 180 / Math.PI) + 360) % 360) || 360).padStart(3, '0'); $('#p-wspd').value = Math.round(Math.hypot(u, v)); }
    else { $('#p-wdir').value = ''; $('#p-wspd').value = ''; }
    $('#p-wdir').placeholder = S.pts.length > 1 ? '…' : 'dir';
  }
  if (da && document.activeElement !== $('#p-dm')) {
    const vals = res.legs.map(lg => lg.dm).filter(Number.isFinite);
    const c = map ? map.getCenter() : { lat: 49, lng: 2.3 };
    const dm = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : dmAuto(S.pts[0] ? S.pts[0].lat : c.lat, S.pts[0] ? S.pts[0].lon : c.lng);
    $('#p-dm').value = (Math.round(dm * 10) / 10).toFixed(1);
  }
}
$('#btn-dm-auto').onclick = () => {
  S.p.dmMode = S.p.dmMode === 'manual' ? 'auto' : 'manual';
  if (S.p.dmMode === 'manual') S.p.dm = $('#p-dm').value;
  save(); drawRoute(false); renderLog(); toast(S.p.dmMode === 'auto' ? 'Déclinaison calculée (modèle magnétique WMM2025)' : 'Déclinaison manuelle');
};

// ---------- log de navigation ----------
let routeEvt;
function renderLog() {
  clearTimeout(routeEvt); routeEvt = setTimeout(() => document.dispatchEvent(new Event('kf:route')), 200);
  const pts = S.pts, res = KF.computeLog(pts, params());
  const el = $('#legs');
  if (!pts.length) { el.innerHTML = '<li class="empty">Aucun point. Ajoute un terrain de départ.</li>'; $('#log-sum').innerHTML = ''; updateAutoFields(res); return; }
  let h = '';
  pts.forEach((p, i) => {
    const role = i === 0 ? 'Départ' : i === pts.length - 1 ? 'Arrivée' : (p.icao ? 'Escale' : 'Point tournant');
    const a = p.icao && AD.byId[p.icao];
    h += `<li class="pt ${i === 0 ? 'dep' : i === pts.length - 1 ? 'arr' : ''}" data-i="${i}">
      <div class="pt-head">
        <span class="pt-n">${i === 0 ? 'D' : i === pts.length - 1 && pts.length > 1 ? 'A' : i}</span>
        <div class="pt-name"><small>${role}${p.icao ? ' · ' + esc(p.icao) : ''}</small>
          <input value="${esc(p.icao ? p.name : p.name)}" data-f="name" aria-label="Nom du point"></div>
        <div class="pt-btns"><button data-a="up" title="Monter">↑</button><button data-a="down" title="Descendre">↓</button><button data-a="del" title="Supprimer">✕</button></div>
      </div>
      ${a ? `<div class="pt-info">${a.e} ft · ${freqText(a) || 'fréq. : voir VAC'} · <a href="${vacUrl(a.i)}" target="_blank" rel="noopener">VAC</a></div>` : ''}
      ${p.icao && i > 0 && i < pts.length - 1 ? `<div class="seg" role="group" aria-label="Type d'escale">
        ${[['none', 'Verticale'], ['touch', 'Touché'], ['full', 'Complet']].map(([v, l]) => `<button data-stop="${v}" class="${(p.stop || 'none') === v ? 'on' : ''}">${l}</button>`).join('')}</div>` : ''}
    </li>`;
    const lg = res.legs[i];
    if (lg) {
      h += `<li class="leg">
        <div class="leg-grid">
          <div><small>Rm</small><b>${deg3(lg.rm)}</b></div>
          <div><small>Cm</small><b class="hl">${deg3(lg.cm)}</b></div>
          <div><small>Dist</small><b>${f1(lg.dist)}<em> NM</em></b></div>
          <div><small>Vs</small><b>${r0(lg.gs)}<em> kt</em></b></div>
          <div><small>Temps</small><b>${r0(lg.t)}<em>'</em></b></div>
          <div><small>HE</small><b>${hhmmZ(lg.eta)}</b></div>
        </div>
        <div class="leg-alt"><label>Alt <input type="number" inputmode="numeric" step="500" data-alt="${i + 1}" value="${esc(pts[i + 1].alt || '')}" placeholder="${esc(S.p.alt || 2500)}"></label>
        <span>${lg.wind ? '<b class="lw">🌬 ' + deg3(lg.wind.dir) + '/' + lg.wind.spd + '</b> · ' : ''}Rv ${deg3(lg.rv)} · dérive ${Number.isFinite(lg.x) ? (lg.x >= 0 ? '+' : '') + Math.round(lg.x) + '°' : '—'} · ${f1(lg.f)} L</span></div>
      </li>`;
    }
  });
  el.innerHTML = h;
  const ex = KF.stopsExtra(pts, num(S.fuel.integ, 7), num(S.fuel.taxi, 7));
  updateAutoFields(res);
  $('#log-sum').innerHTML = pts.length > 1 ? `<span><b>${f1(res.totD)}</b> NM</span><span><b>${mins(res.totT)}</b> en vol</span><span><b>${f1(res.totF)}</b> L</span>${ex.min ? `<span>+${ex.min}' escales</span>` : ''}` : '';
}
$('#legs').addEventListener('click', e => {
  const li = e.target.closest('.pt'); if (!li) return;
  const i = +li.dataset.i, b = e.target.closest('button'); if (!b) return;
  if (b.dataset.a === 'del') S.pts.splice(i, 1);
  else if (b.dataset.a === 'up' && i > 0) [S.pts[i - 1], S.pts[i]] = [S.pts[i], S.pts[i - 1]];
  else if (b.dataset.a === 'down' && i < S.pts.length - 1) [S.pts[i + 1], S.pts[i]] = [S.pts[i], S.pts[i + 1]];
  else if (b.dataset.stop) S.pts[i].stop = b.dataset.stop;
  else return;
  changed(false);
});
$('#legs').addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.f === 'name') { const li = t.closest('.pt'); S.pts[+li.dataset.i].name = t.value; save(); drawRoute(false); }
  if (t.dataset.alt) { S.pts[+t.dataset.alt].alt = t.value; save(); if (S.p.wmode === 'forecast' && OM) { computeLegWinds(); drawRoute(false); renderLog(); } }
});

// =====================================================================
// METEO
// =====================================================================
const WX_DOCS = 'kf.wxdocs';
let OM = null, omBusy = null, windTimer = null;

function wxIds() {
  const ids = S.pts.filter(p => p.icao).map(p => p.icao).concat(S.wxExtra || []);
  return [...new Set(ids)];
}
// terrains de la route avec leur heure de passage prévue
function routeAds() {
  const res = KF.computeLog(S.pts, params()), dep = params().dep;
  const out = [];
  S.pts.forEach((p, i) => {
    if (!p.icao || out.some(o => o.icao === p.icao && o.idx === i)) return;
    const eta = i === 0 ? dep : res.legs[i - 1] && res.legs[i - 1].eta;
    const role = i === 0 ? 'Départ' : i === S.pts.length - 1 ? 'Arrivée' : 'Escale';
    out.push({ icao: p.icao, idx: i, eta, role, s: i === 0 ? 'D' : i === S.pts.length - 1 ? 'A' : String(i) });
  });
  for (const x of S.wxExtra || []) if (!out.some(o => o.icao === x)) out.push({ icao: x, idx: -1, eta: null, role: 'Ajouté', s: '' });
  return out;
}
async function fetchWx() {
  const ids = wxIds();
  if (!ids.length) { renderMeteo(); return; }
  $('#wx-time').textContent = 'Chargement…';
  const model = Promise.all([ensureModel(true).catch(() => null), ensureProfile().catch(() => null)]);
  try {
    const r = await fetch('api/wx?ids=' + encodeURIComponent(ids.join(',')));
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    WXH = j.hist || {}; delete j.hist;
    S.wx = j; S.wxAt = Date.now(); save();
  } catch (e) {
    $('#wx-time').textContent = 'METAR/TAF indisponibles (' + e.message + ').';
    await model; renderMeteo(true); return;
  }
  await model;
  renderMeteo(); updateStatus();
}
let WXH = {}; // historique 24 h (en mémoire seulement)
$('#wx-refresh').onclick = fetchWx;
$('#wx-add').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const v = e.target.value.trim().toUpperCase();
  if (!/^[A-Z]{4}$/.test(v)) return toast('Code OACI à 4 lettres');
  S.wxExtra = [...new Set([...(S.wxExtra || []), v])]; e.target.value = ''; save(); fetchWx();
});
$('#wx-nav').addEventListener('click', e => {
  const b = e.target.closest('[data-go]'); if (!b) return;
  document.getElementById(b.dataset.go).scrollIntoView({ behavior: 'smooth', block: 'start' });
});

function wxFor(icao) {
  const w = S.wx || {};
  const m = (w.metar || []).find(x => x.icaoId === icao);
  const t = (w.taf || []).find(x => x.icaoId === icao);
  const obs = m ? (typeof m.obsTime === 'number' ? new Date(m.obsTime * 1000) : new Date(String(m.reportTime || '').replace(' ', 'T') + 'Z')) : null;
  const taf = t ? KF.parseTaf(t.rawTAF, new Date(S.wxAt || Date.now())) : null;
  return { metar: m ? KF.parseMetar(m.rawOb) : null, rawTaf: t ? t.rawTAF : null, taf, obs };
}
const xwMax = () => num(ac().xwind, 15);

// ---------- modèle Open-Meteo : vents en altitude + prévision de surface ----------
function samplePoints() {
  const pts = [], res = KF.computeLog(S.pts, params());
  wxIds().forEach(i => { const a = AD.byId[i]; if (a) pts.push({ key: 'ad:' + i, lat: a.la, lon: a.lo }); });
  res.legs.forEach((lg, i) => pts.push({ key: 'leg:' + i, lat: (lg.from.lat + lg.to.lat) / 2, lon: (lg.from.lon + lg.to.lon) / 2 }));
  return pts;
}
async function ensureModel(force) {
  const pts = samplePoints();
  if (!pts.length) return null;
  const sig = pts.map(p => p.lat.toFixed(2) + ',' + p.lon.toFixed(2)).join(';');
  if (OM && OM.sig === sig && Date.now() - OM.at < (force ? 15 : 60) * 6e4) return OM;
  if (omBusy && omBusy.sig === sig) return omBusy.p;
  const p = KFM.fetchModel(pts).then(data => {
    OM = { sig, at: Date.now(), byKey: Object.fromEntries(pts.map((q, k) => [q.key, data[k]])) };
    omBusy = null; return OM;
  }).catch(e => { omBusy = null; OM = OM && OM.sig === sig ? OM : null; S.omErr = e.message; throw e; });
  omBusy = { sig, p };
  return p;
}
const legAlt = i => num(S.pts[i + 1] && S.pts[i + 1].alt, num(S.p.alt, 2500));

// échantillons le long de la route (tous les ~4 NM, 40 au plus) avec l'heure de passage
let PF = null, pfBusy = null;
function routeSamples() {
  const res = KF.computeLog(S.pts, params()), dep = params().dep;
  if (!res.legs.length || !dep) return null;
  const step = Math.max(4, res.totD / 40), out = [], wps = [];
  let d0 = 0, t0 = 0;
  res.legs.forEach((lg, i) => {
    wps.push({ d: d0, name: lg.from.icao || lg.from.name, t: dep.getTime() + t0 * 6e4 });
    const n = Math.max(1, Math.round(lg.dist / step));
    for (let k = i ? 1 : 0; k <= n; k++) {
      const f = k / n, lt = Number.isFinite(lg.t) ? lg.t : 0;
      out.push({ d: d0 + lg.dist * f, lat: lg.from.lat + (lg.to.lat - lg.from.lat) * f, lon: lg.from.lon + (lg.to.lon - lg.from.lon) * f,
        t: dep.getTime() + (t0 + lt * f) * 6e4, alt: legAlt(i), leg: i });
    }
    d0 += lg.dist; t0 += Number.isFinite(lg.t) ? lg.t : 0;
  });
  const last = res.legs[res.legs.length - 1];
  wps.push({ d: d0, name: last.to.icao || last.to.name, t: dep.getTime() + t0 * 6e4 });
  return { samples: out, wps, res };
}
async function ensureProfile() {
  const rs = routeSamples(); if (!rs) { PF = null; return null; }
  const sig = rs.samples.map(p => p.lat.toFixed(2) + ',' + p.lon.toFixed(2)).join(';') + '|' + Math.floor(rs.samples[0].t / 36e5);
  if (PF && PF.sig === sig && Date.now() - PF.at < 30 * 6e4) return PF;
  if (pfBusy && pfBusy.sig === sig) return pfBusy.p;
  const t0 = rs.samples[0].t - 36e5, t1 = rs.samples[rs.samples.length - 1].t + 2 * 36e5;
  const p = KFM.fetchProfile(rs.samples, t0, t1).then(data => { PF = { sig, at: Date.now(), data }; pfBusy = null; return PF; })
    .catch(e => { pfBusy = null; S.pfErr = e.message; throw e; });
  pfBusy = { sig, p };
  return p;
}
// profil courant recalé sur la route actuelle (heures et altitudes à jour)
function profileView() {
  const rs = routeSamples(); if (!rs || !PF || PF.data.length !== rs.samples.length) return null;
  rs.samples.forEach((s, k) => { s.pr = KFM.profileAt(PF.data[k], s.t); });
  return rs;
}
function computeLegWinds() {
  if (!OM) return false;
  const p = params();
  let lw = [];
  for (let pass = 0; pass < 2; pass++) {
    const res = KF.computeLog(S.pts, Object.assign({}, p, { legWinds: pass ? lw : null }));
    const next = res.legs.map((lg, i) => {
      const pt = OM.byKey['leg:' + i]; if (!pt || !p.dep) return null;
      const t = p.dep.getTime() + (lg.cumT - (Number.isFinite(lg.t) ? lg.t / 2 : 0)) * 6e4;
      const lv = KFM.levelsAt(pt, t); if (!lv) return null;
      const w = KF.windAt(lv, legAlt(i));
      return w ? { dir: Math.round(w.dir), spd: Math.round(w.spd), temp: w.temp === null ? null : Math.round(w.temp), alt: legAlt(i), t } : null;
    });
    lw = next;
  }
  S.legW = lw; save();
  return true;
}
function scheduleWinds() {
  if (S.p.wmode !== 'forecast') return;
  clearTimeout(windTimer);
  windTimer = setTimeout(() => {
    ensureModel(false).then(() => { if (computeLegWinds()) { drawRoute(false); renderLog(); updateStatus(); if (!$('#view-meteo').hidden) { renderMeteo(); ensureProfile().then(renderMeteo).catch(() => {}); } } })
      .catch(e => toast('Vents prévus indisponibles (' + e.message + ')'));
  }, 700);
}
function setWindMode(on) {
  S.p.wmode = on ? 'forecast' : 'manual'; save();
  const cb = $('#wa-use'); if (cb) cb.checked = on;
  if (on) { toast('Vent prévu par branche : calcul en cours…'); scheduleWinds(); }
  else { $('#p-wdir').value = S.p.wdir || ''; $('#p-wspd').value = S.p.wspd || ''; toast('Vent manuel : saisis direction et force'); }
  drawRoute(false); renderLog(); updateStatus();
}
$('#btn-wfc').onclick = () => setWindMode(S.p.wmode !== 'forecast');

// ---------- évaluation automatique (TAF à l'heure de passage, METAR, nuit, vent de travers) ----------
function assess() {
  const out = [], ads = routeAds().filter(a => a.idx >= 0);
  const now = Date.now(), lvlOf = c => c === 'IFR' || c === 'LIFR' ? 'nogo' : c === 'MVFR' ? 'warn' : null;
  for (const a of ads) {
    const ad = AD.byId[a.icao], w = wxFor(a.icao), t = a.eta ? a.eta.getTime() : now;
    const when = a.eta ? KFM.hm(a.eta) : 'maintenant';
    let wind = null, src = null;
    const hour = w.taf && KF.tafHours(w.taf, 40).find(h => t >= h.t.getTime() && t < h.t.getTime() + 36e5);
    if (hour) {
      src = 'TAF';
      const l = lvlOf(hour.cat);
      if (l) out.push({ lvl: l, txt: `${a.icao} à ${when} : prévu ${hour.cat}` + (hour.ceiling !== null ? ` (plafond ${hour.ceiling} ft)` : '') + (hour.cond.vis < 8000 ? ` (visi ${KFM.fmtVis(hour.cond.vis)})` : '') });
      if (hour.ts || hour.cb) out.push({ lvl: 'warn', txt: `${a.icao} à ${when} : orage ou CB prévus` });
      if (hour.tmp) {
        const lt = lvlOf(hour.tmp.cat);
        if (lt || hour.tmp.ts) out.push({ lvl: 'warn', txt: `${a.icao} à ${when} : ${hour.tmp.type === 'TEMPO' ? 'temporairement' : 'probabilité ' + hour.tmp.prob + ' %'} ${hour.tmp.cat}${hour.tmp.ts ? ' avec orage' : ''}` });
      }
      wind = hour.tmp && hour.tmp.cond.wind && (hour.tmp.cond.wind.gust || 0) > ((hour.cond.wind || {}).gust || 0) ? hour.tmp.cond.wind : hour.cond.wind;
    } else if (w.metar && Math.abs(t - now) < 2 * 36e5) {
      src = 'METAR';
      const c = KF.flightCat(w.metar.vis, w.metar.ceiling), l = lvlOf(c);
      if (l) out.push({ lvl: l, txt: `${a.icao} : ${c} observé (METAR)` });
      if (w.metar.cb || w.metar.wx.some(x => /TS/.test(x))) out.push({ lvl: 'warn', txt: `${a.icao} : orage ou CB observés` });
      wind = w.metar.wind;
    } else if (OM && OM.byKey['ad:' + a.icao]) {
      const s = KFM.surfaceAt(OM.byKey['ad:' + a.icao], t);
      if (s) {
        src = 'modèle';
        const base = Number.isFinite(s.temp) && Number.isFinite(s.dew) ? (s.temp - s.dew) * 400 : null;
        if (s.code >= 95) out.push({ lvl: 'warn', txt: `${a.icao} à ${when} : orage prévu par le modèle` });
        if (s.code === 45 || s.code === 48 || (base !== null && base < 300 && s.low > 60)) out.push({ lvl: 'warn', txt: `${a.icao} à ${when} : brouillard ou nuages très bas possibles (modèle)` });
        wind = { dir: s.wdir, spd: Math.round(s.wspd), gust: s.gust > s.wspd + 8 ? Math.round(s.gust) : null };
      }
    }
    if (!src) out.push({ lvl: 'info', txt: `${a.icao} : ni TAF ni METAR utilisables pour ${when}. Ajoute un terrain voisin.` });
    if (wind && ad) {
      const comps = KFM.components(ad, wind);
      const best = comps[0];
      if (best && best.head !== null && best.crossG > xwMax()) out.push({ lvl: 'warn', txt: `${a.icao} à ${when} : vent de travers ${Math.round(best.crossG)} kt sur la meilleure piste (${best.id}), limite ${xwMax()} kt` });
    }
    if (ad && a.eta) {
      const sun = KF.sun(ad.la, ad.lo, a.eta);
      if (sun.nightStart && (a.eta > sun.nightStart || a.eta < sun.nightEnd)) out.push({ lvl: 'nogo', txt: `${a.icao} à ${when} : nuit aéronautique (de ${KFM.hm(sun.nightStart)} à ${KFM.hm(sun.nightEnd)})` });
    }
  }
  // le long des branches, à l'altitude prévue (coupe du modèle)
  const pv = profileView();
  if (pv) {
    pv.res.legs.forEach((lg, i) => {
      const ss = pv.samples.filter(s => s.leg === i && s.pr);
      if (!ss.length) return;
      const name = (lg.from.icao || lg.from.name) + ' → ' + (lg.to.icao || lg.to.name);
      const at = ss.map(s => KFM.condAt(s.pr, s.alt)).filter(Boolean);
      const cloudy = at.filter(c => c.cc >= 70).length / ss.length, ice = at.filter(c => c.cc >= 50 && c.temp <= 0 && c.temp >= -15).length;
      if (cloudy >= 0.3) out.push({ lvl: 'warn', txt: `${name} : nuages prévus à ${legAlt(i)} ft sur ${Math.round(cloudy * 100)} % de la branche (modèle)` });
      if (ice) out.push({ lvl: 'warn', txt: `${name} : givrage possible à ${legAlt(i)} ft (nuages sous 0 °C, modèle)` });
      if (ss.some(s => s.pr.code >= 95)) out.push({ lvl: 'warn', txt: `${name} : orages prévus par le modèle` });
      const iso = Math.min(...ss.map(s => s.pr.iso0).filter(Number.isFinite));
      if (Number.isFinite(iso) && iso < legAlt(i) + 1000 && !ice) out.push({ lvl: 'info', txt: `${name} : iso 0 °C vers ${Math.round(iso / 100) * 100} ft, proche de ton altitude` });
    });
  }
  const lvl = out.some(o => o.lvl === 'nogo') ? 'poor' : out.some(o => o.lvl === 'warn') ? 'marginal' : ads.length ? 'good' : null;
  return { items: out, lvl };
}

// ---------- rendu de la page ----------
function nearMetar(icao) {
  const a = AD.byId[icao]; if (!a) return '';
  const near = AD.list.filter(b => (b.t === 'm' || b.t === 'l') && b.i !== icao && !wxIds().includes(b.i))
    .map(b => ({ b, d: KF.leg({ lat: a.la, lon: a.lo }, { lat: b.la, lon: b.lo }).dist }))
    .sort((x, y) => x.d - y.d).slice(0, 3);
  if (!near.length) return '';
  return '<div class="row-actions near"><span class="muted small">Terrains voisins avec METAR probable :</span>' + near.map(n => `<button class="btn sm" data-addwx="${esc(n.b.i)}">+ ${esc(n.b.i)} <small>${r0(n.d)} NM</small></button>`).join('') + '</div>';
}
$('#wx-cards').addEventListener('click', e => {
  const b = e.target.closest('[data-addwx]');
  if (b) { S.wxExtra = [...new Set([...(S.wxExtra || []), b.dataset.addwx])]; save(); fetchWx(); return; }
  const d = e.target.closest('[data-delwx]');
  if (d) { S.wxExtra = (S.wxExtra || []).filter(x => x !== d.dataset.delwx); save(); renderMeteo(); }
});
const ago = d => { const m = Math.round((Date.now() - d) / 6e4); return m < 60 ? 'il y a ' + m + ' min' : 'il y a ' + Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); };

function adCard(a) {
  const ad = AD.byId[a.icao], w = wxFor(a.icao), m = w.metar;
  const marks = [];
  if (a.eta) marks.push({ t: a.eta.getTime(), s: a.s ? '▼' + a.s : '▼', l: a.role + ' prévu à ' + KFM.hm(a.eta) });
  const sun = ad ? KF.sun(ad.la, ad.lo, a.eta || new Date()) : null;
  if (sun && sun.nightStart) marks.push({ t: sun.nightStart.getTime(), s: '☾', l: 'Début de la nuit aéronautique ' + KFM.hm(sun.nightStart) });
  const cat = m ? KF.flightCat(m.vis, m.ceiling) : 'UNK';
  const verdict = m ? KF.category(m) : 'unknown';
  const stale = w.obs && Date.now() - w.obs > 90 * 6e4;
  const head = `<header><h3>${esc(a.icao)}</h3><div class="wxc-name"><b>${esc(ad ? ad.n : '')}</b><small>${esc(a.role)}${a.eta ? ' · ' + KFM.hm(a.eta) : ''}${ad ? ' · ' + ad.e + ' ft' : ''}</small></div>
    ${m ? KFM.catBadge(cat) : ''}${w.obs ? `<span class="age${stale ? ' stale' : ''}">METAR ${ago(w.obs)}</span>` : ''}
    ${a.role === 'Ajouté' ? `<button class="btn sm ghost" data-delwx="${esc(a.icao)}" title="Retirer">✕</button>` : ''}</header>`;
  let body = '';
  if (m) {
    const comps = KFM.components(ad, m.wind), best = comps.find(c => c.head !== null && c.head >= -0.5);
    const da = ad ? KF.densityAlt(ad.e, m.qnh, m.temp) : null, spread = m.temp !== null && m.dew !== null ? m.temp - m.dew : null;
    body += `<div class="wxc-grid">
      <div class="wxc-wind">${KFM.windRose(ad, m.wind, best)}${KFM.compList(comps, xwMax())}</div>
      <div class="tiles">
        <div><small>Visibilité</small><b>${m.cavok ? '≥ 10 km' : KFM.fmtVis(m.vis)}</b></div>
        <div class="${spread !== null && spread <= 2 ? 'warnt' : ''}"><small>Temp / rosée</small><b>${m.temp ?? '—'}° / ${m.dew ?? '—'}°</b><em>${spread !== null ? 'écart ' + spread + '°' + (spread <= 2 ? ' · risque brouillard' : '') : ''}</em></div>
        <div><small>QNH</small><b>${m.qnh ?? '—'}<span class="u"> hPa</span></b></div>
        <div class="${da && da.da > (ad.e + 1500) ? 'warnt' : ''}"><small>Altitude densité</small><b>${da ? KFM.fmtFt(Math.round(da.da / 50) * 50) : '—'}</b><em>${da ? 'pression ' + KFM.fmtFt(Math.round(da.pa / 10) * 10) : ''}</em></div>
        <div><small>Soleil</small><b class="sm">↑ ${KFM.hm(sun && sun.rise)} · ↓ ${KFM.hm(sun && sun.set)}</b><em>nuit aéro ${KFM.hm(sun && sun.nightStart)}</em></div>
        <div><small>Plafond</small><b>${m.ceiling !== null ? KFM.fmtFt(m.ceiling) : m.cavok ? 'CAVOK' : 'aucun'}</b><em>${KFM.CAT_TXT[cat] ? '' : ''}</em></div>
      </div>
      <div class="wxc-clouds">${KFM.cloudColumn(m.clouds, m.cavok)}</div>
    </div>
    ${m.wx.length || m.cb ? `<p class="wxph">⚠ ${m.wx.map(KF.wxText).map(esc).join(', ')}${m.cb ? (m.wx.length ? ' · ' : '') + 'CB / TCU signalés' : ''}</p>` : ''}
    <p class="wxc-txt">${esc(KFM.metarText(m))}</p>`;
  } else {
    body += `<p class="muted">Pas de METAR pour ce terrain${S.wx ? '' : ' (pas encore chargé)'} : c'est normal pour la plupart des petits aérodromes.</p>${nearMetar(a.icao)}`;
  }
  if (w.taf) {
    const hours = KF.tafHours(w.taf, 30);
    body += `<h4>TAF heure par heure <small>${KFM.hm(w.taf.from)} → ${KFM.hm(w.taf.to)}${w.taf.issued ? ' · émis ' + ago(w.taf.issued) : ''}</small></h4>${KFM.tafStrip(hours, marks)}
      <details><summary>TAF en clair</summary>${KFM.tafList(w.taf)}</details>`;
  } else if (OM && OM.byKey['ad:' + a.icao]) {
    const from = Math.floor(Math.min(Date.now(), a.eta ? a.eta.getTime() - 2 * 36e5 : Date.now()) / 36e5) * 36e5;
    body += `<h4>Prévision du modèle <small>pas de TAF ici · Open-Meteo, non officiel</small></h4>${KFM.modelStrip(OM.byKey['ad:' + a.icao], from, 18, marks)}
      <p class="muted small">* Base des cumulus estimée par l'écart température / rosée (400 ft par degré). Indication grossière.</p>`;
  }
  if (WXH[a.icao] && WXH[a.icao].length > 2) body += `<details><summary>Historique 24 h (${WXH[a.icao].length} METAR)</summary>${KFM.histChart(WXH[a.icao])}</details>`;
  if (m || w.rawTaf) body += `<details><summary>Messages bruts</summary>${m ? '<pre>' + esc(m.raw) + '</pre>' : ''}${w.rawTaf ? '<pre>' + esc(w.rawTaf) + '</pre>' : ''}</details>`;
  return `<article class="wxc v-${verdict}">${head}${body}</article>`;
}

function aloftCols() {
  if (!OM) return [];
  const res = KF.computeLog(S.pts, params()), dep = params().dep;
  return res.legs.map((lg, i) => {
    const pt = OM.byKey['leg:' + i]; if (!pt) return null;
    const t = dep ? dep.getTime() + (lg.cumT - (Number.isFinite(lg.t) ? lg.t / 2 : 0)) * 6e4 : Date.now();
    const nm = p => p.icao || p.name;
    return { label: nm(lg.from) + ' → ' + nm(lg.to), sub: KFM.hm(new Date(t)) + ' · alt ' + legAlt(i), levels: KFM.levelsAt(pt, t), sfc: KFM.surfaceAt(pt, t), alt: legAlt(i), lw: S.legW && S.legW[i] };
  }).filter(Boolean);
}
function renderAloft() {
  const box = $('#wa-body');
  if (S.pts.length < 2) { box.innerHTML = '<div class="empty-card">Trace au moins une branche pour voir les vents prévus le long de ta route.</div>'; return; }
  if (!OM) { box.innerHTML = `<div class="empty-card">${S.omErr ? 'Modèle indisponible (' + esc(S.omErr) + ').' : 'Chargement du modèle…'}</div>`; return; }
  const cols = aloftCols();
  box.innerHTML = KFM.aloftTable(cols) +
    `<div class="wa-sum">${cols.map(c => c.lw ? `<span><b>${esc(c.label)}</b> ${String(c.lw.dir).padStart(3, '0')}°/${c.lw.spd} kt à ${c.lw.alt} ft${c.lw.temp !== null ? ', ' + (c.lw.temp > 0 ? '+' : '') + c.lw.temp + '°' : ''}</span>` : '').join('')}</div>
    <p class="muted small">Chaque colonne : milieu de la branche à l'heure où tu y passes. Ligne surlignée : altitude prévue de la branche (modifiable dans le log). Modèle Open-Meteo (Météo-France, ECMWF…), données CC BY 4.0, calculé ${ago(OM.at)}. Non officiel : compare au WINTEM d'Aeroweb.</p>`;
}

function xsecHtml() {
  const pv = profileView(); if (!pv) return '';
  return KFM.crossSection(pv.samples, pv.wps, { note: 'Modèle Open-Meteo, calculé ' + ago(PF.at) });
}
function renderXsec() {
  const box = $('#xs-body');
  if (S.pts.length < 2) { box.innerHTML = '<div class="empty-card">Trace ta route pour voir la coupe : nuages, iso 0 °C, givrage et pluie le long du trajet, à l’heure où tu passes.</div>'; return; }
  const h = xsecHtml();
  box.innerHTML = h || `<div class="empty-card">${S.pfErr ? 'Coupe indisponible (' + esc(S.pfErr) + ').' : 'Calcul de la coupe…'}</div>`;
}
const DWD_FRONTS = 'https://opendata.dwd.de/weather/charts/analysis/Z__C_EDZW_LATEST_tka01%2Cana_bwkman_dwdna_O_000000_000000_LATEST_WV12.png';
const frontsSrc = () => DWD_FRONTS + '?h=' + Math.floor(Date.now() / 36e5);
function renderFronts() {
  const img = $('#wx-fronts img');
  if (img && !img.dataset.h) { img.src = frontsSrc(); img.dataset.h = '1'; $('#wx-fronts a').href = DWD_FRONTS; }
}
function renderDocs() {
  const docs = store.get(WX_DOCS, []);
  $('#wx-doclist').innerHTML = docs.length ? docs.map((d, i) => `<figure class="wxdoc"><img src="${d.data}" alt="${esc(d.name)}" loading="lazy">
    <figcaption><input value="${esc(d.name)}" data-docname="${i}" aria-label="Titre"><small class="${Date.now() - d.at > 6 * 36e5 ? 'stale' : ''}">ajouté ${ago(d.at)}</small><button class="btn sm danger" data-deldoc="${i}">✕</button></figcaption></figure>`).join('')
    : '<p class="muted small">Aucune capture jointe.</p>';
}
$('#wx-docfile').onchange = async e => {
  const files = [...e.target.files]; e.target.value = '';
  const docs = store.get(WX_DOCS, []);
  for (const f of files) {
    try {
      const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(f); });
      const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      docs.push({ name: f.name.replace(/\.[^.]+$/, ''), at: Date.now(), data: c.toDataURL('image/jpeg', 0.82) });
    } catch (err) { toast('Image illisible : ' + f.name); }
  }
  while (docs.length > 6) docs.shift();
  try { localStorage.setItem(WX_DOCS, JSON.stringify(docs)); } catch (err) { toast('Mémoire pleine : supprime une capture'); }
  renderDocs();
};
$('#wx-doclist').addEventListener('click', e => {
  const b = e.target.closest('[data-deldoc]'); if (!b) return;
  const docs = store.get(WX_DOCS, []); docs.splice(+b.dataset.deldoc, 1); store.set(WX_DOCS, docs); renderDocs();
});
$('#wx-doclist').addEventListener('change', e => {
  const t = e.target; if (t.dataset.docname === undefined) return;
  const docs = store.get(WX_DOCS, []); docs[+t.dataset.docname].name = t.value; store.set(WX_DOCS, docs);
});
$('#wa-use').onchange = e => setWindMode(e.target.checked);
$('#wa-alt').addEventListener('input', e => { S.p.alt = e.target.value; save(); if (S.p.wmode === 'forecast') { computeLegWinds(); drawRoute(false); renderLog(); } renderAloft(); renderLog(); });

function renderMeteo(failed) {
  const ids = wxIds(), box = $('#wx-cards');
  if (S.wxAt && !failed) $('#wx-time').textContent = 'METAR/TAF ' + ago(S.wxAt);
  $('#wa-use').checked = S.p.wmode === 'forecast';
  $('#wa-alt').value = S.p.alt || '';
  if (!$('#wx-gl').innerHTML) $('#wx-gl').innerHTML = KFM.glossary();
  renderDocs();
  renderFronts();
  renderXsec();
  renderAloft();
  if (!ids.length) { box.innerHTML = '<div class="empty-card">Trace d’abord ta route dans l’onglet Carte : la météo des terrains s’affichera ici, à l’heure de ton passage.</div>'; $('#wx-verdict').innerHTML = ''; S.wxCat = null; return; }
  box.innerHTML = routeAds().map(adCard).join('');
  const as = assess();
  S.wxCat = S.wx || OM ? as.lvl : null;
  const lvl = { good: 'go', marginal: 'warn', poor: 'nogo' }[as.lvl];
  $('#wx-verdict').innerHTML = lvl && (S.wx || OM) ? verdictHtml(lvl,
    lvl === 'go' ? 'Rien de bloquant à l’heure de tes passages' : lvl === 'warn' ? 'Points d’attention sur la route' : 'Conditions défavorables pour un vol VFR',
    'TAF à l’heure prévue de chaque terrain, à défaut METAR ou modèle. Croise avec le briefing officiel.') +
    (as.items.length ? '<ul class="reasons">' + as.items.map(i => `<li class="r-${i.lvl}">${esc(i.txt)}</li>`).join('') + '</ul>' : '') : '';
}
function verdictHtml(kind, title, sub) {
  const lbl = { go: 'GO', warn: 'ATTENTION', nogo: 'NO GO' }[kind];
  return `<div class="vd ${kind}"><b>${lbl}</b><div><strong>${esc(title)}</strong><small>${esc(sub || '')}</small></div></div>`;
}

// =====================================================================
// AVION : masse, centrage, carburant
// =====================================================================
function fuelPlan() {
  const res = KF.computeLog(S.pts, params());
  const F = S.fuel, conso = num(F.conso, 25);
  const ex = KF.stopsExtra(S.pts, num(F.integ, 7), num(F.taxi, 7));
  const rows = [
    ['Roulage départ', num(F.taxi, 7)],
    ['Étape(s) en vol', S.pts.length > 1 ? res.totT : 0],
    ['Escales (intégrations, roulages)', ex.min],
    ['Intégration arrivée', S.pts.length > 1 ? num(F.integ, 7) : 0],
    ['Dégagement', num(F.alt, 10)],
    ['Réserve finale', num(F.res, 30)],
    ['Marge pilote', num(F.extra, 0)]
  ].map(([l, m]) => ({ l, m, L: m * conso / 60 }));
  const need = rows.reduce((s, r) => s + r.L, 0);
  const taxiL = rows[0].L;
  const tripL = rows[1].L + rows[2].L + rows[3].L;
  return { rows, need, taxiL, tripL, conso };
}
function mbState() {
  const a = ac(), fp = fuelPlan(), dens = a.fuel.density || 0.72;
  const fuelL = Math.min(num(S.fuelL, 0), a.fuel.capacity);
  const base = [{ mass: a.emptyMass, arm: a.emptyArm }].concat(a.stations.map(s => ({ mass: num(S.load[s.id], 0), arm: s.arm })));
  const zf = KF.mb(base);
  const toL = Math.max(0, fuelL - fp.taxiL), ldL = Math.max(0, toL - fp.tripL);
  const to = KF.mb(base.concat([{ mass: toL * dens, arm: a.fuel.arm }]));
  const ld = KF.mb(base.concat([{ mass: ldL * dens, arm: a.fuel.arm }]));
  const ramp = KF.mb(base.concat([{ mass: fuelL * dens, arm: a.fuel.arm }]));
  const issues = [];
  if (ramp.mass > a.mtow + 0.01 && to.mass > a.mtow + 0.01) issues.push('Masse au décollage ' + r0(to.mass) + ' kg > max ' + a.mtow + ' kg');
  if (!KF.inEnvelope(a.envelope, to.cg, to.mass)) issues.push('Centrage au décollage hors limites');
  if (!KF.inEnvelope(a.envelope, ld.cg, ld.mass)) issues.push('Centrage à l’atterrissage hors limites');
  if (!KF.inEnvelope(a.envelope, zf.cg, zf.mass)) issues.push('Centrage sans carburant hors limites');
  a.stations.forEach(s => { if (s.max && num(S.load[s.id], 0) > s.max) issues.push(s.label + ' : ' + num(S.load[s.id], 0) + ' kg > max ' + s.max + ' kg'); });
  if (fuelL < fp.need - 0.05) issues.push('Carburant insuffisant : ' + r0(fuelL) + ' L embarqués, ' + r0(fp.need) + ' L nécessaires');
  return { a, fp, fuelL, zf, to, ld, ramp, issues };
}

function renderAvion() {
  const sel = $('#ac-select');
  sel.innerHTML = aircraft.map(a => `<option value="${esc(a.id)}">${esc(a.id)} — ${esc(a.type)}</option>`).join('');
  sel.value = ac().id;
  const a = ac();
  $('#ac-source').textContent = a.source || '';
  $('#ac-load').innerHTML = a.stations.map(s => `<label class="fld wide"><span>${esc(s.label)}${s.max ? ` <em class="lim">max ${s.max}</em>` : ''}</span>
      <input type="number" inputmode="decimal" data-st="${esc(s.id)}" value="${esc(S.load[s.id] ?? 0)}"><em>kg</em></label>`).join('') +
    `<label class="fld wide"><span>Carburant <em class="lim">max ${a.fuel.capacity} L</em></span>
      <input type="number" inputmode="decimal" id="ac-fuel" value="${esc(S.fuelL)}"><em>L</em><button class="btn sm" id="ac-full" type="button">Plein</button></label>`;
  const F = S.fuel;
  $('#f-conso').value = F.conso; $('#f-taxi').value = F.taxi; $('#f-integ').value = F.integ;
  $('#f-alt').value = F.alt; $('#f-res').value = F.res; $('#f-extra').value = F.extra;
  updateAvion();
}
$('#ac-select').onchange = e => {
  S.acId = e.target.value; const a = ac();
  S.load = Object.fromEntries(a.stations.map(s => [s.id, S.load[s.id] ?? s.def ?? 0]));
  S.fuel.conso = a.conso; S.p.tas = a.tas; $('#p-tas').value = a.tas;
  save(); renderAvion(); drawRoute(false); renderLog();
};
$('#ac-load').addEventListener('input', e => {
  if (e.target.dataset.st) S.load[e.target.dataset.st] = e.target.value;
  if (e.target.id === 'ac-fuel') S.fuelL = e.target.value;
  save(); updateAvion();
});
$('#ac-load').addEventListener('click', e => {
  if (e.target.id === 'ac-full') { S.fuelL = ac().fuel.capacity; $('#ac-fuel').value = S.fuelL; save(); updateAvion(); }
});
['conso', 'taxi', 'integ', 'alt', 'res', 'extra'].forEach(k => {
  $('#f-' + k).addEventListener('input', e => { S.fuel[k] = e.target.value; save(); updateAvion(); renderLog(); });
});

function updateAvion() {
  const st = mbState(), a = st.a;
  $('#ac-total').innerHTML = `<div class="${st.to.mass > a.mtow ? 'bad' : ''}"><small>Masse au décollage</small><b>${f1(st.to.mass)} kg</b><em>max ${a.mtow} kg · marge ${f1(a.mtow - st.to.mass)} kg</em></div>`;
  const lim = KF.limitsAt(a.envelope, st.to.mass);
  $('#ac-cg').innerHTML = `
    <div><small>CG décollage</small><b>${st.to.cg.toFixed(3)} m</b></div>
    <div><small>CG atterrissage</small><b>${st.ld.cg.toFixed(3)} m</b></div>
    <div><small>Moment décollage</small><b>${f1(st.to.moment)}</b></div>
    <div><small>Limites à ${r0(st.to.mass)} kg</small><b>${lim ? lim.fwd.toFixed(3) + ' → ' + lim.aft.toFixed(3) : '—'}</b></div>`;
  drawChart(st);
  // carburant
  const fp = st.fp;
  $('#fuel-tbl').innerHTML = '<thead><tr><th>Poste</th><th>Temps</th><th>Litres</th></tr></thead><tbody>' +
    fp.rows.map(r => `<tr><td>${esc(r.l)}</td><td>${mins(r.m)}</td><td>${f1(r.L)}</td></tr>`).join('') +
    `</tbody><tfoot><tr><td>Total nécessaire</td><td>${mins(fp.rows.reduce((s, r) => s + r.m, 0))}</td><td>${f1(fp.need)} L</td></tr></tfoot>`;
  const ok = st.fuelL >= fp.need, pct = Math.min(100, fp.need / Math.max(st.fuelL, 1) * 100);
  $('#fuel-gauge').innerHTML = `<div class="bar ${ok ? 'ok' : 'ko'}"><i style="width:${pct.toFixed(1)}%"></i></div>
    <div class="bar-lbl"><span>${f1(fp.need)} L nécessaires</span><b>${ok ? '✓ Carburant OK · marge ' + f1(st.fuelL - fp.need) + ' L' : '✗ Manque ' + f1(fp.need - st.fuelL) + ' L'}</b><span>${f1(st.fuelL)} L embarqués</span></div>`;
  $('#ac-verdict').innerHTML = st.issues.length ? verdictHtml('nogo', st.issues[0], st.issues.slice(1).join(' · ')) :
    verdictHtml('go', 'Masse, centrage et carburant OK', 'Selon les données saisies. Vérifie avec le manuel de vol.');
  if (window.KFP) KFP.schema();
  if (window.KFX) KFX.mc();
  updateStatus();
}

function drawChart(st) {
  const box = $('#ac-chart');
  const a = st.a, env = a.envelope;
  const xs = env.map(p => p[0]).concat([st.to.cg, st.ld.cg, st.zf.cg]), ys = env.map(p => p[1]).concat([st.to.mass, st.ld.mass, st.zf.mass]);
  const x0 = Math.min(...xs) - 0.03, x1 = Math.max(...xs) + 0.03, y0 = Math.floor((Math.min(...ys) - 20) / 20) * 20, y1 = Math.ceil((Math.max(...ys) + 20) / 20) * 20;
  const draw = () => {
    const W = box.clientWidth || 400, H = box.clientHeight || 300, pl = 44, pr = 12, pt = 12, pb = 26;
    const X = v => pl + (v - x0) / (x1 - x0) * (W - pl - pr), Y = v => H - pb - (v - y0) / (y1 - y0) * (H - pt - pb);
    let g = '';
    for (let v = y0; v <= y1; v += 40) g += `<line x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${pl - 6}" y="${Y(v) + 4}" class="ax" text-anchor="end">${v}</text>`;
    const step = (x1 - x0) > 0.3 ? 0.06 : 0.04;
    for (let v = Math.ceil(x0 / step) * step; v <= x1; v += step) g += `<line y1="${pt}" y2="${H - pb}" x1="${X(v)}" x2="${X(v)}" class="grid"/><text x="${X(v)}" y="${H - pb + 16}" class="ax" text-anchor="middle">${v.toFixed(2)}</text>`;
    const poly = env.map(p => X(p[0]) + ',' + Y(p[1])).join(' ');
    // zones avant / optimale / arrière (tiers de la plage de centrage à chaque masse)
    const mLo = Math.min(...env.map(p => p[1])), mHi = Math.max(...env.map(p => p[1]));
    const band = (f0, f1c) => { const up = [], dn = []; for (let k = 0; k <= 24; k++) { const m = mLo + (mHi - mLo) * k / 24, lm = KF.limitsAt(env, m); if (!lm) continue; up.push(X(lm.fwd + (lm.aft - lm.fwd) * f0) + ',' + Y(m)); dn.unshift(X(lm.fwd + (lm.aft - lm.fwd) * f1c) + ',' + Y(m)); } return up.concat(dn).join(' '); };
    g += `<polygon points="${band(0, 1 / 3)}" class="zb zb-av"/><polygon points="${band(1 / 3, 2 / 3)}" class="zb zb-op"/><polygon points="${band(2 / 3, 1)}" class="zb zb-ar"/>`;
    const lmB = KF.limitsAt(env, mLo + 1);
    if (lmB) [['AVANT', 1 / 6, 'zb-tav'], ['OPTIMAL', .5, 'zb-top'], ['ARRIÈRE', 5 / 6, 'zb-tar']].forEach(([t, f, c]) => { g += `<text x="${X(lmB.fwd + (lmB.aft - lmB.fwd) * f)}" y="${Y(mLo) - 6}" class="zb-t ${c}" text-anchor="middle">${t}</text>`; });
    const mtow = `<line x1="${pl}" x2="${W - pr}" y1="${Y(a.mtow)}" y2="${Y(a.mtow)}" class="mtow"/>`;
    const pt3 = (p, cls, lbl, dy) => { const right = X(p.cg) < W - 110; return `<circle cx="${X(p.cg)}" cy="${Y(p.mass)}" r="6" class="pt ${cls}"/><text x="${X(p.cg) + (right ? 10 : -10)}" y="${Y(p.mass) + dy}" class="lbl" text-anchor="${right ? 'start' : 'end'}">${lbl}</text>`; };
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Enveloppe de centrage">
      ${g}<polygon points="${poly}" class="env"/>${mtow}
      <line x1="${X(st.to.cg)}" y1="${Y(st.to.mass)}" x2="${X(st.ld.cg)}" y2="${Y(st.ld.mass)}" class="path"/>
      ${pt3(st.zf, 'zf', 'Sans carbu', 4)}${pt3(st.ld, 'ld', 'Atterrissage', 18)}${pt3(st.to, 'to', 'Décollage', -8)}</svg>`;
  };
  draw();
  if (!box._ro) { box._ro = new ResizeObserver(() => { if (!$('#view-avion').hidden) updateAvion(); }); box._ro.observe(box); }
}

// éditeur d'avion
function acForm(a) {
  const st = id => a.stations.find(s => s.id === id) || {};
  return `<form class="acf" onsubmit="return false">
  <label>Immatriculation<input name="id" value="${esc(a.id)}" required></label>
  <label>Type<input name="type" value="${esc(a.type)}"></label>
  <label>Masse à vide (kg)<input name="emptyMass" type="number" step="0.1" value="${a.emptyMass}"></label>
  <label>Bras à vide (m)<input name="emptyArm" type="number" step="0.0001" value="${a.emptyArm}"></label>
  <label>Masse max décollage (kg)<input name="mtow" type="number" value="${a.mtow}"></label>
  <label>Bras sièges avant (m)<input name="armFront" type="number" step="0.001" value="${st('pilot').arm ?? 0.45}"></label>
  <label>Bras sièges arrière (m, vide si 2 places)<input name="armRear" type="number" step="0.001" value="${st('rear').arm ?? ''}"></label>
  <label>Bras bagages (m)<input name="armBag" type="number" step="0.001" value="${st('bag').arm ?? ''}"></label>
  <label>Bagages max (kg)<input name="bagMax" type="number" value="${st('bag').max ?? ''}"></label>
  <label>Bras carburant (m)<input name="armFuel" type="number" step="0.001" value="${a.fuel.arm}"></label>
  <label>Capacité carburant utilisable (L)<input name="cap" type="number" value="${a.fuel.capacity}"></label>
  <label>Vitesse de croisière TAS (kt)<input name="tas" type="number" value="${a.tas}"></label>
  <label>Consommation (L/h)<input name="conso" type="number" step="0.5" value="${a.conso}"></label>
  <label>Vent de travers max démontré (kt)<input name="xwind" type="number" value="${a.xwind ?? 15}"></label>
  <label class="full">Enveloppe de centrage : un point par ligne « bras ; masse », dans l'ordre du contour
    <textarea name="env" rows="6">${a.envelope.map(p => p[0] + ' ; ' + p[1]).join('\n')}</textarea></label>
  <label class="full">Source / remarques<input name="source" value="${esc(a.source || '')}"></label>
  </form>`;
}
function readAcForm(old) {
  const f = $('#modal-body form'), g = n => f.elements[n].value.trim();
  const env = g('env').split('\n').map(l => l.split(/[;\t]/).map(v => num(v, NaN))).filter(p => p.length >= 2 && p.every(Number.isFinite)).map(p => [p[0], p[1]]);
  if (!g('id')) { toast('Immatriculation obligatoire'); return null; }
  if (env.length < 3) { toast('Enveloppe : au moins 3 points'); return null; }
  const stations = [{ id: 'pilot', label: 'Pilote', arm: num(g('armFront'), 0.45), def: 75 }, { id: 'pax', label: 'Passager avant', arm: num(g('armFront'), 0.45), def: 0 }];
  if (g('armRear')) stations.push({ id: 'rear', label: 'Passagers arrière', arm: num(g('armRear'), 1), def: 0 });
  if (g('armBag')) stations.push({ id: 'bag', label: 'Bagages', arm: num(g('armBag'), 1), def: 0, max: g('bagMax') ? num(g('bagMax'), 0) : undefined });
  return { id: g('id').toUpperCase(), type: g('type'), emptyMass: num(g('emptyMass'), 0), emptyArm: num(g('emptyArm'), 0), mtow: num(g('mtow'), 0),
    stations, fuel: { arm: num(g('armFuel'), 1), capacity: num(g('cap'), 0), density: (old && old.fuel.density) || 0.72 },
    envelope: env, tas: num(g('tas'), 100), conso: num(g('conso'), 25), xwind: num(g('xwind'), 15), source: g('source') };
}
function saveAc(nw, oldId) {
  const i = aircraft.findIndex(a => a.id === oldId);
  if (i >= 0) aircraft[i] = nw; else aircraft.push(nw);
  store.set('kf.aircraft', aircraft); S.acId = nw.id;
  S.load = Object.fromEntries(nw.stations.map(s => [s.id, S.load[s.id] ?? s.def ?? 0]));
  save(); renderAvion(); toast('Avion enregistré');
}
$('#ac-edit').onclick = () => { const a = ac(); modal('Modifier ' + a.id, acForm(a), [
  { label: 'Supprimer', cls: 'danger', fn: () => { if (aircraft.length < 2) { toast('Garde au moins un avion'); return false; } aircraft = aircraft.filter(x => x.id !== a.id); store.set('kf.aircraft', aircraft); S.acId = aircraft[0].id; save(); renderAvion(); } },
  { label: 'Annuler' }, { label: 'Enregistrer', cls: 'primary', fn: () => { const n = readAcForm(a); if (!n) return false; saveAc(n, a.id); } }]); };
$('#ac-new').onclick = () => { const t = JSON.parse(JSON.stringify(ac())); t.id = ''; t.source = 'Saisi depuis la fiche de pesée'; modal('Ajouter un avion', '<p class="muted">Pré-rempli avec l’avion actuel : remplace par les valeurs de ta fiche de pesée.</p>' + acForm(t), [
  { label: 'Annuler' }, { label: 'Ajouter', cls: 'primary', fn: () => { const n = readAcForm(null); if (!n) return false; if (aircraft.some(x => x.id === n.id)) { toast('Cette immatriculation existe déjà'); return false; } saveAc(n, null); } }]); };

// =====================================================================
// DOSSIER
// =====================================================================
function renderDossier() {
  $('#nav-name').value = S.name || autoName();
  $('#nav-notes').value = S.notes || '';
  const pts = S.pts, res = KF.computeLog(pts, params()), st = mbState(), p = params();
  const depD = p.dep;
  let h = `<header class="d-head"><div><h1>${esc(S.name || autoName() || 'Navigation')}</h1>
    <p>${depD ? depD.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + ' · départ ' + hhmmZ(depD) + ' (' + depD.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) + ' loc.)' : ''}</p></div>
    <div class="d-meta"><b>${esc(st.a.id)}</b> ${esc(st.a.type)}<br>TAS ${r0(p.tas)} kt · vent ${S.p.wmode === 'forecast' ? 'prévu par branche (modèle)' : S.p.wspd ? deg3(p.wdir) + '/' + r0(p.wspd) + ' kt' : 'calme'} · Dm ${p.dm}°E<br>AIRAC ${airacLabel().replace(/_/g, ' ')}</div></header>`;
  // heures de nuit aéronautique au départ et à l'arrivée
  const adDep = pts[0] && pts[0].icao && AD.byId[pts[0].icao], adArr = pts.length > 1 && pts[pts.length - 1].icao && AD.byId[pts[pts.length - 1].icao];
  if (depD && (adDep || adArr)) {
    const sd = adDep && KF.sun(adDep.la, adDep.lo, depD), sa = adArr && KF.sun(adArr.la, adArr.lo, depD);
    h += `<div class="d-night">${sd && sd.nightEnd ? `<span>☀ <b>${hhmmZ(sd.nightEnd)}</b> fin de nuit ${esc(adDep.i)}</span>` : ''}${sa && sa.nightStart ? `<span>☾ <b>${hhmmZ(sa.nightStart)}</b> début de nuit ${esc(adArr.i)}</span>` : ''}</div>`;
  }
  if (pts.length < 2) h += '<p class="empty-card">Trace au moins deux points dans l’onglet Carte pour générer le log.</p>';
  else {
    h += `<div data-sec="log"><h2>Log de navigation</h2><div class="scroll"><table class="tbl log-tbl"><thead><tr>
      <th>Branche</th><th>Alt</th><th>Vent</th><th>Rv</th><th>Rm</th><th>Cm</th><th>Dist</th><th>Vs</th><th>Tps</th><th>HE</th><th>HR</th><th>Carbu</th></tr></thead><tbody>`;
    res.legs.forEach((lg, i) => {
      h += `<tr><td class="br"><b>${esc(lg.from.icao || lg.from.name)}</b> → <b>${esc(lg.to.icao || lg.to.name)}</b></td>
        <td>${esc(pts[i + 1].alt || S.p.alt || 2500)}</td><td>${lg.wind ? deg3(lg.wind.dir) + '/' + lg.wind.spd : S.p.wspd ? deg3(p.wdir) + '/' + r0(p.wspd) : '—'}</td><td>${deg3(lg.rv)}</td><td>${deg3(lg.rm)}</td><td class="hl">${deg3(lg.cm)}</td>
        <td>${f1(lg.dist)}</td><td>${r0(lg.gs)}</td><td>${r0(lg.t)}'</td><td>${hhmmZ(lg.eta)}</td><td class="blank"></td><td>${f1(st.fuelL - st.fp.taxiL - lg.cumF)}</td></tr>`;
    });
    h += `</tbody><tfoot><tr><td>Total</td><td></td><td></td><td></td><td></td><td></td><td>${f1(res.totD)}</td><td></td><td>${mins(res.totT)}</td><td></td><td></td><td></td></tr></tfoot></table></div>
      <p class="muted small">Carbu = litres restants estimés en fin de branche. HR = heure réelle, à remplir en vol.</p></div>`;
    // fréquences terrains
    const ads = [...new Set(pts.filter(x => x.icao).map(x => x.icao))].map(i => AD.byId[i]).filter(Boolean);
    if (ads.length) h += '<div data-sec="ads"><h2>Terrains</h2><div class="d-ads">' + ads.map(a => `<div><b>${esc(a.i)}</b> ${esc(a.n)} · ${a.e} ft<br><small>${freqText(a) || 'Fréquences : voir VAC'}</small><br><small>${rwyText(a)}</small><br><a class="noprint" href="${vacUrl(a.i)}" target="_blank" rel="noopener">Carte VAC SIA</a></div>`).join('') + '</div></div>';
  }
  // carburant + M&C
  h += `<div class="d-two" data-sec="mc"><div><h2>Carburant</h2><table class="tbl">${st.fp.rows.map(r => `<tr><td>${esc(r.l)}</td><td>${mins(r.m)}</td><td>${f1(r.L)} L</td></tr>`).join('')}
    <tr class="tot"><td>Nécessaire</td><td></td><td>${f1(st.fp.need)} L</td></tr><tr class="tot"><td>Embarqué</td><td></td><td>${f1(st.fuelL)} L</td></tr></table></div>
    <div><h2>Masse et centrage</h2><table class="tbl">
    ${st.a.stations.map(s => `<tr><td>${esc(s.label)}</td><td>${f1(num(S.load[s.id], 0))} kg</td></tr>`).join('')}
    <tr><td>Masse au décollage</td><td><b>${f1(st.to.mass)} kg</b> / ${st.a.mtow}</td></tr>
    <tr><td>CG décollage / atterrissage</td><td>${st.to.cg.toFixed(3)} / ${st.ld.cg.toFixed(3)} m</td></tr>
    <tr class="tot"><td>Statut</td><td>${st.issues.length ? '✗ ' + esc(st.issues.join(' · ')) : '✓ Dans les limites'}</td></tr></table></div></div>`;
  // météo
  const ids = wxIds().filter(i => wxFor(i).metar || wxFor(i).rawTaf);
  if (ids.length || OM) {
    const as = assess();
    h += '<div data-sec="wx"><h2>Météo</h2>' + (S.wxAt ? `<p class="muted small">METAR/TAF relevés à ${new Date(S.wxAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</p>` : '');
    if (as.items.length) h += '<ul class="reasons">' + as.items.map(i => `<li class="r-${i.lvl}">${esc(i.txt)}</li>`).join('') + '</ul>';
    else if (as.lvl === 'good') h += '<p>Rien de bloquant relevé à l’heure de tes passages (TAF, METAR, modèle).</p>';
    const sunRows = routeAds().filter(a => a.idx >= 0 && AD.byId[a.icao]).map(a => { const ad = AD.byId[a.icao], s2 = KF.sun(ad.la, ad.lo, a.eta || new Date()); return `<tr><td><b>${esc(a.icao)}</b> ${esc(a.role)}</td><td>${a.eta ? KFM.hm(a.eta) : '—'}</td><td>${KFM.hm(s2.rise)} / ${KFM.hm(s2.set)}</td><td>${KFM.hm(s2.nightStart)}</td></tr>`; }).join('');
    if (sunRows) h += `<table class="tbl"><thead><tr><th>Terrain</th><th>Passage</th><th>Lever / coucher</th><th>Nuit aéro</th></tr></thead><tbody>${sunRows}</tbody></table>`;
    h += ids.map(i => { const w = wxFor(i); return `<pre class="d-wx">${w.metar ? esc(w.metar.raw) : ''}${w.rawTaf ? '\n' + esc(w.rawTaf) : ''}</pre>`; }).join('');
    const xs = xsecHtml();
    if (xs) h += '<h3 class="d-h3">Coupe de la route (modèle)</h3>' + xs;
    const cols = aloftCols();
    if (cols.length) h += '<h3 class="d-h3">Vents en altitude (modèle)</h3>' + KFM.aloftTable(cols);
    h += `<figure class="d-doc"><img src="${frontsSrc()}" alt="Analyse en surface" onerror="this.parentNode.remove()"><figcaption>Analyse en surface, pressions et fronts : Deutscher Wetterdienst (données ouvertes), dernière carte disponible à l’impression.</figcaption></figure></div>`;
  }
  const docs = store.get(WX_DOCS, []);
  if (docs.length) h += '<div data-sec="docs"><h2 class="pb">Cartes météo jointes</h2>' + docs.map(d => `<figure class="d-doc"><img src="${d.data}" alt=""><figcaption>${esc(d.name)} · jointe le ${new Date(d.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</figcaption></figure>`).join('') + '</div>';
  // espaces aériens traversés et NOTAM retenus pour le vol
  try {
    const ana = window.KFZ && KFZ.data && KFZ.analyse();
    if (ana && ana.legs.length) h += '<div data-sec="zones"><h2>Espaces aériens</h2><table class="tbl"><thead><tr><th>Branche</th><th>Max sans clairance</th><th>Zones traversées</th></tr></thead><tbody>' + ana.legs.map(l => `<tr><td class="br"><b>${esc(l.a.icao || l.a.name)}</b> → <b>${esc(l.b.icao || l.b.name)}</b></td><td>${l.sfc.length ? 'dès le sol' : l.maxAlt ? (Math.floor(l.maxAlt / 100) * 100 - 100) + ' ft' : '—'}</td><td class="wrap">${l.zones.filter(x => x.crossed && x.z.t !== 'SIV' && x.z.t !== 'FIR' && x.lo <= l.alt + 2000).map(x => `<span class="${x.inAlt ? 'd-zalt' : ''}">${esc(KFZ.zname(x.z))} (${esc(KFZ.hTxt(x.z.lo))}–${esc(KFZ.hTxt(x.z.hi))})</span>`).join(', ') || '—'}</td></tr>`).join('') + '</tbody></table></div>';
    const nts = window.KFN ? KFN.forDossier() : [];
    if (nts.length) h += '<div data-sec="notam"><h2>NOTAM retenus pour le vol</h2><div class="d-notams">' + nts.map(n => `<div><b>${esc(n.a)} ${esc(n.id)}</b> — ${esc(n.title)}<br><small>${esc(n.from)} → ${esc(n.to)}</small><p>${esc(n.fr)}</p><pre>${esc(n.raw)}</pre></div>`).join('') + '</div></div>';
    const pf = window.KFP ? KFP.dossierHtml() : '';
    if (pf) h += '<div data-sec="perf"><h2>Performances par aérodrome</h2>' + pf + '</div>';
  } catch (e) { /* modules absents */ }
  // cartes VAC du trajet et des dégagements
  const vacIds = [...new Set(pts.filter(x => x.icao).map(x => x.icao).concat(S.vacExtra || []))];
  if (vacIds.length) h += `<div data-sec="vac"><h2>Cartes VAC</h2><div class="d-vac">${vacIds.map(i => `<a href="${vacUrl(i)}" target="_blank" rel="noopener"><b>${esc(i)}</b><span>${esc(AD.byId[i] ? AD.byId[i].n : '')}</span>${(S.vacExtra || []).includes(i) ? '<em>dégagement</em>' : ''}</a>`).join('')}</div>
    <div class="row-actions noprint"><input id="vac-add" class="txt" placeholder="Ajouter une VAC (dégagement) : code OACI" maxlength="4"><button class="btn" id="vac-open">Ouvrir toutes les VAC (${vacIds.length})</button></div>
    <p class="muted small">Les VAC officielles du SIA s’ouvrent en PDF (AIRAC ${esc(airacLabel().replace(/_/g, ' '))}) : imprime-les depuis le lecteur PDF.</p></div>`;
  if (S.notes) h += `<div data-sec="notes"><h2>Notes</h2><p class="d-notes">${esc(S.notes)}</p></div>`;
  h += `<p class="d-disc">Document généré par KeyFlight Prep, outil fait maison non officiel et non certifié. Ne remplace pas la préparation réglementaire. Le commandant de bord reste seul responsable.</p>`;
  $('#dossier').innerHTML = h;
  // choix des sections du dossier
  S.dsec ||= {};
  const SECS = [['log', 'Log de navigation'], ['ads', 'Terrains et fréquences'], ['mc', 'Masse, centrage et carburant'], ['wx', 'Météo (METAR, TAF, coupe, vents)'], ['docs', 'Cartes météo jointes'], ['zones', 'Espaces aériens'], ['notam', 'NOTAM'], ['perf', 'Performances'], ['vac', 'Cartes VAC'], ['notes', 'Notes du pilote']];
  const present = new Set([...document.querySelectorAll('#dossier [data-sec]')].map(x => x.dataset.sec));
  $('#dsec').innerHTML = `<h3>Sections du dossier</h3><div class="dsec-list">${SECS.filter(([k]) => present.has(k)).map(([k, l]) => `<label class="${S.dsec[k] === false ? '' : 'on'}"><input type="checkbox" data-dsec="${k}" ${S.dsec[k] === false ? '' : 'checked'}>${l}</label>`).join('')}</div>`;
  document.querySelectorAll('#dossier [data-sec]').forEach(x => { x.hidden = S.dsec[x.dataset.sec] === false; });
}
$('#dsec').addEventListener('change', e => { const k = e.target.dataset.dsec; if (!k) return; S.dsec[k] = e.target.checked; save(); renderDossier(); });
$('#dossier').addEventListener('keydown', e => {
  if (e.target.id !== 'vac-add' || e.key !== 'Enter') return;
  const v = e.target.value.trim().toUpperCase(); if (!/^[A-Z]{4}$/.test(v)) return toast('Code OACI à 4 lettres');
  S.vacExtra = [...new Set([...(S.vacExtra || []), v])]; save(); renderDossier();
});
$('#dossier').addEventListener('click', e => {
  if (e.target.id !== 'vac-open') return;
  const ids = [...new Set(S.pts.filter(x => x.icao).map(x => x.icao).concat(S.vacExtra || []))];
  ids.forEach(i => window.open(vacUrl(i), '_blank', 'noopener'));
});
function autoName() {
  const f = S.pts[0], l = S.pts[S.pts.length - 1];
  return S.pts.length > 1 ? (f.icao || f.name) + ' → ' + (l.icao || l.name) : '';
}
$('#nav-name').addEventListener('input', e => { S.name = e.target.value; save(); });
$('#nav-notes').addEventListener('input', e => { S.notes = e.target.value; save(); });
$('#nav-notes').addEventListener('change', renderDossier);
$('#btn-print').onclick = () => { renderDossier(); window.print(); };

// sauvegarde des navigations
function navs() { return store.get('kf.navs', []); }
$('#btn-save').onclick = () => {
  if (!S.pts.length) return toast('Rien à enregistrer : la route est vide');
  S.name = $('#nav-name').value.trim() || autoName() || 'Navigation';
  const list = navs().filter(n => n.name !== S.name);
  list.unshift({ name: S.name, at: Date.now(), data: { pts: S.pts, p: S.p, acId: S.acId, load: S.load, fuelL: S.fuelL, fuel: S.fuel, notes: S.notes, wxExtra: S.wxExtra, name: S.name, perf: S.perf, dsec: S.dsec, vacExtra: S.vacExtra, dir: S.dir } });
  store.set('kf.navs', list); save(); toast('Navigation enregistrée : ' + S.name);
};
$('#btn-navs').onclick = () => {
  const list = navs();
  modal('Mes navigations', list.length ? '<ul class="navlist">' + list.map((n, i) => `<li><div><b>${esc(n.name)}</b><small>${new Date(n.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} · ${n.data.pts.length} points</small></div>
    <button class="btn sm primary" data-load="${i}">Ouvrir</button><button class="btn sm ghost" data-json="${i}">⤓</button><button class="btn sm danger" data-del="${i}">✕</button></li>`).join('') + '</ul>'
    : '<p class="muted">Aucune navigation enregistrée. Prépare une route, puis « Enregistrer » dans l’onglet Dossier.</p>',
    [{ label: 'Nouvelle navigation', fn: () => { const keep = { acId: S.acId, load: S.load, fuel: S.fuel }; S = Object.assign(defaults(), keep); save(); loadUI(); location.hash = '#carte'; } }, { label: 'Fermer', cls: 'primary' }]);
  $('#modal-body').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const L2 = navs();
    if (b.dataset.load) { S = Object.assign(defaults(), L2[+b.dataset.load].data); save(); loadUI(); closeModal(); location.hash = '#carte'; toast('Navigation ouverte'); }
    if (b.dataset.json) { const n = L2[+b.dataset.json]; download(n.name.replace(/[^\w\- ]+/g, '_') + '.kfnav.json', JSON.stringify(n, null, 1), 'application/json'); }
    if (b.dataset.del) { L2.splice(+b.dataset.del, 1); store.set('kf.navs', L2); b.closest('li').remove(); }
  };
};

// GPX
$('#btn-gpx').onclick = () => {
  if (S.pts.length < 2) return toast('Trace au moins deux points');
  const name = S.name || autoName();
  const x = s => esc(s);
  const g = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="KeyFlight Prep" xmlns="http://www.topografix.com/GPX/1/1">\n<rte><name>${x(name)}</name>\n` +
    S.pts.map(p => `<rtept lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"><name>${x(p.icao || p.name)}</name></rtept>`).join('\n') + '\n</rte>\n</gpx>\n';
  download((name || 'navigation').replace(/[^\w\- ]+/g, '_') + '.gpx', g, 'application/gpx+xml');
};
$('#file-import').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  const txt = await f.text(); e.target.value = '';
  try {
    if (/^\s*[{[]/.test(txt)) {
      const n = JSON.parse(txt); const d = n.data || n;
      if (!Array.isArray(d.pts)) throw new Error('format');
      S = Object.assign(defaults(), d); save(); loadUI(); location.hash = '#carte'; return toast('Navigation importée');
    }
    const doc = new DOMParser().parseFromString(txt, 'application/xml');
    let nodes = [...doc.getElementsByTagName('rtept')];
    if (!nodes.length) nodes = [...doc.getElementsByTagName('wpt')];
    if (!nodes.length) nodes = [...doc.getElementsByTagName('trkpt')].filter((_, i, a) => i % Math.ceil(a.length / 30) === 0);
    if (!nodes.length) throw new Error('aucun point');
    S.pts = nodes.map((n, i) => {
      const lat = +n.getAttribute('lat'), lon = +n.getAttribute('lon');
      const nm = (n.getElementsByTagName('name')[0] || {}).textContent || ('PT ' + (i + 1));
      const near = AD.list.find(a => KF.leg({ lat, lon }, { lat: a.la, lon: a.lo }).dist < 1);
      return near ? { lat: near.la, lon: near.lo, name: near.n, icao: near.i, elev: near.e, stop: 'none' } : { lat, lon, name: nm.trim() };
    });
    changed(true); location.hash = '#carte'; toast(S.pts.length + ' points importés');
  } catch (err) { toast('Fichier non reconnu (' + err.message + ')'); }
};

// =====================================================================
// statuts des onglets
// =====================================================================
function updateStatus() {
  const set = (id, c) => { const d = $(id); if (d) d.className = 'dot ' + (c || ''); };
  set('#st-carte', S.pts.length > 1 ? 'ok' : '');
  set('#st-meteo', { good: 'ok', marginal: 'warn', poor: 'ko' }[S.wxCat] || '');
  try { const st = mbState(); set('#st-avion', st.issues.length ? 'ko' : 'ok'); } catch (e) { set('#st-avion', ''); }
  try { set('#st-perfs', window.KFP ? KFP.status() : ''); } catch (e) { set('#st-perfs', ''); }
  try { set('#st-notam', window.KFN ? KFN.status() : ''); } catch (e) { set('#st-notam', ''); }
}

function loadUI() {
  ['tas', 'wdir', 'wspd', 'dm', 'dep'].forEach(k => { $('#p-' + k).value = S.p[k] ?? ''; });
  const fc = S.p.wmode === 'forecast';
  drawRoute(true); renderLog(); updateStatus(); route();
  if (fc) scheduleWinds();
}

// =====================================================================
// démarrage
// =====================================================================
async function boot() {
  initMap();
  try {
    const r = await fetch('data/aerodromes.json');
    AD.list = await r.json();
    AD.list.forEach(a => { AD.byId[a.i] = a; });
  } catch (e) { toast('Base des terrains indisponible'); }
  drawAerodromes();
  loadUI();
  if (!store.get('kf.disc', 0)) showDisclaimer(true);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
// accès pour les modules complémentaires (performances, etc.)
window.KFAPP = { changed, drawRoute, renderLog, get map() { return map; }, get S() { return S; }, AD, ac, params, mbState, routeAds, wxFor, get OM() { return OM; }, save, toast, updateStatus };
boot().then(() => { if (window.KFZ) KFZ.init(); if (window.KFN) KFN.draw(); });

})();
