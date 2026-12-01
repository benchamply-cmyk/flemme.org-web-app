-- FLEMME : frais de plateforme calculés par le serveur selon le barème dégressif validé par Ben le 26/11/2026
-- (arbitrage A-01 de la cartographie des décisions) : 15 % de 0 à 30 €, 10 % de 30 à 100 €, 8 % de 100 à 300 €,
-- 6 % au-delà, 2 € minimum par accord. Taux marginaux : chaque taux ne s'applique qu'à la part du prix dans sa tranche.
-- Même calcul que fraisBareme() dans packages/shared/src/bareme.ts (un test vérifie l'égalité).
--
-- Additif : aucune table, colonne ni fonction supprimée. S'applique après 20261127140000.
-- - flemme_v2.settings.fee_schedule : 'bareme' (nouveau défaut) ou 'taux' (ancien calcul, commission_bps fixe).
-- - flemme_v2.tasks.fee_schedule : règle figée au moment où les frais sont fixés (choix de la proposition) ;
--   le barème ne concerne que le modèle « ajout » (frais payés par le déposant), le modèle « prelevement » garde son taux.
--   Les flemmes déjà acceptées gardent NULL, donc leur calcul d'origine (10 %) : rien ne change pour elles.
-- - Le trigger tasks_bareme recalcule les frais à chaque fixation ou modification du prix si la règle figée est le barème,
--   et range dans commission_bps le taux effectif (frais ÷ prix), pour l'affichage.
-- Retour arrière sans migration : update flemme_v2.settings set fee_schedule = 'taux';

-- 1. Barème en centimes.
create function flemme_v2.frais_bareme(p_amount integer)
returns integer language sql immutable set search_path = '' as $$
  select case when p_amount is null or p_amount <= 0 then 0 else greatest(200, round(
      0.15 * least(p_amount, 3000)
    + 0.10 * greatest(0, least(p_amount, 10000) - 3000)
    + 0.08 * greatest(0, least(p_amount, 30000) - 10000)
    + 0.06 * greatest(0, p_amount - 30000))::integer) end;
$$;

-- 2. Règle générale et règle figée par flemme.
alter table flemme_v2.settings
  add column fee_schedule text not null default 'bareme' check (fee_schedule in ('taux', 'bareme'));
alter table flemme_v2.tasks
  add column fee_schedule text check (fee_schedule in ('taux', 'bareme'));

-- 3. Calcul : quand les frais sont fixés pour la première fois, la règle courante est figée sur la flemme ;
--    ensuite, toute nouvelle valeur (prix modifié dans l'accord) est recalculée avec la règle figée.
create function flemme_v2.tasks_bareme()
returns trigger language plpgsql security definer set search_path = '' as $$
declare montant integer;
begin
  if new.commission is null then return new; end if;
  if tg_op = 'INSERT' or old.commission is null then
    new.fee_schedule := case when new.commission_model = 'ajout'
      then coalesce(new.fee_schedule, (select fee_schedule from flemme_v2.settings limit 1), 'taux') else 'taux' end;
  end if;
  if new.fee_schedule = 'bareme' and new.commission_model = 'ajout' then
    select amount into montant from flemme_v2.offers where id = new.accepted_offer_id;
    if montant is not null and montant > 0 then
      new.commission := flemme_v2.frais_bareme(montant);
      new.commission_bps := least(10000, round(new.commission::numeric * 10000 / montant)::integer);
    end if;
  end if;
  return new;
end $$;
create trigger tasks_bareme before insert or update of commission, commission_bps, commission_model, accepted_offer_id on flemme_v2.tasks
  for each row execute function flemme_v2.tasks_bareme();

-- 4. Libellé de l'historique au choix de la proposition : « frais selon le barème » au lieu d'un taux fixe.
create function flemme_v2.events_bareme()
returns trigger language plpgsql security definer set search_path = '' as $$
declare t flemme_v2.tasks;
begin
  if new.label like 'Accord accepté · forfait et commission de % confirmés' then
    select * into t from flemme_v2.tasks where id = new.task_id;
    if t.fee_schedule = 'bareme' and t.commission is not null then
      new.label := 'Accord accepté · forfait et frais de plateforme selon le barème (' || flemme_v2.euros(t.commission) || ') confirmés';
    end if;
  end if;
  return new;
end $$;
create trigger events_bareme before insert on flemme_v2.events
  for each row execute function flemme_v2.events_bareme();

-- 5. Détail de la flemme : l'accord indique si ses frais suivent le barème (repris de 20261118140000, un seul champ ajouté).
create or replace function flemme_v2.task_json(p_task uuid, p_actor uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  t flemme_v2.tasks; chosen flemme_v2.offers; is_owner boolean; is_chosen boolean; doc flemme_v2.agreements;
  offers jsonb; history jsonb; reports jsonb; questions jsonb; result jsonb; paid jsonb;
begin
  select * into t from flemme_v2.tasks where id = p_task;
  if not found then return null; end if;
  is_owner := t.owner_id = p_actor;
  if t.accepted_offer_id is not null then
    select * into chosen from flemme_v2.offers where id = t.accepted_offer_id;
  end if;
  is_chosen := coalesce(chosen.brigadier_id = p_actor, false);

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', o.id, 'brigadier', flemme_v2.actor_json(o.brigadier_id), 'amount', o.amount,
      'slot', o.slot, 'scope', o.scope, 'result', o.result, 'status', o.status, 'review', o.review,
      'reviewNote', case when o.brigadier_id = p_actor then o.review_note end,
      'messages', (select coalesce(jsonb_agg(jsonb_build_object(
          'actor', flemme_v2.actor_json(m.author_id), 'text', m.body, 'at', flemme_v2.iso(m.created_at)) order by m.id), '[]'::jsonb)
        from flemme_v2.messages m where m.offer_id = o.id)
    ) order by o.created_at, o.id), '[]'::jsonb) into offers
  from flemme_v2.offers o
  where o.task_id = t.id and ((is_owner and o.review = 'approved') or o.brigadier_id = p_actor);

  select coalesce(jsonb_agg(jsonb_build_object('text', e.label, 'at', flemme_v2.iso(e.created_at)) order by e.id), '[]'::jsonb) into history
  from flemme_v2.events e where e.task_id = t.id;

  -- Questions publiques (non masquées par l'équipe) : visibles de tous ceux qui voient la flemme.
  select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'author', flemme_v2.actor_json(q.author_id), 'text', q.body,
      'at', flemme_v2.iso(q.created_at), 'answer', q.answer, 'answeredAt', flemme_v2.iso(q.answered_at)) order by q.created_at, q.id), '[]'::jsonb) into questions
  from flemme_v2.questions q where q.task_id = t.id and not q.hidden;

  reports := '[]'::jsonb;
  if is_owner or is_chosen then
    select coalesce(jsonb_agg(jsonb_build_object('actor', flemme_v2.actor_json(e.actor_id), 'text', e.body, 'at', flemme_v2.iso(e.created_at)) order by e.id), '[]'::jsonb) into reports
    from flemme_v2.events e where e.task_id = t.id and e.kind = 'report';
  end if;

  result := jsonb_build_object('id', t.id, 'owner', flemme_v2.actor_json(t.owner_id), 'title', t.title,
    'details', t.details, 'place', t.place, 'budget', t.budget, 'status', t.status,
    'category', t.category, 'deadline', t.deadline, 'deadlineNote', t.deadline_note,
    'budgetRange', t.budget_range, 'mode', t.work_mode, 'paymentMode', t.payment_mode,
    'createdAt', flemme_v2.iso(t.created_at), 'offers', offers, 'history', history, 'reports', reports, 'questions', questions);
  if is_owner then
    result := result || jsonb_build_object('review', t.review, 'reviewNote', t.review_note);
  end if;
  if is_owner or is_chosen then
    result := result || jsonb_build_object('paymentDeclared', t.payment_declared, 'paymentConfirmed', t.payment_confirmed, 'address', t.address,
      'deliveredAt', flemme_v2.iso(t.delivered_at));
    if chosen.id is not null then
      result := result || jsonb_build_object('acceptedOfferId', chosen.id, 'agreement', jsonb_build_object(
        'amount', chosen.amount, 'commission', t.commission,
        'total', case when t.commission_model = 'prelevement' then chosen.amount else chosen.amount + t.commission end,
        'payout', case when t.commission_model = 'prelevement' then chosen.amount - t.commission else chosen.amount end,
        'rateBps', t.commission_bps, 'model', t.commission_model, 'bareme', coalesce(t.fee_schedule = 'bareme', false),
        'slot', chosen.slot, 'scope', chosen.scope, 'brigadier', flemme_v2.actor_json(chosen.brigadier_id)));
      select * into doc from flemme_v2.agreements where task_id = t.id;
      result := result || jsonb_build_object('contract', flemme_v2.agreement_json(doc),
        'myReview', (select jsonb_build_object('rating', r.rating, 'text', r.body) from flemme_v2.reviews r where r.task_id = t.id and r.author_id = p_actor));
      if t.payment_mode = 'direct' then
        select jsonb_build_object('method', 'stripe', 'status', 'paid', 'total', p.total, 'commission', p.commission,
            'payout', p.payout, 'at', flemme_v2.iso(p.paid_at)) into paid
          from flemme_v2.payments p where p.task_id = t.id and p.status = 'paid';
      else
        select jsonb_build_object('method', case when p.checkout_session_id like 'sim\_%' then 'simulation' else 'stripe' end,
            'status', p.status, 'total', p.total, 'commission', p.commission, 'payout', p.payout,
            'at', flemme_v2.iso(coalesce(p.paid_at, p.updated_at)), 'transferredAt', flemme_v2.iso(p.transferred_at)) into paid
          from flemme_v2.payments p where p.task_id = t.id and p.stage = 'signature' and p.status not in ('expired', 'doublon')
          order by (p.status in ('paid', 'authorized', 'disputed', 'refunded')) desc, p.created_at desc limit 1;
      end if;
      if paid is not null then result := result || jsonb_build_object('payment', paid); end if;
    end if;
  end if;
  return result;
end $$;
