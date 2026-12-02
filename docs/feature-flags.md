# Feature flags FLEMME

Proposition validée par Ben le 16/11/2026 (première version sur l'ancienne branche beta, PR #81), reprise depuis preprod le 17/11/2026 dans le nouveau modèle Git (`docs/organisation-git.md`).

## Référence et v2.5.0 (30/11/2026)

**Référence** (décision de Ben du 30/11/2026) : Google Sheet « FLEMME — Référence feature flags (v2.5.0, 30/11/2026) », onglet le plus récent (« 02/12/2026 (en vigueur) » : colonne bêta retirée), à la racine du Drive REPO DRIVE FLEMME.ORG (https://docs.google.com/spreadsheets/d/1gSNmXGeK33Zi7FBxwmbsNSEAtCEfJxu7XTsDf6NnyHs). Une ligne par page ou fonction : flag, valeur preprod / prod, décision de Ben. Les défauts de `packages/shared/src/flags.ts` en sont la copie : changer l'un, c'est changer l'autre, dans la même PR. L'environnement « bêta » (branche, site et colonne) est retiré depuis le 02/12/2026 (décision de Ben) : les testeurs passent par la preprod ou par l'état « testeurs ».

- **Pages** (`page.*`) : accueil, concept, déléguer, résoudre, services, premium, FAQ, contact, aperçu, CGU, CGV, page d'attente, Je patiente, configurateur. Éteinte (« off »), une page renvoie vers l'accueil, ou vers la page d'attente si l'accueil est éteint : renvoi 302 à chaque requête par la fonction de bord Netlify `apps/web/netlify/edge-functions/flags-pages` (logique dans `src/flags/bord.ts`), qui lit la base de l'environnement, et renvoi immédiat dans le navigateur (`src/flags/runtime.ts`). Les liens vers une page inactive sont masqués. En production verrouillée (`FLEMME_MODE_BIENTOT=1`), la liste blanche de `mode-bientot.mjs` reste la seule règle. « Testeurs » laisse la page servie et masque ses liens aux autres.
- **Sections de la page d'attente** (`attente.demo`, `attente.jeux`, `attente.inscription`, `attente.faq`) : attribut `data-flag` sur les sections de `public/bientot`, masquées avec leurs liens par un style que la fonction de bord ajoute à la page d'attente et à Je patiente (à la racine en production verrouillée).
- **Mon espace** : `espace.trouver`, `espace.recherches`, `espace.messages`, `espace.accord`, `paiement.checkout`, `espace.dictee`, `espace.pieces`, `espace.signalement` s'ajoutent aux flags existants ; éteints, l'onglet ou le bouton disparaît, l'écran affiche « bientôt disponible ».
- **Sans flag** : mentions légales, confidentialité (obligations légales), admin (protégé par le rôle), suppression du compte (RGPD).
- **Retirés** : `modele.version` (modèle ouvert figé ; les blocs `data-modele="hybride"`, dont le catalogue de la page Services, restent dans le code mais masqués), `design.theme` (clair) et `navigation.style` (burger) avec les variantes nuit, papier, visible et compacte du configurateur /beta (dans l'historique git), `catalogue.services` (remplacé par `page.services`). Une ligne restée en base pour ces clés est ignorée.
- **Bascule sans redéploiement** (demande de Ben du 01/12/2026) : /admin › Fonctionnalités agit tout de suite dans le navigateur, et côté serveur en 30 secondes au plus (cache de la fonction de bord ; 5 secondes si la base n'a pas répondu). Plus besoin de relancer un déploiement Netlify.
- **Fonction de bord** : déclarée dans son propre fichier (`export const config`, adresses des pages du registre), sans réglage Netlify. Au build Netlify, `scripts/flags-pages.mjs` écrit `flags-pages/cible.ts` : environnement (BRANCH, CONTEXT), `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (clé publiable, déjà publique dans le site ; le script refuse une clé secrète) et le verrou `FLEMME_MODE_BIENTOT`. Supabase injoignable : défauts du registre. Erreur de la fonction : page servie telle quelle (`onError: bypass`), le navigateur applique quand même les flags. Ajouter une page à `PAGES_FLAG` = ajouter son adresse à `config.path` (un test le vérifie).

## Principe

- **Registre** : `packages/shared/src/flags.ts`. Liste officielle des flags (clé `domaine.fonction`, libellé, type, valeur par défaut par environnement). Ajouter un flag = une ligne, dans une PR.
- **Interrupteur** : table `flemme_v2.feature_flags` (migration `20261116120000_flemme_v2_feature_flags.sql`), une ligne par flag et par environnement (`preprod`, `prod`, `local` ; la base accepte encore `beta`, dont les lignes ne sont plus lues depuis le 02/12/2026). États : `off`, `testeurs`, `tous`. Réglage dans /admin, onglet « Fonctionnalités », effet immédiat sans déploiement, chaque bascule inscrite au journal admin.
- **Repli** : clé absente de la table ou Supabase injoignable = valeur par défaut du registre.
- **Testeurs** : « testeurs » = visible seulement avec l'accès bêta vérifié par le serveur (`beta-auth`).
- Un flag masque ou montre de l'interface, il ne donne aucun droit. La base refuse en plus une nouvelle demande (`formulaires.deleguer`) ou une candidature (`formulaires.resoudre`) quand le flag est `off` dans l'environnement serveur (`flemme_v2.settings.flag_environment`, `prod` par défaut, réglable dans l'onglet). L'état `testeurs` n'est pas vérifié côté base.

## Modèle affiché : `modele.version` (retiré le 30/11/2026, historique)

Flag « variante » ajouté le 17/11/2026 (décision de Ben : garder le modèle hybride en preprod derrière un flag).

- Valeurs : `hybride` (catalogue à prix fixes, formules de « Déléguer », section Devenir Brigadier) et `ouvert` (mise en relation ouverte, future v2.0.0).
- Défaut sans réglage : `ouvert` partout (local, beta, preprod et aperçus de PR, prod) depuis le 18/11/2026, choix de Ben ; avant, `hybride` hors prod. Un réglage enregistré dans /admin reste prioritaire sur ce défaut.
- Un bloc propre à un modèle porte `data-modele="hybride"` ou `data-modele="ouvert"` ; il est masqué dans l'autre modèle (`apps/web/src/flags/flags.css`, attribut `data-modele` posé sur `<html>`).
- Blocs marqués `hybride` : accueil `#modele`, `#services` et la garantie « Un prix fixe » ; liens Services de l'en-tête et du pied ; `/deleguer#formules` ; `/resoudre#devenir-brigadier`.
- Limite : les textes qui parlent de prix fixe ailleurs (titres, descriptions, page `/services`) ne sont pas encore séparés. La v2.0.0 (modèle ouvert) les réécrira derrière ce flag.

## Confiance : `espace.confiance`

Flag de lancement ajouté le 18/11/2026 : questions publiques sous les demandes, bouton « J’ai terminé la mission » du membre retenu et clôture par le membre 7 jours après la livraison. Allumé en local (démo), éteint en beta, preprod et prod. À allumer dans /admin une fois la migration `20261118140000_flemme_v2_confiance.sql` appliquée sur la base de l’environnement. Le masquage des coordonnées (côté serveur dès la migration) et les repères du profil public ne dépendent pas du flag.

## Lecture

- Environnement fixé au build (`vite.config.ts`, `__FLEMME_ENV__`) : `BRANCH` Netlify `prod` ou `preprod` (toute autre branche, `beta` comprise depuis le 02/12/2026, lit `preprod`) ; un aperçu de PR lit `preprod` ; le poste local lit `local`.
- `apps/web/src/flags/runtime.ts` : chargé sur toutes les pages via `beta/runtime.ts`. Un élément `data-flag="cle"` est masqué quand le flag est éteint ; `data-flag-off="cle"` est montré seulement dans ce cas. Quelques liens existants sont rattachés sans toucher au HTML (Premium, aide, `#services`, Résoudre).
- App React : `useFlag('cle')` et `<BientotDisponible/>` (`apps/web/src/flags/useFlag.tsx`).
- Variantes `design.theme` et `navigation.style` : appliquées à tous ; le configurateur /beta d'un testeur reste prioritaire.
- App mobile : non branchée (gelée), le module partagé est prêt.

## Git

Branche courte depuis `preprod`, code derrière un flag `off` par défaut en prod, PR, fusion par Ben en merge commit, puis bascule dans /admin. Une fois un flag de lancement stable (deux semaines à « tous »), une PR retire le flag et l'ancien code.

## Mise en service

1. Appliquer la migration `20261116120000_flemme_v2_feature_flags.sql` sur `flemme-preprod`, puis sur la production avant la promotion qui contient cette PR (action de Ben). Sans la migration, le site applique les valeurs par défaut du registre.
2. Sur `flemme-preprod`, régler l'environnement serveur sur `preprod` dans /admin, onglet « Fonctionnalités ».
3. Vérifier dans /admin, onglet « Fonctionnalités », puis l'environnement serveur.

## Flag `espace.refonte` (v2.1.0)

Ajouté le 18/11/2026 pour la refonte de Mon espace (barre d’onglets, accueil « À faire maintenant », frise, comparaison des offres, messagerie, alertes, profil et réglages). Allumé en local, beta et preprod, éteint en prod : la promotion de la v2.1.0 n’affiche le nouveau Mon espace en production que si Ben l’allume dans /admin › Fonctionnalités. Éteint, l’ancien Mon espace reste en place. Code : `apps/web/src/ecrans/Espace.tsx`, logique partagée `packages/shared/src/espace.ts`.

Le 27/11/2026 (mode pré-bêta, choix de Ben), le défaut passe à « tous » en prod aussi : le nouveau Mon espace est celui qu’on ouvre en production depuis /bientot.

## Flag `espace.pre_beta` (27/11/2026)

Ajouté le 27/11/2026, quand Ben a choisi le mode pré-bêta pour Mon espace en production : jusqu’à la bêta de janvier 2027, rien n’est public. Défaut : « tous » en prod, « off » en local, beta et preprod (le parcours complet reste testable en preprod ; on peut y allumer le flag dans /admin pour voir la prod).

- Écran (allumé) : bandeau « Bêta en janvier 2027 », « Enregistrer pour la bêta » remplace « Envoyer ma demande » (la demande est gardée en brouillon sur le compte, `flemme_v2.drafts`), l’onglet Trouver n’affiche plus de liste mais les filtres et les alertes, « Prêtes pour la bêta » dans Demandes.
- Base : la migration `20261127120000_flemme_v2_pre_beta.sql` complète `flemme_v2.flag_guard`. Quand la ligne `espace.pre_beta` de l’environnement serveur vaut « tous », la base refuse `create`, `apply`, `apply_edit`, `ask`, `agreement_save`, `agreement_submit`, `agreement_sign` et `pay` aux membres (pas à l’équipe). Sans ligne, la base ne bloque rien : **à la promotion, Ben règle le flag sur « Tout le monde » en prod dans /admin**, pour que la base suive l’écran.
- Ouvrir la bêta : /admin › Fonctionnalités › « Mode pré-bêta » → Éteint en prod. Retrait du flag prévu après la bêta (31/01/2027).

## Flag `compte.creation` (29/11/2026)

Demande de Ben du 29/11/2026 : pas de création de compte en production tant que les CGU définitives (infos réelles de la SASU) ne sont pas publiées. Défaut : éteint en prod, « tous » ailleurs. Éteint, Mon espace n’affiche plus « Créer un compte » / « Créer mon compte bêta » ; la connexion reste. Un flag masque l’interface sans rien interdire : pour refuser aussi les inscriptions côté serveur, Ben coupe « Allow new users to sign up » dans Supabase prod (Authentication › Sign In / Providers). En production, le mode /bientot (`FLEMME_MODE_BIENTOT=1`) ne sert de toute façon pas l’espace connecté.

## Flag `espace.credits` (01/12/2026)

Crédits fondateurs réels (recommandation n° 4 de la v2.5.0, migration `20261201140000_flemme_v2_credits_fondateurs.sql`). L’écran (carte « Mes crédits fondateurs » de l’écran Compte, bouton « Payer avec mes crédits fondateurs », recharge dans /admin › Utilisateurs) suit le flag. La base, elle, n’applique les crédits que sur une **ligne explicite « Tout le monde »** pour l’environnement serveur, comme `espace.pre_beta` : 50 crédits offerts une fois par compte confirmé, total (prix + frais du barème) débité au paiement simulé de la seconde signature, prix versé au Brigadier à la fin de la mission, frais détruits, remboursement si le paiement passe à « refunded ». Sans cette ligne, le paiement simulé reste gratuit et l’écran masque le solde. Ne concerne que `payment_mode = 'simulation'` (jamais Stripe).
## Flag `notifications.email` (01/12/2026)

E-mails aux membres (recommandation n° 5 de la v2.5.0, migration `20261201150000_flemme_v2_notifications.sql`). La base écrit une notification (table `flemme_v2.notifications`, une seule par clé) à chaque étape : proposition reçue (déposant), proposition retenue (Brigadier), accord prêt à signer et accord signé (les deux), à votre tour de signer, mission livrée (déposant), mission validée (Brigadier), et alerte de recherche (au plus un e-mail par recherche et par 24 h ; correspondance sur la catégorie, le lieu de travail, la ville et les mots). Elle l’envoie à `/api/alerte` avec les secrets Vault des alertes de l’équipe (`flemme_alerte_url`, `flemme_alerte_secret`) ; la fonction Netlify écrit au membre via Resend (`RESEND_API_KEY`, expéditeur `NOTIF_FROM` facultatif, sinon `ALERTE_FROM`). Comme `espace.pre_beta`, rien n’est écrit sans **ligne explicite « Tout le monde »** pour l’environnement serveur. Sans Vault ou Resend configurés, l’erreur est notée sur la notification et l’action du membre n’est jamais bloquée.
