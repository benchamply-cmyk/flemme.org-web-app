# Flemme Pro : étude de mise en œuvre (3 déc. 2026)

Statut : **proposition**, sauf mention « validé ». Sources : décisions de Ben du 03/12/2026 (fil « Rendre le business model Flemme rentable »), prévisionnel STRAT.02 v2 (onglets Hypothèses v2 et Recommandations v2), code de `preprod` au 03/12/2026.

| Point | Statut |
| --- | --- |
| Lancer Flemme Pro dès les paiements réels (juin 2027, scénario central) | Validé par Ben le 03/12/2026 |
| Lever le gel des abonnements du 18/11 pour Flemme Pro | Conséquence de la décision ci-dessus |
| Abonnement à 39 € HT par mois au lieu de 29 €, avec les 8 avantages (dont frais de 10 % au plus) | Validé par Ben le 03/12/2026 |
| 390 € HT par an, aucun essai | Proposé |

## 1. L'offre proposée

**39 € HT par mois, ou 390 € HT par an (deux mois offerts).** Réservée aux professionnels (SIREN), sans engagement pour la formule mensuelle.

| # | Avantage | Pourquoi | Coût pour Flemme |
| --- | --- | --- | --- |
| 1 | Frais de plateforme à 10 % au plus (2,50 € minimum), au lieu du barème 15 / 10 / 8 / 6 % | Promesse simple, lisible par un comptable | Environ 1,50 € de moins sur une mission de 34 € ; nul au-delà de 175 € (le barème descend sous 10 %, on garde le plus bas des deux) |
| 2 | Une facture mensuelle unique avec TVA (abonnement et frais) et un export comptable | C'est le vrai besoin d'une TPE : une pièce par mois, pas une par mission | Stripe Billing (facturation incluse ou presque) |
| 3 | Brigadiers favoris : reconfier une mission au même Brigadier | Fidélise le client et le Brigadier, augmente le volume | Développement seulement |
| 4 | Missions récurrentes (relances, résiliations, papiers chaque mois) | Le levier de volume n° 2 du prévisionnel, appliqué au B2B | Développement seulement |
| 5 | Un accord accompagné offert par mois (valeur 9,90 €) | Valeur perçue forte, usage réel faible | 3 € s'il est utilisé |
| 6 | Une option « urgent, sous 24 h » offerte par mois | Les TPE ont des urgences ; elles goûtent l'option et la rachètent | 2,50 € (part Flemme du prix de 5 €) s'il est utilisé |
| 7 | Support prioritaire, réponse sous 4 h ouvrées | Attendu en B2B | Temps de l'équipe |
| 8 | Badge Pro sur les demandes | Les Brigadiers choisissent les clients fiables : les demandes Pro sont prises plus vite | Aucun |

Les inclus (5 et 6) ne se cumulent pas d'un mois sur l'autre.

### Rentabilité de 39 € par rapport à 29 €

- **+10 € HT par client et par mois.** Les inclus coûtent au plus 5,50 € s'ils sont tous utilisés, environ 2 à 3 € avec un usage réaliste. **Gain net estimé : +7 € par client et par mois**, soit environ +250 € par mois avec les 36 clients du scénario central (estimation, non modélisée).
- Un client type (120 € confiés par mois, scénario central) rapporte **39 € + 12 € de frais = 51 € HT par mois**, contre 41 € à 29 €.
- L'économie de frais seule ne paie l'abonnement qu'à partir de 26 missions par mois au panier de 34 € (`seuilRentabiliteClient`). **On vend donc la facture unique, la récurrence et le temps gagné, pas la remise.** C'est voulu : la remise reste modeste et la marge par mission est protégée.
- La formule annuelle encaisse 390 € d'avance et réduit l'attrition (hypothèse de 4 % par mois dans STRAT.02 v2).
- Risque : 39 € peut freiner la conversion. Mesurer dès les 10 premiers clients ; repli possible à 29 € sans les inclus 5 et 6.

## 2. Ce qui existe déjà

- Migration `20261118130000_flemme_v2_abonnements` : formules, abonnements, webhooks Stripe, portail client, écran Mon espace, page /premium. **Non appliquée en prod.**
- Fonctions Edge de paiement Stripe codées et testées (`supabase/functions`), **non déployées**. Stripe non branché.
- Barème des frais (`20261201120000`), crédits fondateurs, feature flags par environnement.

## 3. Tâches, dans l'ordre

### Lot 0 : socle (cette PR, brouillon, flag `pro.offre` éteint en prod)

- Modèle partagé `packages/shared/src/pro.ts` : prix, frais à 10 % au plus, avantages, bilan mensuel d'un client.
- Formule « Flemme Pro » en brouillon dans `abonnements.ts` (affichée « Bientôt » sur /premium, seulement si `pro.offre` est allumé).
- Migration `20261203120000_flemme_v2_flemme_pro` : formule en brouillon, réglages `pro_fee_bps` et `pro_fee_minimum`, règle de frais « pro » figée sur la flemme, refus de souscrire tant que le flag est éteint. Tests `supabase/tests/pro.test.mjs`.

### Lot 1 : prérequis communs avec les paiements réels (bloquants)

- SASU immatriculée, compte Stripe, Stripe Connect activé (Ben).
- Migrations v2 appliquées en prod, dans l'ordre du guide (Ben).
- Déploiement des fonctions Edge de paiement et des secrets Stripe (Ben, sur demande explicite).
- CGV : section B2B Flemme Pro (juriste).

### Lot 2 : facturation B2B (indispensable au lancement)

Lot 2a (PR `feature/flemme-pro-facturation`, brouillon, après le lot 0) :
- Profil entreprise dans Mon espace › Compte : raison sociale, SIREN (clé de Luhn), TVA intracommunautaire vérifiée contre le SIREN (et suggérée), adresse, e-mail de facturation. Souscrire Flemme Pro exige ce profil.
- Relevé mensuel des missions payées (prix, frais, règle de frais) et export CSV pour le comptable (« ; », virgule décimale, ouvert tel quel par Excel).
- Migration `20261203130000_flemme_v2_pro_facturation`, point d'entrée `public.flemme_pro`.

Lot 2b (avec les paiements réels, Stripe branché) :
- Vérification de l'existence du SIREN par l'API Sirene de l'INSEE (aujourd'hui : format et clé seulement).
- Stripe Billing : prix HT (`tax_behavior = exclusive`), Stripe Tax, numéro de TVA sur le client Stripe.
- Facture mensuelle unique : abonnement + frais des missions du mois en lignes de facture (invoice items).

### Lot 3 : avantages

- Brigadiers favoris et « reconfier à ce Brigadier » (demande adressée en priorité au favori).
- Missions récurrentes : modèle de demande + republication programmée (tâche planifiée).
- Options « accord accompagné » et « urgent, sous 24 h » : à construire pour tous (n'existent pas encore), avec un compteur d'inclus mensuel pour Pro.
- Badge Pro sur les demandes ; file d'aide prioritaire dans /admin.

### Lot 4 : vente

- Page /pro avec simulateur (`bilanPro`), derrière `pro.offre`.
- Code partenaire pour les experts-comptables (levier n° 1 du prévisionnel : acquisition à coût quasi nul).
- Kit de vente pour l'associée (Audrey) : argumentaire, objections, essai.

### Lot 5 : pilotage

- Tableau /admin : clients Pro, MRR, attrition, volume confié par client, usage des inclus, coût d'acquisition.

## 4. Points à trancher par Ben

1. ~~Prix~~ : 39 € HT avec les 8 avantages, validé le 03/12/2026.
2. Formule annuelle à 390 € HT.
3. Frais Pro : 10 % au plus, 2,50 € minimum (aligné sur le minimum validé le 03/12/2026).
4. Essai : aucun (proposé), ou premier mois offert pour les clients apportés par un comptable partenaire.
5. Ordre des lots 2 à 4 avant juin 2027.
