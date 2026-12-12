/* KeyFlight Prep — données de référence */
'use strict';

// Avion par défaut : fiche de pesée F-GMXK (Robin HR200) du 06/05/2014, Persan-Beaumont.
// Bras de levier en mètres, masses en kg. Limites bagages et carburant : à confirmer avec le manuel de vol.
const DEFAULT_AIRCRAFT = [{
  id: 'F-GMXK',
  type: 'Robin HR200',
  emptyMass: 522,
  emptyArm: 0.3271,
  mtow: 780,
  stations: [
    { id: 'pilot', label: 'Pilote', arm: 0.45, def: 75 },
    { id: 'pax', label: 'Passager avant', arm: 0.45, def: 0 },
    { id: 'bag', label: 'Bagages', arm: 1.20, def: 0, max: 35 }
  ],
  fuel: { arm: 1.10, capacity: 118, density: 0.72 },
  // Enveloppe : liste de points [bras (m), masse (kg)], parcourue dans l'ordre
  envelope: [[0.22, 500], [0.22, 580], [0.32, 780], [0.46, 780], [0.46, 500]],
  tas: 110,
  conso: 25,
  source: 'Fiche de pesée du 06/05/2014 (Persan-Beaumont). Bagages max et capacité carburant à confirmer avec le manuel de vol.'
}];

// Fonds de carte (aucune clé nécessaire)
const MAP_LAYERS = {
  // Carte aéronautique SIA 1/250 000, découpée en tuiles par scripts/sia_tiles.py (Licence Ouverte du SIA)
  sia: {
    url: 'tiles/sia-rp/{z}/{x}/{y}.webp', meta: 'tiles/sia-rp/meta.json',
    attr: 'Carte SIA 1/250 000 Région Parisienne — Licence Ouverte SIA', maxZoom: 14, maxNativeZoom: 12, minNativeZoom: 7,
    under: 'plan'
  },
  plan: {
    url: 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/png',
    attr: '© IGN — Géoplateforme (Etalab 2.0)', maxZoom: 18
  },
  ortho: {
    url: 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/jpeg',
    attr: '© IGN — BD ORTHO (Etalab 2.0)', maxZoom: 19
  },
  topo: {
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attr: '© OpenTopoMap (CC-BY-SA), © contributeurs OpenStreetMap', maxZoom: 17
  },
  osm: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attr: '© contributeurs OpenStreetMap', maxZoom: 19
  }
};

// Cycle AIRAC : référence connue 26 NOV 2026, cycles de 28 jours
const AIRAC_REF = Date.UTC(2026, 10, 26);
function airacDate(d) {
  const t = (d || new Date()).getTime();
  const n = Math.floor((t - AIRAC_REF) / (28 * 864e5));
  return new Date(AIRAC_REF + n * 28 * 864e5);
}
function airacLabel(d) {
  const m = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
  const a = airacDate(d);
  return String(a.getUTCDate()).padStart(2, '0') + '_' + m[a.getUTCMonth()] + '_' + a.getUTCFullYear();
}
// Lien VAC SIA (Atlas VAC du cycle en vigueur) + page d'index en secours
function vacUrl(icao) {
  return 'https://www.sia.aviation-civile.gouv.fr/media/dvd/eAIP_' + airacLabel() + '/Atlas-VAC/PDF_AIPparSSection/VAC/AD/AD-2.' + icao + '.pdf';
}
function vacIndexUrl() {
  return 'https://www.sia.aviation-civile.gouv.fr/media/dvd/eAIP_' + airacLabel() + '/Atlas-VAC/FR/VACProduitPartie.htm';
}
