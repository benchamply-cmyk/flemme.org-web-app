# Synchronisation du Google Sheet de référence des feature flags

Demande de Ben du 1er déc. 2026 : le classeur « Flags v2.5.0 — validation »
(https://docs.google.com/spreadsheets/d/1o3Nl8Sa-DHt3sDEX7iuHDZJGScjdbLd1PLVktVKMZl4) est la référence des feature flags,
mis à jour automatiquement à chaque changement dans /admin ou dans le code.

## Comment ça marche

1. Chaque déploiement Netlify publie `/api/flags-reference` (fonction de bord `apps/web/netlify/edge-functions/flags-reference`) :
   défauts du code par environnement, réglages /admin de sa base, état appliqué, commit déployé. Données publiques, aucun secret.
2. Le script `synchro.gs`, installé dans le classeur, lit chaque minute
   `https://preprod--flemmeorg.netlify.app/api/flags-reference` et `https://flemme.org/api/flags-reference`.
3. S’il y a un changement, il réécrit l’onglet « En vigueur (synchro auto) » et ajoute les différences à « Journal (synchro auto) ».
   L’onglet « Flags v2.5.0 » (votre validation) n’est jamais modifié : il est lu pour afficher les écarts.

Délais : une bascule dans /admin apparaît dans le classeur en une minute environ ; un changement du code, une minute après
la fin de son déploiement Netlify.

## Installation (une fois, par le propriétaire du classeur)

1. Ouvrir le classeur, menu Extensions › Apps Script.
2. Remplacer le contenu de `Code.gs` par celui de `synchro.gs`, puis enregistrer.
3. Choisir la fonction `installer` dans la liste, cliquer sur Exécuter et accepter les autorisations (lire et modifier ce
   classeur, se connecter à un service externe, exécuter des déclencheurs).
4. Recharger le classeur : le menu « Flags » apparaît, les deux onglets sont créés.

Pour arrêter : Apps Script › Déclencheurs, supprimer le déclencheur `synchroniser`.
Pour mettre le script à jour : recoller la nouvelle version de `synchro.gs` (le déclencheur reste en place).
