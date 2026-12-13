/* KeyFlight Prep — Quiz de maintien des connaissances (dans l'onglet Mémo).
   Exercices de calcul générés avec des valeurs différentes à chaque fois, corrigés étape par étape,
   et questions de connaissances. Le quiz revient plus souvent sur ce que tu rates. */
'use strict';
(function () {
  const KEY = 'kf.quiz';
  const R = Math.PI / 180;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rnd = (a, b, step = 1) => a + Math.floor(Math.random() * (Math.floor((b - a) / step) + 1)) * step;
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const shuffle = a => { const r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
  const n360 = v => ((Math.round(v) % 360) + 360) % 360 || 360;
  const d3 = v => String(n360(v)).padStart(3, '0');
  const fr = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('fr-FR', { maximumFractionDigits: d });
  const ang = (a, b) => ((a - b) % 360 + 540) % 360 - 180;
  const hhmm = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  const sinP = a => { const x = Math.abs(a), y = x > 90 ? 180 - x : x; return y >= 60 ? 1 : y / 60; };
  const sinTxt = a => { const y = Math.abs(a) > 90 ? 180 - Math.abs(a) : Math.abs(a); return y >= 60 ? '1' : ({ 10: '1/6', 20: '1/3', 30: '1/2', 40: '2/3', 45: '0,7', 50: '5/6' })[y] || fr(y / 60, 2); };
  const today = () => new Date().toISOString().slice(0, 10);
  const AC = () => { try { return window.KFAPP.ac(); } catch (e) { return typeof DEFAULT_AIRCRAFT !== 'undefined' ? DEFAULT_AIRCRAFT[0] : null; } };
  const CONSO = () => { try { return window.KFAPP.params().conso || 25; } catch (e) { return 25; } };
  const step = (...l) => '<ol class="qz-steps">' + l.map(x => `<li>${x}</li>`).join('') + '</ol>';

  const THEMES = { nav: '🧭 Navigation', alti: '📏 Altimétrie', wx: '☁ Météo', perf: '🛫 Perfs', mc: '⚖ Masse et centrage', fuel: '⛽ Carburant', radio: '📻 Radio', regl: '📋 Réglementation' };

  // ================= EXERCICES DE CALCUL =================
  // Chaque générateur renvoie : q (énoncé), type ('num' | 'dir' | 'time' | 'choice'), ans, tol, unit, steps (correction), memo (fiche)
  const CALC = [
    { id: 'c-rvrm', th: 'nav', t: 'Route vraie → route magnétique', gen() {
      const rv = rnd(5, 355), dm = pick([1, 2, 3, -1, -2]), rm = rv - dm;
      return { q: `Tu mesures une <b>route vraie de ${d3(rv)}°</b>. La déclinaison est de <b>${Math.abs(dm)}° ${dm > 0 ? 'Est' : 'Ouest'}</b>. Quelle est la route magnétique ?`,
        type: 'dir', ans: rm, tol: 0.5, unit: '°', memo: 'chaine',
        steps: step(`Rm = Rv − Dm, avec Dm comptée <b>positive à l’Est</b>, négative à l’Ouest.`, `Dm = ${dm > 0 ? '+' : '−'}${Math.abs(dm)}° → Rm = ${d3(rv)} ${dm > 0 ? '−' : '+'} ${Math.abs(dm)} = <b>${d3(rm)}°</b>.`, `Mémo : « Est moins, Ouest plus ».`) };
    } },
    { id: 'c-cc', th: 'nav', t: 'Cap magnétique → cap compas', gen() {
      const cm = rnd(5, 355), d = pick([-3, -2, -1, 1, 2, 3]), cc = cm - d;
      return { q: `Cap magnétique <b>${d3(cm)}°</b>. Le carton de compensation indique une déviation de <b>${d > 0 ? '+' : '−'}${Math.abs(d)}°</b> pour ce cap. Quel cap compas affiches-tu ?`,
        type: 'dir', ans: cc, tol: 0.5, unit: '°', memo: 'chaine',
        steps: step(`Cc = Cm − d.`, `${d3(cm)} − (${d > 0 ? '+' : '−'}${Math.abs(d)}) = <b>${d3(cc)}°</b>.`) };
    } },
    { id: 'c-xmax', th: 'nav', t: 'Facteur de base et dérive max', gen() {
      const vp = pick([90, 100, 110, 120]), vw = rnd(6, 25), fb = 60 / vp, xm = vw * fb;
      return { q: `Vp = <b>${vp} kt</b>, vent de <b>${vw} kt</b>. Quelle est la dérive maximale Xmax ?`,
        type: 'num', ans: xm, tol: 0.6, unit: '°', memo: 'derive',
        steps: step(`Facteur de base : Fb = 60 / Vp = 60 / ${vp} = ${fr(fb, 2)}.`, `Xmax = Vw × Fb = ${vw} × ${fr(fb, 2)} = <b>${fr(xm)}°</b>.`, `C’est la dérive avec un vent pile de travers (α = 90°).`) };
    } },
    { id: 'c-cm', th: 'nav', t: 'Route magnétique → cap magnétique', gen() {
      const vp = pick([90, 100, 110, 120]), vw = rnd(8, 25), a0 = pick([20, 30, 40, 60, 90]) * pick([1, -1]), rm = rnd(5, 355);
      const wd = n360(Math.round((rm + a0) / 10) * 10), a = ang(wd, rm);
      const fb = 60 / vp, xm = vw * fb, xp = xm * sinP(a) * Math.sign(a), xe = Math.asin(vw * Math.sin(a * R) / vp) / R, cm = rm + xe;
      const side = a > 0 ? 'droite' : 'gauche';
      return { q: `Route magnétique <b>${d3(rm)}°</b>, Vp <b>${vp} kt</b>, vent <b>${d3(wd)}° / ${vw} kt</b> (magnétique). Quel cap magnétique affiches-tu ?`,
        type: 'dir', ans: cm, tol: Math.max(2, Math.abs(xe - xp) + 1), unit: '°', memo: 'derive',
        steps: step(`Angle au vent : α = vent − Rm = ${d3(wd)} − ${d3(rm)} = ${a > 0 ? '+' : '−'}${Math.abs(a)}° → vent de <b>${side}</b>.`,
          `Fb = 60 / ${vp} = ${fr(fb, 2)} · Xmax = ${vw} × ${fr(fb, 2)} = ${fr(xm)}°.`,
          `sin ${Math.abs(a)}° ≈ ${sinTxt(a)} → X ≈ ${fr(xm)} × ${sinTxt(a)} ≈ ${fr(Math.abs(xp))}°.`,
          `On corrige du côté d’où vient le vent : Cm = Rm ${a > 0 ? '+' : '−'} X = ${d3(rm)} ${a > 0 ? '+' : '−'} ${fr(Math.abs(xp), 0)} ≈ <b>${d3(rm + xp)}°</b> (calcul exact : ${d3(cm)}°).`) };
    } },
    { id: 'c-tsv', th: 'nav', t: 'Temps sans vent', gen() {
      const vp = pick([90, 100, 110, 120]), d = rnd(8, 45), t = d * 60 / vp;
      return { q: `Branche de <b>${d} NM</b> à Vp <b>${vp} kt</b>. Temps sans vent ?`,
        type: 'num', ans: t, tol: 0.6, unit: 'min', memo: 'temps',
        steps: step(`Fb = 60 / ${vp} = ${fr(60 / vp, 2)} min par NM.`, `Tsv = D × Fb = ${d} × ${fr(60 / vp, 2)} = <b>${fr(t)} min</b>.`) };
    } },
    { id: 'c-vs', th: 'nav', t: 'Vent effectif et vitesse sol', gen() {
      const vp = pick([90, 100, 110, 120]), vw = rnd(8, 25), a = pick([0, 30, 45, 60, 120, 135, 150, 180]) * pick([1, -1]), rm = rnd(10, 350), wd = n360(rm + a);
      const ve = vw * Math.cos(a * R), vs = vp - ve;
      const ca = Math.abs(a), cosTxt = { 0: '1', 30: '0,9', 45: '0,7', 60: '0,5', 120: '−0,5', 135: '−0,7', 150: '−0,9', 180: '−1' }[ca];
      return { q: `Rm <b>${d3(rm)}°</b>, Vp <b>${vp} kt</b>, vent <b>${d3(wd)}° / ${vw} kt</b>. Quelle est ta vitesse sol ?`,
        type: 'num', ans: vs, tol: 3, unit: 'kt', memo: 'temps',
        steps: step(`α = ${d3(wd)} − ${d3(rm)} = ${ca}° (côté sans importance pour la vitesse).`, `Vent effectif Ve = Vw × cos α = ${vw} × ${cosTxt} ≈ ${fr(ve, 0)} kt → ${ve >= 0 ? '<b>de face</b>' : '<b>arrière</b>'}.`, `Vs = Vp − Ve = ${vp} − (${fr(ve, 0)}) = <b>${fr(vs, 0)} kt</b>.`) };
    } },
    { id: 'c-tc', th: 'nav', t: 'Temps corrigé', gen() {
      const vp = pick([90, 100, 110, 120]), vw = rnd(10, 25), a = pick([0, 30, 45, 60, 135, 150, 180]) * pick([1, -1]), d = rnd(10, 40), rm = rnd(10, 350), wd = n360(rm + a);
      const ve = vw * Math.cos(a * R), xe = Math.asin(vw * Math.sin(a * R) / vp), vs = vp * Math.cos(xe) - ve, tc = d * 60 / vs, tsv = d * 60 / vp;
      return { q: `Branche de <b>${d} NM</b>, Rm <b>${d3(rm)}°</b>, Vp <b>${vp} kt</b>, vent <b>${d3(wd)}° / ${vw} kt</b>. Temps corrigé ?`,
        type: 'num', ans: tc, tol: Math.max(1, tc * .05), unit: 'min', memo: 'temps',
        steps: step(`Tsv = ${d} × 60 / ${vp} = ${fr(tsv)} min.`, `α = ${Math.abs(a)}° → Ve = ${vw} × cos ${Math.abs(a)}° ≈ ${fr(ve, 0)} kt ${ve >= 0 ? 'de face' : 'arrière'}.`, `Vs ≈ ${vp} − (${fr(ve, 0)}) ≈ ${fr(vs, 0)} kt.`, `Tc = D × 60 / Vs = ${d} × 60 / ${fr(vs, 0)} = <b>${fr(tc)} min</b>.`) };
    } },
    { id: 'c-eta', th: 'nav', t: 'Heures estimées', gen() {
      const dep = rnd(8 * 60, 15 * 60, 5), legs = [rnd(6, 18), rnd(6, 18), rnd(6, 18)], tot = legs.reduce((s, x) => s + x, 0);
      return { q: `Décollage à <b>${hhmm(dep)} UTC</b>. Les temps corrigés des branches sont <b>${legs.join(' min, ')} min</b>. Heure estimée à l’arrivée (UTC, format hh:mm) ?`,
        type: 'time', ans: dep + tot, tol: 1, unit: 'UTC', memo: 'heure',
        steps: step(`Somme des Tc : ${legs.join(' + ')} = ${tot} min.`, `${hhmm(dep)} + ${tot} min = <b>${hhmm(dep + tot)} UTC</b>.`, `En vol, recale chaque estimée avec l’heure réelle du point précédent.`) };
    } },
    { id: 'c-r60', th: 'nav', t: 'Règle du 1/60', gen() {
      const dp = pick([10, 12, 15, 20, 24, 30]), e = pick([1, 1.5, 2, 2.5, 3]), dr = pick([10, 12, 15, 20]);
      const e1 = 60 * e / dp, e2 = 60 * e / dr, v = pick([1, 2]);
      return v === 1
        ? { q: `Après <b>${dp} NM</b>, tu es <b>${fr(e)} NM</b> à droite de ta route. De combien de degrés ton cap était-il faux ?`, type: 'num', ans: e1, tol: 0.6, unit: '°', memo: 'recal',
          steps: step(`Écart angulaire = 60 × écart / distance parcourue = 60 × ${fr(e)} / ${dp} = <b>${fr(e1)}°</b>.`, `1° d’erreur ≈ 1 NM d’écart tous les 60 NM.`) }
        : { q: `Après <b>${dp} NM</b>, tu es <b>${fr(e)} NM</b> à gauche de ta route. Il reste <b>${dr} NM</b> jusqu’au point. De combien de degrés corriges-tu ton cap (vers la droite) pour rejoindre le point ?`, type: 'num', ans: e1 + e2, tol: 1, unit: '°', memo: 'recal',
          steps: step(`Annuler l’erreur : 60 × ${fr(e)} / ${dp} = ${fr(e1)}°.`, `Rejoindre le point : 60 × ${fr(e)} / ${dr} = ${fr(e2)}°.`, `Correction totale = ${fr(e1)} + ${fr(e2)} = <b>${fr(e1 + e2)}°</b> à droite.`) };
    } },
    { id: 'c-desc', th: 'nav', t: 'Début de descente', gen() {
      const h1 = pick([3500, 4500, 5500, 3000]), h2 = pick([1300, 1500, 1700, 2000]), vz = pick([400, 500]), vs = pick([90, 100, 110]);
      const t = (h1 - h2) / vz, d = vs * t / 60;
      return { q: `Tu es à <b>${h1} ft</b> et tu veux arriver à <b>${h2} ft</b> au point d’entrée, en descendant à <b>${vz} ft/min</b> avec une vitesse sol de <b>${vs} kt</b>. À combien de NM du point commences-tu la descente ?`,
        type: 'num', ans: d, tol: 0.6, unit: 'NM', memo: 'desc',
        steps: step(`Temps = ΔH / Vz = ${h1 - h2} / ${vz} = ${fr(t)} min.`, `Distance = Vs × temps / 60 = ${vs} × ${fr(t)} / 60 = <b>${fr(d)} NM</b>.`) };
    } },
    { id: 'c-xw', th: 'perf', t: 'Vent de travers sur la piste', gen() {
      const rw = pick([5, 23, 7, 25, 10, 28, 13, 31, 18, 36]), qfu = rw * 10, a = pick([20, 30, 40, 50, 60, 90]) * pick([1, -1]), wd = n360(qfu + a), ws = rnd(8, 22);
      const xw = ws * Math.sin(a * R), hw = ws * Math.cos(a * R);
      return { q: `Piste <b>${String(rw).padStart(2, '0')}</b> (QFU ${d3(qfu)}°). L’ATIS donne un vent <b>${d3(wd)}° / ${ws} kt</b>. Quel est le vent de travers ?`,
        type: 'num', ans: Math.abs(xw), tol: 2, unit: 'kt', memo: 'vpiste',
        steps: step(`Angle entre vent et piste : ${d3(wd)} − ${d3(qfu)} = ${Math.abs(a)}°, vent de ${a > 0 ? 'droite' : 'gauche'}.`, `Travers = V × sin ${Math.abs(a)}° ≈ ${ws} × ${sinTxt(a)} = <b>${fr(Math.abs(xw), 0)} kt</b>.`, `Face = V × cos ${Math.abs(a)}° ≈ ${fr(hw, 0)} kt (pour la perf : 50 % → ${fr(hw / 2, 0)} kt).`, `Compare au vent de travers max démontré du manuel.`) };
    } },
    { id: 'c-perf', th: 'perf', t: 'Distance de décollage ou d’atterrissage corrigée', gen() {
      const to = Math.random() < .55;
      const base = to ? rnd(300, 480, 10) : rnd(350, 520, 10);
      const surf = to ? [['herbe sèche', 1.2], ['herbe mouillée', 1.3], null] : [['herbe sèche', 1.15], ['herbe mouillée', 1.35], ['piste dure mouillée', 1.15]];
      const other = to ? [['pente montante de 2 %', 1.1], ['masse 10 % plus élevée que l’abaque', 1.2], ['vent arrière de 10 % de la vitesse de décollage', 1.2]] : [['pente descendante de 2 %', 1.1], ['vent arrière de 10 % de la vitesse d’approche', 1.2]];
      const f = [pick(surf), Math.random() < .6 ? pick(other) : null].filter(Boolean);
      if (!f.length) f.push(pick(other));
      const sec = to ? 1.33 : 1.43, m = f.reduce((p, x) => p * x[1], 1) * sec, d = base * m;
      return { q: `L’abaque donne une distance ${to ? 'de décollage (passage 15 m)' : 'd’atterrissage (depuis 15 m)'} de <b>${base} m</b>. Conditions : <b>${f.map(x => x[0]).join(', ')}</b>. Avec la marge de sécurité, quelle distance retiens-tu ?`,
        type: 'num', ans: d, tol: d * .03, unit: 'm', memo: 'coef',
        steps: step(...f.map(x => `${x[0]} : × ${fr(x[1], 2)}`), `marge de sécurité ${to ? 'décollage' : 'atterrissage'} : × ${fr(sec, 2)}`, `Les coefficients se multiplient : ${base} × ${[...f.map(x => fr(x[1], 2)), fr(sec, 2)].join(' × ')} = <b>${fr(d, 0)} m</b>.`, `Compare à la ${to ? 'TODA' : 'LDA'} de la VAC.`) };
    } },
    { id: 'c-zd', th: 'alti', t: 'Altitude densité', gen() {
      const el = rnd(100, 1500, 50), q = rnd(998, 1028), t = rnd(10, 35);
      const zp = el + (1013 - q) * 28, ts = 15 - 2 * zp / 1000, zd = zp + 120 * (t - ts);
      return { q: `Terrain à <b>${el} ft</b>, QNH <b>${q}</b>, température <b>${t} °C</b>. Altitude densité ?`,
        type: 'num', ans: zd, tol: 250, unit: 'ft', memo: 'zd',
        steps: step(`Zp = ${el} + (1013 − ${q}) × 28 = ${fr(zp, 0)} ft.`, `T standard = 15 − 2 × ${fr(zp / 1000, 2)} = ${fr(ts)} °C → écart ${t - ts >= 0 ? '+' : ''}${fr(t - ts)} °C.`, `Zd = Zp + 120 × écart = ${fr(zp, 0)} + 120 × ${fr(t - ts)} ≈ <b>${fr(zd, 0)} ft</b>.`) };
    } },
    { id: 'c-cal', th: 'alti', t: 'Erreur de calage', gen() {
      const qnh = rnd(995, 1030), set = pick([1013, qnh + rnd(5, 12), qnh - rnd(5, 12)]), ind = pick([1500, 2000, 2500, 3000]);
      if (set === qnh) return CALC.find(x => x.id === 'c-cal').gen();
      const tr = ind - (set - qnh) * 28;
      return { q: `Ton altimètre est calé sur <b>${set}</b> alors que le QNH est <b>${qnh}</b>. Il indique <b>${ind} ft</b>. Quelle est ton altitude réelle ?`,
        type: 'num', ans: tr, tol: 40, unit: 'ft', memo: 'calages',
        steps: step(`Écart de calage : ${set} − ${qnh} = ${set - qnh > 0 ? '+' : ''}${set - qnh} hPa, soit ${Math.abs(set - qnh) * 28} ft (1 hPa ≈ 28 ft).`, `Calé ${set > qnh ? 'trop haut' : 'trop bas'} → l’altimètre ${set > qnh ? '<b>surestime</b> : tu es plus bas' : 'sous-estime : tu es plus haut'}.`, `Altitude réelle = ${ind} ${set > qnh ? '−' : '+'} ${Math.abs(set - qnh) * 28} = <b>${tr} ft</b>.`) };
    } },
    { id: 'c-semi', th: 'alti', t: 'Niveau semi-circulaire', gen() {
      const rm = rnd(1, 359), east = rm < 180, base = pick([3000, 5000, 7000]);
      const good = east ? base + 500 : base + 1500, bad = east ? base + 1500 : base + 500;
      return { q: `Route magnétique <b>${d3(rm)}°</b>, tu veux croiser au-dessus de 3 000 ft, vers <b>${base + 1000} ft</b>. Quelle altitude choisis-tu ?`,
        type: 'choice', choices: shuffle([`${good} ft`, `${bad} ft`, `${base + 1000} ft`]), ans: `${good} ft`, memo: 'semi',
        steps: step(`Rm ${d3(rm)}° → ${east ? '000–179° : <b>impair</b> + 500' : '180–359° : <b>pair</b> + 500'}.`, `Donc <b>${good} ft</b>. Mémo : « Est impair ».`) };
    } },
    { id: 'c-base', th: 'wx', t: 'Base des cumulus', gen() {
      const t = rnd(10, 28), td = t - rnd(3, 12), b = (t - td) * 400;
      return { q: `METAR : <b>${String(t).padStart(2, '0')}/${String(td).padStart(2, '0')}</b>. Base estimée des cumulus au-dessus du terrain ?`,
        type: 'num', ans: b, tol: 150, unit: 'ft', memo: 'base',
        steps: step(`Écart T − Td = ${t} − ${td} = ${t - td} °C.`, `Base ≈ ${t - td} × 400 = <b>${b} ft</b> sol.`) };
    } },
    { id: 'c-fuel', th: 'fuel', t: 'Carburant mini (règle du club)', gen() {
      const c = CONSO(), trip = rnd(25, 75), taxi = 10, integ = 10, alt = rnd(10, 25), res = 45, min = taxi + trip + integ + alt + res, l = min * c / 60;
      return { q: `Étape de <b>${trip} min</b>, roulage <b>${taxi} min</b>, intégration <b>${integ} min</b>, dégagement <b>${alt} min</b>, conso <b>${c} L/h</b>, réserve du club. Carburant minimum au départ ?`,
        type: 'num', ans: l, tol: 1.5, unit: 'L', memo: 'bilan',
        steps: step(`Réserve club : 45 min au retour, moteur coupé.`, `Total : ${taxi} + ${trip} + ${integ} + ${alt} + 45 = ${min} min.`, `Litres = ${min} × ${c} / 60 = <b>${fr(l)} L</b> (arrondis au-dessus).`) };
    } },
    { id: 'c-endu', th: 'fuel', t: 'Autonomie avant la réserve', gen() {
      const c = CONSO(), l = rnd(40, 110, 5), endu = l * 60 / c, ok = endu - 45;
      return { q: `Il te reste <b>${l} L</b> après le décollage, conso <b>${c} L/h</b>. Combien de minutes peux-tu encore voler en gardant les 45 min du club ?`,
        type: 'num', ans: ok, tol: 2, unit: 'min', memo: 'bilan',
        steps: step(`Autonomie totale = ${l} × 60 / ${c} = ${fr(endu, 0)} min.`, `Moins la réserve club : ${fr(endu, 0)} − 45 = <b>${fr(ok, 0)} min</b> (intégration et dégagement compris).`) };
    } },
    { id: 'c-kg', th: 'fuel', t: 'Litres ↔ kg (AVGAS)', gen() {
      const l = rnd(20, 118);
      return Math.random() < .5
        ? { q: `Combien pèsent <b>${l} L</b> d’AVGAS ?`, type: 'num', ans: l * .72, tol: 1, unit: 'kg', memo: 'bilan', steps: step(`AVGAS ≈ 0,72 kg/L → ${l} × 0,72 = <b>${fr(l * .72)} kg</b>.`) }
        : { q: `Tu peux encore embarquer <b>${fr(l * .72, 0)} kg</b>. Combien de litres d’AVGAS ça représente ?`, type: 'num', ans: Math.round(l * .72) / .72, tol: 1.5, unit: 'L', memo: 'bilan', steps: step(`L = kg / 0,72 = ${fr(l * .72, 0)} / 0,72 = <b>${fr(Math.round(l * .72) / .72)} L</b>.`) };
    } },
    { id: 'c-mc', th: 'mc', t: 'Devis de masse et centrage', gen() {
      const a = AC(); if (!a) return CALC[0].gen();
      const dens = a.fuel.density || .72;
      const load = {}; a.stations.forEach(s => { load[s.id] = s.id === 'pilot' ? rnd(60, 95) : /bag/.test(s.id) ? rnd(0, Math.min(20, s.max || 20)) : pick([0, rnd(55, 95)]); });
      const fuelL = rnd(40, a.fuel.capacity, 2);
      const rows = [['Avion vide', a.emptyMass, a.emptyArm]].concat(a.stations.map(s => [s.label, load[s.id], s.arm]), [[`Carburant ${fuelL} L × ${fr(dens, 2)}`, fuelL * dens, a.fuel.arm]]);
      const m = rows.reduce((s, r) => s + r[1], 0), mo = rows.reduce((s, r) => s + r[1] * r[2], 0), cg = mo / m;
      const inEnv = (x, y) => { const P = a.envelope; let ins = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins; } return ins; };
      const ok = m <= a.mtow && inEnv(cg, m);
      const tbl = `<table class="tbl mm-t num"><thead><tr><th>Poste</th><th>Masse</th><th>Bras</th><th>Moment</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r[0]}</td><td>${fr(r[1])}</td><td>${r[2].toFixed(3).replace('.', ',')}</td><td>${fr(r[1] * r[2])}</td></tr>`).join('')}<tr><td><b>Total</b></td><td><b>${fr(m)}</b></td><td></td><td><b>${fr(mo)}</b></td></tr></tbody></table>`;
      const enon = `Avion ${a.id} : vide <b>${a.emptyMass} kg</b> à <b>${a.emptyArm.toFixed(3).replace('.', ',')} m</b>. ` + a.stations.map(s => `${s.label} <b>${load[s.id]} kg</b> (bras ${s.arm.toFixed(2).replace('.', ',')} m)`).join(', ') + `, carburant <b>${fuelL} L</b> (bras ${a.fuel.arm.toFixed(2).replace('.', ',')} m, 0,72 kg/L).`;
      const v = pick(['m', 'cg', 'cg', 'ok']);
      const common = [`Moment = masse × bras pour chaque poste :<div class="mm-tw">${tbl}</div>`, `Masse totale = ${fr(m)} kg (max ${a.mtow} kg).`, `CG = Σ moments / masse = ${fr(mo)} / ${fr(m)} = <b>${cg.toFixed(3).replace('.', ',')} m</b>.`];
      if (v === 'm') return { q: enon + ' <br>Masse au décollage ?', type: 'num', ans: m, tol: 1.5, unit: 'kg', memo: 'mcprinc', steps: step(...common) };
      if (v === 'cg') return { q: enon + ' <br>Position du centre de gravité (en m, 3 décimales) ?', type: 'num', ans: cg, tol: 0.004, unit: 'm', dec: 3, memo: 'mcprinc', steps: step(...common) };
      return { q: enon + ' <br>Le chargement est-il dans l’enveloppe au décollage ?', type: 'choice', choices: ['Oui, masse et centrage OK', 'Non'], ans: ok ? 'Oui, masse et centrage OK' : 'Non', memo: 'mcprinc',
        steps: step(...common, `Le point (${cg.toFixed(3).replace('.', ',')} m ; ${fr(m, 0)} kg) est ${ok ? '<b>dans</b>' : '<b>hors de</b>'} l’enveloppe${m > a.mtow ? ' (masse max dépassée)' : ''}.`, `Refais le calcul à l’atterrissage avec le carburant brûlé.`) };
    } },
    { id: 'c-conv', th: 'nav', t: 'Conversions', gen() {
      const v = pick(['nmkm', 'ftm', 'ktkmh', 'mft']), x = v === 'nmkm' ? rnd(5, 60) : v === 'ftm' ? rnd(10, 60) * 100 : v === 'ktkmh' ? rnd(60, 140, 5) : rnd(300, 2500, 50);
      const D = { nmkm: [`${x} NM en km ?`, x * 1.852, 'km', '1 NM = 1,852 km'], ftm: [`${x} ft en mètres ?`, x * .3048, 'm', '1 ft = 0,3048 m (≈ ft × 0,3)'], ktkmh: [`${x} kt en km/h ?`, x * 1.852, 'km/h', '1 kt = 1,852 km/h'], mft: [`Une piste de ${x} m, ça fait combien de ft ?`, x / .3048, 'ft', '1 m ≈ 3,28 ft'] }[v];
      return { q: D[0], type: 'num', ans: D[1], tol: D[1] * .03, unit: D[2], memo: 'conv', steps: step(`${D[3]} → <b>${fr(D[1], 0)} ${D[2]}</b>.`) };
    } }
  ];

  // ================= CONNAISSANCES =================
  // [id, thème, question, bonne réponse, [mauvaises], explication, fiche]
  const KNOW = [
    ['k-ventvrai', 'nav', 'Le vent d’un METAR ou d’un TAF est donné par rapport au…', 'Nord vrai', ['Nord magnétique', 'Nord compas'], 'METAR, TAF, WINTEM, TEMSI : vrai. ATIS, tour, AFIS : magnétique.', 'chaine'],
    ['k-ventatis', 'nav', 'Le vent annoncé par l’ATIS ou la tour est…', 'Magnétique', ['Vrai', 'Géographique'], 'Il est donné par rapport au nord magnétique, comme les QFU de piste.', 'chaine'],
    ['k-estmoins', 'nav', 'Déclinaison 2° Est. Pour passer de la route vraie à la route magnétique, tu…', 'Retires 2°', ['Ajoutes 2°', 'Ne changes rien'], '« Est moins, Ouest plus » : Rm = Rv − Dm.', 'chaine'],
    ['k-sens', 'nav', 'Vent de gauche : le cap magnétique est…', 'Plus petit que la route (on corrige à gauche)', ['Plus grand que la route', 'Égal à la route'], 'On corrige toujours du côté d’où vient le vent.', 'derive'],
    ['k-xmax', 'nav', 'La dérive est maximale quand le vent vient…', 'Pile de travers (90°)', ['De face', 'De 45°'], 'X = Xmax × sin α, maximal pour α = 90°.', 'derive'],
    ['k-fb', 'nav', 'À 120 kt, le facteur de base vaut…', '0,5 min par NM', ['2 min par NM', '1,2 min par NM'], 'Fb = 60 / Vp = 60 / 120 = 0,5.', 'temps'],
    ['k-160', 'nav', 'Règle du 1/60 : 1° d’erreur de cap donne environ…', '1 NM d’écart après 60 NM', ['1 NM d’écart après 10 NM', '6 NM d’écart après 60 NM'], 'Écart angulaire = 60 × écart / distance.', 'recal'],
    ['k-tc', 'nav', 'Avec du vent de face, le temps corrigé est…', 'Plus long que le temps sans vent', ['Plus court', 'Identique'], 'Vs = Vp − Ve diminue, donc le temps augmente.', 'temps'],
    ['k-qnh', 'alti', 'Altimètre calé au QNH, il indique…', 'L’altitude (au-dessus de la mer)', ['La hauteur au-dessus du terrain', 'Le niveau de vol'], 'QNH → altitude, QFE → hauteur, 1013 → niveau.', 'calages'],
    ['k-hpa', 'alti', '1 hPa correspond à environ…', '28 ft', ['10 ft', '100 ft'], 'Valeur à retenir pour les erreurs de calage.', 'calages'],
    ['k-chaud', 'alti', 'Tu voles vers une zone de basse pression sans recaler l’altimètre. Tu es…', 'Plus bas que ce qu’indique l’altimètre', ['Plus haut', 'À l’altitude affichée'], '« Du haut vers le bas, attention en bas. »', 'calages'],
    ['k-froid', 'alti', 'Par temps très froid, l’altimètre…', 'Surestime l’altitude', ['Sous-estime l’altitude', 'Est exact'], 'L’air froid est plus dense : tu es plus bas qu’affiché.', 'calages'],
    ['k-semi', 'alti', 'Route magnétique 090°, au-dessus de 3 000 ft. Quelle altitude ?', '3 500 ft', ['4 500 ft', '4 000 ft'], '000–179° : impair + 500. « Est impair ».', 'semi'],
    ['k-mini', 'alti', 'Hors agglomération, la hauteur minimale de survol est de…', '500 ft', ['1 000 ft', '300 ft'], '500 ft au-dessus du sol ou de l’obstacle le plus haut à moins de 150 m.', 'mini'],
    ['k-zd', 'alti', 'Chaleur et altitude du terrain élevée :', 'Décollage plus long, montée plus faible', ['Décollage plus court', 'Aucun effet'], 'Altitude densité élevée : moteur, hélice et aile portent moins.', 'zd'],
    ['k-bkn', 'wx', 'BKN dans un METAR signifie…', '5 à 7 octas (plafond)', ['1 à 2 octas', '3 à 4 octas'], 'FEW 1–2, SCT 3–4, BKN 5–7, OVC 8. BKN et OVC font le plafond.', 'metar'],
    ['k-cavok', 'wx', 'CAVOK veut dire notamment…', 'Visibilité ≥ 10 km, pas de nuage sous 5 000 ft, pas de CB', ['Ciel totalement dégagé', 'Visibilité ≥ 5 km'], 'Il peut y avoir des nuages au-dessus de 5 000 ft.', 'metar'],
    ['k-br', 'wx', 'BR dans un METAR, c’est…', 'De la brume (visibilité ≥ 1 000 m)', ['Du brouillard', 'De la bruine'], 'FG = brouillard (< 1 000 m), DZ = bruine.', 'metar'],
    ['k-tempo', 'wx', 'TEMPO dans un TAF signifie…', 'Variations temporaires de moins d’une heure chacune', ['Changement définitif', 'Probabilité de 30 %'], 'BECMG = évolution durable, FM = à partir de.', 'taf'],
    ['k-vmc', 'wx', 'Sous le FL100 en espace contrôlé, la visibilité VMC minimale est…', '5 km', ['1 500 m', '8 km'], '8 km au-dessus du FL100. Distance aux nuages : 1 500 m / 1 000 ft.', 'vmc'],
    ['k-ctr', 'wx', 'Pour entrer en VFR dans une CTR (hors VFR spécial), il faut au sol…', 'Visibilité ≥ 5 km et plafond ≥ 1 500 ft', ['Visibilité ≥ 1 500 m et plafond ≥ 600 ft', 'CAVOK'], 'En dessous, seulement en VFR spécial sur clairance.', 'vmc'],
    ['k-givre', 'wx', 'Le givrage carburateur est le plus probable…', 'En air humide, même par +20 °C, à puissance réduite', ['Seulement sous 0 °C', 'Seulement en nuage'], 'Risque de −10 à +30 °C en air humide, surtout en descente.', 'base'],
    ['k-sq76', 'radio', 'Code transpondeur en panne radio ?', '7600', ['7700', '7000'], '7000 VFR, 7600 panne radio, 7700 détresse, 7500 intervention illicite.', 'xpdr'],
    ['k-sq77', 'radio', 'Code transpondeur en détresse ?', '7700', ['7600', '7500'], 'Avec un message MAYDAY sur la fréquence en cours ou 121,5.', 'xpdr'],
    ['k-mayday', 'radio', 'PAN PAN signifie…', 'Urgence, sans danger immédiat', ['Détresse, danger grave et imminent', 'Panne radio'], 'MAYDAY = détresse, PAN PAN = urgence.', 'urg'],
    ['k-121', 'radio', 'Fréquence internationale de détresse ?', '121,5', ['123,5', '118,0'], 'Veillée en permanence.', 'urg'],
    ['k-coll', 'radio', 'Lequel doit être collationné ?', 'Le QNH', ['« Trafic à 2 heures »', 'Le vent'], 'Clairances, pistes, QNH, codes, fréquences, caps, altitudes, vitesses.', 'contact'],
    ['k-integ', 'radio', 'Intégration standard sur un terrain non contrôlé :', 'Verticale 500 ft au-dessus du tour de piste le plus haut', ['Directement en finale', 'Verticale à l’altitude du tour de piste'], 'Puis descente côté non engagé et entrée en vent arrière (sauf VAC).', 'autoinfo'],
    ['k-lisib', 'radio', '« Je vous reçois 5 » signifie…', 'Parfaitement lisible', ['Illisible', 'Lisible par instants'], 'Échelle de 1 (illisible) à 5.', 'contact'],
    ['k-classeD', 'regl', 'En classe D, en VFR, il faut…', 'Une clairance et le contact radio', ['Rien de particulier', 'Seulement le transpondeur'], 'C et D : clairance + radio. E : sans clairance (sauf RMZ/TMZ). G : libre.', 'classes'],
    ['k-classeA', 'regl', 'Le vol VFR en classe A est…', 'Interdit', ['Autorisé sur clairance', 'Libre'], 'Classe A : IFR uniquement.', 'classes'],
    ['k-zoneR', 'regl', 'Une zone R active, c’est…', 'Interdite à la pénétration sauf autorisation', ['Pénétrable librement', 'Toujours interdite même inactive'], 'P interdite, R réglementée (selon activité), D dangereuse.', 'classes'],
    ['k-rmz', 'regl', 'Dans une RMZ, il faut…', 'Être en contact radio', ['Avoir une clairance', 'Rien'], 'RMZ = radio obligatoire, TMZ = transpondeur obligatoire.', 'classes'],
    ['k-jour', 'regl', 'Le VFR de jour en France va…', 'De 30 min avant le lever à 30 min après le coucher', ['Du lever au coucher', 'De 1 h avant à 1 h après'], 'Au-delà, c’est la nuit aéronautique.', 'heure'],
    ['k-docs', 'regl', 'Lequel n’est PAS un document de l’avion ?', 'Le certificat médical', ['Le certificat de navigabilité', 'La licence de station radio'], 'Le médical est un document du pilote.', 'docs'],
    ['k-club45', 'fuel', 'Règle du club : au retour, moteur coupé, il doit rester…', '45 min de carburant', ['30 min', '10 min'], 'Plus strict que le minimum légal de jour (30 min).', 'bilan'],
    ['k-avgas', 'fuel', 'Masse volumique de l’AVGAS ?', '0,72 kg/L', ['1 kg/L', '0,52 kg/L'], '100 L ≈ 72 kg.', 'bilan'],
    ['k-cgar', 'mc', 'Un centrage trop arrière rend l’avion…', 'Instable, décrochage et vrille plus dangereux', ['Lourd du nez', 'Plus stable'], 'Centrage avant : lourd du nez, arrondi difficile.', 'mcprinc'],
    ['k-moment', 'mc', 'Le moment d’un poste de chargement, c’est…', 'Masse × bras de levier', ['Masse / bras de levier', 'Masse + bras de levier'], 'CG = Σ moments / Σ masses.', 'mcprinc'],
    ['k-mcatt', 'mc', 'Pourquoi refaire le centrage à l’atterrissage ?', 'Le carburant brûlé déplace le CG', ['La masse augmente', 'Ce n’est pas utile'], 'Le CG doit rester dans l’enveloppe du début à la fin.', 'mcprinc'],
    ['k-toda', 'perf', 'La TODA, c’est…', 'La TORA plus le prolongement dégagé', ['La longueur d’atterrissage', 'La TORA plus le prolongement d’arrêt'], 'ASDA = TORA + prolongement d’arrêt. LDA = distance d’atterrissage.', 'dist'],
    ['k-herbe', 'perf', 'Herbe mouillée à l’atterrissage : coefficient indicatif ?', '× 1,35', ['× 1,05', '× 2'], 'Herbe sèche × 1,15, herbe mouillée × 1,35 (atterrissage).', 'coef'],
    ['k-sec', 'perf', 'Marge de sécurité indicative à l’atterrissage ?', '× 1,43', ['× 1,10', '× 1,33'], '× 1,33 au décollage, × 1,43 à l’atterrissage.', 'coef'],
    ['k-5015', 'perf', 'Si l’abaque ne le fait pas, tu comptes…', '50 % du vent de face, 150 % du vent arrière', ['100 % des deux', '150 % du vent de face'], 'Marge de prudence sur le vent.', 'vpiste'],
    ['k-xwind', 'perf', 'Le vent de travers se calcule avec…', 'V × sin (angle vent / piste)', ['V × cos (angle)', 'V / 2'], 'Le vent de face utilise le cosinus.', 'vpiste']
  ].map(([id, th, q, good, bad, ex, memo]) => ({ id, th, t: q, know: true, gen: () => ({ q: esc(q), type: 'choice', choices: shuffle([good, ...bad]), ans: good, memo, steps: `<p>${esc(ex)}</p>` }) }));

  const ALL = CALC.map(x => Object.assign({ know: false }, x)).concat(KNOW);

  // ================= suivi (maintien des connaissances) =================
  const loadS = () => { try { return Object.assign({ q: {}, days: [], best: 0 }, JSON.parse(localStorage.getItem(KEY))); } catch (e) { return { q: {}, days: [], best: 0 }; } };
  let ST = loadS();
  const saveS = () => { try { localStorage.setItem(KEY, JSON.stringify(ST)); } catch (e) { /* */ } };
  function record(id, ok) {
    const s = ST.q[id] || (ST.q[id] = { ok: 0, ko: 0, last: 0, box: 0 });
    if (ok) { s.ok++; s.box = Math.min(5, s.box + 1); } else { s.ko++; s.box = 0; }
    s.last = Date.now();
    const d = today(); if (!ST.days.includes(d)) { ST.days.push(d); ST.days = ST.days.slice(-120); }
    saveS();
  }
  function streak() { let n = 0; const d = new Date(); for (;;) { const k = d.toISOString().slice(0, 10); if (ST.days.includes(k)) { n++; d.setDate(d.getDate() - 1); } else break; } return n; }
  // poids : on revient sur ce qui est raté et sur ce qui n'a pas été vu depuis longtemps (boîtes de Leitner)
  function weight(x, calcBoost) {
    const s = ST.q[x.id];
    const due = s ? Math.min(4, (Date.now() - s.last) / 864e5 / (2 ** s.box)) : 2.5;
    return (1 + (s ? s.box === 0 && s.ko ? 3 : 0 : 0) + due) * (x.know ? 1 : calcBoost);
  }
  function pickN(pool, n, calcBoost) {
    const out = [], used = {};
    for (let i = 0; i < n && pool.length; i++) {
      const cand = pool.filter(x => (used[x.id] || 0) < (x.know ? 1 : 3));
      if (!cand.length) break;
      const w = cand.map(x => weight(x, calcBoost) / (1 + (used[x.id] || 0) * 3)), tot = w.reduce((a, b) => a + b, 0);
      let r = Math.random() * tot, k = 0; while (r > w[k]) { r -= w[k]; k++; }
      const x = cand[Math.min(k, cand.length - 1)]; used[x.id] = (used[x.id] || 0) + 1; out.push(x);
    }
    return out;
  }

  // ================= interface =================
  let mode = 'fiches', S = null; // S : session en cours
  let cfg = { th: Object.keys(THEMES), kind: 'mix', n: 10 };
  try { Object.assign(cfg, JSON.parse(localStorage.getItem('kf.quizcfg')) || {}); } catch (e) { /* */ }
  const saveCfg = () => { try { localStorage.setItem('kf.quizcfg', JSON.stringify(cfg)); } catch (e) { /* */ } };

  const CSS = `
.qz-switch { display: flex; gap: 6px; padding: 12px max(3vw, 14px) 0; max-width: 1240px; margin: 0 auto; width: 100%; }
.qz-switch button { flex: 1; max-width: 220px; min-height: 46px; border-radius: 12px; border: 1px solid var(--line); background: var(--surf); color: var(--ink); font: 700 16px 'Barlow', system-ui, sans-serif; cursor: pointer; }
.qz-switch button.on { background: var(--acc); border-color: var(--acc); color: #fff; }
#memo-quiz { gap: 16px; }
.qz-dash { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
.qz-kpi { padding: 12px 14px; border-radius: 12px; background: var(--surf); border: 1px solid var(--line); display: flex; flex-direction: column; }
.qz-kpi small { color: var(--muted); font-size: 13px; } .qz-kpi b { font: 700 28px var(--mono); }
.qz-bars { display: flex; flex-direction: column; gap: 6px; }
.qz-bar { display: grid; grid-template-columns: 170px 1fr 70px; gap: 10px; align-items: center; font-size: 14px; }
.qz-bar i { height: 10px; border-radius: 6px; background: var(--surf2); overflow: hidden; display: block; }
.qz-bar i span { display: block; height: 100%; border-radius: 6px; }
.qz-bar em { font-style: normal; font-family: var(--mono); color: var(--muted); text-align: right; }
.qz-opts { display: flex; flex-wrap: wrap; gap: 6px; }
.qz-opts button { min-height: 42px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--line); background: var(--surf); color: var(--ink); font: 600 14px 'Barlow', system-ui, sans-serif; cursor: pointer; }
.qz-opts button.on { border-color: var(--acc); background: color-mix(in srgb, var(--acc) 14%, var(--surf)); color: var(--acc); }
.qz-start { display: flex; flex-wrap: wrap; gap: 8px; }
.qz-start .btn { min-height: 52px; font-size: 16px; }
.qz-card { padding: 18px; border-radius: 16px; background: var(--surf); border: 1px solid var(--line); box-shadow: var(--shadow); display: flex; flex-direction: column; gap: 14px; }
.qz-top { display: flex; align-items: center; gap: 10px; font-size: 13px; color: var(--muted); }
.qz-top .qz-tag { padding: 3px 10px; border-radius: 999px; background: var(--surf2); color: var(--ink); font-weight: 600; }
.qz-prog { height: 6px; border-radius: 4px; background: var(--surf2); overflow: hidden; } .qz-prog span { display: block; height: 100%; background: var(--acc); }
.qz-q { font-size: 18px; line-height: 1.55; }
.qz-ans { display: flex; gap: 8px; flex-wrap: wrap; align-items: stretch; }
.qz-ans input { flex: 1 1 160px; max-width: 260px; min-height: 56px; border-radius: 12px; border: 2px solid var(--line); background: var(--bg); color: var(--ink); font: 700 26px var(--mono); padding: 0 14px; }
.qz-ans input:focus { outline: none; border-color: var(--acc); }
.qz-ans .u { align-self: center; font: 700 18px var(--mono); color: var(--muted); }
.qz-ans .btn { min-height: 56px; font-size: 17px; padding: 0 22px; }
.qz-ch { display: flex; flex-direction: column; gap: 8px; }
.qz-ch button { text-align: left; min-height: 54px; padding: 10px 16px; border-radius: 12px; border: 2px solid var(--line); background: var(--bg); color: var(--ink); font: 600 16px 'Barlow', system-ui, sans-serif; cursor: pointer; }
.qz-ch button:hover:not([disabled]) { border-color: var(--acc); }
.qz-ch button.good { border-color: var(--go); background: color-mix(in srgb, var(--go) 14%, var(--bg)); }
.qz-ch button.bad { border-color: var(--nogo); background: color-mix(in srgb, var(--nogo) 14%, var(--bg)); }
.qz-fb { padding: 14px 16px; border-radius: 12px; display: flex; flex-direction: column; gap: 8px; line-height: 1.5; }
.qz-fb.ok { background: color-mix(in srgb, var(--go) 13%, var(--surf2)); border-left: 5px solid var(--go); }
.qz-fb.ko { background: color-mix(in srgb, var(--nogo) 11%, var(--surf2)); border-left: 5px solid var(--nogo); }
.qz-fb h4 { margin: 0; font-size: 17px; }
.qz-steps { margin: 0; padding-left: 1.3em; display: flex; flex-direction: column; gap: 5px; }
.qz-fb .mm-tw { margin-top: 6px; }
.qz-nav { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.qz-nav .btn { min-height: 52px; font-size: 16px; }
.qz-res { font: 700 48px var(--mono); color: var(--acc); }
.qz-rev { display: flex; flex-direction: column; gap: 6px; }
.qz-rev div { padding: 8px 12px; border-radius: 10px; background: var(--surf2); font-size: 14px; display: flex; gap: 10px; }
.qz-rev b { flex: none; }
@media (max-width: 700px) { .qz-bar { grid-template-columns: 120px 1fr 56px; } .qz-q { font-size: 17px; } .qz-card { padding: 14px; } }`;

  function host() { return document.getElementById('memo-quiz'); }
  function ensure() {
    const v = document.getElementById('view-memo'), memo = document.getElementById('memo');
    if (!v || !memo) return false;
    if (!v.querySelector('.qz-switch')) {
      v.insertAdjacentHTML('afterbegin', '<div class="qz-switch"><button data-qzm="fiches" class="on">📘 Fiches</button><button data-qzm="quiz">🎯 Quiz</button></div>');
      const p = document.createElement('div'); p.className = 'page'; p.id = 'memo-quiz'; p.hidden = true; v.appendChild(p);
    }
    return true;
  }
  function setMode(m) {
    if (!ensure()) return;
    mode = m;
    document.querySelectorAll('[data-qzm]').forEach(b => b.classList.toggle('on', b.dataset.qzm === m));
    document.getElementById('memo').hidden = m !== 'fiches';
    host().hidden = m !== 'quiz';
    if (m === 'quiz') { if (!S) home(); }
  }

  // ---------- accueil ----------
  function home() {
    S = null;
    const h = host(); if (!h) return;
    const byTh = {}; Object.keys(THEMES).forEach(t => { byTh[t] = { ok: 0, ko: 0 }; });
    ALL.forEach(x => { const s = ST.q[x.id]; if (s) { byTh[x.th].ok += s.ok; byTh[x.th].ko += s.ko; } });
    const tot = Object.values(byTh).reduce((a, b) => ({ ok: a.ok + b.ok, ko: a.ko + b.ko }), { ok: 0, ko: 0 });
    const weak = ALL.filter(x => { const s = ST.q[x.id]; return s && s.ko && s.box === 0; });
    const col = p => p >= .8 ? 'var(--go)' : p >= .6 ? 'var(--warn)' : 'var(--nogo)';
    h.innerHTML = `
      <section class="panel"><h3>Maintien des connaissances</h3>
        <div class="qz-dash">
          <div class="qz-kpi"><small>Réponses</small><b>${tot.ok + tot.ko}</b></div>
          <div class="qz-kpi"><small>Réussite</small><b>${tot.ok + tot.ko ? Math.round(100 * tot.ok / (tot.ok + tot.ko)) + ' %' : '—'}</b></div>
          <div class="qz-kpi"><small>Jours d’affilée</small><b>${streak()} 🔥</b></div>
          <div class="qz-kpi"><small>À revoir</small><b>${weak.length}</b></div>
        </div>
        <div class="qz-bars">${Object.entries(THEMES).map(([k, l]) => { const s = byTh[k], n = s.ok + s.ko, p = n ? s.ok / n : 0; return `<div class="qz-bar"><span>${l}</span><i><span style="width:${n ? Math.max(4, p * 100) : 0}%;background:${col(p)}"></span></i><em>${n ? Math.round(p * 100) + ' %' : '—'}</em></div>`; }).join('')}</div>
      </section>
      <section class="panel"><h3>Nouvelle série</h3>
        <div class="kn-sub muted small">Thèmes</div>
        <div class="qz-opts" id="qz-th">${Object.entries(THEMES).map(([k, l]) => `<button data-th="${k}" class="${cfg.th.includes(k) ? 'on' : ''}">${l}</button>`).join('')}</div>
        <div class="muted small">Type de questions</div>
        <div class="qz-opts" id="qz-kind">${[['mix', 'Surtout des calculs'], ['calc', 'Calculs seulement'], ['know', 'Connaissances seulement']].map(([k, l]) => `<button data-kind="${k}" class="${cfg.kind === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        <div class="muted small">Nombre de questions</div>
        <div class="qz-opts" id="qz-n">${[5, 10, 20].map(n => `<button data-n="${n}" class="${cfg.n === n ? 'on' : ''}">${n}</button>`).join('')}</div>
        <div class="qz-start">
          <button class="btn primary" data-qz="go">▶ Commencer</button>
          ${weak.length ? `<button class="btn" data-qz="weak">🔁 Revoir mes erreurs (${weak.length})</button>` : ''}
          <button class="btn ghost" data-qz="day">☀ Série du jour (10, tous thèmes)</button>
        </div>
        <p class="muted small">Les exercices de calcul changent de valeurs à chaque fois, avec la correction étape par étape. Le quiz revient plus souvent sur ce que tu rates et sur ce que tu n’as pas revu depuis longtemps.</p>
      </section>
      ${tot.ok + tot.ko ? '<p class="muted small"><a href="#" data-qz="reset">Remettre les statistiques à zéro</a></p>' : ''}`;
  }

  // ---------- session ----------
  function start(list) {
    if (!list.length) { window.KFAPP && KFAPP.toast('Choisis au moins un thème'); return; }
    S = { list: list.map(x => ({ x, g: x.gen() })), i: 0, good: 0, done: false, miss: [] };
    show();
  }
  function poolFor(kind, th) { return ALL.filter(x => th.includes(x.th) && (kind === 'calc' ? !x.know : kind === 'know' ? x.know : true)); }
  function show() {
    const h = host(), it = S.list[S.i], g = it.g;
    const inputHtml = g.type === 'choice'
      ? `<div class="qz-ch">${g.choices.map(c => `<button data-ch="${esc(c)}">${esc(c)}</button>`).join('')}</div>`
      : `<form class="qz-ans" id="qz-form"><input id="qz-in" ${g.type === 'time' ? 'inputmode="numeric" placeholder="hh:mm"' : 'inputmode="decimal" placeholder="?"'} autocomplete="off"><span class="u">${esc(g.unit || '')}</span><button class="btn primary" type="submit">Valider</button></form>`;
    h.innerHTML = `<div class="qz-card">
      <div class="qz-top"><span class="qz-tag">${THEMES[it.x.th]}</span><span>${it.x.know ? 'Connaissance' : '🧮 ' + esc(it.x.t)}</span><span style="margin-left:auto">${S.i + 1} / ${S.list.length}</span></div>
      <div class="qz-prog"><span style="width:${S.i / S.list.length * 100}%"></span></div>
      <div class="qz-q">${g.q}</div>
      ${inputHtml}
      <div id="qz-fb"></div>
      <div class="qz-nav"><button class="btn ghost" data-qz="quit">✕ Arrêter</button>${!it.x.know ? '<button class="btn ghost" data-qz="skip">Je ne sais pas, montre-moi</button>' : ''}</div>
    </div>`;
    const inp = document.getElementById('qz-in'); if (inp) setTimeout(() => inp.focus({ preventScroll: true }), 50);
    h.scrollIntoView({ block: 'start' });
  }
  function parse(v, type) {
    v = String(v).trim().replace(',', '.');
    if (type === 'time') { const m = v.match(/^(\d{1,2})\s*[:hH. ]?\s*(\d{2})$/); return m ? +m[1] * 60 + +m[2] : NaN; }
    return parseFloat(v.replace(/[^\d.\-]/g, ''));
  }
  function check(given) {
    const it = S.list[S.i], g = it.g; if (it.done) return;
    let ok, shown;
    if (g.type === 'choice') { ok = given === g.ans; shown = esc(g.ans); }
    else {
      const v = parse(given, g.type);
      if (!Number.isFinite(v) && given !== null) { const i = document.getElementById('qz-in'); i && (i.style.borderColor = 'var(--warn)'); return; }
      ok = given !== null && (g.type === 'dir' ? Math.abs(ang(v, g.ans)) <= g.tol : g.type === 'time' ? Math.abs(v - g.ans) <= g.tol : Math.abs(v - g.ans) <= g.tol);
      shown = g.type === 'dir' ? d3(g.ans) + '°' : g.type === 'time' ? hhmm(g.ans) + ' UTC' : fr(g.ans, g.dec || (Math.abs(g.ans) >= 100 ? 0 : 1)) + ' ' + esc(g.unit || '');
    }
    it.done = true; it.ok = ok; if (ok) S.good++; else S.miss.push(it);
    record(it.x.id, ok);
    if (g.type === 'choice') document.querySelectorAll('.qz-ch button').forEach(b => { b.disabled = true; if (b.dataset.ch === g.ans) b.classList.add('good'); else if (b.dataset.ch === given) b.classList.add('bad'); });
    else { const i = document.getElementById('qz-in'); if (i) { i.disabled = true; i.style.borderColor = ok ? 'var(--go)' : 'var(--nogo)'; } const sb = document.querySelector('#qz-form button'); if (sb) sb.disabled = true; }
    const tolTxt = g.type !== 'choice' && !it.x.know && g.tol ? ` <span class="muted small">(tolérance ± ${g.type === 'time' ? g.tol + ' min' : fr(g.tol, g.dec || 1) + ' ' + esc(g.unit || '')})</span>` : '';
    document.getElementById('qz-fb').innerHTML = `<div class="qz-fb ${ok ? 'ok' : 'ko'}"><h4>${ok ? '✓ Juste' : given === null ? 'Réponse : ' + shown : '✗ Pas tout à fait : ' + shown}${ok ? ' : ' + shown : ''}${tolTxt}</h4>${g.steps}${g.memo ? `<a class="mm-go" href="#memo-${g.memo}">→ Revoir la fiche</a>` : ''}</div>`;
    const nav = document.querySelector('.qz-nav');
    nav.innerHTML = `<button class="btn primary" data-qz="next">${S.i + 1 < S.list.length ? 'Question suivante ▶' : 'Voir le résultat'}</button><button class="btn ghost" data-qz="quit">✕ Arrêter</button>`;
    nav.querySelector('[data-qz=next]').focus({ preventScroll: true });
  }
  function end() {
    const h = host(), n = S.list.length, p = S.good / n;
    h.innerHTML = `<div class="qz-card">
      <div class="qz-res">${S.good} / ${n}</div>
      <p class="qz-q">${p === 1 ? 'Sans faute. 👏' : p >= .8 ? 'Très bien, quelques détails à revoir.' : p >= .5 ? 'Correct, mais revois les points ci-dessous.' : 'À retravailler : relis les fiches et refais une série.'}</p>
      ${S.miss.length ? `<div class="qz-rev">${S.miss.map(m => `<div><b>${THEMES[m.x.th].split(' ')[0]}</b><span>${esc(m.x.know ? m.x.t : m.x.t)}</span>${m.g.memo ? `<a class="mm-go" style="margin-left:auto" href="#memo-${m.g.memo}">fiche</a>` : ''}</div>`).join('')}</div>` : ''}
      <div class="qz-nav"><button class="btn primary" data-qz="again">↻ Nouvelle série</button>${S.miss.length ? '<button class="btn" data-qz="redo">🔁 Refaire mes erreurs</button>' : ''}<button class="btn ghost" data-qz="home">Tableau de bord</button></div>
    </div>`;
    S.done = true;
  }

  // ---------- événements ----------
  document.addEventListener('click', e => {
    const m = e.target.closest('[data-qzm]'); if (m) { setMode(m.dataset.qzm); return; }
    if (!host() || !host().contains(e.target)) return;
    const th = e.target.closest('[data-th]'); if (th) { const k = th.dataset.th; cfg.th = cfg.th.includes(k) ? cfg.th.filter(x => x !== k) : cfg.th.concat(k); th.classList.toggle('on'); saveCfg(); return; }
    const kd = e.target.closest('[data-kind]'); if (kd) { cfg.kind = kd.dataset.kind; document.querySelectorAll('[data-kind]').forEach(b => b.classList.toggle('on', b === kd)); saveCfg(); return; }
    const nn = e.target.closest('[data-n]'); if (nn) { cfg.n = +nn.dataset.n; document.querySelectorAll('#qz-n [data-n]').forEach(b => b.classList.toggle('on', b === nn)); saveCfg(); return; }
    const ch = e.target.closest('[data-ch]'); if (ch && S && !ch.disabled) { check(ch.dataset.ch); return; }
    const a = e.target.closest('[data-qz]'); if (!a) return;
    e.preventDefault();
    const v = a.dataset.qz;
    if (v === 'go') start(pickN(poolFor(cfg.kind, cfg.th), cfg.n, cfg.kind === 'mix' ? 2.2 : 1));
    if (v === 'day') start(pickN(ALL, 10, 2.2));
    if (v === 'weak') { const w = ALL.filter(x => { const s = ST.q[x.id]; return s && s.ko && s.box === 0; }); start(shuffle(w).slice(0, 20)); }
    if (v === 'skip') check(null);
    if (v === 'next') { S.i++; if (S.i >= S.list.length) end(); else show(); }
    if (v === 'quit' || v === 'home') home();
    if (v === 'again') start(pickN(poolFor(cfg.kind, cfg.th), cfg.n, cfg.kind === 'mix' ? 2.2 : 1));
    if (v === 'redo') start(S.miss.map(m => m.x));
    if (v === 'reset') { if (a.dataset.armed) { ST = { q: {}, days: [], best: 0 }; saveS(); home(); } else { a.dataset.armed = '1'; a.textContent = 'Clique encore pour confirmer la remise à zéro'; } }
  });
  document.addEventListener('submit', e => { if (e.target.id === 'qz-form') { e.preventDefault(); check(document.getElementById('qz-in').value); } });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !S || !host() || host().hidden) return;
    const nx = host().querySelector('[data-qz=next]'); if (nx && document.activeElement !== document.getElementById('qz-in')) { e.preventDefault(); nx.click(); }
  });
  function onHash() {
    if (!location.hash.startsWith('#memo')) return;
    setTimeout(() => { if (!ensure()) return; if (location.hash === '#memo-quiz') setMode('quiz'); else if (location.hash.startsWith('#memo-')) setMode('fiches'); else setMode(mode); }, 40);
  }
  window.addEventListener('hashchange', onHash);
  function init() {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    let n = 0; const t = setInterval(() => { if (ensure() || ++n > 40) { clearInterval(t); onHash(); } }, 150);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.KFQUIZ = { start: () => setMode('quiz'), count: () => ({ calc: CALC.length, know: KNOW.length }), all: ALL };
})();
