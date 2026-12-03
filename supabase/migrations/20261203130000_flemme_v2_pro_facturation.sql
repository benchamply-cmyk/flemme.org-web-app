-- FLEMME : Flemme Pro, lot 2 : profil de facturation des entreprises et relevé mensuel (3 déc. 2026).
-- Prix (39 € HT) et avantages de Flemme Pro validés par Ben le 03/12/2026, dont « une facture mensuelle unique avec TVA
-- et l’export pour votre comptable ». Même contrôle que packages/shared/src/pro-facturation.ts.
--
-- Additif. S'applique après 20261203120000_flemme_v2_flemme_pro (verrou pro_ouvert, formule flemme-pro).
-- - flemme_v2.pro_billing_profiles : raison sociale, SIREN (clé de Luhn), TVA intracommunautaire cohérente avec le SIREN, adresse.
-- - Souscrire Flemme Pro exige désormais un profil de facturation (offre réservée aux professionnels).
-- - Point d'entrée public.flemme_pro (comme public.flemme_credits) : pro, pro_profile_save, pro_statement.
-- Rien ne fonctionne tant que le flag pro.offre n'a pas de ligne « tous » ou « testeurs » dans l'environnement de la base.

-- 1. Contrôles.
create function flemme_v2.siren_valide(p text)
returns boolean language plpgsql immutable set search_path = '' as $$
declare somme integer := 0; d integer;
begin
  if p is null or p !~ '^[0-9]{9}$' then return false; end if;
  for i in 0..8 loop
    d := substr(p, 9 - i, 1)::integer;
    if i % 2 = 1 then d := d * 2; if d > 9 then d := d - 9; end if; end if;
    somme := somme + d;
  end loop;
  return somme % 10 = 0;
end $$;

create function flemme_v2.tva_depuis_siren(p text)
returns text language sql immutable set search_path = '' as $$
  select 'FR' || lpad(((12 + 3 * (p::bigint % 97)) % 97)::text, 2, '0') || p where flemme_v2.siren_valide(p);
$$;

-- 2. Profil de facturation (un par compte).
create table flemme_v2.pro_billing_profiles (
  user_id uuid primary key references flemme_v2.profiles(user_id) on delete cascade,
  company_name text not null check (char_length(company_name) between 2 and 120),
  siren text not null check (flemme_v2.siren_valide(siren)),
  vat_number text check (vat_number = flemme_v2.tva_depuis_siren(siren)),
  address text not null check (char_length(address) between 3 and 200),
  postal_code text not null check (postal_code ~ '^[0-9]{5}$'),
  city text not null check (char_length(city) between 1 and 100),
  billing_email text check (billing_email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);
alter table flemme_v2.pro_billing_profiles enable row level security;
revoke all on flemme_v2.pro_billing_profiles from public, anon, authenticated;

create function flemme_v2.pro_profil_json(p flemme_v2.pro_billing_profiles)
returns jsonb language sql stable set search_path = '' as $$
  select case when p.user_id is null then null else jsonb_build_object('raisonSociale', p.company_name, 'siren', p.siren,
    'tva', coalesce(p.vat_number, ''), 'adresse', p.address, 'codePostal', p.postal_code, 'ville', p.city,
    'emailFacturation', coalesce(p.billing_email, '')) end;
$$;

-- 3. Souscrire Flemme Pro : flag allumé ET profil de facturation (remplace le garde de 20261203120000, même nom).
create or replace function flemme_v2.subscriptions_pro_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.plan_id = 'flemme-pro' and not flemme_v2.pro_ouvert() then
    raise exception 'Flemme Pro n''est pas encore ouvert' using errcode = '42501';
  end if;
  if new.plan_id = 'flemme-pro' and not exists(select 1 from flemme_v2.pro_billing_profiles where user_id = new.user_id) then
    raise exception 'Renseignez d''abord votre entreprise (SIREN et adresse de facturation)' using errcode = '42501';
  end if;
  return new;
end $$;

-- 4. Point d'entrée.
--   pro              → { ouvert, estPro, profil }
--   pro_profile_save → { profil } ; données : raisonSociale, siren, tva (facultatif), adresse, codePostal, ville, emailFacturation
--   pro_statement    → relevé du mois (données : mois « AAAA-MM ») : paiements réussis des missions déposées par le membre
create function flemme_v2.pro_api(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); p flemme_v2.pro_billing_profiles; debut timestamptz; lignes jsonb; siren text; tva text;
begin
  if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false) or
    not exists(select 1 from auth.users where id = uid and email_confirmed_at is not null) then
    raise exception 'Connexion avec un compte confirmé requise' using errcode = '42501';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'Données invalides'; end if;
  if not flemme_v2.pro_ouvert() then
    if p_action = 'pro' then return jsonb_build_object('ouvert', false, 'estPro', false, 'profil', null); end if;
    raise exception 'Flemme Pro n''est pas encore ouvert' using errcode = '42501';
  end if;

  if p_action = 'pro' then
    select * into p from flemme_v2.pro_billing_profiles where user_id = uid;
    return jsonb_build_object('ouvert', true, 'estPro', flemme_v2.est_pro(uid), 'profil', flemme_v2.pro_profil_json(p));

  elsif p_action = 'pro_profile_save' then
    siren := regexp_replace(coalesce(p_data->>'siren', ''), '\s', '', 'g');
    if not flemme_v2.siren_valide(siren) then raise exception 'SIREN invalide : 9 chiffres, vérifiez la saisie'; end if;
    tva := nullif(upper(regexp_replace(coalesce(p_data->>'tva', ''), '\s', '', 'g')), '');
    if tva is not null and tva <> flemme_v2.tva_depuis_siren(siren) then
      raise exception 'Numéro de TVA incohérent avec le SIREN (attendu %)', flemme_v2.tva_depuis_siren(siren);
    end if;
    if not exists(select 1 from flemme_v2.profiles where user_id = uid) then raise exception 'Complétez d''abord votre profil'; end if;
    insert into flemme_v2.pro_billing_profiles (user_id, company_name, siren, vat_number, address, postal_code, city, billing_email)
    values (uid, btrim(coalesce(p_data->>'raisonSociale', '')), siren, tva, btrim(coalesce(p_data->>'adresse', '')),
      regexp_replace(coalesce(p_data->>'codePostal', ''), '\s', '', 'g'), btrim(coalesce(p_data->>'ville', '')),
      nullif(lower(btrim(coalesce(p_data->>'emailFacturation', ''))), ''))
    on conflict (user_id) do update set company_name = excluded.company_name, siren = excluded.siren, vat_number = excluded.vat_number,
      address = excluded.address, postal_code = excluded.postal_code, city = excluded.city, billing_email = excluded.billing_email,
      updated_at = clock_timestamp()
    returning * into p;
    return jsonb_build_object('profil', flemme_v2.pro_profil_json(p));

  elsif p_action = 'pro_statement' then
    if coalesce(p_data->>'mois', '') !~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' then raise exception 'Mois invalide (AAAA-MM)'; end if;
    debut := ((p_data->>'mois') || '-01 00:00:00 Europe/Paris')::timestamptz;
    select coalesce(jsonb_agg(jsonb_build_object('date', flemme_v2.iso(x.at), 'taskId', x.task_id, 'titre', x.title,
        'prix', x.total - x.commission, 'frais', x.commission, 'regle', coalesce(x.fee_schedule, 'taux')) order by x.at), '[]'::jsonb) into lignes
    from (select coalesce(pay.paid_at, pay.created_at) at, pay.task_id, t.title, pay.total, pay.commission, t.fee_schedule
      from flemme_v2.payments pay join flemme_v2.tasks t on t.id = pay.task_id
      where t.owner_id = uid and pay.status = 'paid'
        and coalesce(pay.paid_at, pay.created_at) >= debut and coalesce(pay.paid_at, pay.created_at) < debut + interval '1 month') x;
    select * into p from flemme_v2.pro_billing_profiles where user_id = uid;
    return jsonb_build_object('mois', p_data->>'mois', 'profil', flemme_v2.pro_profil_json(p), 'lignes', lignes,
      'totalPrix', coalesce((select sum((l->>'prix')::integer) from jsonb_array_elements(lignes) l), 0),
      'totalFrais', coalesce((select sum((l->>'frais')::integer) from jsonb_array_elements(lignes) l), 0));
  end if;
  raise exception 'Action inconnue';
end $$;

create function public.flemme_pro(p_action text, p_data jsonb default '{}')
returns jsonb language sql security invoker set search_path = '' as $$
  select flemme_v2.pro_api(p_action, p_data);
$$;

revoke all on function flemme_v2.siren_valide(text), flemme_v2.tva_depuis_siren(text), flemme_v2.pro_profil_json(flemme_v2.pro_billing_profiles),
  flemme_v2.pro_api(text, jsonb), public.flemme_pro(text, jsonb) from public, anon, authenticated;
grant execute on function flemme_v2.pro_api(text, jsonb), public.flemme_pro(text, jsonb) to authenticated;
