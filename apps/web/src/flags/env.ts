// Environnement des feature flags, fixé au build par vite.config.ts (__FLEMME_ENV__) : la colonne lue dans flemme_v2.feature_flags.
import type { Environnement } from '../../../../packages/shared/src/flags.ts';
declare const __FLEMME_ENV__: Environnement;
export const ENV: Environnement = typeof __FLEMME_ENV__ === 'string' ? __FLEMME_ENV__ : 'local';
// Mode /bientot (FLEMME_MODE_BIENTOT=1 au build, production seulement, 28/11/2026) : seule la page /bientot est publique,
// et l’app n’y est pas servie (mode-bientot.mjs) ; si elle s’ouvrait quand même, ce serait en version bêta (/mon-espace-bientot).
declare const __FLEMME_BIENTOT__: boolean;
export const MODE_BIENTOT: boolean = typeof __FLEMME_BIENTOT__ === 'boolean' ? __FLEMME_BIENTOT__ : false;
