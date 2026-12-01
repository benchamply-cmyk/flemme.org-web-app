// Tests de la migration « barème des frais » (20261201120000) sur PGlite : même calcul que packages/shared/src/bareme.ts,
// règle figée par flemme, accords déjà conclus inchangés, retour possible au taux fixe.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fraisBareme } from '../../packages/shared/src/bareme.ts';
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
const [owner, member] = [randomUUID(), randomUUID()];
for (const [i, id] of [owner, member].entries())
  await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, `b${i}@example.org`]);
const dir = new URL('../migrations/', import.meta.url);
const files = (await readdir(dir)).filter(f => f.endsWith('.sql')).sort();
const avant = files.filter(f => f < '20261201120000');
for (const file of avant) await db.exec(await readFile(new URL(file, dir), 'utf8'));
await db.exec("update flemme_v2.settings set moderation_tasks = false, moderation_offers = false, moderation_agreements = false, payment_mode = 'simulation'");

async function as(id) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims','{}',false)", [id]);
  await db.exec('set role authenticated');
}
const api = async (action, task = null, data = {}) =>
  (await db.query('select public.flemme_mobile_api($1,$2,$3::jsonb,$4) as data', [action, task, JSON.stringify(data), randomUUID()])).rows[0].data;
async function assigned(amount) {
  await as(owner); let t = (await api('create', null, { title: 'Résiliation', details: 'Résilier une box', place: 'À distance' })).task;
  await as(member); t = (await api('offer', t.id, { amount, slot: 'Lundi', scope: 'Appel et courrier' })).task;
  await as(owner); return (await api('accept', t.id, { offerId: t.offers[0].id })).task;
}
const terms = { scope: 'Résilier la box', deliverable: 'Confirmation de résiliation', quality: 'Écrite', deadline: 'Lundi',
  acceptance: 'Le déposant reçoit la confirmation', cancellation: 'Gratuite avant l’appel', confidentiality: 'Numéro client privé' };

// 1. Une flemme acceptée AVANT la migration garde ses 10 %, même après la migration.
const ancienne = await assigned(6000);
assert.equal(ancienne.agreement.commission, 600);
await db.exec('reset role');
for (const file of files.filter(f => f >= '20261201120000')) await db.exec(await readFile(new URL(file, dir), 'utf8'));
await as(owner);
let t = (await api('list')).tasks.find(x => x.id === ancienne.id);
assert.deepEqual([t.agreement.commission, t.agreement.rateBps, t.agreement.bareme], [600, 1000, false]);

// 2. Le calcul SQL est identique à celui du site, centime pour centime.
await db.exec('reset role');
for (const prix of [1, 99, 1000, 1333, 1500, 2000, 2999, 3000, 3001, 4005, 5000, 6000, 9999, 10000, 15000, 29999, 30000, 30001, 50000, 100000, 1000000]) {
  const sql = (await db.query('select flemme_v2.frais_bareme($1) as f', [prix])).rows[0].f;
  assert.equal(sql, fraisBareme(prix), `barème à ${prix} centimes`);
}
assert.equal((await db.query('select flemme_v2.frais_bareme(0) as f')).rows[0].f, 0);
assert.deepEqual((await db.query('select fee_schedule from flemme_v2.settings')).rows, [{ fee_schedule: 'bareme' }]);

// 3. Nouvelle flemme : frais au barème, taux effectif pour l'affichage, règle figée et libellé de l'historique.
t = await assigned(6000);
assert.deepEqual([t.agreement.commission, t.agreement.total, t.agreement.payout, t.agreement.rateBps, t.agreement.bareme], [750, 6750, 6000, 1250, true]);
assert.ok(t.history.some(h => /frais de plateforme selon le barème \(7,50 €\)/.test(h.text)), JSON.stringify(t.history));

// 4. Prix modifié dans l'accord : recalcul au barème (pas au taux effectif de l'ancien prix).
t = (await api('agreement_save', t.id, { ...terms, amount: 20000 })).task;
assert.deepEqual([t.agreement.amount, t.agreement.commission, t.agreement.total, t.agreement.rateBps], [20000, 1950, 21950, 975]);
t = (await api('agreement_save', t.id, { ...terms, amount: 1000 })).task;
assert.deepEqual([t.agreement.commission, t.agreement.total], [200, 1200]);

// 5. Retour au taux fixe par le réglage : seules les nouvelles flemmes changent, la règle figée reste.
await db.exec("reset role; update flemme_v2.settings set fee_schedule = 'taux'");
const taux = await assigned(6000);
assert.deepEqual([taux.agreement.commission, taux.agreement.rateBps, taux.agreement.bareme], [600, 1000, false]);
await as(owner);
t = (await api('agreement_save', t.id, { ...terms, amount: 6000 })).task;
assert.equal(t.agreement.commission, 750, 'la flemme acceptée au barème le garde');
await assert.rejects(db.query("update flemme_v2.settings set fee_schedule = 'autre'"), /./);

// 6. Le modèle « prélèvement » n'est pas concerné par le barème.
await db.exec("reset role; update flemme_v2.settings set fee_schedule = 'bareme', commission_model = 'prelevement', commission_bps = 3500");
const prelevement = await assigned(4000);
assert.deepEqual([prelevement.agreement.commission, prelevement.agreement.total, prelevement.agreement.payout, prelevement.agreement.bareme], [1400, 4000, 2600, false]);

console.log('bareme.test.mjs : OK');
