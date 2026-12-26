export const REQUETES_PAR_MINUTE = 40;
// Un peu plus d'une minute : le serveur date les requêtes à l'arrivée, pas à l'envoi.
const FENETRE = 62_000;
const CLE = 'trailgenerator:debit';

// Retourne les envois encore comptés et le délai (ms) avant le prochain envoi permis.
export function etatDebit(envois, maintenant) {
  const recents = envois.filter((t) => Number.isFinite(t) && t <= maintenant && t > maintenant - FENETRE);
  const bloquant = recents.at(-REQUETES_PAR_MINUTE);
  return { recents, attente: bloquant === undefined ? 0 : bloquant + FENETRE - maintenant };
}

export function pause(ms, signal) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const annuler = () => {
      clearTimeout(minuterie);
      reject(signal.reason);
    };
    const minuterie = setTimeout(() => {
      signal?.removeEventListener('abort', annuler);
      resolve();
    }, ms);
    signal?.addEventListener('abort', annuler, { once: true });
  });
}

function lireEnvois(stockage) {
  try {
    const envois = JSON.parse(stockage.getItem(CLE));
    return Array.isArray(envois) ? envois : [];
  } catch {
    return [];
  }
}

// shortcut: lecture puis écriture sans verrou entre onglets, passer à navigator.locks si des 429 apparaissent.
export async function attendreCreneau(stockage, signal, surAttente = () => {}) {
  for (;;) {
    signal?.throwIfAborted();
    const maintenant = Date.now();
    const { recents, attente } = etatDebit(lireEnvois(stockage), maintenant);
    if (attente === 0) {
      stockage.setItem(CLE, JSON.stringify([...recents, maintenant]));
      return;
    }
    surAttente(Math.ceil(attente / 1000));
    await pause(Math.min(attente, 1000), signal);
  }
}
