// Mode « site en construction » (demande de Ben du 21/11/2026, durci les 28 et 29/11/2026) : en production seulement,
// flemme.org n'affiche que la page d'attente et Je patiente. Activé par FLEMME_MODE_BIENTOT=1
// (netlify.toml, [context.production.environment]) ; sans cette variable, rien ne change (preprod, aperçus, poste local).
//
// Depuis le 29/11/2026, la page d'attente est servie à la racine (demande de Ben : « sans ajouter /bientot à l'url ») :
// le build recopie les pages de dist/bientot à la racine de dist, avec des liens absolus, et remplace la vitrine :
//   /bientot/index.html → /   ·   je-patiente.html → /je-patiente   ·   mentions-legales.html → /mentions
//   confidentialite.html → /confidentialite. Les anciennes adresses /bientot/… y renvoient (301).
// C'est une liste blanche : tout le reste renvoie vers / (302), y compris une adresse tapée à la main. Restent ouverts
// les fichiers de /bientot/ (styles, images), les outils de l'équipe (/admin, /beta, jamais indexés), les fichiers du build
// (/assets/…) et les fonctions Netlify (/.netlify/functions/…, /api/alerte).
// Aucun compte ne se crée en production (décision de Ben du 29/11/2026) : l'espace connecté (app.html, /mon-espace-bientot,
// /mon-espace, /connexion, /compte…) n'est pas servi et renvoie vers Je patiente, où l'on s'inscrit sur la liste des avant-premiers.
//
// Les règles sont écrites en tête de dist/_redirects, lu par Netlify avant celles de netlify.toml.
// Le robots.txt et le sitemap.xml du build sont remplacés pour ne présenter que la page d'attente.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Pages de la page d'attente recopiées à la racine : nom à la racine de dist → fichier de dist/bientot. */
export const PAGES_ATTENTE = { index: 'index.html', 'je-patiente': 'je-patiente.html', mentions: 'mentions-legales.html', confidentialite: 'confidentialite.html' };
/** Adresse publique de chaque fichier de /bientot/ recopié. */
export const ADRESSES_PROPRES = { 'index.html': '/', 'je-patiente.html': '/je-patiente', 'mentions-legales.html': '/mentions', 'confidentialite.html': '/confidentialite' };
/** Pages construites (fichiers .html à la racine de dist) qui restent ouvertes. */
export const PAGES_OUVERTES = ['admin', 'beta', ...Object.keys(PAGES_ATTENTE)];
/** Page où mène toute adresse de l'espace connecté : la liste des avant-premiers. */
export const INSCRIPTION = '/je-patiente';
/** Adresses de l'espace connecté (packages/shared/src/adresses.ts, PREFIXES_APP), anciennes adresses comprises. */
export const ADRESSES_ESPACE = ['/mon-espace-bientot', '/bientot/mon-espace', '/app', '/mon-espace', '/connexion', '/mes-demandes', '/messages', '/flemmes', '/coup-de-flemme', '/favoris', '/deleguer/nouvelle', '/flemme', '/compte', '/profil', '/aide', '/paiement', '/espace-connecte', '/espace-connecte.html'];
/** Pages de la vitrine connues (index.html et pages intérieures de vite.config.ts) : renvoyées même si le build en ajoute d'autres. */
/** Sites des branches, joignables depuis la prod par un préfixe d’adresse (décision de Ben du 01/12/2026). Sans « ! » pour « /* » :
 *  les fichiers existants (dont /beta/version.json, lu par le configurateur) restent servis.
 *  Depuis le 02/12/2026 (décision de Ben : plus de branche ni de site bêta, les testeurs passent par la preprod),
 *  /beta mène aussi à la preprod, pour que les liens déjà partagés restent valables. */
const PREPROD = 'https://preprod--flemmeorg.netlify.app';
export const SITES_BRANCHES = { '/preprod': PREPROD, '/beta': PREPROD };
export const PAGES_VITRINE = ['index', 'services', 'deleguer', 'concept', 'faq', 'contact', 'premium', 'resoudre', 'apercu', '404'];

const ligne = (de, vers, code) => `${de.padEnd(28)} ${vers.padEnd(36)} ${code}`;

/** Règles _redirects du mode /bientot. `pages` = noms des fichiers .html construits (sans extension). */
export function reglesBientot(pages = PAGES_VITRINE) {
  const fermees = [...new Set([...PAGES_VITRINE, ...pages])].filter((p) => !PAGES_OUVERTES.includes(p)).sort();
  return [
    '# 1. Anciennes adresses de la page d’attente : adresses à la racine.',
    ligne('/bientot', '/', '301!'),
    ...Object.entries(ADRESSES_PROPRES).flatMap(([f, vers]) => f === 'index.html' ? [ligne('/bientot/', '/', '301!'), ligne('/bientot/index.html', '/', '301!')] : [ligne(`/bientot/${f}`, vers, '301!')]),
    '# 2. Outils de l’équipe.',
    ligne('/admin', '/admin.html', '200'),
    ligne('/labo', '/beta.html', '200'),
    '# 2 bis. Sites preprod et bêta (décision de Ben du 01/12/2026) : flemme.org/preprod et flemme.org/beta renvoient vers',
    '#        le déploiement de leur branche Netlify (dernière version publiée, flags de leur environnement).',
    ...Object.entries(SITES_BRANCHES).flatMap(([prefixe, url]) => [ligne(prefixe, url + '/', '302!'), ligne(prefixe + '/', url + '/', '302!'), ligne(prefixe + '/*', url + '/:splat', '302')]),
    '# 3. Espace connecté (aucun compte en prod) : Je patiente, liste des avant-premiers.',
    ...ADRESSES_ESPACE.flatMap((a) => a.endsWith('.html') ? [ligne(a, INSCRIPTION, '302!')] : [ligne(a, INSCRIPTION, '302!'), ligne(`${a}/*`, INSCRIPTION, '302!')]),
    ligne('/app.html', INSCRIPTION, '302!'),
    '# 4. Reste de la vitrine (CGU, CGV comprises, sans objet sans compte) : les fichiers existent, « ! » passe devant eux.',
    ...fermees.flatMap((p) => [ligne(`/${p}`, '/', '302!'), ligne(`/${p}.html`, '/', '302!')]),
    '# 5. Tout le reste (adresse inconnue, ancienne adresse) : /. Sans « ! » : les fichiers existants',
    '#    (/, /je-patiente, /bientot/…, /assets/…, images) sont servis normalement.',
    ligne('/*', '/', '302'),
  ].join('\n') + '\n';
}

const ABSOLU = /^(\/|#|[a-z][a-z0-9+.-]*:)/i;

/** Page de /bientot/ servie à la racine : liens relatifs rendus absolus, liens entre pages vers les adresses propres. */
export function versRacine(html) {
  const lien = (v) => {
    if (ABSOLU.test(v)) return v;
    const [, chemin, ancre] = v.replace(/^\.\//, '').match(/^([^#]*)(#.*)?$/);
    if (chemin === '' || chemin in ADRESSES_PROPRES) return (ADRESSES_PROPRES[chemin || 'index.html']) + (ancre || '');
    return `/bientot/${chemin}${ancre || ''}`;
  };
  return html
    .replace(/\b(href|src)="([^"]*)"/g, (_, a, v) => `${a}="${lien(v)}"`)
    .replace(/https:\/\/flemme\.org\/bientot\/([a-z-]*\.html)?(?=")/g, (_, f) => `https://flemme.org${ADRESSES_PROPRES[f || 'index.html'] ?? `/bientot/${f}`}`);
}

export const ROBOTS_BIENTOT = 'User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /beta\nDisallow: /labo\nDisallow: /preprod\nDisallow: /app.html\n\nSitemap: https://flemme.org/sitemap.xml\n';

export function sitemapBientot(jour = new Date().toISOString().slice(0, 10)) {
  const url = (loc) => `  <url><loc>https://flemme.org${loc}</loc><lastmod>${jour}</lastmod></url>`;
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', url('/'), url('/je-patiente'), '</urlset>', ''].join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.env.FLEMME_MODE_BIENTOT !== '1') {
    console.log('Mode /bientot : inactif.');
  } else {
    const dist = new URL('../dist/', import.meta.url);
    for (const [nom, fichier] of Object.entries(PAGES_ATTENTE)) {
      writeFileSync(new URL(`${nom}.html`, dist), versRacine(readFileSync(new URL(`bientot/${fichier}`, dist), 'utf8')));
    }
    const pages = readdirSync(dist).filter((f) => f.endsWith('.html')).map((f) => f.slice(0, -5));
    const cible = new URL('_redirects', dist);
    const avant = existsSync(cible) ? readFileSync(cible, 'utf8') : '';
    writeFileSync(cible, '# Mode /bientot (FLEMME_MODE_BIENTOT=1) : seule la page d’attente est publique, à la racine.\n' + reglesBientot(pages) + avant);
    writeFileSync(new URL('robots.txt', dist), ROBOTS_BIENTOT);
    writeFileSync(new URL('sitemap.xml', dist), sitemapBientot());
    console.log(`Mode /bientot : actif, page d’attente à la racine, liste blanche écrite (${pages.length} pages construites), robots.txt et sitemap.xml remplacés.`);
  }
}
