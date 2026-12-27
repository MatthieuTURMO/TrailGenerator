import { distancesCumulees } from './boucles.js';

const position = ([lon, lat]) => `${lat.toFixed(6)},${lon.toFixed(6)}`;

// Google Maps recalcule le chemin : les étapes, réparties le long du tracé, le gardent proche de la boucle.
export function lienGoogleMaps(coords, nbEtapes) {
  const cumul = distancesCumulees(coords);
  const etapes = Array.from({ length: nbEtapes }, (_, i) => {
    const cible = (cumul.at(-1) * (i + 1)) / (nbEtapes + 1);
    return position(coords[cumul.findIndex((d) => d >= cible)]);
  });
  const parametres = new URLSearchParams({
    api: 1,
    origin: position(coords[0]),
    destination: position(coords.at(-1)),
    waypoints: etapes.join('|'),
    travelmode: 'walking',
  });
  return `https://www.google.com/maps/dir/?${parametres}`;
}
