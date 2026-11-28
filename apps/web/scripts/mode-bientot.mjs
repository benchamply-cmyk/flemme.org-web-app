// Mode « site en construction » (demande de Ben du 21/11/2026, durci les 28 et 29/11/2026) : en production seulement,
// flemme.org n'affiche que la page /bientot/ et Je patiente. Activé par FLEMME_MODE_BIENTOT=1
// (netlify.toml, [context.production.environment]) ; sans cette variable, rien ne change (preprod, aperçus, poste local).
//
// Depuis le 28/11/2026 c'est une liste blanche : tout ce qui n'y figure pas renvoie vers /bientot/ (302),
// y compris une adresse tapée à la main. Restent ouverts :
//   - /bientot/ et ses fichiers (Je patiente, feuilles de style, images) ;
//   - les pages légales de la page d'attente (/bientot/mentions-legales.html, /bientot/confidentialite.html, 29/11/2026) ;
//     les anciennes adresses /mentions et /confidentialite y renvoient ; /cgu et /cgv (sans objet sans compte) vont vers /bientot/ ;
//   - les outils de l'équipe, jamais indexés : /admin, /beta ;
//   - les fichiers du build (/assets/…), les fonctions Netlify (/.netlify/functions/…, /api/alerte).
// Aucun compte ne se crée en production (décision de Ben du 29/11/2026) : l'espace connecté (app.html, /mon-espace-bientot,
// /mon-espace, /connexion, /compte…) n'est pas servi et renvoie vers Je patiente, où l'on s'inscrit sur la liste des avant-premiers.
//
// Les règles sont écrites en tête de dist/_redirects, lu par Netlify avant celles de netlify.toml.
// Le robots.txt et le sitemap.xml du build sont remplacés pour ne présenter que /bientot/.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Pages construites (fichiers .html à la racine de dist) qui restent ouvertes. */
export const PAGES_OUVERTES = ['admin', 'beta'];
/** Minimum légal d'une page d'attente sans compte ni vente (décision de Ben du 29/11/2026) : mentions légales (LCEN)
 *  et confidentialité (RGPD, contact par e-mail), servies dans /bientot/. Les anciennes adresses y renvoient. */
export const PAGES_LEGALES = { '/mentions': '/bientot/mentions-legales.html', '/confidentialite': '/bientot/confidentialite.html' };
/** Page où mène toute adresse de l'espace connecté : la liste des avant-premiers. */
export const INSCRIPTION = '/bientot/je-patiente.html';
/** Adresses de l'espace connecté (packages/shared/src/adresses.ts, PREFIXES_APP), anciennes adresses comprises. */
export const ADRESSES_ESPACE = ['/mon-espace-bientot', '/bientot/mon-espace', '/app', '/mon-espace', '/connexion', '/mes-demandes', '/messages', '/flemmes', '/deleguer/nouvelle', '/flemme', '/compte', '/profil', '/aide', '/paiement', '/espace-connecte', '/espace-connecte.html'];
/** Pages de la vitrine connues (index.html et pages intérieures de vite.config.ts) : renvoyées même si le build en ajoute d'autres. */
export const PAGES_VITRINE = ['index', 'services', 'deleguer', 'concept', 'faq', 'contact', 'premium', 'resoudre', 'apercu', '404'];

const ligne = (de, vers, code) => `${de.padEnd(28)} ${vers.padEnd(36)} ${code}`;

/** Règles _redirects du mode /bientot. `pages` = noms des fichiers .html construits (sans extension). */
export function reglesBientot(pages = PAGES_VITRINE) {
  const fermees = [...new Set([...PAGES_VITRINE, ...pages])].filter((p) => !PAGES_OUVERTES.includes(p)).sort();
  return [
    '# 1. Pages légales de la page d’attente, outils de l’équipe (avant le reste).',
    ...Object.entries(PAGES_LEGALES).flatMap(([de, vers]) => [ligne(de, vers, '302!'), ligne(`${de}.html`, vers, '302!')]),
    ligne('/admin', '/admin.html', '200'),
    ligne('/beta/testprod', 'https://flemme.org/beta', '302!'),
    ligne('/beta/testpreprod', 'https://preprod--flemmeorg.netlify.app/beta', '302!'),
    ligne('/beta', '/beta.html', '200'),
    '# 2. Espace connecté (aucun compte en prod) : Je patiente, liste des avant-premiers.',
    ...ADRESSES_ESPACE.flatMap((a) => a.endsWith('.html') ? [ligne(a, INSCRIPTION, '302!')] : [ligne(a, INSCRIPTION, '302!'), ligne(`${a}/*`, INSCRIPTION, '302!')]),
    ligne('/app.html', INSCRIPTION, '302!'),
    '# 3. Vitrine : les fichiers existent, « ! » passe devant eux.',
    ligne('/', '/bientot/', '302!'),
    ...fermees.flatMap((p) => p === 'index' ? [ligne('/index.html', '/bientot/', '302!')] : [ligne(`/${p}`, '/bientot/', '302!'), ligne(`/${p}.html`, '/bientot/', '302!')]),
    '# 4. Tout le reste (adresse inconnue, ancienne adresse) : /bientot/. Sans « ! » : les fichiers existants',
    '#    (/bientot/…, /assets/…, images) sont servis normalement.',
    ligne('/*', '/bientot/', '302'),
  ].join('\n') + '\n';
}

export const ROBOTS_BIENTOT = 'User-agent: *\nAllow: /bientot/\nDisallow: /admin\nDisallow: /beta\nDisallow: /app.html\n\nSitemap: https://flemme.org/sitemap.xml\n';

export function sitemapBientot(jour = new Date().toISOString().slice(0, 10)) {
  const url = (loc) => `  <url><loc>https://flemme.org${loc}</loc><lastmod>${jour}</lastmod></url>`;
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', url('/bientot/'), url('/bientot/je-patiente.html'), '</urlset>', ''].join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.env.FLEMME_MODE_BIENTOT !== '1') {
    console.log('Mode /bientot : inactif.');
  } else {
    const dist = new URL('../dist/', import.meta.url);
    const pages = readdirSync(dist).filter((f) => f.endsWith('.html')).map((f) => f.slice(0, -5));
    const cible = new URL('_redirects', dist);
    const avant = existsSync(cible) ? readFileSync(cible, 'utf8') : '';
    writeFileSync(cible, '# Mode /bientot (FLEMME_MODE_BIENTOT=1) : seule /bientot/ est publique.\n' + reglesBientot(pages) + avant);
    writeFileSync(new URL('robots.txt', dist), ROBOTS_BIENTOT);
    writeFileSync(new URL('sitemap.xml', dist), sitemapBientot());
    console.log(`Mode /bientot : actif, liste blanche écrite (${pages.length} pages construites), robots.txt et sitemap.xml remplacés.`);
  }
}
