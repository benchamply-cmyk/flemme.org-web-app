import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES, DEADLINES, taskInput } from '../src/parcours.ts';
import { DEMANDES_MODELES, FAMILLES_MODELES, champsModele, modeleACompleter, modeleParId } from '../src/modeles.ts';
import { FLAGS, resoudreFlags } from '../src/flags.ts';

test('demandes modèles : les cinq familles mises en avant (23/11/2026) ont au moins un modèle', () => {
  for (const f of Object.keys(FAMILLES_MODELES)) assert.ok(DEMANDES_MODELES.some(m => m.famille === f), f);
  assert.equal(new Set(DEMANDES_MODELES.map(m => m.id)).size, DEMANDES_MODELES.length, 'identifiants uniques');
});

test('demandes modèles : chaque modèle passe les contrôles du formulaire de dépôt', () => {
  for (const m of DEMANDES_MODELES) {
    assert.ok(CATEGORIES.some(c => c.value === m.category), m.id);
    assert.ok(DEADLINES.some(d => d.value === m.deadline), m.id);
    assert.ok(Number.isInteger(m.prixConseille) && m.prixConseille > 0, m.id);
    const data = taskInput(champsModele(m));
    assert.equal(data.budget, m.prixConseille * 100, m.id);
    assert.equal(data.mode, 'distance', m.id);
    assert.ok(m.title.length <= 100 && m.details.length <= 1000, m.id);
    assert.ok(modeleACompleter(m.details), m.id + ' : des passages à compléter');
  }
});

test('demandes modèles : crochets, recherche par id et flag', () => {
  assert.equal(modeleACompleter('Mon vol AF123 du 2 décembre'), false);
  assert.equal(modeleACompleter('Mon vol [numéro]'), true);
  assert.equal(modeleParId('inconnu'), null);
  assert.equal(modeleParId('resiliation-abonnement')?.famille, 'resiliations');
  assert.equal(FLAGS['formulaires.modeles'].domaine, 'Formulaires');
  assert.equal(resoudreFlags('prod', null, false)['formulaires.modeles'].actif, false, 'éteint en prod par défaut');
  assert.equal(resoudreFlags('preprod', null, false)['formulaires.modeles'].actif, true);
});
