// Demandes modèles en un clic (v2.5.0, demande de Ben du 01/12/2026, recommandation n° 6) : un point de départ pré-rempli
// pour les cinq familles mises en avant le 23/11/2026 (récupérer de l’argent, coups de fil et relances, résiliations,
// papiers, vente d’occasion). Le membre garde la main : tout reste modifiable avant l’envoi, et le serveur refait
// les contrôles habituels (parcours.ts). Affichage commandé par le flag formulaires.modeles.
// Prix conseillés repris du catalogue des services (apps/web/src/site/catalogue.ts) pour la prestation équivalente :
// c’est une indication, le prix reste négocié entre membres.
import type { Category, Deadline } from './parcours.ts';

export type FamilleModele = 'argent' | 'relances' | 'resiliations' | 'papiers' | 'vente';
export type DemandeModele = {
  id: string;
  famille: FamilleModele;
  /** Libellé du bouton. */
  libelle: string;
  title: string;
  /** Description à compléter : les crochets signalent ce que le membre doit préciser. */
  details: string;
  category: Category;
  deadline: Deadline;
  /** Prix conseillé en euros, hors frais Flemme. */
  prixConseille: number;
};

export const FAMILLES_MODELES: Record<FamilleModele, string> = {
  argent: 'Récupérer de l’argent', relances: 'Appels et relances', resiliations: 'Résiliations et abonnements',
  papiers: 'Papiers et démarches', vente: 'Vente d’occasion',
};

export const DEMANDES_MODELES: readonly DemandeModele[] = [
  { id: 'vol-indemnisation', famille: 'argent', libelle: 'Indemnisation d’un vol', title: 'Obtenir l’indemnisation de mon vol retardé',
    details: 'Mon vol [numéro du vol] du [date] a été [retardé de … heures / annulé]. J’aimerais qu’on vérifie mon droit à indemnisation et qu’on prépare la demande à la compagnie. J’ai ma carte d’embarquement et ma réservation.',
    category: 'administratif', deadline: '1_semaine', prixConseille: 29 },
  { id: 'remboursement-colis', famille: 'argent', libelle: 'Remboursement d’un achat', title: 'Me faire rembourser un colis ou un produit',
    details: 'J’ai commandé [produit] chez [vendeur] le [date]. Problème : [colis jamais arrivé / produit défectueux / non conforme]. J’aimerais une réclamation prête à envoyer, puis une relance si personne ne répond.',
    category: 'administratif', deadline: '1_semaine', prixConseille: 19 },
  { id: 'relance-service-client', famille: 'relances', libelle: 'Relancer un service client', title: 'Relancer un service client qui ne répond pas',
    details: 'J’attends une réponse de [organisme ou entreprise] depuis [durée] au sujet de [votre dossier]. J’aimerais qu’on les relance (appel ou message écrit) et qu’on me fasse un retour clair sur la suite.',
    category: 'administratif', deadline: '3_jours', prixConseille: 19 },
  { id: 'resiliation-abonnement', famille: 'resiliations', libelle: 'Résilier un abonnement', title: 'Résilier mon abonnement',
    details: 'Je veux résilier mon abonnement [box, mobile, salle de sport, assurance…] chez [fournisseur]. J’aimerais le courrier ou la démarche en ligne prêts, adressés au bon service, avec la marche à suivre.',
    category: 'administratif', deadline: '1_semaine', prixConseille: 19 },
  { id: 'dossier-aide', famille: 'papiers', libelle: 'Monter un dossier d’aide', title: 'Monter mon dossier d’aide',
    details: 'J’aimerais déposer une demande de [CAF, aide au logement, bourse…]. J’ai besoin qu’on vérifie mon droit, qu’on me liste les pièces à fournir et qu’on m’aide à remplir le dossier.',
    category: 'administratif', deadline: '1_semaine', prixConseille: 49 },
  { id: 'annonce-occasion', famille: 'vente', libelle: 'Rédiger une annonce', title: 'Rédiger mon annonce Leboncoin ou Vinted',
    details: 'Je veux vendre [objet, marque, état]. J’aimerais un titre, une description, un prix conseillé et quelques conseils pour les photos.',
    category: 'numerique', deadline: '3_jours', prixConseille: 15 },
];

/** Champs du formulaire de dépôt remplis par un modèle (montant en euros, comme la saisie). */
export function champsModele(m: DemandeModele): Record<string, string> {
  return { title: m.title, details: m.details, category: m.category, deadline: m.deadline, mode: 'distance', amount: String(m.prixConseille), budgetRange: '', modele: m.id };
}
export const modeleParId = (id: string | undefined) => DEMANDES_MODELES.find(m => m.id === id) || null;
/** Il reste des crochets à compléter dans la description. */
export const modeleACompleter = (details: string | undefined) => /\[[^\]]+\]/.test(details || '');
