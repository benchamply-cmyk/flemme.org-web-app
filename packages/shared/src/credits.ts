// Crédits fondateurs (v2.5.0, demande de Ben du 01/12/2026, recommandation n° 4) : solde et mouvements du compte, lus par
// public.flemme_credits (migration 20261201140000). Montants en centimes de crédit, comme les prix : 5000 = 50 crédits.
// La base applique les règles (bienvenue, débit à la seconde signature, versement à la validation, recharge par l'équipe) ;
// l'écran ne fait qu'afficher, derrière le flag espace.credits.
import { CREDITS_FONDATEURS } from './bareme.ts';

export type MotifCredit = 'bienvenue' | 'paiement' | 'versement' | 'remboursement' | 'recharge';
export type MouvementCredit = { id: number; montant: number; motif: MotifCredit; taskId: string | null; taskTitle: string | null; note: string | null; at: string };
export type CompteCredits = { actif: boolean; solde: number; bienvenue: number; mouvements: MouvementCredit[] };

export const MOTIF_CREDIT: Record<MotifCredit, string> = {
  bienvenue: 'Crédits fondateurs offerts', paiement: 'Mission payée (bloqués jusqu’à la validation)', versement: 'Mission validée : prix reçu',
  remboursement: 'Paiement remboursé', recharge: 'Recharge par l’équipe Flemme',
};

/** « 50 crédits », « 1 crédit », « 12,50 crédits ». */
export function credits(centimes: number): string {
  const n = centimes / 100, txt = Number.isInteger(n) ? String(n) : n.toFixed(2).replace('.', ',');
  return `${centimes < 0 ? '−' : ''}${txt.replace('-', '')} crédit${Math.abs(n) >= 2 ? 's' : ''}`;
}
export const signeCredits = (centimes: number) => (centimes > 0 ? '+' : '') + credits(centimes);
/** Le solde couvre-t-il ce total (prix + frais) ? */
export const soldeSuffisant = (compte: Pick<CompteCredits, 'solde'>, total: number) => compte.solde >= total;
export const CREDITS_TEXTES = {
  titre: 'Mes crédits fondateurs',
  regle: `Pendant la bêta, les missions se paient en crédits (1 crédit = 1 € fictif) : le total est débité à la seconde signature, gardé jusqu’à la validation, puis le prix est versé au Brigadier. Gratuits, ni achetés ni échangés, jamais convertis en euros. À l’ouverture des paiements réels, le solde devient une réduction sur les frais Flemme (1 crédit = ${(CREDITS_FONDATEURS.reductionParCredit / 100).toFixed(2).replace('.', ',')} €, ${CREDITS_FONDATEURS.plafondReduction / 100} € au plus, valable ${CREDITS_FONDATEURS.validiteMois} mois).`,
  insuffisant: 'Solde insuffisant pour cette mission : demandez une recharge à l’équipe depuis l’aide.',
  recharge: 'Besoin de plus de crédits ? L’équipe recharge votre compte sur demande, depuis l’aide.',
} as const;
