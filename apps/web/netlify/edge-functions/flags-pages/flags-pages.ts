// Fonction de bord Netlify (demande de Ben du 01/12/2026, v2.5.0) : applique à chaque requête les flags des pages (« page.* »)
// et des sections de la page d’attente (« attente.* ») lus dans la base de l’environnement (public.flemme_flags, lecture
// publique). Une bascule dans /admin › Fonctionnalités s’applique sans redéploiement, au plus tard après DUREE_CACHE.
// Logique : src/flags/bord.ts (copiée ici). Supabase injoignable : défauts du registre. Erreur de la fonction : la page est servie telle
// quelle (onError « bypass ») et le navigateur applique quand même les flags (src/flags/runtime.ts).
// copie-*.ts : copies de packages/shared/src/flags.ts et src/flags/bord.ts, réécrites à chaque build (scripts/flags-pages.mjs),
// car le regroupeur de Netlify ne suit pas les imports hors de apps/web.
import { lireLignes, resoudreFlags, type EtatFlags } from './copie-flags.ts';
import { decider } from './copie-bord.ts';
import { CIBLE } from './cible.ts';

/** Durée pendant laquelle une instance garde l’état lu en base (ms). */
export const DUREE_CACHE = 30_000;
let cache: { etat: EtatFlags; jusqua: number } | null = null;

async function etatCourant(maintenant = Date.now()): Promise<EtatFlags> {
  if (cache && cache.jusqua > maintenant) return cache.etat;
  const env = CIBLE.environnement as Parameters<typeof resoudreFlags>[0];
  const lignes = await lireLignes(CIBLE.url, CIBLE.cle, env);
  const etat = resoudreFlags(env, lignes, false);
  // En cas d’échec de lecture, le registre ne sert que 5 s : la base est relue vite.
  cache = { etat, jusqua: maintenant + (lignes ? DUREE_CACHE : 5_000) };
  return etat;
}

/** Vide le cache (tests). */
export const viderCache = () => { cache = null; };

type Contexte = { next: () => Promise<Response> };

export default async function flagsPages(requete: Request, contexte: Contexte): Promise<Response | undefined> {
  if (requete.method !== 'GET' && requete.method !== 'HEAD') return undefined;
  const url = new URL(requete.url);
  const decision = decider(url.pathname, await etatCourant(), CIBLE.modeBientot);
  if (!decision) return undefined;
  if ('renvoi' in decision) {
    return new Response(null, { status: 302, headers: { Location: new URL(decision.renvoi, url).toString(), 'Cache-Control': 'no-store' } });
  }
  const reponse = await contexte.next();
  if (reponse.status !== 200 || !(reponse.headers.get('content-type') || '').includes('text/html')) return reponse;
  const html = (await reponse.text()).replace('</head>', decision.style + '\n</head>');
  const entetes = new Headers(reponse.headers);
  entetes.delete('content-length');
  entetes.delete('etag');
  entetes.set('Cache-Control', 'no-store');
  return new Response(html, { status: 200, headers: entetes });
}

// Adresses des pages qui ont un flag (PAGES_FLAG de packages/shared/src/flags.ts, avec et sans « .html ») et de Je patiente
// à la racine (production verrouillée). Écrites en clair : Netlify lit cette déclaration sans exécuter le code.
// tests/flags-bord.test.ts vérifie qu’elle couvre toutes les pages du registre.
export const config = {
  path: [
    '/', '/index.html', '/concept', '/concept.html', '/deleguer', '/deleguer.html', '/resoudre', '/resoudre.html',
    '/services', '/services.html', '/premium', '/premium.html', '/faq', '/faq.html', '/contact', '/contact.html',
    '/apercu', '/apercu.html', '/cgu', '/cgu.html', '/cgv', '/cgv.html', '/beta', '/beta.html', '/labo',
    '/bientot', '/bientot/', '/bientot/index.html', '/bientot/je-patiente', '/bientot/je-patiente.html',
    '/je-patiente', '/je-patiente.html',
  ],
  onError: 'bypass',
};
