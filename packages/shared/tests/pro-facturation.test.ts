// Flemme Pro, lot 2 : SIREN, TVA intracommunautaire, profil de facturation et relevé CSV.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moisCourant, releveCsv, sirenValide, tvaDepuisSiren, verifierProfil } from '../src/pro-facturation.ts';

const profil = { raisonSociale: ' Boulangerie  Exemple ', siren: '732 829 320', tva: 'fr44 732829320', adresse: '1 rue de la Paix',
  codePostal: '13 100', ville: 'Aix-en-Provence', emailFacturation: ' Compta@Example.org ' };

test('pro-facturation : SIREN (clé de Luhn) et TVA déduite', () => {
  assert.deepEqual(['732829320', '552100554', '732 829 320', '732829321', '12345678', ''].map(sirenValide), [true, true, true, false, false, false]);
  assert.equal(tvaDepuisSiren('732829320'), 'FR44732829320');
  assert.throws(() => tvaDepuisSiren('732829321'), /SIREN invalide/);
});

test('pro-facturation : profil normalisé, erreurs lisibles', () => {
  assert.deepEqual(verifierProfil(profil), { raisonSociale: 'Boulangerie Exemple', siren: '732829320', tva: 'FR44732829320',
    adresse: '1 rue de la Paix', codePostal: '13100', ville: 'Aix-en-Provence', emailFacturation: 'compta@example.org' });
  assert.throws(() => verifierProfil({ ...profil, siren: '732829321' }), /SIREN invalide/);
  assert.throws(() => verifierProfil({ ...profil, tva: 'FR00732829320' }), /attendu FR44732829320/);
  assert.throws(() => verifierProfil({ ...profil, codePostal: '131' }), /Code postal/);
  assert.throws(() => verifierProfil({ ...profil, emailFacturation: 'pas-un-mail' }), /E-mail/);
  assert.equal(verifierProfil({ ...profil, tva: '', emailFacturation: '' }).tva, '', 'TVA facultative (franchise en base)');
});

test('pro-facturation : relevé CSV pour le comptable (« ; », virgule décimale, BOM, échappement)', () => {
  const csv = releveCsv({ mois: '2027-06', profil: null, totalPrix: 9400, totalFrais: 940, lignes: [
    { date: '2027-06-15T10:00:00Z', taskId: 'a', titre: 'Relance; "urgente"', prix: 6000, frais: 600, regle: 'pro' },
    { date: '2027-06-20T10:00:00Z', taskId: 'b', titre: 'Résiliation', prix: 3400, frais: 340, regle: 'bareme' }] });
  assert.ok(csv.startsWith('﻿Date;Mission;'));
  assert.deepEqual(csv.slice(1).trim().split('\r\n').slice(1), ['2027-06-15;"Relance; ""urgente""";60,00;6,00;Flemme Pro',
    '2027-06-20;Résiliation;34,00;3,40;Barème', 'Total;;94,00;9,40;']);
  assert.equal(moisCourant(new Date('2026-12-31T23:30:00Z')), '2027-01', 'heure de Paris');
});
