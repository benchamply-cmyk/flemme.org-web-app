// FLEMME — inscription des membres fondateurs (fonction Netlify, /api/fondateur). 1er déc. 2026, demande de Ben :
// « il faut un vrai formulaire ». Appelée par le formulaire de la page d'attente et de Je patiente (public/bientot/fondateur.js).
// 1. Enregistre l'inscription dans Supabase (public.flemme_inscrire_fondateur, migration 20261201020000), avec la clé publiable.
// 2. Prévient l'équipe par e-mail (Resend), si la clé est là. Si la base n'est pas prête (migration non appliquée),
//    l'e-mail seul suffit à ne rien perdre ; si les deux échouent, le visiteur est invité à écrire à bonjour@flemme.org.
// Variables Netlify déjà présentes : VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, RESEND_API_KEY ;
// facultatives : ALERTE_EMAIL (destinataires), ALERTE_FROM (expéditeur). Aucune nouvelle variable n'est nécessaire.
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const INTERETS = ['deleguer', 'resoudre', 'les_deux'];
const SOURCES = ['page-attente', 'je-patiente'];

/** Valide et nettoie une inscription ; null si elle est refusée (adresse invalide, consentement absent, robot). */
export function inscription(b) {
  if (!b || typeof b !== 'object' || b.site) return null; // champ « site » caché : rempli par les robots seulement
  const email = String(b.email ?? '').trim().toLowerCase();
  if (email.length < 6 || email.length > 254 || !MAIL.test(email) || b.consentement !== true) return null;
  const prenom = String(b.prenom ?? '').trim().slice(0, 60) || null;
  const profil = String(b.profil ?? '').trim().slice(0, 120) || null;
  return { email, prenom, interet: INTERETS.includes(b.interet) ? b.interet : 'deleguer', profil, source: SOURCES.includes(b.source) ? b.source : 'page-attente' };
}

const LIBELLES = { deleguer: 'Déléguer ses flemmes', resoudre: 'Résoudre des flemmes (Brigadier)', les_deux: 'Les deux' };
/** Texte de l'e-mail envoyé à l'équipe. */
export function mailEquipe(i, enregistre) {
  return [
    'Nouveau membre fondateur sur flemme.org', '',
    `E-mail : ${i.email}`, `Prénom : ${i.prenom || '(non renseigné)'}`, `Intéressé par : ${LIBELLES[i.interet]}`,
    ...(i.profil ? [`Profil du test : ${i.profil}`] : []), `Formulaire : ${i.source}`, '',
    enregistre ? 'Inscription enregistrée dans Supabase (flemme_v2.membres_fondateurs).' : 'ATTENTION : non enregistrée dans Supabase (migration 20261201020000 absente ou base indisponible). Garder cet e-mail.',
  ].join('\n');
}

export default async function handler(req) {
  const env = (k) => globalThis.Netlify?.env.get(k) ?? process.env[k];
  if (req.method !== 'POST') return json(405, { error: 'method' });
  const origin = new URL(req.url).origin;
  if (req.headers.get('origin') && req.headers.get('origin') !== origin) return json(403, { error: 'forbidden' });
  if (!req.headers.get('content-type')?.startsWith('application/json')) return json(415, { error: 'content_type' });
  const raw = await req.text(); if (raw.length > 4000) return json(413, { error: 'too_large' });
  let b; try { b = JSON.parse(raw); } catch { return json(400, { error: 'invalid' }); }
  const i = inscription(b);
  if (!i) return json(400, { error: 'invalid' });

  let enregistre = false;
  const url = env('VITE_SUPABASE_URL'), cle = env('VITE_SUPABASE_PUBLISHABLE_KEY');
  if (url && cle && !/^sb_secret_|service_role/.test(cle)) {
    try {
      const r = await fetch(`${url.replace(/\/+$/, '')}/rest/v1/rpc/flemme_inscrire_fondateur`, {
        method: 'POST', headers: { apikey: cle, Authorization: `Bearer ${cle}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_email: i.email, p_prenom: i.prenom, p_interet: i.interet, p_profil: i.profil, p_source: i.source }),
        signal: AbortSignal.timeout(8000),
      });
      enregistre = r.ok;
    } catch { /* base indisponible : on tente l'e-mail */ }
  }

  let prevenu = false;
  const resend = env('RESEND_API_KEY');
  if (resend) {
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: `Bearer ${resend}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: env('ALERTE_FROM') || 'FLEMME <alertes@flemme.org>',
          to: (env('ALERTE_EMAIL') || 'bonjour@flemme.org').split(',').map((s) => s.trim()).filter(Boolean),
          reply_to: i.email, subject: `Membre fondateur : ${i.prenom ? i.prenom + ' · ' : ''}${i.email}`, text: mailEquipe(i, enregistre),
        }),
        signal: AbortSignal.timeout(8000),
      });
      prevenu = r.ok;
    } catch { /* e-mail indisponible */ }
  }
  if (!enregistre && !prevenu) return json(503, { error: 'indisponible' });
  return json(200, { ok: true, enregistre, prevenu });
}

export const config = { path: '/api/fondateur', rateLimit: { action: 'rate_limit', windowLimit: 5, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
