import { defineConfig, loadEnv } from 'vite';
import { environnementDepuis } from '../../packages/shared/src/flags.ts';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { supabaseConfigProblem } from './src/supabaseConfig.ts';
import { estAdresseApp } from '../../packages/shared/src/adresses.ts';
import { htmlCatalogue, htmlMoments, htmlPoints, remplacerPrix } from './src/site/catalogue.ts';
import { htmlConditionsAbonnement, htmlFormules } from './src/site/abonnements.ts';
import { PAGES_VITRINE } from './scripts/mode-bientot.mjs';

// La vitrine (index.html et ses pages intérieures, maquette V0.3 ; chaque fichier porte le nom de son adresse : concept.html → /concept),
// le parcours de l’app (app.html),
// l’admin de l’équipe (admin.html) et l’aperçu isolé de la future interface (apercu.html).
const pages = ['index', 'services', 'deleguer', 'concept', 'faq', 'contact', 'premium', 'resoudre', 'mentions', 'cgu', 'cgv', 'confidentialite', 'app', 'admin', 'apercu', 'beta'];
// En-tête et pied de page de la vitrine, écrits une fois dans src/site et insérés dans chaque page au build.
const morceau = (nom: string) => readFileSync(fileURLToPath(new URL(`./src/site/${nom}.html`, import.meta.url)), 'utf8').trim();
// Habillage G1 (24/11/2026, comme /bientot) : polices IBM Plex Mono et IBM Plex Sans ajoutées à chaque page ; styles dans src/site/g1.css.
// Depuis le 27/11/2026 (RGPD) : polices hébergées sur flemme.org (public/fonts/polices.css), plus aucun appel à Google Fonts.
const policesG1 = '<link rel="stylesheet" href="/fonts/polices.css">';
const avecPolicesG1 = (html: string) => html.includes('/fonts/polices.css') ? html : html.replace('</head>', policesG1 + '\n</head>');
// Mode /bientot (FLEMME_MODE_BIENTOT=1, production seulement, 28/11/2026) : en plus des renvois Netlify (scripts/mode-bientot.mjs),
// chaque page de la vitrine part vers / (la page d’attente, recopiée à la racine le 29/11/2026) avant tout affichage, au cas où une règle ne s’appliquerait pas.
const modeBientot = process.env.FLEMME_MODE_BIENTOT === '1';
const vitrine = new Set(PAGES_VITRINE);
const gardeBientot = (html: string, fichier = '') => {
  const nom = fichier.split(/[\\/]/).pop()?.replace(/\.html$/, '') ?? '';
  return modeBientot && vitrine.has(nom) ? html.replace(/<head>/i, '<head>\n<script>location.replace(\'/\')</script>') : html;
};
const habillage = { name: 'flemme-habillage', transformIndexHtml: (html: string, ctx?: { filename?: string }) => gardeBientot(remplacerPrix(avecPolicesG1(html).replace('<!--#entete-->', morceau('entete')).replace('<!--#pied-->', morceau('pied'))
  // Catalogue des services (src/site/catalogue.ts, seule source des prix) : complet sur /services, une carte par famille sur l’accueil.
  .replace('<!--#catalogue-->', htmlCatalogue()).replace('<!--#catalogue-moments-->', htmlMoments()).replace('<!--#catalogue-points-->', htmlPoints())
  // Formules d'abonnement (packages/shared/src/abonnements.ts) : page /premium.
  .replace('<!--#formules-->', htmlFormules()).replace('<!--#conditions-abonnement-->', htmlConditionsAbonnement())), ctx?.filename) };
// Adresses de l’espace connecté (/mon-espace, /flemme/123…) : app.html, comme les règles de netlify.toml en ligne.
type Requete = { url?: string };
const versApp = (req: Requete, _res: unknown, next: () => void) => {
  const u = new URL(req.url || '/', 'http://local');
  if (u.pathname !== '/app.html' && estAdresseApp(u.pathname)) req.url = '/app.html' + u.search;
  next();
};
const adresses = { name: 'flemme-adresses', configureServer: (s: { middlewares: { use: (f: typeof versApp) => void } }) => { s.middlewares.use(versApp); }, configurePreviewServer: (s: { middlewares: { use: (f: typeof versApp) => void } }) => { s.middlewares.use(versApp); } };
// Les règles métier et l’état de l’app viennent de ../../packages/shared : Vite doit pouvoir lire ce dossier.
export default defineConfig(({ command, mode }) => {
  // VITE_SUPABASE_* viennent de .env en local, des variables d’environnement Netlify en ligne.
  // Au build, une configuration à moitié remplie ou une clé secrète arrête tout : rien n’est publié.
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const problem = supabaseConfigProblem(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY);
  if (problem && command === 'build') throw new Error(problem);
  return {
    plugins: [react(), habillage, adresses],
    // Environnement des feature flags (packages/shared/src/flags.ts) : la colonne lue dans flemme_v2.feature_flags.
    // BRANCH = branche construite par Netlify (prod, preprod) ; un aperçu de PR lit preprod, le poste local lit « local ».
    define: { __FLEMME_ENV__: JSON.stringify(environnementDepuis(process.env.BRANCH, process.env.CONTEXT)), __FLEMME_BIENTOT__: JSON.stringify(modeBientot) },
    // Toujours la config TypeScript du site, y compris pour les fichiers de packages/shared.
    tsconfig: './tsconfig.json',
    server: { fs: { allow: ['../..'] } },
    build: {
      rollupOptions: {
        input: Object.fromEntries(pages.map(p => [p, fileURLToPath(new URL(`./${p}.html`, import.meta.url))])),
      },
    },
  };
});
