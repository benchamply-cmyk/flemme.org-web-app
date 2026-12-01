// Copie générée par scripts/flags-pages.mjs, ne pas modifier : la source est apps/web/src/flags/bord.ts.
// Flags de pages et de sections appliqués par la fonction de bord Netlify (netlify/edge-functions/flags-pages.ts),
// à chaque requête : une bascule dans /admin › Fonctionnalités s’applique sans redéploiement (demande de Ben du 01/12/2026, v2.5.0).
// Logique pure, sans dépendance à Netlify ni au navigateur : testée par tests/flags-bord.test.ts.
import { CLES, FLAGS, flagDePage, repliPage, resoudreFlags, type CleFlag, type Environnement, type EtatFlag, type EtatFlags, type LigneFlag } from './copie-flags.ts';

/** Liens masqués avec chaque section de la page d’attente. */
export const LIENS_SECTION: Partial<Record<CleFlag, string[]>> = {
  'attente.demo': ['a[href$="#essai"]', 'a[href$="#demo"]'],
  'attente.jeux': ['a[href$="#jeux"]'],
  'attente.inscription': ['a[href$="#inscription"]'],
  'attente.faq': ['a[href$="#faq"]'],
};

/** Adresses de la page d’attente et de Je patiente : sous /bientot/, ou à la racine en production verrouillée (mode-bientot.mjs). */
const ATTENTE = ['/bientot', '/bientot/index', '/bientot/je-patiente'];
const ATTENTE_RACINE = ['/', '/index', '/je-patiente'];

/** Chemin sans « .html » ni « / » final. */
export const normaliser = (chemin: string) => chemin.replace(/\.html$/, '').replace(/(.)\/$/, '$1') || '/';

/** Style qui masque les sections éteintes de la page d’attente et leurs liens, ou chaîne vide. */
export function styleSections(etat: EtatFlags): string {
  const sel = (Object.keys(LIENS_SECTION) as CleFlag[]).filter((k) => etat[k].etat === 'off').flatMap((k) => [`[data-flag="${k}"]`, ...(LIENS_SECTION[k] ?? [])]);
  return sel.length ? `<style data-flags-bord>${sel.join(',')}{display:none!important}</style>` : '';
}

export type Decision = { renvoi: string } | { style: string } | null;

/**
 * Que faire de cette adresse :
 * - page « page.* » éteinte (« off ») : renvoi vers l’accueil, ou vers la page d’attente si l’accueil est éteint (jamais vers
 *   elle-même) ; « testeurs » laisse la page servie, le navigateur masque ses liens. En production verrouillée
 *   (`modeBientot`), aucun renvoi : la liste blanche de mode-bientot.mjs reste la seule règle (sinon / → /bientot/ → / boucle).
 * - page d’attente ou Je patiente avec une section éteinte : style à ajouter dans la page.
 */
export function decider(chemin: string, etat: EtatFlags, modeBientot: boolean): Decision {
  const c = normaliser(chemin);
  if (!modeBientot) {
    const cle = flagDePage(c);
    if (cle && etat[cle].etat === 'off') {
      const vers = repliPage(etat);
      if (vers && flagDePage(vers) !== cle) return { renvoi: vers };
    }
  }
  if ((modeBientot ? ATTENTE_RACINE : ATTENTE).includes(c)) {
    const style = styleSections(etat);
    if (style) return { style };
  }
  return null;
}

/** Environnements dont la base de ce déploiement porte les réglages : la base preprod porte « beta » et « preprod », la base prod « prod ». */
export function environnementsLus(environnement: string): Environnement[] {
  return environnement === 'prod' ? ['prod'] : environnement === 'preprod' || environnement === 'beta' ? ['beta', 'preprod'] : [];
}

export type LigneReference = {
  cle: CleFlag; domaine: string; libelle: string; description: string; type: string;
  /** Valeur par défaut du registre (code), par environnement. */
  defaut: { beta: EtatFlag; preprod: EtatFlag; prod: EtatFlag };
  /** Réglage enregistré en base (/admin), ou null : le défaut du code s’applique. Absent : base non lue par ce déploiement. */
  base: Partial<Record<'beta' | 'preprod' | 'prod', EtatFlag | null>>;
  /** État appliqué (base, sinon code), pour les environnements lus. */
  effectif: Partial<Record<'beta' | 'preprod' | 'prod', EtatFlag>>;
};
export type Reference = { genereLe: string; environnement: string; commit: string; baseLue: Partial<Record<Environnement, boolean>>; flags: LigneReference[] };

/**
 * Référence des flags pour le Google Sheet de référence (lu par son script de synchronisation, docs/flags-sheet/) :
 * registre du code + réglages en base des environnements lus. `lectures` : lignes de public.flemme_flags par environnement
 * (null : base injoignable, le défaut du code est alors indiqué comme effectif).
 */
export function referenceFlags(lectures: Partial<Record<Environnement, readonly LigneFlag[] | null>>, environnement: string, commit: string, maintenant = new Date()): Reference {
  const envs = Object.keys(lectures) as Environnement[];
  const etats = Object.fromEntries(envs.map((e) => [e, resoudreFlags(e, lectures[e] ?? null, false)])) as Partial<Record<Environnement, EtatFlags>>;
  return {
    genereLe: maintenant.toISOString(), environnement, commit,
    baseLue: Object.fromEntries(envs.map((e) => [e, Array.isArray(lectures[e])])),
    flags: CLES.map((cle) => {
      const d = FLAGS[cle];
      const base: LigneReference['base'] = {}, effectif: LigneReference['effectif'] = {};
      for (const e of envs) {
        if (e === 'local') continue;
        const et = etats[e]![cle];
        base[e] = et.source === 'base' ? et.etat : null;
        effectif[e] = et.etat;
      }
      return { cle, domaine: d.domaine, libelle: d.libelle, description: d.description, type: d.type,
        defaut: { beta: d.defaut.beta, preprod: d.defaut.preprod, prod: d.defaut.prod }, base, effectif };
    }),
  };
}
