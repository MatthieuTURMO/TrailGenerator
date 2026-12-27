import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cibleAtteinte, deniveleDepuisAltitudes, distanceEntre, ecarts, partRepetee, recouvrement, score,
  selectionner, versBoucle,
} from '../js/boucles.js';
import { REQUETES_PAR_MINUTE, attendreCreneau, etatDebit } from '../js/debit.js';
import { lienGoogleMaps } from '../js/googlemaps.js';
import { creerGpx, echapperXml, nomBoucle, nomFichier } from '../js/gpx.js';

const carre = (lon, lat, cote = 0.01) => [
  [lon, lat, 100], [lon + cote, lat, 110], [lon + cote, lat + cote, 120], [lon, lat + cote, 110], [lon, lat, 100],
];
const boucle = (distance, denivele, coords = carre(5, 45), repetition = 0) => ({ distance, denivele, coords, repetition });

test('distance : un degré de latitude vaut environ 111,2 km', () => {
  assert.ok(Math.abs(distanceEntre([5, 45], [5, 46]) - 111_195) < 10);
});

test('D+ : ignore le bruit et cumule les vraies montées', () => {
  assert.equal(deniveleDepuisAltitudes([100, 101, 100, 102, 100, 101]), 0);
  assert.equal(deniveleDepuisAltitudes([100, 110, 109, 120, 90, 100]), 30);
  assert.equal(deniveleDepuisAltitudes([100, 80, 60]), 0);
  assert.equal(deniveleDepuisAltitudes([100, 99, 98, 97, 96, 106]), 10);
  assert.equal(deniveleDepuisAltitudes([0, 1, 2, 3, 4, 5]), 5);
});

test('part répétée : 0 pour une boucle, 0,5 pour un aller-retour', () => {
  assert.equal(partRepetee(carre(5, 45)), 0);
  assert.ok(Math.abs(partRepetee([[5, 45], [5.01, 45], [5, 45]]) - 0.5) < 1e-9);
  assert.equal(partRepetee([[5, 45], [5, 45]]), 0);
});

test('réponse API : D+ fourni, sinon calculé ; réponse invalide refusée', () => {
  const geojson = (properties, coordinates = carre(5, 45)) => ({ features: [{ properties, geometry: { coordinates } }] });
  const fournie = versBoucle(geojson({ ascent: 42, summary: { distance: 1234 } }));
  assert.equal(fournie.denivele, 42);
  assert.equal(fournie.distance, 1234);
  assert.equal(versBoucle(geojson({ ascent: 0 })).denivele, 0);
  const calculee = versBoucle(geojson({}));
  assert.equal(calculee.denivele, 20);
  assert.ok(calculee.distance > 3000);
  assert.equal(versBoucle({}), null);
  assert.equal(versBoucle(geojson({}, [[5, 45], [5, 46]])), null);
});

test('score : D+ cible nul, pénalité de répétition, cible atteinte', () => {
  const cible = { distance: 10_000, denivele: 0 };
  assert.equal(score(boucle(10_000, 0), cible), 0);
  assert.equal(score(boucle(10_000, 50), cible), 0.5);
  assert.ok(Math.abs(score(boucle(10_000, 0, undefined, 0.5), cible) - 0.15) < 1e-9);
  assert.equal(ecarts(boucle(9_000, 300), { distance: 10_000, denivele: 200 }).denivele, 0.5);
  assert.equal(cibleAtteinte(boucle(10_500, 210), { distance: 10_000, denivele: 200 }), true);
  assert.equal(cibleAtteinte(boucle(10_500, 20), { distance: 10_000, denivele: 200 }), false);
});

test('recouvrement et sélection : écarte les tracés semblables, garde les meilleurs', () => {
  assert.equal(recouvrement(carre(5, 45), carre(5, 45)), 1);
  assert.equal(recouvrement(carre(5, 45), carre(5, 45).reverse()), 1);
  assert.ok(recouvrement(carre(5, 45), carre(4.99, 44.99)) < 0.1);
  const cible = { distance: 10_000, denivele: 100 };
  const [a, b, c] = [boucle(10_500, 100), boucle(10_000, 100), boucle(12_000, 100, carre(4.99, 44.99))];
  assert.deepEqual(selectionner([a, b, c], cible), [b, c]);
});

test('GPX : trace 1.1 avec altitudes, nom lisible, XML échappé', () => {
  const b = boucle(10_040, 249.6);
  assert.equal(nomBoucle(b), 'Boucle 10 km 250 m D+');
  assert.equal(nomBoucle(boucle(12_340, 1250)), 'Boucle 12,3 km 1250 m D+');
  assert.equal(nomFichier(b), 'boucle-10.0km-250m.gpx');
  const gpx = creerGpx(b.coords, `L'été & <"ça">`);
  assert.match(gpx, /<gpx version="1\.1"/);
  assert.equal(gpx.match(/<trk>/g).length, 1);
  assert.equal(gpx.match(/<trkpt /g).length, 5);
  assert.match(gpx, /<trkpt lat="45\.000000" lon="5\.010000"><ele>110\.0<\/ele><\/trkpt>/);
  assert.match(gpx, /<name>L&apos;été &amp; &lt;&quot;ça&quot;&gt;<\/name>/);
  assert.equal(echapperXml('a\u0000b\u0008c🏃'), 'abc🏃');
});

test('Google Maps : départ, arrivée et étapes réparties dans l’ordre', () => {
  const coords = Array.from({ length: 101 }, (_, i) => [5 + i / 1000, 45, 100]);
  const url = new URL(lienGoogleMaps(coords, 3));
  assert.equal(url.origin + url.pathname, 'https://www.google.com/maps/dir/');
  const { waypoints, ...reste } = Object.fromEntries(url.searchParams);
  assert.deepEqual(reste, {
    api: '1', origin: '45.000000,5.000000', destination: '45.000000,5.100000', travelmode: 'walking',
  });
  const longitudes = waypoints.split('|').map((p) => Number(p.split(',')[1]));
  assert.equal(longitudes.length, 3);
  longitudes.forEach((lon, i) => assert.ok(Math.abs(lon - (5 + 0.025 * (i + 1))) <= 0.0011));
  assert.ok(lienGoogleMaps(coords.map(([lon, lat]) => [lon - 170, -lat]), 9).length < 2048);
});

test('débit : 40 envois par minute, états invalides ignorés', () => {
  const envois = Array.from({ length: REQUETES_PAR_MINUTE }, (_, i) => 1000 + i);
  assert.equal(etatDebit(envois.slice(1), 2000).attente, 0);
  assert.equal(etatDebit(envois, 2000).attente, 61_000);
  assert.equal(etatDebit(envois, 63_000).attente, 0);
  assert.deepEqual(etatDebit([NaN, 'x', 9_999_999, 1500], 2000).recents, [1500]);
});

test('débit : persiste dans le stockage, attend puis repart, et s’annule', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1_000_000 });
  const donnees = new Map([['trailgenerator:debit', 'illisible']]);
  const stockage = { getItem: (c) => donnees.get(c) ?? null, setItem: (c, v) => donnees.set(c, v) };
  for (let i = 0; i < REQUETES_PAR_MINUTE; i++) await attendreCreneau(stockage);
  let passe = false;
  const secondes = [];
  const attente = attendreCreneau(stockage, undefined, (s) => secondes.push(s)).then(() => { passe = true; });
  for (let i = 0; i < 61; i++) {
    t.mock.timers.tick(1000);
    await new Promise(setImmediate);
  }
  assert.equal(passe, false);
  t.mock.timers.tick(1000);
  await attente;
  assert.equal(secondes[0], 62);

  for (let i = 1; i < REQUETES_PAR_MINUTE; i++) await attendreCreneau(stockage);
  const controle = new AbortController();
  const annulee = attendreCreneau(stockage, controle.signal);
  controle.abort();
  await assert.rejects(annulee, { name: 'AbortError' });
});
