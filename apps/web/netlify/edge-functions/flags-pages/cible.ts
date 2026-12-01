// Réécrit au build Netlify par scripts/flags-pages.mjs (environnement du déploiement, adresse Supabase et clé publiable,
// déjà publiques dans le site). Valeurs du dépôt = poste local : défauts du registre, rien n’est lu en base.
// Aucun secret ici : seule la clé publiable (VITE_SUPABASE_PUBLISHABLE_KEY) est écrite.
export const CIBLE = { environnement: 'local', url: '', cle: '', modeBientot: false, commit: '' } as const;
