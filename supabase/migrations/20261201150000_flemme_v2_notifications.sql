-- Notifications e-mail aux membres (1er déc. 2026, demande de Ben, recommandation n° 5 de la v2.5.0).
-- S'applique après 20261201120000_flemme_v2_bareme.sql. Additif : une table, des fonctions et des déclencheurs nouveaux ;
-- aucune table ni colonne existante n'est modifiée, public.flemme_mobile_api n'est pas remplacée.
--
-- Chaque moment clé d'une mission écrit une notification, puis l'envoie à la fonction Netlify /api/alerte, avec la même
-- adresse et le même secret que les alertes de l'équipe (Vault : flemme_alerte_url, flemme_alerte_secret) : aucun
-- nouveau secret. La fonction reconnaît source = 'flemme_v2_membre' et écrit au membre (Resend). Un envoi raté ne bloque
-- jamais l'action du membre : l'erreur est notée sur la notification.
--
--   proposition   au déposant    une proposition validée arrive sur sa demande ouverte
--   retenue       au Brigadier   sa proposition est retenue
--   accord_pret   aux deux       l'accord est validé, prêt à signer
--   a_signer      à l'autre      l'un a signé, c'est au tour de l'autre
--   accord_signe  aux deux       l'accord est signé par les deux (le déposant est invité à payer via Flemme)
--   livree        au déposant    la mission est déclarée livrée : 7 jours pour confirmer ou signaler
--   validee       au Brigadier   la mission est validée, le paiement est libéré
--   recherche     au membre      une demande publiée correspond à une de ses recherches enregistrées
--                                (catégorie, lieu de travail, ville, mots ; au plus un e-mail par recherche et par 24 h)
-- Une clé unique par notification évite tout doublon (accord renvoyé, proposition modifiée…).
--
-- Interrupteur : flag « notifications.email » (packages/shared/src/flags.ts). Comme espace.pre_beta, la base n'écrit
-- de notifications que sur une ligne explicite « tous » dans flemme_v2.feature_flags pour l'environnement serveur :
-- régler /admin › Fonctionnalités › « E-mails aux membres » sur « Tout le monde ». Sans elle, rien n'est écrit ni envoyé.

create table flemme_v2.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('proposition', 'retenue', 'accord_pret', 'a_signer', 'accord_signe', 'livree', 'validee', 'recherche')),
  task_id uuid references flemme_v2.tasks(id) on delete set null,
  search_id uuid references flemme_v2.saved_searches(id) on delete set null,
  cle text not null unique check (char_length(cle) <= 200),
  payload jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  dispatched_at timestamptz,
  error text
);
create index notifications_recent on flemme_v2.notifications (id desc);
create index notifications_search on flemme_v2.notifications (search_id, created_at desc) where search_id is not null;
alter table flemme_v2.notifications enable row level security;
revoke all on flemme_v2.notifications from public, anon, authenticated;

create function flemme_v2.notifications_actives()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from flemme_v2.feature_flags f
    where f.key = 'notifications.email' and f.state = 'tous'
      and f.environment = coalesce((select s.flag_environment from flemme_v2.settings s limit 1), 'prod'));
$$;

-- Envoi vers /api/alerte (même chemin que flemme_v2.dispatch_alert). Toute erreur est notée, jamais levée.
create function flemme_v2.envoyer_notification(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare n flemme_v2.notifications; target text; secret text;
begin
  select * into n from flemme_v2.notifications where id = p_id;
  if not found then return; end if;
  select decrypted_secret into target from vault.decrypted_secrets where name = 'flemme_alerte_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'flemme_alerte_secret';
  if target is null or secret is null or target !~ '^https://' then
    update flemme_v2.notifications set error = 'Notifications non configurées : secrets Vault manquants' where id = p_id;
    return;
  end if;
  perform net.http_post(
    url := target,
    body := jsonb_build_object('source', 'flemme_v2_membre', 'id', n.id, 'kind', n.kind, 'task_id', n.task_id, 'payload', n.payload, 'created_at', n.created_at),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-alerte-secret', secret)
  );
  update flemme_v2.notifications set dispatched_at = clock_timestamp(), error = null where id = p_id;
exception when others then
  update flemme_v2.notifications set error = left(sqlerrm, 300) where id = p_id;
end $$;

-- Écrit (une fois par clé) et envoie. Membre à l'adresse confirmée seulement ; rien si le flag n'est pas « tous ».
create function flemme_v2.notifier(p_user uuid, p_kind text, p_task uuid, p_cle text, p_payload jsonb, p_search uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare mail text; new_id bigint;
begin
  if p_user is null or not flemme_v2.notifications_actives() then return; end if;
  select email into mail from auth.users where id = p_user and email_confirmed_at is not null;
  if mail is null then return; end if;
  insert into flemme_v2.notifications (user_id, kind, task_id, search_id, cle, payload)
  values (p_user, p_kind, p_task, p_search, p_cle,
          p_payload || jsonb_build_object('to', mail, 'name', flemme_v2.display_name(p_user)))
  on conflict (cle) do nothing returning id into new_id;
  if new_id is not null then perform flemme_v2.envoyer_notification(new_id); end if;
end $$;

-- 1. Proposition validée sur une demande ouverte → déposant.
create function flemme_v2.notifier_offre()
returns trigger language plpgsql security definer set search_path = '' as $$
declare t flemme_v2.tasks;
begin
  if new.review = 'approved' and (tg_op = 'INSERT' or old.review is distinct from 'approved') then
    select * into t from flemme_v2.tasks where id = new.task_id;
    if found and t.status = 'open' and new.brigadier_id is distinct from t.owner_id then
      perform flemme_v2.notifier(t.owner_id, 'proposition', t.id, 'proposition:' || new.id,
        jsonb_build_object('title', t.title, 'amount', new.amount, 'brigadier', flemme_v2.display_name(new.brigadier_id)));
    end if;
  end if;
  return null;
end $$;
create trigger notifier_offre after insert or update of review on flemme_v2.offers
  for each row execute function flemme_v2.notifier_offre();

-- 2. Mission : proposition retenue, livraison, validation ; demande publiée → recherches enregistrées.
create function flemme_v2.notifier_tache()
returns trigger language plpgsql security definer set search_path = '' as $$
declare brigadier uuid; s flemme_v2.saved_searches; texte text;
begin
  if new.accepted_offer_id is not null then
    select o.brigadier_id into brigadier from flemme_v2.offers o where o.id = new.accepted_offer_id;
  end if;
  if tg_op = 'UPDATE' then
    if new.status = 'assigned' and old.status = 'open' then
      perform flemme_v2.notifier(brigadier, 'retenue', new.id, 'retenue:' || new.id, jsonb_build_object('title', new.title, 'owner', flemme_v2.display_name(new.owner_id)));
    end if;
    if new.delivered_at is not null and old.delivered_at is null then
      perform flemme_v2.notifier(new.owner_id, 'livree', new.id, 'livree:' || new.id, jsonb_build_object('title', new.title, 'brigadier', flemme_v2.display_name(brigadier)));
    end if;
    if new.status = 'completed' and old.status <> 'completed' then
      perform flemme_v2.notifier(brigadier, 'validee', new.id, 'validee:' || new.id,
        jsonb_build_object('title', new.title, 'viaFlemme', new.payment_mode <> 'direct'));
    end if;
  end if;

  if new.status = 'open' and new.review = 'published' and (tg_op = 'INSERT' or old.review is distinct from 'published')
     and flemme_v2.notifications_actives() then
    texte := lower(coalesce(new.title, '') || ' ' || coalesce(new.details, ''));
    for s in select x.* from flemme_v2.saved_searches x where x.owner_id <> new.owner_id loop
      continue when nullif(s.filter->>'category', '') is not null and s.filter->>'category' is distinct from new.category;
      continue when nullif(s.filter->>'mode', '') is not null and s.filter->>'mode' <> 'les_deux'
        and new.work_mode is distinct from 'les_deux' and s.filter->>'mode' is distinct from new.work_mode;
      continue when nullif(s.filter->>'place', '') is not null and position(lower(s.filter->>'place') in lower(coalesce(new.place, ''))) = 0;
      continue when nullif(s.filter->>'q', '') is not null and position(lower(s.filter->>'q') in texte) = 0;
      continue when exists(select 1 from flemme_v2.notifications n where n.search_id = s.id and n.created_at > clock_timestamp() - interval '24 hours');
      perform flemme_v2.notifier(s.owner_id, 'recherche', new.id, 'recherche:' || s.id || ':' || new.id,
        jsonb_build_object('title', new.title, 'label', s.label, 'place', new.place, 'budget', new.budget), s.id);
    end loop;
  end if;
  return null;
end $$;
create trigger notifier_tache after insert or update on flemme_v2.tasks
  for each row execute function flemme_v2.notifier_tache();

-- 3. Accord : prêt à signer, à votre tour de signer, signé.
create function flemme_v2.notifier_accord()
returns trigger language plpgsql security definer set search_path = '' as $$
declare t flemme_v2.tasks; brigadier uuid; p jsonb; v text := coalesce(new.version, 1)::text;
begin
  select * into t from flemme_v2.tasks where id = new.task_id;
  if not found then return null; end if;
  select o.brigadier_id into brigadier from flemme_v2.offers o where o.id = t.accepted_offer_id;
  p := jsonb_build_object('title', t.title, 'owner', flemme_v2.display_name(t.owner_id), 'brigadier', flemme_v2.display_name(brigadier));
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
    perform flemme_v2.notifier(t.owner_id, 'accord_pret', t.id, 'accord_pret:' || t.id || ':' || v || ':d', p);
    perform flemme_v2.notifier(brigadier, 'accord_pret', t.id, 'accord_pret:' || t.id || ':' || v || ':b', p);
  end if;
  if new.status <> 'signed' and tg_op = 'UPDATE' then
    if new.owner_signed_at is not null and old.owner_signed_at is null and new.brigadier_signed_at is null then
      perform flemme_v2.notifier(brigadier, 'a_signer', t.id, 'a_signer:' || t.id || ':' || v || ':b', p);
    elsif new.brigadier_signed_at is not null and old.brigadier_signed_at is null and new.owner_signed_at is null then
      perform flemme_v2.notifier(t.owner_id, 'a_signer', t.id, 'a_signer:' || t.id || ':' || v || ':d', p);
    end if;
  end if;
  if new.status = 'signed' and (tg_op = 'INSERT' or old.status is distinct from 'signed') then
    perform flemme_v2.notifier(t.owner_id, 'accord_signe', t.id, 'accord_signe:' || t.id || ':d',
      p || jsonb_build_object('payer', t.payment_mode <> 'direct'));
    perform flemme_v2.notifier(brigadier, 'accord_signe', t.id, 'accord_signe:' || t.id || ':b', p || jsonb_build_object('payer', false));
  end if;
  return null;
end $$;
create trigger notifier_accord after insert or update on flemme_v2.agreements
  for each row execute function flemme_v2.notifier_accord();

revoke all on function flemme_v2.notifications_actives(), flemme_v2.envoyer_notification(bigint),
  flemme_v2.notifier(uuid, text, uuid, text, jsonb, uuid), flemme_v2.notifier_offre(), flemme_v2.notifier_tache(),
  flemme_v2.notifier_accord() from public, anon, authenticated;
