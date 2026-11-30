import { lire, ecrire, recompense } from './commun.js';

export function monter(zone, signal) {
  zone.innerHTML = `
    <div class="jx-panneau jx-flemmi"><span aria-hidden="true">🦥</span><p role="status"></p></div>
    <div class="jx-actions"><button data-soin="sieste">Faire la sieste</button><button data-soin="gouter">Donner un goûter</button><button data-soin="detente">Détendre Flemmi</button></div>`;
  const etat = zone.querySelector('[role=status]');
  const delai = 60 * 60 * 1000;
  let soins = lire('flemmi', {});
  if (!soins || typeof soins !== 'object') soins = {};
  const actions = { sieste: 'Flemmi vient de faire une sieste.', gouter: 'Flemmi a reçu un goûter.', detente: 'Flemmi a profité d’un moment calme.' };
  const actifs = () => Object.keys(actions).filter(soin => Date.now() - soins[soin] < delai);
  function afficher(message = '') {
    const nombre = actifs().length;
    etat.textContent = [message, `${nombre} / 3 besoins satisfaits`, nombre === 3 ? 'Flemmi est aux anges. Badge Gardien du hamac.' : 'Un soin compte pendant une heure.'].filter(Boolean).join(' ');
  }
  zone.querySelectorAll('button').forEach(bouton => bouton.addEventListener('click', () => {
    const soin = bouton.dataset.soin;
    const actuel = lire('flemmi', soins);
    soins = { ...soins, ...actuel, [soin]: Date.now() };
    ecrire('flemmi', soins);
    if (actifs().length === 3) recompense('flemmi', 'Gardien du hamac');
    afficher(actions[soin]);
  }, { signal }));
  afficher();
  const timer = setInterval(() => afficher(), 60000);
  signal.addEventListener('abort', () => clearInterval(timer), { once: true });
}
