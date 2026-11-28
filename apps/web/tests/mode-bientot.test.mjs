import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ADRESSES_ESPACE, PAGES_LEGALES, PAGES_VITRINE, ROBOTS_BIENTOT, reglesBientot, sitemapBientot } from '../scripts/mode-bientot.mjs';
import { PREFIXES_APP, ADRESSE_BETA } from '../../../packages/shared/src/adresses.ts';

const regles = reglesBientot(['index', 'concept', 'faq', 'app', 'admin', 'beta', 'mentions', 'cgu', 'cgv', 'confidentialite', 'nouvelle-page']);
const lignes = regles.split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.trim().split(/\s+/));
// Première règle qui s'applique à une adresse (Netlify lit _redirects de haut en bas). « * » = n'importe quelle suite.
const premiere = (chemin) => lignes.find(([de]) => de === chemin || (de.endsWith('/*') && chemin.startsWith(de.slice(0, -1))) || de === '/*');

test('mode /bientot : l’accueil et toute la vitrine renvoient vers /bientot/, même les fichiers existants (302!)', () => {
  for (const p of ['/', '/index.html', '/concept', '/concept.html', '/faq', '/services', '/premium', '/apercu', '/404.html', '/nouvelle-page']) {
    assert.deepEqual(premiere(p).slice(1), ['/bientot/', '302!'], p);
  }
});

test('mode /bientot : une adresse inconnue renvoie vers /bientot/ sans masquer les fichiers existants', () => {
  assert.deepEqual(lignes.at(-1), ['/*', '/bientot/', '302']);
  assert.deepEqual(premiere('/nimporte/quoi').slice(1), ['/bientot/', '302']);
  assert.deepEqual(premiere('/bientot/je-patiente.html'), ['/*', '/bientot/', '302'], 'fichier existant : la règle sans « ! » ne s’applique pas');
});

test('mode /bientot : compte bêta, pages légales et outils de l’équipe restent ouverts', () => {
  assert.deepEqual(premiere('/bientot/mon-espace').slice(1), ['/app.html', '200']);
  for (const p of PAGES_LEGALES) assert.deepEqual(premiere(`/${p}`).slice(1), [`/${p}.html`, '200'], p);
  assert.deepEqual(premiere('/admin').slice(1), ['/admin.html', '200']);
  assert.deepEqual(premiere('/beta').slice(1), ['/beta.html', '200']);
  assert.ok(!lignes.some(([de]) => de === '/app.html'), '/app.html (retour des e-mails) n’est pas renvoyé');
});

test('mode /bientot : les autres adresses de l’espace connecté ouvrent le compte bêta', () => {
  for (const prefixe of PREFIXES_APP.filter((p) => p !== ADRESSE_BETA)) {
    assert.ok(ADRESSES_ESPACE.includes(prefixe), prefixe);
    assert.deepEqual(premiere(prefixe).slice(1), ['/bientot/mon-espace', '302!'], prefixe);
  }
  assert.deepEqual(premiere('/flemme/42/accord').slice(1), ['/bientot/mon-espace', '302!']);
  assert.deepEqual(premiere('/deleguer/nouvelle').slice(1), ['/bientot/mon-espace', '302!']);
});

test('mode /bientot : robots.txt et sitemap ne présentent que /bientot/', () => {
  assert.match(ROBOTS_BIENTOT, /^Allow: \/bientot\/$/m);
  const plan = sitemapBientot('2026-11-28');
  assert.equal((plan.match(/<loc>/g) || []).length, 2);
  assert.ok(plan.includes('https://flemme.org/bientot/</loc>'));
  assert.ok(PAGES_VITRINE.includes('index'));
});
