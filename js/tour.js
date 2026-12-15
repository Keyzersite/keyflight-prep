/* KeyFlight Prep — tutoriel guidé (première visite ou bouton 🎓 Tuto) et liste « Premiers pas ».
   Un projecteur entoure l'élément expliqué, une bulle donne l'explication, on passe d'onglet en onglet. */
'use strict';
(function () {
  const A = () => window.KFAPP;
  const DONE = 'kf.tour.done', FS = 'kf.firststeps';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- étapes ----------
  // tab : onglet à ouvrir · el : élément(s) à entourer (le premier visible) · t : titre · b : texte
  const STEPS = [
    { tab: 'carte', el: null, t: 'Bienvenue dans KeyFlight Prep ✈', b: 'En 2 minutes, je te montre comment préparer une nav de A à Z : route, log, météo, masse et centrage, perfs, NOTAM, dossier, puis le suivi en vol.<br><br><b>Rappel</b> : c’est un outil fait maison, non officiel. Il t’aide à préparer, il ne remplace ni les documents officiels ni ta préparation.' },
    { tab: 'carte', el: '.tabs', t: 'Les onglets, dans l’ordre de la prépa', b: 'Carte → Météo → Avion → Perfs → NOTAM → Bilan → Dossier. La <b>pastille</b> de chaque onglet passe au <b>vert</b> quand tout va bien, à l’<b>orange</b> s’il faut regarder, au <b>rouge</b> s’il y a un problème.' },
    { tab: 'carte', el: '#ad-search', t: 'Ton départ et ton arrivée', b: 'Tape un code OACI (LFPA) ou un nom (Persan, Beauvais) et choisis dans la liste. Le terrain est posé sur la carte avec ses fréquences et ses pistes.' },
    { tab: 'carte', el: '#map', t: 'Trace ta route', b: 'Avec <b>✎ Tracer</b> allumé, chaque toucher sur la carte ajoute un point tournant. Tu peux <b>glisser</b> un point pour le déplacer, et toucher la route pour insérer un point entre deux autres.' },
    { tab: 'carte', el: ['#fld-wind', '#btn-tbmore'], t: 'Vent et déclinaison automatiques', b: 'En <b>auto</b>, le vent prévu est pris sur chaque branche, à ton altitude et à ton heure de passage, et la déclinaison est calculée au milieu de chaque branche. Tape une valeur pour passer en manuel. Pense à régler ta <b>TAS</b> et ton <b>heure de départ</b>.' },
    { tab: 'carte', el: ['#log', '#log-toggle'], t: 'Le log de navigation', b: 'Pour chaque branche : route et cap magnétiques, distance, temps sans vent et corrigé, heure estimée, altitude. En dessous, les <b>espaces aériens traversés</b> avec leurs plafonds et fréquences. La flèche ◂ replie le log pour voir la carte en grand.' },
    { tab: 'carte', el: ['#zones-mode', '#btn-tbmore'], t: 'Espaces aériens et coupe', b: 'Choisis les zones à afficher (ta route, toutes, aucune). Le bouton <b>⛰ Coupe</b> montre la coupe verticale de ta route : relief, CTR, TMA, zones R et D, avec ton altitude.' },
    { tab: 'carte', el: ['#map-layer', '#btn-tbmore'], t: 'Le fond de carte', b: 'La <b>carte SIA au 1/250 000</b> est la carte officielle en vigueur. Tu peux aussi passer en plan IGN, satellite ou topographique.' },
    { tab: 'carte', el: '#btn-vol', t: 'Le suivi de vol', b: 'En vol, ce bouton affiche un écran façon GPS : cap à prendre, distance et temps au prochain point, écart de route, avance ou retard sur le log, carburant, alertes de zones. Le bouton <b>📝 Notes</b> y garde l’ATIS, le QNH, le squawk et les clairances. Une <b>simulation</b> permet de tester au sol.' },
    { tab: 'meteo', el: ['#wx-verdict', '#view-meteo .page'], t: 'La météo de ta nav', b: 'METAR et TAF de tes terrains décodés en clair, avec un verdict VFR. Plus bas : la <b>coupe météo de ta route</b> (nuages, givrage), les <b>vents en altitude</b> et la carte des fronts.' },
    { tab: 'avion', el: ['#ac-load', '#view-avion .page'], t: 'Masse, centrage et carburant', b: 'Entre les masses (pilote, passager, bagages, carburant) : le point se place dans l’enveloppe du <b>HR200</b>, au décollage et à l’atterrissage. Le bilan carburant applique la <b>règle du club : 45 min au retour</b>.' },
    { tab: 'perfs', el: '#perfs', t: 'Les performances', b: 'Pour chaque terrain : vent sur chaque piste (face, travers), distances de décollage et d’atterrissage corrigées (herbe, mouillé, pente, marge) comparées aux distances disponibles. Choisis la piste face au vent.' },
    { tab: 'notam', el: '#notam', t: 'Les NOTAM', b: 'Ouvre <b>SOFIA-Briefing</b> avec le bouton, copie le texte des NOTAM, puis <b>Coller et décoder</b> : ils sont triés, traduits en clair et placés sur ta route.' },
    { tab: 'bilan', el: '#bilan', t: 'Le bilan Go / No go', b: 'Tout est vérifié au même endroit : météo, zones, carburant, centrage, perfs, jour aéronautique. Tu y trouves aussi les <b>fréquences dans l’ordre</b>, les <b>messages radio</b> préparés, les <b>altitudes conseillées</b>, le <b>dégagement</b> et le <b>log de nav au format du club</b> à imprimer.' },
    { tab: 'bilan', el: ['#bilan [data-kg=offline]', '#bilan .kg-tools'], t: 'La carte hors ligne', b: 'Avant de partir, en Wi-Fi : ce bouton garde sur la tablette la carte SIA de ta route à tous les zooms. Indispensable si ta tablette n’a pas de 4G en vol.' },
    { tab: 'dossier', el: ['#view-dossier .row-actions', '#view-dossier .page'], t: 'Le dossier de vol', b: '<b>Enregistre</b> ta nav pour la retrouver dans <b>📁 Mes navs</b>, imprime le dossier complet en PDF, exporte le GPX pour un autre GPS.' },
    { tab: 'memo', el: ['.qz-switch', '#memo'], t: 'Le Mémo et le Quiz', b: '<b>Fiches</b> : toutes les formules (Rm → Cm, Tsv, Tc, perfs, centrage…) avec des calculateurs. <b>Quiz</b> : des exercices qui changent à chaque fois, corrigés étape par étape, pour garder le niveau.' },
    { tab: 'carte', el: ['#btn-tour', '.top-actions'], t: 'C’est parti !', b: 'Tu peux relancer ce tuto quand tu veux avec le bouton <b>🎓 Tuto</b>. En bas à droite, la liste <b>Premiers pas</b> te guide pour ta première nav. Bons vols !' }
  ];

  const CSS = `
#kt-block { position: fixed; inset: 0; z-index: 6000; }
#kt-spot { position: fixed; z-index: 6001; border-radius: 12px; pointer-events: none; box-shadow: 0 0 0 3px var(--acc), 0 0 0 9999px rgb(8 10 14 / .62); transition: left .3s ease, top .3s ease, width .3s ease, height .3s ease; }
#kt-spot.none { left: 50% !important; top: 40% !important; width: 0 !important; height: 0 !important; box-shadow: 0 0 0 9999px rgb(8 10 14 / .62); }
#kt-pop { position: fixed; z-index: 6002; width: min(380px, calc(100vw - 24px)); background: var(--surf); color: var(--ink); border-radius: 16px; box-shadow: 0 18px 50px rgb(0 0 0 / .45); padding: 16px 18px 14px; display: flex; flex-direction: column; gap: 10px; transition: left .3s ease, top .3s ease; }
#kt-pop small { font: 700 12px var(--cond); letter-spacing: .08em; text-transform: uppercase; color: var(--acc); }
#kt-pop h3 { margin: 0; font: 700 21px/1.2 var(--cond); }
#kt-pop p { margin: 0; font-size: 15px; line-height: 1.5; }
.kt-dots { display: flex; gap: 4px; flex-wrap: wrap; }
.kt-dots i { width: 7px; height: 7px; border-radius: 50%; background: var(--line); }
.kt-dots i.on { width: 20px; border-radius: 4px; background: var(--acc); }
.kt-dots i.done { background: color-mix(in srgb, var(--acc) 45%, var(--line)); }
.kt-btns { display: flex; align-items: center; gap: 8px; }
.kt-btns .kt-skip { margin-right: auto; background: none; border: 0; color: var(--muted); font: 600 14px 'Barlow', system-ui, sans-serif; cursor: pointer; padding: 8px 4px; }
.kt-btns .btn { min-height: 44px; }
#kt-pop.center { left: 50% !important; top: 50% !important; transform: translate(-50%, -50%); width: min(460px, calc(100vw - 24px)); }
@media (max-width: 600px) {
  #kt-pop:not(.center) { left: 8px !important; right: 8px; width: auto; top: auto !important; bottom: calc(8px + env(safe-area-inset-bottom)); }
  #kt-pop.top:not(.center) { bottom: auto; top: calc(8px + env(safe-area-inset-top)) !important; }
}
#kf-fs { position: fixed; right: 14px; bottom: 14px; z-index: 1500; width: 270px; background: var(--surf); color: var(--ink); border: 1px solid var(--line); border-radius: 14px; box-shadow: 0 10px 30px rgb(0 0 0 / .25); overflow: hidden; }
#kf-fs header { display: flex; align-items: center; gap: 8px; padding: 10px 12px; cursor: pointer; font-weight: 700; }
#kf-fs header b { margin-left: auto; color: var(--acc); font-family: var(--mono); }
#kf-fs header button { background: none; border: 0; color: var(--muted); font-size: 18px; cursor: pointer; padding: 0 2px; }
#kf-fs .fs-bar { height: 4px; background: var(--surf2); } #kf-fs .fs-bar span { display: block; height: 100%; background: var(--acc); transition: width .3s; }
#kf-fs ul { list-style: none; margin: 0; padding: 6px 8px 10px; display: flex; flex-direction: column; gap: 2px; }
#kf-fs li a { display: flex; align-items: center; gap: 10px; padding: 7px 6px; border-radius: 8px; color: var(--ink); text-decoration: none; font-size: 14px; }
#kf-fs li a:hover { background: var(--surf2); }
#kf-fs li i { width: 18px; height: 18px; border-radius: 50%; border: 2px solid var(--line); flex: none; display: grid; place-items: center; font-style: normal; font-size: 11px; color: #fff; }
#kf-fs li.ok a { color: var(--muted); text-decoration: line-through; }
#kf-fs li.ok i { background: var(--go); border-color: var(--go); }
#kf-fs.min ul, #kf-fs.min .fs-bar { display: none; }
@media (max-width: 700px) { #kf-fs { bottom: calc(78px + env(safe-area-inset-bottom)); right: 8px; width: 240px; } }
.kfv-on #kf-fs, .kt-on #kf-fs { display: none; }
@media print { #kf-fs, #kt-pop, #kt-spot, #kt-block { display: none !important; } }`;

  // ---------- moteur du tuto ----------
  let i = -1, els = null, curEl = null, raf = 0;
  const visible = el => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 && getComputedStyle(el).visibility !== 'hidden'; };
  function find(sel) { for (const s of [].concat(sel || [])) { const el = document.querySelector(s); if (visible(el)) return el; } return null; }
  function go(tab) { const h = '#' + tab; if (location.hash !== h && !(tab === 'carte' && location.hash === '')) location.hash = h; }

  function start() {
    close(true);
    i = 0;
    document.body.classList.add('kt-on');
    document.body.insertAdjacentHTML('beforeend', '<div id="kt-block"></div><div id="kt-spot" class="none"></div><div id="kt-pop" role="dialog" aria-live="polite"></div>');
    els = { spot: document.getElementById('kt-spot'), pop: document.getElementById('kt-pop'), block: document.getElementById('kt-block') };
    els.pop.addEventListener('click', e => {
      const b = e.target.closest('[data-kt]'); if (!b) return;
      if (b.dataset.kt === 'next') next(); else if (b.dataset.kt === 'prev') show(i - 1); else close();
    });
    els.block.addEventListener('click', () => els.pop.querySelector('[data-kt=next]').focus());
    window.addEventListener('resize', place); window.addEventListener('scroll', place, true);
    document.addEventListener('keydown', key);
    show(0);
  }
  function key(e) {
    if (!els) return;
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); next(); }
    if (e.key === 'ArrowLeft') show(i - 1);
  }
  function next() { if (i >= STEPS.length - 1) close(); else show(i + 1); }
  function show(k) {
    if (!els || k < 0 || k >= STEPS.length) return;
    i = k; const s = STEPS[k];
    go(s.tab);
    const n = STEPS.length;
    els.pop.innerHTML = `<small>Étape ${k + 1} / ${n}</small><h3>${esc(s.t)}</h3><p>${s.b}</p>
      <div class="kt-dots">${STEPS.map((_, j) => `<i class="${j === k ? 'on' : j < k ? 'done' : ''}"></i>`).join('')}</div>
      <div class="kt-btns"><button class="kt-skip" data-kt="skip">${k === n - 1 ? 'Fermer' : 'Passer le tuto'}</button>
        ${k ? '<button class="btn ghost" data-kt="prev">Précédent</button>' : ''}
        <button class="btn primary" data-kt="next">${k === n - 1 ? 'C’est parti ✓' : k === 0 ? 'Commencer →' : 'Suivant →'}</button></div>`;
    els.pop.style.opacity = '0';
    // laisse l'onglet s'afficher avant de mesurer
    setTimeout(() => {
      if (!els || i !== k) return;
      curEl = find(s.el);
      if (curEl) {
        const r = curEl.getBoundingClientRect();
        if (r.top < 60 || r.bottom > innerHeight - 40) curEl.scrollIntoView({ block: r.height > innerHeight * .6 ? 'start' : 'center' });
      }
      setTimeout(() => { place(); if (els) { els.pop.style.opacity = '1'; els.pop.querySelector('[data-kt=next]').focus({ preventScroll: true }); } }, 120);
    }, s.tab === (STEPS[k - 1] || {}).tab ? 30 : 380);
  }
  function place() {
    if (!els) return;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const spot = els.spot, pop = els.pop;
      pop.classList.remove('center', 'top'); pop.style.transform = '';
      if (!curEl || !visible(curEl)) { spot.classList.add('none'); pop.classList.add('center'); return; }
      spot.classList.remove('none');
      const pad = 6, r = curEl.getBoundingClientRect();
      const x = Math.max(4, r.left - pad), y = Math.max(4, r.top - pad);
      const w = Math.min(innerWidth - 8, r.right + pad) - x, h = Math.min(innerHeight - 8, r.bottom + pad) - y;
      Object.assign(spot.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
      if (innerWidth <= 600) { if (r.top + r.height / 2 > innerHeight * .55) pop.classList.add('top'); return; }
      const pw = pop.offsetWidth, ph = pop.offsetHeight, m = 14;
      const opts = [
        { l: x + w / 2 - pw / 2, t: y + h + m, ok: y + h + m + ph < innerHeight - 8 },          // dessous
        { l: x + w / 2 - pw / 2, t: y - m - ph, ok: y - m - ph > 8 },                            // dessus
        { l: x + w + m, t: y + h / 2 - ph / 2, ok: x + w + m + pw < innerWidth - 8 },           // droite
        { l: x - m - pw, t: y + h / 2 - ph / 2, ok: x - m - pw > 8 }                            // gauche
      ];
      const o = opts.find(p => p.ok) || { l: innerWidth / 2 - pw / 2, t: innerHeight - ph - 16 };
      pop.style.left = Math.min(innerWidth - pw - 8, Math.max(8, o.l)) + 'px';
      pop.style.top = Math.min(innerHeight - ph - 8, Math.max(8, o.t)) + 'px';
    });
  }
  function close(silent) {
    document.body.classList.remove('kt-on');
    ['kt-block', 'kt-spot', 'kt-pop'].forEach(id => { const e = document.getElementById(id); if (e) e.remove(); });
    window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true);
    document.removeEventListener('keydown', key);
    const was = !!els; els = null; curEl = null;
    if (silent || !was) return;
    try { localStorage.setItem(DONE, '1'); } catch (e) { /* */ }
    go('carte'); firstSteps(true);
  }

  // ---------- liste « Premiers pas » ----------
  const ITEMS = [
    { id: 'route', t: 'Tracer départ et arrivée', h: '#carte', ok: () => { try { return A().S.pts.length >= 2; } catch (e) { return false; } } },
    { id: 'meteo', t: 'Consulter la météo', h: '#meteo' },
    { id: 'avion', t: 'Vérifier masse et centrage', h: '#avion' },
    { id: 'bilan', t: 'Lire le bilan Go / No go', h: '#bilan' },
    { id: 'log', t: 'Imprimer le log de nav', h: '#bilan' }
  ];
  const fsLoad = () => { const d = { seen: {}, closed: false, min: innerWidth <= 700 }; try { return Object.assign(d, JSON.parse(localStorage.getItem(FS))); } catch (e) { return d; } };
  let F = fsLoad();
  const fsSave = () => { try { localStorage.setItem(FS, JSON.stringify(F)); } catch (e) { /* */ } };
  const isOk = it => (it.ok && it.ok()) || !!F.seen[it.id];
  function firstSteps(force) {
    let el = document.getElementById('kf-fs');
    let started = false; try { started = localStorage.getItem(DONE) === '1'; } catch (e) { /* */ }
    const n = ITEMS.filter(isOk).length;
    if (F.closed || !started || (n === ITEMS.length && !force)) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement('aside'); el.id = 'kf-fs'; document.body.appendChild(el);
      el.addEventListener('click', e => {
        if (e.target.closest('[data-fs=x]')) { F.closed = true; fsSave(); el.remove(); return; }
        if (e.target.closest('header')) { F.min = !F.min; fsSave(); el.classList.toggle('min', F.min); }
      });
    }
    el.classList.toggle('min', F.min);
    el.innerHTML = `<header title="Replier / déplier">🚀 Premiers pas <b>${n}/${ITEMS.length}</b><button data-fs="x" title="Fermer" aria-label="Fermer">×</button></header>
      <div class="fs-bar"><span style="width:${n / ITEMS.length * 100}%"></span></div>
      <ul>${ITEMS.map(it => `<li class="${isOk(it) ? 'ok' : ''}"><a href="${it.h}"><i>${isOk(it) ? '✓' : ''}</i>${esc(it.t)}</a></li>`).join('')}</ul>`;
    if (n === ITEMS.length) setTimeout(() => { const e = document.getElementById('kf-fs'); if (e && ITEMS.every(isOk)) { e.querySelector('header').firstChild.textContent = '🎉 Bien joué, tout est fait '; setTimeout(() => { F.closed = true; fsSave(); e.remove(); }, 5000); } }, 300);
  }
  function mark(id) { if (!F.seen[id]) { F.seen[id] = Date.now(); fsSave(); } firstSteps(); }
  function onHash() {
    if (els) return; // pendant le tuto, rien ne compte
    const h = location.hash.slice(1);
    if (h === 'meteo' || h === 'avion' || h === 'bilan') setTimeout(() => mark(h), 1500);
    else firstSteps();
  }

  // ---------- bouton dans l'en-tête ----------
  function button() {
    const ta = document.querySelector('.top-actions');
    if (!ta || document.getElementById('btn-tour')) return;
    const b = document.createElement('button'); b.className = 'btn ghost'; b.id = 'btn-tour'; b.title = 'Tutoriel : visite guidée du site';
    b.innerHTML = '🎓<span class="hide-s"> Tuto</span>';
    b.addEventListener('click', start);
    ta.insertBefore(b, ta.querySelector('#btn-navs') || ta.firstChild);
  }

  function init() {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    button();
    window.addEventListener('hashchange', onHash);
    document.addEventListener('kf:route', () => firstSteps());
    document.addEventListener('click', e => { if (e.target.closest('[data-ln]')) mark('log'); });
    let done = false; try { done = localStorage.getItem(DONE) === '1'; } catch (e) { /* */ }
    const h = location.hash;
    // première visite : on lance le tuto, sauf si on arrive par un lien de partage ou un lien profond
    // (on attend que l'avertissement de première visite soit fermé)
    if (!done && (h === '' || h === '#' || h === '#carte')) {
      const wait = () => { const m = document.getElementById('modal'); if ((m && !m.hidden) || document.body.classList.contains('kfv-on')) setTimeout(wait, 600); else start(); };
      setTimeout(wait, 1300);
    }
    else setTimeout(firstSteps, 1300);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.KFTOUR = { start, steps: STEPS.length };
})();
