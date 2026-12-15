/* KeyFlight Prep — RTBA (réseau très basse altitude défense) et AZBA.
   Les tronçons RTBA sont des zones R de l'export SIA. Leurs horaires d'activation types viennent de la
   carte RTBA du SIA (édition 2 / 2026, en vigueur le 26/11/2026). L'activité réelle est publiée par NOTAM
   et sur la carte AZBA du jour (SIA) : ces horaires ne sont qu'une aide. */
'use strict';
(function () {
  const A = () => window.KFAPP;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const EDITION = 'Carte RTBA SIA, édition 2 / 2026 (26/11/2026)';
  const AZBA = 'https://www.sia.aviation-civile.gouv.fr';

  // ---------- horaires types (heure d'hiver, UTC ; l'été : 1 h plus tôt) ----------
  // jours : 1 = lundi … 5 = vendredi. Rien le week-end ni les jours fériés.
  const S = { N: '08.30/11.00', A: '12.30/16.00', B: '12.30/23.59', M: '00.00/00.59', R: '00.00/(SR-30)', E: '(SS+30)/23.59' };
  const ROWS = [
    { re: /^45 [ABC]$/, d: { 1: ['09.00/11.00', '12.30/13.30', '14.30/16.00'], 2: ['09.00/11.00', '12.30/13.30', '14.30/16.00', S.E], 3: ['09.00/11.00'], 4: ['09.00/11.00', '12.30/13.30', '14.30/16.00', S.E], 5: ['09.00/11.00'] }, ex: { jul: { 3: [] } } },
    { re: /^45 N[2-5]/, d: { 1: [S.N, S.A], 2: [S.N, S.B], 3: [S.R, S.N, S.E], 4: [S.N, S.B], 5: [S.R, S.N] } },
    { re: /^45 NS$/, d: { 1: [S.N, S.A], 2: [S.N, S.B], 3: [S.M, S.N, S.E], 4: [S.M, S.N, S.B], 5: [S.M, S.N] } },
    { re: /^45 S\d/, d: { 1: [S.N, S.A], 2: [S.N, S.B], 3: [S.M, S.N, S.E], 4: [S.M, S.N, S.B], 5: [S.M, S.N] }, ex: { jul: { 3: [S.E] } } },
    { re: /^46 ([A-G]\d?|N[12])$/, d: { 1: ['09.00/11.00', '13.00/15.00'], 2: ['09.00/11.00', '13.00/15.00', S.E], 3: ['09.00/11.00', S.E], 4: ['09.00/11.00', S.E], 5: ['09.00/11.00'] } },
    { re: /^(56|57|149 [DE])$/, d: { 1: ['09.00/11.00'], 2: ['09.00/11.00', 'SS/23.59'], 3: [S.M, '09.00/11.00'], 4: ['09.00/11.00', 'SS/23.59'], 5: [S.M, '09.00/11.00'] } },
    { re: /^69$/, d: { 1: [S.N, S.A], 2: [S.N, S.B], 3: [S.M, S.N, S.E], 4: [S.M, S.N, S.B], 5: [S.M, S.N] } },
    { re: /^(139 [AB]|142 [AB]|143|144 [AB]|145 [AB]|149 [AB]|165 [AB])$/, d: { 1: [S.N], 2: [S.N, 'SS/23.59'], 3: [S.M, '09.30/11.00'], 4: [S.N, 'SS/23.59'], 5: [S.M, S.N] }, ex: { jul: { 3: [S.M] } }, vac: true },
    { re: /^147$/, d: { 1: ['09.30/11.00'], 2: ['09.30/11.00', 'SS/23.59'], 3: [S.M, '09.30/11.00'], 4: ['09.30/11.00', 'SS/23.59'], 5: [S.M, '09.30/11.00'] } },
    { re: /^152$/, d: { 2: [S.E], 3: [S.R, S.E], 4: [S.M, S.E], 5: [S.R] } },
    { re: /^166 (A1|A2|B|C)$/, d: { 2: [S.N, 'SS/23.59'], 3: [S.M, 'SS/23.59'], 4: [S.M, 'SS/23.59'], 5: [S.M, S.N] } },
    { re: /^(191 [ABC]|589 [AB]|590 [AB]|591|592|593)$/, d: { 1: [S.N], 2: [S.N, '(SS+30)/24.00'], 3: ['(SS+30)/24.00'], 4: [S.N, '(SS+30)/24.00'], 5: [S.N] } },
    { re: /^193 [AB]$/, d: { 1: [S.N], 2: [S.N, S.E], 3: [S.E], 4: [S.N, S.E], 5: [S.M, S.N] } }
  ];
  const rowOf = z => z && z.t === 'R' ? ROWS.find(r => r.re.test(String(z.n).trim())) : null;
  const isRTBA = z => !!rowOf(z);

  // ---------- soleil à Avord (référence de la carte) ----------
  const AVORD = [47.05, 2.633];
  function sun(date, rise) { // minutes UTC, algorithme NOAA simplifié
    const R = Math.PI / 180, d0 = Date.UTC(date.getUTCFullYear(), 0, 1), N = Math.floor((date - d0) / 864e5) + 1;
    const lngH = AVORD[1] / 15, t = N + ((rise ? 6 : 18) - lngH) / 24, M = 0.9856 * t - 3.289;
    let L = M + 1.916 * Math.sin(M * R) + 0.020 * Math.sin(2 * M * R) + 282.634; L = (L + 360) % 360;
    let RA = Math.atan(0.91764 * Math.tan(L * R)) / R; RA = (RA + 360) % 360;
    RA = (RA + Math.floor(L / 90) * 90 - Math.floor(RA / 90) * 90) / 15;
    const sinD = 0.39782 * Math.sin(L * R), cosD = Math.cos(Math.asin(sinD));
    const cosH = (Math.cos(90.833 * R) - sinD * Math.sin(AVORD[0] * R)) / (cosD * Math.cos(AVORD[0] * R));
    let H = Math.acos(Math.max(-1, Math.min(1, cosH))) / R; H = (rise ? 360 - H : H) / 15;
    const T = H + RA - 0.06571 * t - 6.622;
    return ((((T - lngH) % 24) + 24) % 24) * 60;
  }
  // ---------- jours fériés ----------
  function easter(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1; return Date.UTC(y, mo - 1, da); }
  function holiday(date) {
    const y = date.getUTCFullYear(), md = (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
    if ([101, 501, 508, 714, 815, 1101, 1111, 1225].includes(md)) return true;
    const e = easter(y), day = Date.UTC(y, date.getUTCMonth(), date.getUTCDate());
    return [1, 39, 50].some(n => day === e + n * 864e5);
  }
  // heure d'été (Europe) à une date donnée
  function summer(date) { const y = date.getUTCFullYear(); const last = m => { const d = new Date(Date.UTC(y, m + 1, 0)); return Date.UTC(y, m, d.getUTCDate() - d.getUTCDay(), 1); }; return date >= last(2) && date < last(9); }

  // créneaux UTC d'un tronçon pour un jour donné : [[début, fin] en minutes depuis 00:00 UTC]
  function windows(z, date) {
    const row = rowOf(z); if (!row) return null;
    const dow = date.getUTCDay(); if (dow === 0 || dow === 6 || holiday(date)) return [];
    let list = row.d[dow] || [];
    const m = date.getUTCMonth(); if (row.ex && (m === 6 || m === 7) && row.ex.jul && row.ex.jul[dow]) list = row.ex.jul[dow];
    const sr = sun(date, true), ss = sun(date, false), shift = summer(date) ? -60 : 0;
    const tm = s => { s = s.trim(); if (s === 'SS') return ss; if (s === '(SS+30)') return ss + 30; if (s === '(SR-30)') return sr - 30; const [h, mi] = s.split('.').map(Number); return h * 60 + mi; };
    return list.map(w => { const [a, b] = w.split('/'); const sa = /S[SR]/.test(a), sb = /S[SR]/.test(b);
      return [tm(a) + (sa ? 0 : shift), Math.min(24 * 60, tm(b) + (sb ? 0 : shift) + (b.trim() === '23.59' ? 1 : 0))]; }).filter(w => w[1] > w[0]);
  }
  const hm = m => String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, '0') + ':' + String(Math.round(((m % 60) + 60) % 60)).padStart(2, '0');
  function wtxt(ws) { return ws.length ? ws.map(w => hm(w[0]) + '–' + (w[1] >= 1440 ? '24:00' : hm(w[1]))).join(', ') + ' UTC' : 'pas d’activation prévue'; }
  function activeAt(z, t) { const d = new Date(t), ws = windows(z, d); if (!ws) return null; const m = d.getUTCHours() * 60 + d.getUTCMinutes(); return ws.some(w => m >= w[0] && m < w[1]); }

  // ---------- tronçons sur la route ----------
  function onRoute() {
    if (!window.KFZ) return [];
    const ana = KFZ.analyse(), app = A(); if (!ana || !ana.legs || !app) return [];
    const p = app.params(); let log = null; try { log = KF.computeLog(app.S.pts, p); } catch (e) { /* */ }
    const out = [];
    ana.legs.forEach((lg, li) => {
      const L = log && log.legs[li]; const t0 = L && L.eta && L.t ? +L.eta - L.t * 60e3 : (p.dep ? +p.dep : Date.now());
      lg.zones.forEach(x => {
        if (!isRTBA(x.z) || x.d > 3) return;
        const tc = L && L.t && lg.len ? t0 + (x.crossed ? (x.from / lg.len) : 0.5) * L.t * 60e3 : t0;
        const prev = out.find(o => o.z === x.z); if (prev) return;
        out.push({ z: x.z, zi: x.zi, leg: li, crossed: x.crossed, d: x.d, inAlt: x.inAlt, lo: x.lo, hi: x.hi, t: tc, act: activeAt(x.z, tc), ws: windows(x.z, new Date(tc)) });
      });
    });
    return out;
  }

  // ---------- carte : tronçons RTBA proches de la route ----------
  let layer = null, sig = '';
  function draw() {
    const app = A(); if (!app || !app.map || !window.KFZ || !KFZ.data) return;
    const list = onRoute(), s = list.map(o => o.zi + ':' + o.act).join(',');
    if (s === sig && layer) return; sig = s;
    if (layer) layer.remove(); layer = L.layerGroup().addTo(app.map);
    const D = KFZ.data;
    list.forEach(o => {
      const poly = D.polys[o.z.g]; if (!poly) return;
      const col = o.act ? '#d6247a' : '#8a5cf6';
      // remplissage non cliquable (le tracé de route reste possible dedans), contour avec infobulle
      L.polygon(poly, { stroke: false, fill: true, fillColor: col, fillOpacity: o.act && o.inAlt ? .12 : .04, interactive: false }).addTo(layer);
      L.polygon(poly, { color: col, weight: o.crossed ? 3 : 2, dashArray: '10 6', fill: false, interactive: true })
        .bindTooltip(`RTBA R ${esc(o.z.n)} · ${KFZ.hTxt(o.z.lo)} – ${KFZ.hTxt(o.z.hi)}<br>${o.act ? '⚠ activable à ton heure de passage' : 'pas d’activation prévue à ton passage'}`, { sticky: true })
        .addTo(layer);
    });
  }

  // ---------- bilan ----------
  function card() {
    const host = document.getElementById('bilan'); if (!host || !host.firstElementChild) return;
    let el = document.getElementById('kr-card');
    const list = onRoute();
    if (!el) { el = document.createElement('section'); el.id = 'kr-card'; el.className = 'panel'; const anchor = host.querySelector('.kg-tools'); anchor ? anchor.after(el) : host.appendChild(el); }
    const day = list[0] ? new Date(list[0].t) : (A().params().dep || new Date());
    const bad = list.filter(o => o.crossed && o.inAlt && o.act), warn = list.filter(o => o.crossed && o.act && !o.inAlt);
    el.innerHTML = `<h3>🎯 RTBA / AZBA <small class="muted small">vols militaires très basse altitude</small></h3>
      ${!list.length ? '<p class="kr-ok">✓ Aucun tronçon RTBA sur ta route ni à moins de 3 NM.</p>' : `
      <div class="kr-sum ${bad.length ? 'ko' : warn.length ? 'warn' : 'ok'}">${bad.length ? `⚠ ${bad.length} tronçon${bad.length > 1 ? 's' : ''} <b>activable${bad.length > 1 ? 's' : ''} à ton heure de passage et à ton altitude</b> : contournement obligatoire s’il est actif.` : warn.length ? 'Tronçons activables à ton passage, mais ton altitude est au-dessus ou en dessous.' : 'Aucun tronçon activable à ton heure de passage selon les horaires types.'}</div>
      <div class="kr-list">${list.map(o => `<div class="kr-it ${o.crossed && o.inAlt && o.act ? 'ko' : o.act ? 'warn' : ''}">
        <b>R ${esc(o.z.n)}</b><span>${KFZ.hTxt(o.z.lo)} – ${KFZ.hTxt(o.z.hi)} · ${o.crossed ? (o.inAlt ? 'traversé à ton altitude' : 'traversé hors altitude') : 'à ' + o.d.toFixed(1).replace('.', ',') + ' NM'}</span>
        <small>Passage vers ${hm(new Date(o.t).getUTCHours() * 60 + new Date(o.t).getUTCMinutes())} UTC · ${o.act ? '<b>activable</b>' : 'non activable'} · créneaux du jour : ${wtxt(o.ws || [])}</small></div>`).join('')}</div>`}
      <p class="muted small">Le RTBA est activé par NOTAM : ces horaires sont les créneaux types de la ${EDITION}${day ? ' pour le ' + new Date(day).toLocaleDateString('fr-FR') : ''}. Vérifie <b>l’activité réelle</b> sur la carte AZBA du jour (SIA, « Préparation du vol ») ou dans SOFIA-Briefing. Dans un tronçon actif, la règle « voir et éviter » ne s’applique pas aux militaires.</p>
      <div class="row-actions"><a class="btn" href="${AZBA}" target="_blank" rel="noopener">Carte AZBA du jour (SIA)</a><a class="btn ghost" href="https://sofia-briefing.aviation-civile.gouv.fr" target="_blank" rel="noopener">SOFIA-Briefing</a></div>`;
  }

  const CSS = `
#kr-card h3 small { font-weight: 500; }
.kr-ok { margin: 0; color: var(--go); font-weight: 600; }
.kr-sum { padding: 10px 12px; border-radius: 10px; font-weight: 600; line-height: 1.45; }
.kr-sum.ko { background: color-mix(in srgb, var(--nogo) 14%, var(--surf2)); } .kr-sum.warn { background: color-mix(in srgb, var(--warn) 14%, var(--surf2)); } .kr-sum.ok { background: color-mix(in srgb, var(--go) 12%, var(--surf2)); }
.kr-list { display: flex; flex-direction: column; gap: 6px; }
.kr-it { display: grid; grid-template-columns: auto 1fr; gap: 2px 10px; padding: 8px 12px; border-radius: 10px; background: var(--surf2); border-left: 4px solid #8a5cf6; }
.kr-it.warn { border-left-color: var(--warn); } .kr-it.ko { border-left-color: var(--nogo); }
.kr-it small { grid-column: 1 / -1; color: var(--muted); }
#kr-card .row-actions .btn { min-height: 42px; }`;

  function init() {
    const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
    document.addEventListener('kf:route', () => { draw(); if (location.hash === '#bilan') card(); });
    const host = document.getElementById('bilan');
    if (host) new MutationObserver(() => { if (!document.getElementById('kr-card') && host.firstElementChild) card(); }).observe(host, { childList: true });
    window.addEventListener('hashchange', () => { if (location.hash === '#bilan') setTimeout(card, 60); });
    let n = 0; const t = setInterval(() => { if ((window.KFZ && KFZ.data) || ++n > 60) { clearInterval(t); draw(); if (location.hash === '#bilan') card(); } }, 500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.KFR = { isRTBA, windows, activeAt, onRoute, sun };
})();
