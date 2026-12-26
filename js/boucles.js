// Coordonnées au format GeoJSON : [longitude, latitude, altitude].

const RAYON_TERRE = 6371008.8;
const rad = (degres) => (degres * Math.PI) / 180;

export function distanceEntre([lon1, lat1], [lon2, lat2]) {
  const h =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * RAYON_TERRE * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function distancesCumulees(coords) {
  const cumul = [0];
  for (let i = 1; i < coords.length; i++) {
    cumul.push(cumul[i - 1] + distanceEntre(coords[i - 1], coords[i]));
  }
  return cumul;
}

// Ne compte une montée que si elle dépasse le seuil depuis le dernier creux.
export function deniveleDepuisAltitudes(altitudes, seuil = 3) {
  let total = 0;
  let creux = altitudes[0];
  let sommet = altitudes[0];
  for (const altitude of altitudes) {
    if (altitude > sommet) sommet = altitude;
    else if (altitude < creux && sommet - creux < seuil) creux = sommet = altitude;
    else if (sommet - altitude >= seuil) {
      if (sommet - creux >= seuil) total += sommet - creux;
      creux = sommet = altitude;
    }
  }
  return sommet - creux >= seuil ? total + sommet - creux : total;
}

// Part de la distance passant par un tronçon déjà emprunté, dans un sens ou l'autre.
// Un aller-retour complet vaut 0,5.
export function partRepetee(coords) {
  const vus = new Set();
  let total = 0;
  let repete = 0;
  for (let i = 1; i < coords.length; i++) {
    const longueur = distanceEntre(coords[i - 1], coords[i]);
    if (longueur === 0) continue;
    const cle = [coords[i - 1], coords[i]]
      .map(([lon, lat]) => `${lon.toFixed(6)},${lat.toFixed(6)}`)
      .sort()
      .join(';');
    if (vus.has(cle)) repete += longueur;
    vus.add(cle);
    total += longueur;
  }
  return total ? repete / total : 0;
}

export function versBoucle(geojson) {
  const trace = geojson?.features?.[0];
  const coords = trace?.geometry?.coordinates;
  const valide =
    Array.isArray(coords) &&
    coords.length > 1 &&
    coords.every((c) => Array.isArray(c) && c.length >= 3 && c.slice(0, 3).every(Number.isFinite));
  if (!valide) return null;
  const { ascent, summary } = trace.properties ?? {};
  return {
    coords,
    distance: summary?.distance ?? distancesCumulees(coords).at(-1),
    denivele: ascent ?? summary?.ascent ?? deniveleDepuisAltitudes(coords.map((c) => c[2])),
    repetition: partRepetee(coords),
  };
}

// cible : { distance (m), denivele (m) }
export function ecarts(boucle, cible) {
  // Plancher de 10 m par km : évite la division par zéro et une sévérité absurde sur le plat.
  const reference = Math.max(cible.denivele, cible.distance / 100);
  return {
    distance: (boucle.distance - cible.distance) / cible.distance,
    denivele: (boucle.denivele - cible.denivele) / reference,
  };
}

export function score(boucle, cible) {
  const e = ecarts(boucle, cible);
  return Math.abs(e.distance) + Math.abs(e.denivele) + 0.3 * boucle.repetition;
}

export function cibleAtteinte(boucle, cible) {
  const e = ecarts(boucle, cible);
  return Math.abs(e.distance) <= 0.1 && Math.abs(e.denivele) <= 0.2;
}

const MAILLE = 30;

function cellules(coords, latitude) {
  const metresParDegre = rad(1) * RAYON_TERRE;
  const echelleLon = metresParDegre * Math.cos(rad(latitude));
  const resultat = new Map();
  for (let i = 1; i < coords.length; i++) {
    const [lon1, lat1] = coords[i - 1];
    const [lon2, lat2] = coords[i];
    const pas = Math.max(1, Math.ceil(distanceEntre(coords[i - 1], coords[i]) / (MAILLE / 2)));
    for (let k = 0; k <= pas; k++) {
      const x = Math.floor(((lon1 + ((lon2 - lon1) * k) / pas) * echelleLon) / MAILLE);
      const y = Math.floor(((lat1 + ((lat2 - lat1) * k) / pas) * metresParDegre) / MAILLE);
      resultat.set(`${x},${y}`, [x, y]);
    }
  }
  return resultat;
}

function partCouverte(a, b) {
  let communes = 0;
  for (const [x, y] of a.values()) {
    const proche = [-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) => b.has(`${x + dx},${y + dy}`)));
    if (proche) communes++;
  }
  return communes / a.size;
}

// De 0 (tracés disjoints) à 1 (l'un des tracés est contenu dans l'autre).
export function recouvrement(coordsA, coordsB) {
  const latitude = coordsA[0][1];
  const a = cellules(coordsA, latitude);
  const b = cellules(coordsB, latitude);
  return Math.max(partCouverte(a, b), partCouverte(b, a));
}

export function selectionner(boucles, cible, nombre = 3, recouvrementMax = 0.6) {
  const retenues = [];
  for (const boucle of boucles.toSorted((a, b) => score(a, cible) - score(b, cible))) {
    if (retenues.every((r) => recouvrement(r.coords, boucle.coords) < recouvrementMax)) {
      retenues.push(boucle);
      if (retenues.length === nombre) break;
    }
  }
  return retenues;
}
