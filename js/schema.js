/* KeyFlight Prep — schéma de chargement : vue de dessus du Robin HR 200/120 B à l'échelle
   (manuel de vol, page 1.02 : envergure 8,33 m, longueur 6,64 m, corde 1,50 m, profondeur 0,725 m).
   Places côte à côte sous la verrière, réservoir de carburant derrière les sièges, bagages derrière le
   réservoir, aux bras de levier de la fiche avion (référence : bord d'attaque de l'aile). */
'use strict';
(function () {
  const num = (v, d) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : d; };
  const K = 40, CX = 180, Y0 = 10;           // 40 unités par mètre, nez en haut
  const y = m => Y0 + m * K, X = m => CX + m * K;
  const LE = 1.75;                            // bord d'attaque de l'aile depuis le nez (m), référence des bras
  const arm = a => y(LE + a);

  function draw() {
    const A = window.KFAPP; if (!A) return;
    const host = document.getElementById('ac-load'); if (!host) return;
    let box = document.getElementById('ac-schema');
    if (!box) { box = document.createElement('div'); box.id = 'ac-schema'; host.parentNode.insertBefore(box, host); }
    const S = A.S, a = A.ac(), st = A.mbState();
    const L = id => num(S.load[id], 0), has = id => a.stations.some(s => s.id === id), armOf = (id, d) => (a.stations.find(s => s.id === id) || {}).arm ?? d;
    const fuel = Math.min(num(S.fuelL, 0), a.fuel.capacity), fpct = a.fuel.capacity ? fuel / a.fuel.capacity : 0;
    const ySeat = arm(armOf('pilot', 0.45)), yFuel = arm(a.fuel.arm ?? 1.10), yBag = arm(armOf('bag', 1.20)) + 14;
    // fuselage : nez arrondi, cabine large sous la verrière, effilé jusqu'à la queue
    const body = `M${X(-0.26)} ${y(0.05)} C${X(-0.3)} ${y(0.5)} ${X(-0.52)} ${y(1.1)} ${X(-0.56)} ${y(1.5)} L${X(-0.58)} ${y(3.6)} C${X(-0.5)} ${y(4.6)} ${X(-0.2)} ${y(5.8)} ${X(-0.09)} ${y(6.64)} L${X(0.09)} ${y(6.64)} C${X(0.2)} ${y(5.8)} ${X(0.5)} ${y(4.6)} ${X(0.58)} ${y(3.6)} L${X(0.56)} ${y(1.5)} C${X(0.52)} ${y(1.1)} ${X(0.3)} ${y(0.5)} ${X(0.26)} ${y(0.05)} Z`;
    const wing = `M${X(-4.165)} ${y(LE + 0.05)} Q${X(-4.165)} ${y(LE)} ${X(-4.1)} ${y(LE)} L${X(4.1)} ${y(LE)} Q${X(4.165)} ${y(LE)} ${X(4.165)} ${y(LE + 0.05)} L${X(4.165)} ${y(LE + 1.45)} Q${X(4.165)} ${y(LE + 1.5)} ${X(4.1)} ${y(LE + 1.5)} L${X(-4.1)} ${y(LE + 1.5)} Q${X(-4.165)} ${y(LE + 1.5)} ${X(-4.165)} ${y(LE + 1.45)} Z`;
    const tail = `M${X(-1.5)} ${y(5.40)} L${X(1.5)} ${y(5.40)} Q${X(1.55)} ${y(5.42)} ${X(1.55)} ${y(5.5)} L${X(1.55)} ${y(6.05)} L${X(-1.55)} ${y(6.05)} L${X(-1.55)} ${y(5.5)} Q${X(-1.55)} ${y(5.42)} ${X(-1.5)} ${y(5.40)} Z`;
    const flaps = `M${X(-2.0)} ${y(LE + 1.18)} H${X(-0.6)} M${X(0.6)} ${y(LE + 1.18)} H${X(2.0)} M${X(-4.1)} ${y(LE + 1.18)} H${X(-2.48)} M${X(2.48)} ${y(LE + 1.18)} H${X(4.1)}`;
    const seat = (x0, lbl, kg) => `<rect x="${x0}" y="${ySeat - 13}" width="19" height="26" rx="5" class="hs-seat ${kg > 0 ? 'on' : ''}"/>`;
    const label = (cls, x, yy, w, t1, t2, on) => `<g class="hs-lab ${on ? 'on' : ''} ${cls}"><rect x="${x}" y="${yy}" width="${w}" height="34" rx="8"/><text x="${x + w / 2}" y="${yy + 14}" class="sc-l">${t1}</text><text x="${x + w / 2}" y="${yy + 28}" class="sc-v">${t2}</text></g>`;
    const tx = X(-0.42), tw = X(0.42) - tx, ty = yFuel - 9, th = 18;
    box.innerHTML = `<svg viewBox="0 0 360 300" class="sc hs" role="img" aria-label="Schéma de chargement du HR 200">
      <rect x="${X(-0.9)}" y="${y(-0.02)}" width="${1.8 * K}" height="3" rx="1.5" class="sc-prop"/>
      <path d="${wing}" class="sc-body"/><path d="${tail}" class="sc-body"/><path d="${body}" class="sc-body"/>
      <path d="${flaps}" class="hs-line"/>
      <rect x="${X(-0.46)}" y="${y(1.46)}" width="${0.92 * K}" height="${(3.67 - 1.46) * K}" rx="16" class="hs-canopy"/>
      <circle cx="${CX}" cy="${y(0.12)}" r="5" class="hs-spin"/>
      ${seat(CX - 21, 'Pilote', L('pilot'))}${seat(CX + 2, 'Passager', L('pax'))}
      <rect x="${tx}" y="${ty}" width="${tw}" height="${th}" rx="4" class="sc-fuel"/><rect x="${tx}" y="${ty}" width="${tw * fpct}" height="${th}" rx="4" class="sc-fuelf"/>
      ${has('bag') ? `<rect x="${X(-0.36)}" y="${yBag - 8}" width="${0.72 * K}" height="16" rx="4" class="hs-bag ${L('bag') > 0 ? 'on' : ''}"/>` : ''}
      <path d="M${CX - 12} ${ySeat} L104 ${ySeat - 8} M${CX + 12} ${ySeat} L256 ${ySeat - 8} M${tx} ${yFuel} L104 ${y(LE + 1.5) + 22} ${has('bag') ? `M${X(0.36)} ${yBag} L256 ${y(LE + 1.5) + 22}` : ''}" class="hs-lead"/>
      ${label('', 18, ySeat - 25, 86, 'Pilote', Math.round(L('pilot')) + ' kg', L('pilot') > 0)}
      ${label('', 256, ySeat - 25, 86, 'Passager', Math.round(L('pax')) + ' kg', L('pax') > 0)}
      ${label('hs-f', 8, y(LE + 1.5) + 6, 96, 'Carburant', Math.round(fuel) + ' L · ' + Math.round(fuel * (a.fuel.density || 0.72)) + ' kg', fuel > 0)}
      ${has('bag') ? label('', 256, y(LE + 1.5) + 6, 86, 'Bagages', Math.round(L('bag')) + ' kg', L('bag') > 0) : ''}
      <text x="${CX}" y="294" class="sc-t">${Math.round(st.to.mass)} kg · CG ${st.to.cg.toFixed(3)} m</text>
    </svg>`;
  }

  const CSS = `
.sc.hs { max-width: 420px; }
.hs-canopy { fill: color-mix(in srgb, var(--info) 14%, transparent); stroke: var(--line); stroke-width: 1.5; }
.hs-spin { fill: var(--muted); } .hs-line { stroke: var(--line); stroke-width: 1; fill: none; }
.hs-seat { fill: var(--surf); stroke: var(--line); stroke-width: 1.5; } .hs-seat.on { fill: color-mix(in srgb, var(--acc) 35%, var(--surf)); stroke: var(--acc); }
.hs-bag { fill: var(--surf); stroke: var(--line); stroke-width: 1.5; } .hs-bag.on { fill: color-mix(in srgb, var(--acc) 30%, var(--surf)); stroke: var(--acc); }
.hs-lead { stroke: var(--muted); stroke-width: 1; stroke-dasharray: 3 3; fill: none; }
.hs-lab rect { fill: var(--surf); stroke: var(--line); stroke-width: 1.5; } .hs-lab.on rect { stroke: var(--acc); fill: color-mix(in srgb, var(--acc) 14%, var(--surf)); }
.hs-lab.hs-f.on rect { stroke: var(--info); fill: color-mix(in srgb, var(--info) 14%, var(--surf)); }`;
  function init() {
    const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
    let n = 0;
    const t = setInterval(() => {
      if (window.KFP && window.KFAPP) { clearInterval(t); KFP.schema = draw; draw(); }
      else if (++n > 80) clearInterval(t);
    }, 250);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
