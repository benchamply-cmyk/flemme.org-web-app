// Registre et résolution des feature flags (src/flags.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLES, FLAGS, environnementDepuis, estActif, flagDePage, lireLignes, repliPage, resoudreFlags } from '../src/flags.ts';

test('chaque clé suit domaine.fonction et chaque variante a des valeurs', () => {
  for (const k of CLES) {
    assert.match(k, /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/, k);
    const def: { valeurs?: readonly string[]; type: string } = FLAGS[k];
    assert.equal(def.type === 'variante', !!def.valeurs?.length, k);
  }
});

test('environnement de build : branches persistantes, aperçu = preprod, poste local = local', () => {
  assert.equal(environnementDepuis('prod', 'production'), 'prod');
  assert.equal(environnementDepuis('beta', 'branch-deploy'), 'preprod', 'environnement bêta retiré le 02/12/2026');
  assert.equal(environnementDepuis('feature/x', 'deploy-preview'), 'preprod');
  assert.equal(environnementDepuis('', ''), 'local');
});

test('testeurs : actif seulement avec l’accès bêta', () => {
  assert.equal(estActif('tous', false), true);
  assert.equal(estActif('testeurs', false), false);
  assert.equal(estActif('testeurs', true), true);
  assert.equal(estActif('off', true), false);
});

test('sans base : le registre s’applique ; la base l’emporte ; lignes inconnues ignorées', () => {
  const defaut = resoudreFlags('prod', null, false);
  assert.equal(defaut['formulaires.resoudre'].etat, 'tous', 'rien ne change en prod à la fusion');
  assert.equal(defaut['formulaires.deleguer'].actif, true);
  const base = resoudreFlags('prod', [
    { key: 'formulaires.deleguer', state: 'off', value: null },
    { key: 'formulaires.resoudre', state: 'testeurs', value: null },
    { key: 'design.theme', state: 'tous', value: 'nuit' },
    { key: 'inconnu.flag', state: 'tous', value: null },
    { key: 'espace.aide', state: 'peut-etre' as never, value: null },
  ], true);
  assert.equal(base['formulaires.deleguer'].actif, false);
  assert.equal(base['formulaires.resoudre'].actif, true);
  assert.ok(!('design.theme' in base), 'flag retiré le 30/11/2026 : sa ligne en base est ignorée');
  assert.equal(base['espace.aide'].source, 'registre');
  assert.ok(!('inconnu.flag' in base));
});

test('lecture : appel public sans session, repli null si erreur', async () => {
  let appel: { url: string; body: string } | null = null;
  const ok = (async (url: string, init: RequestInit) => { appel = { url, body: String(init.body) }; return new Response(JSON.stringify({ flags: [{ key: 'espace.aide', state: 'off', value: null }] })); }) as unknown as typeof fetch;
  assert.deepEqual(await lireLignes('https://x.supabase.co/', 'sb_publishable_x', 'preprod', ok), [{ key: 'espace.aide', state: 'off', value: null }]);
  assert.equal(appel!.url, 'https://x.supabase.co/rest/v1/rpc/flemme_flags');
  assert.deepEqual(JSON.parse(appel!.body), { p_environment: 'preprod' });
  assert.equal(await lireLignes('https://x.supabase.co', 'k', 'prod', (async () => new Response('', { status: 404 })) as unknown as typeof fetch), null);
  assert.equal(await lireLignes('https://x.supabase.co', 'k', 'prod', (async () => { throw new Error('réseau'); }) as unknown as typeof fetch), null);
  assert.equal(await lireLignes('', '', 'prod'), null);
});

test('référence du 30/11/2026 (Drive) : défauts preprod et prod (colonne bêta retirée le 02/12/2026)', () => {
  // Écart voulu : attente.jeux éteint en prod (demande de Ben du 01/12/2026, PR #133).
  for (const k of ['modele.version', 'design.theme', 'navigation.style', 'catalogue.services']) assert.ok(!(k in FLAGS), k + ' retiré');
  // Preprod et poste local : tout allumé.
  for (const env of ['preprod', 'local'] as const) for (const k of CLES)
    assert.equal(resoudreFlags(env, null, false)[k].etat, env === 'preprod' && k === 'espace.pre_beta' ? 'off' : 'tous', `${env} ${k}`);
  const prod = resoudreFlags('prod', null, false);
  const allumesProd = ['page.attente', 'page.je_patiente', 'page.configurateur', 'attente.demo', 'attente.inscription', 'attente.faq',
    'espace.refonte', 'espace.pre_beta', 'formulaires.deleguer', 'formulaires.resoudre'];
  for (const k of CLES) assert.equal(prod[k].etat, allumesProd.includes(k) ? 'tous' : 'off', 'prod ' + k);
});

test('pages : adresse → flag, et repli vers l’accueil ou la page d’attente', () => {
  assert.equal(flagDePage('/concept'), 'page.concept');
  assert.equal(flagDePage('/concept.html'), 'page.concept');
  assert.equal(flagDePage('/'), 'page.accueil');
  assert.equal(flagDePage('/bientot/'), 'page.attente');
  assert.equal(flagDePage('/bientot/je-patiente.html'), 'page.je_patiente');
  assert.equal(flagDePage('/mentions'), null, 'mentions et confidentialité : sans flag');
  assert.equal(flagDePage('/mon-espace'), null);
  assert.equal(repliPage(resoudreFlags('preprod', null, false)), '/');
  assert.equal(repliPage(resoudreFlags('prod', null, false)), '/bientot/');
  assert.equal(repliPage(resoudreFlags('prod', [{ key: 'page.attente', state: 'off', value: null }], false)), null);
});

test('mode pré-bêta : allumé en prod, éteint en preprod (01/12/2026), éteint depuis la base pour ouvrir la bêta', () => {
  assert.equal(resoudreFlags('preprod', null, false)['espace.pre_beta'].actif, false);
  assert.equal(resoudreFlags('prod', null, false)['espace.pre_beta'].actif, true);
  assert.equal(resoudreFlags('prod', [{ key: 'espace.pre_beta', state: 'off', value: null }], false)['espace.pre_beta'].actif, false, 'ouverture de la bêta depuis /admin');
  assert.equal(resoudreFlags('prod', null, false)['compte.creation'].actif, false);
  assert.equal(resoudreFlags('preprod', null, false)['compte.creation'].actif, true);
});
