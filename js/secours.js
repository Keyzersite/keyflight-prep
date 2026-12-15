/* KeyFlight Prep — terrains les plus proches et écran urgence (mode vol).
   « Plus proche » : les terrains autour de toi avec cap, distance, temps, fréquences, pistes et la portée en
   plané (finesse 8,2 du HR200, volets rentrés à 73 kt). « Urgence » : transpondeur, message de détresse
   prérempli avec ta position, et la procédure du manuel de vol HR200/120B (section 3). */
'use strict';
(function () {
  const A = () => window.KFAPP;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v, d) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : d; };
  const d3 = v => String(Math.round(((v % 360) + 360) % 360) || 360).padStart(3, '0');
  const f1 = v => (Math.round(v * 10) / 10).toLocaleString('fr-FR');
  const FINESSE = 8.2, GLIDE_KT = 73;
  const clean = n => String(n || '').replace(/\s+(airfield|airport|aerodrome|aérodrome|airbase|air base)$/i, '').replace(/-/g, '‑');
  const CARD = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];
  const card = b => CARD[Math.round((((b % 360) + 360) % 360) / 45) % 8];
  const au = c => (c === 'est' || c === 'ouest' ? 'à l’' : 'au ') + c;

  // position : GPS du mode vol, sinon centre de la carte
  function here() {
    const f = window.KFV && KFV.on ? KFV.fix : null;
    if (f) return { lat: f.lat, lon: f.lon, alt: f.alt, gs: f.spd, hdg: f.hdg, gps: true };
    const c = A().map.getCenter();
    return { lat: c.lat, lon: c.lng, alt: null, gs: null, hdg: null, gps: false };
  }
  function nearby(p, n) {
    const app = A(), dm = KF.declination(p.lat, p.lon, new Date());
    const tas = num(app.params().tas, 100);
    return app.AD.list.map(a => {
      const lg = KF.leg(p, { lat: a.la, lon: a.lo });
      const rw = (a.r || []).filter(r => r.L > 0).sort((x, y) => y.L - x.L)[0];
      const h = p.alt !== null ? p.alt - (a.e || 0) : null;
      const reach = h !== null ? h * FINESSE / 6076 : null;
      return { a, dist: lg.dist, cap: lg.rv - dm, ete: lg.dist / (p.gs > 40 ? p.gs : tas) * 60, rw, reach };
    }).sort((x, y) => x.dist - y.dist).slice(0, n);
  }
  const SURF = { ASP: 'dur', CON: 'dur', UNPAVED: 'herbe', GRASS: 'herbe', GRS: 'herbe', TURF: 'herbe', UNK: '' };
  function row(o, compact) {
    const a = o.a, glide = o.reach === null ? '' : o.dist <= o.reach * 0.8 ? `<span class="ks-ok">✓ en plané (portée ~${f1(o.reach)} NM)</span>` : `<span class="ks-ko">✗ hors plané (portée ~${f1(o.reach)} NM)</span>`;
    const fq = (a.f || []).map(x => `${esc(x.t)} <b>${esc(x.f)}</b>`).join(' · ');
    const rw = o.rw ? `piste ${esc(o.rw.le)}/${esc(o.rw.he)} · ${o.rw.L} m${SURF[o.rw.s] ? ' ' + SURF[o.rw.s] : ''}` : 'pistes non renseignées';
    return `<div class="ks-ad">
      <div class="ks-h"><b>${esc(a.i)}</b> ${esc(clean(a.n))}<button class="btn primary" data-direct="${esc(a.i)}">➜ Direct</button></div>
      <div class="ks-n"><span><small>Cap</small><b>${d3(o.cap)}°</b></span><span><small>Distance</small><b>${f1(o.dist)} NM</b></span><span><small>Temps</small><b>${Math.max(1, Math.round(o.ete))} min</b></span></div>
      ${compact ? '' : `<div class="ks-i">${rw} · altitude ${a.e} ft</div>`}
      <div class="ks-i">${fq || 'pas de fréquence publiée : auto-information'}</div>
      ${glide ? `<div class="ks-i">${glide}</div>` : ''}
      ${compact ? '' : `<div class="ks-i"><button class="btn ghost sm" data-vac="${esc(a.i)}">📄 VAC</button></div>`}
    </div>`;
  }
  function onAct(e, close) {
    const d = e.target.closest('[data-direct]'), v = e.target.closest('[data-vac]');
    if (d) {
      const a = A().AD.byId[d.dataset.direct];
      if (window.KFV && KFV.on && KFV.setDirect) { KFV.setDirect(a); A().toast(`➜ Direct ${a.i} : suis le cap affiché en haut. « Plus proche » puis « Reprendre la route » pour revenir.`); }
      else { A().map.setView([a.la, a.lo], 12); A().toast(`${a.i} centré sur la carte (le direct se suit en mode vol).`); }
      close(); return true;
    }
    if (v && window.KFVAC) { KFVAC.viewer(v.dataset.vac); return true; }
    return false;
  }

  // ---------- panneau « Plus proche » ----------
  function nearest() {
    shut();
    const p = here(), list = nearby(p, 5), el = document.createElement('div'); el.id = 'ks'; el.className = 'ks-ov';
    const dir = window.KFV && KFV.direct;
    el.innerHTML = `<div class="ks-box"><header><h3>🛬 Terrains les plus proches</h3><button class="btn ghost icon" data-x aria-label="Fermer">✕</button></header>
      ${p.gps ? '' : '<p class="ks-warn">Pas de position GPS : distances depuis le centre de la carte.</p>'}
      ${dir ? `<button class="btn" data-back>↩ Reprendre la route (direct ${esc(dir.i)} en cours)</button>` : ''}
      ${list.map(o => row(o)).join('')}
      <p class="muted small">Cap magnétique sans correction de vent. Portée en plané sans vent : hauteur × ${String(FINESSE).replace('.', ',')} à ${GLIDE_KT} kt volets rentrés (manuel HR200), comptée avec 20 % de marge. Vérifie la VAC et l’état du terrain.</p></div>`;
    document.body.appendChild(el);
    el.addEventListener('click', e => {
      if (e.target === el || e.target.closest('[data-x]')) return shut();
      if (e.target.closest('[data-back]')) { KFV.setDirect(null); A().toast('Retour à la route'); return shut(); }
      onAct(e, shut);
    });
  }

  // ---------- écran urgence ----------
  const SIT = {
    moteur: { t: 'Panne moteur', sq: '7700', call: 'MAYDAY', nat: 'panne moteur', int: 'atterrissage forcé', steps: [
      ['Vitesse de meilleure finesse', '73 kt (135 km/h), volets rentrés'], ['Choisir un terrain', 'face au vent, sans obstacle'], ['Pompe électrique', 'marche'], ['Mixture', 'plein riche (poussée)'], ['Manette des gaz', '1/4 de la course en avant'], ['Contact magnétos', 'L + R (« Both »)'], ['Hélice calée', 'actionner le démarreur'],
      ['— Pas de redémarrage : atterrissage forcé —', ''], ['Ceintures et harnais', 'serrés'], ['Pompe électrique', 'arrêt'], ['Mixture', 'étouffoir (tirée à fond)'], ['Manette des gaz', 'plein réduit (tirée)'], ['Contact magnétos', 'coupé'], ['Robinet coupe-feu essence', 'tiré'], ['Excitation alternateur', 'coupée'],
      ['— En finale —', ''], ['Volets', 'tout sortis'], ['Interrupteur batterie', 'coupé'], ['Verrière', 'déverrouillée']] },
    feu: { t: 'Feu moteur', sq: '7700', call: 'MAYDAY', nat: 'feu moteur', int: 'atterrissage forcé', steps: [
      ['Robinet coupe-feu essence', 'tiré'], ['Manette des gaz', 'plein gaz jusqu’à l’arrêt du moteur'], ['Mixture', 'étouffoir (tirée à fond)'], ['Pompe électrique', 'arrêt'], ['Excitation alternateur', 'coupée'], ['Chauffage cabine et ventilation', 'coupés'], ['Vitesse', '86 kt (160 km/h)'], ['Atterrissage', 'en campagne, moteur en panne'], ['Remise en route', 'NE PAS essayer']] },
    elec: { t: 'Feu électrique / fumée', sq: '7700', call: 'MAYDAY', nat: 'feu à bord, fumée en cabine', int: 'atterrissage dès que possible', steps: [
      ['Ventilation cabine', 'réduire'], ['Excitation alternateur', 'coupée'], ['Interrupteur batterie', 'coupé'], ['Disjoncteur batterie', 'tiré'], ['Disjoncteur alternateur', 'tiré'], ['Fumées', 'ouvrir à fond la ventilation une fois le feu éteint'], ['Feu persistant', 'atterrir rapidement']] },
    alt: { t: 'Panne alternateur', sq: '7700', call: 'PAN PAN', nat: 'panne alternateur', int: 'déroutement', steps: [
      ['Voyant ambre allumé', 'couper puis réenclencher l’excitation alternateur'], ['— Si la panne persiste —', ''], ['Excitation alternateur', 'coupée'], ['Équipements électriques non indispensables', 'coupés'], ['Atterrissage', 'dès que possible'], ['Moteur', 'continue de tourner normalement (magnétos)']] },
    givrage: { t: 'Givrage carburateur', sq: '', call: '', nat: '', int: '', steps: [
      ['Réchauffage carburateur', 'chaud (tiré)'], ['Puissance', 'augmenter'], ['Mixture', 'régler pour un fonctionnement régulier'], ['Zone givrante', 'demi-tour ou changer d’altitude'], ['Si ça persiste', 'se poser sur le terrain le plus proche']] },
    radio: { t: 'Panne radio', sq: '7600', call: '', nat: 'panne radio', int: '', steps: [
      ['Transpondeur', '7600'], ['Vérifier', 'casque, volume, squelch, alternat, fréquence'], ['Essayer', 'la fréquence précédente, puis 121,5'], ['Émettre en l’air', '« en aveugle » : position et intentions (le micro marche peut-être)'], ['Rester VMC', 'poursuivre en VFR'], ['Atterrir', 'au terrain approprié le plus proche'], ['À l’arrivée', 'intégration selon la VAC, surveiller les signaux lumineux de la tour']] },
    perdu: { t: 'Perdu / égaré', sq: '', call: 'PAN PAN', nat: 'égaré', int: 'demande d’assistance', steps: [
      ['Garder', 'un cap constant et une altitude sûre'], ['Monter', 'si possible : meilleure portée radio et vue'], ['Appeler', 'le SIV (Paris Info…) ou 121,5 : PAN PAN, « égaré »'], ['Transpondeur', 'celui demandé, 7700 en dernier recours'], ['Repères', 'autoroutes, voies ferrées, fleuves, villes'], ['Carburant', 'surveiller l’autonomie, se poser avant la réserve']] },
    meteo: { t: 'Météo qui se dégrade', sq: '', call: 'PAN PAN', nat: 'conditions météo dégradées', int: 'déroutement', steps: [
      ['Demi-tour', 'tant que c’est possible, vers le beau temps'], ['Ne pas entrer', 'dans les nuages'], ['Dérouter', 'vers le terrain le plus proche dégagé'], ['Prévenir', 'le SIV, PAN PAN si besoin'], ['Atterrissage de précaution', 'si nécessaire, voir procédure']] },
    malaise: { t: 'Malaise / blessé', sq: '7700', call: 'MAYDAY', nat: 'malaise à bord', int: 'atterrissage dès que possible', steps: [
      ['Piloter d’abord', 'stabiliser l’avion'], ['Dérouter', 'vers le terrain le plus proche'], ['Demander', 'une assistance médicale à l’arrivée']] }
  };
  let sit = 'moteur', student = true;
  function persons() {
    try { const app = A(), ac = app.ac(); return ac.stations.filter(s => /pilot|pax|rear/.test(s.id) && num(app.S.load[s.id], 0) > 0).length || 1; } catch (e) { return 1; }
  }
  function message(p, near) {
    const S = SIT[sit], app = A(), id = (app.ac().id || 'F-GMXK');
    if (!S.call && sit !== 'radio') return '';
    const n = near[0], from = n ? KF.leg({ lat: n.a.la, lon: n.a.lo }, p) : null;
    const pos = !n ? 'position inconnue' : from.dist < 1.5 ? `à la verticale de ${clean(n.a.n)}` : `${Math.round(from.dist)} NM ${au(card(from.rv))} de ${clean(n.a.n)}`;
    const alt = p.alt !== null ? `${(Math.round(p.alt / 100) * 100).toLocaleString('fr-FR')} ft` : '___ ft';
    const cap = Number.isFinite(p.hdg) ? `cap ${d3(p.hdg - KF.declination(p.lat, p.lon, new Date()))}` : 'cap ___';
    const intent = S.int === 'déroutement' || S.int === 'atterrissage dès que possible' ? `${S.int} vers ${n ? n.a.i + ' ' + clean(n.a.n) : '___'}` : S.int;
    const pob = persons(), fuel = window.KFFUEL && KFFUEL.status();
    if (sit === 'radio') return `${id}, émission en aveugle, panne radio, ${pos}, ${alt}, ${cap}, je poursuis vers ${n ? clean(n.a.n) : '___'}, ${id}.`;
    return `${S.call} ${S.call} ${S.call}, [organisme], ${id}, Robin HR200, ${S.nat}, ${intent}, ${pos}, ${alt}, ${cap}, ${pob} personne${pob > 1 ? 's' : ''} à bord${student ? ', élève pilote' : ''}${fuel && S.call === 'PAN PAN' ? `, autonomie ${Math.max(0, Math.round(fuel.endurance))} minutes` : ''}.`;
  }
  function sos() {
    shut();
    const el = document.createElement('div'); el.id = 'ks'; el.className = 'ks-ov ks-sos';
    document.body.appendChild(el);
    const draw = () => {
      const p = here(), near = nearby(p, 3), S = SIT[sit], msg = message(p, near);
      el.innerHTML = `<div class="ks-box"><header><h3>🆘 Urgence</h3><button class="btn ghost icon" data-x aria-label="Fermer">✕</button></header>
        <div class="ks-sits">${Object.entries(SIT).map(([k, v]) => `<button class="${k === sit ? 'on' : ''}" data-s="${k}">${esc(v.t)}</button>`).join('')}</div>
        <div class="ks-codes">${S.sq ? `<div><small>Transpondeur</small><b>${S.sq}</b></div>` : ''}<div><small>Fréquence de détresse</small><b>121,5</b></div>${S.call ? `<div><small>Appel</small><b class="ks-call">${S.call}</b></div>` : ''}</div>
        ${msg ? `<div class="ks-msg"><small>${sit === 'radio' ? 'Message en aveugle, 2 fois, sur la fréquence en cours' : 'Message à lire, sur la fréquence en cours (sinon 121,5)'}</small><p>${esc(msg).replace('[organisme]', '<i>[organisme]</i>')}</p>
          <label class="switch"><input type="checkbox" data-stu ${student ? 'checked' : ''}><span>Préciser « élève pilote »</span></label></div>` : ''}
        <h4>Procédure</h4><ol class="ks-steps">${S.steps.map(([a, b]) => b ? `<li><span>${esc(a)}</span><b>${esc(b)}</b></li>` : `<li class="ks-sep">${esc(a)}</li>`).join('')}</ol>
        <h4>Terrains les plus proches</h4>${near.map(o => row(o, true)).join('')}
        ${p.gps ? '' : '<p class="ks-warn">Pas de position GPS : distances depuis le centre de la carte.</p>'}
        <p class="muted small">Procédures reprises du manuel de vol HR200/120B (section 3, procédures d’urgence) et des règles de panne radio. Ton manuel, la check-list de l’avion et ton instructeur font foi.</p></div>`;
    };
    draw();
    el.addEventListener('click', e => {
      if (e.target === el || e.target.closest('[data-x]')) return shut();
      const s = e.target.closest('[data-s]'); if (s) { sit = s.dataset.s; draw(); return; }
      onAct(e, shut);
    });
    el.addEventListener('change', e => { if (e.target.dataset.stu !== undefined) { student = e.target.checked; draw(); } });
  }
  function shut() { const e = document.getElementById('ks'); if (e) e.remove(); }

  // boutons du mode vol : « Plus proche » remplace « Terrain proche », plus un bouton 🆘
  function hook() {
    const bot = document.querySelector('#kfv .kv-bot'); if (!bot) return;
    const d = bot.querySelector('[data-v=direct]'); if (d && d.textContent !== '🛬 Plus proche') d.textContent = '🛬 Plus proche';
    if (!bot.querySelector('[data-sos]')) {
      const b = document.createElement('button'); b.dataset.sos = '1'; b.className = 'ks-sosbtn'; b.textContent = '🆘'; b.title = 'Urgence';
      b.addEventListener('click', e => { e.stopPropagation(); sos(); });
      bot.insertBefore(b, bot.querySelector('[data-v=stop]'));
    }
  }

  const CSS = `
.ks-ov { position: fixed; inset: 0; z-index: 4950; background: rgb(8 10 14 / .62); display: grid; place-items: center; padding: 8px; }
.ks-box { width: min(560px, 100%); max-height: 97vh; overflow: auto; background: var(--surf); color: var(--ink); border-radius: 16px; padding: 14px; display: flex; flex-direction: column; gap: 10px; }
.ks-box header { display: flex; align-items: center; } .ks-box h3 { margin: 0; font: 700 22px var(--cond); } .ks-box header .btn { margin-left: auto; } .ks-box h4 { margin: 4px 0 0; }
.ks-ad { border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px; display: flex; flex-direction: column; gap: 5px; }
.ks-h { display: flex; align-items: center; gap: 8px; font-size: 15px; } .ks-h b { font: 700 18px var(--mono); color: var(--acc); } .ks-h .btn { margin-left: auto; min-height: 44px; }
.ks-n { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; } .ks-n span { background: var(--surf2); border-radius: 8px; padding: 4px 8px; display: flex; flex-direction: column; } .ks-n small { color: var(--muted); font-size: 11px; } .ks-n b { font: 700 20px var(--mono); }
.ks-i { font-size: 13.5px; color: var(--muted); } .ks-i b { color: var(--ink); font-family: var(--mono); }
.ks-ok { color: var(--go); font-weight: 700; } .ks-ko { color: var(--nogo); font-weight: 700; }
.ks-warn { margin: 0; padding: 8px 10px; border-radius: 8px; background: color-mix(in srgb, var(--warn) 22%, var(--surf2)); font-size: 13.5px; }
.ks-sos .ks-box { border: 3px solid #cc2b23; } .ks-sos h3 { color: #cc2b23; }
.ks-sits { display: flex; flex-wrap: wrap; gap: 6px; } .ks-sits button { min-height: 42px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--surf2); color: var(--ink); font: 600 14px inherit; cursor: pointer; } .ks-sits button.on { background: #cc2b23; border-color: #cc2b23; color: #fff; }
.ks-codes { display: flex; gap: 8px; flex-wrap: wrap; } .ks-codes div { flex: 1; min-width: 110px; background: #1d2330; color: #fff; border-radius: 10px; padding: 8px 12px; display: flex; flex-direction: column; } .ks-codes small { opacity: .75; } .ks-codes b { font: 700 32px var(--mono); letter-spacing: 1px; } .ks-codes .ks-call { font-size: 22px; color: #ff6b5f; }
.ks-msg { background: color-mix(in srgb, #cc2b23 12%, var(--surf2)); border-radius: 10px; padding: 10px 12px; } .ks-msg small { color: var(--muted); } .ks-msg p { margin: 6px 0; font-size: 17px; line-height: 1.45; font-weight: 600; } .ks-msg i { color: var(--muted); font-weight: 500; }
.ks-steps { margin: 0; padding: 0; list-style: none; counter-reset: s; display: flex; flex-direction: column; gap: 3px; }
.ks-steps li { display: flex; justify-content: space-between; gap: 10px; padding: 7px 10px; border-radius: 8px; background: var(--surf2); font-size: 15px; } .ks-steps li b { text-align: right; }
.ks-steps li.ks-sep { background: none; color: var(--muted); font-weight: 700; justify-content: center; font-size: 13px; }
.kv-bot .ks-sosbtn { background: #cc2b23 !important; }
@media print { .ks-ov { display: none !important; } }`;

  function init() {
    const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
    new MutationObserver(hook).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    const wrap = document.querySelector('.map-wrap'); if (wrap) new MutationObserver(hook).observe(wrap, { childList: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.KFSEC = { nearest, sos, nearby };
})();
