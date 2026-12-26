import { ecarts, score, selectionner } from './boucles.js';
import { pause } from './debit.js';

export const BUDGET = 30;
export const NB_INITIAL = 20;
const PARALLELE = 4;
const LONGUEUR_MAX = 100_000;
const ECHECS_MAX = 5;
const FATALES = new Set(['cle', 'quota']);
const REPRISES = new Set(['indisponible', 'delai', 'reseau']);

// Score attendu une fois la distance corrigée, si le D+ varie comme la distance.
function potentiel(boucle, cible) {
  const denivele = (boucle.denivele * cible.distance) / boucle.distance;
  return score({ ...boucle, distance: cible.distance, denivele }, cible);
}

function parametresCorriges({ params, distance }, cible) {
  const facteur = Math.min(2, Math.max(0.5, cible.distance / distance));
  return { ...params, length: Math.min(LONGUEUR_MAX, Math.round(params.length * facteur)) };
}

// demander(params, signal) renvoie une boucle ; attendreCreneau(signal) applique la limite par minute.
export async function chercher(
  cible,
  { demander, attendreCreneau, signal, seed, progression = () => {}, delaiReprise = 1000 },
) {
  const boucles = [];
  const erreurs = [];
  let envoyees = 0;
  const arret = new AbortController();
  const attente = AbortSignal.any([signal, arret.signal]);

  async function essayer(params) {
    for (let essai = 0; essai < 2 && envoyees < BUDGET && !attente.aborted; essai++) {
      envoyees++;
      try {
        if (essai) await pause(delaiReprise, attente);
        await attendreCreneau(attente);
        boucles.push({ ...(await demander(params, signal)), params });
        return;
      } catch (erreur) {
        if (attente.aborted && erreur === attente.reason) return;
        if (!erreur.type) {
          arret.abort();
          throw erreur;
        }
        erreurs.push(erreur);
        if (FATALES.has(erreur.type) || (!boucles.length && erreurs.length >= ECHECS_MAX)) arret.abort();
        if (!REPRISES.has(erreur.type)) return;
      } finally {
        progression({ envoyees, trouvees: boucles.length });
      }
    }
  }

  async function lancer(liste) {
    const file = [...liste];
    const ouvrier = async () => {
      while (file.length && !attente.aborted) await essayer(file.shift());
    };
    await Promise.all(Array.from({ length: PARALLELE }, ouvrier));
    signal.throwIfAborted();
  }

  await lancer(
    Array.from({ length: NB_INITIAL }, (_, i) => ({
      length: Math.round(cible.distance),
      points: 3 + (i % 4),
      seed: seed + i,
    })),
  );

  // Deux vagues : la seconde peut affiner une boucle déjà corrigée.
  const corrigees = new Set();
  for (const taille of [6, BUDGET]) {
    const choix = boucles
      .filter(
        (b) =>
          !corrigees.has(b) &&
          Math.abs(ecarts(b, cible).distance) > 0.02 &&
          parametresCorriges(b, cible).length !== b.params.length,
      )
      .sort((a, b) => potentiel(a, cible) - potentiel(b, cible))
      .slice(0, Math.min(taille, BUDGET - envoyees));
    choix.forEach((b) => corrigees.add(b));
    await lancer(choix.map((b) => parametresCorriges(b, cible)));
  }

  if (!boucles.length) throw erreurs.find((e) => FATALES.has(e.type)) ?? erreurs[0];
  return { boucles: selectionner(boucles, cible), erreurs, envoyees };
}
