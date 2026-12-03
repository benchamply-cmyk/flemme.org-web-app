import { useEffect, useRef, useState } from 'react';
import { CATEGORIES, MODES, RemoteGateway } from '../../../../packages/shared/src/index.ts';
import type { Option, Task } from '../../../../packages/shared/src/index.ts';
import { session } from '../session.ts';
import type { Ctx } from './contexte.ts';
import './match.css';

type Filter = { category: string; mode: string; keywords: string };
type Preferences = Filter & { visible: boolean; avatar: string; headline: string };
type Match = { taskId: string; title: string; asOwner: boolean; memberId: string; name: string };
type Overview = { own: { id: string; title: string; publicTitle?: string }[]; favorites?: { taskId: string; title: string; matched: boolean }[]; preferences: Preferences; matches: Match[] };
type Card = {
  id: string; title: string; description: string | null; headline?: string; skills?: string[];
  category?: string; mode?: string; place?: string; avatar?: string; photoPath?: string; keywordMatch: boolean; example?: boolean;
};

const guestKey = 'flemme.coup-de-flemme.favoris';
function guestLikes(): Card[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(guestKey) || '[]');
    return Array.isArray(saved) ? saved.filter(c => typeof c?.id === 'string' && typeof c?.title === 'string').slice(0, 2) : [];
  } catch { return []; }
}
function saveGuestLikes(cards: Card[]) {
  try { localStorage.setItem(guestKey, JSON.stringify(cards)); } catch { /* Le navigateur peut désactiver son stockage. */ }
}
const motivs = [
  { label: 'Passer un coup de fil', keywords: 'appeler téléphone relance' },
  { label: 'Débloquer un dossier', keywords: 'dossier SAV remboursement relance' },
  { label: 'Dénicher la bonne annonce', keywords: 'annonce comparer trouver' },
];
const emptyFilter: Filter = { category: '', mode: '', keywords: '' };
const avatars = [
  { value: 'initiale', label: 'Mon initiale' }, { value: 'photo', label: 'Ma photo de profil' },
  { value: 'menthe', label: 'Feuille' }, { value: 'soleil', label: 'Soleil' }, { value: 'nuit', label: 'Lune' },
];
const symbols: Record<string, string> = { menthe: '✳', soleil: '☀', nuit: '☾' };

export function MatchFlemmes({ state, go, place, owner = false, dedicated = false }: Ctx & { owner?: boolean; dedicated?: boolean }) {
  const [open, setOpen] = useState(false);
  const gateway = state.gateway;
  // La découverte et les choix réciproques utilisent les comptes confirmés de Flemme.
  if (!(gateway instanceof RemoteGateway)) return null;
  if (dedicated) return <><a href="/flemmes" className="btn secondary">Recherche classique</a> <a className="btn secondary" href={place.favoris ? "/coup-de-flemme" : "/favoris"}>{place.favoris ? "Reprendre le Match" : "Mes flemmes de côté"}</a><MatchPanel gateway={gateway} go={go} initialSide="brigadier" favoris={place.favoris}/></>;
  return <section className="match" aria-label="Coup de flemme">
    <button className="btn secondary" type="button" aria-expanded={open} onClick={() => setOpen(v => !v)}>
      {open ? 'Fermer le Match' : 'Ouvrir le Match'}
    </button>
    {open && <MatchPanel key={state.actorId} gateway={gateway} go={go} initialSide={owner ? 'owner' : 'brigadier'}/>}
  </section>;
}

function MatchPanel({ gateway, go, initialSide, favoris }: { gateway: RemoteGateway; go: Ctx['go']; initialSide: 'brigadier' | 'owner'; favoris?: boolean }) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [side, setSide] = useState(initialSide);
  const [guest, setGuest] = useState(guestLikes);
  const [taskId, setTaskId] = useState('');
  const [draftFilter, setDraftFilter] = useState<Filter>(emptyFilter);
  const [filter, setFilter] = useState<Filter>(emptyFilter);
  const [passes, setPasses] = useState(0);
  const [lastPass, setLastPass] = useState<{ taskId: string; memberId?: string } | null>(null);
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
  const canBrowse = !favoris && !!overview && (side === 'owner' ? !!selected : overview.preferences.visible);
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
    setSide(next); setLastPass(null); setPasses(0);
    const saved = next === 'brigadier' ? overview?.preferences : undefined;
    const defaults = saved ? { category: saved.category, mode: saved.mode, keywords: saved.keywords } : emptyFilter;
    setDraftFilter(defaults); setFilter(defaults); setError(''); setNotice('');
  }

  const card = canBrowse && loadedKey === feedKey ? cards[0] : undefined;
  function choose(interest: boolean) {
    if (!card) return;
    void run(async () => {
      const pair = side === 'owner' ? { taskId: selected, memberId: card.id } : { taskId: card.id };
      const result = await call('choose', { ...pair, interest });
      setLastPass(interest ? null : pair); setPasses(previous => interest ? 0 : previous + 1);
      setCards(previous => previous.filter(c => c.id !== card.id));
      if (cards.length === 1) setRefresh(v => v + 1);
      setNotice(result.matched ? 'C’est un match. Votre corvée a trouvé quelqu’un.' :
        interest ? 'Votre intérêt est enregistré. Un match apparaîtra si l’autre membre est aussi intéressé.' : 'Carte passée.');
      if (interest) setOverview(await call('overview'));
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
    <h1 className="heading">{favoris ? "Mes flemmes de côté" : "Coup de flemme"}</h1>
    <p>Consultez les suggestions, puis passez ou signalez votre intérêt. Le match apparaît quand vous êtes tous les deux intéressés par la même demande.</p>
    {error && <p className="alert" role="alert">{error}</p>}
    <p className="note" role="status">{notice}</p>
    {loading && <p role="status">Chargement du Match…</p>}
    {!overview && !loading && <button className="btn secondary" type="button" onClick={() => void run(async () => {
      const value: Overview = await call('overview'); setOverview(value); setPreferences(value.preferences);
    })} disabled={pending}>Réessayer</button>}
    {favoris && overview && <>
      {guest.length > 0 && <><h2 className="section-title">Vos cartes gardées avant connexion</h2>
        {guest.map(item => <article className="card" key={item.id}><strong>{item.title}</strong>
          <span className="tag">{item.example ? 'Exemple de démonstration' : 'Gardée'}</span>
          {!item.example && <button className="btn" type="button" disabled={pending || !overview.preferences.visible} onClick={() => void run(async () => {
            const result = await call('choose', { taskId: item.id, interest: true });
            const remaining = guest.filter(c => c.id !== item.id);
            setGuest(remaining); saveGuestLikes(remaining); setOverview(await call('overview'));
            setNotice(result.matched ? 'C’est un match. Votre corvée a trouvé quelqu’un.' : 'Intérêt envoyé.');
          })}>Confirmer mon intérêt</button>}
        </article>)}
        {!overview.preferences.visible && guest.some(item => !item.example) && <p>Activez votre profil Brigadier dans <a href="/coup-de-flemme">Coup de flemme</a> pour confirmer votre intérêt.</p>}
      </>}
      {(overview.favorites || []).map(item => <article className="card" key={item.taskId}><strong>{item.title}</strong>
        <span className="tag">{item.matched ? 'Match ! · Double motiv’' : 'Intérêt envoyé'}</span>
        <button className="btn secondary" type="button" disabled={pending} onClick={() => openTask(item.taskId)}>
          {item.matched ? 'Proposer mon aide' : 'Voir la demande'}
        </button>
      </article>)}
      {!guest.length && !overview.favorites?.length && <p>Vos prochains coups de flemme apparaîtront ici.</p>}
    </>}
    {overview && preferences && !favoris && <>
      <div className="puces" role="group" aria-label="Votre rôle dans le Match">
        <button className="puce" type="button" aria-pressed={side === 'owner'} disabled={pending} onClick={() => switchSide('owner')}>Je délègue</button>
        <button className="puce" type="button" aria-pressed={side === 'brigadier'} disabled={pending} onClick={() => switchSide('brigadier')}>Je résous</button>
      </div>
      {side === 'owner' && (overview.own.length ? <div className="field">
        <label htmlFor="match-task">Pour quelle demande ?</label>
        <select id="match-task" disabled={pending} value={selected} onChange={e => { setLastPass(null); setPasses(0); setTaskId(e.target.value); }}>
          {overview.own.map(task => <option key={task.id} value={task.id}>{task.title}</option>)}
        </select>
        <PublicTitle key={selected} title={overview.own.find(t => t.id === selected)?.publicTitle || ''} disabled={pending} save={title => void run(async () => {
          await call('public_title', { taskId: selected, title });
          setOverview(await call('overview'));
          setNotice(title ? 'Aperçu public enregistré.' : 'Aperçu public retiré.');
        })}/>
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
        {side === 'brigadier' && <div className="puces" role="group" aria-label="Aujourd’hui, j’ai la motiv’ pour">
          <strong>Aujourd’hui, j’ai la motiv’ pour…</strong>
          {motivs.map(item => <button key={item.label} type="button" className="puce" disabled={pending} onClick={() => {
            const next = { ...emptyFilter, keywords: item.keywords }; setFilter(next); setDraftFilter(next);
          }}>{item.label}</button>)}
        </div>}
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
      {lastPass && <button className="btn secondary" type="button" disabled={pending} onClick={() => void run(async () => {
        await call('undo_pass', lastPass);
        setLastPass(null); setPasses(0); setRefresh(v => v + 1);
      })}>Annuler le dernier passage</button>}
      {passes >= 3 && side === 'brigadier' && <div className="puces" aria-label="Affiner après plusieurs passages">
        <button className="puce" type="button" disabled={pending} onClick={() => {
          const next = { ...draftFilter, mode: 'distance' }; setDraftFilter(next); setFilter(next); setPasses(0);
        }}>Trop loin · À distance</button>
        <button className="puce" type="button" disabled={pending} onClick={() => {
          setDraftFilter(emptyFilter); setFilter(emptyFilter); setRefresh(v => v + 1); setPasses(0);
        }}>Pas mon truc · Élargir</button>
      </div>}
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

function SwipeCard({ card, asOwner, busy, choose, open }: { card: Card; asOwner: boolean; busy: boolean; choose: (interest: boolean) => void; open?: () => void }) {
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
      <span className="note">{card.keywordMatch ? 'Pourquoi cette carte ? Des mots-clés en commun avec votre recherche ou votre profil.' : 'Hors de vos habitudes, mais dans vos cordes ?'}</span>
      <h3>{card.title}</h3>
      {card.headline && <strong>{card.headline}</strong>}
      {meta && <p className="note">{meta}</p>}
      {card.description && <p>{card.description}</p>}
      {!!card.skills?.length && <p>{card.skills.map(skill => <span className="tag" key={skill}>{skill}</span>)}</p>}
    </article>
    <div className="match-actions">
      <button className="btn secondary" type="button" disabled={busy} onClick={() => choose(false)}>Passer</button>
      {open && <button className="btn secondary" type="button" disabled={busy} onClick={open}>{asOwner ? 'Voir le profil' : 'Voir la demande'}</button>}
      <button className="btn" type="button" disabled={busy} onClick={() => choose(true)}>Ça m’intéresse</button>
    </div>
  </div>;
}

function PublicTitle({ title, disabled, save }: { title: string; disabled: boolean; save: (title: string) => void }) {
  const [value, setValue] = useState(title);
  return <details>
    <summary>Montrer un aperçu aux visiteurs</summary>
    <label htmlFor="match-public-title">Titre public sans nom ni coordonnées</label>
    <input id="match-public-title" value={value} maxLength={100} onChange={e => setValue(e.target.value)}/>
    <button className="btn secondary" type="button" disabled={disabled || value.trim() === title} onClick={() => save(value.trim())}>
      {value.trim() ? 'Enregistrer l’aperçu public' : 'Retirer l’aperçu public'}
    </button>
  </details>;
}

const examples: Card[] = [
  { id: 'colis', title: 'Mon colis a pris un congé sabbatique', description: 'Relancer le vendeur et résumer sa réponse · 25 €', category: 'administratif', mode: 'distance', keywordMatch: false },
  { id: 'etagere', title: 'Mon étagère ne veut pas grandir', description: 'Monter une étagère en kit, sans perçage · 45 €', category: 'maison', mode: 'sur_place', place: 'Aix-en-Provence', keywordMatch: false },
  { id: 'tableur', title: 'Mon tableur a inventé sa propre logique', description: 'Dédoublonner et remettre en forme 120 lignes · 55 €', category: 'numerique', mode: 'distance', keywordMatch: false },
].map(card => ({ ...card, example: true }));

export function ApercuCoupDeFlemme({ favoris = false }: { favoris?: boolean }) {
  const [index, setIndex] = useState(0);
  const [liked, setLiked] = useState(guestLikes);
  const [live, setLive] = useState<Card[]>([]);
  useEffect(() => {
    if (favoris) return;
    const url = import.meta.env.VITE_SUPABASE_URL, key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) return;
    const controller = new AbortController();
    void fetch(url.replace(/\/$/, '') + '/rest/v1/rpc/flemme_match_public', {
      method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: '{}', signal: controller.signal,
    }).then(r => r.ok ? r.json() : []).then(cards => { if (!controller.signal.aborted && Array.isArray(cards) && cards.length) { setLive(cards); setIndex(0); } }).catch(() => {});
    return () => controller.abort();
  }, [favoris]);
  const [notice, setNotice] = useState('');
  const cards = live.length ? live : examples;
  const card = cards[index];
  function choose(interest: boolean) {
    if (!card) return;
    if (interest && liked.length >= 2 && !liked.some(item => item.id === card.id)) {
      setNotice('Vous avez utilisé vos deux likes de découverte. Connectez-vous pour découvrir les vraies demandes et proposer votre aide.');
      return;
    }
    if (interest && !liked.some(item => item.id === card.id)) { const next = [...liked, card]; setLiked(next); saveGuestLikes(next); }
    setNotice(interest ? 'Flemme gardée sur ce navigateur.' : 'Carte passée.');
    setIndex(index + 1);
  }
  return <section className="match">
    <h1 className="heading">{favoris ? 'Mes flemmes de côté' : 'Coup de flemme'}</h1>
    <p>Glissez à droite si cette corvée est votre genre. Deux likes sont disponibles avant la connexion.</p>
    <p><a className="btn secondary" href="/resoudre#recherche-classique">Recherche classique</a> <a className="btn secondary" href={favoris ? "/coup-de-flemme" : "/favoris"}>{favoris ? "Continuer à explorer" : "Mes flemmes de côté"}</a></p>
    {!favoris && !live.length && <p className="note">Vous explorez des exemples fictifs.</p>}
    {!favoris && (card ? <SwipeCard key={card.id} card={card} asOwner={false} busy={false} choose={choose}/> :
      <button type="button" className="btn secondary" onClick={() => { setIndex(0); setNotice(''); }}>Revoir les cartes</button>)}
    <p className="note" role="status">{notice}</p>
    {liked.length >= 2 && <p><a href="#connexion-coup-de-flemme" className="btn">Créer un compte ou me connecter</a></p>}
    {favoris && (liked.length ? <ul>{liked.map(item => <li key={item.id}>{item.title} · {item.example ? 'Exemple' : 'Gardée'}</li>)}</ul> : <p>Aucune flemme de côté pour le moment.</p>)}
    {!favoris && index > 0 && <button className="btn secondary" type="button" onClick={() => {
      const previous = cards[index - 1]; const next = liked.filter(item => item.id !== previous.id);
      setLiked(next); saveGuestLikes(next); setIndex(index - 1); setNotice('');
    }}>Annuler le dernier swipe</button>}
  </section>;
}
