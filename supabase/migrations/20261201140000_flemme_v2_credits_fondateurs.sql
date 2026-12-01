-- Crédits fondateurs réels (1er déc. 2026, demande de Ben, recommandation n° 4 de la v2.5.0).
-- S'applique après 20261201120000_flemme_v2_bareme.sql. Additif : une table, des fonctions et des déclencheurs nouveaux ;
-- aucune table ni colonne existante n'est modifiée, et public.flemme_mobile_api n'est pas remplacée (point d'entrée à part :
-- public.flemme_credits).
--
-- Règles (arbitrage A-02 du 26/11/2026, montant ramené à 50 crédits par Ben le 01/12/2026) :
--   - 1 crédit = 1 € fictif pendant la bêta. Les montants sont en centimes de crédit, comme les prix (5000 = 50 crédits).
--   - 50 crédits offerts une fois par compte confirmé, à la première consultation du solde ou au premier paiement.
--   - À la seconde signature, le paiement simulé (payment_mode = 'simulation') débite le déposant du total
--     (prix + frais du barème). Solde insuffisant : le paiement est refusé.
--   - À la fin de la mission (statut « completed »), le Brigadier reçoit le prix ; les frais Flemme sont détruits.
--   - Paiement remboursé (statut « refunded ») : le total revient au déposant.
--   - Recharge par l'équipe sur demande (admins à l'adresse confirmée), 500 crédits au plus par recharge.
--   - Ni achat, ni transfert entre membres, jamais convertis en euros.
--
-- Interrupteur : flag « espace.credits » (packages/shared/src/flags.ts). Comme pour le mode pré-bêta, la base n'applique
-- les crédits que sur une ligne explicite « tous » dans flemme_v2.feature_flags pour l'environnement serveur
-- (flemme_v2.settings.flag_environment) : régler /admin › Fonctionnalités › « Crédits fondateurs » sur « Tout le monde ».
-- Sans cette ligne, rien ne change : le paiement simulé reste gratuit et aucun crédit n'est écrit.

create table flemme_v2.credits (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  montant integer not null check (montant <> 0 and montant between -10000000 and 10000000),
  motif text not null check (motif in ('bienvenue', 'paiement', 'versement', 'remboursement', 'recharge')),
  task_id uuid references flemme_v2.tasks(id) on delete set null,
  payment_id text references flemme_v2.payments(checkout_session_id) on delete set null,
  note text check (note is null or char_length(note) <= 200),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp()
);
create index credits_user on flemme_v2.credits (user_id, created_at desc);
-- Une seule bienvenue par compte ; un seul débit, versement ou remboursement par paiement.
create unique index credits_bienvenue_unique on flemme_v2.credits (user_id) where motif = 'bienvenue';
create unique index credits_paiement_unique on flemme_v2.credits (payment_id, motif) where motif in ('paiement', 'versement', 'remboursement');
alter table flemme_v2.credits enable row level security;
revoke all on flemme_v2.credits from public, anon, authenticated;

-- Montant offert à l'ouverture (même valeur que CREDITS_FONDATEURS.soldeInitial × valeurFictive dans packages/shared/src/bareme.ts).
create function flemme_v2.credits_bienvenue_montant()
returns integer language sql immutable set search_path = '' as $$ select 5000 $$;

create function flemme_v2.credits_actifs()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from flemme_v2.feature_flags f
    where f.key = 'espace.credits' and f.state = 'tous'
      and f.environment = coalesce((select s.flag_environment from flemme_v2.settings s limit 1), 'prod'));
$$;

create function flemme_v2.credits_solde(p_user uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce(sum(montant), 0)::integer from flemme_v2.credits where user_id = p_user;
$$;

-- Bienvenue, une fois, pour un compte confirmé (sans effet si les crédits sont éteints).
create function flemme_v2.credits_ouvrir(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null or not flemme_v2.credits_actifs() then return; end if;
  if not exists(select 1 from auth.users where id = p_user and email_confirmed_at is not null) then return; end if;
  insert into flemme_v2.credits (user_id, montant, motif, note)
  values (p_user, flemme_v2.credits_bienvenue_montant(), 'bienvenue', 'Crédits fondateurs offerts')
  on conflict (user_id) where motif = 'bienvenue' do nothing;
end $$;

-- 1. Paiement simulé à la signature : solde vérifié avant l'écriture du paiement, débit juste après.
create function flemme_v2.credits_paiement_avant()
returns trigger language plpgsql security definer set search_path = '' as $$
declare solde integer;
begin
  if new.stage <> 'signature' or new.status <> 'paid' or new.checkout_session_id not like 'sim\_%' or new.payer_id is null
     or not flemme_v2.credits_actifs() then
    return new;
  end if;
  perform flemme_v2.credits_ouvrir(new.payer_id);
  solde := flemme_v2.credits_solde(new.payer_id);
  if solde < new.total then
    raise exception 'Crédits fondateurs insuffisants : il faut % crédits, votre solde est de % crédits. Demandez une recharge à l''équipe depuis l''aide.',
      replace(to_char(new.total / 100.0, 'FM999999990.00'), '.', ','), replace(to_char(solde / 100.0, 'FM999999990.00'), '.', ',') using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger credits_paiement_avant before insert on flemme_v2.payments
  for each row execute function flemme_v2.credits_paiement_avant();

create function flemme_v2.credits_paiement_apres()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.stage = 'signature' and new.status = 'paid' and new.checkout_session_id like 'sim\_%' and new.payer_id is not null
     and flemme_v2.credits_actifs() then
    insert into flemme_v2.credits (user_id, montant, motif, task_id, payment_id, note)
    values (new.payer_id, -new.total, 'paiement', new.task_id, new.checkout_session_id, 'Mission payée en crédits, bloqués jusqu''à la validation')
    on conflict do nothing;
    insert into flemme_v2.events (task_id, actor_id, kind, label) values (new.task_id, new.payer_id, 'online_payment',
      'Paiement en crédits fondateurs : ' || replace(to_char(new.total / 100.0, 'FM999999990.00'), '.', ',') || ' crédits bloqués jusqu''à la validation');
  end if;
  return null;
end $$;
create trigger credits_paiement_apres after insert on flemme_v2.payments
  for each row execute function flemme_v2.credits_paiement_apres();

-- 2. Remboursement d'un paiement débité en crédits : le total revient au déposant.
create function flemme_v2.credits_remboursement()
returns trigger language plpgsql security definer set search_path = '' as $$
declare debit flemme_v2.credits;
begin
  if new.status = 'refunded' and old.status <> 'refunded' then
    select * into debit from flemme_v2.credits where payment_id = new.checkout_session_id and motif = 'paiement';
    if found and not exists(select 1 from flemme_v2.credits where payment_id = new.checkout_session_id and motif = 'versement') then
      insert into flemme_v2.credits (user_id, montant, motif, task_id, payment_id, note)
      values (debit.user_id, -debit.montant, 'remboursement', debit.task_id, debit.payment_id, 'Paiement remboursé en crédits')
      on conflict do nothing;
    end if;
  end if;
  return null;
end $$;
create trigger credits_remboursement after update of status on flemme_v2.payments
  for each row execute function flemme_v2.credits_remboursement();

-- 3. Fin de mission : le Brigadier retenu reçoit le prix (part « payout ») ; les frais Flemme ne sont versés à personne.
create function flemme_v2.credits_versement()
returns trigger language plpgsql security definer set search_path = '' as $$
declare pay flemme_v2.payments; brigadier uuid;
begin
  if new.status = 'completed' and old.status <> 'completed' then
    select p.* into pay from flemme_v2.payments p
      join flemme_v2.credits c on c.payment_id = p.checkout_session_id and c.motif = 'paiement'
      where p.task_id = new.id and p.stage = 'signature' and p.status = 'paid' limit 1;
    if not found then return null; end if;
    select o.brigadier_id into brigadier from flemme_v2.offers o where o.id = new.accepted_offer_id;
    if brigadier is null or pay.payout <= 0 then return null; end if;
    insert into flemme_v2.credits (user_id, montant, motif, task_id, payment_id, note)
    values (brigadier, pay.payout, 'versement', new.id, pay.checkout_session_id, 'Mission validée : prix versé en crédits')
    on conflict do nothing;
  end if;
  return null;
end $$;
create trigger credits_versement after update of status on flemme_v2.tasks
  for each row execute function flemme_v2.credits_versement();

-- 4. Point d'entrée.
--   credits          → { actif, solde, bienvenue, mouvements: [...] } (50 derniers, le plus récent d'abord)
--   credits_recharge → { solde } ; admins seulement ; données : email, credits (entier de 1 à 500), note
create function flemme_v2.credits_api(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); cible uuid; n integer; actif boolean := flemme_v2.credits_actifs();
begin
  if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false) or
    not exists(select 1 from auth.users where id = uid and email_confirmed_at is not null) then
    raise exception 'Connexion avec un compte confirmé requise' using errcode = '42501';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'Données invalides'; end if;

  if p_action = 'credits' then
    perform flemme_v2.credits_ouvrir(uid);
    return jsonb_build_object('actif', actif, 'solde', flemme_v2.credits_solde(uid),
      'bienvenue', flemme_v2.credits_bienvenue_montant(),
      'mouvements', coalesce((select jsonb_agg(m order by m->>'at' desc) from (
        select jsonb_build_object('id', c.id, 'montant', c.montant, 'motif', c.motif, 'taskId', c.task_id,
          'taskTitle', t.title, 'note', c.note, 'at', c.created_at) m
        from flemme_v2.credits c left join flemme_v2.tasks t on t.id = c.task_id
        where c.user_id = uid order by c.created_at desc, c.id desc limit 50) x), '[]'::jsonb));

  elsif p_action = 'credits_recharge' then
    if not exists(select 1 from flemme_v2.admins where user_id = uid) then
      raise exception 'Réservé à l''équipe Flemme' using errcode = '42501';
    end if;
    if not actif then raise exception 'Les crédits fondateurs sont éteints dans cet environnement'; end if;
    if jsonb_typeof(p_data->'credits') <> 'number' or (p_data->>'credits')::numeric <> trunc((p_data->>'credits')::numeric) then
      raise exception 'Nombre de crédits invalide';
    end if;
    n := (p_data->>'credits')::integer;
    if n < 1 or n > 500 then raise exception 'Une recharge va de 1 à 500 crédits'; end if;
    select id into cible from auth.users where lower(email) = lower(btrim(coalesce(p_data->>'email', ''))) and email_confirmed_at is not null;
    if cible is null then raise exception 'Aucun compte confirmé à cette adresse'; end if;
    perform flemme_v2.credits_ouvrir(cible);
    insert into flemme_v2.credits (user_id, montant, motif, note, created_by)
    values (cible, n * 100, 'recharge', left(coalesce(nullif(btrim(p_data->>'note'), ''), 'Recharge par l''équipe Flemme'), 200), uid);
    return jsonb_build_object('solde', flemme_v2.credits_solde(cible));
  end if;
  raise exception 'Action inconnue';
end $$;

create function public.flemme_credits(p_action text, p_data jsonb default '{}')
returns jsonb language sql security invoker set search_path = '' as $$
  select flemme_v2.credits_api(p_action, p_data);
$$;

revoke all on function flemme_v2.credits_bienvenue_montant(), flemme_v2.credits_actifs(), flemme_v2.credits_solde(uuid),
  flemme_v2.credits_ouvrir(uuid), flemme_v2.credits_paiement_avant(), flemme_v2.credits_paiement_apres(),
  flemme_v2.credits_remboursement(), flemme_v2.credits_versement(), flemme_v2.credits_api(text, jsonb),
  public.flemme_credits(text, jsonb) from public, anon, authenticated;
grant execute on function flemme_v2.credits_api(text, jsonb), public.flemme_credits(text, jsonb) to authenticated;
