// Tests de la migration « notifications e-mail aux membres » (20261201150000) sur PGlite, sans Vault ni réseau :
// chaque notification est écrite avec son destinataire, une seule fois par clé, et l'envoi raté est noté sans bloquer.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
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
const [owner, member, veilleur, curieux] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
for (const [i, id] of [owner, member, veilleur, curieux].entries())
  await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, `m${i}@example.org`]);
const dir = new URL('../migrations/', import.meta.url);
for (const file of (await readdir(dir)).filter(f => f.endsWith('.sql')).sort()) await db.exec(await readFile(new URL(file, dir), 'utf8'));
await db.exec("update flemme_v2.settings set moderation_tasks = false, moderation_offers = false, moderation_agreements = false, payment_mode = 'simulation', flag_environment = 'preprod'");

async function as(id) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims','{}',false)", [id]);
  await db.exec('set role authenticated');
}
const api = async (action, task = null, data = {}, request = randomUUID()) =>
  (await db.query('select public.flemme_mobile_api($1,$2,$3::jsonb,$4) as data', [action, task, JSON.stringify(data), request])).rows[0].data;
async function flag(state) {
  await db.exec('reset role');
  await db.query("insert into flemme_v2.feature_flags(key, environment, state) values('notifications.email','preprod',$1) on conflict (key, environment) do update set state = excluded.state", [state]);
}
async function notes(task) {
  await db.exec('reset role');
  return (await db.query('select n.kind, u.email as to, n.payload, n.error from flemme_v2.notifications n join auth.users u on u.id = n.user_id where n.task_id = $1 order by n.id', [task])).rows;
}
const terms = { scope: 'Résilier la box', deliverable: 'Courrier envoyé', quality: 'Adresse vérifiée', deadline: 'Vendredi',
  acceptance: 'Le déposant reçoit la copie', cancellation: 'Gratuite avant envoi', confidentiality: 'Numéro client privé' };
async function mission(title = 'Résilier ma box') {
  await as(owner); let t = (await api('create', null, { title, details: 'Résiliation Free à distance', place: 'À distance' })).task;
  await as(member); t = (await api('offer', t.id, { amount: 2000, slot: 'Cette semaine', scope: 'Courrier' })).task;
  await as(owner); t = (await api('accept', t.id, { offerId: t.offers[0].id })).task;
  await api('agreement_save', t.id, terms); await api('agreement_submit', t.id);
  await api('agreement_sign', t.id, { signature: 'Déposant', accept: true });
  await as(member); t = (await api('agreement_sign', t.id, { signature: 'Membre', accept: true })).task;
  await as(owner); await api('pay', t.id);
  await as(member); await api('deliver', t.id);
  await as(owner); return (await api('complete', t.id)).task;
}

// 1. Flag absent : aucune notification écrite.
let t = await mission();
assert.deepEqual(await notes(t.id), []);

// 2. « tous » : chaque moment clé, au bon destinataire, une seule fois ; envoi sans Vault noté en erreur.
await flag('tous');
t = await mission();
const n = await notes(t.id);
assert.deepEqual(n.map(x => `${x.kind}→${x.to}`), [
  'proposition→m0@example.org', 'retenue→m1@example.org',
  'accord_pret→m0@example.org', 'accord_pret→m1@example.org',
  'a_signer→m1@example.org',
  'accord_signe→m0@example.org', 'accord_signe→m1@example.org',
  'livree→m0@example.org', 'validee→m1@example.org',
]);
assert.equal(n[0].payload.title, 'Résilier ma box');
assert.equal(n[0].payload.amount, 2000);
assert.equal(n[5].payload.payer, true, 'le déposant est invité à payer');
assert.equal(n[6].payload.payer, false);
assert.ok(n.every(x => x.payload.to === x.to && x.error), 'destinataire dans la charge, erreur d’envoi notée sans bloquer');

// 3. Table jamais lisible par les membres.
await as(owner);
await assert.rejects(db.query('select * from flemme_v2.notifications'), /permission denied/);

// 4. Recherches enregistrées : correspondance catégorie / mots, pas pour ses propres demandes, une par 24 h.
await as(veilleur);
const sid = randomUUID();
await api('search_save', null, { id: sid, filter: { q: 'box' }, label: 'box' });
await as(curieux);
await api('search_save', null, { id: randomUUID(), filter: { q: 'piano' }, label: 'piano' });
await as(owner);
const a = (await api('create', null, { title: 'Changer de box', details: 'Comparer les offres', place: 'À distance' })).task;
const b = (await api('create', null, { title: 'Résilier une autre box', details: 'SFR', place: 'À distance' })).task;
assert.deepEqual((await notes(a.id)).map(x => `${x.kind}→${x.to}→${x.payload.label}`), ['recherche→m2@example.org→box']);
assert.deepEqual(await notes(b.id), [], 'au plus un e-mail par recherche et par 24 h');
await as(veilleur);
const own = (await api('create', null, { title: 'Ma box à moi', details: 'test', place: 'À distance' })).task;
assert.deepEqual(await notes(own.id), [], 'pas d’alerte sur sa propre demande');

// 5. Éteint de nouveau : plus rien.
await flag('off');
t = await mission('Encore une box');
assert.deepEqual(await notes(t.id), []);
console.log('notifications.test.mjs : ok');
