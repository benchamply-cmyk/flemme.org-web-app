// Barème des frais de plateforme par tranches et règles de la bêta (décisions de Ben du 23/11/2026,
// « Analyse stratégique, business model et business cases » v0.2, §2 à §5).
//
// - Frais payés par le déposant, dus à la seconde signature, paiement entier à la signature, versement à la validation.
// - Barème MARGINAL : chaque taux ne s'applique qu'à la part du prix comprise dans sa tranche (comme l'impôt sur le revenu),
//   pour éviter tout effet de seuil (une mission plus chère ne coûte jamais moins de frais). Minimum 2 € par accord.
// - Bêta de janvier 2027 sans argent réel : paiement en « crédits fondateurs » (1 crédit = 1 € fictif), jamais convertibles
//   en euros ; au lancement, ils deviennent des réductions sur les frais Flemme.
//
// Le serveur applique le même calcul (flemme_v2.frais_bareme, migration 20261201120000, testée dans supabase/tests/bareme.test.mjs)
// et domain.ts l'utilise par défaut (FRAIS). Montants en centimes.

export type Tranche = { jusqua: number | null; tauxBps: number };
/** Tranches en centimes (bornes hautes) et taux en points de base (1500 = 15 %). */
export const BAREME_FRAIS: { version: string; minimum: number; tranches: readonly Tranche[] } = {
  version: '2026-11-23',
  minimum: 200,
  tranches: [
    { jusqua: 3000, tauxBps: 1500 },
    { jusqua: 10000, tauxBps: 1000 },
    { jusqua: 30000, tauxBps: 800 },
    { jusqua: null, tauxBps: 600 },
  ],
};

/** Frais de plateforme en centimes pour un prix convenu en centimes (0 pour une mission gratuite). */
export function fraisBareme(prix: number, bareme = BAREME_FRAIS): number {
  if (!Number.isSafeInteger(prix) || prix < 0) throw new Error('Prix invalide.');
  if (prix === 0) return 0;
  let reste = prix, bas = 0, frais = 0;
  for (const t of bareme.tranches) {
    const haut = t.jusqua ?? Number.MAX_SAFE_INTEGER;
    const part = Math.min(reste, haut - bas);
    if (part <= 0) break;
    frais += part * t.tauxBps / 10000;
    reste -= part; bas = haut;
  }
  return Math.max(bareme.minimum, Math.round(frais));
}

/** Taux effectif en points de base (frais ÷ prix), pour l'affichage. */
export const tauxEffectifBps = (prix: number, bareme = BAREME_FRAIS) => prix > 0 ? Math.round(fraisBareme(prix, bareme) * 10000 / prix) : 0;

const pct = (bps: number) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(bps / 100) + ' %';
const eur = (c: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: c % 100 ? 2 : 0 }).format(c / 100);

/** Lignes lisibles du barème : « Jusqu'à 30 € : 15 % », …, « Minimum par accord : 2 € ». */
export function lignesBareme(bareme = BAREME_FRAIS): { tranche: string; taux: string }[] {
  let bas = 0;
  const lignes = bareme.tranches.map(t => {
    const tranche = t.jusqua === null ? `Au-delà de ${eur(bas)}` : bas === 0 ? `Jusqu’à ${eur(t.jusqua)}` : `De ${eur(bas)} à ${eur(t.jusqua)}`;
    bas = t.jusqua ?? bas;
    return { tranche, taux: pct(t.tauxBps) };
  });
  return [...lignes, { tranche: 'Minimum par accord', taux: eur(bareme.minimum) }];
}

/** Résumé en une phrase, pour les textes du site. */
export const BAREME_RESUME = 'Des frais de plateforme dégressifs, à la charge de la personne qui délègue : 15 % jusqu’à 30 €, 10 % de 30 à 100 €, 8 % de 100 à 300 €, 6 % au-delà, 2 € au minimum. Chaque taux ne s’applique qu’à la part du prix comprise dans sa tranche.';

/** Bêta sans argent réel : les crédits fondateurs (décision de Ben du 23/11/2026). */
/** Paramètres validés par Ben le 26/11/2026 (arbitrage A-02). Montants en centimes. */
export const CREDITS_FONDATEURS = {
  nom: 'crédits fondateurs',
  soldeInitial: 50,             // crédits offerts à l'inscription à la bêta (150 le 26/11, ramené à 50 par Ben le 01/12/2026)
  valeurFictive: 100,           // 1 crédit = 1 € fictif pendant la bêta
  reductionParCredit: 10,       // à l'ouverture : 1 crédit = 0,10 € de réduction sur les frais Flemme
  plafondReduction: 2000,       // 20 € de réduction au plus par membre
  validiteMois: 12,
  resume: 'Pendant la bêta, aucun argent réel ne circule : les missions se paient en crédits fondateurs (1 crédit = 1 € fictif). Vous en recevez 50 à l’inscription, et Flemme recharge votre compte sur demande. Ils sont gratuits, ne s’achètent pas, ne s’échangent pas et ne seront jamais convertis en euros. À l’ouverture des paiements réels, le solde devient une réduction sur les frais Flemme (1 crédit = 0,10 €, 20 € au plus, valable 12 mois).',
} as const;

/** Familles mises en avant dans les exemples et la communication (les autres demandes restent acceptées). */
export const FAMILLES_EN_AVANT = [
  { id: 'argent', titre: 'Récupérer de l’argent', exemple: 'Réclamation SAV, colis perdu, retard de train, frais contestés' },
  { id: 'appels', titre: 'Appels et relances', exemple: 'Appeler un service client, attendre en ligne, relancer un dossier' },
  { id: 'resiliations', titre: 'Résiliations et abonnements', exemple: 'Abonnements oubliés, box, énergie' },
  { id: 'papiers', titre: 'Papiers et démarches', exemple: 'Constituer un dossier, classer, remplir un formulaire en ligne' },
  { id: 'occasion', titre: 'Vente d’occasion', exemple: 'Photos, annonce, réponses aux acheteurs' },
  { id: 'annonces', titre: 'Chercher une annonce', exemple: 'Logement, objet, véhicule : une sélection, vous contactez vous-même' },
] as const;

/** Activités interdites sur Flemme, et activités réservées aux professionnels (phase ultérieure). À relire par le juriste. */
export const ACTIVITES_INTERDITES = [
  'Tout ce qui est illégal ou frauduleux : faux documents, contrefaçon, produits interdits, faux avis, faux comptes, piratage.',
  'Passer un examen, un test ou un entretien à la place de quelqu’un, ou rédiger un travail noté à la place d’un étudiant.',
  'Demander, recevoir ou utiliser les identifiants, mots de passe ou codes d’un autre membre, se connecter à ses comptes ou imiter sa signature. Agir en son nom avec un mandat écrit dans l’accord reste possible.',
  'Services sexuels ou de rencontre, et toute mission qui implique directement des mineurs.',
  'Prêts d’argent, change, cryptomonnaies, collectes de fonds, paris.',
  'Manipuler des produits dangereux, travailler en hauteur, livrer de l’alcool, du tabac ou des médicaments.',
] as const;
export const ACTIVITES_RESERVEES_PROS = [
  'Droit : conseil juridique, rédaction d’actes, représentation.',
  'Comptabilité et conseil fiscal.',
  'Assurance, crédit et placements (intermédiation).',
  'Immobilier : contacter le bailleur ou le vendeur à votre place, organiser les visites, négocier, monter le dossier, être payé par une agence ou au succès.',
  'Vente de voyages et de séjours.',
  'Santé et soins.',
  'Travaux réglementés : électricité, gaz, toiture, gros œuvre.',
  'Transport de personnes contre paiement.',
  'Garde d’enfants et aide aux personnes âgées ou dépendantes.',
  'Sécurité, gardiennage, et autres métiers à diplôme (coiffure, traduction assermentée, diagnostics immobiliers).',
] as const;

/** Assistance humaine sur l'accord (décision de Ben du 26/11/2026, arbitrages A-04 et A-07) : chaque accord est relu
 *  par une personne de l'équipe, sans frais ; l'accord accompagné est une option payante dont le prix reste à fixer
 *  (9,90 € ou 14,90 €) : `prix: null` tant qu'il n'est pas décidé. Prix en centimes. */
export const ASSISTANCE_ACCORD: readonly { id: string; nom: string; prix: number | null; detail: string }[] = [
  { id: 'relecture', nom: 'Relecture par l’équipe', prix: 0, detail: 'Chaque accord est relu par une personne de l’équipe avant la signature, quel que soit son montant.' },
  { id: 'accompagne', nom: 'Accord accompagné', prix: null, detail: 'Sur demande : 15 à 20 minutes d’échange avec vous deux pour construire l’accord, sous 72 h ouvrées. Option payante, prix affiché avant de la demander.' },
];
export const ASSISTANCE_LIMITE = 'Il s’agit d’aide administrative : vérifier que l’accord est complet, clair et cohérent. Ce n’est jamais un conseil juridique.';
