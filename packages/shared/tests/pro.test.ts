// Flemme Pro (03/12/2026) : frais à 10 % avec minimum, formule en brouillon derrière le flag pro.offre éteint en prod.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AVANTAGES_PRO, FLEMME_PRO, bilanPro, fraisPro, seuilRentabiliteClient } from '../src/pro.ts';
import { FORMULES, prixFormule, souscriptible, verifierFormule } from '../src/abonnements.ts';
import { resoudreFlags } from '../src/flags.ts';

test('pro : flag éteint en prod, allumé en preprod et en local', () => {
  assert.equal(resoudreFlags('prod', null, true)['pro.offre'].actif, false);
  for (const env of ['local', 'preprod'] as const) assert.equal(resoudreFlags(env, null, false)['pro.offre'].actif, true, env);
});

test('pro : formule en brouillon, prix HT proposés, rien de souscriptible', () => {
  const f = FORMULES.find(x => x.id === FLEMME_PRO.planId)!;
  verifierFormule(f);
  assert.deepEqual([f.statut, f.ht, f.flag, f.prixMensuel, f.prixAnnuel, souscriptible(f)], ['brouillon', true, 'pro.offre', 3900, 39000, false]);
  assert.equal(prixFormule({ ...f, statut: 'ouverte' }), '39 € HT / mois ou 390 € HT / an');
  assert.ok(AVANTAGES_PRO.length <= 8);
});

test('pro : frais à 10 %, 2,50 € au minimum, jamais plus que le barème', () => {
  assert.deepEqual([0, 1000, 1500, 2500, 3400, 6000, 12000].map(fraisPro), [0, 200, 225, 250, 340, 600, 1200]);
  assert.deepEqual([17500, 30000, 100000].map(fraisPro), [1750, 2750, 6950], 'le barème plafonne au-delà de 175 €');
  assert.throws(() => fraisPro(-1), /invalide/);
});

test('pro : bilan mensuel et seuil où l’économie de frais paie l’abonnement', () => {
  // Scénario central de STRAT.02 v2 : environ 120 € confiés par mois.
  const b = bilanPro([3400, 3400, 5200]);
  assert.deepEqual(b, { frais: 1200, fraisSansPro: 490 + 490 + 670, economieFrais: 450, recetteHT: 5100 });
  assert.equal(seuilRentabiliteClient(3400), 26);
  assert.equal(seuilRentabiliteClient(100000), null, 'à 1 000 €, les frais Pro égalent le barème');
});
