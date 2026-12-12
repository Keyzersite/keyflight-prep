# KeyFlight Prep

Outil de préparation de vol VFR (PPL) : navigation, météo, masse et centrage, carburant, dossier de vol.

> ⚠️ **Outil fait maison, non officiel, non certifié.** Il ne remplace pas la préparation réglementaire sur documents officiels (cartes et VAC du SIA, manuel de vol, briefing météo et NOTAM officiels). Le commandant de bord reste seul responsable de la décision d'entreprendre le vol.

## Ce que fait la V1

- **Carte** : fonds IGN (plan, satellite), topo, OSM. Recherche des terrains français, tracé au doigt, points déplaçables, poignées pour insérer un point au milieu d'une branche.
- **Log de navigation** : Rv, Rm, Cm (vent et déclinaison), distance, Vs, temps, heure estimée, carburant par branche. Escales verticale / touché / complet.
- **Météo** : METAR et TAF décodés des terrains de la route, composantes vent / piste, METAR le plus proche pour les petits terrains.
- **Avion** : F-GMXK (HR200) depuis la fiche de pesée, graphique de centrage décollage / atterrissage / sans carburant, bilan carburant, GO / NO GO. Ajout et modification d'avions.
- **Dossier** : log imprimable (HE / HR), terrains et fréquences, carburant, masse et centrage, météo, notes. Impression PDF, export GPX, import GPX ou nav.
- Navigations enregistrées sur l'appareil, thème clair / sombre, installable sur tablette (PWA).

## Mise en ligne (Cloudflare Workers)

Le site est déployé comme **Worker avec fichiers statiques** (`wrangler.jsonc`) :

1. Cloudflare → **Compute** → **Workers & Pages** → **Create** → **Import a repository** → `keyflight-prep`.
2. Laisser la commande de déploiement par défaut : `npx wrangler deploy`.
3. À chaque modification du dépôt, Cloudflare redéploie tout seul.

Au déploiement, Wrangler lance `node scripts/build-data.mjs` (base des terrains depuis OurAirports), publie les fichiers du site et le Worker `src/worker.js`, qui répond aussi au relais météo `/api/wx`. Les fichiers listés dans `.assetsignore` ne sont pas publiés.

## Carte SIA 1/250 000

La carte aéronautique du SIA est affichée en fond de carte, calée au mètre près.

1. Déposer le PDF du SIA dans `cartes-sia/` (GitHub → *Add file* → *Upload files*).
2. Le robot `.github/workflows/cartes-sia.yml` lance `scripts/sia_tiles.py` : calage automatique sur le carroyage Lambert 93 du PDF (méridiens et parallèles vectoriels), découpage en tuiles WebP zoom 7 à 12 dans `tiles/sia-rp/`.
3. Cloudflare redéploie le site avec la nouvelle édition.

Le script refuse une carte si le calage n'est pas cohérent (résidus, longitudes, échelle), pour ne jamais afficher une carte décalée.

## Sources des données

- Terrains, pistes, fréquences : [OurAirports](https://ourairports.com/data/) (domaine public, communautaire : à vérifier sur la VAC).
- METAR / TAF : NOAA Aviation Weather Center.
- Fonds de carte : IGN Géoplateforme (Etalab 2.0), OpenTopoMap, OpenStreetMap.
- Cartes VAC : liens vers l'Atlas VAC du SIA, cycle AIRAC en vigueur.
- Carte aéronautique 1/250 000 : SIA, Licence Ouverte (produits numériques en libre disposition).

## Feuille de route

- **V2** : NOTAM, performances décollage / atterrissage, VAC sur la carte, espaces aériens, coupe verticale, mise à jour automatique des données à chaque cycle AIRAC.
- **V3** : suivi GPS en direct, mode hors connexion poussé, comptes synchronisés.
