import { test } from 'node:test';
import assert from 'node:assert/strict';
import { price, money } from '../src/domain.ts';
import { lignesOptions, optionsDisponibles, OPTIONS_PAYANTES, PACKS, prixAvecOptions, prixPackValide, recapOptions,
  totalOptions, urgenceARembourser } from '../src/options.ts';

test('options : prix de l’étude du 03/12 (5 €, 1,99 €, 1,50 €)', () => {
  assert.deepEqual(OPTIONS_PAYANTES.map(o => [o.id, o.prix]), [['urgent_24h', 500], ['mise_en_avant', 199], ['recommande', 150]]);
});

test('urgent : la moitié au Brigadier', () => {
  const [l] = lignesOptions({ ids: ['urgent_24h'] });
  assert.deepEqual([l.prix, l.partBrigadier, l.partFlemme], [500, 250, 250]);
});

test('recommandé : affranchissement refacturé au prix coûtant, obligatoire et plafonné', () => {
  const [l] = lignesOptions({ ids: ['recommande'], affranchissement: 742 });
  assert.deepEqual([l.prix, l.partFlemme, l.affranchissement], [892, 150, 742]);
  assert.throws(() => lignesOptions({ ids: ['recommande'] }));
  assert.throws(() => lignesOptions({ ids: ['recommande'], affranchissement: 1501 }));
  assert.throws(() => lignesOptions({ ids: ['recommande'], affranchissement: 7.5 }));
});

test('doublons et options inconnues refusés', () => {
  assert.throws(() => lignesOptions({ ids: ['urgent_24h', 'urgent_24h'] }));
  assert.throws(() => lignesOptions({ ids: ['inconnue' as never] }));
});

test('Flemme Pro : urgence offerte, Flemme paie la part du Brigadier', () => {
  const [l] = lignesOptions({ ids: ['urgent_24h'], urgenceOfferte: true });
  assert.deepEqual([l.prix, l.partBrigadier, l.partFlemme, l.offerte], [0, 250, -250, true]);
});

test('prix avec options : frais du barème inchangés, total et versement augmentés', () => {
  const base = price(4000);
  const p = prixAvecOptions(base, { ids: ['urgent_24h', 'mise_en_avant'] });
  assert.equal(p.commission, base.commission);
  assert.equal(p.total, base.total + 699);
  assert.equal(p.payout, base.payout + 250);
  assert.equal(p.supplement, 699);
  const t = totalOptions(p.options);
  assert.equal(t.deposant, t.brigadier + t.flemme + t.affranchissement);
  assert.equal(recapOptions(p.options, money).length, 2);
});

test('disponibilité : mise en avant jusqu’au choix, les autres jusqu’à la signature', () => {
  assert.deepEqual(optionsDisponibles({ status: 'open' }), ['urgent_24h', 'mise_en_avant', 'recommande']);
  assert.deepEqual(optionsDisponibles({ status: 'assigned', acceptedOfferId: 'o' }), ['urgent_24h', 'recommande']);
  assert.deepEqual(optionsDisponibles({ status: 'assigned', acceptedOfferId: 'o', contract: { status: 'signed' } as never }), []);
  assert.deepEqual(optionsDisponibles({ status: 'completed' }), []);
});

test('urgence : remboursée si la livraison dépasse 24 h', () => {
  const s = '2027-01-10T10:00:00Z';
  assert.equal(urgenceARembourser(s, '2027-01-11T09:59:00Z', '2027-01-12T00:00:00Z'), false);
  assert.equal(urgenceARembourser(s, '2027-01-11T10:01:00Z', '2027-01-12T00:00:00Z'), true);
  assert.equal(urgenceARembourser(s, null, '2027-01-11T09:00:00Z'), false);
  assert.equal(urgenceARembourser(s, null, '2027-01-11T11:00:00Z'), true);
});

test('packs : fourchettes cohérentes et prix contrôlé', () => {
  for (const p of PACKS) assert.ok(p.prixBas <= p.prixConseille && p.prixConseille <= p.prixHaut, p.id);
  assert.equal(prixPackValide('demenagement', 9900), true);
  assert.equal(prixPackValide('demenagement', 12000), false);
  assert.throws(() => prixPackValide('inconnu', 5000));
});
