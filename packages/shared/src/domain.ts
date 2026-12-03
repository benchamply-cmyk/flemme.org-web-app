import type { BudgetRange, Category, Deadline, Review, WorkMode } from './parcours.ts';
import { BUDGET_RANGES, CATEGORIES, DEADLINES, MODES } from './parcours.ts';
import type { Contract, MyReview, OfferReview } from './accord.ts';
import type { ModePaiement, StatutPaiement } from './monetisation.ts';
import type { Question } from './confiance.ts';
import { fraisBareme, tauxEffectifBps } from './bareme.ts';
import { liberationAutomatique, masquerCoordonnees } from './confiance.ts';

export type Actor = { id: string; name: string };
export type Offer = {
  id: string; brigadier: Actor; amount: number; slot: string; scope: string;
  status: 'pending' | 'accepted' | 'declined' | 'not_selected';
  messages: { actor: Actor; text: string; at: string }[];
  // Lot 3 (migration 20261104140000_flemme_v2_accord) : résultat promis et validation par l’équipe. Absent = validée.
  result?: string | null; review?: OfferReview; reviewNote?: string | null;
};
export type Task = {
  id: string; owner: Actor; title: string; details: string; place: string;
  budget: number | null; status: 'open' | 'assigned' | 'completed';
  createdAt: string; offers: Offer[]; acceptedOfferId?: string;
  agreement?: Agreement;
  history: { text: string; at: string }[];
  reports: { actor: Actor; text: string; at: string }[];
  paymentDeclared?: boolean; paymentConfirmed?: boolean;
  // Parcours complet (migration 20261104120000_flemme_v2_parcours) : absents des flemmes créées avant.
  category?: Category | null; deadline?: Deadline | null; deadlineNote?: string | null;
  budgetRange?: BudgetRange | null; mode?: WorkMode | null;
  /** Adresse précise : seulement pour le déposant et le membre retenu. */
  address?: string | null;
  /** Validation par l’équipe : seulement pour le déposant. Absent = publiée. */
  review?: Review; reviewNote?: string | null;
  // Rempli uniquement par le serveur : webhook Stripe (paiement en ligne) ou paiement simulé via Flemme (v2.0.0).
  payment?: { method: 'stripe' | 'simulation'; status: StatutPaiement; total: number; commission: number; payout: number; at: string;
    /** v2.0.0, Stripe : date du versement de la part du membre (après la fin de la mission). */
    transferredAt?: string | null };
  /** v2.0.0 : mode de règlement réglé côté serveur (flemme_v2.settings.payment_mode). Absent = « direct » (ancien parcours). */
  paymentMode?: ModePaiement;
  /** Accord écrit (lot 3) : seulement pour le déposant et le membre retenu ; null tant qu’il n’est pas commencé. */
  contract?: Contract | null;
  /** Avis que la personne connectée a laissé sur cette mission. */
  myReview?: MyReview | null;
  /** Démo locale uniquement : avis donnés sur la mission (le serveur les garde dans flemme_v2.reviews). */
  ratings?: { authorId: string; targetId: string; rating: number; text: string | null; at: string }[];
  /** Questions publiques sous la demande (migration 20261118140000) : absentes = aucune ou base pas encore migrée. */
  questions?: Question[];
  /** Livraison déclarée par le membre retenu : le déposant confirme, sinon libération automatique après le délai. */
  deliveredAt?: string | null;
};
// amount : forfait proposé par le membre. commission : part FLEMME. total : payé par le déposant.
// payout : reversé au membre. rateBps et model : règle appliquée, figée au moment de l'accord.
export type Agreement = Price & { slot: string; scope: string; brigadier: Actor };
export type Command = 'edit' | 'offer' | 'message' | 'accept' | 'decline' | 'complete' | 'declare_payment' | 'confirm_payment' | 'report'
  | 'apply' | 'apply_edit' | 'agreement_save' | 'agreement_submit' | 'agreement_sign' | 'review' | 'pay'
  | 'ask' | 'answer' | 'deliver';
export type Input = Record<string, unknown>;
/*
 * Commission FLEMME, configurable. Le modèle économique n'est pas encore tranché (roadmap V2) :
 * - 'ajout' : les frais s'ajoutent au forfait du Brigadier (modèle actuel, barème dégressif : voir FRAIS).
 *   Le déposant paie forfait + commission, le membre reçoit tout son forfait.
 * - 'prelevement' : la commission est prise sur le prix payé par le déposant.
 *   Exemple « 65 % reversés au membre » : { model: 'prelevement', rateBps: 3500 }.
 * rateBps est en points de base (1000 = 10 %). Le serveur garde sa propre copie de ce réglage
 * (table flemme_mobile_v1.settings) ; un test vérifie que les deux restent identiques.
 */
export type CommissionModel = 'ajout' | 'prelevement';
export type CommissionConfig = { model: CommissionModel; rateBps: number; bareme?: boolean };
/** Ancien réglage à taux fixe, identique à flemme_v2.settings.commission_bps (repli quand settings.fee_schedule = 'taux'). */
export const COMMISSION: CommissionConfig = { model: 'ajout', rateBps: 1000 };
/** Règle en vigueur (arbitrage A-01, 26/11/2026) : frais ajoutés selon le barème dégressif de bareme.ts.
 *  Le serveur applique le même calcul (flemme_v2.frais_bareme, migration 20261201120000). */
export const FRAIS: CommissionConfig = { model: 'ajout', rateBps: 1000, bareme: true };
/** rateBps : taux appliqué (taux effectif quand bareme est vrai). bareme : frais calculés selon le barème. */
export type Price = { amount: number; commission: number; total: number; payout: number; rateBps: number; model: CommissionModel; bareme?: boolean };
export function price(amount: number, config: CommissionConfig = FRAIS): Price {
  if (!Number.isSafeInteger(config.rateBps) || config.rateBps < 0 || config.rateBps > 10000) throw new Error('Taux de commission invalide.');
  if (config.bareme && config.model === 'ajout') {
    const fee = fraisBareme(amount);
    return { amount, commission: fee, total: amount + fee, payout: amount, rateBps: tauxEffectifBps(amount), model: 'ajout', bareme: true };
  }
  const fee = Math.round(amount * config.rateBps / 10000); // centimes entiers, arrondi au centime le plus proche
  return config.model === 'ajout'
    ? { amount, commission: fee, total: amount + fee, payout: amount, rateBps: config.rateBps, model: config.model }
    : { amount, commission: fee, total: amount, payout: amount - fee, rateBps: config.rateBps, model: config.model };
}
export const commission = (amount: number, config: CommissionConfig = FRAIS) => price(amount, config).commission;
const pourcent = (bps: number) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(bps / 100) + ' %';
/** « 10 % » pour un taux fixe ; pour le barème, « barème dégressif (…) » ou, sur un prix calculé, « barème, 12,5 % » (taux effectif). */
export const rateLabel = (config: Pick<CommissionConfig, 'rateBps' | 'bareme'> & { amount?: number } = FRAIS) => !config.bareme
  ? pourcent(config.rateBps)
  : config.amount != null ? `barème, ${pourcent(config.rateBps)}` : 'barème dégressif (15 % à 6 %, 2 € minimum)';
export function money(amount: number) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(amount / 100);
}
export function parseMoney(value: string, optional = false): number | null {
  const clean = value.trim().replace(',', '.');
  if (!clean && optional) return null;
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(clean)) throw new Error('Indiquez un montant en euros avec au plus deux décimales.');
  const [euros, cents = ''] = clean.split('.');
  const n = Number(euros) * 100 + Number(cents.padEnd(2, '0'));
  if (n < 1 || n > 1000000) throw new Error('Le montant doit être compris entre 0,01 € et 10 000 €.');
  return n;
}
export function text(value: unknown, max = 1000) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new Error(`Complétez ce champ (1 à ${max} caractères).`);
  return value.trim();
}
function optionalText(value: unknown, max = 1000) {
  return typeof value === 'string' && value.trim() ? text(value, max) : null;
}
function amount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > 1000000) throw new Error('Montant invalide.');
  return value;
}
function code<T extends string>(list: readonly { value: T }[], value: unknown, what: string): T | null {
  if (value == null || value === '') return null;
  const found = list.find(o => o.value === value);
  if (!found) throw new Error(what + ' invalide.');
  return found.value;
}
// Mêmes règles que flemme_v2.task_input (serveur). Les anciennes versions n’envoient que title, details, place, budget.
function taskData(data: Input) {
  const mode = code(MODES, data.mode, 'Lieu'), deadline = code(DEADLINES, data.deadline, 'Délai');
  const budget = data.budget == null ? null : amount(data.budget), budgetRange = code(BUDGET_RANGES, data.budgetRange, 'Fourchette');
  if (budget != null && budgetRange) throw new Error('Choisissez un budget libre ou une fourchette, pas les deux.');
  const note = typeof data.deadlineNote === 'string' && data.deadlineNote.trim() ? text(data.deadlineNote, 100) : null;
  if (deadline === 'autre' && !note) throw new Error('Précisez le délai approximatif.');
  const given = typeof data.place === 'string' && data.place.trim() ? text(data.place, 100) : null;
  if (mode !== 'distance' && !given) throw new Error('Indiquez une ville ou un secteur pour une tâche sur place.');
  const address = mode === 'sur_place' || mode === 'les_deux' ? (typeof data.address === 'string' && data.address.trim() ? text(data.address, 200) : null) : null;
  return { title: text(data.title, 100), details: text(data.details), place: given || 'À distance', budget, budgetRange,
    category: code(CATEGORIES, data.category, 'Catégorie'), deadline, deadlineNote: deadline === 'autre' ? note : null, mode, address };
}
export function createTask(id: string, actor: Actor, data: Input, at: string, paymentMode?: ModePaiement): Task {
  return { id, owner: actor, ...taskData(data), status: 'open', createdAt: at, ...(paymentMode ? { paymentMode } : {}),
    offers: [], reports: [], history: [{ text: 'Flemme publiée · sans expiration', at }] };
}
export function applyCommand(task: Task, actor: Actor, command: Command, data: Input, at: string, config: CommissionConfig = FRAIS): Task {
  const t: Task = JSON.parse(JSON.stringify(task));
  const owner = actor.id === t.owner.id;
  const chosen = t.offers.find(o => o.id === t.acceptedOfferId);
  const offer = t.offers.find(o => o.id === data.offerId);
  const event = (value: string) => t.history.push({ text: value, at });
  // v2.0.0 : paiement via Flemme obligatoire quand le serveur l’a activé (mode « simulation » ou « stripe »).
  const viaFlemme = t.paymentMode === 'simulation' || t.paymentMode === 'stripe';
  // Coordonnées masquées tant que l'accord n'est pas signé (questions publiques : toujours).
  const signed = t.contract?.status === 'signed';
  const masque = (value: string) => signed ? value : masquerCoordonnees(value);
  const optionalMasked = (value: unknown) => { const v = optionalText(value); return v == null ? null : masquerCoordonnees(v); };
  if (command === 'edit') {
    if (!owner || t.status !== 'open' || t.review === 'rejected' || t.offers.some(o => o.status === 'pending')) throw new Error('Cette demande ne peut plus être modifiée.');
    Object.assign(t, taskData(data), { reviewNote: null }); event('Demande modifiée');
  } else if (command === 'offer' || command === 'apply') {
    // Démo locale : pas d’équipe FLEMME, la candidature est validée d’office (comme moderation_offers = false).
    if (t.review && t.review !== 'published' && !owner) throw new Error('Flemme introuvable.');
    if (owner || t.status !== 'open') throw new Error('Cette flemme ne peut pas recevoir cette proposition.');
    if (t.offers.some(o => o.brigadier.id === actor.id && o.status === 'pending')) throw new Error('Vous avez déjà une proposition en attente.');
    t.offers.push({ id: text(data.id, 100), brigadier: actor, amount: amount(data.amount), slot: masquerCoordonnees(text(data.slot, 100)), scope: masquerCoordonnees(text(data.scope)), status: 'pending', messages: [],
      ...(command === 'apply' ? { result: optionalMasked(data.result), review: 'approved' as const, reviewNote: null } : {}) });
    event('Proposition reçue');
  } else if (command === 'apply_edit') {
    if (!offer || offer.brigadier.id !== actor.id) throw new Error('Proposition introuvable.');
    if (offer.status !== 'pending' || t.status !== 'open' || offer.review === 'rejected') throw new Error('Cette candidature ne peut plus être modifiée.');
    Object.assign(offer, { amount: amount(data.amount), slot: masquerCoordonnees(text(data.slot, 100)), scope: masquerCoordonnees(text(data.scope)), result: optionalMasked(data.result), review: 'approved', reviewNote: null });
    event('Candidature modifiée');
  } else if (command === 'agreement_save' || command === 'agreement_submit' || command === 'agreement_sign') {
    if (!owner && chosen?.brigadier.id !== actor.id) throw new Error('Accord inaccessible.');
    if (t.status !== 'assigned') throw new Error('L’accord se prépare une fois le Brigadier choisi, avant la fin de la tâche.');
    const c = t.contract;
    if (command === 'agreement_save') {
      if (c?.status === 'signed') throw new Error('Accord déjà signé par les deux parties.');
      // Contrat v0.3 (mêmes rubriques que CONTRACT_FIELDS et flemme_v2.agreement_terms).
      const terms = { template: '0.3' as const, scope: text(data.scope), deliverable: text(data.deliverable), quality: text(data.quality), deadline: text(data.deadline, 200),
        acceptance: text(data.acceptance), cancellation: text(data.cancellation), confidentiality: text(data.confidentiality),
        ...(optionalText(data.access) ? { access: optionalText(data.access)! } : {}), ...(optionalText(data.liability) ? { liability: optionalText(data.liability)! } : {}),
        ...(optionalText(data.intervention, 200) ? { intervention: optionalText(data.intervention, 200)! } : {}), ...(optionalText(data.mandate, 1500) ? { mandate: optionalText(data.mandate, 1500)! } : {}) };
      // v2.0.0 : le prix négocié peut changer dans l’accord. Il est recalculé avec le taux figé au choix de la proposition,
      // et toute nouvelle version efface les signatures (nouveau consentement des deux parties).
      const newAmount = data.amount == null ? null : amount(data.amount);
      if (newAmount != null && t.agreement && newAmount !== t.agreement.amount) {
        t.agreement = { ...t.agreement, ...price(newAmount, { model: t.agreement.model, rateBps: t.agreement.rateBps, bareme: t.agreement.bareme }) };
        if (chosen) chosen.amount = newAmount;
        event(`Prix convenu modifié dans l’accord : ${money(newAmount)}`);
      }
      t.contract = { terms, status: 'draft', reviewNote: null, ownerSignedAt: null, ownerSignature: null, brigadierSignedAt: null, brigadierSignature: null,
        updatedAt: at, updatedBy: actor, version: (c?.version ?? 0) + 1, feeDueAt: null };
      event(`Accord écrit modifié par ${actor.name} · version ${t.contract.version}`);
    } else if (command === 'agreement_submit') {
      if (!c || (c.status !== 'draft' && c.status !== 'changes_requested')) throw new Error('Aucun brouillon d’accord à soumettre.');
      c.status = 'approved'; c.updatedAt = at; c.updatedBy = actor; event('Accord prêt à signer');
    } else {
      if (!c || c.status !== 'approved') throw new Error('L’accord doit être validé avant d’être signé.');
      if (data.accept !== true) throw new Error('Cochez la case pour accepter l’accord.');
      const name = text(data.signature, 80);
      if (owner) { if (c.ownerSignedAt) throw new Error('Vous avez déjà signé.'); c.ownerSignedAt = at; c.ownerSignature = name; }
      else { if (c.brigadierSignedAt) throw new Error('Vous avez déjà signé.'); c.brigadierSignedAt = at; c.brigadierSignature = name; }
      event(`Accord signé par ${actor.name} (« ${name} »)`);
      if (c.ownerSignedAt && c.brigadierSignedAt) {
        // Décision D1 (18/11/2026) : la signature, ici la seconde, déclenche les frais de plateforme uniques.
        c.status = 'signed'; c.feeDueAt = at;
        if (t.agreement) event(`Frais de plateforme dus : ${money(t.agreement.commission)} (${rateLabel(t.agreement)} du prix convenu), à la charge du déposant`);
      }
    }
  } else if (command === 'review') {
    if (t.status !== 'completed' || !chosen || (!owner && chosen.brigadier.id !== actor.id)) throw new Error('Avis possible seulement après une mission terminée.');
    const rating = data.rating;
    if (typeof rating !== 'number' || ![1, 2, 3, 4, 5].includes(rating)) throw new Error('Note invalide (1 à 5).');
    t.ratings ||= [];
    if (t.ratings.some(r => r.authorId === actor.id)) throw new Error('Vous avez déjà donné votre avis sur cette mission.');
    const review = { rating, text: optionalText(data.text, 600) };
    t.ratings.push({ authorId: actor.id, targetId: owner ? chosen.brigadier.id : t.owner.id, ...review, at });
    event('Avis publié par ' + actor.name);
  } else if (command === 'message') {
    if (!offer || (!owner && offer.brigadier.id !== actor.id)) throw new Error('Discussion inaccessible.');
    offer.messages.push({ actor, text: masque(text(data.text)), at }); event('Message ajouté à une discussion');
  } else if (command === 'accept') {
    if (!owner || t.status !== 'open' || !offer || offer.status !== 'pending') throw new Error('Cette offre ne peut plus être acceptée.');
    t.status = 'assigned'; t.acceptedOfferId = offer.id;
    t.agreement = { ...price(offer.amount, config), slot: offer.slot, scope: offer.scope, brigadier: offer.brigadier };
    for (const o of t.offers) if (o.status === 'pending') o.status = o.id === offer.id ? 'accepted' : 'not_selected';
    event(config.bareme
      ? `Proposition choisie · frais de plateforme de ${money(t.agreement.commission)} (barème dégressif) dus seulement à la signature de l’accord`
      : `Proposition choisie · frais de plateforme de ${rateLabel(config)} dus seulement à la signature de l’accord`);
  } else if (command === 'decline') {
    if (!owner || t.status !== 'open' || !offer || offer.status !== 'pending') throw new Error('Proposition indisponible.');
    offer.status = 'declined'; event('Proposition déclinée · conservée dans l’historique');
  } else if (command === 'pay') {
    // v2.0.0, mode « simulation » : paiement via Flemme rejoué sans argent réel, ouvert après la double signature.
    if (!owner || t.paymentMode !== 'simulation') throw new Error(t.paymentMode === 'stripe' ? 'Cette mission se paie par carte via Stripe.' : 'Paiement indisponible.');
    if (t.status !== 'assigned' || t.contract?.status !== 'signed' || !t.agreement) throw new Error('Le paiement s’ouvre une fois l’accord signé par les deux parties.');
    if (t.payment?.status === 'paid') throw new Error('Cette mission est déjà payée.');
    const a = t.agreement;
    t.payment = { method: 'simulation', status: 'paid', total: a.total, commission: a.commission, payout: a.payout, at };
    event(`Paiement via Flemme enregistré · ${money(a.total)} dont ${money(a.commission)} de frais de plateforme · simulation, aucun argent réel`);
  } else if (command === 'ask') {
    // Question publique : tout membre qui voit la demande ouverte, sauf le déposant. Jamais de coordonnées.
    if (owner || t.status !== 'open' || (t.review && t.review !== 'published')) throw new Error('Questions fermées pour cette demande.');
    t.questions ||= [];
    if (t.questions.filter(q => q.author.id === actor.id && !q.answer).length >= 3) throw new Error('Vous avez déjà 3 questions sans réponse sur cette demande.');
    t.questions.push({ id: text(data.id, 100), author: actor, text: masquerCoordonnees(text(data.text, 600)), at, answer: null, answeredAt: null });
    event('Question publique posée');
  } else if (command === 'answer') {
    const q = t.questions?.find(v => v.id === data.questionId);
    if (!owner || !q) throw new Error('Question introuvable.');
    if (q.answer) throw new Error('Vous avez déjà répondu à cette question.');
    q.answer = masquerCoordonnees(text(data.text)); q.answeredAt = at; event('Réponse publique du déposant');
  } else if (command === 'deliver') {
    // Le membre retenu déclare la mission livrée : le déposant confirme, ou le paiement se libère après le délai.
    if (chosen?.brigadier.id !== actor.id || t.status !== 'assigned') throw new Error('Seul le Brigadier retenu peut déclarer la mission livrée.');
    if ((t.contract || viaFlemme) && !signed) throw new Error('L’accord doit être signé par les deux parties avant la livraison.');
    if (viaFlemme && t.payment?.status !== 'paid') throw new Error('La mission doit être payée via Flemme avant la livraison.');
    if (t.deliveredAt) throw new Error('Mission déjà déclarée livrée.');
    t.deliveredAt = at; event(`Mission déclarée livrée par ${actor.name} · le déposant a 7 jours pour confirmer ou signaler un désaccord`);
  } else if (command === 'complete') {
    const auto = !owner && chosen?.brigadier.id === actor.id && t.status === 'assigned' && liberationAutomatique(t, at);
    if ((!owner && !auto) || t.status !== 'assigned') throw new Error(chosen?.brigadier.id === actor.id
      ? 'Vous pourrez clôturer vous-même 7 jours après avoir déclaré la mission livrée, sauf désaccord signalé.' : 'Seul le déposant peut confirmer la fin.');
    if (t.contract && t.contract.status !== 'signed') throw new Error('L’accord doit être signé par les deux parties avant la fin de la tâche.');
    if (viaFlemme && t.contract?.status !== 'signed') throw new Error('L’accord doit être signé par les deux parties avant la fin de la tâche.');
    if (viaFlemme && t.payment?.status !== 'paid') throw new Error('La mission doit être payée via Flemme avant d’être déclarée terminée.');
    t.status = 'completed';
    event(auto ? 'Paiement libéré automatiquement · 7 jours sans réponse du déposant après la livraison'
      : viaFlemme ? 'Mission confirmée terminée par le déposant · paiement libéré pour le Brigadier' : 'Tâche déclarée terminée par le déposant');
  } else if (command === 'declare_payment') {
    if (viaFlemme) throw new Error('Cette mission se paie via Flemme.');
    if (!owner || t.status !== 'completed' || t.paymentDeclared) throw new Error('Déclaration impossible.');
    t.paymentDeclared = true; event('Paiement direct déclaré par le déposant · non vérifié');
  } else if (command === 'confirm_payment') {
    if (viaFlemme) throw new Error('Cette mission se paie via Flemme.');
    if (chosen?.brigadier.id !== actor.id || !t.paymentDeclared || t.paymentConfirmed) throw new Error('Confirmation impossible.');
    t.paymentConfirmed = true; event('Réception du paiement confirmée par le Brigadier · non vérifiée par une banque');
  } else if (command === 'report') {
    if (!owner && chosen?.brigadier.id !== actor.id) throw new Error('Signalement inaccessible.');
    t.reports.push({ actor, text: text(data.text), at }); event('Désaccord signalé · examen humain demandé');
  } else throw new Error('Action inconnue.');
  return t;
}
export function visibleTask(task: Task, actor: Actor): Task {
  const mine = task.ratings?.find(r => r.authorId === actor.id);
  const myReview = mine ? { rating: mine.rating, text: mine.text } : null;
  if (task.owner.id === actor.id) return { ...task, ratings: undefined, myReview };
  if (task.status !== 'open' && !task.offers.some(o => o.brigadier.id === actor.id)) throw new Error('Flemme inaccessible.');
  if (task.review && task.review !== 'published') throw new Error('Flemme inaccessible.');
  const participant = task.agreement?.brigadier.id === actor.id;
  return { ...task, offers: task.offers.filter(o => o.brigadier.id === actor.id),
    agreement: participant ? task.agreement : undefined, payment: participant ? task.payment : undefined, address: participant ? task.address : undefined,
    contract: participant ? task.contract : undefined, ratings: undefined, myReview: participant ? myReview : undefined,
    deliveredAt: participant ? task.deliveredAt : undefined,
    review: undefined, reviewNote: undefined,
    reports: task.reports.filter(r => participant || r.actor.id === actor.id) };
}
