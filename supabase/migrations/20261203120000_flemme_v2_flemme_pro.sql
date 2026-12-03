-- FLEMME : Flemme Pro, abonnement des TPE et indépendants (3 déc. 2026).
-- Lancement, 39 € HT par mois et avantages validés par Ben le 03/12/2026 (dès les paiements réels). Proposé : 390 € HT par an.
-- frais de 10 % (2,50 € au minimum, jamais plus que le barème dégressif) sur les missions confiées par un abonné.
-- Même calcul que fraisPro() dans packages/shared/src/pro.ts (supabase/tests/pro.test.mjs vérifie l'égalité).
--
-- Additif : aucune table, colonne ni fonction supprimée. S'applique après 20261201120000 (barème) et 20261118130000 (abonnements).
-- - Formule « flemme-pro » ajoutée en brouillon (status 'draft', sans prix Stripe) : rien n'est souscriptible.
-- - Double verrou, comme les abonnements : les frais Pro ne s'appliquent que si le flag pro.offre a une ligne « tous » ou
--   « testeurs » dans l'environnement de la base ET si le déposant a un abonnement Flemme Pro vivant au choix de la proposition.
-- - La règle est figée sur la flemme (tasks.fee_schedule = 'pro') : une résiliation ne change pas un accord déjà conclu.
-- - flemme_v2.settings.pro_fee_bps et pro_fee_minimum : taux et minimum réglables sans code.
-- Retour arrière sans migration : supprimer la ligne pro.offre de feature_flags (les nouvelles flemmes repassent au barème).

-- 1. Réglages.
alter table flemme_v2.settings
  add column pro_fee_bps integer not null default 1000 check (pro_fee_bps between 0 and 3000),
  add column pro_fee_minimum integer not null default 250 check (pro_fee_minimum between 0 and 2000);

-- 2. Formule, en brouillon. Prix hors taxes : la formule Stripe sera créée en « tax_behavior = exclusive ».
insert into flemme_v2.subscription_plans (id, name, audience, monthly_amount, yearly_amount, perks, conditions) values ('flemme-pro', 'Flemme Pro', 'deposant', 3900, 39000,
  '["Frais de plateforme à 10 % au plus sur toutes vos missions, au lieu de 15 % sur les petites", "Une facture mensuelle unique avec TVA (abonnement et frais), et l’export pour votre comptable", "Vos Brigadiers favoris : reconfiez une mission au même Brigadier en un clic", "Missions récurrentes : relances, résiliations ou papiers reprogrammés chaque mois", "Un accord accompagné offert chaque mois (valeur 9,90 €)", "Une option « urgent, sous 24 h » offerte chaque mois", "Support prioritaire : réponse sous 4 h ouvrées", "Badge Pro sur vos demandes : les Brigadiers savent que le paiement est assuré"]',
  '["Réservé aux professionnels (SIREN demandé à la souscription). Prix hors taxes, TVA en sus.", "Les frais de 10 % s’appliquent aux missions dont la proposition est choisie pendant l’abonnement.", "Inclus non utilisés : perdus à la fin du mois, non remboursables."]')
on conflict (id) do nothing;

-- 3. Verrou du flag (éteint sans ligne en base) et statut Pro d'un membre.
create function flemme_v2.pro_ouvert()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from flemme_v2.feature_flags f join flemme_v2.settings s on f.environment = coalesce(s.flag_environment, 'prod')
    where f.key = 'pro.offre' and f.state in ('tous', 'testeurs'));
$$;

create function flemme_v2.est_pro(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select flemme_v2.pro_ouvert() and exists(select 1 from flemme_v2.subscriptions s
    where s.user_id = p_user and s.plan_id = 'flemme-pro' and s.status in ('trialing', 'active', 'past_due'));
$$;

create function flemme_v2.frais_pro(p_amount integer)
returns integer language sql stable set search_path = '' as $$
  select case when p_amount is null or p_amount <= 0 then 0 else least(flemme_v2.frais_bareme(p_amount),
    greatest(s.pro_fee_minimum, round(p_amount::numeric * s.pro_fee_bps / 10000)::integer)) end
  from flemme_v2.settings s limit 1;
$$;

-- 4. Pas de souscription Flemme Pro tant que le flag est éteint (la souscription générique ne connaît pas ce flag).
create function flemme_v2.subscriptions_pro_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.plan_id = 'flemme-pro' and not flemme_v2.pro_ouvert() then
    raise exception 'Flemme Pro n''est pas encore ouvert' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger subscriptions_pro_guard before insert on flemme_v2.subscriptions
  for each row execute function flemme_v2.subscriptions_pro_guard();

-- 5. Règle de frais « pro » : figée au choix de la proposition si le déposant est abonné, recalculée si le prix change.
alter table flemme_v2.tasks drop constraint tasks_fee_schedule_check;
alter table flemme_v2.tasks add constraint tasks_fee_schedule_check check (fee_schedule in ('taux', 'bareme', 'pro'));

create or replace function flemme_v2.tasks_bareme()
returns trigger language plpgsql security definer set search_path = '' as $$
declare montant integer;
begin
  if new.commission is null then return new; end if;
  if tg_op = 'INSERT' or old.commission is null then
    new.fee_schedule := case when new.commission_model <> 'ajout' then 'taux'
      when flemme_v2.est_pro(new.owner_id) then 'pro'
      else coalesce(nullif(new.fee_schedule, 'pro'), (select fee_schedule from flemme_v2.settings limit 1), 'taux') end;
  end if;
  if new.fee_schedule in ('bareme', 'pro') and new.commission_model = 'ajout' then
    select amount into montant from flemme_v2.offers where id = new.accepted_offer_id;
    if montant is not null and montant > 0 then
      new.commission := case new.fee_schedule when 'pro' then flemme_v2.frais_pro(montant) else flemme_v2.frais_bareme(montant) end;
      new.commission_bps := least(10000, round(new.commission::numeric * 10000 / montant)::integer);
    end if;
  end if;
  return new;
end $$;

create or replace function flemme_v2.events_bareme()
returns trigger language plpgsql security definer set search_path = '' as $$
declare t flemme_v2.tasks;
begin
  if new.label like 'Accord accepté · forfait et commission de % confirmés' then
    select * into t from flemme_v2.tasks where id = new.task_id;
    if t.fee_schedule = 'bareme' and t.commission is not null then
      new.label := 'Accord accepté · forfait et frais de plateforme selon le barème (' || flemme_v2.euros(t.commission) || ') confirmés';
    elsif t.fee_schedule = 'pro' and t.commission is not null then
      new.label := 'Accord accepté · forfait et frais Flemme Pro (' || flemme_v2.euros(t.commission) || ') confirmés';
    end if;
  end if;
  return new;
end $$;

revoke all on function flemme_v2.pro_ouvert(), flemme_v2.est_pro(uuid), flemme_v2.frais_pro(integer), flemme_v2.subscriptions_pro_guard()
  from public, anon, authenticated;
