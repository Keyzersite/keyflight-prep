/* KeyFlight Prep — cartes VAC du SIA directement sur la carte.
   En zoomant sur un aérodrome : la carte d'approche à vue (page APP) ; en zoomant encore : la carte
   d'atterrissage avec le tour de piste (page ATT). Quand la VAC porte ses coordonnées (graduations en
   degrés et minutes sur le cadre), elle est calée et superposée à la carte ; sinon elle s'affiche dans
   une vignette. Les PDF officiels viennent du SIA (cycle AIRAC en vigueur), via /api/vac. */
'use strict';
(function () {
  const A = () => window.KFAPP;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  const Z_APP = 12, Z_ATT = 14, NEAR_KM = 9;
  const cfg = Object.assign({ auto: true, over: true, op: 0.85 }, (() => { try { return JSON.parse(localStorage.getItem('kf.vac')) || {}; } catch (e) { return {}; } })());
  const saveCfg = () => { try { localStorage.setItem('kf.vac', JSON.stringify(cfg)); } catch (e) { /* */ } };

  // ---------- pdf.js à la demande ----------
  let libP = null;
  function lib() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (!libP) libP = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = PDFJS + 'pdf.min.js';
      s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; res(window.pdfjsLib); };
      s.onerror = () => { libP = null; rej(new Error('lecteur PDF indisponible')); };
      document.head.appendChild(s);
    });
    return libP;
  }
  // ---------- PDF : réseau, puis copie hors ligne ----------
  const docs = new Map();
  async function pdfBytes(icao) {
    const url = 'api/vac/' + icao;
    let cache = null; try { cache = await caches.open('kf-vac'); } catch (e) { /* */ }
    try {
      const r = await fetch(url);
      if (r.ok) { const b = await r.arrayBuffer(); if (cache) cache.put(url, new Response(b.slice(0), { headers: { 'Content-Type': 'application/pdf', 'X-AIRAC': r.headers.get('X-AIRAC') || '' } })); return { b, airac: r.headers.get('X-AIRAC') || '' }; }
      if (r.status === 404) return null;
    } catch (e) { /* hors ligne */ }
    if (cache) { const r = await cache.match(url); if (r) return { b: await r.arrayBuffer(), airac: r.headers.get('X-AIRAC') || '', offline: true }; }
    throw new Error('VAC inaccessible (réseau)');
  }
  // table de calage préparée à partir des VAC du SIA (graduations du cadre, voir scripts/vac-geo.py)
  let GEO = null;
  const geoTable = () => GEO || (GEO = fetch('data/vac-geo.json').then(r => r.ok ? r.json() : { ad: {} }).catch(() => ({ ad: {} })));
  function doc(icao) {
    if (!docs.has(icao)) docs.set(icao, (async () => {
      const [L, bytes, G] = await Promise.all([lib(), pdfBytes(icao), geoTable()]);
      if (!bytes) return null;
      const d = await L.getDocument({ data: bytes.b }).promise;
      const t = G.ad[icao], same = t && t.n === d.numPages;
      const pages = [];
      for (let n = 1; n <= d.numPages; n++) {
        const e = same ? t.p[n - 1] : null;
        pages.push({ n, kind: e ? e.k.slice(0, 4).trim() : (n === 1 ? 'APP' : ''), geo: e && e.fy ? e : null, page: await d.getPage(n) });
      }
      return { icao, d, pages, airac: bytes.airac, offline: bytes.offline, known: same };
    })().catch(e => { docs.delete(icao); throw e; }));
    return docs.get(icao);
  }
  const pageOf = (D, kind) => D && D.pages.find(p => p.kind === kind);


  // ---------- rendu d'une page ----------
  const renders = new Map();
  async function render(D, pg, scale) {
    const key = D.icao + ':' + pg.n + ':' + scale;
    if (renders.has(key)) return renders.get(key);
    const p = (async () => {
      const vp = pg.page.getViewport({ scale }), cv = document.createElement('canvas');
      cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
      const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
      await pg.page.render({ canvasContext: ctx, viewport: vp }).promise;
      return cv;
    })();
    renders.set(key, p); return p;
  }
  // image calée (recadrée sur le cadre) et ses limites géographiques
  const overlays = new Map();
  function overlayFor(D, pg) {
    const key = D.icao + ':' + pg.n;
    if (!overlays.has(key)) overlays.set(key, (async () => {
      const g = pg.geo; if (!g) return null;
      const scale = 3, cv = await render(D, pg, scale), [x0, y0, x1, y1] = g.fr;
      const w = Math.round((x1 - x0) * scale), h = Math.round((y1 - y0) * scale);
      const out = document.createElement('canvas'); out.width = w; out.height = h;
      out.getContext('2d').drawImage(cv, Math.round(x0 * scale), Math.round(y0 * scale), w, h, 0, 0, w, h);
      const lat = y => g.fy[0] + g.fy[1] * y, lon = x => g.fx[0] + g.fx[1] * x;
      return { url: out.toDataURL('image/jpeg', 0.86), bounds: [[lat(y1), lon(x0)], [lat(y0), lon(x1)]] };
    })().catch(() => null));
    return overlays.get(key);
  }

  // ---------- intégration à la carte ----------
  let map = null, layer = null, layerKey = '', cur = null, chip = null, busyKey = '';
  function nearestAd() {
    const app = A(); if (!app || !map) return null;
    const c = map.getCenter(); let best = null;
    for (const a of app.AD.list) {
      if (!/^LF[A-Z]{2}$/.test(a.i)) continue;
      const dk = map.distance(c, [a.la, a.lo]) / 1000;
      if (dk < NEAR_KM && (!best || dk < best.d)) best = { a, d: dk };
    }
    return best && best.a;
  }
  const wantKind = () => map.getZoom() >= Z_ATT ? 'ATT' : 'APP';
  async function update() {
    if (!map || document.body.classList.contains('kt-on')) return;
    const z = map.getZoom(), ad = z >= Z_APP - 1 ? nearestAd() : null;
    showChip(ad);
    if (!cfg.auto || !ad || z < Z_APP) { clearLayer(); hideThumb(); cur = null; return; }
    const kind = wantKind(), key = ad.i + ':' + kind;
    if (cur === key) return;
    cur = key; busyKey = key;
    let D; try { D = await doc(ad.i); } catch (e) { if (busyKey === key) showThumb(null, ad, kind, 'Pas de réseau : VAC indisponible'); return; }
    if (busyKey !== key) return;
    if (!D) { clearLayer(); showThumb(null, ad, kind, 'Pas de VAC au SIA pour ce terrain'); return; }
    const pg = (kind === 'ATT' ? pageOf(D, 'ATT') : (pageOf(D, 'APP') || pageOf(D, 'ATT'))) || D.pages[0];
    const ov = cfg.over ? await overlayFor(D, pg) : null;
    if (busyKey !== key) return;
    if (ov) { setLayer(key, ov); hideThumb(); toastOnce(key, `VAC ${ad.i} ${pg.kind === 'ATT' ? 'atterrissage' : 'approche'} calée sur la carte`); }
    else { clearLayer(); showThumb(D, ad, pg.kind || kind); }
  }
  const told = new Set();
  function toastOnce(k, m) { if (told.has(k)) return; told.add(k); try { A().toast(m + ' · réglages : bouton 📄 VAC'); } catch (e) { /* */ } }
  function setLayer(key, ov) {
    if (layerKey === key && layer) { layer.setOpacity(cfg.op); return; }
    clearLayer();
    layer = L.imageOverlay(ov.url, ov.bounds, { opacity: cfg.op, interactive: false, className: 'kv-vacov' }).addTo(map);
    layerKey = key;
  }
  function clearLayer() { if (layer) { layer.remove(); layer = null; layerKey = ''; } }

  // ---------- vignette et lecteur ----------
  function showChip(ad) {
    const wrap = document.querySelector('.map-wrap'); if (!wrap) return;
    if (!chip) { chip = document.createElement('button'); chip.className = 'kv-chip'; chip.addEventListener('click', () => { const a = nearestAd(); if (a) viewer(a.i); }); wrap.appendChild(chip); }
    chip.hidden = !ad;
    if (ad) chip.innerHTML = `📄 VAC <b>${esc(ad.i)}</b>`;
  }
  let thumb = null;
  async function showThumb(D, ad, kind, err) {
    const wrap = document.querySelector('.map-wrap'); if (!wrap) return;
    if (!thumb) { thumb = document.createElement('div'); thumb.className = 'kv-thumb'; wrap.appendChild(thumb); thumb.addEventListener('click', e => { if (e.target.closest('[data-x]')) { cfg.auto = false; saveCfg(); hideThumb(); A().toast('VAC automatique désactivée (bouton 📄 VAC pour la réactiver)'); return; } viewer(thumb.dataset.ad, thumb.dataset.kind); }); }
    thumb.dataset.ad = ad.i; thumb.dataset.kind = kind; thumb.hidden = false;
    thumb.innerHTML = `<header><b>${esc(ad.i)}</b> ${kind === 'ATT' ? 'Atterrissage à vue' : 'Approche à vue'}<button data-x title="Ne plus afficher automatiquement">✕</button></header><div class="kv-tbody">${err ? `<p>${esc(err)}</p>` : '<p>Chargement…</p>'}</div>`;
    if (!D) return;
    const pg = pageOf(D, kind) || D.pages[0];
    const cv = await render(D, pg, 1.1);
    if (thumb.dataset.ad !== ad.i || thumb.dataset.kind !== kind) return;
    const img = new Image(); img.src = cv.toDataURL('image/jpeg', 0.8); img.alt = 'VAC ' + ad.i;
    const body = thumb.querySelector('.kv-tbody'); body.innerHTML = ''; body.appendChild(img);
    body.insertAdjacentHTML('beforeend', '<small>Touche pour agrandir · non calée (pas de graduations lisibles)</small>');
  }
  function hideThumb() { if (thumb) thumb.hidden = true; }

  async function viewer(icao, kind) {
    close();
    const el = document.createElement('div'); el.id = 'kv-view';
    el.innerHTML = `<div class="kv-vbox"><header><h2>📄 VAC ${esc(icao)}</h2><span class="kv-air"></span><button class="btn ghost icon" data-v="x" aria-label="Fermer">✕</button></header>
      <div class="kv-tabs"></div>
      <div class="kv-opts">
        <label class="switch"><input type="checkbox" data-o="auto" ${cfg.auto ? 'checked' : ''}><span>Afficher la VAC en zoomant sur un terrain</span></label>
        <label class="switch"><input type="checkbox" data-o="over" ${cfg.over ? 'checked' : ''}><span>Caler sur la carte quand c’est possible</span></label>
        <label class="fld"><span>Opacité</span><input type="range" min="0.3" max="1" step="0.05" value="${cfg.op}" data-o="op"></label>
      </div>
      <div class="kv-page"><p class="muted">Chargement de la VAC officielle…</p></div>
      <p class="muted small">Carte officielle du SIA (cycle AIRAC en vigueur). Le calage automatique est indicatif : la VAC papier ou le PDF officiel font foi.</p></div>`;
    document.body.appendChild(el);
    el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-v=x]')) close(); });
    el.addEventListener('change', e => {
      const o = e.target.dataset.o; if (!o) return;
      cfg[o] = o === 'op' ? +e.target.value : e.target.checked; saveCfg();
      if (o === 'op' && layer) layer.setOpacity(cfg.op); else { cur = null; update(); }
    });
    el.addEventListener('input', e => { if (e.target.dataset.o === 'op') { cfg.op = +e.target.value; if (layer) layer.setOpacity(cfg.op); } });
    let D; try { D = await doc(icao); } catch (e) { el.querySelector('.kv-page').innerHTML = `<p>${esc(e.message)}</p>`; return; }
    if (!D) { el.querySelector('.kv-page').innerHTML = '<p>Pas de VAC au SIA pour ce terrain.</p>'; return; }
    el.querySelector('.kv-air').textContent = (D.airac ? 'AIRAC ' + D.airac.replace(/_/g, ' ') : '') + (D.offline ? ' · copie hors ligne' : '');
    const names = { APP: 'Approche', ATT: 'Atterrissage', GMC: 'Roulage', APDC: 'Parking', TXT: 'Textes', HEL: 'Hélicos' };
    const tabs = el.querySelector('.kv-tabs');
    const show = async n => {
      tabs.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.n === n));
      const pg = D.pages[n - 1], box = el.querySelector('.kv-page');
      box.innerHTML = '<p class="muted">Rendu…</p>';
      const cv = await render(D, pg, 2.2); box.innerHTML = ''; const img = new Image(); img.src = cv.toDataURL('image/png'); box.appendChild(img);
      if (pg.geo) box.insertAdjacentHTML('beforeend', `<small class="kv-ok">✓ Page calée sur la carte${pg.geo.ap ? ' (calage approché)' : ''}.</small>`);
    };
    tabs.innerHTML = D.pages.map(p => `<button class="btn ghost" data-n="${p.n}">${esc(names[p.kind] || p.kind || 'Page')}${p.kind === 'TXT' ? ' ' + p.n : ''}</button>`).join('') + `<a class="btn ghost" href="api/vac/${esc(icao)}" target="_blank" rel="noopener">PDF ↗</a>`;
    tabs.addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (b) show(+b.dataset.n); });
    const first = pageOf(D, kind || 'APP') || D.pages[0]; show(first.n);
  }
  function close() { const e = document.getElementById('kv-view'); if (e) e.remove(); }

  const CSS = `
.kv-chip { position: absolute; left: 10px; bottom: 34px; z-index: 650; min-height: 40px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--surf); color: var(--ink); font: 600 14px 'Barlow', system-ui, sans-serif; box-shadow: var(--shadow); cursor: pointer; }
.kv-chip b { color: var(--acc); font-family: var(--mono); }
.kv-thumb { position: absolute; left: 10px; bottom: 82px; z-index: 650; width: 230px; background: var(--surf); border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 10px 30px rgb(0 0 0 / .3); overflow: hidden; cursor: zoom-in; }
.kv-thumb header { display: flex; align-items: center; gap: 6px; padding: 6px 8px; font-size: 13px; } .kv-thumb header b { color: var(--acc); font-family: var(--mono); }
.kv-thumb header button { margin-left: auto; background: none; border: 0; color: var(--muted); font-size: 16px; cursor: pointer; }
.kv-tbody img { display: block; width: 100%; } .kv-tbody p, .kv-tbody small { margin: 0; padding: 6px 8px; font-size: 12px; color: var(--muted); display: block; }
#kv-view { position: fixed; inset: 0; z-index: 4900; background: rgb(8 10 14 / .6); display: grid; place-items: center; padding: 12px; }
.kv-vbox { width: min(760px, 100%); max-height: 96vh; overflow: auto; background: var(--surf); color: var(--ink); border-radius: 16px; padding: 14px; display: flex; flex-direction: column; gap: 10px; }
.kv-vbox header { display: flex; align-items: center; gap: 10px; } .kv-vbox h2 { margin: 0; font: 700 22px var(--cond); } .kv-air { margin-left: auto; color: var(--muted); font-size: 13px; }
.kv-tabs { display: flex; flex-wrap: wrap; gap: 6px; } .kv-tabs .btn.on { border-color: var(--acc); color: var(--acc); }
.kv-opts { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; font-size: 14px; }
.kv-page img { width: 100%; display: block; border-radius: 8px; background: #fff; }
.kv-ok { color: var(--go); display: block; margin-top: 6px; }
.kfv-on .kv-chip, .kfv-on .kv-thumb { display: none; }
@media (max-width: 700px) { .kv-thumb { width: 170px; bottom: 80px; } }
@media print { .kv-chip, .kv-thumb, #kv-view { display: none !important; } }`;

  async function init() {
    const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
    let n = 0; while (!(A() && A().map) && n++ < 60) await new Promise(r => setTimeout(r, 250));
    map = A() && A().map; if (!map) return;
    let t = 0; map.on('moveend zoomend', () => { clearTimeout(t); t = setTimeout(update, 250); });
    update();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.KFVAC = { viewer, update, _ov: async (icao, kind) => { const D = await doc(icao); const pg = pageOf(D, kind); return pg && overlayFor(D, pg); } };
})();
