import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ErreurApi, chercherAdresse, demanderBoucle } from '../js/api.js';
import { BUDGET, NB_INITIAL, chercher } from '../js/recherche.js';

const CIBLE = { distance: 10_000, denivele: 200 };

function lancer(demander, options = {}) {
  return chercher(CIBLE, {
    demander, attendreCreneau: async () => {}, signal: new AbortController().signal, seed: 100, delaiReprise: 0, ...options,
  });
}

// Chaque seed part dans une direction propre et rallonge la distance demandée de 30 %.
function fausseBoucle({ length, seed }) {
  const lon = 5 + (seed % 20) * 0.1;
  return {
    distance: length * 1.3, denivele: length * 0.02, repetition: 0,
    coords: [[lon, 45, 100], [lon + 0.02, 45, 150], [lon + 0.02, 45.02, 200], [lon, 45, 100]],
  };
}

test('recherche : 20 boucles, corrections à seed et points constants, 30 requêtes et 4 en parallèle au plus', async () => {
  const appels = [];
  let enCours = 0;
  let maximum = 0;
  const { boucles, envoyees } = await lancer(async (params) => {
    appels.push(params);
    maximum = Math.max(maximum, ++enCours);
    await new Promise(setImmediate);
    enCours--;
    return fausseBoucle(params);
  });
  assert.ok(appels.length > NB_INITIAL && appels.length <= BUDGET);
  assert.equal(envoyees, appels.length);
  assert.equal(maximum, 4);
  const initiaux = appels.slice(0, NB_INITIAL);
  assert.deepEqual([...new Set(initiaux.map((p) => p.points))].sort(), [3, 4, 5, 6]);
  assert.equal(new Set(initiaux.map((p) => p.seed)).size, NB_INITIAL);
  for (const p of appels.slice(NB_INITIAL)) {
    assert.equal(p.length, Math.round(10_000 / 1.3));
    assert.ok(initiaux.some((i) => i.seed === p.seed && i.points === p.points));
  }
  assert.equal(boucles.length, 3);
  assert.ok(Math.abs(boucles[0].distance - 10_000) < 10);
});

test('recherche : le budget de 30 inclut les nouvelles tentatives', async () => {
  let appels = 0;
  const { boucles } = await lancer(async (params) => {
    if (++appels % 2 === 0) throw new ErreurApi('indisponible');
    return fausseBoucle(params);
  });
  assert.equal(appels, BUDGET);
  assert.ok(boucles.length > 0);
});

test('recherche : un quota atteint en route arrête les envois et garde les boucles obtenues', async () => {
  let appels = 0;
  const { boucles, erreurs } = await lancer(async (params) => {
    if (++appels > 6) throw new ErreurApi('quota');
    return fausseBoucle(params);
  });
  assert.ok(appels <= 10);
  assert.equal(boucles.length, 3);
  assert.equal(erreurs[0].type, 'quota');
});

test('recherche : échoue vite si la clé est refusée ou si rien ne répond', async () => {
  for (const [type, maximum] of [['cle', 4], ['reseau', 8], ['itineraire', 8]]) {
    let appels = 0;
    await assert.rejects(lancer(async () => { appels++; throw new ErreurApi(type); }), { type });
    assert.ok(appels <= maximum, `${type} : ${appels} appels`);
  }
});

test('recherche : l’annulation interrompt et une erreur de programmation remonte', async () => {
  const controle = new AbortController();
  const promesse = lancer(
    (_, signal) => new Promise((_, rejeter) => signal.addEventListener('abort', () => rejeter(signal.reason))),
    { signal: controle.signal },
  );
  setImmediate(() => controle.abort());
  await assert.rejects(promesse, { name: 'AbortError' });
  await assert.rejects(lancer(async () => { throw new TypeError('bogue'); }), TypeError);
});

const demande = { depart: { lon: 5, lat: 45 }, terrain: 'trail', length: 10_000, points: 4, seed: 1 };
const repondre = (statut, corps = '{}') => async () => new Response(corps, { status: statut });

test('API : adresse, en-têtes et corps de la demande d’itinéraire', async (t) => {
  const simule = t.mock.method(globalThis, 'fetch', repondre(200, JSON.stringify({
    features: [{ properties: { ascent: 5 }, geometry: { coordinates: [[5, 45, 1], [5.1, 45, 6]] } }],
  })));
  assert.equal((await demanderBoucle(demande, 'cle-test')).denivele, 5);
  const [url, options] = simule.mock.calls[0].arguments;
  assert.equal(url, 'https://api.heigit.org/openrouteservice/v2/directions/foot-hiking/geojson');
  assert.deepEqual(options.headers, { 'Content-Type': 'application/json', Authorization: 'cle-test' });
  assert.deepEqual(JSON.parse(options.body), {
    coordinates: [[5, 45]], elevation: true, instructions: false,
    options: { round_trip: { length: 10_000, points: 4, seed: 1 } },
  });
});

test('API : chaque erreur a son type et ne révèle jamais la clé', async (t) => {
  const cas = [
    [repondre(401), 'cle'], [repondre(403), 'cle'], [repondre(429), 'quota'], [repondre(503), 'indisponible'],
    [repondre(504), 'delai'], [repondre(404), 'itineraire'], [repondre(400), 'requete'], [repondre(200), 'reponse'],
    [repondre(200, '<html>'), 'reponse'], [async () => { throw new TypeError('échec cle-test'); }, 'reseau'],
  ];
  const simule = t.mock.method(globalThis, 'fetch');
  for (const [reponse, type] of cas) {
    simule.mock.mockImplementation(reponse);
    await assert.rejects(demanderBoucle(demande, 'cle-test'), (e) => {
      assert.equal(e.type, type);
      assert.ok(e.message && !e.message.includes('cle-test'));
      return true;
    });
  }
  simule.mock.mockImplementation((_, { signal }) => new Promise((_, rejeter) => {
    signal.addEventListener('abort', () => rejeter(signal.reason));
  }));
  const maintien = setTimeout(() => {}, 1000);
  await assert.rejects(demanderBoucle(demande, 'cle-test', undefined, 10), { type: 'delai' });
  clearTimeout(maintien);
});

test('API : géocodage', async (t) => {
  const simule = t.mock.method(globalThis, 'fetch', repondre(200, JSON.stringify({
    features: [{ properties: { label: 'Lyon, France' }, geometry: { coordinates: [4.8, 45.7] } }],
  })));
  assert.deepEqual(await chercherAdresse('Lyon & co', 'cle-test'), [{ nom: 'Lyon, France', lon: 4.8, lat: 45.7 }]);
  const [url, options] = simule.mock.calls[0].arguments;
  assert.equal(url, 'https://api.heigit.org/pelias/v1/search?text=Lyon+%26+co&size=5&lang=fr');
  assert.equal(options.headers.Authorization, 'cle-test');
  simule.mock.mockImplementation(repondre(200, '{"features":[]}'));
  await assert.rejects(chercherAdresse('zzz', 'cle-test'), { type: 'adresse' });
});
