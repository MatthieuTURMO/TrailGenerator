# TrailGenerator

Application web qui génère des boucles de course à pied à partir d'un départ, d'une distance, d'un dénivelé positif (D+) et d'un terrain (route ou trail). Elle affiche jusqu'à 3 boucles différentes, les plus proches de la cible, et les exporte en GPX pour Garmin Connect et une montre comme la Forerunner 970.

Le site est statique : HTML, CSS et JavaScript, sans backend ni étape de build.

**Site :** https://matthieuturmo.github.io/TrailGenerator/

## Obtenir une clé API

Les itinéraires et les adresses viennent d'openrouteservice, un service de HeiGIT. Il faut une clé personnelle gratuite :

1. Créez un compte sur https://account.heigit.org.
2. Copiez votre clé depuis ce compte.
3. Dans l'application, ouvrez « Clé API », collez la clé, puis choisissez « Enregistrer ».

Le quota gratuit annoncé est de 2000 itinéraires par jour et 40 par minute. Votre compte HeiGIT indique les valeurs à jour.

### Où va la clé

La clé est enregistrée en clair dans le `localStorage` de votre navigateur. Elle n'est envoyée qu'à `api.heigit.org`. Le bouton « Effacer la clé » la supprime.

> **Attention :** le `localStorage` est partagé entre tous les sites d'un même compte `github.io`. Tout autre site publié sous `https://matthieuturmo.github.io/` peut donc lire la clé et les réglages, dont le dernier point de départ. Le préfixe `trailgenerator:` évite les collisions de noms, mais ne protège pas la clé. N'hébergez sous ce compte que des sites de confiance, et effacez la clé sur un appareil partagé.

## Utiliser l'application

1. Choisissez le départ : adresse, clic sur la carte ou géolocalisation.
2. Indiquez la distance (de 1 à 100 km), le D+ et le terrain.
3. Choisissez « Générer les boucles ».
4. Comparez les boucles, puis choisissez « Télécharger le GPX » ou « Partager le GPX » (si le navigateur le permet). « Autres propositions » lance une nouvelle recherche.

Le bouton « Agrandir », sur la carte, l’affiche sur toute la page. « Réduire » ou la touche Échap revient à la vue normale.

Une recherche envoie au plus 30 requêtes d'itinéraire. Une deuxième recherche lancée aussitôt peut attendre jusqu'à une minute, pour respecter la limite de 40 par minute.

openrouteservice ne permet pas de demander un D+ précis : l'application essaie une vingtaine de boucles, corrige la distance des meilleures et garde les plus proches. Si la cible est hors de portée depuis ce départ, elle affiche la meilleure boucle et l'écart.

« Ouvrir dans Google Maps » donne un aperçu à pied de la boucle dans un nouvel onglet. Google Maps n'accepte que quelques points de passage (3 sur un téléphone ou une tablette, 9 sur ordinateur) et recalcule le chemin entre eux : il peut s'écarter de la boucle, surtout sur les sentiers. Pour courir, utilisez le GPX. Le départ et ces points ne sont transmis à Google que si vous ouvrez le lien.

## Importer dans Garmin Connect

Les noms des menus peuvent varier selon la version.

### Sur iPhone

1. Choisissez « Télécharger le GPX » sous la boucle voulue.
2. Ouvrez le fichier dans l'application Fichiers (dossier Téléchargements), puis touchez l'icône de partage.
3. Choisissez Garmin Connect, puis enregistrez le parcours.

« Partager le GPX » sert à envoyer le fichier par message, e-mail ou AirDrop. Garmin Connect peut être absent de ce menu quand le partage part du navigateur ([bug WebKit 261498](https://bugs.webkit.org/show_bug.cgi?id=261498)).

### Sur ordinateur

1. Sur ordinateur, ouvrez https://connect.garmin.com et connectez-vous.
2. Dans le menu, ouvrez « Entraînement », puis « Parcours ».
3. Choisissez « Importer », puis le fichier GPX téléchargé.
4. Sélectionnez le type course à pied (ou trail) et enregistrez le parcours.

Garmin peut recalculer les altitudes : un D+ différent de celui de l'application est normal.

## Envoyer à la montre

1. Dans Garmin Connect, ouvrez le parcours enregistré.
2. Choisissez l'envoi vers un appareil, puis votre montre.
3. Synchronisez la montre avec l'application Garmin Connect du téléphone, ou avec Garmin Express sur ordinateur.
4. Sur la montre, ouvrez une activité de course à pied, puis son menu de navigation, et choisissez le parcours dans la liste.

Vérifiez toujours l'accès et la sécurité du parcours avant de partir.

## Lancer en local

Les modules JavaScript ne se chargent pas en ouvrant `index.html` directement : il faut un serveur local.

```sh
git clone https://github.com/MatthieuTURMO/TrailGenerator.git
cd TrailGenerator
python3 -m http.server 8000 --bind 127.0.0.1
```

Ouvrez ensuite http://localhost:8000. Sous Windows, la commande est souvent `py` au lieu de `python3`.

## Déployer sur GitHub Pages

1. Dans le dépôt GitHub, ouvrez « Settings », puis « Pages ».
2. Sous « Build and deployment », choisissez « Deploy from a branch ».
3. Sélectionnez la branche à publier et le dossier `/ (root)`, puis « Save ».

Chaque push sur cette branche met le site à jour après une minute ou deux. Tous les chemins sont relatifs : le site fonctionne sous n'importe quel nom de dépôt.

## Développement

| Fichier | Rôle |
|---|---|
| `js/app.js` | Interface, carte, réglages mémorisés |
| `js/api.js` | Appels à openrouteservice et messages d'erreur |
| `js/recherche.js` | Déroulement d'une recherche et budget de requêtes |
| `js/boucles.js` | Distance, D+, score, recouvrement, sélection |
| `js/debit.js` | Limite par minute |
| `js/gpx.js` | Export GPX 1.1 |

Tests de la logique, avec Node.js 22 ou plus récent et sans dépendance :

```sh
node --test
```

Parcours complet dans Chromium, avec API et tuiles simulées. Playwright n'est pas fourni par le dépôt :

```sh
npm install --no-save playwright
npx playwright install chromium
npm run test:navigateur
```

## Crédits

- Itinéraires et adresses : © [openrouteservice.org](https://openrouteservice.org) par [HeiGIT](https://heigit.org)
- Données et fond de carte : © [contributeurs OpenStreetMap](https://www.openstreetmap.org/copyright)
- Carte : [Leaflet](https://leafletjs.com) 1.9.4, licence dans `vendor/leaflet/LICENSE`
