// Flags de pages et de sections : préparation de la fonction de bord Netlify (v2.5.0).
// Depuis le 01/12/2026 (demande de Ben : « basculer une page sans redéployer »), le renvoi des pages « page.* » éteintes et le
// masquage des sections « attente.* » de la page d’attente se font à chaque requête dans netlify/edge-functions/flags-pages,
// qui lit la base de l’environnement (public.flemme_flags). Le build n’écrit plus de règle _redirects ni de style : une règle
// figée au build l’emporterait sur une page rallumée depuis /admin.
//
// Ce script écrit seulement, au build Netlify (NETLIFY=true), le fichier netlify/edge-functions/flags-pages/cible.ts :
// environnement du déploiement (BRANCH, CONTEXT), VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY (clé publiable, déjà
// publique dans le site, jamais une clé secrète) et le verrou FLEMME_MODE_BIENTOT. Netlify regroupe les fonctions de bord
// après la commande de build : elles partent avec ces valeurs. Sur un poste local, le fichier du dépôt reste inchangé.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FLAGS, environnementDepuis, lireLignes, resoudreFlags } from '../../../packages/shared/src/flags.ts';

export const FICHIER_CIBLE = new URL('../netlify/edge-functions/flags-pages/cible.ts', import.meta.url);

// Copies du registre et de la logique dans le dossier de la fonction : le regroupeur des fonctions de bord de Netlify
// ne suit pas les imports qui sortent du dossier de base (apps/web), donc pas packages/shared. Recopiées à chaque build ;
// tests/flags-bord.test.ts vérifie que les copies du dépôt sont à jour (sinon : node scripts/flags-pages.mjs --copies).
const SOURCES = { registre: new URL('../../../packages/shared/src/flags.ts', import.meta.url), bord: new URL('../src/flags/bord.ts', import.meta.url) };
export const COPIES = { registre: new URL('../netlify/edge-functions/flags-pages/copie-flags.ts', import.meta.url), bord: new URL('../netlify/edge-functions/flags-pages/copie-bord.ts', import.meta.url) };
const ENTETE = '// Copie générée par scripts/flags-pages.mjs, ne pas modifier : la source est ';
export function contenuCopies() {
  return {
    registre: ENTETE + 'packages/shared/src/flags.ts.\n' + readFileSync(SOURCES.registre, 'utf8'),
    bord: ENTETE + 'apps/web/src/flags/bord.ts.\n' + readFileSync(SOURCES.bord, 'utf8').replace("'../../../../packages/shared/src/flags.ts'", "'./copie-flags.ts'"),
  };
}
export function ecrireCopies() {
  const c = contenuCopies();
  writeFileSync(COPIES.registre, c.registre);
  writeFileSync(COPIES.bord, c.bord);
}

/** Contenu de cible.ts pour ces variables d’environnement. */
export function contenuCible(env = process.env) {
  const cible = {
    environnement: environnementDepuis(env.BRANCH, env.CONTEXT),
    url: env.VITE_SUPABASE_URL || '',
    cle: env.VITE_SUPABASE_PUBLISHABLE_KEY || '',
    modeBientot: env.FLEMME_MODE_BIENTOT === '1',
    commit: (env.COMMIT_REF || '').slice(0, 12),
  };
  if (/^sb_secret_|service_role/.test(cible.cle)) throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY doit être la clé publiable, pas une clé secrète.');
  return '// Écrit au build Netlify par scripts/flags-pages.mjs. Aucun secret : clé publiable seulement.\n'
    + `export const CIBLE = ${JSON.stringify(cible)} as const;\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = process.env;
  const cible = environnementDepuis(env.BRANCH, env.CONTEXT);
  ecrireCopies();
  if (process.argv.includes('--copies')) process.exit(0);
  if (env.NETLIFY === 'true') writeFileSync(FICHIER_CIBLE, contenuCible(env));
  // Information seulement : état lu au moment du build (la fonction de bord relit la base à chaque requête).
  const lignes = await lireLignes(env.VITE_SUPABASE_URL || '', env.VITE_SUPABASE_PUBLISHABLE_KEY || '', cible);
  const etat = resoudreFlags(cible, lignes, false);
  const eteints = Object.keys(FLAGS).filter((k) => (k.startsWith('page.') || k.startsWith('attente.')) && etat[k].etat === 'off');
  console.log(`Flags de pages (${cible}, ${lignes ? 'base' : 'registre'}, appliqués par la fonction de bord) : ${eteints.length ? 'éteints ' + eteints.join(', ') : 'tout est allumé'}.`
    + (env.NETLIFY === 'true' ? '' : ' Hors Netlify : cible.ts non réécrit.'));
}
