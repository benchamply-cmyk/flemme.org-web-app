// Copie générée par scripts/flags-pages.mjs, ne pas modifier : la source est packages/shared/src/flags.ts.
// Feature flags FLEMME : registre officiel des fonctionnalités activables (proposition validée par Ben, 16/11/2026).
// Ce fichier dit QUELS flags existent et leur valeur par défaut (repli si Supabase ne répond pas).
// L'interrupteur réel vit dans la table flemme_v2.feature_flags, réglé depuis /admin, onglet « Fonctionnalités ».
// Un flag masque ou montre de l'interface : il ne donne aucun droit. Les écritures sensibles sont revérifiées en base.

export type EtatFlag = 'off' | 'testeurs' | 'tous';
export type Environnement = 'local' | 'preprod' | 'prod';
export type TypeFlag = 'lancement' | 'coupe-circuit' | 'variante';
export type Domaine = 'Pages' | 'Pages légales' | 'Outils de l’équipe' | 'Page d’attente' | 'Mon espace' | 'Formulaires';

export type DefinitionFlag = {
  domaine: Domaine;
  libelle: string;
  description: string;
  type: TypeFlag;
  /** Valeur par défaut de l'état, par environnement. */
  defaut: Record<Environnement, EtatFlag>;
  /** Flags « variante » : valeurs permises, la première est celle appliquée par défaut. */
  valeurs?: readonly string[];
  /** Flags « variante » : valeur par défaut propre à un environnement (sinon la première de « valeurs »). */
  valeurDefaut?: Partial<Record<Environnement, string>>;
  creeLe: string;
  /** Flags de lancement : date à laquelle retirer le flag du code une fois la fonctionnalité stable. */
  retraitPrevu?: string;
};

export const ETATS: readonly EtatFlag[] = ['off', 'testeurs', 'tous'];
export const ENVIRONNEMENTS: readonly Environnement[] = ['local', 'preprod', 'prod'];
export const ETAT_LIBELLE: Record<EtatFlag, string> = { off: 'Éteint', testeurs: 'Testeurs', tous: 'Tout le monde' };

// Clé = domaine.fonction, en minuscules. Ajouter un flag = une ligne ici, dans une PR.
// Référence (décision de Ben du 30/11/2026, v2.5.0) : Google Sheet « FLEMME — Référence feature flags » du Drive REPO DRIVE FLEMME.ORG
// (id 1gSNmXGeK33Zi7FBxwmbsNSEAtCEfJxu7XTsDf6NnyHs). Les défauts preprod / prod ci-dessous en sont la copie ; changer l’un, c’est changer l’autre.
// Environnement « bêta » retiré le 02/12/2026 (décision de Ben : plus de branche, de site ni de colonne bêta ; les testeurs passent par la preprod
// ou par l’état « testeurs »). La base accepte encore la valeur 'beta' (migration 20261116120000, additive) : ses lignes sont ignorées.
// Retirés le 30/11/2026 (choix de Ben, « Pas de flag ») : modele.version (modèle ouvert figé), design.theme (clair), navigation.style (burger),
// et catalogue.services, remplacé par page.services.
const env = (preprod: EtatFlag, prod: EtatFlag): Record<Environnement, EtatFlag> => ({ local: 'tous', preprod, prod });
const page = (libelle: string, description: string, defaut: Record<Environnement, EtatFlag>, domaine: Domaine = 'Pages'): DefinitionFlag =>
  ({ domaine, libelle, type: 'coupe-circuit', defaut, creeLe: '2026-11-30', description });
const v250 = (domaine: Domaine, libelle: string, description: string, defaut: Record<Environnement, EtatFlag>): DefinitionFlag =>
  ({ domaine, libelle, type: 'coupe-circuit', defaut, creeLe: '2026-11-30', description });

export const FLAGS = {
  // ——— Pages (30/11/2026) : éteinte, la page renvoie vers l’accueil (règle Netlify écrite au build, et garde dans le navigateur). ———
  'page.attente': page('Page d’attente', 'La page d’attente (/bientot, à la racine en prod). Éteinte : /bientot renvoie vers l’accueil.', env('tous', 'tous')),
  'page.je_patiente': page('Je patiente', 'La salle d’attente et ses jeux (/bientot/je-patiente.html, /je-patiente en prod).', env('tous', 'tous')),
  'page.accueil': page('Accueil de la vitrine', 'L’accueil complet (/). Éteint : / renvoie vers la page d’attente.', env('tous', 'off')),
  'page.concept': page('Concept', 'Page /concept.', env('tous', 'off')),
  'page.deleguer': page('Déléguer', 'Page /deleguer (présentation ; le formulaire dépend de formulaires.deleguer).', env('tous', 'off')),
  'page.resoudre': page('Résoudre', 'Page /resoudre (présentation ; le parcours dépend de formulaires.resoudre).', env('tous', 'off')),
  'page.services': page('Services', 'Page /services et section « Nos services » de l’accueil, avec leurs liens (remplace catalogue.services).', env('tous', 'off')),
  'page.premium': page('Premium', 'Page /premium (gelée jusqu’à 10 clients payants, A-03). Les liens de Mon espace dépendent de espace.premium.', env('tous', 'off')),
  'page.faq': page('FAQ', 'Page /faq (la page d’attente a sa propre FAQ : attente.faq).', env('tous', 'off')),
  'page.contact': page('Contact', 'Page /contact.', env('tous', 'off')),
  'page.apercu': page('Aperçu', 'Page /apercu (démo interactive de l’interface).', env('tous', 'off')),
  'page.cgu': page('CGU', 'Page /cgu. À allumer en prod avec les CGU définitives (avec compte.creation).', env('tous', 'off'), 'Pages légales'),
  'page.cgv': page('CGV', 'Page /cgv. Sans objet tant que rien n’est payé.', env('tous', 'off'), 'Pages légales'),
  'page.configurateur': page('Configurateur bêta', 'Page /labo (configurateur des testeurs, ex-/beta ; l’accès reste vérifié par le serveur).', env('tous', 'tous'), 'Outils de l’équipe'),
  // ——— Sections de la page d’attente : éteinte, la section est retirée au build (redéployer après la bascule). ———
  'attente.demo': page('Démo « Essayer »', 'Section démo de la page d’attente (#demo).', env('tous', 'tous'), 'Page d’attente'),
  'attente.jeux': page('Jeux', 'Les six jeux de la page d’attente et de Je patiente (#je-patiente, #jeux et sections de jeux). Éteint en prod (demande de Ben du 01/12/2026).', env('tous', 'off'), 'Page d’attente'),
  'attente.inscription': page('Inscription membre fondateur', 'Carte et formulaire « Devenez membre fondateur » de Je patiente.', env('tous', 'tous'), 'Page d’attente'),
  'attente.faq': page('FAQ de la page d’attente', 'Questions fréquentes de la page d’attente (#faq).', env('tous', 'tous'), 'Page d’attente'),
  // ——— Mon espace ———
  'espace.mon_espace': { domaine: 'Mon espace', libelle: 'Mon espace', type: 'coupe-circuit', defaut: env('tous', 'off'), creeLe: '2026-11-16',
    description: 'Éteint : la connexion et Mon espace affichent « bientôt disponible ».' },
  // Création de compte (29/11/2026, demande de Ben) : éteinte en prod tant que les CGU définitives (infos réelles de la SASU)
  // ne sont pas publiées. Ce flag masque l’interface : pour refuser aussi les inscriptions, couper « Allow new users to sign up » dans Supabase prod.
  'compte.creation': { domaine: 'Mon espace', libelle: 'Création de compte', type: 'coupe-circuit', defaut: env('tous', 'off'), creeLe: '2026-11-29',
    description: 'Éteint : plus de bouton « Créer un compte » (seule la connexion reste). À allumer en prod avec les CGU définitives.' },
  'espace.refonte': { domaine: 'Mon espace', libelle: 'Nouveau Mon espace', type: 'lancement', defaut: env('tous', 'tous'), creeLe: '2026-11-18',
    description: 'Allumé : nouveau Mon espace (onglets, À faire, frise, offres comparées, messagerie, alertes). Éteint : ancien Mon espace.' },
  // Pré-bêta (27/11/2026) : rien n’est public. Revérifié en base par flemme_v2.flag_guard (migration 20261127120000) quand la ligne de
  // l’environnement serveur vaut « tous ». Allumé en prod (choix de Ben du 30/11/2026) : à éteindre pour ouvrir la bêta.
  // Éteint en preprod (choix de Ben du 01/12/2026) pour tester publier → proposer → signer de bout en bout.
  'espace.pre_beta': { domaine: 'Mon espace', libelle: 'Mode pré-bêta', type: 'lancement', defaut: env('off', 'tous'), creeLe: '2026-11-27', retraitPrevu: '2027-01-31',
    description: 'Allumé : demandes enregistrées pour la bêta sans être publiées, liste des demandes fermée, propositions et accords refusés par la base. Éteint : parcours complet.' },
  'espace.trouver': v250('Mon espace', 'Onglet Trouver', 'Éteint : l’onglet Trouver (liste des demandes, filtres et alertes) disparaît.', env('tous', 'off')),
  'espace.recherches': v250('Mon espace', 'Recherches enregistrées', 'Éteint : plus d’alertes de demandes (création, liste, signal sur l’accueil).', env('tous', 'off')),
  'espace.messages': v250('Mon espace', 'Messagerie', 'Éteint : l’onglet Messages disparaît.', env('tous', 'off')),
  // Confiance (v2.1.0) : demande la migration 20261118140000_flemme_v2_confiance.sql sur la base de l’environnement.
  'espace.confiance': { domaine: 'Mon espace', libelle: 'Questions publiques et livraison', type: 'lancement', defaut: env('tous', 'off'), creeLe: '2026-11-18', retraitPrevu: '2027-01-31',
    description: 'Allumé : questions publiques sous les demandes, bouton « mission livrée » et libération automatique après 7 jours. Éteint : masqués.' },
  'espace.accord': v250('Mon espace', 'Accord et signature', 'Éteint : plus de bouton pour rédiger, modifier ou signer l’accord.', env('tous', 'off')),
  'paiement.checkout': v250('Mon espace', 'Paiement', 'Éteint : plus de bouton « Payer » (carte ou simulation) ni de paiement en ligne.', env('tous', 'off')),
  // Crédits fondateurs (01/12/2026, demande de Ben, recommandation n° 4) : migration 20261201140000. Comme espace.pre_beta, la base
  // n’applique les crédits (bienvenue, débit, versement) que sur une ligne explicite « tous » de l’environnement serveur.
  'espace.credits': { domaine: 'Mon espace', libelle: 'Crédits fondateurs', type: 'lancement', defaut: env('tous', 'off'), creeLe: '2026-12-01', retraitPrevu: '2027-06-30',
    description: 'Allumé (ligne « Tout le monde ») : 50 crédits offerts, missions payées en crédits à la seconde signature, prix versé au Brigadier à la validation, solde dans Mon espace. Éteint : paiement simulé gratuit, solde masqué.' },
  // Abonnements : la base exige en plus une ligne « tous » ou « testeurs » et une formule « open » avec un prix Stripe.
  'abonnements.souscription': { domaine: 'Mon espace', libelle: 'Souscription aux abonnements', type: 'lancement', defaut: env('tous', 'off'), creeLe: '2026-11-18',
    description: 'Allumé : Mon espace propose les formules ouvertes et la page Premium affiche « S’abonner ». Éteint : « Bientôt ».' },
  // Flemme Pro (03/12/2026, demande de Ben ; lancement validé avec les paiements réels, prix et avantages proposés) :
  // migration 20261203120000. Comme abonnements.souscription, la base n’applique les frais Pro que sur une ligne
  // explicite « tous » ou « testeurs » de l’environnement serveur, et seulement pour un abonnement Flemme Pro vivant.
  'pro.offre': { domaine: 'Mon espace', libelle: 'Flemme Pro', type: 'lancement', defaut: env('tous', 'off'), creeLe: '2026-12-03', retraitPrevu: '2027-12-31',
    description: 'Allumé : la formule Flemme Pro (TPE) apparaît sur /premium et dans Mon espace, et la base applique 10 % de frais aux abonnés Pro. Éteint : formule masquée, frais au barème pour tous.' },
  'espace.premium': { domaine: 'Mon espace', libelle: 'Liens Premium', type: 'lancement', defaut: env('tous', 'off'), creeLe: '2026-11-16',
    description: 'Éteint : masque les liens vers la page Premium.' },
  'espace.aide': { domaine: 'Mon espace', libelle: 'Aide dans l’app', type: 'lancement', defaut: env('tous', 'off'), creeLe: '2026-11-16',
    description: 'Éteint : masque les accès à l’aide humaine dans l’app.' },
  'espace.dictee': v250('Mon espace', 'Dictée vocale', 'Éteint : plus de bouton de dictée dans le formulaire de demande.', env('tous', 'off')),
  'espace.pieces': v250('Mon espace', 'Pièces jointes', 'Éteint : plus de pièces jointes sur les demandes.', env('tous', 'off')),
  'espace.signalement': v250('Mon espace', 'Signalement', 'Éteint : plus de bouton « Signaler un désaccord ».', env('tous', 'off')),
  // E-mails aux membres (01/12/2026, demande de Ben, recommandation n° 5) : migration 20261201150000, envoi par /api/alerte (Resend).
  // Comme espace.pre_beta, la base n’écrit de notifications que sur une ligne explicite « tous » de l’environnement serveur.
  'notifications.email': { domaine: 'Mon espace', libelle: 'E-mails aux membres', type: 'lancement', defaut: env('tous', 'off'), creeLe: '2026-12-01',
    description: 'Allumé (ligne « Tout le monde ») : e-mail au membre à chaque étape (proposition reçue ou retenue, accord à signer ou signé, mission livrée ou validée) et pour ses alertes de recherche. Éteint : aucun e-mail aux membres (les alertes de l’équipe continuent).' },
  // ——— Formulaires ———
  'formulaires.deleguer': { domaine: 'Formulaires', libelle: 'Formulaire « Déléguer »', type: 'coupe-circuit', defaut: env('tous', 'tous'), creeLe: '2026-11-16',
    description: 'Éteint : le formulaire affiche « bientôt disponible » et la base refuse les nouvelles demandes.' },
  'formulaires.resoudre': { domaine: 'Formulaires', libelle: 'Parcours « Résoudre »', type: 'coupe-circuit', defaut: env('tous', 'tous'), creeLe: '2026-11-16',
    description: 'Éteint : masque « Résoudre une flemme » et la base refuse les candidatures.' },
  // Demandes modèles (01/12/2026, demande de Ben, recommandation n° 6) : interface seulement, la demande suit les contrôles habituels.
  'formulaires.modeles': { domaine: 'Formulaires', libelle: 'Demandes modèles', type: 'lancement', defaut: env('tous', 'off'), creeLe: '2026-12-01',
    description: 'Allumé : le formulaire « Déléguer » propose six demandes pré-remplies (argent, relances, résiliations, papiers, vente) avec un prix conseillé. Éteint : formulaire vide.' },
} as const satisfies Record<string, DefinitionFlag>;

export type CleFlag = keyof typeof FLAGS;

/** Pages rattachées à un flag « page.* » : adresse courte → flag (fichiers construits par Vite ou recopiés de public/bientot). */
export const PAGES_FLAG: Record<string, CleFlag> = {
  '/': 'page.accueil', '/index': 'page.accueil', '/concept': 'page.concept', '/deleguer': 'page.deleguer', '/resoudre': 'page.resoudre',
  '/services': 'page.services', '/premium': 'page.premium', '/faq': 'page.faq', '/contact': 'page.contact', '/apercu': 'page.apercu',
  '/cgu': 'page.cgu', '/cgv': 'page.cgv', '/labo': 'page.configurateur', '/beta': 'page.configurateur',
  '/bientot': 'page.attente', '/bientot/': 'page.attente', '/bientot/index': 'page.attente', '/bientot/je-patiente': 'page.je_patiente',
};
/** Flag de la page à cette adresse (« .html » et « / » final ignorés), ou null si la page n’en a pas. */
export function flagDePage(chemin: string): CleFlag | null {
  const c = chemin.replace(/\.html$/, '').replace(/(.)\/$/, '$1') || '/';
  return PAGES_FLAG[c] ?? null;
}
/** Où envoyer le visiteur d’une page éteinte : l’accueil s’il est allumé, sinon la page d’attente, sinon rien. */
export function repliPage(etat: EtatFlags): string | null {
  if (etat['page.accueil'].actif) return '/';
  if (etat['page.attente'].actif) return '/bientot/';
  return null;
}
export const CLES = Object.keys(FLAGS) as CleFlag[];
export const estCle = (k: string): k is CleFlag => Object.hasOwn(FLAGS, k);

/** Ligne renvoyée par public.flemme_flags (une par flag réglé dans l'environnement). */
export type LigneFlag = { key: string; state: EtatFlag; value: string | null };
export type ValeurFlag = { etat: EtatFlag; actif: boolean; valeur: string | null; source: 'registre' | 'base' };
export type EtatFlags = Record<CleFlag, ValeurFlag>;

/** Environnement de build à partir des variables Netlify (BRANCH, CONTEXT). Une branche inconnue (aperçu de PR) lit preprod. */
export function environnementDepuis(branche = '', contexte = ''): Environnement {
  if (branche === 'prod' || branche === 'preprod') return branche;
  return contexte ? 'preprod' : 'local';
}

/** Un état vaut « actif » pour tous, pour les testeurs vérifiés, ou pour personne. */
export const estActif = (etat: EtatFlag, testeur: boolean) => etat === 'tous' || (etat === 'testeurs' && testeur);

/** Combine le registre et les lignes de la base. Une ligne inconnue ou invalide est ignorée : le défaut s'applique. */
export function resoudreFlags(env: Environnement, lignes: readonly LigneFlag[] | null, testeur: boolean): EtatFlags {
  const base = new Map((lignes || []).filter(l => estCle(l.key) && ETATS.includes(l.state)).map(l => [l.key, l]));
  return Object.fromEntries(CLES.map(cle => {
    const def: DefinitionFlag = FLAGS[cle], ligne = base.get(cle);
    const etat = ligne ? ligne.state : def.defaut[env];
    const parDefaut = def.valeurDefaut?.[env];
    const valeur = def.valeurs ? (ligne?.value && def.valeurs.includes(ligne.value) ? ligne.value
      : parDefaut && def.valeurs.includes(parDefaut) ? parDefaut : def.valeurs[0]) : null;
    return [cle, { etat, actif: estActif(etat, testeur), valeur, source: ligne ? 'base' : 'registre' }];
  })) as EtatFlags;
}

/** Lecture publique : ne demande aucune session. Renvoie null si Supabase est absent ou ne répond pas (repli sur le registre). */
export async function lireLignes(url: string, cle: string, env: Environnement, transport: typeof fetch = (i, o) => fetch(i, o)): Promise<LigneFlag[] | null> {
  if (!url || !cle) return null;
  try {
    const res = await transport(url.replace(/\/$/, '') + '/rest/v1/rpc/flemme_flags', {
      method: 'POST', headers: { apikey: cle, Authorization: 'Bearer ' + cle, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_environment: env }), signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data?.flags) ? data.flags as LigneFlag[] : null;
  } catch { return null; }
}
