// Tests de la migration Flemme Pro, lot 2 (20261203130000) sur PGlite : profil de facturation (SIREN, TVA), souscription réservée
// aux entreprises renseignées, relevé mensuel des paiements, mêmes contrôles que packages/shared/src/pro-facturation.ts.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { sirenValide, tvaDepuisSiren } from '../../packages/shared/src/pro-facturation.ts';
const { PGlite } = await import(process.env.PGLITE_MODULE_URL || '@electric-sql/pglite');

const db = new PGlite();
await db.exec([
  'create role anon; create role authenticated; create role service_role;',
  'create schema auth;',
  'create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb, email_confirmed_at timestamptz, created_at timestamptz default now(), last_sign_in_at timestamptz);',
  "create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;",
  "create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;",
  'grant usage on schema auth to authenticated;',
  'grant execute on function auth.uid(),auth.jwt() to authenticated;',
].join('\n'));
const [pro, autre, brigadier] = [randomUUID(), randomUUID(), randomUUID()];
for (const [i, id] of [pro, autre, brigadier].entries())
  await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, `f${i}@example.org`]);
const dir = new URL('../migrations/', import.meta.url);
for (const file of (await readdir(dir)).filter(f => f.endsWith('.sql')).sort()) await db.exec(await readFile(new URL(file, dir), 'utf8'));
await db.exec("update flemme_v2.settings set moderation_tasks = false, moderation_offers = false, moderation_agreements = false, payment_mode = 'simulation'");
await db.query("insert into flemme_v2.profiles(user_id, display_name) values($1,'Pro'),($2,'Autre'),($3,'Brigadier') on conflict do nothing", [pro, autre, brigadier]);

async function as(id) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims','{}',false)", [id]);
  await db.exec('set role authenticated');
}
const sql = async (q, p) => { await db.exec('reset role'); return (await db.query(q, p)).rows; };
const call = async (action, data = {}) => (await db.query('select public.flemme_pro($1,$2::jsonb) as data', [action, JSON.stringify(data)])).rows[0].data;
const api = async (action, task = null, data = {}) =>
  (await db.query('select public.flemme_mobile_api($1,$2,$3::jsonb,$4) as data', [action, task, JSON.stringify(data), randomUUID()])).rows[0].data;
const entreprise = { raisonSociale: 'Boulangerie Exemple', siren: '732 829 320', tva: 'FR44 732829320', adresse: '1 rue de la Paix',
  codePostal: '13100', ville: 'Aix-en-Provence', emailFacturation: 'Compta@Example.org' };

// 1. Même calcul que le site pour le SIREN et la TVA.
for (const s of ['732829320', '552100554', '443061841', '732829321', '12345678', 'abcdefghi'])
  assert.equal((await sql('select flemme_v2.siren_valide($1) v', [s]))[0].v, sirenValide(s), s);
for (const s of ['732829320', '552100554', '443061841'])
  assert.equal((await sql('select flemme_v2.tva_depuis_siren($1) v', [s]))[0].v, tvaDepuisSiren(s), s);

// 2. Flag éteint : lecture « fermé », écritures refusées.
await as(pro);
assert.deepEqual(await call('pro'), { ouvert: false, estPro: false, profil: null });
await assert.rejects(call('pro_profile_save', entreprise), /pas encore ouvert/);

// 3. Flag allumé : profil vérifié puis enregistré, normalisé.
await sql("insert into flemme_v2.feature_flags(key, environment, state) select 'pro.offre', coalesce(flag_environment, 'prod'), 'tous' from flemme_v2.settings");
await as(pro);
await assert.rejects(call('pro_profile_save', { ...entreprise, siren: '732829321' }), /SIREN invalide/);
await assert.rejects(call('pro_profile_save', { ...entreprise, tva: 'FR00732829320' }), /attendu FR44732829320/);
await assert.rejects(call('pro_profile_save', { ...entreprise, codePostal: '131' }), /check/);
const { profil } = await call('pro_profile_save', entreprise);
assert.deepEqual(profil, { ...entreprise, siren: '732829320', tva: 'FR44732829320', emailFacturation: 'compta@example.org' });
assert.deepEqual((await call('pro')).profil, profil);
await as(autre);
assert.equal((await call('pro')).profil, null, 'chacun ne voit que son entreprise');
await assert.rejects(db.query('select * from flemme_v2.pro_billing_profiles'), /permission denied/);

// 4. Souscrire Flemme Pro exige le profil.
await assert.rejects(sql("insert into flemme_v2.subscriptions(user_id, plan_id, period) values($1, 'flemme-pro', 'month')", [autre]), /Renseignez d'abord votre entreprise/);
await sql("insert into flemme_v2.subscriptions(user_id, plan_id, period, status) values($1, 'flemme-pro', 'month', 'active')", [pro]);
await as(pro);
assert.equal((await call('pro')).estPro, true);

// 5. Relevé mensuel : paiements réussis des missions du membre, avec la règle de frais Pro.
await as(pro); let t = (await api('create', null, { title: 'Relance; "urgente"', details: 'Relancer une facture impayée', place: 'À distance' })).task;
await as(brigadier); t = (await api('offer', t.id, { amount: 6000, slot: 'Lundi', scope: 'Appel' })).task;
await as(pro); t = (await api('accept', t.id, { offerId: t.offers[0].id })).task;
assert.equal(t.agreement.commission, 600);
await sql("insert into flemme_v2.payments(checkout_session_id, task_id, payer_id, total, commission, payout, status, stage, paid_at) values('sim_releve1', $1, $2, 6600, 600, 6000, 'paid', 'signature', '2027-06-15T10:00:00Z')", [t.id, pro]);
await as(pro);
const releve = await call('pro_statement', { mois: '2027-06' });
assert.deepEqual([releve.lignes.length, releve.totalPrix, releve.totalFrais, releve.lignes[0].regle, releve.lignes[0].titre], [1, 6000, 600, 'pro', 'Relance; "urgente"']);
assert.equal((await call('pro_statement', { mois: '2027-07' })).lignes.length, 0);
await assert.rejects(call('pro_statement', { mois: '2027-13' }), /Mois invalide/);
await as(autre);
assert.equal((await call('pro_statement', { mois: '2027-06' })).lignes.length, 0, 'relevé limité à ses propres missions');

console.log('pro-facturation.test.mjs : OK');
