import { test } from 'node:test';
import assert from 'node:assert/strict';
import handler, { alerte, secretOk } from '../netlify/functions/alerte.mjs';

const body = (kind: string, payload: Record<string, unknown>) => ({ source: 'flemme_v2', id: 1, kind, task_id: '1234abcd-0000-4000-8000-000000000000', payload });

test('signalement : sujet court, texte échappé, lien vers l’admin', () => {
  const m = alerte(body('report', { title: 'Monter <script>', actor: 'Lou', text: 'Pas venu\nDeux fois', owner: 'Ben', brigadier: 'Lou' }), 'https://preprod.example');
  assert.equal(m.subject, 'Signalement : Monter <script>');
  assert.match(m.html, /Monter &lt;script&gt;/); assert.doesNotMatch(m.html, /<script>/);
  assert.match(m.html, /Pas venu<br>Deux fois/); assert.match(m.html, /https:\/\/preprod\.example\/admin/);
  assert.match(m.text, /Flemme : 1234abcd/);
});
test('nouvelle flemme et accord : montants en euros', () => {
  assert.match(alerte(body('task_created', { title: 'CV', place: 'À distance', budget: null, owner: 'Ben' })).text, /Prix à proposer/);
  assert.match(alerte(body('task_created', { title: 'CV', place: 'Aix', budget: 2500, owner: 'Ben' })).text, /25,00/);
  const m = alerte(body('agreement', { title: 'Meuble', owner: 'Ben', brigadier: 'Lou', amount: 4005, commission: 401 }));
  assert.match(m.text, /40,05/); assert.match(m.text, /4,01/);
});
test('ancien format FlemmeV2.0 ou événement inconnu : rien à envoyer', () => {
  assert.equal(alerte({ type: 'INSERT', table: 'demandes', record: {} }), null);
  assert.equal(alerte(body('autre', {})), null);
  assert.equal(alerte(null), null);
});
test('secret comparé en temps constant, refusé si absent', () => {
  assert.equal(secretOk('abc', 'abc'), true);
  assert.equal(secretOk('abd', 'abc'), false);
  assert.equal(secretOk('', 'abc'), false);
  assert.equal(secretOk('abc', ''), false);
});
test('fonction : secret requis, Resend appelé une fois avec le bon destinataire', async () => {
  const env = { ...process.env }, realFetch = globalThis.fetch;
  const calls: { url: string; body: { to: string[]; subject: string } }[] = [];
  Object.assign(process.env, { ALERTE_SECRET: 's3cret', RESEND_API_KEY: 're_test', ALERTE_EMAIL: 'equipe@example.org, ben@example.org' });
  globalThis.fetch = (async (url: string, init: RequestInit) => { calls.push({ url, body: JSON.parse(String(init.body)) }); return new Response('{}', { status: 200 }); }) as typeof fetch;
  try {
    const post = (secret: string, b: unknown) => handler(new Request('https://x/api/alerte', { method: 'POST', headers: { 'x-alerte-secret': secret }, body: JSON.stringify(b) }));
    assert.equal((await post('faux', body('report', { title: 'A' }))).status, 401);
    assert.equal((await post('s3cret', { table: 'messages' })).status, 204);
    assert.equal((await handler(new Request('https://x/api/alerte'))).status, 405);
    assert.equal(calls.length, 0);
    assert.equal((await post('s3cret', body('report', { title: 'A', text: 'B' }))).status, 200);
    assert.equal(calls.length, 1); assert.equal(calls[0].url, 'https://api.resend.com/emails');
    assert.deepEqual(calls[0].body.to, ['equipe@example.org', 'ben@example.org']);
  } finally { globalThis.fetch = realFetch; process.env = env; }
});

test('alerte : demande à valider (création et modification)', () => {
  const created = alerte({ source: 'flemme_v2', kind: 'task_created', task_id: 'abc', payload: { title: 'Trier mes papiers', place: 'Lyon', budget: null, owner: 'Camille', review: 'pending' } });
  assert.match(created!.subject, /^Demande à valider : Trier mes papiers/);
  assert.match(created!.html, /Valider dans l’admin/);
  const edited = alerte({ source: 'flemme_v2', kind: 'task_edited', task_id: 'abc', payload: { title: 'Trier mes papiers', review: 'pending' } });
  assert.match(edited!.subject, /^Demande modifiée à valider/);
  const published = alerte({ source: 'flemme_v2', kind: 'task_created', task_id: 'abc', payload: { title: 'X', review: 'published' } });
  assert.match(published!.subject, /^Nouvelle flemme/);
});

test('alerte : candidature et accord écrit à valider (lot 3)', () => {
  const offer = alerte({ source: 'flemme_v2', kind: 'offer_review', task_id: 'abc', payload: { title: 'Monter une étagère', brigadier: 'Basile', amount: 4200, owner: 'Ondine' } });
  assert.match(offer!.subject, /^Candidature à valider : Monter une étagère/);
  assert.match(offer!.text, /Forfait proposé : 42/);
  const doc = alerte({ source: 'flemme_v2', kind: 'agreement_review', task_id: 'abc', payload: { title: 'Monter une étagère', owner: 'Ondine', brigadier: 'Basile' } });
  assert.match(doc!.subject, /^Accord écrit à contrôler/);
});

test('alerte : demande d’aide humaine (lot 4), sans flemme', () => {
  const help = alerte({ source: 'flemme_v2', kind: 'help', task_id: null, payload: { topic: 'compte', text: 'Je ne reçois pas l’e-mail', user: 'Lou', title: null } });
  assert.match(help!.subject, /^Demande d’aide : Je ne reçois pas/);
  assert.match(help!.text, /Membre : Lou/);
});

// E-mails aux membres (notifications, migration 20261201150000, 01/12/2026).
import { membre } from '../netlify/functions/alerte.mjs';
const notif = (kind: string, payload: Record<string, unknown>) => ({ source: 'flemme_v2_membre', id: 2, kind, task_id: '1234abcd-0000-4000-8000-000000000000', payload });
test('membre : proposition reçue, au bon destinataire, lien vers la fiche, texte échappé', () => {
  const m = membre(notif('proposition', { to: 'ana@example.org', name: 'Ana', title: 'Box <b>', brigadier: 'Lou', amount: 2000 }), 'https://preprod.example');
  assert.deepEqual(m.to, ['ana@example.org']);
  assert.equal(m.subject, 'Nouvelle proposition : Box <b>');
  assert.match(m.html, /Bonjour Ana,/); assert.match(m.html, /Box &lt;b&gt;/); assert.doesNotMatch(m.html, /<b>Box/);
  assert.match(m.html, /https:\/\/preprod\.example\/flemme\/1234abcd-0000-4000-8000-000000000000/);
  assert.match(m.text, /20,00/);
});
test('membre : accord signé (payer ou non), livraison, alerte de recherche', () => {
  assert.match(membre(notif('accord_signe', { to: 'a@b.fr', title: 'T', payer: true })).text, /Payer la mission/);
  assert.match(membre(notif('accord_signe', { to: 'a@b.fr', title: 'T', payer: false })).text, /La mission peut commencer/);
  assert.match(membre(notif('livree', { to: 'a@b.fr', title: 'T' })).text, /sous 7 jours/);
  const r = membre(notif('recherche', { to: 'a@b.fr', name: 'Membre', title: 'CV', label: 'cv', place: 'À distance', budget: null }), 'https://x.example');
  assert.match(r.text, /^Bonjour,/); assert.match(r.text, /https:\/\/x\.example\/flemmes/); assert.match(r.text, /supprimez la recherche/);
});
test('membre : adresse absente ou invalide, type inconnu, mauvaise source → rien', () => {
  assert.equal(membre(notif('proposition', { title: 'T' })), null);
  assert.equal(membre(notif('proposition', { to: 'pas une adresse', title: 'T' })), null);
  assert.equal(membre(notif('inconnu', { to: 'a@b.fr' })), null);
  assert.equal(membre({ ...notif('proposition', { to: 'a@b.fr' }), source: 'flemme_v2' }), null);
  assert.equal(alerte(notif('proposition', { to: 'a@b.fr' })), null, 'les alertes équipe ignorent les e-mails membres');
});
