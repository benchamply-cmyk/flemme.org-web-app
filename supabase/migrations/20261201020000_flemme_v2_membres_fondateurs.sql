-- Membres fondateurs (1er déc. 2026, demande de Ben : « il faut un vrai formulaire ») : la page d'attente et Je patiente
-- enregistrent les inscriptions au lieu d'ouvrir la messagerie du visiteur. Aucun compte n'est créé.
-- Additif et autonome : un schéma (s'il manque), une table, une fonction publique. Ne dépend d'aucune autre migration v2,
-- peut donc être appliquée seule en production.
--
-- Appel : public.flemme_inscrire_fondateur(email, prenom, interet, profil, source), exécutable par anon
-- (fonction Netlify /api/fondateur, clé publiable). Renvoie { ok: true, nouveau: bool }.
-- Une adresse déjà inscrite (casse ignorée) est mise à jour, jamais dupliquée, et sa désinscription est annulée.
-- Lecture : personne par l'API (ni anon, ni membre) ; l'équipe lit la table dans Supabase (Table Editor) ou en SQL.
-- Désinscription : sur simple e-mail, l'équipe renseigne desinscrit_le (ou supprime la ligne).

create schema if not exists flemme_v2;

create table if not exists flemme_v2.membres_fondateurs (
  id uuid primary key default gen_random_uuid(),
  email text not null check (length(email) between 6 and 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$'),
  prenom text check (prenom is null or length(prenom) <= 60),
  interet text not null default 'deleguer' check (interet in ('deleguer', 'resoudre', 'les_deux')),
  profil text check (profil is null or length(profil) <= 120),
  source text not null default 'page-attente' check (source in ('page-attente', 'je-patiente')),
  cree_le timestamptz not null default clock_timestamp(),
  maj_le timestamptz not null default clock_timestamp(),
  desinscrit_le timestamptz
);
create unique index if not exists membres_fondateurs_email on flemme_v2.membres_fondateurs (lower(email));
alter table flemme_v2.membres_fondateurs enable row level security;
revoke all on flemme_v2.membres_fondateurs from public, anon, authenticated;

create or replace function public.flemme_inscrire_fondateur(p_email text, p_prenom text default null, p_interet text default 'deleguer', p_profil text default null, p_source text default 'page-attente')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  mail text := lower(btrim(coalesce(p_email, '')));
  nom text := nullif(left(btrim(coalesce(p_prenom, '')), 60), '');
  inter text := coalesce(nullif(p_interet, ''), 'deleguer');
  prof text := nullif(left(btrim(coalesce(p_profil, '')), 120), '');
  src text := coalesce(nullif(p_source, ''), 'page-attente');
  nouveau boolean;
begin
  if length(mail) not between 6 and 254 or mail !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$' then
    raise exception 'email_invalide' using errcode = '22023';
  end if;
  if inter not in ('deleguer', 'resoudre', 'les_deux') then inter := 'deleguer'; end if;
  if src not in ('page-attente', 'je-patiente') then src := 'page-attente'; end if;
  insert into flemme_v2.membres_fondateurs as m (email, prenom, interet, profil, source)
  values (mail, nom, inter, prof, src)
  on conflict ((lower(email))) do update
    set prenom = coalesce(excluded.prenom, m.prenom), interet = excluded.interet,
        profil = coalesce(excluded.profil, m.profil), maj_le = clock_timestamp(), desinscrit_le = null
  returning (xmax = 0) into nouveau;
  return jsonb_build_object('ok', true, 'nouveau', nouveau);
end $$;
revoke all on function public.flemme_inscrire_fondateur(text, text, text, text, text) from public;
grant execute on function public.flemme_inscrire_fondateur(text, text, text, text, text) to anon, authenticated;
