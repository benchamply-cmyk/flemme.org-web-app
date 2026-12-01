// Référence des feature flags en JSON, à /api/flags-reference (demande de Ben du 01/12/2026) : registre du code
// (défauts bêta / preprod / prod) et réglages en base (/admin) des environnements que porte la base de ce déploiement
// (preprod : « beta » et « preprod » ; prod : « prod »). Le script du Google Sheet de référence la lit chaque minute et
// met le classeur à jour (docs/flags-sheet/). Lecture seule, données publiques (public.flemme_flags), aucun secret.
import { lireLignes, type Environnement, type LigneFlag } from '../flags-pages/copie-flags.ts';
import { environnementsLus, referenceFlags } from '../flags-pages/copie-bord.ts';
import { CIBLE } from '../flags-pages/cible.ts';

export default async function flagsReference(requete: Request): Promise<Response> {
  const entetes = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'X-Robots-Tag': 'noindex' };
  if (requete.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...entetes, 'Access-Control-Allow-Methods': 'GET' } });
  const envs = environnementsLus(CIBLE.environnement);
  const lectures: Partial<Record<Environnement, LigneFlag[] | null>> = {};
  await Promise.all(envs.map(async (e) => { lectures[e] = await lireLignes(CIBLE.url, CIBLE.cle, e); }));
  return new Response(JSON.stringify(referenceFlags(lectures, CIBLE.environnement, CIBLE.commit)), { headers: entetes });
}

export const config = { path: '/api/flags-reference', onError: 'bypass' };
