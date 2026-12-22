/* KeyFlight Prep — fiche ACCM « Calcul d'emport carburant », remplie automatiquement.
   Délestage (départ + navigation sans vent + arrivée) + réserve de route (effet du vent réel)
   + plan de diversion + réserve réglementaire (30 min jour / 45 min nuit) + marge (minimum 15 min).
   Sources de la fiche : Règlement UE 965/2012, NCO.OP.125, NCO.OP.185, SERA. Règle club : 45 min à l'atterrissage. */
'use strict';
(function () {
  const num = (v, d) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : d; };
  const mm = m => { if (m > 0 && m < 0.5) return '< 1 min'; m = Math.round(m); return m >= 60 ? Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') : m + ' min'; };
  const L1 = l => (Math.round(l * 10) / 10).toLocaleString('fr-FR') + ' L';
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function compute() {
    const A = window.KFAPP, S = A.S, F = S.fuel || {}, a = A.ac();
    const conso = num(F.conso, 25), taxi = num(F.taxi, 7), integ = num(F.integ, 7);
    const pts = S.pts || [], nav = pts.length > 1;
    const p = A.params();
    const withWind = nav ? KF.computeLog(pts, p).totT : 0;
    const still = nav ? KF.computeLog(pts, Object.assign({}, p, { legWinds: null, wspd: 0, wdir: 0 })).totT : 0;
    const stops = nav ? KF.stopsExtra(pts, integ, taxi).min : 0;
    const dep = taxi, arr = nav ? integ : 0;
    const deles = dep + (Number.isFinite(still) ? still : 0) + stops + arr;
    const windDelta = (Number.isFinite(withWind) ? withWind : 0) - (Number.isFinite(still) ? still : 0);
    const route = Math.max(0, windDelta);
    const div = num(F.alt, 10);
    const resv = num(F.res, 30);
    const margeSaisie = num(F.extra, 0), marge = Math.max(15, margeSaisie);
    const tot = deles + route + div + resv + marge;
    const need = tot * conso / 60;
    const fuelL = Math.min(num(S.fuelL, 0), a.fuel.capacity);
    // carburant restant à l'atterrissage à destination (vent réel), règle club 45 min
    const ldL = fuelL - (dep + (Number.isFinite(withWind) ? withWind : 0) + stops + arr) * conso / 60;
    const ldMin = ldL / conso * 60;
    let appNeed = NaN; try { appNeed = A.mbState().fp.need; } catch (e) { /* */ }
    return { appNeed, a, conso, nav, dep, still, stops, arr, deles, windDelta, route, div, resv, night: resv >= 45, margeSaisie, marge, tot, need, fuelL, ldL, ldMin };
  }

  function render() {
    const host = document.getElementById('fuel-gauge'); if (!host || !window.KFAPP) return;
    let box = document.getElementById('accm-fiche');
    if (!box) {
      box = document.createElement('details'); box.id = 'accm-fiche'; box.className = 'accm';
      try { box.open = localStorage.getItem('kf.accm') !== '0'; } catch (e) { box.open = true; }
      box.addEventListener('toggle', () => { try { localStorage.setItem('kf.accm', box.open ? '1' : '0'); } catch (e) {} });
      host.parentNode.insertBefore(box, host.nextSibling);
    }
    let c; try { c = compute(); } catch (e) { return; }
    const row = (t, sub, m, extra) => `<div class="ac-row"><div class="ac-lbl"><b>${t}</b><small>${sub}</small></div><i class="ac-arr"></i>
      <div class="ac-val"><b>${mm(m)}</b><span>${L1(m * c.conso / 60)}</span>${extra ? `<small>${extra}</small>` : ''}</div></div>`;
    const okNeed = c.fuelL >= c.need - 0.05, ok45 = c.ldMin >= 45 - 0.05;
    const dDetail = c.nav ? `départ ${mm(c.dep)} · nav ${mm(c.still)}${c.stops ? ' · escales ' + mm(c.stops) : ''} · arrivée ${mm(c.arr)}` : 'aucune route tracée';
    const rDetail = !c.nav ? '' : c.windDelta > 0.5 ? 'vent de face sur la route' : c.windDelta < -0.5 ? 'vent favorable (' + mm(-c.windDelta) + ' gagnées, non déduites)' : 'vent nul ou météo non chargée';
    const html = `<summary>Fiche ACCM : calcul d'emport carburant</summary>
      <div class="ac-head"><div><small>Avion</small><b>${esc(c.a.id)} · ${esc(c.a.type)}</b></div><div><small>Consommation horaire</small><b>${c.conso} L/h</b></div></div>
      <div class="ac-body">
        <div class="ac-rows">
          ${row('Délestage', 'Procédures de départ, navigation, procédures arrivée', c.deles, dDetail)}
          ${row('Réserve de route', 'Prise en compte du vent réel', c.route, rDetail)}
          ${row('Plan de diversion', 'Terrain de dégagement', c.div, 'champ « Dégagement »')}
          ${row('Réserve réglementaire', '30 min de jour · 45 min de nuit', c.resv, c.resv >= 45 ? 'règle du club : 45 min (plus strict que les 30 min légales de jour)' : c.resv >= 30 ? 'minimum légal de jour' : 'inférieure au minimum légal')}
          ${row('Marge', 'Météo, attente · minimum 15 min', c.marge, 'champ « Marge » du bilan')}
        </div>
        <div class="ac-side">
          <div class="ac-tot"><small>Total</small><b>${mm(c.tot)}</b></div>
          <i class="ac-down"></i>
          <div class="ac-res ${okNeed ? 'ok' : 'ko'}"><small>Conso ${c.conso} L/h =</small><b>${L1(c.need)}</b><small>litres minimum</small></div>
          <div class="ac-chk ${okNeed ? 'ok' : 'ko'}">${okNeed ? '✓ ' + L1(c.fuelL) + ' embarqués' : '✗ ' + L1(c.fuelL) + ' embarqués, manque ' + L1(c.need - c.fuelL)}</div>
        </div>
      </div>
      ${Number.isFinite(c.appNeed) ? `<div class="ac-same ${Math.abs(c.appNeed - c.need) < 0.15 ? 'ok' : 'ko'}">${Math.abs(c.appNeed - c.need) < 0.15 ? '✓ Même total que le tableau du bilan carburant' : 'Écart avec le tableau : ' + L1(c.need - c.appNeed)}</div>` : ''}
      <div class="ac-club ${ok45 ? 'ok' : 'ko'}">${c.nav
        ? (ok45 ? '✓' : '✗') + ` À l'atterrissage à destination : ${L1(Math.max(0, c.ldL))}, soit ${mm(Math.max(0, c.ldMin))} de vol (club : 45 min minimum)`
        : 'Trace une route pour vérifier les 45 min à l’atterrissage (règle club)'}</div>
      <p class="ac-note">Le pilote vérifie à intervalles réguliers que le carburant utilisable reste supérieur à ce qu'il faut pour poursuivre le vol, diversion comprise. Sources : Règlement UE 965/2012, NCO.OP.125, NCO.OP.185, SERA.</p>`;
    const keep = box.open; box.innerHTML = html; box.open = keep;
  }

  const CSS = `
.accm { margin-top: 14px; border: 1px solid var(--line); border-radius: 14px; padding: 10px 14px 12px; background: var(--surf); }
.accm > summary { font: 700 15px var(--cond); cursor: pointer; padding: 2px 0; }
.accm .ac-head { display: flex; gap: 24px; flex-wrap: wrap; margin: 10px 0 12px; }
.accm .ac-head small, .accm .ac-tot small, .accm .ac-res small { display: block; font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; }
.accm .ac-head b { font: 700 14px var(--mono); }
.accm .ac-body { display: grid; grid-template-columns: minmax(0, 1fr) 190px; gap: 0 18px; align-items: center; }
.accm .ac-rows { display: grid; gap: 8px; position: relative; padding-right: 18px; border-right: 2px solid var(--line); }
.accm .ac-row { display: grid; grid-template-columns: minmax(0, 1.15fr) 22px minmax(0, 1fr); align-items: center; }
.accm .ac-lbl { background: color-mix(in srgb, var(--info) 12%, var(--surf2)); border: 1.5px solid var(--line); border-radius: 10px; padding: 7px 10px; text-align: center; }
.accm .ac-lbl b { display: block; font: 700 13px var(--cond); } .accm .ac-lbl small { font-size: 11px; color: var(--muted); line-height: 1.25; display: block; }
.accm .ac-arr { height: 2px; background: var(--muted); position: relative; margin: 0 2px; }
.accm .ac-arr::after { content: ''; position: absolute; right: -2px; top: -4px; border: 5px solid transparent; border-left: 7px solid var(--muted); border-right: 0; }
.accm .ac-val { border: 1.5px solid var(--line); border-radius: 10px; padding: 6px 10px; text-align: center; background: var(--surf); }
.accm .ac-val b { font: 700 15px var(--mono); } .accm .ac-val span { font: 700 13px var(--mono); color: var(--info); margin-left: 8px; }
.accm .ac-val small { display: block; font-size: 10.5px; color: var(--muted); line-height: 1.25; margin-top: 2px; }
.accm .ac-side { display: flex; flex-direction: column; align-items: stretch; gap: 0; position: relative; }
.accm .ac-side::before { content: ''; position: absolute; left: -18px; top: 50%; width: 16px; height: 2px; background: var(--line); }
.accm .ac-tot, .accm .ac-res { border: 1.5px solid var(--line); border-radius: 10px; padding: 8px 10px; text-align: center; background: var(--surf); }
.accm .ac-tot b { font: 700 18px var(--mono); }
.accm .ac-down { width: 2px; height: 16px; background: var(--muted); margin: 0 auto; position: relative; }
.accm .ac-down::after { content: ''; position: absolute; left: -4px; bottom: -3px; border: 5px solid transparent; border-top: 7px solid var(--muted); border-bottom: 0; }
.accm .ac-res b { display: block; font: 700 22px var(--mono); margin: 2px 0; }
.accm .ac-res.ok { border-color: var(--go); } .accm .ac-res.ko { border-color: var(--nogo); }
.accm .ac-chk { font-size: 12px; font-weight: 700; text-align: center; margin-top: 6px; }
.accm .ok.ac-chk, .accm .ac-club.ok { color: var(--go); } .accm .ko.ac-chk, .accm .ac-club.ko { color: var(--nogo); }
.accm .ac-same { margin-top: 12px; font-size: 12px; font-weight: 700; text-align: center; } .accm .ac-same.ok { color: var(--go); } .accm .ac-same.ko { color: var(--warn); }
.accm .ac-club { margin-top: 6px; font-weight: 700; font-size: 13px; text-align: center; }
.accm .ac-note { margin: 8px 0 0; font-size: 11.5px; color: var(--muted); text-align: center; }
@media (max-width: 640px) {
  .accm .ac-body { grid-template-columns: 1fr; gap: 12px; }
  .accm .ac-rows { border-right: 0; padding-right: 0; }
  .accm .ac-side::before { display: none; }
  .accm .ac-row { grid-template-columns: minmax(0, 1fr) 16px minmax(0, 1fr); }
}`;

  // Marge minimum 15 min (fiche ACCM) appliquée au champ « Marge » du bilan : un seul calcul partout
  function margeMin() {
    const A = window.KFAPP, inp = document.getElementById('f-extra'); if (!A || !inp) return;
    inp.placeholder = '15'; inp.min = '15';
    if (!inp.dataset.accm) { inp.dataset.accm = '1'; inp.addEventListener('change', () => margeFix(true)); }
    margeFix(false);
  }
  function margeFix(tell) {
    const A = window.KFAPP, inp = document.getElementById('f-extra'); if (!A || !inp) return;
    if (num(A.S.fuel.extra, 0) >= 15) return;
    inp.value = '15'; inp.dispatchEvent(new Event('input', { bubbles: true }));
    if (tell) try { A.toast('Marge portée à 15 min, le minimum de la fiche ACCM'); } catch (e) { /* */ }
  }

  function init() {
    const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
    let n = 0;
    const t = setInterval(() => {
      const g = document.getElementById('fuel-gauge');
      if (g && window.KFAPP && typeof KF !== 'undefined') {
        clearInterval(t);
        new MutationObserver(render).observe(g, { childList: true });
        margeMin(); render();
        window.addEventListener('hashchange', () => setTimeout(margeMin, 50));
      } else if (++n > 80) clearInterval(t);
    }, 250);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
