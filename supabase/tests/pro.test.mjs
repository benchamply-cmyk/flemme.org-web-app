// Tests de la migration Flemme Pro (20261203120000) sur PGlite : formule en brouillon, double verrou (flag + abonnement vivant),
// frais à 10 % (2,50 € au minimum) figés sur la flemme, même calcul que packages/shared/src/pro.ts.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fraisPro } from '../../packages/shared/src/pro.ts';
import { FORMULES } from '../../packages/shared/src/abonnements.ts';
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
const [pro, particulier, brigadier] = [randomUUID(), randomUUID(), randomUUID()];
for (const [i, id] of [pro, particulier, brigadier].entries())
  await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, `p${i}@example.org`]);
const dir = new URL('../migrations/', import.meta.url);
for (const file of (await readdir(dir)).filter(f => f.endsWith('.sql')).sort()) await db.exec(await readFile(new URL(file, dir), 'utf8'));
await db.exec("update flemme_v2.settings set moderation_tasks = false, moderation_offers = false, moderation_agreements = false, payment_mode = 'simulation'");

async function as(id) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims','{}',false)", [id]);
  await db.exec('set role authenticated');
}
const api = async (action, task = null, data = {}) =>
  (await db.query('select public.flemme_mobile_api($1,$2,$3::jsonb,$4) as data', [action, task, JSON.stringify(data), randomUUID()])).rows[0].data;
async function assigned(owner, amount) {
  await as(owner); let t = (await api('create', null, { title: 'Relance fournisseur', details: 'Relancer une facture impayée', place: 'À distance' })).task;
  await as(brigadier); t = (await api('offer', t.id, { amount, slot: 'Lundi', scope: 'Appel et courrier' })).task;
  await as(owner); return (await api('accept', t.id, { offerId: t.offers[0].id })).task;
}
const sql = async (q, p) => { await db.exec('reset role'); return (await db.query(q, p)).rows; };
const allumer = () => sql("insert into flemme_v2.feature_flags(key, environment, state) select 'pro.offre', coalesce(flag_environment, 'prod'), 'tous' from flemme_v2.settings");

// 1. Formule livrée en brouillon, identique au modèle du site, et non souscriptible.
const [plan] = await sql("select * from flemme_v2.subscription_plans where id = 'flemme-pro'");
const modele = FORMULES.find(f => f.id === 'flemme-pro');
assert.deepEqual([plan.name, plan.audience, plan.status, plan.monthly_amount, plan.yearly_amount, plan.stripe_price_monthly],
  [modele.nom, 'deposant', 'draft', modele.prixMensuel, modele.prixAnnuel, null]);
assert.deepEqual(plan.perks, modele.avantages);
assert.deepEqual(plan.conditions, modele.conditions);

// 2. Calcul SQL identique à celui du site, centime pour centime.
for (const prix of [1, 500, 1500, 2000, 2499, 2500, 2501, 3400, 6000, 12000, 17500, 30000, 100000])
  assert.equal((await sql('select flemme_v2.frais_pro($1) as f', [prix]))[0].f, fraisPro(prix), `frais Pro à ${prix} centimes`);
assert.equal((await sql('select flemme_v2.frais_pro(0) as f'))[0].f, 0);

// 3. Flag éteint : pas de souscription Pro possible, et un abonnement existant ne change rien (barème).
await assert.rejects(sql("insert into flemme_v2.subscriptions(user_id, plan_id, period) values($1, 'flemme-pro', 'month')", [pro]), /pas encore ouvert/);
let t = await assigned(pro, 6000);
assert.deepEqual([t.agreement.commission, t.agreement.bareme], [750, true]);

// 4. Flag allumé + abonnement vivant : 10 % figés, libellé Pro dans l'historique, recalcul si le prix change.
await allumer();
// Profil de facturation exigé pour souscrire (lot 2, migration 20261203130000).
await sql("insert into flemme_v2.pro_billing_profiles(user_id, company_name, siren, address, postal_code, city) values($1, 'Exemple SARL', '732829320', '1 rue de la Paix', '13100', 'Aix-en-Provence')", [pro]);
await sql("insert into flemme_v2.subscriptions(user_id, plan_id, period, status) values($1, 'flemme-pro', 'month', 'active')", [pro]);
t = await assigned(pro, 6000);
assert.deepEqual([t.agreement.commission, t.agreement.total, t.agreement.payout, t.agreement.rateBps, t.agreement.bareme], [600, 6600, 6000, 1000, false]);
assert.ok(t.history.some(h => /frais Flemme Pro \(6 €\)/.test(h.text)), JSON.stringify(t.history));
const terms = { scope: 'Relancer la facture', deliverable: 'Compte rendu', quality: 'Écrit', deadline: 'Lundi',
  acceptance: 'Le déposant reçoit le compte rendu', cancellation: 'Gratuite avant l’appel', confidentiality: 'Coordonnées privées' };
t = (await api('agreement_save', t.id, { ...terms, amount: 2000 })).task;
assert.deepEqual([t.agreement.commission, t.agreement.total], [250, 2250], 'minimum de 2,50 € (le barème donnerait 3 €)');

// 5. Un non-abonné reste au barème ; une résiliation ne touche pas un accord conclu, mais les suivants repassent au barème.
assert.equal((await assigned(particulier, 6000)).agreement.commission, 750);
await sql("update flemme_v2.subscriptions set status = 'canceled' where user_id = $1", [pro]);
await as(pro);
t = (await api('agreement_save', t.id, { ...terms, amount: 6000 })).task;
assert.equal(t.agreement.commission, 600, 'règle Pro figée sur la flemme');
assert.equal((await assigned(pro, 6000)).agreement.commission, 750);

// 6. Réglages bornés, fonctions internes fermées aux membres.
await assert.rejects(sql('update flemme_v2.settings set pro_fee_bps = 5000'), /check/);
await as(pro);
await assert.rejects(db.query('select flemme_v2.est_pro($1)', [pro]), /permission denied/);

console.log('pro.test.mjs : OK');
