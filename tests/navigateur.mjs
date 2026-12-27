// Parcours complet dans Chromium, API et tuiles simulées. Nécessite Playwright, non fourni par le dépôt.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const RACINE = join(import.meta.dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const CLE = 'cle-secrete-de-test';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
const TUILE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8//9/PQAJewN8Q0v0WQAAAABJRU5ErkJggg==', 'base64');

// Servi sous un sous-dossier, comme sur GitHub Pages.
const serveur = createServer(async (requete, reponse) => {
  const chemin = new URL(requete.url, 'http://x').pathname;
  try {
    assert.ok(chemin.startsWith('/TrailGenerator/'));
    const fichier = normalize(chemin.slice('/TrailGenerator/'.length) || 'index.html');
    const contenu = await readFile(join(RACINE, fichier));
    reponse.writeHead(200, { 'Content-Type': TYPES[extname(fichier)] ?? 'application/octet-stream' }).end(contenu);
  } catch {
    reponse.writeHead(404).end();
  }
}).listen(0, '127.0.0.1');
await new Promise((resolve) => serveur.once('listening', resolve));
const ADRESSE = `http://127.0.0.1:${serveur.address().port}/TrailGenerator/`;

function fauxItineraire({ coordinates: [[lon, lat]], options: { round_trip: { length, seed } } }) {
  const distance = length * (1.1 + (seed % 5) * 0.04);
  const rayon = distance / (2 * Math.PI) / 111_195;
  const cap = seed * 2.4;
  const coords = Array.from({ length: 201 }, (_, i) => {
    const angle = cap + Math.PI + (i / 200) * 2 * Math.PI;
    return [
      lon + (rayon * (Math.cos(cap) + Math.cos(angle))) / Math.cos((lat * Math.PI) / 180),
      lat + rayon * (Math.sin(cap) + Math.sin(angle)),
      200 + 60 * Math.sin((i / 200) * 4 * Math.PI),
    ];
  });
  return { features: [{ geometry: { coordinates: coords }, properties: { ascent: distance * (0.015 + (seed % 7) * 0.003), summary: { distance } } }] };
}

const navigateur = await chromium.launch();
await mkdir(join(RACINE, 'captures'), { recursive: true });

for (const [nom, viewport] of [['ordinateur', { width: 1280, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
  const contexte = await navigateur.newContext({
    viewport, locale: 'fr-FR', hasTouch: nom === 'mobile', isMobile: nom === 'mobile', permissions: ['geolocation'],
    geolocation: { latitude: 45.76, longitude: 4.85 },
  });
  // Le mobile simule un navigateur qui partage les GPX, l'ordinateur un navigateur qui les refuse.
  await contexte.addInitScript((accepte) => {
    navigator.canShare = () => accepte;
    navigator.share = async ({ files: [fichier] }) => {
      window.partage = { nom: fichier.name, type: fichier.type, texte: await fichier.text() };
      if (window.echecPartage) throw new DOMException('', window.echecPartage);
    };
  }, nom === 'mobile');
  const page = await contexte.newPage();
  const console_ = [];
  const imprevues = [];
  page.on('console', (m) => console_.push(m.text()));
  page.on('pageerror', (e) => imprevues.push(String(e)));

  let mode = 'ok';
  let itineraires = 0;
  await contexte.route((url) => url.hostname !== '127.0.0.1', async (route) => {
    const requete = route.request();
    const url = new URL(requete.url());
    if (url.hostname === 'tile.openstreetmap.org') return route.fulfill({ contentType: 'image/png', body: TUILE });
    assert.equal(url.hostname, 'api.heigit.org');
    if (requete.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    assert.equal(requete.headers().authorization, CLE);
    assert.ok(!requete.url().includes(CLE));
    if (url.pathname === '/pelias/v1/search') {
      const features = url.searchParams.get('text') === 'introuvable' ? [] : ['Place Bellecour, Lyon', 'Rue Bellecour, Ailleurs']
        .map((label, i) => ({ properties: { label }, geometry: { coordinates: [4.832 + i, 45.7578] } }));
      return route.fulfill({ headers: CORS, json: { features } });
    }
    itineraires++;
    if (mode === 'coupe') return route.abort();
    if (mode === 'lent') return;
    if (typeof mode === 'number') return route.fulfill({ status: mode, headers: CORS, json: {} });
    if (mode === 'partiel' && itineraires > 6) return route.fulfill({ status: 429, headers: CORS, json: {} });
    await new Promise((resolve) => setTimeout(resolve, 30));
    return route.fulfill({ headers: CORS, json: fauxItineraire(requete.postDataJSON()) });
  });

  const message = (motif) => page.locator('#message').filter({ hasText: motif }).waitFor({ timeout: 15_000 });
  const generer = async (nouveauMode) => {
    mode = nouveauMode;
    itineraires = 0;
    await page.evaluate(() => localStorage.removeItem('trailgenerator:debit'));
    await page.getByRole('button', { name: 'Générer les boucles' }).click();
  };

  await page.goto(ADRESSE);
  await page.getByRole('button', { name: 'Générer les boucles' }).click();
  await message('Choisissez un départ');
  await page.getByLabel('Adresse de départ').fill('Bellecour');
  await page.getByRole('button', { name: 'Chercher' }).click();
  await message('Renseignez d’abord votre clé');
  await page.getByLabel('Clé openrouteservice').fill(CLE);
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await message('Clé enregistrée');

  await page.getByLabel('Adresse de départ').fill('introuvable');
  await page.getByRole('button', { name: 'Chercher' }).click();
  await message('Adresse introuvable');
  await page.getByLabel('Adresse de départ').fill('Bellecour');
  await page.getByRole('button', { name: 'Chercher' }).click();
  await page.getByRole('button', { name: 'Place Bellecour, Lyon' }).click();
  assert.match(await page.locator('#depart').textContent(), /Place Bellecour/);

  await generer('ok');
  await message('3 boucles trouvées');
  assert.ok(itineraires > 20 && itineraires <= 30, `${itineraires} requêtes`);
  assert.equal(await page.locator('.boucle').count(), 3);
  assert.equal(await page.locator('.profil').count(), 3);
  await page.screenshot({ path: join(RACINE, 'captures', `${nom}.png`), fullPage: true });
  const debordement = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(debordement <= 0, `débordement horizontal de ${debordement} px`);

  await page.locator('.profil').first().hover();
  assert.match(await page.locator('.legende-profil').first().textContent(), /km : \d+ m/);
  await page.getByRole('button', { name: 'Voir sur la carte la boucle 2' }).click();
  assert.equal(await page.locator('.boucle.active h3').textContent(), 'Boucle 2');
  const cadre = await page.locator('#carte').boundingBox();
  assert.ok(cadre.y >= -1 && cadre.y + cadre.height <= viewport.height + 1, 'carte hors écran');

  const departAvant = await page.locator('#depart').textContent();
  // Centre de la boucle active par rapport à celui de la carte, une fois le recentrage animé terminé.
  const decalage = () => page.evaluate(() => {
    const centre = (el) => { const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
    const [a, b] = [centre(document.querySelector('#carte path[stroke-width="6"]')), centre(document.querySelector('#carte'))];
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  });
  await page.waitForTimeout(500);
  assert.ok((await decalage()) < 5, 'boucle décentrée');
  await page.getByRole('button', { name: 'Agrandir la carte' }).click();
  assert.deepEqual(await page.locator('#carte').boundingBox(), { x: 0, y: 0, ...viewport });
  assert.ok((await decalage()) < 5, 'boucle décentrée après agrandissement');
  await page.screenshot({ path: join(RACINE, 'captures', `${nom}-carte.png`) });
  await page.getByRole('button', { name: 'Réduire la carte' }).click();
  assert.deepEqual(await page.locator('#carte').boundingBox(), cadre);
  await page.getByRole('button', { name: 'Agrandir la carte' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Agrandir la carte' }).waitFor();
  assert.equal(await page.locator('[inert]').count(), 0);
  assert.equal(await page.locator('#depart').textContent(), departAvant);

  const [fichier] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Télécharger le GPX de la boucle 1' }).click(),
  ]);
  assert.match(fichier.suggestedFilename(), /^boucle-[\d.]+km-\d+m\.gpx$/);
  const gpx = await readFile(await fichier.path(), 'utf8');
  const lu = await page.evaluate((texte) => {
    const xml = new DOMParser().parseFromString(texte, 'application/xml');
    return { erreurs: xml.querySelectorAll('parsererror').length, points: xml.querySelectorAll('trkpt > ele').length, nom: xml.querySelector('trk > name').textContent };
  }, gpx);
  assert.equal(lu.erreurs, 0);
  assert.equal(lu.points, 201);
  assert.match(lu.nom, /^Boucle [\d,]+ km \d+ m D\+$/);

  const lienMaps = page.getByRole('link', { name: 'Ouvrir dans Google Maps la boucle 1' });
  assert.equal(await page.locator('.actions a').count(), 3);
  assert.equal(await lienMaps.getAttribute('target'), '_blank');
  const etapes = new URL(await lienMaps.getAttribute('href')).searchParams.get('waypoints').split('|');
  assert.equal(etapes.length, nom === 'mobile' ? 3 : 9);

  const boutonPartage = page.getByRole('button', { name: 'Partager le GPX de la boucle 1' });
  assert.equal(await boutonPartage.count(), nom === 'mobile' ? 1 : 0);
  assert.equal(await page.locator('.actions').first().locator('button').first().textContent(), 'Télécharger le GPX');
  if (nom === 'mobile') {
    await boutonPartage.click();
    await page.waitForFunction(() => window.partage);
    assert.deepEqual(await page.evaluate(() => window.partage), {
      nom: fichier.suggestedFilename(), type: 'application/gpx+xml', texte: gpx,
    });
    await page.evaluate(() => { window.echecPartage = 'AbortError'; });
    await boutonPartage.click();
    await page.waitForTimeout(100);
    assert.doesNotMatch(await page.locator('#message').textContent(), /partage/);
    await page.evaluate(() => { window.echecPartage = 'NotAllowedError'; });
    await boutonPartage.click();
    await message('Le partage a échoué');
  }

  // Une deuxième recherche immédiate bute sur la limite par minute, même après rechargement.
  await page.reload();
  assert.match(await page.locator('#depart').textContent(), /Place Bellecour/);
  await page.getByRole('button', { name: 'Générer les boucles' }).click();
  await page.locator('#texte-progression').filter({ hasText: 'Limite par minute' }).waitFor();
  await page.getByRole('button', { name: 'Annuler' }).click();
  await message('Recherche annulée');

  await generer('lent');
  await page.waitForTimeout(200);
  const interrompues = [];
  page.on('requestfailed', (r) => interrompues.push(r.url()));
  await page.getByRole('button', { name: 'Annuler' }).click();
  await message('Recherche annulée');
  await page.waitForTimeout(100);
  assert.equal(interrompues.length, 4);
  assert.ok(await page.locator('#progression').isHidden());

  for (const [cas, motif] of [
    [401, 'Clé API refusée'], [403, 'Clé API refusée'], [429, 'Quota'], [503, 'indisponible'],
    [404, 'Aucun itinéraire'], ['coupe', 'Impossible de joindre'],
  ]) {
    await generer(cas);
    await message(motif);
  }

  await page.locator('#distance').fill('12.5');
  await page.locator('#denivele').fill('0');
  await generer('partiel');
  await message(/Cible non atteinte.*Résultats partiels.*Quota/);
  assert.ok((await page.locator('.boucle').count()) >= 1);
  const seedsAvant = await page.locator('#liste').textContent();
  mode = 'ok';
  await page.evaluate(() => localStorage.removeItem('trailgenerator:debit'));
  await page.getByRole('button', { name: 'Autres propositions' }).click();
  await message('3 boucles trouvées');
  assert.notEqual(await page.locator('#liste').textContent(), seedsAvant);

  await page.locator('#carte').click({ position: { x: 60, y: 200 } });
  assert.match(await page.locator('#depart').textContent(), /point sur la carte/);
  await page.getByRole('button', { name: 'Utiliser ma position' }).click();
  await page.locator('#depart').filter({ hasText: 'ma position' }).waitFor();
  await page.reload();
  assert.equal(await page.locator('#distance').inputValue(), '12.5');
  assert.equal(await page.locator('#denivele').inputValue(), '0');

  await page.locator('#bloc-cle summary').click();
  await page.getByRole('button', { name: 'Effacer la clé' }).click();
  assert.equal(await page.evaluate(() => localStorage.getItem('trailgenerator:cle')), null);
  assert.ok(!console_.join().includes(CLE));
  assert.ok(!console_.some((t) => t.includes('Content Security Policy')), console_.join('\n'));
  assert.deepEqual(imprevues, []);
  console.log(`${nom} : parcours complet réussi`);
  await contexte.close();
}
await navigateur.close();
serveur.close();
