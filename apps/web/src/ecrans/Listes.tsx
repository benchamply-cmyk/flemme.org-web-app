import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { Option, SearchFilter, Task } from '../../../../packages/shared/src/index.ts';
import { BUDGET_FILTERS, CATEGORIES, DEADLINES, MODES, SORTS, brigadierPitch, budgetLabel, cardHint, categoryLabel, date, deadlineLabel, money, partition, reviewLabel, rights, taskStatus } from '../../../../packages/shared/src/index.ts';
import { session } from '../session.ts';
import { MatchFlemmes } from './Match.tsx';
import { Action } from '../ui.tsx';
import type { Ctx } from './contexte.ts';
import { useFlag } from '../flags/useFlag.tsx';
import { Alertes, FiltresRapides, MesDemandes, TrouverPreBeta } from './Espace.tsx';

export function TaskCard({ task: t, actorId, onOpen }: { task: Task; actorId: string; onOpen: () => void }) {
  const pending = t.owner.id === actorId && t.review && t.review !== 'published';
  const meta = [categoryLabel(t), t.place, t.deadline ? deadlineLabel(t) : ''].filter(Boolean).join(' · ');
  return <button type="button" onClick={onOpen} className="card"><span className="row"><span className={'tag' + (pending ? ' warn' : '')}>{pending ? reviewLabel[t.review!] : taskStatus[t.status]}</span><span className="strong">{budgetLabel(t, money)}</span></span><span className="card-title">{t.title}</span><span className="muted">{meta}</span><span className="link">{cardHint(t, actorId)}</span></button>;
}
export function Listes(ctx: Ctx) {
  const { state: { tasks, actorId, busy, more, drafts }, place, go } = ctx;
  const refonte = useFlag('espace.refonte').actif, preBeta = useFlag('espace.pre_beta').actif;
  const findEnabled = useFlag('espace.trouver').actif;
  const matchAvailable = !preBeta && findEnabled;
  if (refonte && place.tab === 'mine') return <><MesDemandes {...ctx}/>{matchAvailable && <MatchFlemmes {...ctx} owner/>}</>;
  // Pré-bêta : la liste des demandes reste fermée jusqu’à la bêta de janvier 2027.
  if (preBeta && place.tab !== 'mine') return <TrouverPreBeta/>;
  const { own, helping, available } = partition(tasks, actorId);
  const card = (t: Task) => <TaskCard key={t.id} task={t} actorId={actorId} onOpen={() => go('detail', { taskId: t.id })}/>;
  const reload = <>{more && <Action secondary disabled={busy} onClick={() => session.loadMore()}>Voir plus de demandes</Action>}<Action secondary disabled={busy} onClick={() => session.refresh()}>↻ Actualiser</Action></>;
  const taskDrafts = drafts.filter(d => d.kind === 'task');
  const offerDrafts = drafts.filter(d => d.kind === 'offer');
  // « À faire » d’abord : chaque mission où c’est à la personne connectée d’agir, avec la prochaine étape.
  const todo = [...own, ...helping].map(t => ({ t, next: nextStep(t, actorId) })).filter(x => x.next);
  if (place.tab === 'mine') return <><h1 className="heading">Vos demandes et vos propositions</h1><p className="muted">Retrouvez ce que vous avez délégué et l’aide que vous avez proposée.</p>
    <Action onClick={() => go('new', { draftId: undefined })}>＋ Déléguer ma flemme</Action>
    {matchAvailable && <MatchFlemmes {...ctx} owner/>}
    {todo.length > 0 && <><h2 className="section-title">À faire</h2>
      {todo.map(({ t, next }) => <button type="button" key={t.id} className="card todo" onClick={() => go('detail', { taskId: t.id })}><span className="card-title">{t.title}</span><span className="strong">{next}</span><span className="note">{t.owner.id === actorId ? 'Votre demande' : 'Votre proposition'} · {taskStatus[t.status]}</span></button>)}</>}
    {taskDrafts.length > 0 && <><h2 className="section-title">Mes brouillons</h2>
      {taskDrafts.map(d => <div className="card" key={d.id}><span className="card-title">{d.fields.title || 'Brouillon sans titre'}</span><span className="note">Enregistré le {date(d.updatedAt)} · visible de vous seul</span>
        <span className="row"><button type="button" className="btn small" disabled={busy} onClick={() => go('new', { draftId: d.id })}>Reprendre</button><button type="button" className="btn small secondary" disabled={busy} onClick={() => session.deleteDraft(d.id)}>Supprimer</button></span></div>)}</>}
    <h2 className="section-title">Mes demandes</h2>
    {own.length ? own.map(card) : <p className="muted">Aucune demande pour l’instant. Qu’aimeriez-vous déléguer ?</p>}
    <h2 className="section-title">Mes propositions</h2>
    {offerDrafts.length > 0 && <>
      {offerDrafts.map(d => <div className="card" key={d.id}><span className="card-title">{tasks.find(t => t.id === d.taskId)?.title || 'Proposition'}</span><span className="note">Brouillon enregistré le {date(d.updatedAt)} · visible de vous seul</span>
        <span className="row"><button type="button" className="btn small" disabled={busy} onClick={() => go('detail', { taskId: d.taskId || '', draftId: d.id })}>Reprendre</button><button type="button" className="btn small secondary" disabled={busy} onClick={() => session.deleteDraft(d.id)}>Supprimer</button></span></div>)}</>}
    {helping.length ? helping.map(card) : !offerDrafts.length && <p className="muted">Aucune proposition envoyée. Trouvez une demande dans « Flemmes à résoudre ».</p>}
    <Action secondary onClick={() => { location.href = 'resoudre'; }}>Voir les demandes à résoudre</Action>{reload}</>;
  return <><p className="eyebrow">À vous de jouer.</p><h1 className="heading">Flemmes à résoudre</h1><p className="muted">Trouvez une tâche près de chez vous ou à distance. {brigadierPitch()}</p>
    {(helping.length > 0 || offerDrafts.length > 0) && <p className="note">Vos propositions et vos brouillons sont dans <button type="button" className="link" onClick={() => go('list', { tab: 'mine' })}>Mon espace</button>.</p>}
    <p><a className="btn secondary" href="/coup-de-flemme">Coup de flemme</a></p>
    <Recherche {...ctx} card={card} fallback={available} skip={helping}/></>;
}

/** Prochaine étape attendue de la personne connectée sur une demande, ou '' si c’est à l’autre d’agir. */
function nextStep(t: Task, actorId: string) {
  const can = rights(t, actorId);
  if (can.isOwner && t.review === 'changes_requested') return 'Corriger votre demande';
  if (can.isOwner && t.status === 'open' && t.offers.some(o => o.status === 'pending')) return 'Voir les propositions reçues';
  if (can.canSign) return 'Relire et signer l’accord';
  if (can.canContract && !t.contract) return 'Rédiger l’accord';
  if (can.canContract && (t.contract?.status === 'draft' || t.contract?.status === 'changes_requested')) return 'Relire l’accord';
  if (can.canPay) return 'Payer via Flemme';
  if (can.canDeclarePayment) return 'Régler et déclarer le paiement';
  if (can.canConfirmPayment) return 'Confirmer le paiement reçu';
  if (can.canReview) return 'Donner votre avis';
  return '';
}

// Recherche et filtres choisis sur la vitrine (page Résoudre, catégories de l’accueil et du pied de page), lus une seule fois.
// Ancienne clé « flemme.recherche » (mots seuls) encore acceptée.
const FILTRE_KEYS: (keyof SearchFilter)[] = ['q', 'category', 'mode', 'place', 'budget', 'deadline'];
function pendingFilter(): SearchFilter {
  try {
    const raw = sessionStorage.getItem('flemme.filtre'), old = sessionStorage.getItem('flemme.recherche') || '';
    sessionStorage.removeItem('flemme.filtre'); sessionStorage.removeItem('flemme.recherche');
    const data = raw ? JSON.parse(raw) as Record<string, unknown> : { q: old };
    return Object.fromEntries(FILTRE_KEYS.filter(k => typeof data[k] === 'string' && (data[k] as string).trim()).map(k => [k, (data[k] as string).trim().slice(0, 100)]));
  } catch { return {}; }
}

// Recherche, filtres et tri : faits par le serveur (flemme_v2.search_tasks), pagination comprise.
function Recherche({ state: { busy, found, filter }, card, fallback, skip }: Ctx & { card: (t: Task) => ReactNode; fallback: Task[]; skip: Task[] }) {
  const [f, setF] = useState<SearchFilter>(filter), [open, setOpen] = useState(false), refonte = useFlag('espace.refonte').actif;
  useEffect(() => {
    const pending = pendingFilter();
    if (Object.keys(pending).length) { run({ sort: filter.sort, ...pending }); if (FILTRE_KEYS.some(k => k !== 'q' && pending[k])) setOpen(true); } else if (!found) void session.search(filter);
  }, []);
  const set = (k: keyof SearchFilter) => (e: { target: { value: string } }) => setF(v => ({ ...v, [k]: e.target.value }));
  const run = (next: SearchFilter) => { setF(next); void session.search(next); };
  const select = (label: string, k: keyof SearchFilter, options: readonly Option[], empty: string) =>
    <div className="field"><label htmlFor={'s-' + k}>{label}</label><select id={'s-' + k} value={f[k] || ''} disabled={busy} onChange={e => run({ ...f, [k]: e.target.value })}>{empty && <option value="">{empty}</option>}{options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>;
  const active = Object.entries(f).filter(([k, v]) => v && k !== 'sort').length;
  // Les flemmes où j’ai déjà proposé mon aide sont au-dessus, dans « Mes propositions et missions ».
  const list = found ? found.tasks.filter(t => !skip.some(v => v.id === t.id)) : fallback;
  return <>
    <form role="search" className="searchbar" onSubmit={e => { e.preventDefault(); run(f); }}>
      <div className="field"><label htmlFor="s-q">Rechercher une demande</label><input id="s-q" type="search" value={f.q || ''} onChange={set('q')} placeholder="Une tâche, une compétence… Ex. CV, étagère" maxLength={100}/></div>
      <div className="row"><button type="submit" className="btn small" disabled={busy}>Rechercher</button><button type="button" className="btn small secondary" aria-expanded={open} aria-controls="filtres" onClick={() => setOpen(!open)}>☷ Filtres{active ? ' (' + active + ')' : ''}</button></div>
    </form>
    {refonte && <><FiltresRapides f={f} run={run}/><Alertes f={f} run={run}/></>}
    {open && <div id="filtres" className="card">
      {select('Catégorie', 'category', CATEGORIES, 'Toutes')}
      {select('Où', 'mode', MODES, 'Partout')}
      <div className="field"><label htmlFor="s-place">Ville ou secteur</label><input id="s-place" value={f.place || ''} onChange={set('place')} onBlur={() => run(f)} maxLength={100}/></div>
      {select('Budget indicatif', 'budget', BUDGET_FILTERS, 'Tous')}
      {select('Délai', 'deadline', DEADLINES, 'Tous')}
      <button type="button" className="btn small secondary" disabled={busy} onClick={() => run({ sort: f.sort })}>Réinitialiser les filtres</button>
    </div>}
    {select('Trier par', 'sort', SORTS, '')}
    {found && <p className="note" aria-live="polite">{found.total === 0 ? 'Aucune demande avec ces filtres.' : found.total + ' demande(s) trouvée(s)'}</p>}
    {list.length ? list.map(card) : !found && <p className="muted">Aucune nouvelle demande pour l’instant. Actualisez la liste un peu plus tard.</p>}
    {found?.total === 0 && active > 0 && <><p className="muted">Essayez d’élargir la zone ou d’afficher les tâches à distance.</p><button type="button" className="btn secondary" disabled={busy} onClick={() => run({ sort: f.sort })}>Effacer les filtres</button></>}
    {found?.nextCursor && <button type="button" className="btn secondary" disabled={busy} onClick={() => session.search(filter, true)}>Voir plus de demandes</button>}
    <button type="button" className="btn secondary" disabled={busy} onClick={() => session.search(filter)}>↻ Actualiser</button>
    <p className="note">Seules les demandes validées par l’équipe apparaissent ici. Prix indicatifs hors frais FLEMME. Ouvrir une demande ne crée aucune conversation : c’est vous qui proposez votre aide.</p>
  </>;
}
