import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { touche } from '../public/bientot/jeux/ninja.js';
import { versRacine } from '../scripts/mode-bientot.mjs';

test('Flemme Ninja coupe sur la trajectoire, même entre deux événements espacés', () => {
  const cible = { x: 100, y: 120 };
  assert.equal(touche({ x: 15, y: 120 }, { x: 220, y: 120 }, cible), true);
  assert.equal(touche({ x: 15, y: 145 }, { x: 220, y: 145 }, cible), true);
  assert.equal(touche({ x: 15, y: 146 }, { x: 220, y: 146 }, cible), false);
  assert.equal(touche({ x: 15, y: 120 }, { x: 60, y: 120 }, cible), false);
  assert.equal(touche(cible, cible, cible), false);
});

test('Je patiente conserve les ressources du portail après sa réécriture à la racine', async () => {
  const html = await readFile(new URL('../public/bientot/je-patiente.html', import.meta.url), 'utf8');
  for (const page of [html, versRacine(html)]) {
    assert.match(page, /id="jeux-app"/);
    assert.match(page, /id="formContact"/);
    assert.match(page, /src="\/bientot\/jeux\/portail.js"/);
    assert.match(page, /href="\/bientot\/jeux\/jeux.css"/);
  }
});
