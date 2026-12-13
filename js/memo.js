/* KeyFlight Prep — onglet Mémo : rappels de cours, formules et petits calculateurs.
   Tout est rangé par thème, avec une recherche. Les calculateurs se préremplissent avec la nav en cours. */
'use strict';
(function () {
  const A = () => window.KFAPP;
  const R = Math.PI / 180;
  const n360 = v => ((Math.round(v) % 360) + 360) % 360 || 360;
  const d3 = v => String(n360(v)).padStart(3, '0');
  const f0 = v => Number.isFinite(v) ? Math.round(v).toLocaleString('fr-FR') : '—';
  const f1 = v => Number.isFinite(v) ? (Math.round(v * 10) / 10).toLocaleString('fr-FR') : '—';
  const f2 = v => Number.isFinite(v) ? (Math.round(v * 100) / 100).toLocaleString('fr-FR') : '—';
  const sgn = v => (v > 0 ? '+' : v < 0 ? '−' : '') + f1(Math.abs(v));
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const num = v => { const x = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(x) ? x : NaN; };


  const CSS = `
#memo { gap: 14px; }
.mm-top { position: sticky; top: 0; z-index: 6; background: var(--bg); margin: 0 calc(-1 * max(3vw, 14px)); padding: 6px max(3vw, 14px) 6px; box-shadow: 0 6px 10px -8px rgb(0 0 0 / .35); display: flex; flex-direction: column; gap: 8px; }
#mm-q { width: 100%; min-height: 46px; padding: 0 16px; border-radius: 999px; border: 1px solid var(--line); background: var(--surf); color: var(--ink); font: 500 16px inherit; }
#mm-q:focus { outline: 2px solid var(--acc); outline-offset: 1px; }
.mm-nav { position: static; padding-top: 0; }
.mm-sec { scroll-margin-top: 110px; display: flex; flex-direction: column; gap: 12px; }
.mm-sec > h2 { margin: 8px 0 0; font: 700 22px var(--cond); letter-spacing: .2px; }
.mm-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 430px), 1fr)); gap: 14px; align-items: start; }
.mm-card { scroll-margin-top: 110px; display: flex; flex-direction: column; gap: 10px; }
.mm-card.has-calc { grid-column: 1 / -1; }
.mm-card h3 { margin: 0; }
.mm-card p, .mm-card ol, .mm-card ul { margin: 0; line-height: 1.5; }
.mm-ol, .mm-ul { padding-left: 1.3em; display: flex; flex-direction: column; gap: 4px; }
.mm-f { font: 600 15px/1.7 var(--mono); padding: 10px 14px; border-radius: 10px; background: color-mix(in srgb, var(--acc) 9%, var(--surf2)); border-left: 4px solid var(--acc); overflow-x: auto; }
.mm-f i { font-style: normal; color: var(--acc); }
.mm-ex { padding: 9px 12px; border-radius: 10px; background: color-mix(in srgb, var(--info) 9%, var(--surf2)); font-size: 14px; line-height: 1.5; }
.mm-ex b:first-child { display: inline-block; margin-right: 6px; padding: 1px 8px; border-radius: 999px; background: var(--info); color: #fff; font-size: 11px; text-transform: uppercase; letter-spacing: .4px; }
.mm-w { padding: 9px 12px; border-radius: 10px; background: color-mix(in srgb, var(--warn) 12%, var(--surf2)); font-size: 14px; line-height: 1.5; }
.mm-tw { overflow-x: auto; margin: 0 -2px; }
.mm-t { width: 100%; }
.mm-t th, .mm-t td { text-align: left !important; vertical-align: top; white-space: normal !important; font-family: inherit !important; font-size: 14px !important; line-height: 1.45; padding: 8px 10px; }
.mm-t th { font: 600 13px inherit !important; color: var(--muted); }
.mm-t td:first-child { min-width: 7.5em; color: var(--ink); }
.mm-t td:first-child b { color: var(--acc); }
.mm-t.num th, .mm-t.num td { text-align: center !important; }
.mm-t.num th:first-child, .mm-t.num td:first-child { text-align: left !important; }
.mm-t.num td { font-family: var(--mono) !important; }
.mm-t.num td:first-child { font-family: inherit !important; }
.mm-t.grid thead { display: none; }
.mm-t.grid td { font-family: var(--mono) !important; min-width: 0; }
.mm-club { padding: 10px 12px; border-radius: 10px; border: 1px solid var(--acc); background: color-mix(in srgb, var(--acc) 10%, var(--surf2)); font-size: 15px; line-height: 1.5; }
.mm-go { align-self: flex-start; font-weight: 600; color: var(--acc); text-decoration: none; font-size: 14px; }
.mm-go:hover { text-decoration: underline; }
.mm-calc { border: 1px solid var(--line); border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 10px; background: var(--surf2); }
.mm-calc h4 { margin: 0; font: 700 13px inherit; text-transform: uppercase; letter-spacing: .6px; color: var(--muted); }
.mm-in { display: flex; flex-wrap: wrap; gap: 8px; }
.mm-in .fld input { width: 84px; }
.mm-chk { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 6px; }
.mm-chk label { display: flex; gap: 8px; align-items: center; min-height: 40px; padding: 4px 10px; border-radius: 10px; background: var(--surf); font-size: 14px; cursor: pointer; }
.mm-chk input { width: 20px; height: 20px; accent-color: var(--acc); flex: none; }
.mm-chk em { margin-left: auto; font-style: normal; font-family: var(--mono); color: var(--muted); }
.mm-res { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; }
.mm-res > div { display: flex; flex-direction: column; padding: 8px 10px; border-radius: 10px; background: var(--surf); border: 1px solid var(--line); }
.mm-res.wide { grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); }
.mm-res small { font-size: 12px; color: var(--muted); }
.mm-res b { font: 700 22px var(--mono); }
.mm-res em { font-style: normal; font-size: 12px; color: var(--muted); }
.mm-res .hi { border-color: var(--acc); background: color-mix(in srgb, var(--acc) 8%, var(--surf)); }
.mm-res .hi b { color: var(--acc); }
.mm-res .bad { border-color: var(--nogo); background: color-mix(in srgb, var(--nogo) 10%, var(--surf)); }
.mm-res .bad b, .mm-bad { color: var(--nogo); }
.mm-conv { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 6px; }
.mm-conv div { display: flex; justify-content: space-between; gap: 8px; padding: 7px 10px; border-radius: 8px; background: var(--surf); font-size: 14px; }
.mm-conv span { color: var(--muted); }
.mm-conv b { font-family: var(--mono); }
.mm-alpha { display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 6px; }
.mm-alpha span { padding: 6px 10px; border-radius: 8px; background: var(--surf2); font-size: 14px; }
.mm-alpha b { display: inline-block; width: 1.4em; color: var(--acc); font-family: var(--mono); }
@media (max-width: 700px) {
  .tabs { grid-template-columns: repeat(8, minmax(0, 1fr)) !important; }
  .tab-lbl { font-size: 9.5px !important; }
  .mm-sec, .mm-card { scroll-margin-top: 130px; }
  .mm-in .fld input { width: 70px; }
  .mm-res b { font-size: 19px; }
}
@media print { #view-memo { display: none !important; } }
`;

  // ---------- contexte de la nav en cours (pour préremplir) ----------
  function ctx() {
    const c = { tas: 100, dm: 2, wd: 270, ws: 10, conso: 25, ac: null };
    try {
      const app = A(), p = app.params(), S = app.S;
      c.tas = p.tas || 100; c.conso = p.conso || 25; c.ac = app.ac();
      const lat = S.pts[0] ? S.pts[0].lat : 49.16, lon = S.pts[0] ? S.pts[0].lon : 2.31;
      c.dm = p.dmAt ? p.dmAt(lat, lon) : p.dm;
      if (p.wspd) { c.wd = p.wdir; c.ws = p.wspd; }
      if (S.pts.length > 1) {
        const lg = KF.computeLog(S.pts, p).legs[0];
        if (lg) { c.rm = lg.rm; c.dist = lg.dist; }
      }
      try { const st = app.mbState(); c.fuelL = st.fuelL; c.load = S.load; } catch (e) { /* */ }
    } catch (e) { /* app pas encore prête */ }
    return c;
  }

  // ---------- petits composants ----------
  const inp = (k, label, val, unit, step) => `<label class="fld"><span>${label}</span><input data-k="${k}" type="number" inputmode="decimal" step="${step || 'any'}" value="${val ?? ''}">${unit ? `<em>${unit}</em>` : ''}</label>`;
  const F = s => `<div class="mm-f">${s}</div>`;
  const EX = s => `<div class="mm-ex"><b>Exemple</b> ${s}</div>`;
  const W = s => `<div class="mm-w">⚠ ${s}</div>`;
  const T = (head, rows, cls) => `<div class="mm-tw"><table class="tbl mm-t${cls ? ' ' + cls : ''}"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const GO = (hash, label) => `<a class="mm-go" href="#${hash}">→ ${label}</a>`;

  // ---------- contenu ----------
  // Chaque fiche : id, titre, mots-clés de recherche, corps HTML, calculateur éventuel.
  const SECTIONS = [
    { id: 'prep', ico: '🗂', t: 'Méthode', cards: [
      { id: 'ordre', t: 'Préparer une nav : l’ordre', kw: 'preparation etapes ordre methode checklist dossier', b: () => `
        <ol class="mm-ol">
          <li><b>Météo</b> : TEMSI, WINTEM, METAR/TAF des terrains → je pars ou pas, quelle altitude, quel vent. ${GO('meteo', 'Météo')}</li>
          <li><b>NOTAM</b> et SUP AIP sur la route et les terrains (SOFIA). ${GO('notam', 'NOTAM')}</li>
          <li><b>Tracé</b> : points tournants faciles à voir, espaces aériens, hauteurs mini, altitudes. ${GO('carte', 'Carte')}</li>
          <li><b>Log</b> : Rm → Cm (vent), Tsv → Tc, heures estimées.</li>
          <li><b>Carburant</b> : bilan avec dégagement et réserve.</li>
          <li><b>Masse et centrage</b> au décollage et à l’atterrissage. ${GO('avion', 'Avion')}</li>
          <li><b>Performances</b> décollage et atterrissage, terrain de départ, d’arrivée et de dégagement. ${GO('perfs', 'Perfs')}</li>
          <li><b>Radio</b> : fréquences dans l’ordre, messages préparés. ${GO('bilan', 'Bilan')}</li>
          <li><b>VAC</b> des terrains (et du dégagement) : circuit, altitude, consignes, panne radio.</li>
          <li><b>Go / No go</b> honnête, puis impression du log. ${GO('dossier', 'Dossier')}</li>
        </ol>` },
      { id: 'docs', t: 'Documents à bord', kw: 'documents papiers bord cdn arc immatriculation assurance licence station carnet route manuel', b: () => `
        <ul class="mm-ul">
          <li>Manuel de vol (et check-lists)</li>
          <li>Certificat d’immatriculation · Certificat de navigabilité (CDN) · Certificat d’examen de navigabilité (ARC)</li>
          <li>Licence de station radio · Attestation d’assurance · Carnet de route de l’avion</li>
          <li>Cartes à jour, VAC des terrains prévus</li>
          <li>Équipage : licence + certificat médical. Élève : carnet de vol, médical, autorisation de vol solo signée par l’instructeur</li>
        </ul>
        ${W('La liste exacte dépend de ton avion et de ton club : demande-la à ton instructeur.')}` }
    ] },

    { id: 'nav', ico: '🧭', t: 'Navigation', cards: [
      { id: 'chaine', t: 'De la route vraie au cap compas', kw: 'route vraie magnetique cap compas declinaison deviation rv rm cm cc dm derive', b: () => `
        ${F('Rv <i>−Dm</i> → Rm <i>±X</i> → Cm <i>−d</i> → Cc')}
        ${T(['Terme', 'Ce que c’est', 'Où le trouver'], [
          ['<b>Rv</b> route vraie', 'Angle entre le nord géographique et ta trajectoire', 'Rapporteur sur la carte (méridien)'],
          ['<b>Dm</b> déclinaison', 'Écart nord vrai / nord magnétique. Est = positive', 'Carte (isogones), ou automatique ici'],
          ['<b>Rm</b> route magnétique', 'Rm = Rv − Dm', 'Ce que tu traces'],
          ['<b>X</b> dérive', 'Correction de vent', 'Calcul ci-dessous'],
          ['<b>Cm</b> cap magnétique', 'Cm = Rm + X (X positif si vent de droite)', 'Ce que tu affiches au conservateur de cap'],
          ['<b>d</b> déviation', 'Erreur propre au compas de l’avion', 'Carton de compensation à bord'],
          ['<b>Cc</b> cap compas', 'Cc = Cm − d', 'Ce que tu lis au compas']])}
        <p>Mémo : <b>« Est moins, Ouest plus »</b> pour passer du vrai au magnétique. Avec Dm = 2° E : Rv 100° → Rm 098°.</p>
        ${W('Le vent des METAR, TAF, WINTEM et TEMSI est donné par rapport au <b>nord vrai</b>. Celui de l’ATIS, de la tour et de l’AFIS est <b>magnétique</b>. Pour le log, ramène tout en magnétique : vent mag = vent vrai − Dm.')}` },
      { id: 'derive', t: 'Rm → Cm : la dérive (méthode mentale)', kw: 'derive cap magnetique vent triangle des vitesses xmax angle au vent sinus minutes pendule facteur de base', calc: 'tri', b: c => `
        <p>La dérive dépend de <b>trois choses</b> : la force du vent, sa direction par rapport à ta route, et ta vitesse propre (Vp = TAS).</p>
        ${F('Fb = 60 / Vp &nbsp;&nbsp;(min par NM)<br>Xmax = Vw × Fb &nbsp;&nbsp;(degrés)<br>α = direction du vent − Rm &nbsp;&nbsp;(angle au vent)<br>X = Xmax × sin α')}
        <p><b>Sinus de tête, méthode de la pendule</b> : α en degrés = des minutes sur une horloge.</p>
        ${T(['α', '10°', '20°', '30°', '40°', '45°', '50°', '60° et +'], [['sin ≈', '1/6', '1/3', '1/2', '2/3', '0,7', '5/6', '1']], 'num')}
        <p><b>Sens</b> : on corrige <b>du côté d’où vient le vent</b>. Vent de droite → Cm = Rm + X. Vent de gauche → Cm = Rm − X.</p>
        ${EX(`Vp 110 kt, Rm 290°, vent 250°/15 kt. Fb = 0,55 · Xmax = 15 × 0,55 ≈ 8° · α = 250 − 290 = −40° (vent de gauche) · X ≈ 8 × 2/3 ≈ 5° → <b>Cm = 285°</b>.`)}
        <div class="mm-calc" data-calc="tri"><h4>Calculateur</h4><div class="mm-in">
          ${inp('rm', 'Rm', c.rm != null ? n360(c.rm) : 290, '°')}${inp('vp', 'Vp (TAS)', Math.round(c.tas), 'kt')}${inp('wd', 'Vent de', Math.round(c.wd), '° mag')}${inp('ws', 'Force', Math.round(c.ws), 'kt')}${inp('d', 'Distance', c.dist ? f1(c.dist).replace(',', '.') : 25, 'NM')}
        </div><div class="mm-out"></div></div>` },
      { id: 'temps', t: 'Temps sans vent et temps corrigé', kw: 'temps sans vent corrige tsv tc vitesse sol vs gs vent effectif ve facteur de base', b: () => `
        ${F('Tsv = D × Fb = D × 60 / Vp<br>Ve = Vw × cos α &nbsp;&nbsp;(vent effectif : + de face, − arrière)<br>Vs = Vp − Ve<br>Tc = D × 60 / Vs')}
        <p><b>Tsv</b> : le temps si l’air était calme. Il sert à vérifier vite et à estimer le carburant mini. <b>Tc</b> : le temps avec le vent de la branche, celui qui sert pour les heures estimées.</p>
        <p>Cosinus de tête : <b>cos α = sin (90° − α)</b>. α 30° → 0,9 · 45° → 0,7 · 60° → 0,5 · 90° → 0 (plein travers : pas d’effet sur Vs, que de la dérive).</p>
        ${T(['Vp', '80 kt', '90 kt', '100 kt', '110 kt', '120 kt'], [['Fb (min/NM)', '0,75', '0,67', '0,6', '0,55', '0,5'], ['NM / min', '1,33', '1,5', '1,67', '1,83', '2']], 'num')}
        ${EX('D 26,8 NM, Vp 110 kt, vent 250°/15 kt, Rm 290° (α = 40°). Tsv = 26,8 × 0,55 ≈ 15 min. Ve = 15 × cos 40 ≈ 11,5 kt de face → Vs ≈ 98 kt → <b>Tc = 26,8 × 60 / 98 ≈ 16 min</b>.')}
        <p>Raccourci : <b>Tc ≈ Tsv × Vp / Vs</b>.</p>` },
      { id: 'recal', t: 'Règle du 1/60 et recalage', kw: 'regle 1 60 un soixante ecart recalage correction cap rejoindre route erreur', calc: 'r60', b: () => `
        ${F('Écart angulaire (°) = 60 × écart latéral (NM) / distance parcourue (NM)')}
        <p>1° d’erreur ≈ 1 NM d’écart après 60 NM. À 10 NM parcourus, 1 NM d’écart = 6° d’erreur.</p>
        <p><b>Pour rejoindre le point suivant</b> : corrige de l’écart angulaire (annule l’erreur) <b>+</b> l’angle de rejointe = 60 × écart / distance restante.</p>
        <p><b>Pour rejoindre la route</b> en autant de temps qu’il a fallu pour s’en écarter : corrige du <b>double</b> de l’écart angulaire, puis reprends Cm + écart une fois sur la route.</p>
        <div class="mm-calc" data-calc="r60"><h4>Calculateur</h4><div class="mm-in">
          ${inp('dp', 'Parcouru', 12, 'NM')}${inp('e', 'Écart latéral', 1.5, 'NM')}${inp('dr', 'Restant', 15, 'NM')}
        </div><div class="mm-out"></div></div>` },
      { id: 'carte', t: 'Mesurer sur la carte', kw: 'echelle carte distance 500000 250000 doigt cm km nm', b: c => `
        ${T(['Échelle', '1 cm =', '1 NM ='], [['1/500 000', '5 km ≈ 2,7 NM', '3,7 mm'], ['1/250 000', '2,5 km ≈ 1,35 NM', '7,4 mm']], 'num')}
        <p><b>Doigts</b> (1/500 000) : 1 doigt ≈ 5 NM. À ${Math.round(c.tas)} kt, 5 NM = ${f1(5 * 60 / c.tas)} min.</p>
        <p>Mesure toujours la route sur un <b>méridien</b> au milieu de la branche (la convergence change l’angle aux bouts sur les longues branches).</p>` },
      { id: 'desc', t: 'Descente et montée', kw: 'descente montee vario taux pente 3 degres debut de descente top of descent distance temps', calc: 'desc', b: () => `
        ${F('Temps = ΔH / Vz<br>Distance = Vs × temps / 60<br>Pente 3° : Vz ≈ 5 × Vs (ft/min) · distance ≈ ΔH / 300 (NM)')}
        ${EX('De 3 500 ft à 1 500 ft (tour de piste) à 500 ft/min : 4 min. À 100 kt sol : 6,7 NM avant le point. Commence la descente ~7 NM avant.')}
        <div class="mm-calc" data-calc="desc"><h4>Calculateur</h4><div class="mm-in">
          ${inp('h1', 'De', 3500, 'ft')}${inp('h2', 'À', 1500, 'ft')}${inp('vs', 'Vitesse sol', 100, 'kt')}${inp('vz', 'Vario', 500, 'ft/min')}
        </div><div class="mm-out"></div></div>` },
      { id: 'derout', t: 'Déroutement en vol', kw: 'deroutement degagement changement de route en vol estime cap doigts', b: () => `
        <ol class="mm-ol">
          <li><b>Position / top</b> chrono au point de départ du déroutement.</li>
          <li><b>Cap approximatif</b> tout de suite (règle sur le genou, rose sur la carte), recalage gyro.</li>
          <li><b>Distance</b> aux doigts → temps → <b>estimée</b>.</li>
          <li><b>Altitude</b> : météo, zones, relief.</li>
          <li>Affine : cap exact, estimée, <b>radio</b> (SIV / terrain), radio nav.</li>
          <li><b>Carburant</b> : bilan avec le nouveau temps.</li>
          <li><b>VAC</b> du terrain de déroutement.</li>
        </ol>` },
      { id: 'heure', t: 'Heures : UTC, estimées', kw: 'utc heure locale ete hiver estimee eta heure de passage', b: () => `
        ${T(['Période', 'UTC ='], [['Heure d’hiver (fin oct. → fin mars)', 'heure locale − 1 h'], ['Heure d’été', 'heure locale − 2 h']])}
        <p>Heure estimée au point = heure de départ (top décollage) + somme des Tc. En vol, recale chaque estimée avec l’heure réelle du point précédent.</p>
        <p><b>VFR de jour</b> en France : de 30 min avant le lever à 30 min après le coucher du soleil.</p>` }
    ] },

    { id: 'alti', ico: '📏', t: 'Altitudes et altimétrie', cards: [
      { id: 'calages', t: 'QNH, QFE, 1013', kw: 'qnh qfe 1013 calage altimetre altitude hauteur niveau transition', b: () => `
        ${T(['Calage', 'L’altimètre indique', 'Quand'], [['<b>QNH</b>', 'Altitude (au-dessus de la mer)', 'En dessous de l’altitude de transition : cas normal en VFR'], ['<b>QFE</b>', 'Hauteur au-dessus du terrain', 'Peu utilisé, parfois au tour de piste'], ['<b>1013</b>', 'Niveau de vol (FL)', 'Au-dessus de l’altitude de transition']])}
        ${F('1 hPa ≈ 28 ft')}
        <p>Altitude de transition : souvent <b>5 000 ft</b> en France, plus haut en montagne : vérifie sur la carte et la VAC.</p>
        ${W('<b>« Du chaud vers le froid, du haut vers le bas : attention en bas. »</b> Vers une pression plus basse ou un air plus froid, l’altimètre surestime : tu es plus bas qu’il ne le dit. Recale le QNH régional en route (SIV).')}` },
      { id: 'zd', t: 'Altitude pression et altitude densité', kw: 'altitude pression densite zp zd temperature isa standard performances chaleur', calc: 'zd', b: () => `
        ${F('Zp = altitude terrain + (1013 − QNH) × 28<br>T standard = 15 − 2 × Zp / 1000 &nbsp;(°C)<br>Zd ≈ Zp + 120 × (T − T standard)')}
        <p>Plus il fait chaud et haut, plus l’air est léger : l’avion « se croit » plus haut, le moteur et l’hélice portent moins → <b>décollage plus long, montée plus faible</b>.</p>
        <div class="mm-calc" data-calc="zd"><h4>Calculateur</h4><div class="mm-in">
          ${inp('el', 'Altitude terrain', 220, 'ft')}${inp('q', 'QNH', 1013, 'hPa')}${inp('t', 'Température', 25, '°C')}
        </div><div class="mm-out"></div></div>` },
      { id: 'semi', t: 'Niveaux de croisière VFR (semi-circulaire)', kw: 'semi circulaire niveaux croisiere pair impair 3000 ft est ouest altitude de vol', b: () => `
        <p>Obligatoire <b>au-dessus de 3 000 ft AMSL ou 1 000 ft sol</b> (le plus haut des deux).</p>
        ${T(['Route magnétique', 'Altitude ou niveau'], [['000° à 179°', 'Impair + 500 : 3 500 · 5 500 · FL75 · FL95…'], ['180° à 359°', 'Pair + 500 : 4 500 · 6 500 · FL85 · FL105…']])}
        <p>Mémo : <b>« Est impair »</b>.</p>` },
      { id: 'mini', t: 'Hauteurs minimales de survol', kw: 'hauteur minimale survol 500 ft 1000 ft agglomeration ville obstacle sera', b: () => `
        ${T(['Où', 'Minimum'], [['Ailleurs', '500 ft au-dessus du sol, de l’eau, ou de l’obstacle le plus haut à moins de 150 m'], ['Villes, rassemblements', '1 000 ft au-dessus de l’obstacle le plus haut à moins de 600 m']])}
        ${W('La France impose davantage au-dessus des grandes agglomérations, selon leur taille, et il existe des zones de survol interdit. Vérifie sur la carte SIA et les AIP. Toujours de quoi atterrir sans risque en cas de panne.')}
        <p>Dans l’onglet Bilan, les altitudes conseillées ajoutent 500 ft (légal) et 1 000 ft (conseillé) au relief et aux obstacles connus.</p>` }
    ] },

    { id: 'wx', ico: '☁', t: 'Météo', cards: [
      { id: 'vmc', t: 'Minima VMC et VFR spécial', kw: 'vmc minima visibilite distance nuages classe espace vfr special plafond ctr', b: () => `
        ${T(['Où', 'Visibilité', 'Distance aux nuages'], [
          ['Toutes classes, au-dessus de 3 000 ft AMSL / 1 000 ft sol, sous le FL100', '5 km', '1 500 m horizontal · 1 000 ft vertical'],
          ['Toutes classes, au-dessus du FL100', '8 km', '1 500 m · 1 000 ft'],
          ['Classes F/G, à 3 000 ft AMSL / 1 000 ft sol ou en dessous', '5 km (réductible à 1 500 m ≤ 140 kt selon l’État)', 'Hors nuages, en vue de la surface']])}
        <p><b>Entrer en VFR dans une CTR</b> : visibilité au sol ≥ 5 km et plafond ≥ 1 500 ft, sinon VFR spécial.</p>
        <p><b>VFR spécial</b> (sur clairance) : visibilité ≥ 1 500 m, plafond ≥ 600 ft, ≤ 140 kt, hors nuages, en vue du sol.</p>
        ${W('Les minima de ton club, ou ceux fixés par ton instructeur pour l’élève, sont souvent plus élevés : ce sont eux qui comptent.')}` },
      { id: 'metar', t: 'Lire un METAR', kw: 'metar decoder lecture code cavok few sct bkn ovc nebulosite plafond pluie brume', b: () => `
        <div class="mm-f">LFPB 130930Z 25015G25KT 9999 SCT030 BKN045 08/03 Q1018 NOSIG</div>
        <p>Le Bourget · le 13 à 09h30 UTC · vent 250° (vrai) 15 kt, rafales 25 · visibilité ≥ 10 km · nuages épars à 3 000 ft, fragmentés à 4 500 ft · T 8 °C, point de rosée 3 °C · QNH 1018 · pas de changement prévu.</p>
        ${T(['Code', 'Octas', 'Sens'], [['FEW', '1–2', 'Peu'], ['SCT', '3–4', 'Épars'], ['BKN', '5–7', 'Fragmenté : <b>plafond</b>'], ['OVC', '8', 'Couvert : <b>plafond</b>']])}
        <p><b>CAVOK</b> : visibilité ≥ 10 km, pas de nuage sous 5 000 ft (ou l’altitude minimale de secteur si plus haute), pas de CB/TCU, pas de phénomène significatif.</p>
        ${T(['Code', 'Phénomène'], [['RA / SHRA', 'Pluie / averses'], ['DZ', 'Bruine'], ['TS', 'Orage'], ['BR', 'Brume (visi ≥ 1 000 m)'], ['FG', 'Brouillard (visi < 1 000 m)'], ['HZ', 'Brume sèche'], ['SN', 'Neige'], ['− / +', 'Faible / fort'], ['VC', 'Au voisinage']])}` },
      { id: 'taf', t: 'Lire un TAF', kw: 'taf prevision becmg tempo prob fm groupe evolution', b: () => `
        ${T(['Groupe', 'Sens'], [['<b>FM</b>hhmm', 'À partir de : tout change'], ['<b>BECMG</b>', 'Changement progressif pendant la période indiquée'], ['<b>TEMPO</b>', 'Variations temporaires, chacune < 1 h, au total < la moitié de la période'], ['<b>PROB30 / 40</b>', 'Probabilité 30 ou 40 % (souvent avec TEMPO)']])}
        ${W('Prépare-toi au <b>pire</b> des conditions du TAF à ton heure d’arrivée (TEMPO et PROB compris) et garde un dégagement dans une autre masse d’air si besoin.')}` },
      { id: 'base', t: 'Base des nuages, givrage carburateur', kw: 'base nuage cumulus point de rosee spread givrage carburateur rechauffage humidite', b: () => `
        ${F('Base des cumulus ≈ (T − Td) × 400 ft &nbsp;(au-dessus du terrain)')}
        ${EX('T 18 °C, Td 10 °C → base ≈ 8 × 400 = 3 200 ft sol.')}
        <p><b>Givrage carburateur</b> : possible de −10 à +30 °C quand l’air est humide (T et Td proches), surtout à <b>puissance réduite</b> (descente, approche). Symptôme : baisse de régime. Réchauffage carburateur selon le manuel.</p>` }
    ] },

    { id: 'mc', ico: '⚖', t: 'Masse et centrage', cards: [
      { id: 'mcprinc', t: 'Le devis de masse et centrage', kw: 'masse centrage devis moment bras de levier cg centre de gravite enveloppe mtow', calc: 'mc', b: c => `
        ${F('Moment = masse × bras de levier<br>Masse totale = Σ masses<br>CG = Σ moments / masse totale')}
        <ol class="mm-ol">
          <li>Avion vide : masse et bras de la <b>fiche de pesée</b>.</li>
          <li>Ajoute chaque poste : pilote, passager, bagages, carburant (litres × 0,72).</li>
          <li>Vérifie masse ≤ masse max, et le point (CG, masse) <b>dans l’enveloppe</b>.</li>
          <li>Refais-le <b>à l’atterrissage</b> : le carburant brûlé déplace le CG.</li>
        </ol>
        <p>Centrage <b>avant</b> : avion lourd du nez, arrondi difficile, vitesse de décrochage plus haute. Centrage <b>arrière</b> : avion instable, décrochage et vrille plus dangereux, voire irrécupérables.</p>
        ${c.ac ? `<div class="mm-calc" data-calc="mc"><h4>Devis détaillé · ${c.ac.id}</h4><div class="mm-in">
          ${c.ac.stations.map(s => inp('st_' + s.id, s.label, (c.load && num(c.load[s.id])) || s.def || 0, 'kg')).join('')}
          ${inp('fuel', 'Carburant départ', Math.round(c.fuelL || 80), 'L')}${inp('burn', 'Carburant brûlé', 25, 'L')}
        </div><div class="mm-out"></div></div>` : ''}
        ${GO('avion', 'Onglet Avion (chargement et graphique)')}` }
    ] },

    { id: 'perf', ico: '🛫', t: 'Performances', cards: [
      { id: 'dist', t: 'Distances déclarées', kw: 'tora toda asda lda distance declaree piste roulement passage 15 m 50 ft', b: () => `
        ${T(['Sigle', 'Sens', 'À comparer avec'], [
          ['<b>TORA</b>', 'Longueur de roulement utilisable', 'Roulement au décollage'],
          ['<b>TODA</b>', 'TORA + prolongement dégagé', 'Distance de décollage jusqu’à 15 m (50 ft)'],
          ['<b>ASDA</b>', 'TORA + prolongement d’arrêt', 'Accélération-arrêt'],
          ['<b>LDA</b>', 'Distance utilisable à l’atterrissage', 'Distance d’atterrissage depuis 15 m']])}
        <p>Elles sont sur la VAC et dans l’onglet Perfs.</p>` },
      { id: 'vpiste', t: 'Vent de face, vent de travers', kw: 'vent de face travers arriere composante piste qfu cosinus sinus 50 150', calc: 'wind', b: () => `
        ${F('Face (+) / arrière (−) = V × cos (vent − QFU)<br>Travers = V × sin (vent − QFU)')}
        <p>Si l’abaque ne le fait pas déjà : ne compte que <b>50 % du vent de face</b> et <b>150 % du vent arrière</b>. Pour le travers, compare au maximum démontré du manuel. Avec des rafales, prends la valeur en rafale.</p>
        <div class="mm-calc" data-calc="wind"><h4>Calculateur</h4><div class="mm-in">
          ${inp('qfu', 'QFU piste', 50, '°')}${inp('wd', 'Vent de', 20, '° mag')}${inp('ws', 'Force', 15, 'kt')}
        </div><div class="mm-out"></div></div>` },
      { id: 'coef', t: 'Coefficients de correction', kw: 'coefficient correction herbe mouillee pente masse altitude temperature securite 1.33 1.43 decollage atterrissage distance', calc: 'perf', b: () => `
        <p>Ordres de grandeur (fiche « Safety Sense » de l’aviation civile britannique). <b>Le manuel de vol prime</b> s’il donne ses propres valeurs.</p>
        ${T(['Facteur', 'Décollage', 'Atterrissage'], [
          ['Masse +10 %', '× 1,20', '× 1,10'], ['Altitude +1 000 ft', '× 1,10', '× 1,05'], ['Température +10 °C', '× 1,10', '× 1,05'],
          ['Herbe sèche', '× 1,20', '× 1,15'], ['Herbe mouillée', '× 1,30', '× 1,35'], ['Piste dure mouillée', '—', '× 1,15'],
          ['Sol mou / neige', '× 1,25 et +', '× 1,25 et +'], ['Pente 2 % défavorable', '× 1,10 (montée)', '× 1,10 (descente)'],
          ['Vent arrière = 10 % de la vitesse', '× 1,20', '× 1,20'], ['<b>Marge de sécurité</b>', '<b>× 1,33</b>', '<b>× 1,43</b>']])}
        ${W('Les facteurs se <b>multiplient</b>. Ne compte pas deux fois ce que l’abaque intègre déjà (altitude, température, vent).')}
        <div class="mm-calc" data-calc="perf"><h4>Calculateur</h4><div class="mm-in">
          <label class="fld"><span>Phase</span><select data-k="ph" class="sel"><option value="to">Décollage</option><option value="ld">Atterrissage</option></select></label>
          ${inp('base', 'Distance de l’abaque', 400, 'm')}${inp('avail', 'Disponible (TODA / LDA)', 800, 'm')}
        </div><div class="mm-chk"></div><div class="mm-out"></div></div>
        ${GO('perfs', 'Onglet Perfs (calcul complet HR200)')}` }
    ] },

    { id: 'fuel', ico: '⛽', t: 'Carburant', cards: [
      { id: 'bilan', t: 'Bilan carburant', kw: 'carburant bilan reserve finale club regle 30 min 45 min degagement roulage integration consommation litres kg avgas', calc: 'fuel', b: c => `
        ${F('Carburant mini = roulage + étape + intégration + dégagement + réserve finale (+ marge)<br>Litres = minutes × conso / 60 · kg = litres × 0,72 (AVGAS)')}
        <div class="mm-club">🛩 <b>Règle du club : il doit rester 45 min de carburant au retour, moteur coupé.</b> À ${c.conso} L/h, ça fait <b>${Math.ceil(45 * c.conso / 60)} L</b> dans le réservoir au parking. C’est la réserve utilisée par défaut dans tes navs (onglet Avion).</div>
        ${T(['Réserve finale réglementaire (avion, VFR)', 'Durée'], [['De jour', '30 min'], ['De nuit', '45 min'], ['Vol local de jour, en vue du terrain', '10 min']])}
        ${W('La règle du club est plus stricte que le minimum légal de jour : c’est elle qui s’applique. Vérifie le carburant <b>visuellement</b> avant le vol (jauge + pige).')}
        <div class="mm-calc" data-calc="fuel"><h4>Calculateur</h4><div class="mm-in">
          ${inp('conso', 'Conso', c.conso, 'L/h')}${inp('taxi', 'Roulage', 10, 'min')}${inp('trip', 'Étape', 30, 'min')}${inp('integ', 'Intégration', 10, 'min')}${inp('alt', 'Dégagement', 20, 'min')}${inp('res', 'Réserve (club)', 45, 'min')}${inp('marg', 'Marge', 0, 'min')}
        </div><div class="mm-out"></div></div>
        ${GO('avion', 'Onglet Avion (bilan de ta nav)')}` }
    ] },

    { id: 'radio', ico: '📻', t: 'Radio', cards: [
      { id: 'xpdr', t: 'Transpondeur', kw: 'transpondeur code 7000 7600 7700 7500 squawk mode c alt', b: () => `
        ${T(['Code', 'Sens'], [['<b>7000</b>', 'VFR sans code attribué'], ['<b>7600</b>', 'Panne radio'], ['<b>7700</b>', 'Détresse'], ['<b>7500</b>', 'Intervention illicite']])}
        <p>En vol : mode <b>ALT</b> (Mode C / S), pour que le contrôle voie ton altitude.</p>` },
      { id: 'contact', t: 'Premier contact, collationnement', kw: 'premier contact message collationnement readback repeter clairance qnh piste information atis', b: c => `
        <p><b>Premier contact</b> : qui j’appelle · qui je suis · type · où je suis · altitude · ce que je veux · information ATIS.</p>
        <div class="mm-f">Beauvais Tour, ${c.ac ? c.ac.id : 'F-GMXK'}, ${c.ac ? c.ac.type.replace('Robin ', '') : 'HR200'}, 10 nautiques au sud du terrain, 2 500 pieds QNH 1018, à destination de Beauvais pour un arrêt complet, avec l’information Bravo.</div>
        <p><b>Toujours collationner</b> : clairances (entrée, transit, sortie), instructions de piste (alignement, décollage, atterrissage, traversée), QNH, code transpondeur, fréquence, cap, altitude ou niveau, vitesse. Fin du collationnement par ton indicatif.</p>
        ${T(['Lisibilité', 'Sens'], [['1', 'Illisible'], ['2', 'Lisible par instants'], ['3', 'Difficilement lisible'], ['4', 'Lisible'], ['5', 'Parfaitement lisible']])}
        ${GO('bilan', 'Messages préparés pour ta nav')}` },
      { id: 'autoinfo', t: 'Terrain non contrôlé (auto-information)', kw: 'auto information autoinfo integration verticale circuit tour de piste non controle afis', b: () => `
        <ol class="mm-ol">
          <li>Écoute la fréquence avant d’arriver, annonce-toi à ~5 min (position, altitude, intention).</li>
          <li>Intégration standard : <b>verticale</b> du terrain à <b>500 ft au-dessus du tour de piste le plus haut</b>, observe la manche à air et le trafic.</li>
          <li>Descends <b>côté non engagé</b> jusqu’à l’altitude du tour de piste, puis entre en <b>vent arrière</b>.</li>
          <li>Messages : vent arrière, base, finale, piste dégagée. Toujours « <i>nom du terrain</i> » au début et à la fin.</li>
        </ol>
        ${W('La VAC peut imposer une autre intégration : elle prime.')}` },
      { id: 'urg', t: 'Détresse, urgence, panne radio', kw: 'mayday pan pan detresse urgence panne radio 121.5 7600 7700 message', b: () => `
        <div class="mm-f">MAYDAY MAYDAY MAYDAY · (station) · indicatif · nature du problème · intentions · position · altitude · cap · personnes à bord</div>
        <p><b>PAN PAN</b> ×3 : urgence, sans danger immédiat. Fréquence de détresse : <b>121,5</b> (ou la fréquence en cours). Transpondeur 7700.</p>
        <p><b>Panne radio</b> : 7600, vérifie casque, volume, fréquence, alternat. En VMC : reste en VMC, va au terrain approprié le plus proche, suis la procédure panne radio de la VAC, transmets « à l’aveugle ».</p>` },
      { id: 'alpha', t: 'Alphabet', kw: 'alphabet alpha bravo charlie epeler lettres chiffres', b: () => `<div class="mm-alpha">${'Alfa Bravo Charlie Delta Echo Foxtrot Golf Hotel India Juliett Kilo Lima Mike November Oscar Papa Quebec Romeo Sierra Tango Uniform Victor Whiskey X-ray Yankee Zulu'.split(' ').map(w => `<span><b>${w[0]}</b>${w}</span>`).join('')}</div>` }
    ] },

    { id: 'regl', ico: '📋', t: 'Espaces et réglementation', cards: [
      { id: 'classes', t: 'Classes d’espace en VFR', kw: 'classe espace aerien a c d e g clairance contact radio transpondeur rmz tmz ctr tma', b: () => `
        ${T(['Classe', 'En VFR'], [['A', 'Interdit'], ['C, D', '<b>Clairance</b> + contact radio permanent (CTR, TMA…)'], ['E', 'Sans clairance ; radio/transpondeur seulement si RMZ / TMZ'], ['G', 'Libre (SIV disponible)']])}
        <p>Pas de classe B ni F en France.</p>
        ${T(['Zone', 'Sens'], [['<b>P</b> interdite', 'Jamais'], ['<b>R</b> réglementée', 'Interdite quand active (horaires, NOTAM, SIV)'], ['<b>D</b> dangereuse', 'Pénétrable, mais renseigne-toi'], ['<b>RMZ / TMZ</b>', 'Radio / transpondeur obligatoire']])}
        ${GO('carte', 'Coupe de ta route sur la carte')}` },
      { id: 'urgsol', t: 'Perdu, panne moteur', kw: 'perdu egare 5c confess climb panne moteur atterrissage force champ plane', b: () => `
        <p><b>Perdu</b> : garde le cap, note l’heure, puis les 5 C : <b>Confesse</b> (appelle le SIV ou 121,5), <b>Monte</b> (radio et vue), <b>Conserve</b> le carburant, <b>Communique</b>, <b>Conforme-toi</b> aux instructions. Cherche une ligne longue (autoroute, fleuve, côte).</p>
        <p><b>Panne moteur</b> : vitesse de plané du manuel, choisis un champ face au vent, check-list panne, MAYDAY, sécurise avant l’impact (carburant, contact, magnétos, ceintures).</p>
        ${W('Les procédures de ton manuel de vol et de ton instructeur priment sur ce mémo.')}` }
    ] },

    { id: 'conv', ico: '🔁', t: 'Conversions', cards: [
      { id: 'conv', t: 'Unités', kw: 'conversion nm km ft m kt kmh litres kg gallon hpa inhg fahrenheit celsius', calc: 'conv', b: () => `
        ${T(['', '', ''], [['1 NM = 1,852 km', '1 ft = 0,3048 m', '1 kt = 1,852 km/h'], ['1 L AVGAS ≈ 0,72 kg', '1 US gal = 3,785 L', '1 inHg = 33,86 hPa'], ['1 m/s ≈ 2 kt', '100 ft/min ≈ 0,5 m/s', '°F = °C × 9/5 + 32']], 'grid')}
        <div class="mm-calc" data-calc="conv"><h4>Convertir</h4><div class="mm-in">${inp('v', 'Valeur', 100, '')}</div><div class="mm-out"></div></div>` }
    ] }
  ];

  // ---------- calculateurs ----------
  const sinPendule = a => { const x = Math.abs(a), y = x > 90 ? 180 - x : x; return y >= 60 ? 1 : y / 60; };
  const CALC = {
    tri(v) {
      const vp = v.vp, ws = v.ws;
      if (!(vp > 0) || !(v.d >= 0)) return '';
      let a = ((v.wd - v.rm) % 360 + 540) % 360 - 180; // −180..180, + = vent de droite
      const fb = 60 / vp, xmax = ws * fb, xm = xmax * sinPendule(a) * Math.sign(a);
      const s = ws * Math.sin(a * R) / vp;
      if (Math.abs(s) >= 1) return '<p class="mm-bad">Vent plus fort que la vitesse propre : pas de solution.</p>';
      const x = Math.asin(s) / R, ve = ws * Math.cos(a * R), vs = vp * Math.cos(x * R) - ve;
      const tsv = v.d * fb, tc = vs > 0 ? v.d * 60 / vs : NaN;
      const side = a > 0 ? 'droite' : a < 0 ? 'gauche' : 'face/arrière';
      return `<div class="mm-res">
        <div><small>Angle au vent</small><b>${f0(Math.abs(a))}°</b><em>vent de ${side}</em></div>
        <div><small>Xmax</small><b>${f1(xmax)}°</b><em>Fb ${f2(fb)}</em></div>
        <div><small>Dérive (pendule)</small><b>${sgn(xm)}°</b><em>exact ${sgn(x)}°</em></div>
        <div class="hi"><small>Cap magnétique</small><b>${d3(v.rm + x)}°</b><em>Rm ${d3(v.rm)}°</em></div>
        <div><small>Vent effectif</small><b>${f0(Math.abs(ve))} kt</b><em>${ve >= 0 ? 'de face' : 'arrière'}</em></div>
        <div><small>Vitesse sol</small><b>${f0(vs)} kt</b></div>
        <div><small>Tps sans vent</small><b>${f1(tsv)} min</b></div>
        <div class="hi"><small>Tps corrigé</small><b>${f1(tc)} min</b></div></div>`;
    },
    r60(v) {
      if (!(v.dp > 0)) return '';
      const e1 = 60 * v.e / v.dp, e2 = v.dr > 0 ? 60 * v.e / v.dr : NaN;
      return `<div class="mm-res"><div><small>Écart angulaire</small><b>${f1(e1)}°</b></div><div><small>Angle de rejointe</small><b>${f1(e2)}°</b></div>
        <div class="hi"><small>Correction vers le point</small><b>${f1(e1 + e2)}°</b><em>côté route</em></div><div><small>Rejoindre la route</small><b>${f1(2 * e1)}°</b><em>puis Cm ± ${f1(e1)}°</em></div></div>`;
    },
    desc(v) {
      const dh = v.h1 - v.h2; if (!(dh > 0) || !(v.vz > 0)) return '';
      const t = dh / v.vz, d = v.vs * t / 60;
      return `<div class="mm-res"><div class="hi"><small>Durée</small><b>${f1(t)} min</b></div><div class="hi"><small>Commencer à</small><b>${f1(d)} NM</b><em>avant le point</em></div>
        <div><small>Vario pour 3°</small><b>${f0(v.vs * 5)} ft/min</b></div><div><small>Distance à 3°</small><b>${f1(dh / 300)} NM</b></div></div>`;
    },
    zd(v) {
      const zp = v.el + (1013.25 - v.q) * 28, ts = 15 - 2 * zp / 1000, zd = zp + 120 * (v.t - ts);
      return `<div class="mm-res"><div><small>Altitude pression</small><b>${f0(zp)} ft</b></div><div><small>T standard</small><b>${f1(ts)} °C</b><em>écart ${sgn(v.t - ts)} °C</em></div>
        <div class="hi"><small>Altitude densité</small><b>${f0(zd)} ft</b><em>${zd - v.el > 1000 ? 'l’avion se croit nettement plus haut' : ''}</em></div></div>`;
    },
    wind(v) {
      const a = (v.wd - v.qfu) * R, hw = v.ws * Math.cos(a), xw = v.ws * Math.sin(a);
      return `<div class="mm-res"><div class="hi"><small>${hw >= 0 ? 'Vent de face' : 'Vent arrière'}</small><b>${f0(Math.abs(hw))} kt</b><em>pour le calcul : ${f0(hw >= 0 ? hw * .5 : -hw * 1.5)} kt</em></div>
        <div class="hi"><small>Vent de travers</small><b>${f0(Math.abs(xw))} kt</b><em>${Math.abs(xw) < .5 ? '' : 'de ' + (xw > 0 ? 'droite' : 'gauche')}</em></div><div><small>Piste</small><b>${String(Math.round(n360(v.qfu) / 10) % 36 || 36).padStart(2, '0')}</b></div></div>`;
    },
    perf(v, root) {
      const box = root.querySelector('.mm-chk'), ph = root.querySelector('[data-k=ph]').value;
      const L = ph === 'to'
        ? [['m', 'Masse +10 %', 1.2], ['a', 'Altitude +1 000 ft', 1.1], ['t', 'Température +10 °C', 1.1], ['hs', 'Herbe sèche', 1.2], ['hm', 'Herbe mouillée', 1.3], ['so', 'Sol mou', 1.25], ['p', 'Pente montante 2 %', 1.1], ['va', 'Vent arrière 10 % de Vlof', 1.2], ['sec', 'Marge de sécurité', 1.33]]
        : [['m', 'Masse +10 %', 1.1], ['a', 'Altitude +1 000 ft', 1.05], ['t', 'Température +10 °C', 1.05], ['hs', 'Herbe sèche', 1.15], ['hm', 'Herbe mouillée', 1.35], ['pm', 'Piste dure mouillée', 1.15], ['p', 'Pente descendante 2 %', 1.1], ['va', 'Vent arrière 10 % de Vapp', 1.2], ['sec', 'Marge de sécurité', 1.43]];
      if (box.dataset.ph !== ph) {
        box.dataset.ph = ph;
        box.innerHTML = L.map(([k, l, f]) => `<label><input type="checkbox" data-f="${f}" ${k === 'sec' ? 'checked' : ''}> ${l} <em>× ${String(f).replace('.', ',')}</em></label>`).join('');
      }
      let m = 1; box.querySelectorAll('input:checked').forEach(i => { m *= +i.dataset.f; });
      const d = v.base * m, ok = !(v.avail > 0) || d <= v.avail;
      return `<div class="mm-res"><div><small>Coefficient total</small><b>× ${f2(m)}</b></div><div class="hi ${ok ? '' : 'bad'}"><small>Distance corrigée</small><b>${f0(d)} m</b>
        <em>${v.avail > 0 ? (ok ? 'marge ' + f0(v.avail - d) + ' m' : 'dépasse de ' + f0(d - v.avail) + ' m : NO GO') : ''}</em></div></div>`;
    },
    fuel(v) {
      const min = v.taxi + v.trip + v.integ + v.alt + v.res + v.marg, l = min * v.conso / 60;
      return `<div class="mm-res"><div><small>Total</small><b>${f0(min)} min</b></div><div class="hi"><small>Carburant mini</small><b>${f0(Math.ceil(l))} L</b><em>${f0(l * .72)} kg</em></div>
        <div><small>Au parking (réserve)</small><b>${f0(Math.ceil(v.res * v.conso / 60))} L</b><em>moteur coupé</em></div></div>`;
    },
    mc(v) {
      const a = ctx().ac; if (!a) return '';
      const dens = a.fuel.density || 0.72;
      const rows = [['Avion vide', a.emptyMass, a.emptyArm]].concat(a.stations.map(s => [s.label, v['st_' + s.id] || 0, s.arm]), [['Carburant (' + f0(v.fuel) + ' L)', (v.fuel || 0) * dens, a.fuel.arm]]);
      const tot = rows.reduce((s, r) => s + r[1], 0), mom = rows.reduce((s, r) => s + r[1] * r[2], 0), cg = mom / tot;
      const lm = tot - (v.burn || 0) * dens, lmom = mom - (v.burn || 0) * dens * a.fuel.arm, lcg = lmom / lm;
      const inEnv = (x, y) => { const P = a.envelope; let ins = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins; } return ins; };
      const okTo = tot <= a.mtow && inEnv(cg, tot), okLd = inEnv(lcg, lm);
      return T(['Poste', 'Masse (kg)', 'Bras (m)', 'Moment (m.kg)'], rows.map(r => [r[0], f1(r[1]), r[2].toFixed(3).replace('.', ','), f1(r[1] * r[2])]).concat([['<b>Total décollage</b>', `<b>${f1(tot)}</b>`, `<b>CG ${cg.toFixed(3).replace('.', ',')}</b>`, `<b>${f1(mom)}</b>`]]), 'num')
        + `<div class="mm-res wide"><div class="hi ${okTo ? '' : 'bad'}"><small>Décollage</small><b>${f0(tot)} kg · ${cg.toFixed(3).replace('.', ',')} m</b><em>${okTo ? 'dans l’enveloppe' : tot > a.mtow ? 'masse max dépassée (' + a.mtow + ' kg)' : 'hors enveloppe'}</em></div>
        <div class="hi ${okLd ? '' : 'bad'}"><small>Atterrissage</small><b>${f0(lm)} kg · ${lcg.toFixed(3).replace('.', ',')} m</b><em>${okLd ? 'dans l’enveloppe' : 'hors enveloppe'}</em></div></div>`;
    },
    conv(v) {
      const x = v.v; if (!Number.isFinite(x)) return '';
      const L = [[`${f1(x)} NM`, `${f1(x * 1.852)} km`], [`${f1(x)} km`, `${f1(x / 1.852)} NM`], [`${f1(x)} ft`, `${f1(x * .3048)} m`], [`${f1(x)} m`, `${f0(x / .3048)} ft`],
        [`${f1(x)} kt`, `${f1(x * 1.852)} km/h`], [`${f1(x)} km/h`, `${f1(x / 1.852)} kt`], [`${f1(x)} L AVGAS`, `${f1(x * .72)} kg`], [`${f1(x)} kg AVGAS`, `${f1(x / .72)} L`],
        [`${f1(x)} US gal`, `${f1(x * 3.785)} L`], [`${f1(x)} °C`, `${f1(x * 9 / 5 + 32)} °F`], [`${f1(x)} hPa`, `${f2(x / 33.864)} inHg`], [`${f1(x)} ft/min`, `${f2(x * .00508)} m/s`]];
      return `<div class="mm-conv">${L.map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('')}</div>`;
    }
  };
  function runCalc(root) {
    const name = root.dataset.calc, v = {};
    root.querySelectorAll('[data-k]').forEach(i => { v[i.dataset.k] = i.tagName === 'SELECT' ? i.value : num(i.value); });
    let out = '';
    try { out = CALC[name](v, root); } catch (e) { out = '<p class="mm-bad">Valeurs incomplètes</p>'; }
    root.querySelector('.mm-out').innerHTML = out;
  }

  // ---------- rendu ----------
  let built = false, q = '';
  function render() {
    const host = document.getElementById('memo'); if (!host) return;
    const c = ctx();
    host.innerHTML = `
      <div class="mm-top">
        <input id="mm-q" type="search" placeholder="Chercher : dérive, QNH, herbe, 7600, centrage…" autocomplete="off" value="${q.replace(/"/g, '&quot;')}">
        <nav class="chips mm-nav">${SECTIONS.map(s => `<button data-mmgo="mm-s-${s.id}">${s.ico} ${s.t}</button>`).join('')}</nav>
      </div>
      <p class="muted small mm-empty" hidden>Rien trouvé. Essaie un autre mot.</p>
      ${SECTIONS.map(s => `<section class="mm-sec" id="mm-s-${s.id}"><h2>${s.ico} ${s.t}</h2><div class="mm-grid">
        ${s.cards.map(k => `<article class="panel mm-card${k.calc ? ' has-calc' : ''}" id="memo-${k.id}" data-kw="${norm(k.t + ' ' + k.kw + ' ' + s.t)}"><h3>${k.t}</h3>${k.b(c)}</article>`).join('')}
      </div></section>`).join('')}
      <p class="disclaimer">Mémo personnel, non officiel : il ne remplace ni le cours, ni le manuel de vol, ni ton instructeur. En cas de doute, ce sont eux qui ont raison.</p>`;
    host.querySelectorAll('.mm-calc').forEach(runCalc);
    built = true; filter();
  }
  function filter() {
    const host = document.getElementById('memo'); if (!host) return;
    const words = norm(q).split(/\s+/).filter(Boolean); let any = false;
    host.querySelectorAll('.mm-card').forEach(card => {
      const hay = card.dataset.kw + ' ' + norm(card.textContent);
      const show = words.every(w => hay.includes(w)); card.hidden = !show; any ||= show;
    });
    host.querySelectorAll('.mm-sec').forEach(s => { s.hidden = !s.querySelector('.mm-card:not([hidden])'); });
    host.querySelector('.mm-empty').hidden = any;
  }

  // ---------- onglet ----------
  function route() {
    const on = location.hash === '#memo' || location.hash.startsWith('#memo-');
    const v = document.getElementById('view-memo'); if (!v) return;
    if (on) {
      document.querySelectorAll('main > .view').forEach(x => { x.hidden = x.id !== 'view-memo'; });
      document.querySelectorAll('.tab').forEach(a => a.classList.toggle('active', a.dataset.tab === 'memo'));
      if (!built) render();
      if (location.hash.startsWith('#memo-')) { const t = document.getElementById(location.hash.slice(1)); t && setTimeout(() => t.scrollIntoView({ block: 'start' }), 30); }
    } else { v.hidden = true; const t = document.querySelector('.tab[data-tab=memo]'); t && t.classList.remove('active'); }
  }

  document.addEventListener('input', e => {
    if (e.target.id === 'mm-q') { q = e.target.value; filter(); return; }
    const calc = e.target.closest('.mm-calc'); if (calc) runCalc(calc);
  });
  document.addEventListener('change', e => { const calc = e.target.closest('.mm-calc'); if (calc) runCalc(calc); });
  document.addEventListener('click', e => {
    const g = e.target.closest('[data-mmgo]');
    if (g) { if (q) { q = ''; const i = document.getElementById('mm-q'); if (i) i.value = ''; filter(); } document.getElementById(g.dataset.mmgo).scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  });
  // la nav a changé : les calculateurs se repréremplissent à la prochaine ouverture
  document.addEventListener('kf:route', () => { if (!location.hash.startsWith('#memo')) built = false; });
  window.addEventListener('hashchange', () => setTimeout(route, 0));

  // ---------- règle du club : 45 min de carburant au retour, moteur coupé ----------
  const CLUB_RES = 45;
  function clubReserve() {
    const app = A(); if (!app) return;
    let user = false; try { user = localStorage.getItem('kf.resUser') === '1'; } catch (e) { /* */ }
    const sel = document.getElementById('f-res');
    if (sel) {
      sel.querySelectorAll('option').forEach(o => { if (o.value === '30') o.textContent = '30 min (minimum légal jour)'; if (o.value === '45') o.textContent = '45 min (règle du club)'; });
      if (!sel.dataset.club) { sel.dataset.club = '1'; sel.addEventListener('change', () => { try { localStorage.setItem('kf.resUser', sel.value === String(CLUB_RES) ? '0' : '1'); } catch (e) { /* */ } }); }
    }
    if (user || num(app.S.fuel.res) === CLUB_RES) return;
    app.S.fuel.res = CLUB_RES; app.save();
    if (sel) sel.value = String(CLUB_RES);
    try { app.updateStatus(); } catch (e) { /* */ }
  }
  document.addEventListener('kf:route', clubReserve);
  window.addEventListener('hashchange', () => setTimeout(clubReserve, 0));

  function init() {
    if (!document.getElementById('kf-memo-css')) { const st = document.createElement('style'); st.id = 'kf-memo-css'; st.textContent = CSS; document.head.appendChild(st); }
    if (!document.getElementById('view-memo')) {
      const main = document.querySelector('main'), dossier = document.getElementById('view-dossier');
      const sec = document.createElement('section'); sec.className = 'view'; sec.id = 'view-memo'; sec.hidden = true;
      sec.innerHTML = '<div class="page" id="memo"></div>'; main.insertBefore(sec, dossier ? dossier.nextSibling : null);
    }
    if (!document.querySelector('.tab[data-tab=memo]')) {
      const nav = document.querySelector('.tabs');
      nav && nav.insertAdjacentHTML('beforeend', '<a href="#memo" class="tab" data-tab="memo"><span class="tab-ico">📘</span><span class="tab-lbl">Mémo</span></a>');
    }
    setTimeout(() => { clubReserve(); route(); }, 450);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.KFMEMO = { render };
})();
