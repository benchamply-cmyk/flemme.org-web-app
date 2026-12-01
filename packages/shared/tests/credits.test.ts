import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CREDITS_FONDATEURS } from '../src/bareme.ts';
import { CREDITS_TEXTES, MOTIF_CREDIT, credits, signeCredits, soldeSuffisant } from '../src/credits.ts';
import { resoudreFlags } from '../src/flags.ts';

test('crédits fondateurs : 50 offerts (décision de Ben du 01/12/2026), affichage à la française', () => {
  assert.equal(CREDITS_FONDATEURS.soldeInitial, 50);
  assert.match(CREDITS_FONDATEURS.resume, /Vous en recevez 50 à l’inscription/);
  assert.equal(credits(5000), '50 crédits');
  assert.equal(credits(100), '1 crédit');
  assert.equal(credits(1250), '12,50 crédits');
  assert.equal(credits(-2300), '−23 crédits');
  assert.equal(signeCredits(2000), '+20 crédits');
  assert.equal(signeCredits(-2300), '−23 crédits');
  assert.equal(soldeSuffisant({ solde: 2300 }, 2300), true);
  assert.equal(soldeSuffisant({ solde: 2299 }, 2300), false);
  assert.equal(Object.keys(MOTIF_CREDIT).length, 5);
  assert.match(CREDITS_TEXTES.regle, /0,10 €, 20 € au plus, valable 12 mois/);
});

test('crédits fondateurs : flag espace.credits éteint en prod par défaut', () => {
  assert.equal(resoudreFlags('prod', null, false)['espace.credits'].actif, false);
  assert.equal(resoudreFlags('preprod', null, false)['espace.credits'].actif, true);
});
