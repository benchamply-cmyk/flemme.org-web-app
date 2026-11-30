import { lire, record, recompense, lienJeu, partager } from './commun.js';

export function monter(zone, signal) {
  zone.innerHTML = `
    <p>Trois épreuves pour monter sur le podium du canapé.</p>
    <div class="jx-actions"><button data-epreuve="immobilite">Immobilité</button><button data-epreuve="minimum">Minimum syndical</button><button data-epreuve="report">Reports synchronisés</button></div>
    <div class="jx-panneau" data-aire tabindex="-1"></div>
    <p role="status" data-resultat></p>
    <button data-partage>Défier un ami</button>`;
  const aire = zone.querySelector('[data-aire]');
  const resultat = zone.querySelector('[data-resultat]');
  const epreuves = ['immobilite', 'minimum', 'report'];
  const titres = ['Immobilité', 'Minimum syndical', 'Reports synchronisés'];
  let session, epreuve, timer;

  function conclure(score, message) {
    clearInterval(timer);
    session.abort();
    const meilleur = record('olympiades.' + epreuve, score);
    const total = epreuves.reduce((somme, nom) => somme + Number(lire('olympiades.' + nom)), 0);
    const medaille = total >= 9 ? recompense('olympiades', 'Or du canapé') : total >= 5 ? recompense('olympiades', 'Argent du moindre effort') : 'Participation';
    resultat.textContent = `${message} · Record de l’épreuve ${meilleur} · Podium ${medaille}`;
  }

  function ouvrir(nom, focus = true) {
    session?.abort();
    clearInterval(timer);
    session = new AbortController();
    const ecoute = { signal: session.signal };
    epreuve = nom;
    resultat.textContent = '';
    if (nom === 'immobilite') {
      aire.innerHTML = '<p>Après le départ, évitez clics et touches pendant 10 secondes.</p><button>Présent sur le canapé</button><p data-chrono></p>';
      aire.querySelector('button').addEventListener('click', e => {
        e.currentTarget.disabled = true;
        const depart = performance.now();
        const chrono = aire.querySelector('[data-chrono]');
        chrono.textContent = '0 / 10 s';
        const fin = () => {
          const s = Math.min(10, Math.floor((performance.now() - depart) / 1000));
          conclure(Math.ceil(s / 2), `${s} s d’immobilité`);
        };
        document.addEventListener('pointerdown', fin, ecoute);
        document.addEventListener('keydown', fin, ecoute);
        timer = setInterval(() => {
          const s = Math.floor((performance.now() - depart) / 1000);
          chrono.textContent = Math.min(s, 10) + ' / 10 s';
          if (s >= 10) fin();
        }, 100);
      }, ecoute);
    } else if (nom === 'minimum') {
      aire.innerHTML = '<p>Validez votre dispense en le moins de clics possible.</p><div class="jx-actions"><button>Lire le règlement</button><button>Demander le formulaire</button><button data-bon>Valider la dispense</button></div>';
      let clics = 0;
      aire.addEventListener('click', e => {
        const bouton = e.target.closest('button');
        if (!bouton) return;
        clics += 1;
        if (bouton.hasAttribute('data-bon')) conclure(Math.max(1, 4 - clics), `${clics} clic(s) pour une dispense`);
        else resultat.textContent = 'Ce détour était facultatif.';
      }, ecoute);
    } else {
      const taches = ['Arroser la plante', 'Ranger un tiroir', 'Sortir les poubelles', 'Répondre au syndic', 'Trier les photos'];
      aire.innerHTML = '<p>Programmez cinq rappels sans en empiler deux le même jour.</p><form class="jx-reglages"></form>';
      const form = aire.querySelector('form');
      form.innerHTML = taches.map(tache => `<label>${tache}<select required><option value="">Choisir un jour</option>${['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi'].map(j => `<option>${j}</option>`).join('')}</select></label>`).join('') + '<button>Planifier les reports</button>';
      form.addEventListener('submit', e => {
        e.preventDefault();
        const score = new Set([...form.querySelectorAll('select')].map(select => select.value)).size;
        conclure(score, `${score} jour(s) de report distincts`);
      }, ecoute);
    }
    if (focus) aire.focus({ preventScroll: true });
  }
  zone.querySelectorAll('[data-epreuve]').forEach(b => b.addEventListener('click', () => ouvrir(b.dataset.epreuve), { signal }));
  zone.querySelector('[data-partage]').addEventListener('click', () => {
    const url = new URL(lienJeu('olympiades'));
    url.searchParams.set('epreuve', epreuve);
    partager({ title: 'Olympiades de la Flemme', text: 'Défi · ' + titres[epreuves.indexOf(epreuve)], url: url.href }, resultat);
  }, { signal });
  signal.addEventListener('abort', () => { session?.abort(); clearInterval(timer); }, { once: true });
  const demande = new URLSearchParams(location.search).get('epreuve');
  ouvrir(epreuves.includes(demande) ? demande : 'immobilite', false);
}
