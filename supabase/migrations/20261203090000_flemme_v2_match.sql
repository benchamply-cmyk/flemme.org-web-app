-- Aperçu public facultatif et séparé du texte de la demande existante.
alter table flemme_v2.tasks add column match_public_title text check (char_length(match_public_title) between 1 and 100);

-- Match lié à une demande ouverte et à un Brigadier volontaire.
create table flemme_v2.match_preferences (
  member_id uuid primary key references flemme_v2.profiles(user_id) on delete cascade,
  visible boolean not null default false,
  headline text check (char_length(headline) between 1 and 80),
  category text check (category in ('administratif', 'maison', 'numerique', 'organisation', 'autre')),
  work_mode text check (work_mode in ('distance', 'sur_place', 'les_deux')),
  keywords text check (char_length(keywords) <= 160),
  avatar text check (avatar in ('initiale', 'photo', 'menthe', 'soleil', 'nuit'))
);

create table flemme_v2.match_choices (
  task_id uuid references flemme_v2.tasks(id) on delete cascade,
  brigadier_id uuid references flemme_v2.profiles(user_id) on delete cascade,
  owner_interest boolean,
  brigadier_interest boolean,
  primary key (task_id, brigadier_id)
);
create index match_choices_brigadier on flemme_v2.match_choices (brigadier_id, task_id);
alter table flemme_v2.match_preferences enable row level security;
alter table flemme_v2.match_choices enable row level security;
revoke all on flemme_v2.match_preferences, flemme_v2.match_choices from public, anon, authenticated;

-- Lexèmes français communs (mots outils ignorés, variantes fléchies regroupées).
create function flemme_v2.match_words(a text, b text)
returns text[] language sql immutable set search_path = '' as $$
  select array(select unnest(tsvector_to_array(to_tsvector('pg_catalog.french', a)))
    intersect select unnest(tsvector_to_array(to_tsvector('pg_catalog.french', b))) order by 1);
$$;
revoke all on function flemme_v2.match_words(text,text) from public, anon, authenticated;

create function flemme_v2.match_api(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  task_key uuid;
  brigadier uuid;
  task_row flemme_v2.tasks;
  prefs flemme_v2.match_preferences;
  choice_row flemme_v2.match_choices;
  is_owner boolean;
  interest boolean;
  terms text;
  requested_category text;
  requested_mode text;
  env text;
  result jsonb;
begin
  if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false) or
    not exists(select 1 from auth.users where id = uid and email_confirmed_at is not null) then
    raise exception 'Connexion avec un compte confirmé requise' using errcode = '42501';
  end if;
  if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'Données invalides'; end if;

  select coalesce(s.flag_environment, 'prod') into env from flemme_v2.settings s;
  if exists(select 1 from flemme_v2.feature_flags f where f.environment = coalesce(env,'prod')
    and ((f.key in ('espace.trouver','espace.mon_espace') and f.state = 'off')
      or (f.key = 'espace.pre_beta' and f.state = 'tous'))) then
    raise exception 'Le Match est momentanément indisponible' using errcode = '42501';
  end if;

  if p_action in ('save','choose','undo_pass','public_title') and exists(select 1 from flemme_v2.suspensions s where s.user_id = uid) then
    raise exception 'Compte suspendu : contactez Flemme' using errcode = '42501';
  end if;

  if p_action = 'save' then
    if jsonb_typeof(p_data->'visible') is distinct from 'boolean' then raise exception 'Visibilité invalide'; end if;
    insert into flemme_v2.match_preferences (member_id, visible, headline, category, work_mode, keywords, avatar)
      values (uid, (p_data->>'visible')::boolean, flemme_v2.optional_text(p_data->'headline',80), nullif(p_data->>'category',''), nullif(p_data->>'mode',''),
        flemme_v2.optional_text(p_data->'keywords',160), nullif(p_data->>'avatar',''))
    on conflict (member_id) do update set visible = excluded.visible, headline = excluded.headline, category = excluded.category,
      work_mode = excluded.work_mode, keywords = excluded.keywords, avatar = excluded.avatar;
  end if;

  select * into prefs from flemme_v2.match_preferences where member_id = uid;
  if p_action in ('overview','save') then
    return jsonb_build_object(
      'preferences', jsonb_build_object('visible', coalesce(prefs.visible,false), 'headline', coalesce(prefs.headline,''), 'category', coalesce(prefs.category,''),
        'mode', coalesce(prefs.work_mode,''), 'keywords', coalesce(prefs.keywords,''), 'avatar', coalesce(prefs.avatar,'initiale')),
      'own', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'publicTitle', t.match_public_title) order by t.created_at desc, t.id)
        from flemme_v2.tasks t where t.owner_id = uid and t.status = 'open' and t.review = 'published'), '[]'::jsonb),
      'favorites', coalesce((select jsonb_agg(jsonb_build_object('taskId', t.id, 'title', t.title,
        'matched', coalesce(c.owner_interest,false)) order by t.created_at desc, t.id)
        from flemme_v2.match_choices c join flemme_v2.tasks t on t.id = c.task_id
        join flemme_v2.match_preferences m on m.member_id = c.brigadier_id and m.visible
        where c.brigadier_id = uid and c.brigadier_interest and t.status = 'open' and t.review = 'published'
          and not exists(select 1 from flemme_v2.suspensions s where s.user_id in (t.owner_id,c.brigadier_id))), '[]'::jsonb),
      'matches', coalesce((select jsonb_agg(jsonb_build_object('taskId', t.id, 'title', t.title, 'asOwner', t.owner_id = uid,
        'memberId', case when t.owner_id = uid then c.brigadier_id else t.owner_id end, 'name', flemme_v2.masquer(p.display_name))
        order by t.created_at desc, t.id, c.brigadier_id)
        from flemme_v2.match_choices c
        join flemme_v2.tasks t on t.id = c.task_id
        join flemme_v2.match_preferences m on m.member_id = c.brigadier_id and m.visible
        join flemme_v2.profiles p on p.user_id = case when t.owner_id = uid then c.brigadier_id else t.owner_id end
        where c.owner_interest and c.brigadier_interest and t.status = 'open' and t.review = 'published'
          and (t.owner_id = uid or c.brigadier_id = uid)
          and not exists(select 1 from flemme_v2.suspensions s where s.user_id in (t.owner_id,c.brigadier_id))), '[]'::jsonb));
  end if;

  if p_data ? 'taskId' then
    task_key := flemme_v2.uuid_of(p_data->'taskId');
    select * into task_row from flemme_v2.tasks where id = task_key;
    if not found or task_row.status <> 'open' or task_row.review <> 'published' then
      raise exception 'Demande indisponible';
    end if;
    is_owner := task_row.owner_id = uid;
  end if;

  if p_action = 'feed' then
    requested_category := flemme_v2.choice(p_data->'category', array['administratif','maison','numerique','organisation','autre'], 'Catégorie');
    requested_mode := flemme_v2.choice(p_data->'mode', array['distance','sur_place','les_deux'], 'Lieu');
  end if;

  if p_action = 'public_title' and task_key is not null and is_owner then
    update flemme_v2.tasks set match_public_title = flemme_v2.masquer(flemme_v2.optional_text(p_data->'title',100))
      where id = task_key and owner_id = uid and status = 'open' and review = 'published';
    return jsonb_build_object('ok',found);
  elsif p_action = 'task' and task_key is not null then
    return jsonb_build_object('task', flemme_v2.task_json(task_key, uid));
  elsif p_action in ('choose','undo_pass') and task_key is not null then
    if p_action = 'choose' and jsonb_typeof(p_data->'interest') is distinct from 'boolean' then raise exception 'Choix invalide'; end if;
    interest := (p_data->>'interest')::boolean;
    brigadier := case when is_owner then flemme_v2.uuid_of(p_data->'memberId') else uid end;
    if brigadier = task_row.owner_id
      or exists(select 1 from flemme_v2.suspensions s where s.user_id in (brigadier,task_row.owner_id)) or
      not exists(select 1 from flemme_v2.match_preferences m where m.member_id = brigadier and m.visible) then
      raise exception 'Brigadier indisponible';
    end if;
    if p_action = 'undo_pass' then
      update flemme_v2.match_choices c
        set owner_interest = case when is_owner then null else c.owner_interest end,
          brigadier_interest = case when is_owner then c.brigadier_interest else null end
        where c.task_id = task_key and c.brigadier_id = brigadier
          and (case when is_owner then c.owner_interest else c.brigadier_interest end) is false;
      return jsonb_build_object('ok',found);
    end if;
    insert into flemme_v2.match_choices as c (task_id, brigadier_id, owner_interest, brigadier_interest)
      values (task_key, brigadier, case when is_owner then interest end, case when not is_owner then interest end)
    on conflict (task_id, brigadier_id) do update
      set owner_interest = case when is_owner then excluded.owner_interest else c.owner_interest end,
        brigadier_interest = case when is_owner then c.brigadier_interest else excluded.brigadier_interest end
    returning * into choice_row;
    return jsonb_build_object('matched', coalesce(choice_row.owner_interest and choice_row.brigadier_interest,false));
  elsif p_action = 'feed' and task_key is not null and is_owner then
    terms := concat_ws(' ', task_row.title, task_row.details, flemme_v2.optional_text(p_data->'keywords',160));
    select coalesce(jsonb_agg(card order by score desc, member_id), '[]'::jsonb) into result from (
      select m.member_id, cardinality(w.words) * 3 + coalesce((m.category = task_row.category)::integer,0) * 2
          + coalesce((m.work_mode in (task_row.work_mode,'les_deux') or task_row.work_mode = 'les_deux')::integer,0) as score,
        jsonb_build_object('id', m.member_id, 'title', flemme_v2.masquer(p.display_name),
          'headline', flemme_v2.masquer(m.headline), 'description', flemme_v2.masquer(p.bio), 'skills', array(select flemme_v2.masquer(unnest(p.skills))),
          'avatar', m.avatar, 'photoPath', case when m.avatar = 'photo' then p.avatar_path end,
          'category', m.category, 'mode', m.work_mode, 'keywordMatch', cardinality(w.words) > 0) as card
      from flemme_v2.match_preferences m join flemme_v2.profiles p on p.user_id = m.member_id
      left join flemme_v2.match_choices c on c.task_id = task_key and c.brigadier_id = m.member_id
      cross join lateral (select flemme_v2.match_words(terms, concat_ws(' ', array_to_string(p.skills,' '),p.bio,m.headline,m.keywords)) as words) w
      where m.visible and m.member_id <> uid and c.owner_interest is null
        and not exists(select 1 from flemme_v2.suspensions s where s.user_id = m.member_id)
        and (requested_category is null or m.category = requested_category)
        and (requested_mode is null or m.work_mode in (requested_mode,'les_deux'))
      order by score desc, m.member_id limit 24
    ) candidates;
  elsif p_action = 'feed' and task_key is null then
    terms := concat_ws(' ', prefs.headline, prefs.keywords, flemme_v2.optional_text(p_data->'keywords',160),
      (select array_to_string(p.skills,' ') from flemme_v2.profiles p where p.user_id = uid));
    select coalesce(jsonb_agg(card order by score desc, created_at desc, id), '[]'::jsonb) into result from (
      select t.id, t.created_at, cardinality(w.words) * 3 + coalesce((prefs.category = t.category)::integer,0) * 2
        + coalesce((t.work_mode in (prefs.work_mode,'les_deux') or prefs.work_mode = 'les_deux')::integer,0) as score,
        jsonb_build_object('id', t.id, 'title', flemme_v2.masquer(t.title), 'description', flemme_v2.masquer(t.details),
          'category', t.category, 'mode', t.work_mode, 'place', t.place, 'keywordMatch', cardinality(w.words)>0) as card
      from flemme_v2.tasks t
      left join flemme_v2.match_choices c on c.task_id = t.id and c.brigadier_id = uid
      cross join lateral (select flemme_v2.match_words(terms,concat_ws(' ',t.title,t.details)) as words) w
      where t.owner_id <> uid and t.status = 'open' and t.review = 'published' and c.brigadier_interest is null
        and not exists(select 1 from flemme_v2.suspensions s where s.user_id = t.owner_id)
        and not exists(select 1 from flemme_v2.offers o where o.task_id = t.id and o.brigadier_id = uid and o.status = 'pending')
        and (requested_category is null or t.category = requested_category)
        and (requested_mode is null or t.work_mode in (requested_mode,'les_deux')
          or (requested_mode = 'distance' and t.work_mode is null and t.place = 'À distance'))
      order by score desc, t.created_at desc, t.id limit 24
    ) candidates;
  else
    raise exception 'Action Match invalide';
  end if;
  return jsonb_build_object('cards',result);
end $$;

revoke all on function flemme_v2.match_api(text,jsonb) from public, anon, authenticated;
grant execute on function flemme_v2.match_api(text,jsonb) to authenticated;

create function public.flemme_match(p_action text, p_data jsonb default '{}')
returns jsonb language sql security invoker set search_path = '' as $$
  select flemme_v2.match_api(p_action,p_data);
$$;
revoke all on function public.flemme_match(text,jsonb) from public, anon, authenticated;
grant execute on function public.flemme_match(text,jsonb) to authenticated;

create function public.flemme_match_public(p_offset integer default 0)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(c.card order by c.created_at desc, c.id), '[]'::jsonb) from (
    select t.id, t.created_at, jsonb_build_object('id',t.id,'title',t.match_public_title,
      'category',t.category,'mode',t.work_mode,'keywordMatch',false) as card
    from flemme_v2.tasks t
    cross join flemme_v2.settings s
    where t.match_public_title is not null and t.status = 'open' and t.review = 'published'
      and not exists(select 1 from flemme_v2.suspensions x where x.user_id = t.owner_id)
      and coalesce((select f.state from flemme_v2.feature_flags f where f.key='espace.trouver'
        and f.environment=s.flag_environment),case when s.flag_environment='preprod' then 'tous' else 'off' end) = 'tous'
      and coalesce((select f.state from flemme_v2.feature_flags f where f.key='espace.pre_beta'
        and f.environment=s.flag_environment),case when s.flag_environment='preprod' then 'off' else 'tous' end) = 'off'
    order by t.created_at desc,t.id offset greatest(0, least(coalesce(p_offset,0),10000)) limit 24
  ) c;
$$;
revoke all on function public.flemme_match_public(integer) from public, anon, authenticated;
grant execute on function public.flemme_match_public(integer) to anon, authenticated;
