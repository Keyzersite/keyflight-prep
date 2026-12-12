/* KeyFlight Prep — météo : rendus (rose des vents, nuages, frise TAF, historique) et modèle Open-Meteo */
'use strict';

const KFM = (function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const r0 = v => Number.isFinite(v) ? Math.round(v) : '—';
  const d3 = v => Number.isFinite(v) ? String(Math.round(v) % 360 || 360).padStart(3, '0') : '—';
  const rad = d => d * Math.PI / 180;
  const hm = d => d ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '—';
  const hh = d => String(d.getHours()).padStart(2, '0');
  const fmtVis = v => v === null || v === undefined ? '—' : v >= 10000 ? '≥ 10 km' : v >= 5000 ? Math.round(v / 1000) + ' km' : (v / 1000).toFixed(1).replace('.', ',') + ' km';
  const fmtFt = v => Number.isFinite(v) ? Math.round(v).toLocaleString('fr-FR') + ' ft' : '—';

  const CAT_TXT = {
    VFR: 'Plafond > 3 000 ft et visibilité > 8 km',
    MVFR: 'Plafond 1 000 à 3 000 ft ou visibilité 5 à 8 km',
    IFR: 'Plafond 500 à 1 000 ft ou visibilité 1,6 à 5 km',
    LIFR: 'Plafond < 500 ft ou visibilité < 1,6 km',
    UNK: 'Données insuffisantes'
  };
  const catBadge = (c, small) => `<b class="cat cat-${c}${small ? ' sm' : ''}" title="${esc(CAT_TXT[c] || '')}">${c === 'UNK' ? '?' : c}</b>`;

  // ---------- pistes d'un terrain : extrémités avec cap vrai ----------
  function runwayEnds(ad) {
    const out = [];
    for (const r of (ad && ad.r) || []) {
      if (!(r.L > 0)) continue;
      const n1 = parseInt(r.le, 10), n2 = parseInt(r.he, 10);
      const h1 = Number.isFinite(+r.lh) && r.lh !== null && r.lh !== '' ? +r.lh : Number.isFinite(n1) ? n1 * 10 : (Number.isFinite(n2) ? (n2 * 10 + 180) % 360 : null);
      if (h1 === null) continue;
      const h2 = Number.isFinite(+r.hh) && r.hh !== null && r.hh !== '' ? +r.hh : (h1 + 180) % 360;
      out.push({ id: r.le, hdg: h1, L: r.L, s: r.s, pair: r.le + '/' + r.he }, { id: r.he, hdg: h2, L: r.L, s: r.s, pair: r.le + '/' + r.he });
    }
    return out;
  }
  function components(ad, wind) {
    if (!wind || !wind.spd) return [];
    return runwayEnds(ad).map(e => {
      if (wind.dir === null) return Object.assign({}, e, { head: null, cross: wind.spd, crossG: wind.gust || wind.spd });
      const c = KF.components(e.hdg, wind.dir, wind.spd), g = wind.gust ? KF.components(e.hdg, wind.dir, wind.gust) : null;
      return Object.assign({}, e, { head: c.head, cross: c.cross, crossG: g ? Math.abs(g.cross) : Math.abs(c.cross) });
    }).sort((a, b) => (b.head ?? -99) - (a.head ?? -99));
  }

  // ---------- rose des vents avec les pistes ----------
  function windRose(ad, wind, best) {
    const S = 220, C = S / 2, R = 92;
    const pt = (a, r) => [C + r * Math.sin(rad(a)), C - r * Math.cos(rad(a))];
    let g = `<circle cx="${C}" cy="${C}" r="${R}" class="wr-ring"/>`;
    for (let a = 0; a < 360; a += 10) {
      const [x1, y1] = pt(a, R), [x2, y2] = pt(a, R - (a % 30 ? 5 : 10));
      g += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="wr-tick"/>`;
    }
    [['N', 0], ['E', 90], ['S', 180], ['O', 270]].forEach(([l, a]) => { const [x, y] = pt(a, R - 20); g += `<text x="${x}" y="${y + 5}" class="wr-card">${l}</text>`; });
    // pistes
    const seen = new Set();
    for (const e of runwayEnds(ad)) {
      if (seen.has(e.pair)) continue; seen.add(e.pair);
      const isBest = best && best.pair === e.pair;
      const len = 62, w = 13;
      g += `<g transform="rotate(${e.hdg} ${C} ${C})"><rect x="${C - w / 2}" y="${C - len}" width="${w}" height="${len * 2}" rx="2" class="wr-rwy${isBest ? ' best' : ''}"/>
        <line x1="${C}" y1="${C - len + 6}" x2="${C}" y2="${C + len - 6}" class="wr-axis"/></g>`;
      const other = runwayEnds(ad).find(x => x.pair === e.pair && x.id !== e.id);
      // numéro au seuil : on atterrit en venant du côté opposé au cap
      [[e, e.hdg + 180], [other, e.hdg]].forEach(([q, a]) => { if (!q) return; const [x, y] = pt(a, len + 13); g += `<text x="${x}" y="${y + 4}" class="wr-rnum${isBest && best.id === q.id ? ' best' : ''}">${esc(q.id)}</text>`; });
    }
    // vent
    if (wind && wind.spd && wind.dir !== null) {
      if (wind.var) {
        const [a1, a2] = wind.var, [x1, y1] = pt(a1, R + 2), [x2, y2] = pt(a2, R + 2);
        const span = ((a2 - a1) + 360) % 360;
        g += `<path d="M${x1} ${y1} A${R + 2} ${R + 2} 0 ${span > 180 ? 1 : 0} 1 ${x2} ${y2}" class="wr-var"/>`;
      }
      const [xs, ys] = pt(wind.dir, R + 4), [xe, ye] = pt(wind.dir, 32);
      g += `<line x1="${xs}" y1="${ys}" x2="${xe}" y2="${ye}" class="wr-wind"/>
        <polygon points="${xe},${ye} ${pt(wind.dir + 8, 48).join(',')} ${pt(wind.dir - 8, 48).join(',')}" class="wr-head"/>`;
    }
    const lbl = !wind ? '—' : wind.spd === 0 ? 'Calme' : (wind.dir === null ? 'VRB' : d3(wind.dir) + '°');
    const sub = wind && wind.spd ? wind.spd + (wind.gust ? ' G' + wind.gust : '') + ' kt' : '';
    g += `<circle cx="${C}" cy="${C}" r="31" class="wr-center"/><text x="${C}" y="${C - 1}" class="wr-c1">${lbl}</text><text x="${C}" y="${C + 14}" class="wr-c2">${sub}</text>`;
    return `<svg viewBox="0 0 ${S} ${S}" class="wrose" role="img" aria-label="Vent et pistes">${g}</svg>`;
  }

  function compList(comps, xwMax) {
    if (!comps.length) return '<p class="muted small">Vent calme ou pistes inconnues.</p>';
    // une ligne par piste : l'extrémité la plus favorable
    const seen = new Set(), ends = comps.filter(c => !seen.has(c.pair) && seen.add(c.pair)).slice(0, 3);
    return '<ul class="comps">' + ends.map((c, i) => {
      if (c.head === null) return `<li><b>${esc(c.id)}</b><span>vent variable ${r0(c.cross)} kt</span></li>`;
      const tail = c.head < -0.5, xw = Math.abs(c.cross), over = c.crossG > xwMax;
      const side = c.cross >= 0 ? 'de droite' : 'de gauche';
      return `<li class="${i === 0 && !tail ? 'best' : ''}${tail ? ' tail' : ''}${over ? ' over' : ''}"><b>${esc(c.id)}</b>
        <span>${tail ? '▼ ' + r0(-c.head) + ' kt arrière' : '▲ ' + r0(c.head) + ' kt face'}</span>
        <span>⟷ ${r0(xw)} kt ${xw >= 1 ? side : ''}${c.crossG > xw + 1 ? ' (rafales ' + r0(c.crossG) + ')' : ''}</span>
        ${over ? '<em>au-delà de ' + xwMax + ' kt</em>' : ''}</li>`;
    }).join('') + '</ul>';
  }

  // ---------- colonne des nuages ----------
  function cloudColumn(clouds, cavok, vv) {
    const W = 130, H = 190, pb = 16, pt = 8;
    const maxB = Math.max(5000, ...clouds.filter(c => c.base !== null).map(c => c.base + 1200));
    const top = Math.min(maxB, 12000);
    const Y = v => H - pb - Math.min(v, top) / top * (H - pb - pt);
    let g = '';
    for (let v = 0; v <= top; v += top > 6000 ? 2000 : 1000) g += `<line x1="34" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" class="cc-grid"/><text x="30" y="${Y(v) + 4}" class="cc-ax">${v ? v / 1000 + 'k' : 'sol'}</text>`;
    g += `<line x1="34" x2="${W}" y1="${Y(1000)}" y2="${Y(1000)}" class="cc-tdp"/><text x="${W - 2}" y="${Y(1000) - 3}" class="cc-tdpl">TDP ≈1000</text>`;
    const frac = { FEW: .25, SCT: .5, BKN: .78, OVC: 1, VV: 1 };
    if (cavok) g += `<text x="${(34 + W) / 2}" y="${H / 2}" class="cc-cavok">CAVOK</text>`;
    else if (!clouds.length) g += `<text x="${(34 + W) / 2}" y="${H / 2}" class="cc-cavok sm">Aucun nuage<br>significatif</text>`;
    clouds.forEach(c => {
      if (c.base === null) return;
      const w = (W - 40) * frac[c.cover], y = Y(c.base);
      g += `<rect x="38" y="${y - 9}" width="${w}" height="10" rx="5" class="cc-l cc-${c.cover}${c.type ? ' cb' : ''}"/>
        <text x="40" y="${y - 12}" class="cc-lbl">${c.cover} ${(c.base / 100).toString().padStart(3, '0')}${c.type ? ' ' + c.type : ''}</text>`;
    });
    return `<svg viewBox="0 0 ${W} ${H}" class="ccol" role="img" aria-label="Couches nuageuses">${g}</svg>`;
  }

  // ---------- METAR en clair ----------
  function metarText(m) {
    const out = [];
    if (m.wind) {
      if (!m.wind.spd) out.push('Vent calme');
      else out.push((m.wind.dir === null ? 'Vent variable' : 'Vent du ' + d3(m.wind.dir) + '°') + ' pour ' + m.wind.spd + ' kt' + (m.wind.gust ? ', rafales à ' + m.wind.gust + ' kt' : '') + (m.wind.var ? ', direction variant entre ' + m.wind.var[0] + '° et ' + m.wind.var[1] + '°' : ''));
    }
    if (m.cavok) out.push('CAVOK : visibilité ≥ 10 km, pas de nuage sous 5 000 ft, pas de CB/TCU ni de phénomène');
    else {
      if (m.vis !== null) out.push('Visibilité ' + (m.vis >= 10000 ? 'supérieure à 10 km' : fmtVis(m.vis)));
      if (m.wx.length) out.push(m.wx.map(KF.wxText).join(', '));
      if (m.clouds.length) out.push(m.clouds.map(c => (KF.COVER[c.cover] || c.cover) + (c.base !== null ? ' à ' + fmtFt(c.base) : '') + (c.type === 'CB' ? ' (cumulonimbus)' : c.type === 'TCU' ? ' (cumulus bourgeonnants)' : '')).join(', '));
      else out.push('Pas de nuage significatif');
    }
    if (m.temp !== null) out.push('Température ' + m.temp + '°C, point de rosée ' + m.dew + '°C');
    if (m.qnh) out.push('QNH ' + m.qnh + ' hPa');
    return out.join('. ') + '.';
  }

  // ---------- frise TAF heure par heure ----------
  function tafStrip(hours, marks) {
    if (!hours.length) return '';
    const markAt = t => (marks || []).find(m => m.t >= t.getTime() && m.t < t.getTime() + 36e5);
    let head = '', main = '', tmp = '', wind = '', vis = '', ceil = '';
    let lastDay = null;
    for (const h of hours) {
      const mk = markAt(h.t), cls = mk ? ' mark' : '';
      const day = h.t.toLocaleDateString('fr-FR', { weekday: 'short' });
      head += `<th class="${cls}">${day !== lastDay ? '<small>' + esc(day) + '</small>' : '<small>&nbsp;</small>'}${hh(h.t)}h${mk ? '<i title="' + esc(mk.l) + '">' + esc(mk.s) + '</i>' : ''}</th>`;
      lastDay = day;
      main += `<td class="c-${h.cat}${h.becoming ? ' bec' : ''}${cls}" title="${esc(CAT_TXT[h.cat])}">${h.cat === 'UNK' ? '?' : h.cat}${h.ts || h.cb ? '<sup>CB</sup>' : ''}</td>`;
      tmp += h.tmp ? `<td class="c-${h.tmp.cat} tmp${cls}" title="${esc((h.tmp.type === 'TEMPO' ? 'Temporairement' : 'Probabilité') + (h.tmp.prob ? ' ' + h.tmp.prob + ' %' : '') + ' : ' + CAT_TXT[h.tmp.cat])}">${h.tmp.prob ? h.tmp.prob : 'T'}${h.tmp.ts ? '⚡' : ''}</td>` : `<td class="${cls}"></td>`;
      const w = h.cond.wind;
      wind += `<td class="${cls}">${w ? (w.dir === null ? 'VRB' : `<span class="arr" style="--a:${w.dir + 180}deg">↑</span>`) + '<br>' + w.spd + (w.gust ? '<sup>G' + w.gust + '</sup>' : '') : '—'}</td>`;
      vis += `<td class="${cls}">${h.cond.vis === null || h.cond.vis === undefined ? '—' : h.cond.vis >= 10000 ? '10+' : (h.cond.vis / 1000).toFixed(h.cond.vis < 5000 ? 1 : 0).replace('.', ',')}</td>`;
      ceil += `<td class="${cls}">${h.ceiling === null ? '—' : Math.round(h.ceiling / 100) * 100}</td>`;
    }
    return `<div class="tstrip"><table><thead><tr><th class="rh"></th>${head}</tr></thead><tbody>
      <tr><th class="rh">Prévu</th>${main}</tr>
      <tr><th class="rh">Tempo</th>${tmp}</tr>
      <tr><th class="rh">Vent kt</th>${wind}</tr>
      <tr><th class="rh">Visi km</th>${vis}</tr>
      <tr><th class="rh">Plafond</th>${ceil}</tr></tbody></table></div>`;
  }

  function condText(c) {
    const p = [];
    if (c.wind) p.push(c.wind.spd === 0 ? 'vent calme' : (c.wind.dir === null ? 'vent variable' : 'vent ' + d3(c.wind.dir) + '°') + ' ' + c.wind.spd + ' kt' + (c.wind.gust ? ' rafales ' + c.wind.gust : ''));
    if (c.cavok) p.push('CAVOK');
    else {
      if (c.vis !== undefined && c.vis !== null) p.push('visibilité ' + fmtVis(c.vis));
      if (c.wx) p.push(c.wx.length ? c.wx.map(KF.wxText).join(', ').toLowerCase() : 'fin des phénomènes');
      if (c.clouds) p.push(c.clouds.length ? c.clouds.map(x => x.cover + ' ' + fmtFt(x.base) + (x.type ? ' ' + x.type : '')).join(', ') : 'pas de nuage significatif');
    }
    return p.join(', ');
  }
  function tafList(taf) {
    if (!taf) return '';
    const per = (a, b) => hm(a) + ' → ' + hm(b);
    const T = { FM: 'À partir de', BECMG: 'Devenant', TEMPO: 'Temporairement', PROB: 'Probabilité' };
    let h = `<ul class="taflist"><li><b>Base</b> <span class="muted">${per(taf.from, taf.to)}</span> ${esc(condText(taf.base))}</li>`;
    for (const c of taf.changes) {
      const lbl = (c.prob ? 'Proba ' + c.prob + ' % · ' : '') + T[c.type];
      const time = c.type === 'FM' ? hm(c.from) : per(c.from, c.to);
      h += `<li class="tl-${c.type.toLowerCase()}"><b>${esc(lbl)}</b> <span class="muted">${time}</span> ${esc(condText(c.cond)) || '<span class="muted">' + esc(c.raw) + '</span>'}</li>`;
    }
    if (taf.tx || taf.tn) h += `<li><b>Températures</b> ${taf.tx ? 'max ' + taf.tx.t + '° à ' + hm(taf.tx.at) : ''} ${taf.tn ? '· min ' + taf.tn.t + '° à ' + hm(taf.tn.at) : ''}</li>`;
    return h + '</ul>';
  }

  // ---------- historique 24 h ----------
  function histChart(list) {
    const obs = (list || []).map(o => Object.assign({ t: o.t }, KF.parseMetar(o.raw))).filter(o => o.t);
    if (obs.length < 3) return '';
    const W = 560, H = 170, pl = 30, pr = 30, top = 22, mid = 92, bot = 150;
    const t0 = obs[0].t, t1 = obs[obs.length - 1].t, X = t => pl + (t - t0) / Math.max(1, t1 - t0) * (W - pl - pr);
    const wmax = Math.max(15, ...obs.map(o => o.wind ? (o.wind.gust || o.wind.spd) : 0)) + 3;
    const temps = obs.flatMap(o => [o.temp, o.dew]).filter(Number.isFinite);
    const tmin = Math.min(...temps) - 2, tmax = Math.max(...temps) + 2;
    const Yw = v => mid - v / wmax * (mid - top - 4), Yt = v => bot - (v - tmin) / (tmax - tmin) * (bot - mid - 14);
    const line = (f, Y) => obs.filter(o => Number.isFinite(f(o))).map((o, i) => (i ? 'L' : 'M') + X(o.t).toFixed(1) + ' ' + Y(f(o)).toFixed(1)).join(' ');
    let g = '';
    // bande de catégorie
    obs.forEach((o, i) => {
      const x0 = i ? (X(obs[i - 1].t) + X(o.t)) / 2 : pl, x1 = i < obs.length - 1 ? (X(o.t) + X(obs[i + 1].t)) / 2 : W - pr;
      g += `<rect x="${x0}" y="4" width="${Math.max(1, x1 - x0)}" height="10" class="hb c-${KF.flightCat(o.vis, o.ceiling)}"><title>${hm(new Date(o.t))} ${KF.flightCat(o.vis, o.ceiling)}</title></rect>`;
    });
    for (let t = Math.ceil(t0 / 108e5) * 108e5; t <= t1; t += 108e5) g += `<line x1="${X(t)}" x2="${X(t)}" y1="18" y2="${bot}" class="grid"/><text x="${X(t)}" y="${H - 4}" class="ax" text-anchor="middle">${hh(new Date(t))}h</text>`;
    g += `<text x="${pl - 4}" y="${Yw(wmax - 3) + 4}" class="ax" text-anchor="end">${wmax - 3}</text><text x="${pl - 4}" y="${mid}" class="ax" text-anchor="end">0</text>
      <text x="${W - pr + 4}" y="${Yt(tmax - 2) + 4}" class="ax">${Math.round(tmax - 2)}°</text><text x="${W - pr + 4}" y="${Yt(tmin + 2) + 4}" class="ax">${Math.round(tmin + 2)}°</text>
      <path d="${line(o => o.wind && o.wind.gust, Yw)}" class="h-gust"/><path d="${line(o => o.wind && o.wind.spd, Yw)}" class="h-wind"/>
      <path d="${line(o => o.temp, Yt)}" class="h-temp"/><path d="${line(o => o.dew, Yt)}" class="h-dew"/>`;
    return `<figure class="hist"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Historique 24 heures">${g}</svg>
      <figcaption><span class="k k-wind">vent</span><span class="k k-gust">rafales</span><span class="k k-temp">température</span><span class="k k-dew">rosée</span><span class="muted">· bande du haut : catégorie à chaque METAR</span></figcaption></figure>`;
  }

  // =====================================================================
  // Modèle numérique Open-Meteo (vents et températures en altitude, prévision de surface)
  // =====================================================================
  const LV = [1000, 950, 925, 900, 850, 800, 700];
  const SURF = ['temperature_2m', 'dew_point_2m', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'cloud_cover_low', 'cloud_cover_mid', 'precipitation', 'weather_code', 'visibility', 'freezing_level_height'];
  const LVV = LV.flatMap(p => ['wind_speed_' + p + 'hPa', 'wind_direction_' + p + 'hPa', 'temperature_' + p + 'hPa', 'geopotential_height_' + p + 'hPa']);
  async function fetchModel(points) {
    const u = 'https://api.open-meteo.com/v1/forecast?latitude=' + points.map(p => p.lat.toFixed(3)).join(',') +
      '&longitude=' + points.map(p => p.lon.toFixed(3)).join(',') + '&hourly=' + SURF.concat(LVV).join(',') +
      '&wind_speed_unit=kn&timezone=GMT&forecast_days=3';
    const r = await fetch(u);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    let j = await r.json();
    if (!Array.isArray(j)) j = [j];
    return j.map(d => {
      const t0 = Date.parse(d.hourly.time[0] + ':00Z');
      return { elev: (d.elevation || 0) * 3.28084, t0, n: d.hourly.time.length, h: d.hourly };
    });
  }
  const idx = (pt, t) => { const i = Math.round((t - pt.t0) / 36e5); return i >= 0 && i < pt.n ? i : -1; };
  function levelsAt(pt, t) {
    const i = idx(pt, t); if (i < 0) return null;
    const H = pt.h, out = [{ h: pt.elev + 33, dir: H.wind_direction_10m[i], spd: H.wind_speed_10m[i], temp: H.temperature_2m[i], sfc: true }];
    for (const p of LV) {
      const gh = H['geopotential_height_' + p + 'hPa'][i];
      if (!Number.isFinite(gh) || gh * 3.28084 <= pt.elev + 100) continue;
      out.push({ h: gh * 3.28084, dir: H['wind_direction_' + p + 'hPa'][i], spd: H['wind_speed_' + p + 'hPa'][i], temp: H['temperature_' + p + 'hPa'][i], p });
    }
    return out;
  }
  function surfaceAt(pt, t) {
    const i = idx(pt, t); if (i < 0) return null;
    const H = pt.h, g = k => H[k] ? H[k][i] : null;
    return { t: pt.t0 + i * 36e5, temp: g('temperature_2m'), dew: g('dew_point_2m'), wspd: g('wind_speed_10m'), wdir: g('wind_direction_10m'), gust: g('wind_gusts_10m'),
      low: g('cloud_cover_low'), mid: g('cloud_cover_mid'), rr: g('precipitation'), code: g('weather_code'), vis: g('visibility'), iso0: Number.isFinite(g('freezing_level_height')) ? g('freezing_level_height') * 3.28084 : null };
  }
  const WMO = { 0: 'Ciel clair', 1: 'Peu nuageux', 2: 'Partiellement nuageux', 3: 'Couvert', 45: 'Brouillard', 48: 'Brouillard givrant', 51: 'Bruine faible', 53: 'Bruine', 55: 'Bruine forte', 56: 'Bruine verglaçante', 57: 'Bruine verglaçante', 61: 'Pluie faible', 63: 'Pluie', 65: 'Pluie forte', 66: 'Pluie verglaçante', 67: 'Pluie verglaçante', 71: 'Neige faible', 73: 'Neige', 75: 'Neige forte', 77: 'Neige en grains', 80: 'Averses faibles', 81: 'Averses', 82: 'Averses fortes', 85: 'Averses de neige', 86: 'Averses de neige', 95: 'Orage', 96: 'Orage avec grêle', 99: 'Orage avec grêle' };

  // bandes d'altitude affichées (ft AMSL)
  const BANDS = [1000, 2000, 3000, 4000, 5000, 6500, 8000];
  function aloftTable(cols) {
    // cols : [{label, sub, levels, sfc, alt}]
    if (!cols.length) return '';
    let h = '<div class="aloft"><table><thead><tr><th class="rh">Altitude</th>' + cols.map(c => `<th>${esc(c.label)}<small>${esc(c.sub)}</small></th>`).join('') + '</tr></thead><tbody>';
    for (const b of BANDS.slice().reverse()) {
      h += `<tr><th class="rh">${b.toLocaleString('fr-FR')} ft</th>` + cols.map(c => {
        if (!c.levels) return '<td>—</td>';
        const w = KF.windAt(c.levels, b), on = c.alt && Math.abs(c.alt - b) < 500;
        if (!w || b < c.levels[0].h - 50) return '<td class="below">sol</td>';
        const cold = Number.isFinite(w.temp) && w.temp <= 0;
        return `<td class="${on ? 'on' : ''}"><span class="arr" style="--a:${w.dir + 180}deg">↑</span> <b>${d3(w.dir)}°/${r0(w.spd)}</b><small class="${cold ? 'cold' : ''}">${Number.isFinite(w.temp) ? (w.temp > 0 ? '+' : '') + Math.round(w.temp) + '°' : ''}</small></td>`;
      }).join('') + '</tr>';
    }
    h += '<tr class="sep"><th class="rh">Iso 0 °C</th>' + cols.map(c => `<td>${c.sfc && Number.isFinite(c.sfc.iso0) ? Math.round(c.sfc.iso0 / 100) * 100 + ' ft' : '—'}</td>`).join('') + '</tr>';
    h += '<tr><th class="rh">Nuages bas / moy.</th>' + cols.map(c => `<td>${c.sfc ? r0(c.sfc.low) + ' / ' + r0(c.sfc.mid) + ' %' : '—'}</td>`).join('') + '</tr>';
    h += '<tr><th class="rh">Temps</th>' + cols.map(c => `<td class="small">${c.sfc ? esc(WMO[c.sfc.code] || '') + (c.sfc.rr > 0 ? ' · ' + c.sfc.rr.toFixed(1).replace('.', ',') + ' mm' : '') : '—'}</td>`).join('') + '</tr>';
    return h + '</tbody></table></div>';
  }

  // prévision de surface du modèle pour un terrain sans TAF
  function modelStrip(pt, from, hours, marks, elevFt) {
    if (!pt) return '';
    let head = '', w = '', g = '', cl = '', rr = '', ww = '', cb = '';
    for (let k = 0; k < hours; k++) {
      const t = from + k * 36e5, s = surfaceAt(pt, t); if (!s) break;
      const d = new Date(t), mk = (marks || []).find(m => m.t >= t && m.t < t + 36e5), cls = mk ? ' class="mark"' : '';
      const base = Number.isFinite(s.temp) && Number.isFinite(s.dew) ? Math.max(0, (s.temp - s.dew) * 400) : null;
      head += `<th${cls}>${hh(d)}h${mk ? '<i>' + esc(mk.s) + '</i>' : ''}</th>`;
      w += `<td${cls}><span class="arr" style="--a:${s.wdir + 180}deg">↑</span><br>${r0(s.wspd)}</td>`;
      g += `<td${cls}>${r0(s.gust)}</td>`;
      cl += `<td${cls} style="--c:${(s.low || 0) / 100}" class="cl${mk ? ' mark' : ''}">${r0(s.low)}</td>`;
      cb += `<td${cls}>${base === null ? '—' : base < 300 ? '<b class="warnc">' + (Math.round(base / 100) * 100) + '</b>' : Math.round(base / 100) * 100}</td>`;
      rr += `<td${cls}>${s.rr > 0 ? s.rr.toFixed(1).replace('.', ',') : ''}</td>`;
      ww += `<td${cls} title="${esc(WMO[s.code] || '')}">${s.code >= 95 ? '⚡' : s.code >= 71 && s.code <= 86 && s.code !== 80 && s.code !== 81 && s.code !== 82 ? '❄' : s.code >= 51 ? '☂' : s.code >= 45 && s.code <= 48 ? '≡' : s.code === 3 ? '☁' : s.code === 2 ? '⛅' : '☀'}</td>`;
    }
    return `<div class="tstrip model"><table><thead><tr><th class="rh"></th>${head}</tr></thead><tbody>
      <tr><th class="rh">Temps</th>${ww}</tr><tr><th class="rh">Vent kt</th>${w}</tr><tr><th class="rh">Rafales</th>${g}</tr>
      <tr><th class="rh">Nuages bas %</th>${cl}</tr><tr><th class="rh">Base cumulus*</th>${cb}</tr><tr><th class="rh">Pluie mm</th>${rr}</tr></tbody></table></div>`;
  }


  // =====================================================================
  // Coupe verticale de la route (équivalent automatique d'une TEMSI le long du trajet)
  // =====================================================================
  const PLV = [1000, 975, 950, 925, 900, 850, 800, 700, 600];
  const PVARS = ['freezing_level_height', 'precipitation', 'weather_code', 'temperature_2m', 'wind_speed_10m', 'wind_direction_10m']
    .concat(PLV.flatMap(p => ['cloud_cover_' + p + 'hPa', 'temperature_' + p + 'hPa', 'geopotential_height_' + p + 'hPa', 'wind_speed_' + p + 'hPa', 'wind_direction_' + p + 'hPa']));
  const isoH = t => { const d = new Date(t); return d.toISOString().slice(0, 13) + ':00'; };
  async function fetchProfile(points, t0, t1) {
    const u = 'https://api.open-meteo.com/v1/forecast?latitude=' + points.map(p => p.lat.toFixed(3)).join(',') +
      '&longitude=' + points.map(p => p.lon.toFixed(3)).join(',') + '&hourly=' + PVARS.join(',') +
      '&wind_speed_unit=kn&timezone=GMT&start_hour=' + isoH(t0) + '&end_hour=' + isoH(t1);
    const r = await fetch(u);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    let j = await r.json();
    if (!Array.isArray(j)) j = [j];
    return j.map(d => ({ elev: (d.elevation || 0) * 3.28084, t0: Date.parse(d.hourly.time[0] + ':00Z'), n: d.hourly.time.length, h: d.hourly }));
  }
  // niveaux complets à l'heure t : [{h ft, cc %, temp, dir, spd}]
  function profileAt(pt, t) {
    const i = idx(pt, t); if (i < 0) return null;
    const H = pt.h, lv = [];
    for (const p of PLV) {
      const gh = H['geopotential_height_' + p + 'hPa'] && H['geopotential_height_' + p + 'hPa'][i];
      if (!Number.isFinite(gh) || gh * 3.28084 <= pt.elev + 50) continue;
      lv.push({ h: gh * 3.28084, cc: H['cloud_cover_' + p + 'hPa'][i], temp: H['temperature_' + p + 'hPa'][i], dir: H['wind_direction_' + p + 'hPa'][i], spd: H['wind_speed_' + p + 'hPa'][i] });
    }
    return { lv, iso0: Number.isFinite(H.freezing_level_height[i]) ? H.freezing_level_height[i] * 3.28084 : null, rr: H.precipitation[i], code: H.weather_code[i], elev: pt.elev,
      sfc: { h: pt.elev + 33, dir: H.wind_direction_10m[i], spd: H.wind_speed_10m[i], temp: H.temperature_2m[i] } };
  }
  // conditions interpolées à une altitude
  function condAt(pr, hFt) {
    const L = pr.lv; if (!L.length) return null;
    let a = L[0], b = L[L.length - 1];
    if (hFt <= a.h) b = a; else if (hFt >= b.h) a = b;
    else for (let k = 1; k < L.length; k++) if (L[k].h >= hFt) { a = L[k - 1]; b = L[k]; break; }
    const f = b.h === a.h ? 0 : (hFt - a.h) / (b.h - a.h), lerp = (x, y) => x + (y - x) * f;
    return { cc: Math.max(a.cc, b.cc) * 0.5 + lerp(a.cc, b.cc) * 0.5, temp: lerp(a.temp, b.temp) };
  }

  // samples : [{d NM, t ms, pr (profileAt), alt ft, name?}], wps : [{d, name, t}]
  function crossSection(samples, wps, opts) {
    const ok = samples.filter(s => s.pr);
    if (ok.length < 2) return '';
    const W = 1000, H = 340, pl = 52, pr = 16, pt = 34, pb = 44;
    const D = ok[ok.length - 1].d || 1;
    const maxAlt = Math.max(...ok.map(s => s.alt || 0));
    const top = Math.min(10000, Math.max(6000, Math.ceil((maxAlt + 3000) / 1000) * 1000));
    const X = d => pl + d / D * (W - pl - pr), Y = h => H - pb - Math.max(0, Math.min(h, top)) / top * (H - pt - pb);
    let g = `<defs><pattern id="ice" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2.2" height="6" class="xs-icep"/></pattern></defs>`;
    for (let h = 0; h <= top; h += top > 6000 ? 2000 : 1000) g += `<line x1="${pl}" x2="${W - pr}" y1="${Y(h)}" y2="${Y(h)}" class="grid"/><text x="${pl - 6}" y="${Y(h) + 4}" class="ax" text-anchor="end">${h ? h / 1000 + 'k' : '0'}</text>`;
    // nuages et givrage
    ok.forEach((s, k) => {
      const x0 = k ? (X(ok[k - 1].d) + X(s.d)) / 2 : X(s.d), x1 = k < ok.length - 1 ? (X(s.d) + X(ok[k + 1].d)) / 2 : X(s.d);
      const L = s.pr.lv;
      L.forEach((l, i) => {
        const lo = i ? (L[i - 1].h + l.h) / 2 : Math.max(s.pr.elev, l.h - 400), hi = i < L.length - 1 ? (l.h + L[i + 1].h) / 2 : l.h + 800;
        if (l.cc > 8) g += `<rect x="${x0.toFixed(1)}" y="${Y(hi).toFixed(1)}" width="${(x1 - x0 + .6).toFixed(1)}" height="${(Y(lo) - Y(hi)).toFixed(1)}" class="xs-cl" fill-opacity="${(Math.min(100, l.cc) / 100 * .85).toFixed(2)}"/>`;
        if (l.cc >= 50 && l.temp <= 0 && l.temp >= -15) g += `<rect x="${x0.toFixed(1)}" y="${Y(hi).toFixed(1)}" width="${(x1 - x0 + .6).toFixed(1)}" height="${(Y(lo) - Y(hi)).toFixed(1)}" fill="url(#ice)"/>`;
      });
      if (s.pr.rr > 0.05) { const hh2 = Math.min(26, 6 + s.pr.rr * 8); g += `<rect x="${x0.toFixed(1)}" y="${H - pb - hh2}" width="${(x1 - x0 + .6).toFixed(1)}" height="${hh2}" class="xs-rr"/>`; }
      if (s.pr.code >= 95) g += `<text x="${X(s.d)}" y="${pt + 12}" class="xs-ts" text-anchor="middle">⚡</text>`;
    });
    // relief
    g += `<path d="M${X(0)} ${H - pb} ` + ok.map(s => `L${X(s.d).toFixed(1)} ${Y(s.pr.elev).toFixed(1)}`).join(' ') + ` L${X(D)} ${H - pb} Z" class="xs-gnd"/>`;
    // iso 0
    const iso = ok.filter(s => Number.isFinite(s.pr.iso0));
    if (iso.length > 1) {
      g += `<path d="${iso.map((s, i) => (i ? 'L' : 'M') + X(s.d).toFixed(1) + ' ' + Y(s.pr.iso0).toFixed(1)).join(' ')}" class="xs-iso"/>`;
      const s = iso[Math.floor(iso.length / 2)];
      if (s.pr.iso0 < top) g += `<text x="${X(s.d) + 4}" y="${Y(s.pr.iso0) - 4}" class="xs-isol">iso 0 °C</text>`;
    }
    // altitude prévue
    g += `<path d="${ok.map((s, i) => (i ? 'L' : 'M') + X(s.d).toFixed(1) + ' ' + Y(s.alt).toFixed(1)).join(' ')}" class="xs-alt"/>`;
    // vent à l'altitude prévue
    const step = Math.max(1, Math.round(ok.length / 9));
    for (let k = Math.floor(step / 2); k < ok.length; k += step) {
      const s = ok[k], w = KF.windAt([s.pr.sfc].concat(s.pr.lv), s.alt); if (!w) continue;
      g += `<g transform="translate(${X(s.d).toFixed(1)} ${(Y(s.alt) - 16).toFixed(1)})"><text class="xs-w" text-anchor="middle" transform="rotate(${(w.dir + 180) % 360})">↑</text></g><text x="${X(s.d).toFixed(1)}" y="${(Y(s.alt) - 28).toFixed(1)}" class="xs-wl" text-anchor="middle">${Math.round(w.spd)}</text>`;
    }
    // points tournants
    wps.forEach((w, i) => {
      const x = X(Math.min(w.d, D)), anchor = i === 0 ? 'start' : i === wps.length - 1 ? 'end' : 'middle';
      g += `<line x1="${x}" x2="${x}" y1="${pt - 6}" y2="${H - pb}" class="xs-wp"/><text x="${x}" y="${pt - 18}" class="xs-wpl" text-anchor="${anchor}">${esc(w.name)}</text><text x="${x}" y="${pt - 7}" class="xs-wpt" text-anchor="${anchor}">${w.t ? hm(new Date(w.t)) : ''}</text>`;
    });
    for (let d = 0; d <= D; d += D > 60 ? 20 : 10) g += `<text x="${X(d)}" y="${H - pb + 16}" class="ax" text-anchor="middle">${d}</text>`;
    g += `<text x="${W - pr}" y="${H - 8}" class="ax" text-anchor="end">NM</text><text x="${pl - 6}" y="${pt - 18}" class="ax" text-anchor="end">ft</text>`;
    return `<figure class="xsec"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Coupe verticale de la route">${g}</svg>
      <figcaption><span class="k k-cl">nuages (plus foncé = plus couvert)</span><span class="k k-ice">givrage possible (nuage entre 0 et −15 °C)</span><span class="k k-iso">iso 0 °C</span><span class="k k-alt">ton altitude</span><span class="k k-rr">pluie</span><span class="k k-gnd">relief</span>${opts && opts.note ? '<span class="muted">' + esc(opts.note) + '</span>' : ''}</figcaption></figure>`;
  }

  // =====================================================================
  // Explications
  // =====================================================================
  const GLOSSARY = [
    ['Les catégories VFR, MVFR, IFR, LIFR', `<p>Une couleur résume le plafond (première couche BKN, OVC ou ciel invisible) et la visibilité :</p>
      <ul><li>${catBadge('VFR', 1)} plafond au-dessus de 3 000 ft et visibilité supérieure à 8 km.</li><li>${catBadge('MVFR', 1)} plafond entre 1 000 et 3 000 ft ou visibilité de 5 à 8 km : vol VFR possible mais serré, surtout en nav.</li>
      <li>${catBadge('IFR', 1)} plafond 500 à 1 000 ft ou visibilité 1,6 à 5 km : en dessous des minimas d'un élève pilote.</li><li>${catBadge('LIFR', 1)} plafond sous 500 ft ou visibilité sous 1,6 km.</li></ul>
      <p>Ce sont des repères américains très utilisés, pas les minimas réglementaires français (SERA.5001 : selon l'espace, 5 km de visibilité, 1 500 m hors nuages, etc.).</p>`],
    ['Lire un TAF : BECMG, TEMPO, PROB, FM', `<ul><li><b>FM</b> (from) : à partir de l'heure indiquée, tout change.</li><li><b>BECMG</b> (becoming) : évolution progressive pendant la période, acquise à la fin. La frise hachure ces heures et garde la pire des deux situations.</li>
      <li><b>TEMPO</b> : fluctuations temporaires de moins d'une heure à chaque fois, au total moins de la moitié de la période. À prendre au sérieux : une averse TEMPO peut fermer le terrain le temps qu'elle passe.</li>
      <li><b>PROB30 / PROB40</b> : 30 ou 40 % de chances. Sous 30 % ce n'est pas écrit.</li></ul><p>Les heures d'un TAF sont en UTC. La frise les affiche à l'heure locale de ta tablette.</p>`],
    ['Nuages : FEW, SCT, BKN, OVC et plafond', `<ul><li><b>FEW</b> 1 à 2 octas, <b>SCT</b> 3 à 4, <b>BKN</b> 5 à 7, <b>OVC</b> 8 octas (ciel couvert), <b>VV</b> ciel invisible (brouillard).</li>
      <li>Les hauteurs sont en pieds au-dessus du terrain, par centaines : BKN014 = fragmenté à 1 400 ft.</li><li>Le <b>plafond</b> est la base de la plus basse couche BKN ou OVC.</li>
      <li><b>CB</b> cumulonimbus, <b>TCU</b> cumulus bourgeonnant : orage possible, on contourne largement.</li><li><b>CAVOK</b> : visibilité ≥ 10 km, aucun nuage sous 5 000 ft ni CB/TCU, aucun phénomène.</li></ul>`],
    ['Écart température / point de rosée', `<p>Quand l'air se refroidit jusqu'au point de rosée, il sature : brume puis brouillard. Un écart de 2 °C ou moins, surtout le soir ou par nuit claire et vent faible, annonce un risque de brouillard.</p>
      <p>Base des cumulus estimée : environ 400 ft par degré d'écart (formule d'Espy). C'est ce que donne la ligne « Base cumulus* » du modèle.</p>`],
    ['Altitude densité', `<p>L'altitude à laquelle l'avion « croit » voler, compte tenu de la pression et de la température. Plus il fait chaud, plus elle monte : roulage au décollage plus long et taux de montée plus faible.</p>
      <p>Repère : à QNH 1013, +1 000 ft environ tous les 8 °C au-dessus de l'atmosphère standard. Avec les performances du manuel de vol, c'est elle qu'on utilise.</p>`],
    ['TEMSI et WINTEM', `<ul><li><b>TEMSI</b> (temps significatif) : carte prévue des fronts, des zones nuageuses avec leurs bases et sommets, des phénomènes (averses, orages, brouillard), de l'iso 0 °C, de la turbulence et du givrage. TEMSI France pour les vols en basse couche, valable à heure fixe (toutes les 3 h).</li>
      <li>Fronts : <b>bleu à triangles</b> froid, <b>rouge à demi-cercles</b> chaud, <b>violet</b> occlus. Le passage d'un front froid apporte averses, rafales et rotation du vent.</li>
      <li><b>WINTEM</b> : vent et température prévus par niveau (FL020, FL050…), en barbules. KeyFlight calcule l'équivalent par le modèle Open-Meteo dans le tableau « Vents en altitude » et s'en sert pour le log.</li></ul>
      <p>La coupe de la route remplace la TEMSI pour ton trajet : nuages par altitude, iso 0 °C, zones de givrage, pluie et relief, à l'heure où tu passes. Elle vient d'un modèle, pas d'un prévisionniste : les TEMSI et WINTEM officielles restent sur Aeroweb (compte pilote gratuit), dont les conditions interdisent la rediffusion. Tu peux en joindre une capture au dossier.</p>`],
    ['Nuit aéronautique', `<p>En France, la nuit aéronautique commence 30 minutes après le coucher du soleil et finit 30 minutes avant son lever. Sans qualification de vol de nuit, tu dois être posé avant. KeyFlight affiche ces heures pour chaque terrain et prévient si ton arrivée prévue tombe après.</p>`],
    ['Vent de travers', `<p>La composante de travers vaut vent × sinus de l'angle entre le vent et la piste. Repères rapides : 30° → la moitié du vent, 45° → 70 %, 60° et plus → presque tout le vent.</p>
      <p>Compare-la au vent de travers maximal démontré du manuel de vol (et à tes propres limites d'élève), rafales comprises.</p>`]
  ];
  function glossary() {
    return GLOSSARY.map(([t, b]) => `<details class="gl"><summary>${t}</summary><div>${b}</div></details>`).join('');
  }

  return { esc, catBadge, CAT_TXT, runwayEnds, components, windRose, compList, cloudColumn, metarText, tafStrip, tafList, histChart,
    fetchModel, levelsAt, surfaceAt, aloftTable, modelStrip, glossary, fmtVis, fmtFt, WMO, hm,
    fetchProfile, profileAt, condAt, crossSection };
})();
