import { versBoucle } from './boucles.js';

const ITINERAIRES = 'https://api.heigit.org/openrouteservice/v2/directions';
const GEOCODAGE = 'https://api.heigit.org/pelias/v1';
const PROFILS = { route: 'foot-walking', trail: 'foot-hiking' };

const MESSAGES = {
  cle: 'Clé API refusée : elle est invalide, ou son quota journalier est épuisé. Vérifiez-la dans votre compte HeiGIT.',
  quota: 'Quota openrouteservice atteint. Attendez une minute, ou demain si le quota journalier est épuisé.',
  indisponible: 'Le service openrouteservice est momentanément indisponible. Réessayez plus tard.',
  delai: 'Le service met trop de temps à répondre. Réessayez.',
  adresse: 'Adresse introuvable. Précisez la ville ou cliquez sur la carte.',
  itineraire: 'Aucun itinéraire trouvé depuis ce départ. Choisissez un point plus proche d’un chemin ou d’une rue.',
  reseau:
    'Impossible de joindre openrouteservice : connexion coupée, ou requête bloquée par le navigateur (CORS). Vérifiez votre connexion, votre clé et vos bloqueurs de contenu.',
  requete: 'openrouteservice a refusé la demande. Essayez une autre distance ou un autre départ.',
  reponse: 'openrouteservice a renvoyé une réponse inattendue.',
};

// Les messages sont fixes : ni la clé ni la réponse du serveur n'y figurent.
export class ErreurApi extends Error {
  constructor(type) {
    super(MESSAGES[type]);
    this.type = type;
  }
}

function typeErreur(statut) {
  if (statut === 401 || statut === 403) return 'cle';
  if (statut === 429) return 'quota';
  if (statut === 404) return 'itineraire';
  if (statut === 408 || statut === 504) return 'delai';
  if (statut >= 500) return 'indisponible';
  return 'requete';
}

async function appeler(url, options, cle, signal, delai = 30_000) {
  const minuterie = AbortSignal.timeout(delai);
  try {
    const reponse = await fetch(url, {
      ...options,
      headers: { ...options.headers, Authorization: cle },
      signal: signal ? AbortSignal.any([signal, minuterie]) : minuterie,
    });
    if (!reponse.ok) throw new ErreurApi(typeErreur(reponse.status));
    return await reponse.json();
  } catch (erreur) {
    signal?.throwIfAborted();
    if (erreur instanceof ErreurApi) throw erreur;
    if (minuterie.aborted) throw new ErreurApi('delai');
    throw new ErreurApi(erreur instanceof SyntaxError ? 'reponse' : 'reseau');
  }
}

export async function demanderBoucle({ depart, terrain, length, points, seed }, cle, signal, delai) {
  const geojson = await appeler(
    `${ITINERAIRES}/${PROFILS[terrain]}/geojson`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        coordinates: [[depart.lon, depart.lat]],
        elevation: true,
        instructions: false,
        options: { round_trip: { length, points, seed } },
      }),
    },
    cle,
    signal,
    delai,
  );
  const boucle = versBoucle(geojson);
  if (!boucle) throw new ErreurApi('reponse');
  return boucle;
}

// Seul endroit qui dépend du format du géocodage : chemin, clé et réponse Pelias.
export async function chercherAdresse(texte, cle, signal) {
  const parametres = new URLSearchParams({ text: texte, size: '5', lang: 'fr' });
  let geojson;
  try {
    geojson = await appeler(`${GEOCODAGE}/search?${parametres}`, {}, cle, signal);
  } catch (erreur) {
    throw erreur.type === 'itineraire' ? new ErreurApi('reponse') : erreur;
  }
  const lieux = (geojson?.features ?? [])
    .map((f) => ({
      nom: f.properties?.label ?? f.properties?.name,
      lon: f.geometry?.coordinates?.[0],
      lat: f.geometry?.coordinates?.[1],
    }))
    .filter((l) => l.nom && Number.isFinite(l.lon) && Number.isFinite(l.lat));
  if (!lieux.length) throw new ErreurApi('adresse');
  return lieux;
}
