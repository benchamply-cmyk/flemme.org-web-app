// Test d’intégration de la migration Match sur PostgreSQL local (PGlite).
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
  'grant execute on function auth.uid(),auth.jwt() to authenticated;'
].join('\n'));
const ana = randomUUID(), bob = randomUUID(), nouveau = randomUUID(), clara = randomUUID();
await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now()),($3,$4,now()),($5,$6,null)', [ana, 'ana@example.org', bob, 'bob@example.org', nouveau, 'nouveau@example.org']);
await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[clara,'clara@example.org']);
const dir = new URL('../migrations/', import.meta.url);
for (const file of (await readdir(dir)).filter(f => f.endsWith('.sql')).sort()) await db.exec(await readFile(new URL(file, dir), 'utf8'));

async function as(id, claims = {}) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)", [id || '', JSON.stringify(claims)]);
  await db.exec('set role authenticated');
}

const api = async (action, data = {}) => (await db.query('select public.flemme_match($1,$2::jsonb) as data', [action, JSON.stringify(data)])).rows[0].data;

async function task(owner, title, details, review = 'published', category = 'administratif') {
  await db.exec('reset role');
  return (await db.query(
    'insert into flemme_v2.tasks(owner_id,title,details,place,review,category,work_mode) values($1,$2,$3,$4,$5,$6,$7) returning id',
    [owner,title,details,'À distance',review,category,'distance'])).rows[0].id;
}

const fixtures = JSON.parse(await readFile(new URL('./fixtures/match-flemmes.json', import.meta.url), 'utf8'));
assert.equal(fixtures.tasks.length, 12);
assert.equal(fixtures.profiles.length, 4);
const { input: colisTest } = fixtures.tasks.find(t => t.id === 'colis');
const { input: meubleTest } = fixtures.tasks.find(t => t.id === 'etagere');
const colis = await task(ana, colisTest.title, colisTest.details);
const meuble = await task(ana, meubleTest.title, meubleTest.details, 'published', meubleTest.category);
const draft = await task(ana, 'Demande non publiée', 'Contenu confidentiel.', 'pending');
await task(bob, 'Mon propre remboursement', 'Un colis à retrouver.');

await as(nouveau);
await assert.rejects(api('overview'), /compte confirmé/);
await as(ana, { is_anonymous: true });
await assert.rejects(api('overview'), /compte confirmé/);
await as(ana);
await assert.rejects(db.query('select * from flemme_v2.match_choices'), /permission denied/);
assert.deepEqual((await api('overview')).own.map(t => t.id).sort(), [colis, meuble].sort());
assert.deepEqual((await api('feed', { taskId: colis })).cards, []);
await assert.rejects(api('choose', { taskId: colis, memberId: ana, interest: true }), /Brigadier indisponible/);

await as(bob);
await api('save', { visible: true, headline: 'Suivi SAV', category: 'administratif', mode: 'distance', keywords: 'relances, colis, remboursements', avatar: 'menthe' });
await assert.rejects(api('task', { taskId: draft }), /Demande indisponible/);
await assert.rejects(api('feed', { taskId: colis }), /Action Match invalide/);
assert.deepEqual((await api('feed')).cards.map(c => [c.id,c.keywordMatch]), [[colis,true],[meuble,false]]);
assert.deepEqual((await api('feed', { category: 'maison' })).cards.map(c => c.id), [meuble]);
assert.equal((await api('task', { taskId: colis })).task.id, colis);
assert.equal((await api('choose', { taskId: colis, memberId: clara, interest: true })).matched, false);
assert.deepEqual((await api('overview')).matches, []);
assert.deepEqual((await api('feed')).cards.map(c => c.id), [meuble]);

await as(clara);
await api('save', { visible: true, category: 'maison', mode: 'sur_place', keywords: 'meubles', avatar: 'nuit' });
assert.deepEqual((await api('overview')).matches, []);

await as(ana);
for (const filter of [{}, { category: 'administratif', mode: 'distance' }]) {
  const { cards } = await api('feed', { taskId: colis, ...filter });
  assert.equal(cards[0].id, bob);
  assert.equal(cards[0].keywordMatch, true);
  assert.equal(cards[0].avatar, 'menthe');
  assert.equal(cards[0].headline, 'Suivi SAV');
}
assert.equal((await api('choose', { taskId: colis, memberId: bob, interest: true })).matched, true);
assert.equal((await api('choose', { taskId: colis, memberId: bob, interest: true })).matched, true);
assert.deepEqual((await api('feed', { taskId: colis })).cards.map(c => c.id), [clara]);
assert.equal((await api('overview')).matches[0].memberId, bob);
assert.equal((await api('choose', { taskId: colis, memberId: clara, interest: false })).matched, false);

await as(clara);
assert.equal((await api('choose', { taskId: colis, interest: true })).matched, false);
assert.deepEqual((await api('overview')).matches, []);

await as(bob);
assert.equal((await api('overview')).matches[0].memberId, ana);
await api('save', { visible: false });
await assert.rejects(api('choose', { taskId: meuble, interest: true }), /Brigadier indisponible/);
assert.deepEqual((await api('overview')).matches, []);
await as(ana);
assert.deepEqual((await api('overview')).matches, []);

await db.exec('reset role');
await db.query('insert into flemme_v2.suspensions(user_id,reason) values($1,$2)', [clara, 'Test de modération']);
await as(clara);
await assert.rejects(api('choose', { taskId: meuble, interest: true }), /Compte suspendu/);
await as(ana);
assert.deepEqual((await api('feed', { taskId: meuble })).cards, []);
await assert.rejects(api('choose', { taskId: meuble, memberId: clara, interest: true }), /Brigadier indisponible/);

await db.exec("reset role; update flemme_v2.settings set flag_environment = 'preprod'");
await as(ana);
assert.deepEqual(await api('public_title', { taskId: colis, title: 'Relancer un colis habituellement ponctuel' }), { ok: true });
await assert.rejects(api('public_title', { taskId: draft, title: 'Brouillon privé' }), /Demande indisponible/);
await db.exec('reset role; set role anon');
const publicCards = (await db.query('select public.flemme_match_public() as cards')).rows[0].cards;
assert.deepEqual(publicCards.map(card => card.id), [colis]);
assert.equal(publicCards[0].title, 'Relancer un colis habituellement ponctuel');
assert.equal(publicCards[0].description, undefined);
await as(ana);
await api('public_title', { taskId: colis, title: '' });
await db.exec('reset role; set role anon');
assert.deepEqual((await db.query('select public.flemme_match_public() as cards')).rows[0].cards, []);
await db.close();
console.log('Match : suggestions classées, filtres, choix indépendants, intérêt réciproque et retrait vérifiés.');
