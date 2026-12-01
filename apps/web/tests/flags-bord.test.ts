// Flags de pages et de sections appliqués par la fonction de bord Netlify (v2.5.0, demande de Ben du 01/12/2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decider, styleSections } from '../src/flags/bord.ts';
import flagsPages, { config, viderCache } from '../netlify/edge-functions/flags-pages/flags-pages.ts';
import { PAGES_FLAG, resoudreFlags, type LigneFlag } from '../../../packages/shared/src/flags.ts';
import { readFileSync } from 'node:fs';
import { COPIES, contenuCible, contenuCopies } from '../scripts/flags-pages.mjs';

const etat = (env: 'preprod' | 'prod', lignes: LigneFlag[] = []) => resoudreFlags(env, lignes, false);
const off = (key: string): LigneFlag => ({ key, state: 'off', value: null });

test('preprod sans réglage : rien n’est renvoyé ni masqué', () => {
  for (const c of Object.keys(PAGES_FLAG)) assert.equal(decider(c, etat('preprod'), false), null, c);
});

test('page éteinte : renvoi vers l’accueil, adresse courte et .html ; testeurs : servie', () => {
  const e = etat('preprod', [off('page.concept'), { key: 'page.cgv', state: 'testeurs', value: null }]);
  assert.deepEqual(decider('/concept', e, false), { renvoi: '/' });
  assert.deepEqual(decider('/concept.html', e, false), { renvoi: '/' });
  assert.equal(decider('/cgv', e, false), null);
});

test('accueil éteint : / part vers la page d’attente, sans boucle ; sans repli, rien', () => {
  const e = etat('prod');
  assert.deepEqual(decider('/', e, false), { renvoi: '/bientot/' });
  assert.deepEqual(decider('/faq', e, false), { renvoi: '/bientot/' });
  // Jeux éteints en prod (01/12/2026) : la page d’attente est servie, avec le style qui les masque.
  assert.deepEqual(decider('/bientot/', e, false), { style: '<style data-flags-bord>[data-flag="attente.jeux"],a[href$="#jeux"]{display:none!important}</style>' });
  assert.equal(decider('/faq', etat('prod', [off('page.attente')]), false), null);
  const sansAttente = etat('preprod', [off('page.attente')]);
  assert.deepEqual(decider('/bientot/', sansAttente, false), { renvoi: '/' });
});

test('production verrouillée : aucun renvoi, sections masquées à la racine', () => {
  const e = etat('prod', [off('attente.jeux')]);
  assert.equal(decider('/faq', e, true), null);
  assert.match(JSON.stringify(decider('/', e, true)), /attente\.jeux/);
  assert.match(JSON.stringify(decider('/je-patiente', e, true)), /attente\.jeux/);
  assert.equal(decider('/bientot/', e, true), null);
});

test('section éteinte : style qui masque la section et ses liens', () => {
  const s = styleSections(etat('prod', [off('attente.jeux')]));
  assert.match(s, /\[data-flag="attente\.jeux"\]/);
  assert.match(s, /a\[href\$="#jeux"\]/);
  assert.doesNotMatch(s, /attente\.demo/);
  assert.deepEqual(decider('/bientot/je-patiente.html', etat('preprod', [off('attente.faq')]), false), { style: styleSections(etat('preprod', [off('attente.faq')])) });
});

test('la déclaration des adresses couvre toutes les pages du registre', () => {
  for (const c of Object.keys(PAGES_FLAG)) {
    if (c === '/index' || c === '/bientot/index') { assert.ok(config.path.includes(c + '.html'), c); continue; }
    assert.ok(config.path.includes(c), c);
    if (!c.endsWith('/') && c !== '/bientot' && c !== '/labo') assert.ok(config.path.includes(c + '.html'), c + '.html');
  }
  assert.equal(config.onError, 'bypass');
});

test('fonction de bord (poste local, défauts du registre) : rien à faire en local', async () => {
  viderCache();
  const r = await flagsPages(new Request('https://x.test/concept'), { next: async () => new Response('x') });
  assert.equal(r, undefined);
});

test('cible.ts : clé publiable seulement, environnement et verrou', () => {
  const c = contenuCible({ BRANCH: 'preprod', CONTEXT: 'branch-deploy', VITE_SUPABASE_URL: 'https://p.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x', FLEMME_MODE_BIENTOT: '0' });
  assert.match(c, /"environnement":"preprod"/);
  assert.match(c, /"modeBientot":false/);
  assert.match(contenuCible({ BRANCH: 'prod', CONTEXT: 'production', FLEMME_MODE_BIENTOT: '1' }), /"environnement":"prod".*"modeBientot":true/);
  assert.throws(() => contenuCible({ VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_x' }));
});

test('copies de la fonction de bord à jour (sinon : node --experimental-strip-types scripts/flags-pages.mjs --copies)', () => {
  const c = contenuCopies();
  assert.equal(readFileSync(COPIES.registre, 'utf8'), c.registre);
  assert.equal(readFileSync(COPIES.bord, 'utf8'), c.bord);
  assert.doesNotMatch(c.bord, /packages\/shared/);
});
