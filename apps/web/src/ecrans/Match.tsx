import { useEffect, useRef, useState } from 'react';
import { CATEGORIES, MODES, RemoteGateway } from '../../../../packages/shared/src/index.ts';
import type { Option, Task } from '../../../../packages/shared/src/index.ts';
import { session } from '../session.ts';
import type { Ctx } from './contexte.ts';
import './match.css';

type Filter = { category: string; mode: string; keywords: string };
type Preferences = Filter & { visible: boolean; avatar: string; headline: string };
type Match = { taskId: string; title: string; asOwner: boolean; memberId: string; name: string };
type Overview = { own: { id: string; title: string }[]; preferences: Preferences; matches: Match[] };
type Card = {
  id: string; title: string; description: string | null; headline?: string; skills?: string[];
  category?: string; mode?: string; place?: string; avatar?: string; photoPath?: string; keywordMatch: boolean;
};

const emptyFilter: Filter = { category: '', mode: '', keywords: '' };
const avatars = [
  { value: 'initiale', label: 'Mon initiale' }, { value: 'photo', label: 'Ma photo de profil' },
  { value: 'menthe', label: 'Feuille' }, { value: 'soleil', label: 'Soleil' }, { value: 'nuit', label: 'Lune' },
];
const symbols: Record<string, string> = { menthe: '✳', soleil: '☀', nuit: '☾' };

export function MatchFlemmes({ state, go, owner = false }: Ctx & { owner?: boolean }) {
  const [open, setOpen] = useState(false);
  const gateway = state.gateway;
  // La découverte et les choix réciproques utilisent les comptes confirmés de Flemme.
  if (!(gateway instanceof RemoteGateway)) return null;
  return <section className="match" aria-label="Le match des flemmes">
    <button className="btn secondary" type="button" aria-expanded={open} onClick={() => setOpen(v => !v)}>
      {open ? 'Fermer le Match' : 'Ouvrir le Match'}
    </button>
    {open && <MatchPanel key={state.actorId} gateway={gateway} go={go} initialSide={owner ? 'owner' : 'brigadier'}/>}
  </section>;
}

function MatchPanel({ gateway, go, initialSide }: { gateway: RemoteGateway; go: Ctx['go']; initialSide: 'brigadier' | 'owner' }) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [side, setSide] = useState(initialSide);
  const [taskId, setTaskId] = useState('');
  const [draftFilter, setDraftFilter] = useState<Filter>(emptyFilter);
  const [filter, setFilter] = useState<Filter>(emptyFilter);
  const [broader, setBroader] = useState(false);
  const [cards, setCards] = useState<Card[]>([]);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refresh, setRefresh] = useState(0);
  const lock = useRef(false);
  const call = (action: string, data = {}) => gateway.call('flemme_match', { p_action: action, p_data: data });

  useEffect(() => {
    let active = true;
    call('overview').then((value: Overview) => {
      if (!active) return;
      setOverview(value);
      setPreferences(value.preferences);
      if (initialSide === 'brigadier') {
        const { category, mode, keywords } = value.preferences;
        setFilter({ category, mode, keywords }); setDraftFilter({ category, mode, keywords });
      }
    }).catch((e: Error) => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [gateway]);

  const selected = taskId || overview?.own[0]?.id || '';
  const canBrowse = !!overview && (side === 'owner' ? !!selected : overview.preferences.visible);
  const feedKey = JSON.stringify([side, selected, filter, refresh]);
  const [loadedKey, setLoadedKey] = useState('');
  useEffect(() => {
    if (!canBrowse) return;
    let active = true;
    const scope = side === 'owner' ? { taskId: selected } : {};
    async function loadCards() {
      const first: { cards: Card[] } = await call('feed', { ...filter, ...scope });
      const relax = first.cards.length === 0 && !!(filter.category || filter.mode);
      const next: { cards: Card[] } = relax && active
        ? await call('feed', { ...scope, keywords: filter.keywords }) : first;
      if (active) { setBroader(relax); setCards(next.cards); }
    }
    void loadCards()
      .catch((e: Error) => { if (active) { setCards([]); setError(e.message); } })
      .finally(() => { if (active) setLoadedKey(feedKey); });
    return () => { active = false; };
  }, [gateway, canBrowse, feedKey]);

  async function run(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setPending(true); setError(''); setNotice('');
    try { await fn(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Le Match est momentanément indisponible.'); }
    finally { lock.current = false; setPending(false); }
  }

  function switchSide(next: typeof side) {
    setSide(next);
    const saved = next === 'brigadier' ? overview?.preferences : undefined;
    const defaults = saved ? { category: saved.category, mode: saved.mode, keywords: saved.keywords } : emptyFilter;
    setDraftFilter(defaults); setFilter(defaults); setError(''); setNotice('');
  }

  const card = canBrowse && loadedKey === feedKey ? cards[0] : undefined;
  function choose(interest: boolean) {
    if (!card) return;
    void run(async () => {
      const result = await call('choose', side === 'owner'
        ? { taskId: selected, memberId: card.id, interest } : { taskId: card.id, interest });
      setCards(previous => previous.filter(c => c.id !== card.id));
      if (cards.length === 1) setRefresh(v => v + 1);
      setNotice(result.matched ? 'C’est un match ! Retrouvez-le dans vos matchs.' :
        interest ? 'Votre intérêt est enregistré. Un match apparaîtra si l’autre membre est aussi intéressé.' : 'Carte passée.');
      if (result.matched) setOverview(await call('overview'));
    });
  }

  function openTask(id: string) {
    void run(async () => {
      const { task }: { task: Task } = await call('task', { taskId: id });
      if (session.getState().gateway !== gateway) return;
      session.rememberTask(task);
      go('detail', { taskId: task.id, draftId: undefined });
    });
  }

  return <div className="match-panel">
    <h2 className="section-title">Le match des flemmes</h2>
    <p>Consultez les suggestions, puis passez ou signalez votre intérêt. Le match apparaît quand vous êtes tous les deux intéressés par la même demande.</p>
    {error && <p className="alert" role="alert">{error}</p>}
    <p className="note" role="status">{notice}</p>
    {loading && <p role="status">Chargement du Match…</p>}
    {!overview && !loading && <button className="btn secondary" type="button" onClick={() => void run(async () => {
      const value: Overview = await call('overview'); setOverview(value); setPreferences(value.preferences);
    })} disabled={pending}>Réessayer</button>}
    {overview && preferences && <>
      <div className="puces" role="group" aria-label="Votre rôle dans le Match">
        <button className="puce" type="button" aria-pressed={side === 'owner'} disabled={pending} onClick={() => switchSide('owner')}>Je délègue</button>
        <button className="puce" type="button" aria-pressed={side === 'brigadier'} disabled={pending} onClick={() => switchSide('brigadier')}>Je résous</button>
      </div>
      {side === 'owner' && (overview.own.length ? <div className="field">
        <label htmlFor="match-task">Pour quelle demande ?</label>
        <select id="match-task" disabled={pending} value={selected} onChange={e => setTaskId(e.target.value)}>
          {overview.own.map(task => <option key={task.id} value={task.id}>{task.title}</option>)}
        </select>
      </div> : <p>Publiez d’abord une demande pour découvrir des Brigadiers. <button className="link" type="button" onClick={() => go('new', { draftId: undefined })}>Créer une demande</button></p>)}
      <details className="match-settings" open={side === 'brigadier' && !overview.preferences.visible || undefined}>
        <summary>Mon profil Match et mes préférences</summary>
        <p>Ajoutez votre présentation, vos compétences et une photo dans <button type="button" className="link" onClick={() => go('profile', { userId: undefined })}>Mon profil public</button>.</p>
        <form onSubmit={e => { e.preventDefault(); void run(async () => {
          const value: Overview = await call('save', preferences);
          setOverview(value); setPreferences(value.preferences);
          if (side === 'brigadier') {
            const { category, mode, keywords } = value.preferences;
            setDraftFilter({ category, mode, keywords }); setFilter({ category, mode, keywords });
          }
          setRefresh(v => v + 1); setNotice('Préférences enregistrées.');
        }); }}>
          <label><input type="checkbox" checked={preferences.visible} onChange={e => setPreferences({ ...preferences, visible: e.target.checked })}/> Participer au Match comme Brigadier et montrer mon profil aux déposants</label>
          <div className="field"><label htmlFor="match-headline">Titre de mon profil Match</label>
            <input id="match-headline" maxLength={80} value={preferences.headline} placeholder="Ex. Suivi SAV et relances"
              onChange={e => setPreferences({ ...preferences, headline: e.target.value })}/>
          </div>
          <Filters id="match-preferences" value={preferences} update={(next) => setPreferences({ ...preferences, ...next })}/>
          <Select id="match-avatar" label="Image de ma carte" options={avatars} value={preferences.avatar} onChange={avatar => setPreferences({ ...preferences, avatar })}/>
          <button type="submit" className="btn secondary" disabled={pending}>Enregistrer mes préférences</button>
        </form>
      </details>
      {canBrowse && <>
        <details className="match-settings">
          <summary>Affiner les suggestions</summary>
          <form onSubmit={e => { e.preventDefault(); setError(''); setFilter(draftFilter); setRefresh(v => v + 1); }}>
            <Filters id="match-filter" value={draftFilter} update={setDraftFilter}/>
            <button type="submit" className="btn secondary" disabled={pending}>Appliquer les filtres</button>
          </form>
        </details>
        {loadedKey === feedKey && broader && card && <p className="note">
          Aucune carte ne respecte tous vos filtres. Voici des suggestions avec une catégorie ou un lieu différent.
        </p>}
        {loadedKey !== feedKey ? <p role="status">Recherche de correspondances…</p> : card ?
          <SwipeCard key={card.id} card={card} asOwner={side === 'owner'} busy={pending} choose={choose}
            open={() => side === 'owner' ? go('profile', { userId: card.id }) : openTask(card.id)}/> :
          <p>Plus de suggestions avec ces critères. <button className="link" type="button" disabled={pending} onClick={() => {
            setFilter(emptyFilter); setDraftFilter(emptyFilter); setError(''); setRefresh(v => v + 1);
          }}>Élargir ou actualiser la recherche</button></p>}
      </>}
      <div className="row"><h3>Mes matchs</h3><button type="button" className="btn small secondary" disabled={pending} onClick={() => void run(async () => {
        setOverview(await call('overview'));
        setNotice('Matchs actualisés.');
      })}>Actualiser</button></div>
      {overview.matches.length === 0 && <p className="note">Vous n’avez pas encore de match réciproque.</p>}
      {overview.matches.map(match => <div key={match.taskId + ':' + match.memberId} className="card">
        <strong>{match.name} · {match.title}</strong>
        <button type="button" className="btn secondary" disabled={pending} onClick={() => match.asOwner
          ? go('profile', { userId: match.memberId }) : openTask(match.taskId)}>
          {match.asOwner ? 'Voir le profil' : 'Voir la demande et proposer mon aide'}
        </button>
      </div>)}
    </>}
  </div>;
}

function Select({ id, label, value, options, onChange, empty }: {
  id: string; label: string; value: string; options: readonly Option[]; onChange: (value: string) => void; empty?: string;
}) {
  return <div className="field"><label htmlFor={id}>{label}</label>
    <select id={id} value={value} onChange={e => onChange(e.target.value)}>
      {empty && <option value="">{empty}</option>}
      {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  </div>;
}

function Filters({ id, value, update }: { id: string; value: Filter; update: (next: Filter) => void }) {
  return <>
    <Select id={id + '-category'} label="Catégorie" options={CATEGORIES} value={value.category} empty="Toutes" onChange={category => update({ ...value, category })}/>
    <Select id={id + '-mode'} label="Lieu" options={MODES} value={value.mode} empty="Partout" onChange={mode => update({ ...value, mode })}/>
    <div className="field"><label htmlFor={id + '-keywords'}>Mots-clés prioritaires</label>
      <input id={id + '-keywords'} value={value.keywords} maxLength={160} placeholder="Ex. relance, colis, remboursement"
        onChange={e => update({ ...value, keywords: e.target.value })}/>
    </div>
  </>;
}

function SwipeCard({ card, asOwner, busy, choose, open }: { card: Card; asOwner: boolean; busy: boolean; choose: (interest: boolean) => void; open: () => void }) {
  const [photo, setPhoto] = useState('');
  const [offset, setOffset] = useState(0);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  useEffect(() => {
    let active = true;
    if (card.photoPath) void session.fileUrl(card.photoPath).then(url => { if (active && url) setPhoto(url); });
    return () => { active = false; };
  }, [card.photoPath]);
  const meta = [CATEGORIES.find(c => c.value === card.category)?.label, MODES.find(m => m.value === card.mode)?.label, card.place].filter(Boolean).join(' · ');
  // Geste issu du carrousel Montroc : au-delà d’un tiers de la carte, le glissement devient un choix.
  return <div className="match-deck">
    <article className="match-card card" style={{ transform: offset ? `translateX(${offset}px) rotate(${offset / 24}deg)` : undefined }}
      onPointerDown={e => {
        if (busy || e.button !== 0 || !e.isPrimary) return;
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => { if (drag.current?.id === e.pointerId) setOffset(e.clientX - drag.current.x); }}
      onPointerUp={e => {
        const start = drag.current;
        if (start?.id !== e.pointerId) return;
        drag.current = null; setOffset(0);
        const dx = e.clientX - start.x, dy = e.clientY - start.y;
        if (!busy && Math.abs(dx) > e.currentTarget.offsetWidth / 3 && Math.abs(dx) > Math.abs(dy)) choose(dx > 0);
      }}
      onPointerCancel={() => { drag.current = null; setOffset(0); }}
      onLostPointerCapture={() => { drag.current = null; setOffset(0); }}>
      {asOwner && (photo ? <img className="avatar-photo" draggable={false} src={photo} alt=""/> :
        <span className={'avatar-photo match-avatar-' + (card.avatar || 'initiale')} aria-hidden="true">{symbols[card.avatar || ''] || card.title.charAt(0).toUpperCase()}</span>)}
      <span className="note">{card.keywordMatch ? 'Mots-clés en commun' : 'À découvrir'}</span>
      <h3>{card.title}</h3>
      {card.headline && <strong>{card.headline}</strong>}
      {meta && <p className="note">{meta}</p>}
      {card.description && <p>{card.description}</p>}
      {!!card.skills?.length && <p>{card.skills.map(skill => <span className="tag" key={skill}>{skill}</span>)}</p>}
    </article>
    <div className="match-actions">
      <button className="btn secondary" type="button" disabled={busy} onClick={() => choose(false)}>Passer</button>
      <button className="btn secondary" type="button" disabled={busy} onClick={open}>{asOwner ? 'Voir le profil' : 'Voir la demande'}</button>
      <button className="btn" type="button" disabled={busy} onClick={() => choose(true)}>Ça m’intéresse</button>
    </div>
  </div>;
}
