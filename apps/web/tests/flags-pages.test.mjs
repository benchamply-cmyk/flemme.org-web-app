// Flags de pages et de sections appliqués au build (scripts/flags-pages.mjs, v2.5.0, 30/11/2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reglesPages, styleSections } from '../scripts/flags-pages.mjs';
import { resoudreFlags } from '../../../packages/shared/src/flags.ts';

test('preprod sans réglage : aucune page ni section fermée', () => {
  const etat = resoudreFlags('preprod', null, false);
  assert.equal(reglesPages(etat), '');
  assert.equal(styleSections(etat), '');
});

test('page éteinte : renvoi 302 vers l’accueil, adresse courte et .html', () => {
  const etat = resoudreFlags('preprod', [{ key: 'page.concept', state: 'off', value: null }, { key: 'page.cgv', state: 'testeurs', value: null }], false);
  const r = reglesPages(etat);
  assert.match(r, /^\/concept \/ 302!$/m);
  assert.match(r, /^\/concept\.html \/ 302!$/m);
  assert.doesNotMatch(r, /cgv/, 'testeurs : la page reste servie');
});

test('accueil éteint : / et les pages éteintes partent vers la page d’attente, sans boucle', () => {
  const etat = resoudreFlags('prod', null, false);
  const r = reglesPages(etat);
  assert.match(r, /^\/ \/bientot\/ 302!$/m);
  assert.match(r, /^\/faq \/bientot\/ 302!$/m);
  assert.doesNotMatch(r, /^\/bientot/m);
  assert.equal(reglesPages(resoudreFlags('prod', [{ key: 'page.attente', state: 'off', value: null }], false)), '', 'aucun repli : rien n’est fermé');
});

test('section éteinte : style qui masque la section et ses liens', () => {
  const s = styleSections(resoudreFlags('prod', [{ key: 'attente.jeux', state: 'off', value: null }], false));
  assert.match(s, /\[data-flag="attente\.jeux"\]/);
  assert.match(s, /a\[href\$="#jeux"\]/);
  assert.doesNotMatch(s, /attente\.demo/);
});
