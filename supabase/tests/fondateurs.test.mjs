// Tests de la migration membres fondateurs (20261201020000_flemme_v2_membres_fondateurs.sql) sur PGlite.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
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
const dir = new URL('../migrations/', import.meta.url);
for (const file of (await readdir(dir)).filter(f => f.endsWith('.sql')).sort()) await db.exec(await readFile(new URL(file, dir), 'utf8'));
// Rejouer la migration seule ne casse rien (elle peut être appliquée isolément en production).
await db.exec(await readFile(new URL('20261201020000_flemme_v2_membres_fondateurs.sql', dir), 'utf8'));

const inscrire = (...a) => db.query('select public.flemme_inscrire_fondateur($1,$2,$3,$4,$5) as r', a).then(x => x.rows[0].r);

await db.exec('reset role; set role anon');
assert.deepEqual(await inscrire('Claire@Exemple.fr', ' Claire ', 'les_deux', null, 'page-attente'), { ok: true, nouveau: true });
// Même adresse, casse différente : mise à jour, pas de doublon (la source reste celle de la première inscription).
assert.deepEqual(await inscrire('claire@exemple.fr', null, 'resoudre', 'Flemmard zen (80/100)', 'je-patiente'), { ok: true, nouveau: false });
await assert.rejects(inscrire('pas-une-adresse', null, null, null, null), /email_invalide/);
await assert.rejects(inscrire('', null, null, null, null), /email_invalide/);
// Valeurs inconnues ramenées aux valeurs par défaut.
assert.equal((await inscrire('samir@exemple.fr', null, 'n_importe', null, 'ailleurs')).ok, true);
// anon ne lit ni n'écrit la table directement.
await assert.rejects(db.query('select * from flemme_v2.membres_fondateurs'), /permission denied/);
await assert.rejects(db.query("insert into flemme_v2.membres_fondateurs(email) values ('x@exemple.fr')"), /permission denied/);

await db.exec('reset role');
const rows = (await db.query('select email, prenom, interet, profil, source from flemme_v2.membres_fondateurs order by email')).rows;
assert.deepEqual(rows, [
  { email: 'claire@exemple.fr', prenom: 'Claire', interet: 'resoudre', profil: 'Flemmard zen (80/100)', source: 'page-attente' },
  { email: 'samir@exemple.fr', prenom: null, interet: 'deleguer', profil: null, source: 'page-attente' },
]);
console.log('fondateurs : ok');
