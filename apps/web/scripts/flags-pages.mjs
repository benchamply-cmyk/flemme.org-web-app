// Flags de pages et de sections, appliqués au build (v2.5.0, décision de Ben du 30/11/2026).
// Référence : Google Sheet « FLEMME — Référence feature flags » (Drive REPO DRIVE FLEMME.ORG), copiée dans packages/shared/src/flags.ts.
//
// 1. Pages « page.* » à l’état « off » dans l’environnement construit : une règle Netlify 302 renvoie leur adresse vers l’accueil
//    (ou vers la page d’attente si l’accueil est éteint). Les règles sont écrites en tête de dist/_redirects. Pas en production
//    verrouillée (FLEMME_MODE_BIENTOT=1) : la liste blanche de mode-bientot.mjs ferme déjà ces pages.
// 2. Sections « attente.* » de la page d’attente (public/bientot) à l’état « off » : un style qui les masque, ainsi que leurs liens,
//    est ajouté dans les fichiers de dist/bientot (avant leur recopie à la racine par mode-bientot.mjs en production).
//
// L’état vient de la base de l’environnement (public.flemme_flags, lecture publique) quand VITE_SUPABASE_URL et
// VITE_SUPABASE_PUBLISHABLE_KEY sont posées ; sinon, des défauts du registre. Un réglage changé dans /admin ne s’applique donc ici
// qu’au déploiement suivant : relancer un déploiement Netlify après chaque bascule d’une page ou d’une section.
// Dans le navigateur, src/flags/runtime.ts applique le même état tout de suite (renvoi et liens masqués), sans attendre.
// L’état « testeurs » ne ferme rien au build : la page reste servie, le navigateur masque ses liens aux non-testeurs.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FLAGS, PAGES_FLAG, environnementDepuis, lireLignes, repliPage, resoudreFlags } from '../../../packages/shared/src/flags.ts';

/** Liens masqués avec chaque section de la page d’attente. */
export const LIENS_SECTION = {
  'attente.demo': ['a[href$="#essai"]', 'a[href$="#demo"]'],
  'attente.jeux': ['a[href$="#jeux"]'],
  'attente.inscription': ['a[href$="#inscription"]'],
  'attente.faq': ['a[href$="#faq"]'],
};
export const FICHIERS_ATTENTE = ['index.html', 'je-patiente.html'];

/** Règles _redirects des pages éteintes (état « off »). */
export function reglesPages(etat) {
  const vers = repliPage(etat);
  if (!vers) return '';
  const lignes = [];
  for (const [adresse, cle] of Object.entries(PAGES_FLAG)) {
    if (etat[cle].etat !== 'off' || adresse === vers || adresse === '/index') continue;
    if (adresse === '/' ) { lignes.push(`/ ${vers} 302!`, `/index.html ${vers} 302!`); continue; }
    if (adresse.endsWith('/')) continue;
    lignes.push(`${adresse} ${vers} 302!`, `${adresse}.html ${vers} 302!`);
  }
  return lignes.length ? '# Pages éteintes par leur flag (scripts/flags-pages.mjs).\n' + [...new Set(lignes)].join('\n') + '\n' : '';
}

/** Style qui masque les sections éteintes de la page d’attente, ou chaîne vide. */
export function styleSections(etat) {
  const sel = Object.keys(LIENS_SECTION).filter((k) => etat[k].etat === 'off').flatMap((k) => [`[data-flag="${k}"]`, ...LIENS_SECTION[k]]);
  return sel.length ? `<style data-flags-build>${sel.join(',')}{display:none!important}</style>` : '';
}

export async function etatDuBuild(env = process.env) {
  const cible = environnementDepuis(env.BRANCH, env.CONTEXT);
  const lignes = await lireLignes(env.VITE_SUPABASE_URL || '', env.VITE_SUPABASE_PUBLISHABLE_KEY || '', cible);
  return { cible, source: lignes ? 'base' : 'registre', etat: resoudreFlags(cible, lignes, false) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dist = new URL('../dist/', import.meta.url);
  const { cible, source, etat } = await etatDuBuild();
  // En production verrouillée (FLEMME_MODE_BIENTOT=1), la liste blanche de mode-bientot.mjs ferme déjà toutes ces pages et sert
  // la page d’attente à « / » : écrire aussi ces règles ferait boucler / → /bientot/ → /.
  const regles = process.env.FLEMME_MODE_BIENTOT === '1' ? '' : reglesPages(etat);
  const cibleRedirects = new URL('_redirects', dist);
  if (regles) writeFileSync(cibleRedirects, regles + (existsSync(cibleRedirects) ? readFileSync(cibleRedirects, 'utf8') : ''));
  const style = styleSections(etat);
  if (style) for (const f of FICHIERS_ATTENTE) {
    const fichier = new URL(`bientot/${f}`, dist);
    if (existsSync(fichier)) writeFileSync(fichier, readFileSync(fichier, 'utf8').replace('</head>', style + '\n</head>'));
  }
  const eteints = Object.keys(FLAGS).filter((k) => (k.startsWith('page.') || k.startsWith('attente.')) && etat[k].etat === 'off');
  console.log(`Flags de pages (${cible}, ${source}) : ${eteints.length ? 'éteints ' + eteints.join(', ') : 'tout est allumé'}.`);
}
