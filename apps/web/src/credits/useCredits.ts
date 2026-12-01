// Crédits fondateurs dans Mon espace (flag espace.credits) : solde lu une fois et partagé entre les écrans,
// relu après un paiement ou à la demande. Rien n'est lu en démonstration locale ni quand le flag est éteint.
import { useEffect, useSyncExternalStore } from 'react';
import { RemoteGateway, type CompteCredits } from '../../../../packages/shared/src/index.ts';
import { session } from '../session.ts';
import { useFlag } from '../flags/useFlag.tsx';

let compte: CompteCredits | null = null, enCours: Promise<void> | null = null;
const abonnes = new Set<() => void>();
const prevenir = () => abonnes.forEach(f => f());

/** Relit le solde (après un paiement, une validation, une recharge). */
export function relireCredits(): Promise<void> {
  const g = session.getState().gateway;
  if (!(g instanceof RemoteGateway)) return Promise.resolve();
  enCours ??= g.credits().then(c => { compte = c; }, () => { compte = null; }).finally(() => { enCours = null; prevenir(); });
  return enCours;
}

/** Compte de crédits à afficher, ou null (flag éteint, base qui ne les applique pas, démonstration, erreur). */
export function useCredits(): CompteCredits | null {
  const flag = useFlag('espace.credits').actif;
  const c = useSyncExternalStore(f => { abonnes.add(f); return () => abonnes.delete(f); }, () => compte);
  useEffect(() => { if (flag && !compte) void relireCredits(); }, [flag]);
  return flag && c?.actif ? c : null;
}
