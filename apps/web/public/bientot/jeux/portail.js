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
  <div class="jx-console">
    <div class="jx-cadre">
      <div class="jx-cadre-haut"><span class="jx-voyant" aria-hidden="true"></span><span>FLEMME.ORG</span></div>
      <div class="jx-lcd">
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
        </div>
      </div>
    </div>
    <div class="jx-commandes" role="group" aria-label="Commandes de la console">
      <div class="jx-croix">
        <button data-direction="ArrowUp" aria-label="Haut">▴</button>
        <button data-direction="ArrowLeft" aria-label="Gauche">◂</button>
        <button data-direction="ArrowRight" aria-label="Droite">▸</button>
        <button data-direction="ArrowDown" aria-label="Bas">▾</button>
      </div>
      <div class="jx-ab">
        <button data-console-retour aria-label="B · Retour au catalogue">B</button>
        <button data-console-action aria-label="A · Action">A</button>
      </div>
    </div>
    <div class="jx-haut-parleur" aria-hidden="true"></div>
  </div>`;
const grille = app.querySelector('nav');
const ecran = app.querySelector('.jx-ecran');
const titre = ecran.querySelector('h3');
const contenu = ecran.querySelector('.jx-contenu');
let session;
let selection;
const cadre = app.querySelector('.jx-cadre');

cadre.addEventListener('focusin', e => {
  if (e.target.matches('a, button, select, canvas')) selection = e.target;
});

function controles() {
  const racine = ecran.hidden ? grille : contenu;
  return [...racine.querySelectorAll('a[href], button, select, canvas')]
    .filter(element => !element.disabled && !element.closest('[hidden]'));
}

function envoyerTouche(touche) {
  const arene = contenu.querySelector('canvas.jx-arene');
  if (contenu.querySelector('[data-stop]:not([hidden])') && arene) {
    arene.dispatchEvent(new KeyboardEvent('keydown', { key: touche, code: touche === ' ' ? 'Space' : touche }));
    return true;
  }
  return false;
}

app.querySelectorAll('[data-direction]').forEach(bouton => bouton.addEventListener('click', () => {
  const direction = bouton.dataset.direction;
  if (envoyerTouche(direction)) return;
  const elements = controles();
  if (!elements.length) return;
  const courant = elements.indexOf(selection);
  const sens = direction === 'ArrowUp' || direction === 'ArrowLeft' ? -1 : 1;
  elements[courant < 0 ? 0 : (courant + sens + elements.length) % elements.length].focus();
}));

app.querySelector('[data-console-action]').addEventListener('click', () => {
  if (envoyerTouche(' ')) return;
  const elements = controles();
  const cible = elements.includes(selection) ? selection : elements[0];
  if (!cible) return;
  if (cible.matches('select')) {
    cible.focus();
    try { cible.showPicker?.(); } catch { /* Le sélecteur conserve le focus. */ }
    return;
  }
  cible.click();
});
app.querySelector('[data-console-retour]').addEventListener('click', () => {
  if (!ecran.hidden) location.hash = 'jeux';
});

async function naviguer() {
  const ancre = location.hash.slice(1);
  const id = Object.hasOwn(anciennesAncres, ancre) ? anciennesAncres[ancre] : ancre;
  const jeu = Object.hasOwn(jeux, id) ? jeux[id] : null;
  const ouvert = !ecran.hidden;
  session?.abort();
  contenu.replaceChildren();
  selection = undefined;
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
  cadre.scrollIntoView({ block: 'start' });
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
