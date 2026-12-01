// Tests de la migration « crédits fondateurs » (20261201140000) sur PGlite : bienvenue, débit à la seconde signature,
// solde insuffisant, versement au Brigadier, remboursement, recharge par l'équipe et interrupteur espace.credits.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
const { PGlite } = await import(process.env.PGLITE_MODULE_URL || '@electric-sql/pglite');
const { CREDITS_FONDATEURS } = await import('../../packages/shared/src/bareme.ts');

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
const [owner, member, admin, nouveau] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
for (const [i, id] of [owner, member, admin].entries())
  await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, `m${i}@example.org`]);
await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,null)', [nouveau, 'nouveau@example.org']);
const dir = new URL('../migrations/', import.meta.url);
for (const file of (await readdir(dir)).filter(f => f.endsWith('.sql')).sort()) await db.exec(await readFile(new URL(file, dir), 'utf8'));
await db.exec("update flemme_v2.settings set moderation_tasks = false, moderation_offers = false, moderation_agreements = false, payment_mode = 'simulation', flag_environment = 'preprod'");
await db.query('insert into flemme_v2.admins(user_id) values($1)', [admin]);

async function as(id) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims','{}',false)", [id]);
  await db.exec('set role authenticated');
}
const api = async (action, task = null, data = {}, request = randomUUID()) =>
  (await db.query('select public.flemme_mobile_api($1,$2,$3::jsonb,$4) as data', [action, task, JSON.stringify(data), request])).rows[0].data;
const credits = async (action = 'credits', data = {}) => (await db.query('select public.flemme_credits($1,$2::jsonb) as data', [action, JSON.stringify(data)])).rows[0].data;
async function flag(state) {
  await db.exec('reset role');
  await db.query("insert into flemme_v2.feature_flags(key, environment, state) values('espace.credits','preprod',$1) on conflict (key, environment) do update set state = excluded.state", [state]);
}
const terms = { scope: 'Résilier la box', deliverable: 'Courrier envoyé', quality: 'Adresse vérifiée', deadline: 'Vendredi',
  acceptance: 'Le déposant reçoit la copie', cancellation: 'Gratuite avant envoi', confidentiality: 'Numéro client privé' };
async function signed(amount) {
  await as(owner); let t = (await api('create', null, { title: 'Box', details: 'Résilier ma box', place: 'À distance' })).task;
  await as(member); t = (await api('offer', t.id, { amount, slot: 'Cette semaine', scope: 'Courrier' })).task;
  await as(owner); t = (await api('accept', t.id, { offerId: t.offers[0].id })).task;
  await api('agreement_save', t.id, terms); await api('agreement_submit', t.id);
  await api('agreement_sign', t.id, { signature: 'Déposant', accept: true });
  await as(member); return (await api('agreement_sign', t.id, { signature: 'Membre', accept: true })).task;
}

// 0. Même montant offert que le site (50 crédits, décision de Ben du 01/12/2026).
assert.equal(CREDITS_FONDATEURS.soldeInitial, 50);
assert.equal((await db.query('select flemme_v2.credits_bienvenue_montant() as n')).rows[0].n, CREDITS_FONDATEURS.soldeInitial * CREDITS_FONDATEURS.valeurFictive);

// 1. Sans ligne « tous » : rien ne change, le paiement simulé reste gratuit et aucun crédit n'est écrit.
let t = await signed(1500);
await as(owner);
let c = await credits();
assert.deepEqual([c.actif, c.solde, c.mouvements.length], [false, 0, 0]);
t = (await api('pay', t.id)).task;
assert.equal(t.payment.status, 'paid');
await db.exec('reset role');
assert.equal((await db.query('select count(*)::int as n from flemme_v2.credits')).rows[0].n, 0);
await as(owner); await api('complete', t.id);
await db.exec('reset role');
assert.equal((await db.query('select count(*)::int as n from flemme_v2.credits')).rows[0].n, 0, 'pas de versement sans débit');

// 2. « testeurs » ne suffit pas côté base ; « tous » allume.
await flag('testeurs');
await as(owner); assert.equal((await credits()).actif, false);
await flag('tous');

// 3. Accès : compte confirmé seulement ; table jamais lisible ; bienvenue une seule fois.
await as(nouveau); await assert.rejects(credits(), /compte confirmé/);
await as(owner);
await assert.rejects(db.query('select * from flemme_v2.credits'), /permission denied/);
c = await credits();
assert.deepEqual([c.actif, c.solde, c.bienvenue, c.mouvements.length, c.mouvements[0].motif], [true, 5000, 5000, 1, 'bienvenue']);
assert.equal((await credits()).solde, 5000, 'pas de seconde bienvenue');

// 4. Paiement simulé : débit du total (prix + frais du barème) ; Brigadier payé à la validation, frais détruits.
t = await signed(2000);
await as(owner);
t = (await api('pay', t.id)).task;
assert.deepEqual([t.payment.total, t.payment.commission, t.payment.payout], [2300, 300, 2000]);
c = await credits();
assert.equal(c.solde, 2700);
assert.deepEqual([c.mouvements[0].motif, c.mouvements[0].montant, c.mouvements[0].taskTitle], ['paiement', -2300, 'Box']);
assert.ok(t.history.some(h => /crédits bloqués/.test(h.text)), JSON.stringify(t.history));
await as(member);
assert.equal((await credits()).solde, 5000, 'le Brigadier a sa bienvenue, pas encore le prix');
await as(owner); await api('complete', t.id);
await as(member);
c = await credits();
assert.deepEqual([c.solde, c.mouvements[0].motif, c.mouvements[0].montant], [7000, 'versement', 2000]);

// 5. Solde insuffisant : le paiement est refusé, rien n'est écrit.
t = await signed(4000);
await as(owner);
await assert.rejects(api('pay', t.id), /Crédits fondateurs insuffisants : il faut 45,50 crédits, votre solde est de 27,00 crédits/);
assert.equal((await credits()).solde, 2700);

// 6. Recharge par l'équipe : admins seulement, 1 à 500 crédits, compte confirmé.
await as(member); await assert.rejects(credits('credits_recharge', { email: 'm0@example.org', credits: 50 }), /Réservé à l'équipe/);
await as(admin);
await assert.rejects(credits('credits_recharge', { email: 'm0@example.org', credits: 501 }), /1 à 500/);
await assert.rejects(credits('credits_recharge', { email: 'm0@example.org', credits: 2.5 }), /invalide/);
await assert.rejects(credits('credits_recharge', { email: 'nouveau@example.org', credits: 10 }), /Aucun compte confirmé/);
assert.equal((await credits('credits_recharge', { email: 'M0@example.org', credits: 50, note: 'Bêta : deuxième mission' })).solde, 7700);
await as(owner);
t = (await api('pay', t.id)).task;
assert.equal((await credits()).solde, 3150);

// 7. Remboursement : le total revient au déposant ; un second passage ne rembourse pas deux fois.
await db.exec('reset role');
const pid = (await db.query("select checkout_session_id from flemme_v2.payments where task_id = $1 and status = 'paid'", [t.id])).rows[0].checkout_session_id;
await db.query("update flemme_v2.payments set status = 'refunded' where checkout_session_id = $1", [pid]);
await db.query("update flemme_v2.payments set status = 'disputed' where checkout_session_id = $1", [pid]);
await db.query("update flemme_v2.payments set status = 'refunded' where checkout_session_id = $1", [pid]);
await as(owner);
c = await credits();
assert.equal(c.solde, 7700);
assert.equal(c.mouvements.filter(m => m.motif === 'remboursement').length, 1);

// 8. Crédits éteints de nouveau : plus de débit (retour au paiement simulé gratuit).
await flag('off');
t = await signed(1000);
await as(owner); await api('pay', t.id);
await flag('tous');
assert.equal((await credits()).solde, 7700);
console.log('credits.test.mjs : ok');
