/* Formulaire des membres fondateurs (1er déc. 2026, demande de Ben : « il faut un vrai formulaire »).
   Chaque <form data-fondateur data-source="page-attente|je-patiente"> envoie son inscription à /api/fondateur
   (fonction Netlify netlify/functions/fondateur.mjs) : enregistrée dans Supabase et signalée à l'équipe par e-mail.
   Si le service ne répond pas, le visiteur est invité à écrire à bonjour@flemme.org : rien n'est perdu en silence. */
(() => {
  const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  document.querySelectorAll('form[data-fondateur]').forEach((form) => {
    const err = form.querySelector('[data-erreur]'), bouton = form.querySelector('button[type="submit"]');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const champ = (n) => form.elements[n];
      const email = champ('email').value.trim(), prenom = champ('prenom') ? champ('prenom').value.trim() : '';
      err.textContent = '';
      if (!MAIL.test(email)) { err.textContent = 'Il manque une adresse e-mail valide pour vous prévenir.'; champ('email').focus(); return; }
      if (!champ('consentement').checked) { err.textContent = 'Cochez la case pour que l’on puisse vous prévenir du lancement.'; champ('consentement').focus(); return; }
      const interet = (form.querySelector('input[name="interet"]:checked') || {}).value || 'deleguer';
      const profil = typeof window.flemmeProfilTest === 'function' ? window.flemmeProfilTest() : '';
      bouton.disabled = true;
      try {
        const r = await fetch('/api/fondateur', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, prenom, interet, profil, consentement: true, source: form.dataset.source || 'page-attente', site: champ('site') ? champ('site').value : '' }) });
        if (!r.ok) throw new Error(String(r.status));
        const merci = document.createElement('div');
        merci.className = 'vc-fondateur-merci'; merci.setAttribute('role', 'status'); merci.tabIndex = -1;
        const h = document.createElement('h3'); h.textContent = prenom ? `Bienvenue, ${prenom} !` : 'Bienvenue parmi les fondateurs !';
        const p = document.createElement('p'); p.textContent = `C’est noté pour ${email}. On vous prévient en priorité à l’ouverture de la bêta, en janvier 2027. Pour quitter la liste, un simple e-mail à bonjour@flemme.org suffit.`;
        const a = document.createElement('a'); a.className = 'lp-lien vc-lien'; a.href = form.dataset.jeux || 'je-patiente.html#jeux'; a.textContent = 'En attendant, un petit jeu ?';
        merci.append(h, p, a); form.replaceWith(merci); merci.focus({ preventScroll: true });
      } catch {
        bouton.disabled = false;
        err.innerHTML = 'L’inscription n’a pas pu être enregistrée. Réessayez dans un instant, ou écrivez-nous à <a href="mailto:bonjour@flemme.org?subject=Devenir%20membre%20fondateur">bonjour@flemme.org</a>.';
      }
    });
  });
})();
