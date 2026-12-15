/* KeyFlight Prep — log de navigation au format du club (A4 paysage), prérempli depuis la nav.
   Reprend la grille du « Log nav ACCM » : altitudes, routes et caps, temps, reports, heures, radio, mémo. */
'use strict';
(function () {
  const A = () => window.KFAPP;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const d3 = v => Number.isFinite(v) ? String(Math.round(((v % 360) + 360) % 360) || 360).padStart(3, '0') : '';
  const hm = t => { if (!t) return ''; const d = new Date(t); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); };
  const r1 = v => Number.isFinite(v) ? (Math.round(v * 10) / 10).toString().replace('.', ',') : '';
  const nm = p => p.icao || p.name;
  const clean = n => String(n || '').replace(/\s+(airfield|airport|aerodrome|aérodrome)$/i, '').split(/[-–]/)[0].trim();
  const short = s => String(s || '').replace(/^(APP|TWR|AFIS|FIS|ACS|A\/A)\s+/, '').replace(/\s*\(SIV\)$/, '').replace(/[A-ZÀ-Ý][A-ZÀ-Ý'-]+/g, w => w[0] + w.slice(1).toLowerCase());

  // opts (débriefing) : pts = route du vol, dep = heure de décollage réelle, real = heures réelles de passage
  function lognav(opts) {
    const app = A(), S = app.S;
    if (!opts || !opts.pts) return build(app, S, app.params(), {});
    const keep = S.pts; S.pts = opts.pts;
    try { const p = app.params(); if (opts.dep) p.dep = new Date(opts.dep); return build(app, S, p, opts); } finally { S.pts = keep; }
  }
  function build(app, S, p, opts) {
    if (S.pts.length < 2) { app.toast('Trace ta route d’abord'); return; }
    const real = opts.real || [];
    const res = KF.computeLog(S.pts, p), st = app.mbState(), ac = app.ac();
    const plan = window.KFG ? KFG.freqPlan() : null;
    const dep = S.pts[0], arr = S.pts[S.pts.length - 1];
    const ad = i => app.AD.byId[i];
    const depN = dep.icao && ad(dep.icao) ? clean(ad(dep.icao).n) : nm(dep), arrN = arr.icao && ad(arr.icao) ? clean(ad(arr.icao).n) : nm(arr);
    // fréquence de contact à une distance donnée de la route
    let dAcc = 0; const atD = [0];
    res.legs.forEach(lg => { dAcc += lg.dist; atD.push(dAcc); });
    const fqAt = d => { if (!plan) return null; return plan.segs.find(sg => d >= sg.d0 - 0.01 && d <= sg.d1 + 0.01) || plan.segs[plan.segs.length - 1]; };
    const persons = ac.stations.filter(s => /pilot|pax|rear/.test(s.id) && (parseFloat(String(S.load[s.id] ?? 0).replace(',', '.')) || 0) > 0).length || 1;
    const tas = p.tas || 100, min5 = Math.round(5 / tas * 60 * 10) / 10;
    // lignes : un report par point, les valeurs de la branche sur la ligne du point d'arrivée de la branche
    const rows = [];
    const sg0 = fqAt(0);
    rows.push({ rep: nm(dep), sub: 'départ', est: hm(p.dep), real: hm(real[0]), fq: sg0 });
    res.legs.forEach((lg, i) => {
      const sg = fqAt((atD[i] + atD[i + 1]) / 2), sgEnd = fqAt(atD[i + 1]);
      rows.push({ alt: S.pts[i + 1].alt || S.p.alt || 2500, rm: d3(lg.rm), cm: d3(lg.cm), dist: r1(lg.dist), t0: Math.round(lg.dist / tas * 60), tc: Number.isFinite(lg.t) ? Math.round(lg.t) : '', rep: nm(lg.to), sub: lg.to.icao && ad(lg.to.icao) ? clean(ad(lg.to.icao).n) : '', est: hm(lg.eta), real: hm(real[i + 1]), fq: i === res.legs.length - 1 ? sgEnd : sg });
    });
    // dégagement éventuel
    let altnRow = null;
    if (S.altn && ad(S.altn)) {
      const a = ad(S.altn), r = KF.computeLog([arr, { lat: a.la, lon: a.lo, name: a.n, icao: a.i, elev: a.e }], p).legs[0];
      if (r) altnRow = { alt: '', rm: d3(r.rm), cm: d3(r.cm), dist: r1(r.dist), t0: Math.round(r.dist / tas * 60), tc: Number.isFinite(r.t) ? Math.round(r.t) : '', rep: a.i, sub: 'dégagement', est: '', fq: null };
    }
    while (rows.length < 8) rows.push({});
    const fp = st.fp, row = r => `<tr class="${r.sub === 'dégagement' ? 'altn' : ''}">
      <td>${esc(r.alt ?? '')}</td><td>${esc(r.rm ?? '')}</td><td class="cm">${esc(r.cm ?? '')}</td><td>${esc(r.dist ?? '')}</td><td>${esc(r.t0 ?? '')}</td><td class="tc">${esc(r.tc ?? '')}</td>
      <td class="rep"><div><b>${esc(r.rep ?? '')}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</div></td>
      <td class="est">${esc(r.est ?? '')}</td><td class="real">${esc(r.real ?? '')}</td><td></td><td></td><td class="id">${r.fq ? esc(short(r.fq.name)) : ''}</td><td class="fq">${r.fq && r.fq.f !== '—' ? esc(r.fq.f) : ''}</td></tr>`;
    const memo = (t, items) => `<tr><th>${t}</th></tr>` + items.map(x => `<tr><td>${x}</td></tr>`).join('');
    const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Log de nav · ${esc(nm(dep))} → ${esc(nm(arr))}</title>
<style>
@page{size:A4 landscape;margin:6mm}
*{box-sizing:border-box}body{font:9.5pt/1.25 Arial,Helvetica,sans-serif;color:#000;margin:0}
.np{margin:6px 0;text-align:center}@media print{.np{display:none}}
.head{display:grid;grid-template-columns:2.2fr 1.4fr .8fr 1.6fr;border:1.5px solid #000;border-bottom:0}
.head div{padding:1.2mm 2mm;border-right:1px solid #000;font-size:9pt}.head div:last-child{border-right:0}.head b{font-weight:bold}
.wrap{display:grid;grid-template-columns:1fr 46mm;border:1.5px solid #000}
table{border-collapse:collapse;width:100%}.log{table-layout:fixed}body{width:278mm;margin:0 auto}
.log th,.log td{border:1px solid #000;text-align:center;padding:.6mm .8mm;height:9.6mm}
.log thead th{height:auto;font-weight:bold;font-size:8.5pt;background:#f2f2f2}
.log thead tr.v th{writing-mode:vertical-rl;transform:rotate(180deg);height:20mm;font-size:8pt}
.log thead tr.u th{font-size:7pt;font-weight:normal;background:#fff}
.log td.cm{font-weight:bold;font-size:12pt}.log td.tc{font-weight:bold}
.log td.rep{width:31mm;padding:0}.log td.rep div{height:100%;min-height:9mm;display:flex;flex-direction:column;justify-content:center;padding-left:5mm;clip-path:polygon(0 0,100% 0,100% 100%,0 100%,4mm 50%)}
.log td.rep b{font-size:10.5pt}.log td.rep small{font-size:7pt}
.log td.est{font-weight:bold}.log td.real{font-weight:bold;color:#0047ab}.log td.id{font-size:7.5pt;width:20mm}.log td.fq{font-size:8.5pt;width:15mm}
.log tr.altn td{background:#f6f6f6;font-style:italic}
.side{border-left:1.5px solid #000;display:flex;flex-direction:column}
.side table th{background:#d9d9d9;font-size:7.8pt;border:1px solid #000;padding:.2mm}
.side table td{border-left:1px solid #000;border-right:1px solid #000;font-size:7.3pt;line-height:1.15;padding:.15mm 1.5mm;text-align:left}
.side .atis td{border-bottom:1px solid #bbb;height:4.6mm}
.msg{font-size:7.8pt;line-height:1.2;padding:.8mm 2mm;border-bottom:1px solid #000}
.foot{display:grid;grid-template-columns:1fr 1fr 46mm;border:1.5px solid #000;border-top:0;font-size:8.5pt}
.foot div{padding:1mm 2mm;border-right:1px solid #000}.foot div:last-child{border-right:0}
.foot p{margin:.2mm 0}.foot b{display:inline-block;min-width:24mm}
.note{font-size:6.5pt;color:#444;margin-top:1mm}
</style></head><body>
<div class="np"><button onclick="print()" style="font-size:16px;padding:10px 18px">🖨 Imprimer (A4 paysage)</button></div>
<div class="head"><div><b>Équipage :</b> ${'&nbsp;'.repeat(2)}</div><div><b>Avion :</b> ${esc(ac.id)} · ${esc(ac.type || '')}</div><div><b>Fb. :</b></div><div><b>Étape :</b> ${esc(nm(dep))} → ${esc(nm(arr))}${p.dep ? ' · ' + p.dep.toLocaleDateString('fr-FR') : ''}</div></div>
<div class="wrap"><div>
<table class="log"><colgroup><col style="width:14mm"><col style="width:12mm"><col style="width:14mm"><col style="width:13mm"><col style="width:12mm"><col style="width:12mm"><col style="width:36mm"><col style="width:16mm"><col style="width:16mm"><col style="width:14mm"><col style="width:12mm"><col style="width:23mm"><col style="width:17mm"></colgroup><thead>
<tr class="v"><th>Altitudes</th><th>Rte mag.</th><th>Cap mag</th><th>Distance</th><th>Tps sans vent</th><th>Tps corrigé</th><th rowspan="2" style="writing-mode:horizontal-tb;transform:none">REPORT</th><th colspan="2" style="writing-mode:horizontal-tb;transform:none">HEURE (UTC)</th><th colspan="2" style="writing-mode:horizontal-tb;transform:none">RADIO NAV.</th><th colspan="2" style="writing-mode:horizontal-tb;transform:none">RADIO COMM.</th></tr>
<tr class="u"><th>Pieds</th><th>Deg.</th><th>Deg</th><th>NM</th><th>mn</th><th>mn</th><th>Estimée</th><th>Réelle</th><th>Fréq.</th><th>Rad.</th><th>Ident.</th><th>Fréq.</th></tr>
</thead><tbody>${rows.map(row).join('')}${altnRow ? row(altnRow) : ''}</tbody></table>
</div>
<div class="side">
<div class="msg">Ident – ${esc(ac.id)} un ${esc(ac.type || 'avion')}<br>${persons} personne${persons > 1 ? 's' : ''} à bord<br>en provenance de ${esc(depN)}<br>pour ${esc(arrN)}<br>et retour…/sortie… par…/sur…/à…</div>
<table>${memo('Point tournant', ['Top chrono', 'Recalage gyro / cap', 'Altitude', 'Estimée', 'Radio / radio nav', 'Carburant (bascule / bilan)', 'Circuit moteur / électricité'])}
${memo('Déroutement', ['Position / top', 'Cap approximatif', 'Recalage gyro / cap exact', 'Altitude (météo, zone, relief)', 'Estimée, affinage nav', 'Radio / radio nav', 'Carburant (bascule / bilan)', 'Circuit moteur / électricité', 'VAC terrain'])}
${memo('Arrivée', ['ATIS / AFIS / météo', 'VAC / tactique / QFU'])}
${memo('Distances', [`1/500 000e · à ${Math.round(tas)} kt`, `1 doigt = 5 NM = ${String(min5).replace('.', ',')} mn`, `2 doigts = 10 NM = ${String(Math.round(min5 * 20) / 10).replace('.', ',')} mn`, `3 doigts = 15 NM = ${String(Math.round(min5 * 30) / 10).replace('.', ',')} mn`, `4 doigts = 20 NM = ${String(Math.round(min5 * 40) / 10).replace('.', ',')} mn`])}
<tr><th>ATIS</th></tr></table>
<table class="atis">${['Piste :', 'Vent :', 'Visibilité :', 'Nébulosité :', 'QNH :', 'Info :'].map(x => `<tr><td>${x}</td></tr>`).join('')}</table>
</div></div>
<div class="foot">
<div><p><b>Temps de vol :</b> ${Math.round(res.totT)} mn (${r1(res.totD)} NM)</p><p><b>Réserve :</b> ${esc(S.fuel.res)} mn</p><p><b>Sécurité :</b> ${esc(S.fuel.alt)} mn dégagement${S.altn ? ' (' + esc(S.altn) + ')' : ''} + ${esc(S.fuel.extra || 0)} mn marge</p><p><b>Total :</b> ${Math.round(fp.need)} L nécessaires</p><p><b>Consomm. :</b> ${esc(fp.conso)} l/h &nbsp;·&nbsp; <b style="min-width:0">Carburant :</b> ${Math.round(st.fuelL)} litres</p></div>
<div><p><b>Compt. départ :</b></p><p><b>Compt. arrivée :</b></p><p><b>Temps de vol :</b></p><p class="note">Cap mag = route magnétique corrigée du vent ${S.p.wmode === 'forecast' ? 'prévu par branche (modèle)' : 'saisi'}. Fréq. comm. : service à contacter sur la branche (export SIA), à vérifier sur la carte.</p></div>
<div><p><b>QNH :</b></p><p><b>QNH :</b></p><p><b>QNH :</b></p></div>
</div>
<p class="note">Prérempli par KeyFlight Prep (outil fait maison, non officiel) : vérifie chaque valeur, la préparation réglementaire reste à faire.</p>
</body></html>`;
    const w = window.open('', '_blank');
    if (!w) { app.toast('Le navigateur a bloqué la fenêtre : autorise les fenêtres pour ce site'); return; }
    w.document.open(); w.document.write(html); w.document.close();
  }

  // boutons : onglet Bilan (barre d'outils) et onglet Dossier
  function buttons() {
    const tools = document.querySelector('#bilan .kg-tools');
    if (tools && !tools.querySelector('[data-ln]')) {
      tools.insertAdjacentHTML('afterbegin', '<button class="btn primary" data-ln="1">🖨 Log de nav (format club)</button>');
      const off = tools.querySelector('[data-kg=offline]');
      if (off) { off.textContent = '⬇ Carte hors ligne'; off.title = 'Garde sur cet appareil la carte SIA de ta route à tous les zooms, pour l’afficher en vol sans réseau'; }
    }
    const row = document.querySelector('#view-dossier .row-actions');
    if (row && !row.querySelector('[data-ln]')) {
      const k = row.querySelector('[data-kg=knee]');
      const b = document.createElement('button'); b.className = 'btn'; b.dataset.ln = '1'; b.textContent = '🖨 Log de nav (club)';
      row.insertBefore(b, k || null);
    }
  }
  document.addEventListener('click', e => { if (e.target.closest('[data-ln]')) lognav(); });
  function init() {
    const host = document.getElementById('bilan');
    if (host) new MutationObserver(buttons).observe(host, { childList: true });
    buttons();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.KFL = { lognav };
})();
