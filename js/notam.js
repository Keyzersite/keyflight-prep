/* KeyFlight Prep — NOTAM : récupération automatique (relais /api/notam), décodage OACI, traduction,
   placement sur la carte, filtres route / vol, collage manuel depuis SOFIA en secours. */
'use strict';

const KFN = (function () {
  const A = () => window.KFAPP;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let LIST = [], META = null, filter = 'vol', layer = null, busy = false, err = '';
  try { filter = localStorage.getItem('kf.nfilter') || 'vol'; } catch (e) { /* */ }

  // ---------- tables de traduction ----------
  const SUBJ = {
    MR: 'Piste', MX: 'Voie de circulation', MA: 'Aire de mouvement', MN: 'Aire de trafic', MP: 'Postes de stationnement', MK: 'Aire de stationnement', MT: 'Seuil', MD: 'Distances déclarées', MS: 'Prolongement d’arrêt', MU: 'Aire de demi-tour', MW: 'Bande de piste',
    LA: 'Balisage d’approche', LB: 'Phare d’aérodrome', LC: 'Feux d’axe de piste', LD: 'Indicateur de direction d’atterrissage', LE: 'Feux de bord de piste', LF: 'Feux à éclats séquentiels', LH: 'Balisage haute intensité', LI: 'Feux d’identification de piste', LL: 'Balisage basse intensité', LP: 'PAPI', LR: 'Balisage de l’aire d’atterrissage', LS: 'Feux de prolongement d’arrêt', LT: 'Feux de seuil', LV: 'VASIS', LW: 'Phare d’hélistation', LX: 'Feux de voie de circulation', LZ: 'Feux de zone de toucher',
    FA: 'Aérodrome', FB: 'Mesure de freinage', FC: 'Hélisurface', FD: 'Système de guidage d’accostage', FF: 'Lutte incendie (SSLIA)', FG: 'Contrôle sol', FH: 'Hélistation', FL: 'Indicateur de sens d’atterrissage', FM: 'Service météo', FO: 'Système d’atténuation du brouillard', FP: 'Héliport', FS: 'Déneigement', FT: 'Transmissomètre', FU: 'Carburant', FW: 'Manche à air', FZ: 'Douane',
    AA: 'Altitude minimale', AC: 'Zone de contrôle (CTR)', AD: 'Zone d’identification de défense aérienne', AE: 'Région de contrôle (CTA)', AF: 'Région d’information de vol (FIR)', AH: 'Région supérieure', AL: 'Niveau minimal utilisable', AN: 'Route de navigation de surface', AO: 'Région océanique', AP: 'Point de compte rendu', AR: 'Route ATS', AT: 'Région de contrôle terminale (TMA)', AU: 'Région supérieure d’information de vol', AV: 'Espace supérieur', AX: 'Point d’intersection', AZ: 'Zone de circulation d’aérodrome (ATZ)',
    SA: 'ATIS', SB: 'Bureau de piste (AIS)', SC: 'Centre de contrôle régional', SE: 'Service d’information de vol', SF: 'Service d’information d’aérodrome (AFIS)', SL: 'Gestion des flux', SO: 'Contrôle océanique', SP: 'Contrôle d’approche', SS: 'Station de service de vol', ST: 'Tour de contrôle', SU: 'Contrôle supérieur', SV: 'VOLMET', SY: 'Service consultatif supérieur',
    CA: 'Fréquence air-sol', CB: 'ADS-B', CC: 'ADS-C', CD: 'CPDLC', CE: 'Radar de surveillance en route', CG: 'Approche contrôlée au sol (GCA)', CL: 'SELCAL', CM: 'Radar de surface', CP: 'Radar d’approche de précision (PAR)', CR: 'Radar de surveillance secondaire', CS: 'Radar secondaire (SSR)', CT: 'Radar de surveillance terminal',
    IC: 'ILS', ID: 'DME associé à l’ILS', IG: 'Alignement de descente ILS', II: 'Radioborne intérieure ILS', IL: 'Radiophare d’alignement de piste ILS', IM: 'Radioborne intermédiaire ILS', IN: 'Localizer (hors ILS)', IO: 'Radioborne extérieure ILS', IS: 'ILS catégorie I', IT: 'ILS catégorie II', IU: 'ILS catégorie III', IW: 'MLS', IX: 'Locator extérieur', IY: 'Locator intermédiaire',
    NA: 'Toutes les aides radio', NB: 'NDB', NC: 'DECCA', ND: 'DME', NF: 'Radioborne en éventail', NL: 'Locator', NM: 'VOR/DME', NN: 'TACAN', NO: 'OMEGA', NT: 'VORTAC', NV: 'VOR', NX: 'Radiogoniomètre (VDF)',
    PA: 'Procédure d’arrivée (STAR)', PB: 'Procédure de départ normalisée VFR', PC: 'Procédure d’approche interrompue', PD: 'Procédure de départ (SID)', PE: 'Procédure d’arrivée VFR', PF: 'Procédure de gestion des flux', PH: 'Procédure d’attente', PI: 'Procédure d’approche aux instruments', PK: 'Procédure d’approche VFR', PL: 'Plan de vol (dépôt)', PM: 'Minimums opérationnels d’aérodrome', PN: 'Procédure antibruit', PO: 'Altitude minimale de franchissement d’obstacles', PR: 'Procédure de panne radio', PT: 'Altitude de transition', PU: 'Procédure d’approche interrompue', PX: 'Altitude minimale d’attente', PZ: 'Procédure ADIZ',
    OA: 'Service d’information aéronautique', OB: 'Obstacle', OE: 'Exigences d’entrée des aéronefs', OL: 'Balisage d’obstacle', OR: 'Centre de coordination de sauvetage',
    RA: 'Espace aérien réservé', RD: 'Zone dangereuse', RM: 'Zone d’activité militaire', RO: 'Survol de…', RP: 'Zone interdite', RR: 'Zone réglementée', RT: 'Zone réglementée temporaire',
    WA: 'Démonstration aérienne', WB: 'Voltige', WC: 'Ballon captif ou cerf-volant', WD: 'Explosions / déminage', WE: 'Exercice', WF: 'Ravitaillement en vol', WG: 'Vol à voile', WH: 'Tirs (grenades, armes)', WJ: 'Remorquage de banderole / cible', WL: 'Ascension de ballon libre', WM: 'Tirs de missiles / canons / roquettes', WP: 'Parachutage, para-pente, delta', WR: 'Matières radioactives ou toxiques', WS: 'Rejet de gaz', WT: 'Vols en formation massive', WU: 'Drones (UAS)', WV: 'Vol en formation', WW: 'Activité aérienne significative', WY: 'Aéromodélisme / feux d’artifice', WZ: 'Lancement de modèles réduits'
  };
  const COND = {
    AS: 'hors service', AU: 'non disponible', AW: 'complètement retiré', AC: 'retiré pour maintenance', AD: 'disponible de jour seulement', AF: 'contrôlé en vol, fiable', AG: 'contrôlé au sol, essais en vol à suivre', AH: 'heures de service modifiées', AK: 'reprise du fonctionnement normal', AL: 'opérationnel (sous réserve des restrictions)', AM: 'service militaire seulement', AN: 'disponible de nuit seulement', AO: 'opérationnel', AP: 'disponible sur autorisation préalable', AR: 'disponible sur demande', AX: 'fonctionnement anormal',
    CA: 'activé', CC: 'terminé', CD: 'désactivé', CE: 'érigé', CF: 'fréquence modifiée', CG: 'déclassé', CH: 'modifié', CI: 'indicatif modifié', CL: 'réaligné', CM: 'déplacé', CN: 'annulé', CO: 'opérationnel', CP: 'puissance réduite', CR: 'remplacé temporairement', CS: 'installé', CT: 'en essai, ne pas utiliser',
    HA: 'conditions de surface', HB: 'coefficient de freinage', HC: 'neige compactée', HD: 'neige sèche', HE: 'eau', HF: 'dégivé / déneigé', HG: 'fauchage en cours', HH: 'risque', HI: 'glace', HJ: 'lancement prévu', HK: 'migration d’oiseaux', HL: 'déneigement terminé', HM: 'balisé par…', HN: 'neige mouillée ou fondante', HO: 'obscurci par la neige', HP: 'déneigement en cours', HQ: 'opération annulée', HR: 'eau stagnante', HS: 'sablage en cours', HT: 'approche selon la zone de signalisation', HU: 'lancement en cours', HV: 'travaux terminés', HW: 'travaux en cours', HX: 'concentration d’oiseaux', HY: 'bancs de neige', HZ: 'gelé',
    LA: 'fonctionne sur alimentation de secours', LB: 'réservé aux aéronefs basés', LC: 'fermé', LD: 'dangereux', LE: 'fonctionne sans alimentation de secours', LF: 'interférences', LG: 'fonctionne sans identification', LH: 'inutilisable pour les aéronefs de plus de…', LI: 'fermé aux IFR', LK: 'fonctionne en feu fixe', LL: 'utilisable sur une longueur de… / largeur de…', LN: 'fermé aux vols de nuit', LP: 'interdit à…', LR: 'aéronefs limités aux pistes et voies de circulation', LS: 'soumis à interruption', LT: 'limité à…', LV: 'fermé aux VFR', LW: 'aura lieu', LX: 'à utiliser avec prudence en raison de…',
    XX: '(voir texte)'
  };
  const ABBR = { RWY: 'piste', TWY: 'voie de circulation', THR: 'seuil', CLSD: 'fermé(e)', 'U/S': 'hors service', AVBL: 'disponible', UNAVBL: 'indisponible', 'NOT AVBL': 'indisponible', OBST: 'obstacle', LGT: 'balisage', LGTD: 'balisé', ACT: 'actif(ve)', ACTIVATED: 'activé(e)', WIP: 'travaux en cours', AD: 'aérodrome', ACFT: 'aéronef', ARR: 'arrivée', DEP: 'départ', FLT: 'vol', FLW: 'suivant', FM: 'à partir de', TIL: 'jusqu’à', TFC: 'trafic', PPR: 'sur autorisation préalable (PPR)', PJE: 'parachutage', SFC: 'sol', AMSL: 'au-dessus du niveau de la mer', AGL: 'au-dessus du sol', HGT: 'hauteur', ELEV: 'altitude', BTN: 'entre', EXC: 'sauf', DLY: 'quotidiennement', MON: 'lundi', TUE: 'mardi', WED: 'mercredi', THU: 'jeudi', FRI: 'vendredi', SAT: 'samedi', SUN: 'dimanche', HOL: 'jours fériés', SR: 'lever du soleil', SS: 'coucher du soleil', HJ: 'de jour', HN: 'de nuit', H24: '24 h/24', REF: 'référence', AIP: 'AIP', SUP: 'supplément', VAL: 'valable', RDL: 'radiale', DIST: 'distance', PSN: 'position', RADIUS: 'rayon', CTC: 'contacter', FREQ: 'fréquence', TWR: 'tour', APP: 'approche', INFO: 'information', REQ: 'demandé', AUTH: 'autorisé', PROHIBITED: 'interdit', RESTRICTED: 'réglementé', DANGER: 'dangereux', AREA: 'zone', MIL: 'militaire', CIV: 'civil', ATS: 'services ATS', ATC: 'contrôle', FIS: 'information de vol', VFR: 'VFR', IFR: 'IFR', NGT: 'nuit', DAY: 'jour', TEMPO: 'temporairement', TEMPORARY: 'temporaire', PERM: 'permanent', EST: 'estimé', APRX: 'environ', CRANE: 'grue', MAST: 'mât', ANTENNA: 'antenne', WINDTURBINE: 'éolienne', MKD: 'balisé', NML: 'normal', OPR: 'exploitation', OPS: 'opérations', RTE: 'route', SKED: 'horaire', WI: 'dans un rayon de', BLW: 'en dessous de', ABV: 'au-dessus de', AND: 'et', UNL: 'illimité', GND: 'sol', MAX: 'maximum', MNM: 'minimum', DUE: 'en raison de', BIRD: 'oiseaux', MAINT: 'maintenance', SVC: 'service', PAPI: 'PAPI', VOR: 'VOR', NDB: 'NDB', DME: 'DME', ILS: 'ILS', GLD: 'planeurs', UAS: 'drones', ULM: 'ULM', AWY: 'voie aérienne', INSTL: 'installé', CHG: 'modification', RMK: 'remarque', ASPH: 'asphalte', GRASS: 'herbe', LEN: 'longueur', WID: 'largeur', TORA: 'TORA', LDA: 'LDA', TODA: 'TODA', ASDA: 'ASDA', DISPLACED: 'décalé' };
  const ABBR_RE = new RegExp('\\b(' + Object.keys(ABBR).sort((a, b) => b.length - a.length).map(k => k.replace(/[/]/g, '\\/')).join('|') + ')\\b', 'g');

  // ---------- décodage ----------
  const T = s => s && /^\d{10}$/.test(s) ? Date.UTC(2000 + +s.slice(0, 2), +s.slice(2, 4) - 1, +s.slice(4, 6), +s.slice(6, 8), +s.slice(8, 10)) : null;
  function parse(raw, loc) {
    if (!raw) return null;
    const txt = raw.replace(/\r/g, '').trim();
    const id = (txt.match(/\b([A-Z]\d{4}\/\d{2})\s+NOTAM([NRC])/) || []);
    const field = k => { const m = txt.match(new RegExp('(?:^|\\s)' + k + '\\)\\s*([\\s\\S]*?)(?=\\s[A-G]\\)\\s|$)')); return m ? m[1].trim() : ''; };
    const q = field('Q');
    const qm = q.match(/^([A-Z]{4})\/Q([A-Z]{2})([A-Z]{2})\/([IVK ]*)\/([NBOMK ]*)\/([AEWK ]*)\/(\d{3})\/(\d{3})\/(\d{2})(\d{2})([NS])(\d{3})(\d{2})([EW])(\d{3})/);
    const n = { raw: txt, loc: loc || '', id: id[1] || '', kind: id[2] || 'N', q, a: field('A') || loc || '', b: field('B'), c: field('C'), d: field('D'), e: field('E'), f: field('F'), g: field('G') };
    if (qm) {
      n.fir = qm[1]; n.subj = qm[2]; n.cond = qm[3]; n.traffic = qm[4].trim(); n.scope = qm[6].trim();
      n.lo = +qm[7] * 100; n.hi = +qm[8] * 100;
      n.lat = (+qm[9] + +qm[10] / 60) * (qm[11] === 'S' ? -1 : 1); n.lon = (+qm[12] + +qm[13] / 60) * (qm[14] === 'W' ? -1 : 1); n.r = +qm[15];
    }
    n.from = T(n.b.slice(0, 10)); n.to = /PERM/.test(n.c) ? Infinity : T(n.c.slice(0, 10)); n.estTo = /EST/.test(n.c);
    if (!n.e) return null;
    return n;
  }
  function splitRaw(text) {
    // découpe un collage SOFIA / brut en NOTAM individuels
    const parts = text.replace(/\r/g, '').split(/\n(?=\s*\(?[A-Z]\d{4}\/\d{2}\s+NOTAM[NRC])/);
    return parts.map(p => parse(p.replace(/^\s*\(/, '').replace(/\)\s*$/, ''))).filter(Boolean);
  }
  function title(n) {
    const s = SUBJ[n.subj], c = COND[n.cond];
    if (s && c && n.cond !== 'XX') return s + ' : ' + c;
    if (s) return s;
    return n.e.split('\n')[0].slice(0, 70);
  }
  function translate(e) {
    return e.replace(/\n/g, ' ').replace(/\bWI\s+(\d+(?:[.,]\d+)?)\s?NM\s+RADIUS(?:\s+(?:OF|CENTERED ON|CENTRED ON|PSN))*/g, 'dans un rayon de $1 NM autour de').replace(/\bRADIUS\s+(\d+(?:[.,]\d+)?)\s?NM\b/g, 'rayon $1 NM').replace(/\b(\d{2})(\d{2})(\d{2})?([NS])\s?(\d{3})(\d{2})(\d{2})?([EW])\b/g, (m, a, b, c, ns, d, e, f, ew) => `${+a}°${b}′${c ? c + '″' : ''}${ns} ${+d}°${e}′${f ? f + '″' : ''}${ew === 'E' ? 'E' : 'O'}`).replace(ABBR_RE, m => ABBR[m] || m).replace(/\b(\d{2})(\d{2})-(\d{2})(\d{2})\b/g, '$1:$2–$3:$4 UTC').replace(/\s+/g, ' ').trim();
  }
  const fmtT = t => t === Infinity ? 'permanent' : t ? new Date(t).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC' : '?';
  const fmtL = t => t && t !== Infinity ? new Date(t).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  const altT = h => h === 0 ? 'SFC' : h >= 99900 ? 'illimité' : 'FL' + String(h / 100).padStart(3, '0');
  const cat = n => /^(R|W)/.test(n.subj || '') ? 'zone' : /^(M|L|F)/.test(n.subj || '') ? 'ad' : /^(N|I|C)/.test(n.subj || '') ? 'nav' : /^O/.test(n.subj || '') ? 'obst' : /^(A|S|P)/.test(n.subj || '') ? 'atc' : 'autre';
  const CAT = { zone: ['Zones / activités', '#e0337a'], ad: ['Aérodrome', '#1b5fbf'], nav: ['Moyens radio', '#2a9d8f'], obst: ['Obstacles', '#c47f00'], atc: ['Espaces / procédures', '#8a3ffc'], autre: ['Autres', '#666'] };

  // NOTAM gardés de la dernière récupération
  try { const c = JSON.parse(localStorage.getItem('kf.notam') || 'null'); if (c) { LIST = c.list.map(n => parse(n.raw, n.loc)).filter(Boolean); META = c.meta; } } catch (e) { /* */ }

  // ---------- pertinence pour le vol ----------
  function flight() {
    const app = A(); if (!app) return null;
    const S = app.S, p = app.params();
    let tm = 90; try { tm = (typeof KF !== 'undefined' ? KF : window.KF).computeLog(S.pts, p).totT || 90; } catch (e) { /* */ }
    const t0 = p.dep ? +p.dep : Date.now(), dur = tm * 60e3;
    const altMax = Math.max(parseFloat(S.p.alt) || 2500, ...S.pts.map(x => parseFloat(x.alt) || 0)) + 1000;
    return { pts: S.pts, t0: t0 - 3600e3, t1: t0 + dur + 3600e3, altMax, ads: app.routeAds().map(x => x.icao) };
  }
  function nmDist(la1, lo1, la2, lo2) { const k = Math.cos((la1 + la2) / 2 * Math.PI / 180); return Math.hypot((la2 - la1) * 60, (lo2 - lo1) * 60 * k); }
  function routeDist(n, pts) {
    if (n.lat === undefined || pts.length < 1) return Infinity;
    let best = Infinity;
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) { best = nmDist(n.lat, n.lon, pts[0].lat, pts[0].lon); continue; }
      const a = pts[i - 1], b = pts[i];
      const k = Math.cos(a.lat * Math.PI / 180), ax = a.lon * 60 * k, ay = a.lat * 60, bx = b.lon * 60 * k, by = b.lat * 60, px = n.lon * 60 * k, py = n.lat * 60;
      const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
      best = Math.min(best, Math.hypot(px - ax - t * dx, py - ay - t * dy));
    }
    return best;
  }
  function relevance(n, F) {
    const d = routeDist(n, F.pts) - (n.r || 0);
    const onRoute = F.ads.includes(n.a) || d <= 5;
    const inTime = (n.from || 0) <= F.t1 && (n.to === null || n.to >= F.t0);
    const inAlt = n.lo === undefined || n.lo <= F.altMax;
    const fir = /^[A-Z]{4}$/.test(n.a) && n.a.endsWith('FF') || n.a === n.fir; // NOTAM de FIR
    return { d, onRoute, inTime, inAlt, vol: onRoute && inTime && inAlt, fir };
  }

  // ---------- récupération ----------
  const FIRS = { PARIS: 'LFFF', BREST: 'LFRR', BORDEAUX: 'LFBB', REIMS: 'LFEE', MARSEILLE: 'LFMM' };
  function firsOfRoute() {
    const out = new Set(), app = A(), Z = window.KFZ && KFZ.data;
    if (Z) {
      Z.z.forEach(z => {
        if (z.t !== 'FIR') return;
        const code = Object.entries(FIRS).find(([k]) => (z.n || '').toUpperCase().includes(k));
        if (!code) return;
        const poly = Z.polys[z.g];
        if (app.S.pts.some(p => inPoly([p.lat, p.lon], poly))) out.add(code[1]);
      });
    }
    if (!out.size) out.add('LFFF');
    return [...out];
  }
  function inPoly(pt, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [yi, xi] = poly[i], [yj, xj] = poly[j]; if ((yi > pt[0]) !== (yj > pt[0]) && pt[1] < (xj - xi) * (pt[0] - yi) / (yj - yi) + xi) c = !c; } return c; }
  function idsForRoute() {
    const app = A(), F = flight(); if (!F) return [];
    const ids = new Set(F.ads.filter(x => /^LF[A-Z]{2}$/.test(x)));
    // terrains à moins de 5 NM de la route (zones de parachutage, travaux, etc. publiés sur ces terrains)
    const near = (app.AD.list || []).map(a => ({ i: a.i, d: routeDist({ lat: a.la, lon: a.lo }, F.pts) })).filter(x => x.d <= 5).sort((a, b) => a.d - b.d).slice(0, 15);
    near.forEach(x => ids.add(x.i));
    firsOfRoute().forEach(x => ids.add(x));
    return [...ids];
  }
  async function fetchAll() {
    const ids = idsForRoute();
    if (!ids.length) { err = 'Trace d’abord ta route : les NOTAM sont cherchés pour les terrains de la route et la FIR.'; render(); return; }
    busy = true; err = ''; render();
    try {
      const r = await fetch('api/notam?ids=' + ids.join(','));
      const j = await r.json();
      if (!j.notams || !j.notams.length) throw new Error((j.errors || ['aucune réponse']).join(' · '));
      const seen = new Set();
      LIST = j.notams.map(n => parse(n.raw, n.loc)).filter(n => n && !seen.has(n.id + n.a) && seen.add(n.id + n.a));
      META = { ids, at: j.fetchedAt, source: j.source, manual: false };
      saveCache();
    } catch (e) {
      err = 'La récupération automatique ne marche pas en ce moment : le service public de la FAA qu’utilisait KeyFlight a été fermé. Utilise la méthode SOFIA ci-dessous (2 gestes).';
    }
    busy = false; render(); draw(); if (A()) A().updateStatus();
  }
  function saveCache() { try { localStorage.setItem('kf.notam', JSON.stringify({ list: LIST.map(n => ({ raw: n.raw, loc: n.loc })), meta: META })); } catch (e) { /* */ } }

  // ---------- carte ----------
  function draw() {
    const app = A(); if (!app || !app.map) return;
    if (!layer) layer = L.layerGroup().addTo(app.map);
    layer.clearLayers();
    const F = flight(); if (!F || !document.getElementById('notam-map') || !document.getElementById('notam-map').checked) return;
    for (const n of LIST) {
      if (n.lat === undefined || n.r >= 50) continue; // NOTAM de FIR entière : pas de cercle
      const rel = relevance(n, F); if (!rel.inTime || !rel.onRoute) continue;
      const c = CAT[cat(n)][1];
      const circle = L.circle([n.lat, n.lon], { radius: Math.max(0.5, n.r) * 1852, color: c, weight: 1.5, dashArray: '4 4', fillColor: c, fillOpacity: .08 });
      circle.bindPopup(() => cardHtml(n, rel, true), { maxWidth: 360 });
      circle.bindTooltip('NOTAM ' + n.id + ' · ' + title(n), { sticky: true });
      layer.addLayer(circle);
    }
  }

  // ---------- rendu ----------
  function cardHtml(n, rel, compact) {
    const c = cat(n), active = (n.from || 0) <= Date.now() && (n.to === null || n.to >= Date.now());
    return `<article class="nt nt-${c} ${rel && rel.vol ? 'hit' : ''}" style="--nc:${CAT[c][1]}">
      <header><b>${esc(n.a)}</b> <span class="nt-id">${esc(n.id)}${n.kind === 'R' ? ' (remplace)' : n.kind === 'C' ? ' (annule)' : ''}</span>
        <span class="nt-cat">${esc(CAT[c][0])}</span>${active ? '<span class="nt-act">en vigueur</span>' : ''}</header>
      <h4>${esc(title(n))}</h4>
      <p class="nt-fr">${esc(translate(n.e))}</p>
      <dl><dt>Validité</dt><dd>${esc(fmtT(n.from))} → ${esc(fmtT(n.to))}${n.estTo ? ' (fin estimée)' : ''}<small>${n.from ? ' · local ' + esc(fmtL(n.from)) + (n.to && n.to !== Infinity ? ' → ' + esc(fmtL(n.to)) : '') : ''}</small></dd>
        ${n.d ? `<dt>Horaires</dt><dd>${esc(translate(n.d))}</dd>` : ''}
        ${n.lo !== undefined ? `<dt>Niveaux</dt><dd>${esc(n.f || altT(n.lo))} → ${esc(n.g || altT(n.hi))}${n.r ? ' · rayon ' + n.r + ' NM' : ''}</dd>` : ''}
        ${rel && isFinite(rel.d) ? `<dt>Ta route</dt><dd>${rel.d <= 0 ? 'traverse la zone du NOTAM' : 'à ' + rel.d.toFixed(1).replace('.', ',') + ' NM'}${rel.inAlt ? '' : ' · au-dessus de ton altitude'}</dd>` : ''}</dl>
      <details${compact ? '' : ''}><summary>Texte original</summary><pre>${esc(n.raw)}</pre></details></article>`;
  }
  function render() {
    const box = document.getElementById('notam'); if (!box) return;
    const F = flight();
    const rows = LIST.map(n => ({ n, rel: F ? relevance(n, F) : null }));
    const shown = rows.filter(x => filter === 'tout' || !x.rel || (filter === 'route' ? x.rel.onRoute || x.rel.fir : x.rel.vol || (x.rel.fir && x.rel.inTime && x.rel.inAlt && x.rel.d <= 5)));
    shown.sort((a, b) => (b.rel && b.rel.vol) - (a.rel && a.rel.vol) || (a.n.a > b.n.a ? 1 : -1));
    const groups = {};
    shown.forEach(x => (groups[x.n.a] ||= []).push(x));
    const age = META && META.at ? Math.round((Date.now() - Date.parse(META.at)) / 60000) : null;
    box.innerHTML = `<div class="nt-top">
        <div><h2>NOTAM</h2><p class="muted small">${META ? (META.manual ? 'Collés manuellement' : 'Source : ' + esc(META.source || '') + ' via le service NOTAM public de la FAA') + (age !== null ? ' · il y a ' + (age < 60 ? age + ' min' : Math.round(age / 60) + ' h') : '') + (META.ids ? ' · ' + esc(META.ids.join(' ')) : '') : 'Pas encore récupérés'}</p></div>
        <div class="nt-actions"><button class="btn" id="nt-fetch" ${busy ? 'disabled' : ''}>${busy ? 'Récupération…' : '↻ Récupérer pour ma route'}</button><button class="btn ghost" id="nt-paste-btn">Coller mes NOTAM</button></div></div>
      ${err ? `<p class="nt-err">${esc(err)}</p>` : ''}
      ${age !== null && age > 180 ? '<p class="nt-err">Liste vieille de plus de 3 h : actualise juste avant le vol.</p>' : ''}
      <div class="nt-paste" id="nt-paste" ${err || !LIST.length ? '' : 'hidden'}><p class="small"><b>Méthode sûre :</b> ouvre SOFIA Briefing, fais ta préparation de vol (NOTAM « Route » ou « Aérodrome »), copie tout le texte des NOTAM, reviens ici et touche « Coller et décoder ».</p>
        <div class="row-actions"><a class="btn" href="https://sofia-briefing.aviation-civile.gouv.fr" target="_blank" rel="noopener">↗ Ouvrir SOFIA Briefing</a><button class="btn primary" id="nt-clip">📋 Coller et décoder</button></div>
        <textarea id="nt-text" rows="6" placeholder="Ou colle le texte ici à la main :&#10;A1234/26 NOTAMN&#10;Q) LFFF/QMRLC/IV/NBO/A/000/999/4903N00213E005&#10;A) LFPA B) 2612101200 C) 2612201800&#10;E) RWY 05/23 CLSD"></textarea><button class="btn" id="nt-parse">Décoder le texte collé</button></div>
      <div class="nt-bar"><div class="nt-seg" role="group">${[['vol', 'Mon vol'], ['route', 'Ma route'], ['tout', 'Tout']].map(([k, l]) => `<button class="${filter === k ? 'on' : ''}" data-nf="${k}">${l}</button>`).join('')}</div>
        <label class="chk"><input type="checkbox" id="notam-map" ${localStorage.getItem('kf.nmap') === '0' ? '' : 'checked'}> sur la carte</label>
        <span class="muted small">${shown.length} affiché(s) sur ${LIST.length}</span></div>
      ${!LIST.length ? '<p class="muted">Aucun NOTAM chargé. Trace ta route puis « Récupérer pour ma route ».</p>' : ''}
      ${Object.entries(groups).map(([k, arr]) => `<section class="nt-grp"><h3>${esc(k)}${A().AD.byId[k] ? ' <small>' + esc(A().AD.byId[k].n) + '</small>' : /FF$|RR$|BB$|EE$|MM$/.test(k) ? ' <small>FIR</small>' : ''} <span class="muted small">${arr.length}</span></h3>${arr.map(x => cardHtml(x.n, x.rel)).join('')}</section>`).join('')}
      <p class="note">Décodage et traduction automatiques, à titre d’aide : le texte original fait foi. Vérifie toujours les NOTAM et SUP AIP sur SOFIA Briefing avant le vol (couverture du service FAA non garantie à 100 %).</p>`;
  }
  document.addEventListener('click', e => {
    const t = e.target;
    if (t.id === 'nt-fetch') fetchAll();
    if (t.id === 'nt-paste-btn') { const p = document.getElementById('nt-paste'); p.hidden = !p.hidden; }
    if (t.id === 'nt-clip') {
      if (!navigator.clipboard || !navigator.clipboard.readText) { err = 'Ton navigateur ne permet pas de lire le presse-papiers : colle le texte à la main dans la case, puis « Décoder ».'; render(); return; }
      navigator.clipboard.readText().then(txt => { document.getElementById('nt-text').value = txt; document.getElementById('nt-parse').click(); })
        .catch(() => { err = 'Accès au presse-papiers refusé : appuie longuement dans la case, « Coller », puis « Décoder ».'; render(); });
      return;
    }
    if (t.id === 'nt-parse') {
      const l = splitRaw(document.getElementById('nt-text').value);
      if (!l.length) { err = 'Aucun NOTAM reconnu dans le texte collé (il faut les champs Q) A) B) C) E)).'; render(); return; }
      LIST = l; META = { at: new Date().toISOString(), manual: true }; err = ''; saveCache(); render(); draw(); A().updateStatus();
    }
    if (t.dataset && t.dataset.nf) { filter = t.dataset.nf; try { localStorage.setItem('kf.nfilter', filter); } catch (x) { /* */ } render(); }
  });
  document.addEventListener('change', e => { if (e.target.id === 'notam-map') { try { localStorage.setItem('kf.nmap', e.target.checked ? '1' : '0'); } catch (x) { /* */ } draw(); } });
  document.addEventListener('kf:route', () => { draw(); });

  function status() {
    if (!LIST.length) return '';
    const F = flight(); if (!F) return '';
    return LIST.some(n => { const r = relevance(n, F); return r.vol && /^(R|W|MR|FA)/.test(n.subj || ''); }) ? 'warn' : 'ok';
  }
  function forDossier() {
    const F = flight(); if (!F) return [];
    return LIST.map(n => ({ n, rel: relevance(n, F) })).filter(x => x.rel.vol).map(x => ({ id: x.n.id, a: x.n.a, title: title(x.n), fr: translate(x.n.e), from: fmtT(x.n.from), to: fmtT(x.n.to), raw: x.n.raw }));
  }
  return { render, draw, fetchAll, status, forDossier, parse, splitRaw, translate, title, get list() { return LIST; } };
})();
window.KFN = KFN;
