import { useEffect, useState } from 'react';
import { FLEMME_PRO, RemoteGateway, moisCourant, releveCsv, tvaDepuisSiren, sirenValide, verifierProfil } from '../../../../packages/shared/src/index.ts';
import type { ProfilFacturation } from '../../../../packages/shared/src/index.ts';
import { useFlag } from '../flags/useFlag.tsx';
import { session } from '../session.ts';
import { Action } from '../ui.tsx';

// Flemme Pro, lot 2 (03/12/2026) : entreprise de facturation et relevé mensuel exportable (CSV).
// Rien ne s'affiche tant que le flag « pro.offre » est éteint ; la base revérifie le flag, le SIREN et la TVA (migration 20261203130000).
const VIDE: ProfilFacturation = { raisonSociale: '', siren: '', tva: '', adresse: '', codePostal: '', ville: '', emailFacturation: '' };
const CHAMPS: [keyof ProfilFacturation, string][] = [['raisonSociale', 'Raison sociale'], ['siren', 'SIREN (9 chiffres)'], ['tva', 'N° de TVA intracommunautaire (facultatif)'],
  ['adresse', 'Adresse de facturation'], ['codePostal', 'Code postal'], ['ville', 'Ville'], ['emailFacturation', 'E-mail pour les factures (facultatif)']];

export function FacturationPro({ busy }: { busy: boolean }) {
  const flag = useFlag('pro.offre');
  const gateway = session.getState().gateway;
  const [etat, setEtat] = useState<{ estPro: boolean; profil: ProfilFacturation | null } | null>(null);
  const [form, setForm] = useState<ProfilFacturation>(VIDE);
  const [edition, setEdition] = useState(false);
  const [erreur, setErreur] = useState('');
  const [mois, setMois] = useState(moisCourant());
  useEffect(() => {
    if (!flag.actif || !(gateway instanceof RemoteGateway)) return;
    gateway.pro().then(r => { if (r.ouvert) { setEtat(r); setForm(r.profil ?? VIDE); } }, () => setEtat(null));
  }, [flag.actif, gateway]);
  if (!flag.actif || !(gateway instanceof RemoteGateway) || !etat) return null;
  const g = gateway;
  const enregistrer = () => {
    try { verifierProfil(form); } catch (e) { setErreur((e as Error).message); return; }
    setErreur('');
    session.execute(async () => { const r = await g.enregistrerProfilPro(form); setEtat({ ...etat, profil: r.profil }); setForm(r.profil); setEdition(false); });
  };
  const exporter = () => session.execute(async () => {
    const r = await g.releveMensuel(mois);
    const url = URL.createObjectURL(new Blob([releveCsv(r)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = `flemme-releve-${mois}.csv`; a.click(); URL.revokeObjectURL(url);
  });
  const siren = form.siren.replace(/\s/g, '');
  return <><h2 className="section-title">{FLEMME_PRO.nom} · mon entreprise</h2>
    {etat.profil && !edition ? <>
      <p className="note">{etat.profil.raisonSociale} · SIREN {etat.profil.siren}{etat.profil.tva ? ` · TVA ${etat.profil.tva}` : ''}<br/>{etat.profil.adresse}, {etat.profil.codePostal} {etat.profil.ville}</p>
      <Action secondary disabled={busy} onClick={() => setEdition(true)}>Modifier mon entreprise</Action>
    </> : <>
      <p className="note">Flemme Pro est réservé aux professionnels. Ces informations figurent sur vos factures.</p>
      {CHAMPS.map(([cle, libelle]) => <div className="field" key={cle}><label htmlFor={'pro-' + cle}>{libelle}</label>
        <input id={'pro-' + cle} value={form[cle]} disabled={busy} maxLength={cle === 'adresse' ? 200 : 120} onChange={e => setForm({ ...form, [cle]: e.target.value })} autoComplete="off"/></div>)}
      {sirenValide(siren) && !form.tva && <p className="note">Votre numéro de TVA est probablement {tvaDepuisSiren(siren)}.</p>}
      {erreur && <p className="note" role="alert">{erreur}</p>}
      <Action disabled={busy} onClick={enregistrer}>Enregistrer mon entreprise</Action>
      {etat.profil && <Action secondary disabled={busy} onClick={() => { setForm(etat.profil!); setEdition(false); setErreur(''); }}>Annuler</Action>}
    </>}
    {etat.profil && <><div className="field"><label htmlFor="pro-mois">Relevé du mois</label><input id="pro-mois" type="month" value={mois} disabled={busy} onChange={e => setMois(e.target.value)}/></div>
      <Action secondary disabled={busy || !/^\d{4}-\d{2}$/.test(mois)} onClick={exporter}>Télécharger le relevé pour mon comptable (CSV)</Action></>}</>;
}
