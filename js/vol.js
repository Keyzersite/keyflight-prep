/* KeyFlight Prep — suivi de vol en direct (GPS de l'appareil) : position, branche active, écart de route,
   prochain point, heures estimées, alertes d'espaces aériens, trace enregistrée (export GPX), écran toujours allumé.
   Mode simulation pour s'entraîner au sol. S'appuie sur window.KFAPP (app.js), KF (calc.js) et KFZ (airspace.js). */
'use strict';

const KFV = (function () {
  const A = () => window.KFAPP;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const d3 = v => Number.isFinite(v) ? String(Math.round(((v % 360) + 360) % 360) || 360).padStart(3, '0') + '°' : '—';
  const hhmm = t => { const d = new Date(t); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') + 'Z'; };
  const fmtMin = m => !Number.isFinite(m) ? '—' : m >= 60 ? Math.floor(m / 60) + 'h' + String(Math.round(m % 60)).padStart(2, '0') : Math.max(0, Math.round(m)) + ' min';
  const rad = d => d * Math.PI / 180;

  let on = false, watch = null, sim = null, wake = null, follow = true;
  let fix = null, prev = null, lastFixAt = 0, k = 1, startAt = 0, trace = [], lastTraceAt = 0;
  let lay = null, plane = null, vec = null, trail = null, legLine = null, hud = null, tick = null, alertKey = '';

  // ---------- styles (injectés : le module est autonome) ----------
  const CSS = `
  .kfv-on .log, .kfv-on .map-hint { display: none !important; }
  .kfv-on .toolbar, .kfv-on .zbanner, .kfv-on .xsec-map { display: none !important; }
  .kfv-on .top, .kfv-on .foot { display: none !important; }
  .kfv-on .map-wrap { position: fixed; inset: 0; z-index: 2000; min-height: 0; }
  .kfv-on #map { min-height: 0; height: 100%; }
  #kfv { position: absolute; inset: 0; pointer-events: none; z-index: 900; display: flex; flex-direction: column; justify-content: space-between; padding: max(8px, env(safe-area-inset-top)) 8px max(8px, env(safe-area-inset-bottom)); }
  #kfv > * { pointer-events: auto; }
  .kv-top { display: grid; grid-template-columns: repeat(auto-fit, minmax(124px, 1fr)); gap: 6px; }
  .kfv-on .leaflet-top.leaflet-left { top: auto; bottom: 76px; }
  .kv-c { background: rgb(12 14 18 / .86); color: #fff; border-radius: 10px; padding: 6px 10px; display: flex; flex-direction: column; min-width: 0; backdrop-filter: blur(4px); }
  .kv-c small { font: 700 11px var(--cond); letter-spacing: .05em; color: #9aa6b4; text-transform: uppercase; }
  .kv-c b { font: 700 clamp(17px, 2.2vw, 24px)/1.15 var(--mono); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .kv-c b.mag { color: #ff4aa8; }
  .kv-c em { font-style: normal; font-size: 12px; color: #c9d1da; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .kv-wpt { grid-column: span 2; }
  .kv-wpt b { color: #ffb36b; }
  .kv-xte b.l, .kv-xte b.r { color: #ffd34d; }
  .kv-late b { color: #ff7a70; } .kv-early b { color: #6fe39b; }
  .kv-alert { margin-top: 6px; padding: 10px 14px; border-radius: 10px; font-weight: 700; font-size: 16px; color: #fff; background: #cc2b23; box-shadow: 0 4px 16px rgb(0 0 0 / .4); }
  .kv-alert.warn { background: #b86e00; }
  .kv-alert small { display: block; font-weight: 500; color: #fff; opacity: .9; }
  .kv-gps { margin-top: 6px; padding: 8px 12px; border-radius: 10px; background: #b86e00; color: #fff; font-weight: 700; }
  .kv-bot { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; }
  .kv-bot button { min-height: 48px; min-width: 52px; padding: 0 14px; border-radius: 12px; border: 0; background: rgb(12 14 18 / .86); color: #fff; font: 700 15px var(--sans, inherit); cursor: pointer; }
  .kv-bot button.on { background: #e2570f; }
  .kv-bot button.stop { background: #cc2b23; }
  .kv-plane { filter: drop-shadow(0 1px 3px rgb(0 0 0 / .6)); }
  .kv-plane svg { width: 40px; height: 40px; display: block; }
  .kv-acc { font: 600 11px var(--mono); color: #c9d1da; }
  #btn-vol.on, #btn-vol { font-weight: 700; }
  @media (max-width: 600px) { .kv-top { grid-template-columns: repeat(3, minmax(0, 1fr)); } .kv-wpt { grid-column: 1 / -1; } .kv-c b { font-size: 17px; } }
  #kv-send { position: fixed; inset: 0; z-index: 4000; background: rgb(10 12 16 / .96); display: grid; place-items: center; padding: 20px; color: #fff; }
  .kv-send-box { text-align: center; max-width: 420px; display: flex; flex-direction: column; gap: 10px; align-items: center; }
  .kv-send-box small { font: 700 13px var(--cond); letter-spacing: .06em; text-transform: uppercase; color: #9aa6b4; }
  .kv-code { font: 700 clamp(48px, 14vw, 84px)/1 var(--mono); letter-spacing: .12em; color: #ffb36b; }
  #kv-send .muted { color: #9aa6b4; }
  .kv-nogps { margin-top: 10px; }
  @media print { #kfv { display: none; } }`;
  function injectCss() { if (document.getElementById('kfv-css')) return; const s = document.createElement('style'); s.id = 'kfv-css'; s.textContent = CSS; document.head.appendChild(s); }

  // ---------- bouton dans la barre d'outils ----------
  function addButton() {
    if (document.getElementById('btn-vol')) return;
    const ref = document.getElementById('btn-xsec') || document.getElementById('btn-reverse'); if (!ref) return;
    const b = document.createElement('button');
    b.className = 'btn primary'; b.id = 'btn-vol'; b.type = 'button'; b.title = 'Suivi de vol en direct avec le GPS de l’appareil';
    b.textContent = '✈ Vol';
    b.onclick = () => startDialog();
    ref.parentNode.insertBefore(b, ref);
  }
  function startDialog() {
    const app = A(); if (!app) return;
    if (app.S.pts.length < 2) { app.toast('Trace d’abord ta route (au moins 2 points)'); return; }
    const box = document.getElementById('modal'), body = document.getElementById('modal-body'), act = document.getElementById('modal-actions');
    document.getElementById('modal-title').textContent = 'Suivi de vol';
    const hasGeo = 'geolocation' in navigator;
    body.innerHTML = `<p>La carte passe en plein écran et suit ta position GPS : prochain point, cap à prendre, écart de route, heures estimées, alertes d’espaces aériens. Ta trace est enregistrée et exportable en GPX.</p>
      <ul><li><b>Aide à la navigation seulement</b> : la navigation se fait à vue, avec la carte papier et le log. Ne regarde pas la tablette au détriment de l’extérieur.</li>
      <li>Une tablette <b>sans puce GPS</b> (iPad Wi-Fi uniquement, par exemple) ne connaît pas sa position en vol.</li>
      <li>Autorise la localisation quand le navigateur la demande. L’écran reste allumé pendant le suivi : branche la tablette.</li>
      <li>Hors couverture réseau, la carte ne s’affiche que pour les zones déjà vues avant le vol : parcours ta route sur la carte au sol pour la mettre en mémoire.</li></ul>
      ${hasGeo ? '' : '<p class="nt-err">Ce navigateur ne donne pas accès au GPS.</p>'}
      <details class="gl kv-nogps"><summary>Ma tablette n’a pas de GPS</summary><div>
        <p><b>Solution 1, la plus fiable : un récepteur GPS Bluetooth</b> (Garmin GLO 2, Bad Elf…). Une fois appairé, la tablette s’en sert comme de son propre GPS, et KeyFlight aussi, sans rien régler. Ça marche sans réseau.</p>
        <p><b>Solution 2 : le GPS de ton téléphone.</b> Sur le téléphone, ouvre KeyFlight, touche « ✈ Vol » puis « Ce téléphone envoie sa position » : un code s’affiche. Sur la tablette, touche « Recevoir la position d’un téléphone » et tape ce code. Il faut que <b>les deux appareils aient Internet</b> (4G sur le téléphone, partage de connexion pour la tablette). En vol, la 4G coupe souvent au-dessus de 2 000 ft : la position se fige alors jusqu’au retour du réseau.</p>
        <p class="muted small">La localisation « Google » d’une tablette Wi-Fi vient des bornes Wi-Fi et des antennes alentour : au sol ça marche, en vol il n’y en a plus, donc pas de position.</p>
        <div class="row-actions"><input id="kv-code" class="txt" maxlength="6" placeholder="Code du téléphone (6 caractères)" autocapitalize="characters" style="text-transform:uppercase"></div>
      </div></details>`;
    act.innerHTML = '';
    const mk = (label, cls, fn) => { const b = document.createElement('button'); b.className = 'btn ' + cls; b.textContent = label; b.onclick = () => { if (fn && fn() === false) return; box.hidden = true; }; act.appendChild(b); };
    mk('Annuler', 'ghost');
    mk('Simulation au sol', '', () => start('sim'));
    if (hasGeo) mk('📱 Ce téléphone envoie sa position', '', () => sendStart());
    mk('📡 Recevoir la position d’un téléphone', '', () => {
      const d = body.querySelector('.kv-nogps'), inp = document.getElementById('kv-code');
      const code = (inp.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code.length !== 6) { d.open = true; inp.focus(); app.toast('Tape le code à 6 caractères affiché sur le téléphone'); return false; }
      start('relay', code);
    });
    if (hasGeo) mk('Démarrer le suivi GPS', 'primary', () => start('gps'));
    box.hidden = false;
  }

  // ---------- démarrage / arrêt ----------
  let relayCode = null, poll = null;
  function start(mode, code) {
    const simulate = mode === 'sim';
    const app = A(); if (!app || on) return;
    on = true; follow = true; k = 1; fix = null; prev = null; startAt = Date.now(); alertKey = '';
    try { const t = JSON.parse(localStorage.getItem('kf.trace') || 'null'); trace = t && t.at && Date.now() - t.at < 6 * 36e5 && !simulate ? t.pts : []; } catch (e) { trace = []; }
    document.body.classList.add('kfv-on');
    location.hash = '#carte';
    const map = app.map;
    setTimeout(() => map.invalidateSize(), 60);
    lay = L.layerGroup().addTo(map);
    trail = L.polyline(trace.map(p => [p[0], p[1]]), { color: '#1b63c6', weight: 3, opacity: .85 }).addTo(lay);
    legLine = L.polyline([], { color: '#ff7a2f', weight: 6, opacity: .55 }).addTo(lay);
    vec = L.polyline([], { color: '#111', weight: 2, dashArray: '6 6' }).addTo(lay);
    plane = L.marker([app.S.pts[0].lat, app.S.pts[0].lon], { icon: planeIcon(0), interactive: false, zIndexOffset: 2000 }).addTo(lay);
    map.on('dragstart', onDrag);
    buildHud(simulate ? 'SIMULATION ×4' : mode === 'relay' ? '📡 ' + code : '');
    keepAwake();
    try { const el = document.documentElement; if (el.requestFullscreen && !document.fullscreenElement) el.requestFullscreen().catch(() => {}); } catch (e) { /* */ }
    if (simulate) startSim();
    else if (mode === 'relay') startRelay(code);
    else watch = navigator.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
    tick = setInterval(render, 1000);
    render();
  }
  function stop() {
    if (!on) return;
    on = false;
    if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null;
    if (sim) clearInterval(sim); sim = null;
    if (poll) clearInterval(poll); poll = null; relayCode = null;
    clearInterval(tick);
    const app = A(); if (app && app.map) { app.map.off('dragstart', onDrag); if (lay) app.map.removeLayer(lay); }
    lay = null;
    if (hud) hud.remove(); hud = null;
    document.body.classList.remove('kfv-on');
    if (wake) { try { wake.release(); } catch (e) { /* */ } wake = null; }
    try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) { /* */ }
    if (app && app.map) setTimeout(() => app.map.invalidateSize(), 80);
    if (trace.length > 3) {
      const app2 = A();
      if (confirmBox()) gpx();
      app2 && app2.toast('Suivi arrêté. Trace de ' + trace.length + ' points gardée sur cet appareil.');
    }
  }
  function confirmBox() { try { return window.confirm('Télécharger la trace du vol (fichier GPX) ?'); } catch (e) { return false; } }
  function onDrag() { follow = false; const b = hud && hud.querySelector('[data-v=follow]'); if (b) b.classList.remove('on'); }
  async function keepAwake() {
    try { if ('wakeLock' in navigator) { wake = await navigator.wakeLock.request('screen'); } } catch (e) { /* refusé : l'écran peut s'éteindre */ }
  }
  document.addEventListener('visibilitychange', () => { if ((on || send) && document.visibilityState === 'visible') keepAwake(); });

  // ---------- GPS ----------
  function onPos(p) {
    const c = p.coords;
    accept({ lat: c.latitude, lon: c.longitude, alt: Number.isFinite(c.altitude) ? c.altitude * 3.28084 : null, spd: Number.isFinite(c.speed) && c.speed !== null ? c.speed * 1.94384 : null, hdg: Number.isFinite(c.heading) && c.heading !== null ? c.heading : null, acc: c.accuracy, t: p.timestamp || Date.now() });
  }
  function onErr(e) {
    const app = A();
    const msg = e.code === 1 ? 'Localisation refusée : autorise-la dans les réglages du navigateur pour ce site.' : e.code === 2 ? 'Position indisponible (pas de GPS ou pas de signal).' : 'Le GPS ne répond pas encore…';
    if (app) app.toast(msg);
  }
  function accept(f) {
    if (prev && f.t > prev.t) {
      const lg = KF.leg(prev, f), dt = (f.t - prev.t) / 36e5;
      if ((f.spd === null || !Number.isFinite(f.spd)) && dt > 0) f.spd = lg.dist / dt;
      if (f.hdg === null && lg.dist > 0.01) f.hdg = lg.rv;
    }
    if (f.hdg === null && fix) f.hdg = fix.hdg;
    prev = f; fix = f; lastFixAt = Date.now();
    if (Date.now() - lastTraceAt > 4000) {
      trace.push([+f.lat.toFixed(5), +f.lon.toFixed(5), f.alt === null ? null : Math.round(f.alt), f.t]); lastTraceAt = Date.now();
      if (trail) trail.addLatLng([f.lat, f.lon]);
      try { localStorage.setItem('kf.trace', JSON.stringify({ at: Date.now(), pts: trace.slice(-5000) })); } catch (e) { /* */ }
    }
    advance();
    render();
  }

  // ---------- simulation : l'avion suit la route à la vitesse sol prévue, en accéléré ×4 ----------
  function startSim() {
    const app = A(), pts = app.S.pts, res = KF.computeLog(pts, app.params());
    let i = 0, f = 0, t = Date.now(), lastPos = null;
    const speedUp = 4, alt = parseFloat(app.S.p.alt) || 2500;
    sim = setInterval(() => {
      const lg = res.legs[i]; if (!lg) { clearInterval(sim); sim = null; return; }
      const gs = Number.isFinite(lg.gs) && lg.gs > 0 ? lg.gs : 100;
      f += (gs * speedUp / 3600) / Math.max(lg.dist, 0.01);
      while (f >= 1 && res.legs[i]) { f -= 1; i++; }
      const L2 = res.legs[i] || res.legs[res.legs.length - 1], ff = res.legs[i] ? f : 1;
      const a = L2.from, b = L2.to, wob = Math.sin(Date.now() / 9000) * 0.004;
      const p = { lat: a.lat + (b.lat - a.lat) * ff + wob, lon: a.lon + (b.lon - a.lon) * ff, alt: res.legs[i] ? alt + Math.sin(Date.now() / 7000) * 60 : (b.elev || 300), acc: 8 };
      t += 1000;
      const real = { lat: p.lat, lon: p.lon };
      accept({ lat: p.lat, lon: p.lon, alt: p.alt, spd: res.legs[i] ? gs : 0, hdg: lastPos ? KF.leg(lastPos, real).rv : L2.rv || null, acc: 8, t });
      lastPos = real;
    }, 1000);
  }


  // ---------- relais : position reçue d'un téléphone ----------
  function startRelay(code) {
    relayCode = code; let lastT = 0, fails = 0;
    const get = async () => {
      try {
        const r = await fetch('api/pos/' + code, { cache: 'no-store' });
        const j = await r.json(); fails = 0;
        if (j.pos && j.pos.t !== lastT) { lastT = j.pos.t; accept(Object.assign({}, j.pos, { t: j.pos.t })); }
      } catch (e) { if (++fails === 3) A().toast('Relais injoignable : la tablette n’a plus Internet ?'); }
    };
    get(); poll = setInterval(get, 2000);
  }
  // ---------- envoi : ce téléphone partage sa position ----------
  let send = null;
  function newCode() { const c = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let x = ''; const r = crypto.getRandomValues(new Uint8Array(6)); for (const v of r) x += c[v % c.length]; return x; }
  function sendStart() {
    if (send) return;
    let code; try { code = localStorage.getItem('kf.poscode'); } catch (e) { /* */ }
    if (!code || !/^[A-Z0-9]{6}$/.test(code)) { code = newCode(); try { localStorage.setItem('kf.poscode', code); } catch (e) { /* */ } }
    const el = document.createElement('div'); el.id = 'kv-send';
    el.innerHTML = `<div class="kv-send-box"><small>Code à taper sur la tablette</small><b class="kv-code">${code}</b>
      <p id="kv-sst">Recherche du GPS…</p><p class="muted small">Laisse cet écran ouvert pendant le vol (l’écran reste allumé). Le téléphone doit avoir la 4G.</p>
      <div class="row-actions"><button class="btn" id="kv-newcode">Nouveau code</button><button class="btn danger" id="kv-sstop">■ Arrêter l’envoi</button></div></div>`;
    document.body.appendChild(el);
    let lastSent = 0, n = 0, pending = null, busy = false;
    const st = el.querySelector('#kv-sst');
    const push = async () => {
      if (!pending || busy) return; busy = true;
      const p = pending; pending = null;
      try { const r = await fetch('api/pos/' + send.code, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) }); if (!r.ok) throw new Error('HTTP ' + r.status); n++; lastSent = Date.now(); st.textContent = `Position envoyée · ${n} envoi${n > 1 ? 's' : ''} · précision ±${Math.round(p.acc || 0)} m`; }
      catch (e) { st.textContent = 'Envoi impossible (' + e.message + ') : pas de réseau ? Nouvel essai…'; pending = pending || p; }
      busy = false;
    };
    send = { code, el, w: navigator.geolocation.watchPosition(pos => {
      const c = pos.coords;
      pending = { lat: c.latitude, lon: c.longitude, alt: Number.isFinite(c.altitude) && c.altitude !== null ? c.altitude * 3.28084 : null, spd: Number.isFinite(c.speed) && c.speed !== null ? c.speed * 1.94384 : null, hdg: Number.isFinite(c.heading) && c.heading !== null ? c.heading : null, acc: c.accuracy, t: pos.timestamp || Date.now() };
      if (!n) st.textContent = `GPS trouvé · précision ±${Math.round(c.accuracy)} m · envoi en cours…`;
    }, e => { st.textContent = e.code === 1 ? 'Localisation refusée : autorise-la pour ce site.' : 'GPS indisponible pour l’instant…'; }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 }),
      t: setInterval(push, 2000) };
    keepAwake();
    el.querySelector('#kv-sstop').onclick = sendStop;
    el.querySelector('#kv-newcode').onclick = () => { const c2 = newCode(); try { localStorage.setItem('kf.poscode', c2); } catch (e) { /* */ } send.code = c2; el.querySelector('.kv-code').textContent = c2; };
  }
  function sendStop() {
    if (!send) return;
    navigator.geolocation.clearWatch(send.w); clearInterval(send.t); send.el.remove(); send = null;
    if (wake && !on) { try { wake.release(); } catch (e) { /* */ } wake = null; }
  }

  // ---------- branche active ----------
  function geom(a, b, p) { // écart de route (NM, + = à droite) et distance le long de la branche
    const lat0 = (a.lat + b.lat) / 2, kx = Math.cos(rad(lat0)) * 60;
    const ax = a.lon * kx, ay = a.lat * 60, bx = b.lon * kx, by = b.lat * 60, px = p.lon * kx, py = p.lat * 60;
    const dx = bx - ax, dy = by - ay, L2 = Math.hypot(dx, dy) || 1e-9;
    const along = ((px - ax) * dx + (py - ay) * dy) / L2;
    const xte = ((px - ax) * dy - (py - ay) * dx) / L2; // > 0 : à droite de la route
    return { along, xte, len: L2 };
  }
  function advance() {
    const pts = A().S.pts; if (!fix || pts.length < 2) return;
    if (k < 1) k = 1;
    while (k < pts.length - 1) {
      const a = pts[k - 1], b = pts[k], g = geom(a, b, fix), dB = KF.leg(fix, b).dist;
      if (dB < 0.6 || (g.along > g.len - 0.2 && Math.abs(g.xte) < 3)) k++; else break;
    }
  }

  // ---------- alertes d'espaces aériens ----------
  const ftOf = (h, top) => !h ? 0 : h.ref === 'SFC' ? 0 : h.ref === 'FL' ? h.v * 100 : h.ref === 'ASFC' ? h.v + (top ? 1500 : 0) : h.v;
  const ALERT_T = new Set(['P', 'R', 'D', 'CTR', 'TMA', 'CTA', 'TRA', 'RMZ', 'TMZ', 'RMZ-TMZ', 'Pje', 'FBZ', 'AP']);
  function inPoly(y, x, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [yi, xi] = poly[i], [yj, xj] = poly[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
  function zonesAt(lat, lon, alt) {
    const Z = window.KFZ && KFZ.data; if (!Z) return [];
    const out = [];
    Z.z.forEach(z => {
      if (!ALERT_T.has(z.t) || z.cl === 'E' || z.cl === 'G') return;
      const bx = Z.box[z.g]; if (!bx || lat < bx[0] || lat > bx[2] || lon < bx[1] || lon > bx[3]) return;
      if (!inPoly(lat, lon, Z.polys[z.g])) return;
      const lo = ftOf(z.lo, false), hi = ftOf(z.hi, true);
      if (alt === null || (alt >= lo - 200 && alt <= hi + 200)) out.push(z);
    });
    return out;
  }
  function zoneAlert() {
    if (!fix || !window.KFZ || !KFZ.data) return null;
    const now = zonesAt(fix.lat, fix.lon, fix.alt);
    const strong = z => z.t === 'P' || z.t === 'R' || z.t === 'TRA' || z.t === 'FBZ' || z.cl === 'A' || z.cl === 'B' || z.cl === 'C' || z.cl === 'D' || z.t === 'CTR';
    if (now.length) { const z = now.find(strong) || now[0]; return { lvl: strong(z) ? 'ko' : 'warn', txt: 'DANS ' + KFZ.zname(z), sub: KFZ.hTxt(z.lo) + ' – ' + KFZ.hTxt(z.hi) + (z.cl ? ' · classe ' + z.cl : '') + (z.t === 'R' || z.t === 'TRA' ? ' · vérifie son activité (NOTAM, SIV)' : '') }; }
    if (fix.spd > 30 && Number.isFinite(fix.hdg)) {
      for (const m of [1, 2, 3]) {
        const d = fix.spd * m / 60, br = rad(fix.hdg);
        const la = fix.lat + d / 60 * Math.cos(br), lo = fix.lon + d / 60 * Math.sin(br) / Math.cos(rad(fix.lat));
        const z = zonesAt(la, lo, fix.alt).find(strong);
        if (z) return { lvl: 'warn', txt: 'Dans ' + m + ' min : ' + KFZ.zname(z), sub: KFZ.hTxt(z.lo) + ' – ' + KFZ.hTxt(z.hi) + (z.cl ? ' · classe ' + z.cl : '') + ' · clairance ou évitement' };
      }
    }
    return null;
  }

  // ---------- affichage ----------
  function planeIcon(h) {
    return L.divIcon({ className: 'kv-plane', iconSize: [40, 40], iconAnchor: [20, 20],
      html: `<svg viewBox="0 0 24 24" style="transform:rotate(${Math.round(h || 0)}deg)"><path d="M12 1.5c.9 0 1.5 1 1.5 2.2V9l8 4.6v2.1l-8-2.4v5.1l2.4 1.8v1.6L12 21l-3.9.8v-1.6l2.4-1.8v-5.1l-8 2.4v-2.1l8-4.6V3.7c0-1.2.6-2.2 1.5-2.2z" fill="#e2570f" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/></svg>` });
  }
  function buildHud(tag) {
    const wrap = document.querySelector('.map-wrap'); if (!wrap) return;
    hud = document.createElement('div'); hud.id = 'kfv';
    hud.innerHTML = `<div><div class="kv-top" id="kv-top"></div><div id="kv-al"></div></div>
      <div class="kv-bot">${tag ? `<button disabled>${esc(tag)}</button>` : ''}
        <button data-v="prev" title="Point précédent">◀ Point</button><button data-v="next" title="Point suivant">Point ▶</button>
        <button data-v="follow" class="on" title="Recentrer sur l’avion">🎯 Suivre</button>
        <button data-v="direct" title="Direct vers l’aérodrome le plus proche">🛬 Terrain proche</button>
        <button data-v="stop" class="stop">■ Fin</button></div>`;
    wrap.appendChild(hud);
    hud.addEventListener('click', e => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      const pts = A().S.pts, v = b.dataset.v;
      if (v === 'prev' && k > 1) k--;
      if (v === 'next' && k < pts.length - 1) k++;
      if (v === 'follow') { follow = true; b.classList.add('on'); }
      if (v === 'direct') { if (window.KFSEC) { KFSEC.nearest(); return; } nearest(); }
      if (v === 'stop') { stop(); return; }
      render();
    });
  }
  let direct = null;
  function nearest() {
    const app = A(); if (!fix) { app.toast('Pas encore de position GPS'); return; }
    let best = null;
    for (const a of app.AD.list) { const d = KF.leg(fix, { lat: a.la, lon: a.lo }).dist; if (!best || d < best.d) best = { a, d }; }
    if (!best) return;
    direct = direct && direct.i === best.a.i ? null : { i: best.a.i, n: best.a.n, lat: best.a.la, lon: best.a.lo, f: freq(best.a) };
    app.toast(direct ? 'Direct ' + best.a.i + ' ' + best.a.n + ' (' + best.d.toFixed(1).replace('.', ',') + ' NM). Touche à nouveau pour reprendre la route.' : 'Retour à la route');
  }
  const freq = a => (a.f || []).map(x => x.t + ' ' + x.f).join(' · ');
  // direct vers un aérodrome choisi ailleurs (panneau « Plus proche », écran urgence) ; null = retour à la route
  function setDirect(a) { direct = a ? { i: a.i, n: a.n, lat: a.la, lon: a.lo, f: freq(a) } : null; render(); }
  function cell(label, val, sub, cls) { return `<div class="kv-c ${cls || ''}"><small>${label}</small><b>${val}</b>${sub ? `<em>${sub}</em>` : ''}</div>`; }
  function render() {
    if (!on || !hud) return;
    const app = A(), S = app.S, pts = S.pts, map = app.map, p = app.params();
    const top = hud.querySelector('#kv-top'), al = hud.querySelector('#kv-al');
    const stale = !fix || Date.now() - lastFixAt > 12000;
    if (!fix) { top.innerHTML = cell('GPS', '…', 'recherche de la position'); al.innerHTML = '<div class="kv-gps">En attente du GPS. À l’intérieur d’un bâtiment, ça peut prendre une minute.</div>'; return; }
    const dm = KF.declination(fix.lat, fix.lon, new Date());
    const target = direct || pts[Math.min(k, pts.length - 1)], from = direct ? null : pts[Math.max(0, k - 1)];
    const toT = KF.leg(fix, target), gs = fix.spd || 0;
    const ete = gs > 20 ? toT.dist / gs * 60 : NaN;
    // reste de la route après le point visé
    let rest = 0; if (!direct) for (let i = k; i < pts.length - 1; i++) rest += KF.leg(pts[i], pts[i + 1]).dist;
    const eteEnd = gs > 20 ? (toT.dist + rest) / gs * 60 : NaN;
    // écart de route et heure prévue au log
    let xteHtml = '';
    if (from) {
      const g = geom(from, target, fix), x = g.xte;
      const side = Math.abs(x) < 0.1 ? '' : x > 0 ? 'r' : 'l';
      xteHtml = cell('Écart route', (side === 'l' ? '◀ ' : '') + Math.abs(x).toFixed(1).replace('.', ',') + (side === 'r' ? ' ▶' : ''), side === 'l' ? 'à gauche · revenir à droite' : side === 'r' ? 'à droite · revenir à gauche' : 'sur la route', 'kv-xte ' + (Math.abs(x) >= 0.5 ? '' : ''));
      xteHtml = xteHtml.replace('<b>', `<b class="${Math.abs(x) >= 0.5 ? side : ''}">`);
    }
    let planHtml = '';
    if (!direct && p.dep) {
      const res = KF.computeLog(pts, p), lg = res.legs[k - 1];
      if (lg && lg.eta && Number.isFinite(ete)) {
        const est = Date.now() + ete * 6e4, diff = Math.round((est - lg.eta.getTime()) / 6e4);
        planHtml = cell('Par rapport au log', (diff > 0 ? '+' : '') + diff + ' min', diff > 1 ? 'en retard · prévu ' + hhmm(lg.eta) : diff < -1 ? 'en avance · prévu ' + hhmm(lg.eta) : 'à l’heure · prévu ' + hhmm(lg.eta), diff > 2 ? 'kv-late' : diff < -2 ? 'kv-early' : '');
      }
    }
    const fuelL = parseFloat(String(S.fuelL).replace(',', '.')) || 0, conso = parseFloat(String(S.fuel.conso).replace(',', '.')) || 25;
    const left = fuelL - conso * (Date.now() - startAt) / 36e5;
    const tName = direct ? direct.i + ' ' + direct.n : (target.icao || target.name);
    top.innerHTML =
      cell('Vers ' + (direct ? '(direct)' : 'point ' + k), esc(tName), esc(direct ? direct.f : (target.icao && app.AD.byId[target.icao] ? freq(app.AD.byId[target.icao]) : '') || ''), 'kv-wpt') +
      cell('Cap à prendre', d3(toT.rv - dm), 'route ' + d3(toT.rv) + ' vraie', '') .replace('<b>', '<b class="mag">') +
      cell('Distance', toT.dist.toFixed(1).replace('.', ',') + ' NM', 'reste ' + Math.round(toT.dist + rest) + ' NM') +
      cell('Temps', fmtMin(ete), Number.isFinite(ete) ? 'HE ' + hhmm(Date.now() + ete * 6e4) : '') +
      cell('Vitesse sol', Math.round(gs) + ' kt', 'Rm ' + d3((fix.hdg ?? NaN) - dm)) +
      cell('Altitude GPS', fix.alt === null ? '—' : Math.round(fix.alt / 10) * 10 + ' ft', 'précision ±' + Math.round(fix.acc || 0) + ' m') +
      xteHtml + planHtml +
      cell('Arrivée', Number.isFinite(eteEnd) ? hhmm(Date.now() + eteEnd * 6e4) : '—', 'dans ' + fmtMin(eteEnd)) +
      (window.KFFUEL && KFFUEL.cell ? KFFUEL.cell(cell) : cell('Carburant', Math.max(0, Math.round(left)) + ' L', 'estimé · ' + fmtMin(Math.max(0, left) / conso * 60) + ' d’autonomie', left / conso * 60 < 45 ? 'kv-late' : ''));
    const a = zoneAlert();
    const key = a ? a.lvl + a.txt : '';
    if (a && key !== alertKey && navigator.vibrate) navigator.vibrate(a.lvl === 'ko' ? [300, 120, 300] : 200);
    alertKey = key;
    al.innerHTML = (stale ? '<div class="kv-gps">Signal GPS perdu depuis ' + Math.round((Date.now() - lastFixAt) / 1000) + ' s : position figée.</div>' : '') +
      (a ? `<div class="kv-alert ${a.lvl === 'ko' ? '' : 'warn'}">⚠ ${esc(a.txt)}<small>${esc(a.sub)}</small></div>` : '');
    // carte
    plane.setLatLng([fix.lat, fix.lon]); plane.setIcon(planeIcon(fix.hdg || 0));
    if (Number.isFinite(fix.hdg) && gs > 20) {
      const d = gs * 5 / 60, br = rad(fix.hdg);
      vec.setLatLngs([[fix.lat, fix.lon], [fix.lat + d / 60 * Math.cos(br), fix.lon + d / 60 * Math.sin(br) / Math.cos(rad(fix.lat))]]);
    } else vec.setLatLngs([]);
    legLine.setLatLngs(direct ? [[fix.lat, fix.lon], [direct.lat, direct.lon]] : from ? [[from.lat, from.lon], [target.lat, target.lon]] : []);
    if (follow) map.setView([fix.lat, fix.lon], Math.max(map.getZoom(), 10), { animate: false });
  }

  function gpx() {
    const x = s => esc(s);
    const name = (A().S.name || 'vol') + ' ' + new Date(startAt).toISOString().slice(0, 16).replace('T', ' ');
    const g = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="KeyFlight Prep" xmlns="http://www.topografix.com/GPX/1/1">\n<trk><name>${x(name)}</name><trkseg>\n` +
      trace.map(p => `<trkpt lat="${p[0]}" lon="${p[1]}">${p[2] !== null ? `<ele>${(p[2] / 3.28084).toFixed(0)}</ele>` : ''}<time>${new Date(p[3]).toISOString()}</time></trkpt>`).join('\n') + '\n</trkseg></trk>\n</gpx>\n';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([g], { type: 'application/gpx+xml' }));
    a.download = 'trace-' + new Date(startAt).toISOString().slice(0, 10) + '.gpx';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function init() { injectCss(); addButton(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  return { start, stop, sendStart, sendStop, get on() { return on; }, gpx, zonesAt, setDirect, get fix() { return fix && Date.now() - lastFixAt < 15000 ? fix : null; }, get direct() { return direct; } };
})();
window.KFV = KFV;
