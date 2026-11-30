const jeux = {
  'flemme-ninja': ['Flemme Ninja', 'Glissez pour découper les corvées.', '⚡', () => import('./ninja.js')],
  'bureau-excuses': ['Bureau des Excuses', 'Obtenez un certificat de report.', '✉', () => import('./excuses.js')],
  olympiades: ['Olympiades de la Flemme', 'Trois épreuves de moindre effort.', '★', () => import('./olympiades.js')],
  roue: ['Roue de la Flemme', 'Tirez une dispense au hasard.', '◉', () => import('./roue.js')],
  flemmi: ['Flemmi', 'Prenez soin d’un paresseux.', '☾', () => import('./flemmi.js')],
  machine: ['Machine à ne rien faire', 'Lancez une pause sans objectif.', '⏸', () => import('./machine.js')],
};

const anciennesAncres = { corvees: 'flemme-ninja', excuses: 'bureau-excuses', canape: 'olympiades', test: 'olympiades' };
const app = document.querySelector('#jeux-app');
app.innerHTML = `
  <nav class="jx-grille" aria-label="Choisir un jeu">
    ${Object.entries(jeux).map(([id, [titre, description, icone]]) => `
      <a class="jx-carte" href="#${id}"><span class="jx-icone" aria-hidden="true">${icone}</span>
        <span><strong>${titre}</strong><small>${description}</small></span><span aria-hidden="true">→</span>
      </a>`).join('')}
  </nav>
  <div class="jx-ecran" hidden>
    <a class="jx-retour" href="#jeux">← Tous les jeux</a>
    <h3 tabindex="-1"></h3>
    <div class="jx-contenu"></div>
  </div>`;
const grille = app.querySelector('nav');
const ecran = app.querySelector('.jx-ecran');
const titre = ecran.querySelector('h3');
const contenu = ecran.querySelector('.jx-contenu');
let session;

async function naviguer() {
  const ancre = location.hash.slice(1);
  const id = Object.hasOwn(anciennesAncres, ancre) ? anciennesAncres[ancre] : ancre;
  const jeu = Object.hasOwn(jeux, id) ? jeux[id] : null;
  const ouvert = !ecran.hidden;
  session?.abort();
  contenu.replaceChildren();
  grille.hidden = Boolean(jeu);
  ecran.hidden = !jeu;
  if (!jeu) {
    if (ouvert && ancre === 'jeux') grille.querySelector('a').focus({ preventScroll: true });
    return;
  }
  const controle = new AbortController();
  session = controle;
  titre.textContent = jeu[0];
  titre.focus({ preventScroll: true });
  ecran.scrollIntoView({ block: 'start' });
  contenu.textContent = 'Chargement…';
  try {
    const module = await jeu[3]();
    if (!controle.signal.aborted) module.monter(contenu, controle.signal);
  } catch (erreur) {
    if (controle.signal.aborted) return;
    console.error(erreur);
    controle.abort();
    contenu.textContent = 'Le jeu n’a pas pu s’ouvrir. Revenez au portail et réessayez.';
  }
}

addEventListener('hashchange', naviguer);
naviguer();
