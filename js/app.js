import { chercherAdresse, demanderBoucle } from './api.js';
import { cibleAtteinte, distancesCumulees, ecarts } from './boucles.js';
import { attendreCreneau } from './debit.js';
import { lienGoogleMaps } from './googlemaps.js';
import { creerGpx, nomBoucle, nomFichier } from './gpx.js';
import { BUDGET, NB_INITIAL, chercher } from './recherche.js';

const L = window.L;
const $ = (id) => document.getElementById(id);
// Le localStorage est commun à tous les sites d'un compte github.io, d'où le préfixe.
const CLE_API = 'trailgenerator:cle';
const REGLAGES = 'trailgenerator:reglages';
const COULEURS = ['#1d5fd1', '#c2410c', '#d6409f'];

// Si le navigateur interdit le localStorage, tout reste en mémoire le temps de la visite.
const memoire = new Map();
const stockage = {
  getItem(cle) {
    try {
      return localStorage.getItem(cle) ?? memoire.get(cle) ?? null;
    } catch {
      return memoire.get(cle) ?? null;
    }
  },
  setItem(cle, valeur) {
    try {
      localStorage.setItem(cle, valeur);
      memoire.delete(cle);
    } catch {
      memoire.set(cle, valeur);
    }
  },
  removeItem(cle) {
    memoire.delete(cle);
    try {
      localStorage.removeItem(cle);
    } catch {
      // Rien n'a pu y être écrit.
    }
  },
};

let depart = null;
let rechercheAdresse = null;
let recherche = null;
let traces = [];
let seed = Math.floor(Math.random() * 1_000_000);

const nombre = (valeur, decimales = 0) =>
  valeur.toLocaleString('fr-FR', { maximumFractionDigits: decimales });
const signe = (valeur, decimales = 0) =>
  valeur.toLocaleString('fr-FR', { maximumFractionDigits: decimales, signDisplay: 'exceptZero' });

function element(balise, proprietes = {}, ...enfants) {
  const el = Object.assign(document.createElement(balise), proprietes);
  el.append(...enfants);
  return el;
}

function afficherMessage(texte, erreur = false) {
  $('message').textContent = texte;
  $('message').classList.toggle('erreur', erreur);
}

// Une erreur imprévue garde un texte neutre : son détail pourrait contenir une donnée sensible.
function afficherErreur(erreur) {
  afficherMessage(erreur.type ? erreur.message : 'Une erreur inattendue est survenue. Rechargez la page.', true);
}

// --- Carte ---

const carte = L.map('carte').setView([46.6, 2.4], 5);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution:
    '© <a href="https://www.openstreetmap.org/copyright">contributeurs OpenStreetMap</a> | © <a href="https://openrouteservice.org">openrouteservice.org</a> par HeiGIT',
}).addTo(carte);
const marqueur = L.marker([0, 0], { alt: 'Départ', keyboard: false });
const curseur = L.circleMarker([0, 0], {
  radius: 7, color: '#fff', weight: 2, fillColor: '#1b2a22', fillOpacity: 1, interactive: false,
});

// Agrandissement en CSS : Safari sur iPhone ne permet pas le plein écran natif hors vidéo.
const boutonAgrandir = element('button', { type: 'button', textContent: 'Agrandir', ariaLabel: 'Agrandir la carte' });

function agrandirCarte(active) {
  document.body.classList.toggle('carte-agrandie', active);
  // Le reste de la page est masqué par la carte : le clavier ne doit pas y aller.
  document.querySelectorAll('header, footer, main > :not(#carte)').forEach((el) => { el.inert = active; });
  boutonAgrandir.textContent = active ? 'Réduire' : 'Agrandir';
  boutonAgrandir.ariaLabel = `${boutonAgrandir.textContent} la carte`;
  carte.invalidateSize({ animate: false });
  if (!active) $('carte').scrollIntoView({ block: 'nearest' });
}

boutonAgrandir.addEventListener('click', () => agrandirCarte(!document.body.classList.contains('carte-agrandie')));
document.addEventListener('keydown', ({ key }) => {
  if (key === 'Escape' && document.body.classList.contains('carte-agrandie')) agrandirCarte(false);
});
const controleAgrandir = L.control({ position: 'topright' });
controleAgrandir.onAdd = () => {
  const boite = element('div', {}, boutonAgrandir);
  // Sans cela, un clic sur le bouton choisirait aussi un départ.
  L.DomEvent.disableClickPropagation(boite);
  return boite;
};
controleAgrandir.addTo(carte);

// --- Clé API ---

function afficherEtatCle() {
  const presente = Boolean(stockage.getItem(CLE_API));
  $('etat-cle').textContent = presente ? '(enregistrée)' : '(à renseigner)';
  $('effacer-cle').disabled = !presente;
  $('bloc-cle').open = !presente;
}

function lireCle() {
  const cle = stockage.getItem(CLE_API);
  if (!cle) {
    $('bloc-cle').open = true;
    $('cle').focus();
    afficherMessage('Renseignez d’abord votre clé API.', true);
  }
  return cle;
}

$('form-cle').addEventListener('submit', (evenement) => {
  evenement.preventDefault();
  const cle = $('cle').value.trim();
  if (!/^[\x21-\x7e]+$/.test(cle)) {
    afficherMessage('Cette clé est vide ou contient des caractères non valides. Copiez-la à nouveau.', true);
    return;
  }
  stockage.setItem(CLE_API, cle);
  $('cle').value = '';
  afficherEtatCle();
  afficherMessage('Clé enregistrée dans ce navigateur.');
});

$('effacer-cle').addEventListener('click', () => {
  stockage.removeItem(CLE_API);
  $('cle').value = '';
  afficherEtatCle();
  afficherMessage('Clé effacée de ce navigateur.');
});

// --- Départ ---

function enregistrerReglages() {
  stockage.setItem(
    REGLAGES,
    JSON.stringify({
      depart,
      distance: $('distance').value,
      denivele: $('denivele').value,
      terrain: document.querySelector('[name=terrain]:checked').value,
    }),
  );
}

function viderLieux() {
  rechercheAdresse?.abort();
  $('lieux').replaceChildren();
  $('lieux').hidden = true;
}

function choisirDepart(nouveau, zoom) {
  viderLieux();
  depart = nouveau;
  $('adresse').value = depart.adresse ? depart.nom : '';
  $('depart').textContent = `Départ : ${depart.nom}`;
  marqueur.setLatLng([depart.lat, depart.lon]).addTo(carte);
  if (zoom) carte.setView([depart.lat, depart.lon], zoom);
  enregistrerReglages();
}

// Un texte modifié ne correspond plus au départ choisi : il faut refaire la recherche.
$('adresse').addEventListener('input', () => {
  viderLieux();
  depart = null;
  marqueur.remove();
  $('depart').textContent = 'Aucun départ choisi';
});

$('form-adresse').addEventListener('submit', async (evenement) => {
  evenement.preventDefault();
  const texte = $('adresse').value.trim();
  if (!texte) return afficherMessage('Saisissez une adresse.', true);
  const cle = lireCle();
  if (!cle) return;
  viderLieux();
  const controle = new AbortController();
  rechercheAdresse = controle;
  afficherMessage('Recherche de l’adresse…');
  try {
    const lieux = await chercherAdresse(texte, cle, controle.signal);
    $('lieux').replaceChildren(
      ...lieux.map((lieu) =>
        element('li', {}, element('button', {
          type: 'button',
          textContent: lieu.nom,
          onclick: () => {
            choisirDepart({ ...lieu, adresse: true }, 14);
            afficherMessage('');
            $('distance').focus();
          },
        })),
      ),
    );
    $('lieux').hidden = false;
    afficherMessage('Choisissez une adresse dans la liste.');
  } catch (erreur) {
    if (controle.signal.aborted) {
      if (rechercheAdresse === controle) afficherMessage('');
    } else afficherErreur(erreur);
  }
});

carte.on('click', ({ latlng }) => {
  const { lat, lng: lon } = latlng.wrap();
  choisirDepart({ lat, lon, nom: `point sur la carte (${lat.toFixed(5)}, ${lon.toFixed(5)})` });
});

$('geolocaliser').addEventListener('click', () => {
  if (!navigator.geolocation) return afficherMessage('Ce navigateur ne permet pas la géolocalisation.', true);
  afficherMessage('Localisation en cours…');
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      choisirDepart({ lat: coords.latitude, lon: coords.longitude, nom: 'ma position' }, 14);
      afficherMessage('');
    },
    ({ code }) =>
      afficherMessage(
        code === 1
          ? 'Localisation refusée. Autorisez-la dans le navigateur, ou cliquez sur la carte.'
          : 'Position introuvable. Saisissez une adresse ou cliquez sur la carte.',
        true,
      ),
    { enableHighAccuracy: true, timeout: 15_000 },
  );
});

// --- Résultats ---

const SVG = 'http://www.w3.org/2000/svg';
function svg(balise, attributs) {
  const el = document.createElementNS(SVG, balise);
  for (const [nom, valeur] of Object.entries(attributs)) el.setAttribute(nom, valeur);
  return el;
}

function creerProfil(boucle, couleur) {
  const cumul = distancesCumulees(boucle.coords);
  const altitudes = boucle.coords.map((c) => c[2]);
  let bas = Infinity;
  let haut = -Infinity;
  for (const a of altitudes) {
    bas = Math.min(bas, a);
    haut = Math.max(haut, a);
  }
  const total = cumul.at(-1) || 1;
  // Au moins 50 m d'amplitude, pour qu'un parcours plat paraisse plat.
  const amplitude = Math.max(haut - bas, 50);
  const x = (i) => (cumul[i] / total) * 300;
  const y = (i) => 86 - ((altitudes[i] - bas) / amplitude) * 80;
  const ligne = altitudes.map((_, i) => `${x(i).toFixed(1)},${y(i).toFixed(1)}`).join(' ');

  const resume = `Altitude de ${nombre(bas)} à ${nombre(haut)} m`;
  const dessin = svg('svg', {
    class: 'profil', viewBox: '0 0 300 90', preserveAspectRatio: 'none', role: 'img',
    'aria-label': `Profil altimétrique. ${resume}`,
  });
  const repere = svg('line', { y1: 0, y2: 90, stroke: '#1b2a22', 'vector-effect': 'non-scaling-stroke', visibility: 'hidden' });
  dessin.append(
    svg('polygon', { points: `0,90 ${ligne} 300,90`, fill: couleur, 'fill-opacity': 0.12 }),
    svg('polyline', { points: ligne, fill: 'none', stroke: couleur, 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke' }),
    repere,
  );
  const legende = element('p', { className: 'legende-profil', textContent: resume });

  dessin.addEventListener('pointermove', (evenement) => {
    const cadre = dessin.getBoundingClientRect();
    const position = ((evenement.clientX - cadre.left) / cadre.width) * total;
    const i = Math.max(0, cumul.findIndex((d) => d >= position));
    repere.setAttribute('x1', x(i));
    repere.setAttribute('x2', x(i));
    repere.setAttribute('visibility', 'visible');
    legende.textContent = `${nombre(cumul[i] / 1000, 1)} km : ${nombre(altitudes[i])} m`;
    curseur.setLatLng([boucle.coords[i][1], boucle.coords[i][0]]).addTo(carte);
  });
  const quitter = () => {
    repere.setAttribute('visibility', 'hidden');
    legende.textContent = resume;
    curseur.remove();
  };
  dessin.addEventListener('pointerleave', quitter);
  dessin.addEventListener('pointercancel', quitter);
  return [dessin, legende];
}

const fichierGpx = (boucle) =>
  new File([creerGpx(boucle.coords, nomBoucle(boucle))], nomFichier(boucle), { type: 'application/gpx+xml' });

// Certains navigateurs partagent des fichiers, mais refusent le GPX.
const partageable = (boucle) => navigator.canShare?.({ files: [fichierGpx(boucle)] }) ?? false;

async function partager(boucle) {
  try {
    await navigator.share({ files: [fichierGpx(boucle)] });
  } catch (erreur) {
    // AbortError : l'utilisateur a fermé le menu de partage.
    if (erreur.name !== 'AbortError') afficherMessage('Le partage a échoué. Utilisez « Télécharger le GPX ».', true);
  }
}

function telecharger(boucle) {
  const url = URL.createObjectURL(fichierGpx(boucle));
  const lien = element('a', { href: url, download: nomFichier(boucle) });
  document.body.append(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// Google Maps accepte 9 étapes, mais seulement 3 dans un navigateur mobile.
const nbEtapesGoogleMaps = () => (matchMedia('(pointer: coarse)').matches ? 3 : 9);

function activer(index) {
  [...$('liste').children].forEach((fiche, i) => {
    fiche.classList.toggle('active', i === index);
    fiche.querySelector('.voir').setAttribute('aria-pressed', i === index);
  });
  traces.forEach((trace, i) => trace.setStyle({ weight: i === index ? 6 : 3, opacity: i === index ? 1 : 0.6 }));
  traces[index].bringToFront();
  carte.fitBounds(traces[index].getBounds(), { padding: [25, 25] });
}

function afficherBoucles(boucles, cible) {
  curseur.remove();
  traces.forEach((trace) => trace.remove());
  traces = boucles.map((boucle, i) =>
    L.polyline(boucle.coords.map(([lon, lat]) => [lat, lon]), { color: COULEURS[i], bubblingMouseEvents: false })
      .on('click', () => activer(i))
      .addTo(carte),
  );
  $('liste').replaceChildren(
    ...boucles.map((boucle, i) => {
      const ecart = ecarts(boucle, cible);
      const ecartDenivele = `${signe(boucle.denivele - cible.denivele)} m`;
      const pourcentDenivele = cible.denivele
        ? ` (${signe((100 * (boucle.denivele - cible.denivele)) / cible.denivele)} %)`
        : '';
      const pastille = element('span', { className: 'pastille' });
      pastille.style.background = COULEURS[i];
      return element(
        'li',
        { className: 'boucle' },
        element('h3', {}, pastille, `Boucle ${i + 1}`),
        element(
          'dl',
          {},
          element('dt', { textContent: 'Distance' }),
          element('dd', { textContent: `${nombre(boucle.distance / 1000, 1)} km` }),
          element('dt', { textContent: 'Écart distance' }),
          element('dd', {
            textContent: `${signe((boucle.distance - cible.distance) / 1000, 1)} km (${signe(100 * ecart.distance)} %)`,
          }),
          element('dt', { textContent: 'D+' }),
          element('dd', { textContent: `${nombre(boucle.denivele)} m` }),
          element('dt', { textContent: 'Écart D+' }),
          element('dd', { textContent: ecartDenivele + pourcentDenivele }),
          element('dt', { textContent: 'Déjà parcouru' }),
          element('dd', { textContent: `${nombre(100 * boucle.repetition)} %` }),
        ),
        ...creerProfil(boucle, COULEURS[i]),
        element(
          'div',
          { className: 'actions' },
          element('button', {
            type: 'button', className: 'principal', textContent: 'Télécharger le GPX',
            ariaLabel: `Télécharger le GPX de la boucle ${i + 1}`, onclick: () => telecharger(boucle),
          }),
          ...(partageable(boucle)
            ? [element('button', {
                type: 'button', textContent: 'Partager le GPX',
                ariaLabel: `Partager le GPX de la boucle ${i + 1}`, onclick: () => partager(boucle),
              })]
            : []),
          element('button', {
            type: 'button', className: 'voir', textContent: 'Voir sur la carte',
            ariaLabel: `Voir sur la carte la boucle ${i + 1}`, onclick: () => {
              activer(i);
              $('carte').scrollIntoView({ block: 'nearest' });
            },
          }),
          element('a', {
            className: 'bouton', textContent: 'Ouvrir dans Google Maps', target: '_blank', rel: 'noopener noreferrer',
            href: lienGoogleMaps(boucle.coords, nbEtapesGoogleMaps()),
            ariaLabel: `Ouvrir dans Google Maps la boucle ${i + 1} (nouvel onglet)`,
          }),
        ),
      );
    }),
  );
  $('resultats').hidden = false;
  activer(0);
}

function resumer({ boucles, erreurs }, cible) {
  const phrases = [];
  const [meilleure] = boucles;
  if (!cibleAtteinte(meilleure, cible)) {
    phrases.push(
      `Cible non atteinte depuis ce départ. La meilleure boucle fait ${nombre(meilleure.distance / 1000, 1)} km ` +
        `(${signe((meilleure.distance - cible.distance) / 1000, 1)} km) et ${nombre(meilleure.denivele)} m D+ ` +
        `(${signe(meilleure.denivele - cible.denivele)} m).`,
    );
  }
  if (boucles.length < 3) {
    phrases.push(
      boucles.length === 1
        ? 'Une seule boucle trouvée : les autres étaient trop semblables ou ont échoué.'
        : 'Seulement 2 boucles différentes trouvées.',
    );
  } else phrases.push('3 boucles trouvées.');
  if (erreurs.length) {
    const fatale = erreurs.find((e) => e.type === 'quota' || e.type === 'cle') ?? erreurs[0];
    phrases.push(`Résultats partiels, ${erreurs.length} requête(s) en échec. ${fatale.message}`);
  }
  return phrases.join(' ');
}

// --- Recherche ---

function basculerRecherche(active) {
  $('progression').hidden = !active;
  for (const id of ['generer', 'autres']) $(id).disabled = active;
}

async function lancer() {
  if (recherche || !$('form-boucle').reportValidity()) return;
  if (!depart) {
    $('adresse').focus();
    return afficherMessage('Choisissez un départ : cherchez une adresse puis sélectionnez-la, ou cliquez sur la carte.', true);
  }
  const cle = lireCle();
  if (!cle) return;

  enregistrerReglages();
  const cible = { distance: $('distance').valueAsNumber * 1000, denivele: $('denivele').valueAsNumber };
  const origine = depart;
  const terrain = document.querySelector('[name=terrain]:checked').value;
  const controle = new AbortController();
  recherche = controle;
  basculerRecherche(true);
  $('barre').max = BUDGET;
  $('barre').value = 0;
  $('texte-progression').textContent = 'Recherche en cours…';
  afficherMessage('Recherche lancée.');

  try {
    const resultat = await chercher(cible, {
      demander: (params, signal) => demanderBoucle({ depart: origine, terrain, ...params }, cle, signal),
      attendreCreneau: (signal) =>
        attendreCreneau(stockage, signal, (secondes) => {
          $('texte-progression').textContent = `Limite par minute atteinte, reprise dans ${secondes} s…`;
        }),
      signal: controle.signal,
      seed,
      progression: ({ envoyees, trouvees }) => {
        $('barre').value = envoyees;
        $('texte-progression').textContent = `${trouvees} boucle(s) calculée(s), ${envoyees} requête(s) sur ${BUDGET} au plus`;
      },
    });
    afficherBoucles(resultat.boucles, cible);
    afficherMessage(resumer(resultat, cible));
    $('carte').scrollIntoView({ block: 'nearest' });
  } catch (erreur) {
    if (controle.signal.aborted) afficherMessage('Recherche annulée.');
    else afficherErreur(erreur);
  } finally {
    seed += NB_INITIAL;
    recherche = null;
    basculerRecherche(false);
  }
}

$('form-boucle').addEventListener('submit', (evenement) => {
  evenement.preventDefault();
  lancer();
});
$('form-boucle').addEventListener('change', enregistrerReglages);
$('autres').addEventListener('click', lancer);
$('annuler').addEventListener('click', () => recherche?.abort());

// --- Démarrage ---

function restaurerReglages() {
  let reglages;
  try {
    reglages = JSON.parse(stockage.getItem(REGLAGES));
  } catch {
    return;
  }
  if (!reglages) return;
  if (reglages.distance) $('distance').value = reglages.distance;
  if (reglages.denivele) $('denivele').value = reglages.denivele;
  const terrain = document.querySelector(`[name=terrain][value="${reglages.terrain === 'trail' ? 'trail' : 'route'}"]`);
  terrain.checked = true;
  const d = reglages.depart;
  if (d && Number.isFinite(d.lat) && Number.isFinite(d.lon)) choisirDepart(d, 14);
}

afficherEtatCle();
restaurerReglages();
