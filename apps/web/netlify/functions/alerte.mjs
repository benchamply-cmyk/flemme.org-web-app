// FLEMME V2 — alerte e-mail à l'équipe (fonction Netlify, /api/alerte).
// Appelée par Supabase (pg_net, voir supabase/migrations/20261103130000_flemme_v2_admin.sql) à chaque nouvelle flemme,
// accord conclu ou signalement. Envoie l'e-mail via Resend.
// Variables Netlify : RESEND_API_KEY, ALERTE_SECRET (obligatoires), ALERTE_EMAIL, ALERTE_FROM, NOTIF_FROM (facultatives).
// Depuis le 01/12/2026 (v2.5.0, recommandation n° 5) : écrit aussi aux membres (source « flemme_v2_membre », migration
// 20261201150000) : nouvelle proposition, accord à signer, mission livrée, alerte de recherche… Destinataire fourni par la
// base seulement (requête signée par le secret), jamais par un tiers.
// Les anciens appels du site FlemmeV2.0 (tables demandes/messages) sont ignorés sans erreur.
import { timingSafeEqual } from 'node:crypto';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const euros = cents => Number.isInteger(cents) ? new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(cents / 100) : '';
const short = (s, n = 60) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

// Comparaison du secret en temps constant.
export function secretOk(given, expected) {
  if (!expected) return false;
  const a = Buffer.from(given || ''), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function html(title, lines, site, button) {
  return `<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#16131f;max-width:520px">
<p style="font-size:20px;font-weight:800;margin:0 0 12px">${esc(title)}</p>
${lines.filter(([, v]) => v).map(([k, v]) => `<p style="margin:0 0 6px"><b>${esc(k)} :</b> ${esc(v).replace(/\n/g, '<br>')}</p>`).join('')}
<p style="margin:20px 0"><a href="${esc(site)}/admin" style="background:#16131f;color:#a5ccff;text-decoration:none;font-weight:800;padding:12px 20px;border-radius:999px">${esc(button)}</a></p>
<p style="font-size:12px;color:#3f3a55">Alerte automatique de flemme.org</p></div>`;
}
const text = (title, lines, site) => [title, '', ...lines.filter(([, v]) => v).map(([k, v]) => `${k} : ${v}`), '', site + '/admin'].join('\n');

// Contenu de l'e-mail selon l'événement, ou null s'il n'y a rien à envoyer.
export function alerte(body, site = 'https://flemme.org') {
  if (!body || body.source !== 'flemme_v2' || !body.payload || typeof body.payload !== 'object') return null;
  const p = body.payload, ref = ['Flemme', String(body.task_id || '').slice(0, 8)];
  let subject, title, lines, button;
  if (body.kind === 'report') {
    subject = `Signalement : ${short(p.title)}`; title = 'Un désaccord a été signalé'; button = 'Ouvrir les litiges';
    lines = [['Flemme', p.title], ['Signalé par', p.actor], ['Message', p.text], ['Déposant', p.owner], ['Brigadier', p.brigadier], ref];
  } else if (body.kind === 'task_created' || body.kind === 'task_edited') {
    // Validation des demandes (migration parcours) : la demande attend une décision dans /admin.
    const toReview = p.review === 'pending', edited = body.kind === 'task_edited';
    subject = `${toReview ? (edited ? 'Demande modifiée à valider' : 'Demande à valider') : 'Nouvelle flemme'} : ${short(p.title)}`;
    title = toReview ? (edited ? 'Une demande modifiée attend votre validation' : 'Une nouvelle demande attend votre validation') : edited ? 'Flemme modifiée' : 'Nouvelle flemme publiée';
    button = toReview ? 'Valider dans l’admin' : 'Ouvrir l’admin';
    lines = [['Flemme', p.title], ['Lieu', p.place], ['Budget', p.budget == null ? 'Prix à proposer' : euros(p.budget)], ['Déposant', p.owner], ref];
  } else if (body.kind === 'agreement') {
    subject = `Accord conclu : ${short(p.title)}`; title = 'Un accord a été conclu'; button = 'Ouvrir l’admin';
    lines = [['Flemme', p.title], ['Déposant', p.owner], ['Brigadier', p.brigadier], ['Forfait', euros(p.amount)], ['Commission FLEMME à régler', euros(p.commission)], ref];
  } else if (body.kind === 'offer_review') {
    subject = `Candidature à valider : ${short(p.title)}`; title = 'Une candidature attend votre validation'; button = 'Valider dans l’admin';
    lines = [['Flemme', p.title], ['Brigadier', p.brigadier], ['Forfait proposé', p.amount == null ? null : euros(p.amount)], ['Déposant', p.owner], ref];
  } else if (body.kind === 'agreement_review') {
    subject = `Accord écrit à contrôler : ${short(p.title)}`; title = 'Un accord écrit attend votre contrôle'; button = 'Contrôler dans l’admin';
    lines = [['Flemme', p.title], ['Déposant', p.owner], ['Brigadier', p.brigadier], ref];
  } else if (body.kind === 'help') {
    subject = `Demande d’aide : ${short(p.text)}`; title = 'Un membre demande de l’aide'; button = 'Répondre dans l’admin';
    lines = [['Membre', p.user], ['Sujet', p.topic], ['Message', p.text], ['Flemme', p.title]];
  } else return null;
  return { subject, html: html(title, lines, site, button), text: text(title, lines, site) };
}

// ——— E-mails aux membres (notifications, 01/12/2026) ———
const MEMBRE = {
  proposition: p => ({ subject: `Nouvelle proposition : ${short(p.title)}`, title: 'Vous avez reçu une proposition',
    lines: [['Demande', p.title], ['Proposée par', p.brigadier], ['Prix proposé', euros(p.amount)]],
    intro: 'Comparez-la dans Mon espace : vous retenez une seule proposition, puis l’accord est relu par l’équipe.', button: 'Voir la proposition' }),
  retenue: p => ({ subject: `Proposition retenue : ${short(p.title)}`, title: 'Votre proposition est retenue',
    lines: [['Demande', p.title], ['Déposant', p.owner]], intro: 'Prochaine étape : l’accord écrit, relu par l’équipe, puis signé par vous deux.', button: 'Ouvrir la mission' }),
  accord_pret: p => ({ subject: `Accord prêt à signer : ${short(p.title)}`, title: 'L’accord est prêt à signer',
    lines: [['Mission', p.title], ['Déposant', p.owner], ['Brigadier', p.brigadier]], intro: 'Relisez-le et signez-le dans Mon espace.', button: 'Signer l’accord' }),
  a_signer: p => ({ subject: `À vous de signer : ${short(p.title)}`, title: 'C’est à votre tour de signer',
    lines: [['Mission', p.title]], intro: 'L’autre membre a signé l’accord. Il ne manque plus que votre signature.', button: 'Signer l’accord' }),
  accord_signe: p => ({ subject: `Accord signé : ${short(p.title)}`, title: 'L’accord est signé par vous deux',
    lines: [['Mission', p.title], ['Déposant', p.owner], ['Brigadier', p.brigadier]],
    intro: p.payer ? 'Réglez la mission via Flemme : l’argent reste bloqué jusqu’à votre validation.' : 'La mission peut commencer.', button: p.payer ? 'Payer la mission' : 'Ouvrir la mission' }),
  livree: p => ({ subject: `Mission livrée : ${short(p.title)}`, title: 'Votre mission est déclarée livrée',
    lines: [['Mission', p.title], ['Brigadier', p.brigadier]],
    intro: 'Vérifiez le résultat puis confirmez. Sans réponse ni désaccord signalé sous 7 jours, le paiement sera libéré.', button: 'Vérifier et confirmer' }),
  validee: p => ({ subject: `Mission validée : ${short(p.title)}`, title: 'Mission validée, merci !',
    lines: [['Mission', p.title]], intro: p.viaFlemme ? 'Le paiement est libéré pour vous.' : 'La mission est terminée.', button: 'Ouvrir la mission' }),
  recherche: p => ({ subject: `Nouvelle demande : ${short(p.title)}`, title: 'Une demande correspond à votre recherche',
    lines: [['Demande', p.title], ['Lieu', p.place], ['Budget', p.budget == null ? 'Prix à proposer' : euros(p.budget)], ['Votre recherche', p.label]],
    intro: 'Proposez votre aide avant les autres.', button: 'Voir la demande',
    pied: 'Vous recevez au plus un e-mail par recherche et par jour. Pour arrêter, supprimez la recherche dans Mon espace › Trouver.' }),
};
/** E-mail à un membre, ou null (charge invalide, adresse absente, type inconnu). */
export function membre(body, site = 'https://flemme.org') {
  if (!body || body.source !== 'flemme_v2_membre' || !body.payload || typeof body.payload !== 'object') return null;
  const p = body.payload, build = MEMBRE[body.kind], to = String(p.to || '').trim();
  if (!build || !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(to)) return null;
  const m = build(p), task = /^[0-9a-f-]{36}$/i.test(String(body.task_id || '')) ? body.task_id : null;
  const link = body.kind === 'recherche' || !task ? `${site}/flemmes` : `${site}/flemme/${task}`;
  const salut = p.name && p.name !== 'Membre' ? `Bonjour ${p.name},` : 'Bonjour,';
  const pied = m.pied || 'E-mail de suivi de vos missions sur flemme.org.';
  const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#16131f;max-width:520px">
<p style="margin:0 0 12px">${esc(salut)}</p>
<p style="font-size:20px;font-weight:800;margin:0 0 12px">${esc(m.title)}</p>
${m.lines.filter(([, v]) => v).map(([k, v]) => `<p style="margin:0 0 6px"><b>${esc(k)} :</b> ${esc(v)}</p>`).join('')}
<p style="margin:12px 0">${esc(m.intro)}</p>
<p style="margin:20px 0"><a href="${esc(link)}" style="background:#16131f;color:#a5ccff;text-decoration:none;font-weight:800;padding:12px 20px;border-radius:999px">${esc(m.button)}</a></p>
<p style="font-size:12px;color:#3f3a55">${esc(pied)} Une question ? Répondez à cet e-mail ou écrivez à bonjour@flemme.org.</p></div>`;
  const text = [salut, '', m.title, '', ...m.lines.filter(([, v]) => v).map(([k, v]) => `${k} : ${v}`), '', m.intro, '', `${m.button} : ${link}`, '', pied].join('\n');
  return { to: [to], subject: m.subject, html, text };
}

export default async req => {
  if (req.method !== 'POST') return new Response('', { status: 405 });
  const secret = process.env.ALERTE_SECRET, key = process.env.RESEND_API_KEY;
  if (!secret || !key) return new Response('Alerte non configurée', { status: 503 });
  if (!secretOk(req.headers.get('x-alerte-secret'), secret)) return new Response('', { status: 401 });
  let mail;
  const site = (process.env.URL || 'https://flemme.org').replace(/\/+$/, '');
  try { const body = await req.json(); mail = body?.source === 'flemme_v2_membre' ? membre(body, site) : alerte(body, site); }
  catch { return new Response('', { status: 400 }); }
  if (!mail) return new Response(null, { status: 204 });
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: (mail.to && process.env.NOTIF_FROM) || process.env.ALERTE_FROM || 'FLEMME <alertes@flemme.org>',
      to: mail.to || (process.env.ALERTE_EMAIL || 'ben.champly@gmail.com').split(',').map(s => s.trim()).filter(Boolean),
      ...(mail.to ? { reply_to: 'bonjour@flemme.org' } : {}),
      subject: mail.subject, html: mail.html, text: mail.text,
    }),
    signal: AbortSignal.timeout(10000),
  });
  return new Response(r.ok ? 'ok' : 'Resend : ' + r.status, { status: r.ok ? 200 : 502 });
};

export const config = { path: '/api/alerte' };
