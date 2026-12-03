// Flemme Pro : abonnement des TPE et indépendants (03/12/2026).
// Validé par Ben le 03/12/2026 : lancement dès les paiements réels (juin 2027 dans le scénario central de STRAT.02 v2).
// VALIDÉ par Ben le 03/12/2026 (carte du fil « Développer Flemme Pro ») : 39 € HT par mois (au lieu de 29 €) et les 8 avantages
// ci-dessous, dont les frais de 10 % au plus. Encore PROPOSÉS : formule annuelle à 390 € HT, aucun essai. Tout reste derrière le flag « pro.offre », éteint en prod, et la formule
// est en brouillon : rien n'est souscriptible.
//
// Le serveur applique la même règle (flemme_v2.frais_pro, migration 20261203120000, testée dans supabase/tests/pro.test.mjs) :
// les frais d'un déposant abonné Pro sont figés à 10 % (2,50 € au minimum, jamais plus que le barème) au choix de la proposition.
// Montants en centimes.

import { fraisBareme } from './bareme.ts';

export const FLEMME_PRO = {
  planId: 'flemme-pro',
  nom: 'Flemme Pro',
  statut: 'validé le 03/12/2026 (prix mensuel et avantages)' as const,
  /** Prix hors taxes, en centimes (TVA en sus : clients professionnels). */
  prixMensuelHT: 3900,
  /** Annuel : 10 mois payés pour 12 (deux mois offerts), pour réduire l'attrition et encaisser d'avance. */
  prixAnnuelHT: 39000,
  /** Frais de plateforme sur le volume confié, en points de base (1000 = 10 %), au lieu du barème dégressif. */
  fraisBps: 1000,
  /** Minimum de frais par accord (aligné sur le minimum de 2,50 € validé par Ben le 03/12/2026). */
  fraisMinimum: 250,
  /** Inclus chaque mois (non cumulables d'un mois sur l'autre). */
  accordsAccompagnesInclus: 1,
  urgencesIncluses: 1,
} as const;

/** Avantages (texte de la formule, 8 au plus), validés par Ben le 03/12/2026. */
export const AVANTAGES_PRO = [
  'Frais de plateforme à 10 % au plus sur toutes vos missions, au lieu de 15 % sur les petites',
  'Une facture mensuelle unique avec TVA (abonnement et frais), et l’export pour votre comptable',
  'Vos Brigadiers favoris : reconfiez une mission au même Brigadier en un clic',
  'Missions récurrentes : relances, résiliations ou papiers reprogrammés chaque mois',
  'Un accord accompagné offert chaque mois (valeur 9,90 €)',
  'Une option « urgent, sous 24 h » offerte chaque mois',
  'Support prioritaire : réponse sous 4 h ouvrées',
  'Badge Pro sur vos demandes : les Brigadiers savent que le paiement est assuré',
] as const;

export const CONDITIONS_PRO = [
  'Réservé aux professionnels (SIREN demandé à la souscription). Prix hors taxes, TVA en sus.',
  'Les frais de 10 % s’appliquent aux missions dont la proposition est choisie pendant l’abonnement.',
  'Inclus non utilisés : perdus à la fin du mois, non remboursables.',
] as const;

/**
 * Frais d'un abonné Pro pour un prix convenu en centimes (0 pour une mission gratuite) : 10 %, 2,50 € au minimum,
 * et jamais plus que le barème (au-delà d'environ 175 €, le barème dégressif descend sous 10 %).
 */
export function fraisPro(prix: number): number {
  if (!Number.isSafeInteger(prix) || prix < 0) throw new Error('Prix invalide.');
  if (prix === 0) return 0;
  return Math.min(fraisBareme(prix), Math.max(FLEMME_PRO.fraisMinimum, Math.round(prix * FLEMME_PRO.fraisBps / 10000)));
}

/**
 * Bilan mensuel d'un client Pro pour un volume de missions donné (prix des missions en centimes).
 * Sert au simulateur de la page Pro et au contrôle de rentabilité : ce que le client paie, ce qu'il aurait payé
 * au barème, et la recette HT de Flemme (abonnement + frais).
 */
export function bilanPro(missions: readonly number[]) {
  const frais = missions.reduce((s, p) => s + fraisPro(p), 0);
  const fraisSansPro = missions.reduce((s, p) => s + fraisBareme(p), 0);
  const recetteHT = FLEMME_PRO.prixMensuelHT + frais;
  return { frais, fraisSansPro, economieFrais: fraisSansPro - frais, recetteHT };
}

/** Nombre de missions par mois à partir duquel l'économie sur les frais paie l'abonnement, pour un panier donné. */
export function seuilRentabiliteClient(panier: number): number | null {
  const gain = fraisBareme(panier) - fraisPro(panier);
  return gain > 0 ? Math.ceil(FLEMME_PRO.prixMensuelHT / gain) : null;
}
