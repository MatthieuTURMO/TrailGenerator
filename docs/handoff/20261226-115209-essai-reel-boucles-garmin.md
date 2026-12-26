# Handoff : TrailGenerator, avant l'essai réel

**Créé :** 2026-12-26T11:52:09Z
**Dossier :** /home/user/TrailGenerator
**Dépôt :** github.com/MatthieuTURMO/TrailGenerator @ claude/optimistic-noether-50z2bz (5ded0cf)

## Objectif
Application web statique (GitHub Pages) qui génère 3 boucles de course à pied selon le départ, la distance, le D+ et le terrain, exportables en GPX pour Garmin Connect puis une Forerunner 970. HTML/CSS/JS sans framework, sans backend ni build, interface en français.

## État
En cours. Code terminé et testé avec une API simulée. En attente de l'essai réel par l'utilisateur sur GitHub Pages ; aucun résultat reçu.

## Fait
- Skills ponytail, handoff et caveman : `.claude/skills/`
- Logique pure : `js/boucles.js`, `js/gpx.js`, `js/debit.js`
- API et recherche : `js/api.js`, `js/recherche.js`
- Interface : `index.html`, `css/style.css`, `js/app.js`
- Leaflet 1.9.4 copié : `vendor/leaflet/`
- Tests : 17 tests `node --test` réussis ; parcours Chromium réussi à 1280 px et 390 px

## Décisions
- Essai réel sur GitHub Pages, choix de l'utilisateur. Il l'active lui-même.
- Géocodage : `GET https://api.heigit.org/pelias/v1/search`, clé dans `Authorization`, d'après le client Python officiel. Isolé dans `chercherAdresse`.
- Score : écart relatif de distance + écart relatif de D+ + 0,3 × part répétée. Le D+ est rapporté à max(cible, 10 m par km), ce qui règle la cible 0.
- Boucles différentes : recouvrement inférieur à 60 % sur une grille de 30 m.
- 20 boucles, puis corrections en deux vagues ; 30 requêtes au plus, nouvelles tentatives comprises.
- 403 : le message cite aussi le quota journalier, car l'API ne semble pas toujours distinguer les deux cas. À confirmer.
- 429 ou clé refusée : arrêt des envois, boucles déjà obtenues conservées.

## Prochaines étapes
1. Recueillir le retour d'essai : adresse, fond de carte, distance et D+ des boucles, import Garmin, messages d'erreur.
2. Corriger ce que l'essai révèle. Si CORS bloque, proposer une alternative à l'utilisateur avant de coder.
3. Rédiger `README.md` : obtention de la clé, serveur local, déploiement GitHub Pages, import Garmin Connect, envoi à la montre, et partage du localStorage entre les sites d'un même compte github.io.
4. Lister ce qui reste non vérifié, puis supprimer ce fichier.

## Questions ouvertes
- Non vérifié : API réelle (CORS, géocodage, format des réponses, quotas), tuiles OpenStreetMap réelles, qualité des boucles, import Garmin, montre, Safari et Firefox.
- Quota de 2000 par jour et 40 par minute : vu dans un extrait de recherche seulement. Le compte HeiGIT fait foi.
- Le dépôt était vide : la branche de travail est devenue la branche par défaut. Création de `main` à décider avec l'utilisateur.

## Repères
- Itinéraire et erreurs : `js/api.js`, `demanderBoucle`, `typeErreur`
- Budget et vagues : `js/recherche.js`, `chercher`
- Limite par minute : `js/debit.js`, `attendreCreneau`
- Tests : `node --test`
- Tests navigateur : `npm run test:navigateur` (Playwright requis, non fourni par le dépôt)
- Réglages Pages : https://github.com/MatthieuTURMO/TrailGenerator/settings/pages

## À ne pas faire
- Sans accord de l'utilisateur : push sur main, pull request, fusion, nouveau dépôt, activation de GitHub Pages.
- Demander la clé dans le chat, ou l'écrire dans le code, les logs ou un fichier.
- Utiliser `api.openrouteservice.org` : domaine arrêté.
- Contourner le réseau de la session, qui bloque HeiGIT : simuler et le dire.
- Ajouter une dépendance, un CDN ou une étape de build.

## Style demandé
ponytail (full) pour le code ; caveman (normal), en français, pour le chat seulement ; français normal partout ailleurs.

## Reprise
Lire ce fichier, lancer `node --test`, puis demander à l'utilisateur le résultat de l'essai réel.
