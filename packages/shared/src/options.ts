// Options payantes et packs à prix fixe (demande de Ben du 03/12/2026, « Développer les options payantes »).
// Source : STRAT.02 v2, onglet « Options payantes v2 » (étude v2.3 du 03/12/2026). VALIDÉ par Ben le 03/12/2026 : les trois options
// ci-dessous et leurs prix. Encore PROPOSÉS : les packs et les options d'après la bêta.
//
// Lot 1 (ce fichier) : catalogue, calcul et récapitulatif, sans interface ni migration. Rien n'est visible ni payable.
// Lot 2 (après validation de Ben) : flag « options.payantes » (preprod tous, prod off), choix des options dans le formulaire
// et avant la signature, migration additive (table des options choisies, ajout au total débité en crédits fondateurs).
//
// Règles communes :
// - Payées par le déposant, en plus du prix et des frais du barème ; pendant la bêta, en crédits fondateurs (1 crédit = 1 €).
// - Le barème ne s'applique pas aux options : leur prix est fixe.
// - Une option dont la promesse n'est pas tenue (urgence hors délai) est remboursée en entier, part du Brigadier comprise.
// - Flemme Pro offre une option urgente par mois (pro.ts, urgencesIncluses) : le déposant ne paie rien, Flemme paie la part
//   du Brigadier.
// Montants en centimes.

import type { Price, Task } from './domain.ts';
import type { LigneRecap } from './monetisation.ts';

export type IdOption = 'urgent_24h' | 'mise_en_avant' | 'recommande';

export type OptionPayante = {
  id: IdOption;
  nom: string;
  /** Prix payé par le déposant, en centimes (hors affranchissement pour le recommandé). */
  prix: number;
  /** Part du prix reversée au Brigadier, en points de base (5000 = la moitié). */
  partBrigadierBps: number;
  /** Vrai : l'affranchissement réel s'ajoute, refacturé au prix coûtant. */
  affranchissement: boolean;
  /** Dernier moment où l'option peut être choisie. */
  jusqua: 'choix_proposition' | 'signature';
  detail: string;
  conditions: readonly string[];
  /** Marge HT moyenne par mission estimée dans STRAT.02 v2 (centimes), pour mémoire. */
  margeEstimee: number;
};

export const STATUT_OPTIONS = 'validé par Ben le 03/12/2026 (les trois options et leurs prix) ; packs encore proposés' as const;

/** Priorité 1 de l'étude : à tester pendant la bêta, en crédits fondateurs. */
export const OPTIONS_PAYANTES: readonly OptionPayante[] = [
  {
    id: 'urgent_24h', nom: 'Urgent, sous 24 h', prix: 500, partBrigadierBps: 5000, affranchissement: false, jusqua: 'signature',
    detail: 'Le Brigadier s’engage à livrer dans les 24 heures qui suivent la seconde signature. La moitié du supplément lui revient.',
    conditions: [
      'Remboursée en entier si la mission n’est pas livrée dans les 24 heures.',
      'Le Brigadier voit l’option avant de proposer : il ne s’engage que s’il peut tenir le délai.',
      'Une option offerte chaque mois aux abonnés Flemme Pro.',
    ],
    margeEstimee: 31,
  },
  {
    id: 'mise_en_avant', nom: 'Mise en avant de la demande', prix: 199, partBrigadierBps: 0, affranchissement: false, jusqua: 'choix_proposition',
    detail: 'Votre demande apparaît en tête de l’onglet Trouver et dans les alertes des Brigadiers pendant 48 heures.',
    conditions: [
      'Signalée comme « Mise en avant » : les autres demandes restent visibles.',
      'Payée au moment où elle est choisie, non remboursable une fois affichée.',
      'Ne s’ouvre que lorsque la liste compte assez de demandes pour qu’elle serve.',
    ],
    margeEstimee: 13,
  },
  {
    id: 'recommande', nom: 'Envoi recommandé géré', prix: 150, partBrigadierBps: 0, affranchissement: true, jusqua: 'signature',
    detail: 'Flemme envoie pour vous le courrier préparé par le Brigadier en lettre recommandée (électronique ou papier), avec la preuve de dépôt.',
    conditions: [
      'L’affranchissement est refacturé au prix coûtant, affiché avant de valider.',
      'Vous relisez et approuvez le courrier avant l’envoi ; il part à votre nom.',
      'Prestataire de lettre recommandée encore à choisir.',
    ],
    margeEstimee: 15,
  },
];

/** Prévues après la bêta (priorité 2) : pour mémoire, aucun calcul. */
export const OPTIONS_APRES_BETA = [
  { nom: 'Garantie « refait ou remboursé »', prixIndicatif: 190, condition: 'Avis du juriste : ne doit pas être une assurance.' },
  { nom: 'Créneau fixé (soir ou week-end)', prixIndicatif: 300, condition: 'La moitié au Brigadier ; seulement avec assez de Brigadiers disponibles.' },
  { nom: 'Pourboire', prixIndicatif: null, condition: 'Entièrement pour le Brigadier.' },
  { nom: 'Carte cadeau « Offrez une flemme »', prixIndicatif: null, condition: 'Avis du juriste sur la monnaie électronique.' },
] as const;

/** Plafond de l'affranchissement refacturé (garde-fou contre une saisie erronée) : 15 €. */
export const AFFRANCHISSEMENT_MAX = 1500;

export const optionPayante = (id: IdOption) => {
  const o = OPTIONS_PAYANTES.find(x => x.id === id);
  if (!o) throw new Error('Option inconnue.');
  return o;
};

export type ChoixOptions = {
  ids: readonly IdOption[];
  /** Affranchissement réel du recommandé, en centimes (obligatoire si « recommande » est choisi). */
  affranchissement?: number;
  /** Vrai : l'urgence est l'option offerte du mois Flemme Pro. */
  urgenceOfferte?: boolean;
};

export type LigneOption = {
  id: IdOption;
  libelle: string;
  /** Payé par le déposant pour cette option (affranchissement compris). */
  prix: number;
  partBrigadier: number;
  /** Ce que garde Flemme (négatif si Flemme paie la part du Brigadier d'une option offerte). */
  partFlemme: number;
  affranchissement: number;
  offerte: boolean;
};

/** Lignes de calcul des options choisies : refuse doublons, options inconnues et affranchissement manquant ou invalide. */
export function lignesOptions(choix: ChoixOptions): LigneOption[] {
  if (new Set(choix.ids).size !== choix.ids.length) throw new Error('Option choisie deux fois.');
  return choix.ids.map(id => {
    const o = optionPayante(id);
    let affr = 0;
    if (o.affranchissement) {
      affr = choix.affranchissement ?? -1;
      if (!Number.isSafeInteger(affr) || affr < 0 || affr > AFFRANCHISSEMENT_MAX) throw new Error('Affranchissement invalide.');
    }
    const partBrigadier = Math.round(o.prix * o.partBrigadierBps / 10000);
    const offerte = id === 'urgent_24h' && !!choix.urgenceOfferte;
    const prix = offerte ? 0 : o.prix + affr;
    // L'affranchissement est un débours : il part au prestataire, Flemme n'en garde rien.
    return { id, libelle: offerte ? `${o.nom} (offerte, Flemme Pro)` : o.nom, prix, partBrigadier,
      partFlemme: prix - affr - partBrigadier, affranchissement: affr, offerte };
  });
}

export function totalOptions(lignes: readonly LigneOption[]) {
  return lignes.reduce((s, l) => ({
    deposant: s.deposant + l.prix, brigadier: s.brigadier + l.partBrigadier, flemme: s.flemme + l.partFlemme,
    affranchissement: s.affranchissement + l.affranchissement,
  }), { deposant: 0, brigadier: 0, flemme: 0, affranchissement: 0 });
}

/** Prix de la mission avec ses options : le total déposant et le versement au Brigadier augmentent, les frais du barème ne bougent pas. */
export function prixAvecOptions(p: Price, choix: ChoixOptions): Price & { options: LigneOption[]; supplement: number } {
  const options = lignesOptions(choix), t = totalOptions(options);
  return { ...p, total: p.total + t.deposant, payout: p.payout + t.brigadier, options, supplement: t.deposant };
}

/** Lignes à ajouter au récapitulatif avant signature (monetisation.ts, recapitulatif). */
export function recapOptions(lignes: readonly LigneOption[], money: (n: number) => string): LigneRecap[] {
  return lignes.map(l => ({
    label: l.affranchissement ? `${l.libelle} (dont ${money(l.affranchissement)} d’affranchissement)` : l.libelle,
    value: l.offerte ? 'Offerte' : money(l.prix),
  }));
}

/** Options encore possibles sur une demande : la mise en avant jusqu'au choix d'une proposition, les autres jusqu'à la signature. */
export function optionsDisponibles(t: Pick<Task, 'status' | 'acceptedOfferId' | 'contract'>): IdOption[] {
  if (t.status === 'completed') return [];
  const signee = t.contract?.status === 'signed';
  return OPTIONS_PAYANTES.filter(o => o.jusqua === 'choix_proposition' ? t.status === 'open' && !t.acceptedOfferId : !signee).map(o => o.id);
}

const H24 = 24 * 3600 * 1000;
/** Urgence non tenue : pas livrée 24 h après la seconde signature (ou livrée après). Vrai = option à rembourser. */
export function urgenceARembourser(signeeLe: string, livreeLe: string | null | undefined, maintenant: string): boolean {
  const limite = Date.parse(signeeLe) + H24;
  if (Number.isNaN(limite)) throw new Error('Date de signature invalide.');
  return livreeLe ? Date.parse(livreeLe) > limite : Date.parse(maintenant) > limite;
}

// ——— Packs à prix fixe ———
// Une mission groupée à prix fixe : le prix va au Brigadier, Flemme prend ses frais du barème comme sur toute mission.
// Aucun pack n'utilise les identifiants d'autrui : ils passent par le mandat de l'accord v0.3 (PR #148) et des courriers.

export type Pack = { id: string; nom: string; contenu: string; prixBas: number; prixHaut: number; prixConseille: number;
  /** Équivalent en missions moyennes (contribution du pack ÷ contribution d'une mission), STRAT.02 v2. */
  equivalentMissions: number };

export const PACKS: readonly Pack[] = [
  { id: 'demenagement', nom: 'Déménagement administratif', contenu: 'Changements d’adresse auprès de 10 organismes au plus (énergie, banque, assurances, impôts, CAF).',
    prixBas: 7900, prixHaut: 11900, prixConseille: 9900, equivalentMissions: 3.0 },
  { id: 'rentree', nom: 'Rentrée des papiers', contenu: 'Tri, classement et relances des papiers de la rentrée (école, cantine, assurance scolaire).',
    prixBas: 5900, prixHaut: 8900, prixConseille: 7400, equivalentMissions: 2.2 },
  { id: 'abonnements', nom: 'Ménage des abonnements', contenu: 'Lister, résilier ou renégocier jusqu’à 5 abonnements, par mandat et courriers.',
    prixBas: 4900, prixHaut: 6900, prixConseille: 5900, equivalentMissions: 1.7 },
  { id: 'reclamation', nom: 'Réclamation complète', contenu: 'Courrier, relances et suivi jusqu’à la réponse (remboursement, litige simple).',
    prixBas: 4500, prixHaut: 6500, prixConseille: 5500, equivalentMissions: 1.6 },
];

export const pack = (id: string) => {
  const p = PACKS.find(x => x.id === id);
  if (!p) throw new Error('Pack inconnu.');
  return p;
};

/** Vérifie qu'un prix de pack reste dans sa fourchette (le Brigadier peut proposer moins, jamais plus que le haut). */
export function prixPackValide(id: string, prix: number): boolean {
  const p = pack(id);
  return Number.isSafeInteger(prix) && prix >= p.prixBas && prix <= p.prixHaut;
}
