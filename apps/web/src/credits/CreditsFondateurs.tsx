// Carte « Mes crédits fondateurs » de l'écran Compte (flag espace.credits, migration 20261201140000).
import { CREDITS_TEXTES, MOTIF_CREDIT, credits, date, signeCredits } from '../../../../packages/shared/src/index.ts';
import { useEffect } from 'react';
import { relireCredits, useCredits } from './useCredits.ts';

export function CreditsFondateurs() {
  const c = useCredits();
  // Relu à chaque ouverture du compte : un versement ou une recharge a pu arriver depuis.
  useEffect(() => { void relireCredits(); }, []);
  if (!c) return null;
  return <section className="card credits-fondateurs" aria-labelledby="credits-titre">
    <h2 className="section-title" id="credits-titre">{CREDITS_TEXTES.titre}</h2>
    <p className="credits-solde"><span className="strong">{credits(c.solde)}</span> disponibles</p>
    <p className="note">{CREDITS_TEXTES.regle}</p>
    {c.mouvements.length > 0 && <details><summary>Historique ({c.mouvements.length})</summary>
      <ul className="credits-mouvements">{c.mouvements.map(m => <li key={m.id} className="row">
        <span>{MOTIF_CREDIT[m.motif]}{m.taskTitle ? ` · ${m.taskTitle}` : ''}<br/><span className="muted">{date(m.at)}{m.note && m.motif === 'recharge' ? ` · ${m.note}` : ''}</span></span>
        <span className={'strong ' + (m.montant < 0 ? 'credits-debit' : 'credits-credit')}>{signeCredits(m.montant)}</span></li>)}</ul></details>}
    <p className="muted">{CREDITS_TEXTES.recharge}</p>
  </section>;
}
