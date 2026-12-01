import assert from 'node:assert/strict';
import { test } from 'node:test';
import handler, { inscription, mailEquipe } from '../netlify/functions/fondateur.mjs';

test('fondateur : validation de l’inscription', () => {
  assert.deepEqual(inscription({ email: ' Claire@Exemple.FR ', prenom: ' Claire ', interet: 'les_deux', consentement: true, source: 'je-patiente' }),
    { email: 'claire@exemple.fr', prenom: 'Claire', interet: 'les_deux', profil: null, source: 'je-patiente' });
  assert.equal(inscription({ email: 'claire@exemple.fr', consentement: false }), null);
  assert.equal(inscription({ email: 'pas-une-adresse', consentement: true }), null);
  assert.equal(inscription({ email: 'robot@exemple.fr', consentement: true, site: 'http://spam' }), null);
  assert.deepEqual(inscription({ email: 'a@exemple.fr', consentement: true, interet: 'autre', source: 'ailleurs' }),
    { email: 'a@exemple.fr', prenom: null, interet: 'deleguer', profil: null, source: 'page-attente' });
});

test('fondateur : e-mail à l’équipe signale une inscription non enregistrée', () => {
  const i = { email: 'a@exemple.fr', prenom: null, interet: 'resoudre', profil: null, source: 'page-attente' };
  assert.match(mailEquipe(i, true), /enregistrée dans Supabase/);
  assert.match(mailEquipe(i, false), /ATTENTION/);
});

test('fondateur : refus et indisponibilité', async () => {
  const post = (body, h = {}) => new Request('https://flemme.org/api/fondateur', { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(body) });
  assert.equal((await handler(new Request('https://flemme.org/api/fondateur'))).status, 405);
  assert.equal((await handler(post({ email: 'a@exemple.fr', consentement: true }, { origin: 'https://ailleurs.example' }))).status, 403);
  assert.equal((await handler(post({ email: 'x', consentement: true }))).status, 400);
  const avant = { ...process.env }; delete process.env.VITE_SUPABASE_URL; delete process.env.RESEND_API_KEY;
  try { assert.equal((await handler(post({ email: 'a@exemple.fr', consentement: true }))).status, 503); } finally { Object.assign(process.env, avant); }
});
