import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ADRESSES_ESPACE, INSCRIPTION, PAGES_LEGALES, ROBOTS_BIENTOT, reglesBientot, sitemapBientot } from '../scripts/mode-bientot.mjs';
import { PREFIXES_APP } from '../../../packages/shared/src/adresses.ts';

// Pages construites par la branche prod (v1.5.2) : pas de cgu ni cgv.
const regles = reglesBientot(['index', 'services', 'deleguer', 'concept', 'faq', 'contact', 'premium', 'resoudre', 'mentions', 'confidentialite', 'app', 'admin', 'apercu', 'beta']);
const lignes = regles.split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.trim().split(/\s+/));
const premiere = (chemin) => lignes.find(([de]) => de === chemin || (de.endsWith('/*') && chemin.startsWith(de.slice(0, -1))) || de === '/*');

test('prod /bientot : l’accueil et toute la vitrine renvoient vers /bientot/', () => {
  for (const p of ['/', '/index.html', '/concept', '/faq.html', '/services', '/premium', '/apercu', '/404.html', '/nimporte/quoi'])
    assert.equal(premiere(p)[1], '/bientot/', p);
  assert.deepEqual(lignes.at(-1), ['/*', '/bientot/', '302']);
});

test('prod /bientot : aucun compte, tout l’espace connecté mène à Je patiente', () => {
  for (const p of [...PREFIXES_APP, '/app.html', '/app', '/bientot/mon-espace', '/mon-espace-bientot', '/flemme/42/accord'])
    assert.deepEqual(premiere(p).slice(1), [INSCRIPTION, '302!'], p);
  for (const p of PREFIXES_APP) assert.ok(ADRESSES_ESPACE.includes(p), p);
});

test('prod /bientot : minimum légal et outils de l’équipe restent ouverts ; robots et sitemap réduits', () => {
  // Minimum légal (29/11/2026) : mentions et confidentialité servies dans /bientot/, plus de CGU ni CGV.
  assert.deepEqual(premiere('/mentions').slice(1), ['/bientot/mentions-legales.html', '302!']);
  assert.deepEqual(premiere('/confidentialite.html').slice(1), ['/bientot/confidentialite.html', '302!']);
  for (const p of ['/cgu', '/cgv']) assert.deepEqual(premiere(p).slice(1), ['/bientot/', '302'], p);
  assert.equal(Object.keys(PAGES_LEGALES).length, 2);
  assert.deepEqual(premiere('/admin').slice(1), ['/admin.html', '200']);
  assert.match(ROBOTS_BIENTOT, /^Allow: \/bientot\/$/m);
  assert.equal((sitemapBientot('2026-11-29').match(/<loc>/g) || []).length, 2);
});
