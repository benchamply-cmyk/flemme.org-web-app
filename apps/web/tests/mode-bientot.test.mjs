import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ADRESSES_ESPACE, ADRESSES_PROPRES, INSCRIPTION, PAGES_VITRINE, ROBOTS_BIENTOT, reglesBientot, sitemapBientot, versRacine } from '../scripts/mode-bientot.mjs';
import { PREFIXES_APP, ADRESSE_BETA } from '../../../packages/shared/src/adresses.ts';

const construites = ['index', 'app', 'concept', 'faq', 'admin', 'beta', 'mentions', 'cgu', 'cgv', 'confidentialite', 'je-patiente', 'nouvelle-page'];
const regles = reglesBientot(construites);
const lignes = regles.split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.trim().split(/\s+/));
// Première règle qui s'applique (Netlify lit _redirects de haut en bas). Une règle sans « ! » ne masque pas un fichier existant.
const fichiers = new Set(['/', ...construites.map((p) => `/${p}`), '/bientot/vc.css']);
const premiere = (chemin) => lignes.find(([de, , code]) => (de === chemin || (de.endsWith('/*') && chemin.startsWith(de.slice(0, -1)))) && (code.endsWith('!') || code === '200' || !fichiers.has(chemin)));

test('mode /bientot : la page d’attente et Je patiente sont servies à la racine (29/11/2026)', () => {
  for (const p of ['/', '/je-patiente', '/mentions', '/confidentialite', '/bientot/vc.css']) assert.equal(premiere(p), undefined, p);
});

test('mode /bientot : les anciennes adresses /bientot/… renvoient vers les adresses propres (301)', () => {
  for (const [de, vers] of [['/bientot', '/'], ['/bientot/', '/'], ['/bientot/index.html', '/'], ['/bientot/je-patiente.html', '/je-patiente'], ['/bientot/mentions-legales.html', '/mentions'], ['/bientot/confidentialite.html', '/confidentialite']])
    assert.deepEqual(premiere(de).slice(1), [vers, '301!'], de);
});

test('mode /bientot : le reste de la vitrine, CGU et CGV comprises, renvoie vers / (302!)', () => {
  for (const p of ['/concept', '/concept.html', '/faq', '/services', '/premium', '/apercu', '/404.html', '/cgu', '/cgv.html', '/nouvelle-page'])
    assert.deepEqual(premiere(p).slice(1), ['/', '302!'], p);
  assert.deepEqual(lignes.at(-1), ['/*', '/', '302']);
  assert.deepEqual(premiere('/nimporte/quoi').slice(1), ['/', '302']);
});

test('mode /bientot : outils de l’équipe ouverts', () => {
  assert.deepEqual(premiere('/admin').slice(1), ['/admin.html', '200']);
  assert.deepEqual(premiere('/labo').slice(1), ['/beta.html', '200']);
});

test('mode /bientot : /preprod et /beta renvoient vers la preprod (01/12/2026, /beta depuis le 02/12/2026)', () => {
  assert.deepEqual(premiere('/preprod').slice(1), ['https://preprod--flemmeorg.netlify.app/', '302!']);
  assert.deepEqual(premiere('/preprod/concept').slice(1), ['https://preprod--flemmeorg.netlify.app/:splat', '302']);
  assert.deepEqual(premiere('/beta').slice(1), ['https://preprod--flemmeorg.netlify.app/', '302!']);
  assert.deepEqual(premiere('/beta/').slice(1), ['https://preprod--flemmeorg.netlify.app/', '302!']);
  assert.deepEqual(premiere('/beta/mon-espace').slice(1), ['https://preprod--flemmeorg.netlify.app/:splat', '302']);
});

test('mode /bientot : aucun compte en prod, tout l’espace connecté mène à Je patiente (29/11/2026)', () => {
  assert.equal(INSCRIPTION, '/je-patiente');
  for (const prefixe of PREFIXES_APP) {
    assert.ok(ADRESSES_ESPACE.includes(prefixe), prefixe);
    assert.deepEqual(premiere(prefixe).slice(1), [INSCRIPTION, '302!'], prefixe);
  }
  for (const p of [ADRESSE_BETA, '/bientot/mon-espace', '/app.html', '/app', '/flemme/42/accord', '/deleguer/nouvelle', '/connexion/mot-de-passe'])
    assert.deepEqual(premiere(p).slice(1), [INSCRIPTION, '302!'], p);
});

test('mode /bientot : les pages recopiées à la racine gardent leurs styles et pointent vers les adresses propres', () => {
  const html = versRacine('<link href="vc.css"><img src="marque/a.png"><a href="./">x</a><a href="./#faq">x</a><a href="#jeux">x</a>'
    + '<a href="je-patiente.html#inscription">x</a><a href="mentions-legales.html">x</a><a href="confidentialite.html">x</a>'
    + '<link href="/fonts/polices.css"><a href="mailto:bonjour@flemme.org">x</a>'
    + '<link rel="canonical" href="https://flemme.org/bientot/je-patiente.html"><meta content="https://flemme.org/bientot/"><meta content="https://flemme.org/bientot/marque/partage.jpg">');
  for (const attendu of ['href="/bientot/vc.css"', 'src="/bientot/marque/a.png"', 'href="/"', 'href="/#faq"', 'href="#jeux"', 'href="/je-patiente#inscription"',
    'href="/mentions"', 'href="/confidentialite"', 'href="/fonts/polices.css"', 'href="mailto:bonjour@flemme.org"',
    'href="https://flemme.org/je-patiente"', 'content="https://flemme.org/"', 'content="https://flemme.org/bientot/marque/partage.jpg"'])
    assert.ok(html.includes(attendu), attendu);
  assert.equal(Object.keys(ADRESSES_PROPRES).length, 4);
});

test('mode /bientot : robots.txt et sitemap ne présentent que la page d’attente', () => {
  assert.match(ROBOTS_BIENTOT, /^Allow: \/$/m);
  const plan = sitemapBientot('2026-11-29');
  assert.equal((plan.match(/<loc>/g) || []).length, 2);
  assert.ok(plan.includes('https://flemme.org/</loc>') && plan.includes('https://flemme.org/je-patiente</loc>'));
  assert.ok(PAGES_VITRINE.includes('index'));
});
