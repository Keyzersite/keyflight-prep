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

## Sources des données

- Terrains, pistes, fréquences : [OurAirports](https://ourairports.com/data/) (domaine public, communautaire : à vérifier sur la VAC).
- METAR / TAF : NOAA Aviation Weather Center.
- Fonds de carte : IGN Géoplateforme (Etalab 2.0), OpenTopoMap, OpenStreetMap.
- Cartes VAC : liens vers l'Atlas VAC du SIA, cycle AIRAC en vigueur.

## Feuille de route

- **V2** : NOTAM, performances décollage / atterrissage, VAC sur la carte, espaces aériens, coupe verticale, mise à jour automatique des données à chaque cycle AIRAC.
- **V3** : suivi GPS en direct, mode hors connexion poussé, comptes synchronisés.
