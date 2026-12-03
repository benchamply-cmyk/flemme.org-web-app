-- Accord v0.3 (3 déc. 2026, demande de Ben) : deux rubriques facultatives, « Mode d’intervention » et « Mandat »
-- (mêmes noms et limites que CONTRACT_FIELDS dans packages/shared/src/accord.ts ; modèle JURI.02 v0.2 du Drive).
-- Additive : seule la fonction de validation des rubriques est remplacée. Les accords v0.1 et v0.2 déjà enregistrés restent valables.
-- Sans cette migration, la base ignore les deux nouvelles rubriques (elles ne sont pas enregistrées) : l’appliquer avant la fusion.
create or replace function flemme_v2.agreement_terms(p_data jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare result jsonb;
begin
  result := jsonb_build_object(
    'template', '0.3',
    'scope', flemme_v2.required_text(p_data->'scope', 1000),
    'deliverable', flemme_v2.required_text(p_data->'deliverable', 1000),
    'quality', flemme_v2.required_text(p_data->'quality', 1000),
    'deadline', flemme_v2.required_text(p_data->'deadline', 200),
    'acceptance', flemme_v2.required_text(p_data->'acceptance', 1000),
    'cancellation', flemme_v2.required_text(p_data->'cancellation', 1000),
    'confidentiality', flemme_v2.required_text(p_data->'confidentiality', 1000));
  return result || jsonb_strip_nulls(jsonb_build_object(
    'access', flemme_v2.optional_text(p_data->'access', 1000),
    'liability', flemme_v2.optional_text(p_data->'liability', 1000),
    'intervention', flemme_v2.optional_text(p_data->'intervention', 200),
    'mandate', flemme_v2.optional_text(p_data->'mandate', 1500)));
end $$;
