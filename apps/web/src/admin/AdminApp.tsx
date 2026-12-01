import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { money } from '../../../../packages/shared/src/domain.ts';
import { CONTRACT_FIELDS } from '../../../../packages/shared/src/accord.ts';
import { budgetText, categoryLabel, deadlineLabel, modeLabel } from '../../../../packages/shared/src/parcours.ts';
import { RemoteGateway } from '../../../../packages/shared/src/gateway.ts';
import { credits } from '../../../../packages/shared/src/credits.ts';
import { tokenStore } from '../storage.ts';
import type { AdminAction, AdminSource, FlagsData, PlanRow, PlansData, AlertRow, DisputeRow, HelpRow, Moderation, Overview, ReportRow, ReviewDecision, ReviewQueue, UserRow } from './model.ts';
import { FLAGS, CLES, ETATS, ETAT_LIBELLE, type CleFlag, type DefinitionFlag, type EtatFlag, type Environnement } from '../../../../packages/shared/src/flags.ts';
import { ENV } from '../flags/env.ts';
import { DemoAdmin, alertLabel, disputeLabel, filterDisputes, filterUsers, logLabel, taskLabel, when } from './model.ts';

// Page admin de flemme.org : signalements, litiges, utilisateurs et alertes.
// Toutes les données passent par public.flemme_admin_api, qui revérifie le rôle admin en base.
type Tab = 'overview' | 'moderation' | 'queue' | 'help' | 'reports' | 'disputes' | 'users' | 'alerts' | 'flags' | 'plans';
type Data = { overview?: Overview; moderation?: Moderation; queue?: ReviewQueue; help?: HelpRow[]; reports?: ReportRow[]; disputes?: DisputeRow[]; users?: UserRow[]; alerts?: AlertRow[]; flags?: FlagsData; plans?: PlansData };
const url = import.meta.env.VITE_SUPABASE_URL || '';
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';
const remoteMode = !!(url || key);
const tabs: [Tab, string][] = [['overview', 'Vue d’ensemble'], ['moderation', 'À valider'], ['queue', 'Candidatures et accords'], ['help', 'Aide'], ['reports', 'Signalements'], ['disputes', 'Litiges'], ['users', 'Utilisateurs'], ['alerts', 'Alertes e-mail'], ['flags', 'Fonctionnalités'], ['plans', 'Abonnements']];
// Environnements réglables depuis l'admin (« local » suit toujours le registre).
const ENVS: Environnement[] = ['beta', 'preprod', 'prod'];

function remoteSource(g: RemoteGateway, email: string): AdminSource {
  return { demo: false, email, call: (action: AdminAction, data = {}) => g.call('flemme_admin_api', { p_action: action, p_data: data }) };
}
function Button({ children, onClick, secondary = false, disabled = false }: { children: ReactNode; onClick: () => void; secondary?: boolean; disabled?: boolean }) {
  return <button type="button" className={'btn small' + (secondary ? ' secondary' : '')} disabled={disabled} onClick={onClick}>{children}</button>;
}
function Stat({ label, value, warn = false }: { label: string; value: number; warn?: boolean }) {
  return <div className={'stat' + (warn && value > 0 ? ' warn' : '')}><span className="stat-value">{value}</span><span className="muted">{label}</span></div>;
}

export default function AdminApp() {
  const [source, setSource] = useState<AdminSource | null>(null), [gateway, setGateway] = useState<RemoteGateway | null>(null);
  const [tab, setTab] = useState<Tab>('overview'), [data, setData] = useState<Data>({});
  const [busy, setBusy] = useState(false), [ready, setReady] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [draft, setDraft] = useState<Record<string, string>>({}), [disputeView, setDisputeView] = useState<'todo' | 'resolved' | 'all'>('todo');
  const [query, setQuery] = useState(''), [onlySuspended, setOnlySuspended] = useState(false), [focus, setFocus] = useState('');
  const locked = useRef(false);

  async function run(fn: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true; setBusy(true); setError(''); setNotice('');
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : 'Une erreur est survenue.'); }
    finally { locked.current = false; setBusy(false); }
  }
  async function load(s: AdminSource, which: Tab) {
    const [field, action]: [keyof Data, AdminAction] = which === 'queue' ? ['queue', 'review_queue'] : which === 'help' ? ['help', 'help_queue'] : [which, which];
    const result = await s.call(action);
    setData(d => ({ ...d, [field]: which === 'overview' || which === 'moderation' || which === 'queue' || which === 'flags' || which === 'plans' ? result : which === 'help' ? result.requests : result[which] }));
  }
  async function open(s: AdminSource) {
    // Le premier appel vérifie le rôle : un compte non admin reçoit « Accès réservé » et ne voit rien.
    await load(s, 'overview'); setSource(s); await Promise.all((['moderation', 'reports', 'disputes'] as Tab[]).map(t => load(s, t)));
    // Base sans le lot 3 (accord) : l’onglet reste vide au lieu de bloquer la page.
    await load(s, 'queue').catch(() => {});
    await load(s, 'help').catch(() => {});
  }
  useEffect(() => {
    void run(async () => {
      if (!remoteMode) { await open(new DemoAdmin()); return; }
      if (!url || !key) throw new Error('Configuration incomplète : renseigne l’URL et la clé publique Supabase.');
      const g = new RemoteGateway(url, key, tokenStore('flemme-admin-refresh')); setGateway(g);
      if (await g.restore()) await open(remoteSource(g, 'Compte admin'));
    }).then(() => setReady(true));
  }, []);
  function show(next: Tab) { setTab(next); setDraft({}); setNotice(''); if (source) void run(() => load(source, next)); }
  async function act(action: AdminAction, payload: Record<string, unknown>, message: string, reload: Tab[]) {
    if (!source) return;
    await run(async () => {
      await source.call(action, payload);
      for (const t of new Set<Tab>([...reload, 'overview'])) await load(source, t);
      setDraft({}); setNotice(message);
    });
  }
  async function logout() {
    await run(async () => { try { await gateway?.logout(); } finally { setSource(null); setData({}); } });
  }
  const set = (name: string) => (e: { target: { value: string } }) => setDraft(d => ({ ...d, [name]: e.target.value }));

  let content: ReactNode = null;
  const o = data.overview;
  if (!ready) content = <p className="muted" role="status">Chargement…</p>;
  else if (!source) content = <div className="narrow"><h1 className="heading">Admin FLEMME</h1><p>Connectez-vous avec un compte de l’équipe.</p>
    <div className="field"><label htmlFor="a-email">E-mail</label><input id="a-email" type="email" autoComplete="email" value={draft.email || ''} onChange={set('email')} disabled={busy}/></div>
    <div className="field"><label htmlFor="a-password">Mot de passe</label><input id="a-password" type="password" autoComplete="current-password" value={draft.password || ''} onChange={set('password')} disabled={busy}/></div>
    <button type="button" className="btn" disabled={busy || !gateway} onClick={() => run(async () => { const g = gateway as RemoteGateway; await g.login(draft.email || '', draft.password || ''); setDraft({}); try { await open(remoteSource(g, (draft.email || '').trim())); } catch (e) { await g.logout(); throw e; } })}>Me connecter</button></div>;
  else if (tab === 'overview' && o) content = <>
    <div className="stats">
      <Stat label="Litiges à traiter" value={o.disputes.open} warn/><Stat label="Litiges pris en charge" value={o.disputes.in_review}/>
      <Stat label="Flemmes ouvertes" value={o.tasks.open}/><Stat label="Flemmes attribuées" value={o.tasks.assigned}/><Stat label="Flemmes terminées" value={o.tasks.completed}/>
      <Stat label="Comptes" value={o.users}/><Stat label="Comptes suspendus" value={o.suspended}/><Stat label="Alertes en échec (7 j)" value={o.alertErrors} warn/>
    </div>
    <h2 className="section-title">Dernières décisions</h2>
    {o.log.length ? o.log.map(l => <div className="history" key={l.id}><p><span className="strong">{logLabel[l.action] || l.action}</span>{typeof l.details.note === 'string' ? ' · ' + l.details.note : typeof l.details.reason === 'string' ? ' · ' + l.details.reason : ''}</p><span className="note">{when(l.at)} · {l.admin || 'équipe'} · {l.target.slice(0, 8)}</span></div>) : <p className="muted">Aucune décision enregistrée pour l’instant.</p>}
  </>;
  else if (tab === 'moderation') {
    const m = data.moderation;
    const review = (taskId: string, decision: ReviewDecision, message: string) =>
      act('task_review', { taskId, decision, note: draft['m-' + taskId] || '' }, message, ['moderation']);
    content = <>
      <p className="muted">Chaque nouvelle demande, ou demande modifiée, reste privée jusqu’à votre décision. Une correction ou un refus doit être expliqué : le déposant voit votre message. Ce contrôle ne garantit pas le résultat.</p>
      {m && m.waiting > 0 && <p className="note">{m.waiting} demande(s) attendent une correction de leur déposant.</p>}
      {m?.tasks.length ? m.tasks.map(t => <div className="card" key={t.id}>
        <div className="row"><span className="tag">{categoryLabel(t) || 'Sans catégorie'}</span><span className="note">Envoyée le {when(t.updatedAt)} · {t.owner.name}{t.ownerEmail ? ' · ' + t.ownerEmail : ''}</span></div>
        <p className="card-title">{t.title}</p><p>{t.details}</p>
        <p className="muted">{[t.place, modeLabel(t), 'Délai : ' + deadlineLabel(t), 'Budget : ' + budgetText(t, money)].filter(Boolean).join(' · ')}</p>
        {t.address && <p className="note">Adresse privée : {t.address}</p>}
        <details><summary>Historique ({t.history.length})</summary>{t.history.map((h, i) => <div key={i} className="history"><p>{h.text}</p><span className="note">{when(h.at)}</span></div>)}</details>
        <div className="field"><label htmlFor={'m-' + t.id}>Message au déposant (obligatoire pour une correction ou un refus)</label><textarea id={'m-' + t.id} maxLength={900} value={draft['m-' + t.id] || ''} onChange={set('m-' + t.id)} disabled={busy}/></div>
        <div className="chips">
          <Button disabled={busy} onClick={() => review(t.id, 'publish', 'Demande publiée : elle apparaît dans « Résoudre une flemme ».')}>Valider et publier</Button>
          <Button secondary disabled={busy} onClick={() => review(t.id, 'changes', 'Correction demandée. Le déposant voit votre message.')}>Demander une correction</Button>
          <Button secondary disabled={busy} onClick={() => review(t.id, 'reject', 'Demande refusée. Le déposant voit votre message.')}>Refuser</Button>
        </div>
      </div>) : <p className="muted">Aucune demande à valider.</p>}
    </>;
  } else if (tab === 'queue') {
    const q = data.queue;
    const note = (id: string) => draft['q-' + id] || '';
    content = <>
      <p className="muted">Les candidatures sont transmises au déposant seulement après votre validation. Les accords écrits ne peuvent être signés qu’après votre contrôle. Une correction ou un refus doit être expliqué : la personne voit votre message.</p>
      <h2 className="section-title">Candidatures ({q?.offers.length ?? 0})</h2>
      {q?.offers.length ? q.offers.map(o => <div className="card" key={o.id}>
        <div className="row"><span className="strong">{o.brigadier.name}</span><span className="price">{money(o.amount)}</span></div>
        <p className="note">Pour « {o.task.title} » de {o.task.owner.name} · {when(o.createdAt)}</p>
        <p>{o.scope}</p><p className="muted">{o.slot}</p>{o.result && <p><span className="strong">Résultat promis : </span>{o.result}</p>}
        <div className="field"><label htmlFor={'q-' + o.id}>Message au membre (obligatoire pour une correction ou un refus)</label><textarea id={'q-' + o.id} maxLength={900} value={note(o.id)} onChange={set('q-' + o.id)} disabled={busy}/></div>
        <div className="chips">
          <Button disabled={busy} onClick={() => act('offer_review', { offerId: o.id, decision: 'approve' }, 'Candidature validée et transmise au déposant.', ['queue'])}>Valider et transmettre</Button>
          <Button secondary disabled={busy} onClick={() => act('offer_review', { offerId: o.id, decision: 'changes', note: note(o.id) }, 'Correction demandée au membre.', ['queue'])}>Demander une correction</Button>
          <Button secondary disabled={busy} onClick={() => act('offer_review', { offerId: o.id, decision: 'reject', note: note(o.id) }, 'Candidature refusée.', ['queue'])}>Refuser</Button>
        </div></div>) : <p className="muted">Aucune candidature à valider.</p>}
      <h2 className="section-title">Accords écrits ({q?.agreements.length ?? 0})</h2>
      {q?.agreements.length ? q.agreements.map(a => <div className="card" key={a.taskId}>
        <p className="card-title">{a.title}</p><p className="note">{a.owner.name} et {a.brigadier.name} · forfait {money(a.amount)} · soumis le {when(a.updatedAt)}</p>
        {CONTRACT_FIELDS.filter(c => a.terms[c.name]).map(c => <p key={c.name}><span className="strong">{c.label} : </span>{a.terms[c.name]}</p>)}
        <div className="field"><label htmlFor={'q-' + a.taskId}>Message aux deux parties (obligatoire pour une correction)</label><textarea id={'q-' + a.taskId} maxLength={900} value={note(a.taskId)} onChange={set('q-' + a.taskId)} disabled={busy}/></div>
        <div className="chips">
          <Button disabled={busy} onClick={() => act('agreement_review', { taskId: a.taskId, decision: 'approve', note: note(a.taskId) || null }, 'Accord contrôlé : les deux parties peuvent signer.', ['queue'])}>Valider · prêt à signer</Button>
          <Button secondary disabled={busy} onClick={() => act('agreement_review', { taskId: a.taskId, decision: 'changes', note: note(a.taskId) }, 'Correction demandée aux deux parties.', ['queue'])}>Demander une correction</Button>
        </div></div>) : <p className="muted">Aucun accord à contrôler.</p>}
    </>;
  } else if (tab === 'help') {
    const rows = data.help || [];
    content = <>
      <p className="muted">Messages envoyés depuis l’assistant de l’app. Votre réponse s’affiche dans l’écran « Aide » du membre (pas d’e-mail automatique).</p>
      {rows.length ? rows.map(h => <div className="card" key={h.id}>
        <div className="row"><span className="tag">{h.topic}</span><span className="note">{h.status === 'open' ? 'À traiter' : h.status === 'answered' ? 'Répondu' : 'Clos'} · {when(h.at)}</span></div>
        <p className="strong">{h.user.name}{h.email ? ' · ' + h.email : ''}{h.title ? ' · « ' + h.title + ' »' : ''}</p><p>{h.text}</p>
        {h.answer && <p className="note">Réponse : {h.answer}</p>}
        {h.status !== 'closed' && <><div className="field"><label htmlFor={'h-' + h.id}>{h.answer ? 'Nouvelle réponse' : 'Réponse au membre'}</label><textarea id={'h-' + h.id} maxLength={2000} value={draft['h-' + h.id] || ''} onChange={set('h-' + h.id)} disabled={busy}/></div>
          <div className="chips">
            <Button disabled={busy} onClick={() => act('help_answer', { id: h.id, answer: draft['h-' + h.id] || '' }, 'Réponse envoyée : le membre la voit dans « Aide ».', ['help'])}>Répondre</Button>
            <Button secondary disabled={busy} onClick={() => act('help_answer', { id: h.id, status: 'closed' }, 'Demande close.', ['help'])}>Clore</Button>
          </div></>}
      </div>) : <p className="muted">Aucune demande d’aide.</p>}
    </>;
  } else if (tab === 'reports') content = <>
    <p className="muted">Chaque signalement ouvre (ou rouvre) un litige sur la flemme concernée. Aucun remboursement n’est déclenché automatiquement.</p>
    {data.reports?.length ? data.reports.map((r, i) => <div className="card" key={r.taskId + i}>
      <div className="row"><span className="tag">{disputeLabel[r.disputeStatus]}</span><span className="note">{when(r.at)}</span></div>
      <p className="card-title">{r.title}</p><p>{r.text}</p><p className="muted">Signalé par {r.actor.name} · flemme {taskLabel[r.taskStatus].toLowerCase()}</p>
      <Button secondary onClick={() => { setFocus(r.taskId); setDisputeView('all'); show('disputes'); }}>Voir le litige</Button>
    </div>) : <p className="muted">Aucun signalement.</p>}
  </>;
  else if (tab === 'disputes') {
    const rows = filterDisputes(data.disputes || [], disputeView);
    content = <>
      <div className="chips" role="group" aria-label="Filtrer les litiges">{(['todo', 'resolved', 'all'] as const).map(v => <button type="button" key={v} aria-pressed={disputeView === v} className="chip" onClick={() => setDisputeView(v)}>{v === 'todo' ? 'À traiter' : v === 'resolved' ? 'Clos' : 'Tous'}</button>)}</div>
      {rows.length ? rows.map(d => { const t = d.task, a = t.agreement; return <div className={'card' + (focus === d.taskId ? ' focus' : '')} key={d.taskId}>
        <div className="row"><span className="tag">{disputeLabel[d.status]}</span><span className="note">Ouvert le {when(d.openedAt)}{d.updatedBy ? ' · dernière action : ' + d.updatedBy : ''}</span></div>
        <p className="card-title">{t.title}</p>
        <p className="muted">{t.place} · {taskLabel[t.status]} · déposée par {t.owner.name}{a ? ' · Brigadier retenu : ' + a.brigadier.name + ' · forfait ' + money(a.amount) + ' + commission ' + money(a.commission) : ''}</p>
        {a && <p className="note">{t.paymentConfirmed ? 'Paiement confirmé par les deux personnes (déclaratif)' : t.paymentDeclared ? 'Paiement déclaré par le déposant, non confirmé par le Brigadier' : 'Paiement non déclaré'}</p>}
        {t.reports.map((r, i) => <div className="bubble" key={i}><span className="strong">Signalement de {r.actor.name}</span><span>{r.text}</span><span className="note">{when(r.at)}</span></div>)}
        {d.resolution && <p><span className="strong">Résolution : </span>{d.resolution}</p>}
        <details><summary>Historique de la flemme ({t.history.length})</summary>{t.history.map((h, i) => <div key={i} className="history"><p>{h.text}</p><span className="note">{when(h.at)}</span></div>)}</details>
        {d.status !== 'resolved' && <>
          {d.status === 'open' && <Button secondary disabled={busy} onClick={() => act('dispute_update', { taskId: d.taskId, status: 'in_review' }, 'Litige pris en charge. Les deux participants le voient dans l’historique.', ['disputes', 'reports'])}>Prendre en charge</Button>}
          <div className="field"><label htmlFor={'n-' + d.taskId}>Décision (visible du déposant et du Brigadier retenu)</label><textarea id={'n-' + d.taskId} maxLength={1000} value={draft['n-' + d.taskId] || ''} onChange={set('n-' + d.taskId)} disabled={busy}/></div>
          <Button disabled={busy} onClick={() => act('dispute_update', { taskId: d.taskId, status: 'resolved', note: draft['n-' + d.taskId] || '' }, 'Litige clos. La décision est ajoutée à l’historique de la flemme.', ['disputes', 'reports'])}>Clore le litige</Button>
        </>}
      </div>; }) : <p className="muted">{disputeView === 'todo' ? 'Aucun litige à traiter.' : 'Aucun litige.'}</p>}
    </>;
  } else if (tab === 'users') {
    const rows = filterUsers(data.users || [], query, onlySuspended);
    content = <>
      <p className="muted">Tous les comptes du projet Supabase, y compris ceux de l’ancien espace client. Un compte suspendu peut encore se connecter et lire ses flemmes, mais ne peut plus rien publier ni modifier.</p>
      <div className="field"><label htmlFor="u-search">Rechercher (e-mail ou nom)</label><input id="u-search" type="search" value={query} onChange={e => setQuery(e.target.value)}/></div>
      <label className="check"><input type="checkbox" checked={onlySuspended} onChange={e => setOnlySuspended(e.target.checked)}/> Seulement les comptes suspendus</label>
      <p className="note">{rows.length} compte(s) affiché(s)</p>
      {data.users && rows.map(u => <div className="card" key={u.id}>
        <div className="row"><span><span className="strong">{u.email}</span>{u.displayName && <span className="muted"> · {u.displayName}</span>}</span><span>{u.admin && <span className="tag">Admin</span>} {u.suspendedReason && <span className="tag warn">Suspendu</span>} {!u.confirmed && <span className="tag">E-mail non confirmé</span>}</span></div>
        <p className="note">Inscrit le {when(u.createdAt)} · dernière connexion : {when(u.lastSignInAt)}</p>
        <p className="muted">{u.tasks} flemme(s) déposée(s) · {u.offers} proposition(s) · {u.missions} mission(s) · {u.reports} signalement(s)</p>
        {u.suspendedReason ? <><p><span className="strong">Motif : </span>{u.suspendedReason} <span className="note">({when(u.suspendedAt)})</span></p>
          <Button secondary disabled={busy} onClick={() => act('user_restore', { userId: u.id }, 'Compte rétabli.', ['users'])}>Rétablir le compte</Button></>
        : !u.admin && <><div className="field"><label htmlFor={'s-' + u.id}>Motif de suspension</label><input id={'s-' + u.id} maxLength={500} value={draft['s-' + u.id] || ''} onChange={set('s-' + u.id)} disabled={busy}/></div>
          <Button secondary disabled={busy} onClick={() => act('user_suspend', { userId: u.id, reason: draft['s-' + u.id] || '' }, 'Compte suspendu.', ['users'])}>Suspendre</Button></>}
        {/* Crédits fondateurs (01/12/2026, migration 20261201140000) : recharge sur demande, 1 à 500 crédits ; refusée si le flag espace.credits n’est pas « Tout le monde » côté base. */}
        {gateway && u.confirmed && <><div className="field"><label htmlFor={'r-' + u.id}>Recharger en crédits fondateurs (1 à 500)</label><input id={'r-' + u.id} inputMode="numeric" value={draft['r-' + u.id] || ''} onChange={set('r-' + u.id)} disabled={busy}/></div>
          <Button secondary disabled={busy || !/^\d{1,3}$/.test(draft['r-' + u.id] || '')} onClick={() => void run(async () => { const r = await gateway.rechargerCredits(u.email, Number(draft['r-' + u.id]), 'Recharge depuis /admin'); setNotice(`Crédits rechargés pour ${u.email} : solde ${credits(r.solde)}.`); })}>Recharger</Button></>}
      </div>)}
    </>;
  } else if (tab === 'flags') {
    // Feature flags : registre dans packages/shared/src/flags.ts, interrupteurs dans flemme_v2.feature_flags.
    const f = data.flags;
    const ligne = (k: CleFlag, env: Environnement) => f?.flags.find(r => r.key === k && r.environment === env);
    const domaines = [...new Set(CLES.map(k => FLAGS[k].domaine))];
    content = !f ? <p className="muted">Fonctionnalités indisponibles : la migration feature flags n’est pas encore appliquée sur cette base.</p> : <>
      <p className="muted">Chaque interrupteur agit tout de suite, sans déploiement. « Testeurs » = visible seulement avec l’accès bêta. Un flag sans réglage suit la valeur par défaut du registre (dans le code). Ce site lit l’environnement « {ENV} ».</p>
      <div className="field"><label htmlFor="flag-serveur">Environnement contrôlé par la base (nouvelle demande, candidature)</label>
        <select id="flag-serveur" value={f.serverEnvironment} disabled={busy} onChange={e => act('flag_environment', { environment: e.target.value }, 'Environnement serveur enregistré.', ['flags'])}>{ENVS.map(env => <option key={env} value={env}>{env}</option>)}</select></div>
      {domaines.map(d => <section key={d}><h2 className="card-title">{d}</h2>
        {CLES.filter(k => FLAGS[k].domaine === d).map(k => { const def: DefinitionFlag = FLAGS[k]; return <div className="card" key={k}>
          <div className="row"><span className="card-title">{def.libelle}</span><span className="tag">{def.type}</span><code className="note">{k}</code></div>
          <p className="muted">{def.description}{def.retraitPrevu ? ' Retrait prévu du code : ' + def.retraitPrevu + '.' : ''}</p>
          {ENVS.map(env => { const r = ligne(k, env), etat: EtatFlag = r?.state || def.defaut[env], valeur = r?.value || def.valeurs?.[0] || '';
            const poser = (state: EtatFlag, value: string) => act('flag_set', { key: k, environment: env, state, value: def.valeurs ? value : null }, `${def.libelle} · ${env} : ${ETAT_LIBELLE[state]}${def.valeurs ? ' (' + value + ')' : ''}.`, ['flags']);
            return <div className="row" key={env}>
              <label className="note" htmlFor={`${k}-${env}`}>{env}</label>
              <select id={`${k}-${env}`} value={etat} disabled={busy} onChange={e => poser(e.target.value as EtatFlag, valeur)}>{ETATS.map(s => <option key={s} value={s}>{ETAT_LIBELLE[s]}</option>)}</select>
              {def.valeurs && <select aria-label={`${def.libelle} · valeur ${env}`} value={valeur} disabled={busy} onChange={e => poser(etat, e.target.value)}>{def.valeurs.map(v => <option key={v}>{v}</option>)}</select>}
              <span className="note">{r ? `réglé le ${when(r.updatedAt)}${r.updatedBy ? ' par ' + r.updatedBy : ''}` : 'défaut du registre'}</span>
              {r && <Button secondary disabled={busy} onClick={() => act('flag_reset', { key: k, environment: env }, `${def.libelle} · ${env} : retour au registre.`, ['flags'])}>Revenir au défaut</Button>}
            </div>; })}
        </div>; })}
      </section>)}
    </>;
  } else if (tab === 'plans') {
    // Abonnements : formules modifiables sans code (flemme_v2.subscription_plans). Rien n'est proposé aux membres tant que
    // le flag « abonnements.souscription » est éteint et que la formule n'est pas « ouverte » avec un prix Stripe.
    const p = data.plans;
    const champ = (pl: PlanRow, n: string, v: string) => draft[pl.id + '.' + n] ?? v;
    const euros = (c: number | null) => c == null ? '' : (c / 100).toFixed(2).replace('.', ',').replace(/,00$/, '');
    const cents = (v: string) => { const t = v.trim().replace(',', '.'); return t ? Math.round(Number(t) * 100) : null; };
    const lignes = (v: string) => v.split('\n').map(x => x.trim()).filter(Boolean);
    content = !p ? <p className="muted">Abonnements indisponibles : la migration abonnements n’est pas encore appliquée sur cette base.</p> : <>
      <p className="muted">Souscription {p.open ? 'ouverte' : 'fermée'} par le flag « abonnements.souscription » (onglet Fonctionnalités). Une formule n’est proposée que si elle est « ouverte » avec un prix Stripe (price_…). Les textes de la page /premium viennent du code (packages/shared/src/abonnements.ts).</p>
      {p.subscriptions && <p className="note">Abonnements : {Object.entries(p.subscriptions).map(([s, n]) => `${s} ${n}`).join(' · ')}</p>}
      {p.plans.map(pl => <div className="card" key={pl.id}><div className="row"><span className="card-title">{pl.name}</span><code className="note">{pl.id}</code><span className="tag">{pl.status}</span></div>
        {([['name', 'Nom', pl.name], ['monthly', 'Prix mensuel (€)', euros(pl.monthlyAmount)], ['yearly', 'Prix annuel (€)', euros(pl.yearlyAmount)], ['trial', 'Jours d’essai', String(pl.trialDays)],
          ['priceM', 'Prix Stripe mensuel (price_…)', pl.stripePriceMonthly || ''], ['priceY', 'Prix Stripe annuel (price_…)', pl.stripePriceYearly || '']] as const).map(([n, l, v]) =>
          <div className="field" key={n}><label htmlFor={`${pl.id}-${n}`}>{l}</label><input id={`${pl.id}-${n}`} value={champ(pl, n, v)} onChange={set(pl.id + '.' + n)} disabled={busy}/></div>)}
        {([['perks', 'Avantages (un par ligne)', pl.perks], ['conditions', 'Conditions propres (une par ligne)', pl.conditions]] as const).map(([n, l, v]) =>
          <div className="field" key={n}><label htmlFor={`${pl.id}-${n}`}>{l}</label><textarea id={`${pl.id}-${n}`} rows={4} value={champ(pl, n, v.join('\n'))} onChange={set(pl.id + '.' + n)} disabled={busy}/></div>)}
        <div className="field"><label htmlFor={`${pl.id}-status`}>Statut</label><select id={`${pl.id}-status`} value={champ(pl, 'status', pl.status)} onChange={set(pl.id + '.status')} disabled={busy}>
          <option value="draft">Brouillon (« Bientôt »)</option><option value="open">Ouverte</option><option value="closed">Fermée</option></select></div>
        <Button disabled={busy} onClick={() => act('plan_save', { id: pl.id, name: champ(pl, 'name', pl.name), audience: pl.audience,
          monthlyAmount: cents(champ(pl, 'monthly', euros(pl.monthlyAmount))), yearlyAmount: cents(champ(pl, 'yearly', euros(pl.yearlyAmount))),
          trialDays: Number(champ(pl, 'trial', String(pl.trialDays))) || 0, perks: lignes(champ(pl, 'perks', pl.perks.join('\n'))),
          conditions: lignes(champ(pl, 'conditions', pl.conditions.join('\n'))), status: champ(pl, 'status', pl.status),
          stripePriceMonthly: champ(pl, 'priceM', pl.stripePriceMonthly || ''), stripePriceYearly: champ(pl, 'priceY', pl.stripePriceYearly || '') }, `Formule « ${pl.id} » enregistrée.`, ['plans'])}>Enregistrer la formule</Button>
      </div>)}
    </>;
  } else if (tab === 'alerts') content = <>
    <p className="muted">Chaque nouvelle flemme, accord ou signalement est enregistré ici puis envoyé par e-mail. Une alerte en échec ne bloque jamais l’action du membre.</p>
    {data.alerts?.length ? data.alerts.map(a => <div className="card" key={a.id}>
      <div className="row"><span className="tag">{alertLabel[a.kind] || a.kind}</span><span className="note">{when(a.createdAt)}</span></div>
      <p className="card-title">{String(a.payload.title || '')}</p>
      {a.error ? <><p className="alert">Non envoyée : {a.error}</p><Button secondary disabled={busy} onClick={() => act('alert_retry', { id: a.id }, 'Nouvel envoi demandé.', ['alerts'])}>Réessayer l’envoi</Button></>
        : <p className="note">Transmise le {when(a.dispatchedAt)}</p>}
    </div>) : <p className="muted">Aucune alerte.</p>}
  </>;

  return <>
    <header className="top"><a href="/" aria-label="FLEMME · retour au site"><img src={import.meta.env.BASE_URL + 'flemme-logo.png'} alt="FLEMME"/></a>
      {source && <nav><span className="note">{source.email}</span>{!source.demo && <Button secondary disabled={busy} onClick={logout}>Me déconnecter</Button>}</nav>}</header>
    <main className="admin" aria-busy={busy}>
      {source && <><p className="eyebrow">Exploitation</p><h1 className="heading">Admin FLEMME</h1>
        <div className="chips" role="tablist" aria-label="Rubriques">{tabs.map(([id, label]) => <button type="button" role="tab" key={id} aria-selected={tab === id} className="chip" onClick={() => show(id)}>{label}{id === 'disputes' && o ? ' (' + (o.disputes.open + o.disputes.in_review) + ')' : id === 'moderation' && data.moderation ? ' (' + data.moderation.tasks.length + ')' : id === 'queue' && data.queue ? ' (' + (data.queue.offers.length + data.queue.agreements.length) + ')' : id === 'help' && data.help ? ' (' + data.help.filter(h => h.status === 'open').length + ')' : id === 'reports' && data.reports ? ' (' + data.reports.length + ')' : ''}</button>)}
          <button type="button" className="chip" disabled={busy} onClick={() => show(tab)}>↻ Actualiser</button></div></>}
      {!!error && <div role="alert" className="alert">{error}</div>}
      {!!notice && <p aria-live="polite" className="notice">{notice}</p>}
      {content}
      {busy && <p className="muted" role="status">En cours…</p>}
    </main>
    <p className="foot">{source?.demo ? 'Démonstration · données fictives · aucune alerte envoyée' : 'Accès réservé à l’équipe FLEMME'}</p>
  </>;
}
