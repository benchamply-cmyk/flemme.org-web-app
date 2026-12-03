# Options payantes et packs

État au 3 déc. 2026 : les trois options et leurs prix sont **validés par Ben** (3 déc.) ; les packs et les idées nouvelles restent **proposés**. Demande de Ben du 03/12/2026 (« Développer les options payantes »).
Chiffrage : STRAT.02 v2, onglet « Options payantes v2 » (étude v2.3 du 03/12/2026). Code : `packages/shared/src/options.ts`.

## Lot 1 (cette PR) : socle sans interface

Catalogue, calcul et récapitulatif, testés (`packages/shared/tests/options.test.ts`). Rien n'est visible ni payable, aucune migration.

| Option | Prix déposant | Part Brigadier | Jusqu'à quand | Règle clé |
|---|---|---|---|---|
| Urgent, sous 24 h | 5 € | 2,50 € | seconde signature | remboursée en entier si pas livrée 24 h après la signature ; 1 offerte par mois aux abonnés Flemme Pro (Flemme paie alors la part du Brigadier) |
| Mise en avant | 1,99 € | 0 | choix d'une proposition | en tête de Trouver et des alertes 48 h, signalée comme telle |
| Envoi recommandé géré | 1,50 € + affranchissement au prix coûtant (15 € au plus) | 0 | seconde signature | le déposant approuve le courrier ; prestataire LRE/LRAR à choisir |

Les frais du barème ne s'appliquent pas aux options. Pendant la bêta, elles se paient en crédits fondateurs.

Packs à prix fixe (prix du pack versé au Brigadier, frais du barème en plus, aucun identifiant d'autrui : mandat de l'accord v0.3, PR #148) :
déménagement administratif 79-119 € (conseillé 99 €), rentrée des papiers 59-89 €, ménage des abonnements 49-69 €, réclamation complète 45-65 €.

## Lot 2 (après validation de Ben)

1. Flag `options.payantes` (preprod tous, prod off) et ligne dans le Sheet « Référence feature flags ».
2. Migration additive : table `flemme_v2.task_options` (option, prix, part Brigadier, affranchissement, statut), fonction de choix réservée au déposant, ajout du supplément au total débité en crédits à la seconde signature, versement de la part du Brigadier à la validation, remboursement de l'urgence hors délai.
3. Interface : cases dans le formulaire « Déléguer » et avant la signature, badge « Urgent » et « Mise en avant » dans Trouver, lignes du récapitulatif.
4. Packs : demandes modèles à prix fixe (flag `options.packs`), après la fusion de la PR #148.

## Idées nouvelles (« Autre ? »), proposées le 03/12/2026, non chiffrées dans STRAT.02

- **Dossier de preuve** (0,99 €, 100 % Flemme) : un PDF horodaté avec l'accord signé, les messages, les livrables et le reçu. Utile en cas de litige, pour un assureur ou les impôts. Entièrement automatique.
- **Demande privée** (1,49 €, 100 % Flemme) : la demande n'apparaît pas dans Trouver ; elle est envoyée à 3 Brigadiers vérifiés et bien notés. Pour les papiers sensibles et les familles.
- **Suivi jusqu'au résultat** (2,90 €, moitié au Brigadier) : après la livraison, le Brigadier relance l'organisme pendant 30 jours jusqu'à la réponse (remboursement versé, résiliation confirmée). Complète « Récupérer de l'argent » et « Résiliations ».
- **Mission reprogrammée** (0,99 €) : la même demande republiée à une date choisie (résiliation avant l'échéance annuelle, relance trimestrielle), proposée d'abord au même Brigadier. Version particulier des missions récurrentes de Flemme Pro.
- **Pack « Arrivée d'un bébé »** (59-89 €) : préparation des dossiers CAF, mutuelle, employeur et mode de garde ; le parent valide et envoie lui-même (aucun identifiant).
