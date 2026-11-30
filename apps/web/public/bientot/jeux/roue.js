import { lire, ecrire, recompense } from './commun.js';

const lots = ['Sieste autorisée', 'Vaisselle reportée', 'Pause officielle', 'Badge du canapé', 'Repos prolongé', 'Dispense de réunion'];

export function monter(zone, signal) {
  zone.innerHTML = `
    <p>Un tirage par jour sur cet appareil, pour une récompense symbolique.</p>
    <div class="jx-roue" aria-hidden="true"><div>${lots.map((_, i) => `<span style="--tour:${i * 60}deg">${i + 1}</span>`).join('')}</div></div>
    <button data-tourner>Tourner la roue</button>
    <p role="status"></p>`;
  const bouton = zone.querySelector('button');
  const roue = zone.querySelector('.jx-roue div');
  const etat = zone.querySelector('[role=status]');
  const jour = () => new Date().toLocaleDateString('sv-SE');
  const afficher = index => { etat.textContent = `${index + 1} · ${lots[index]}`; };
  let tirage = lire('roue', null);
  let attente;
  if (tirage?.jour === jour() && lots[tirage.index]) {
    roue.style.transform = `rotate(${-tirage.index * 60}deg)`;
    afficher(tirage.index);
  }
  bouton.addEventListener('click', () => {
    const date = jour();
    const sauvegarde = lire('roue', null);
    if (sauvegarde?.jour === date) tirage = sauvegarde;
    if (tirage?.jour === date && lots[tirage.index]) {
      afficher(tirage.index);
      etat.textContent += ' · Prochain tirage demain.';
      return;
    }
    const index = Math.floor(Math.random() * lots.length);
    tirage = { jour: date, index };
    ecrire('roue', tirage);
    recompense('roue', lots[index]);
    bouton.disabled = true;
    etat.textContent = 'Tirage en cours…';
    roue.style.transform = `rotate(${1440 - index * 60}deg)`;
    attente = setTimeout(() => {
      roue.style.transition = 'none';
      roue.style.transform = `rotate(${-index * 60}deg)`;
      afficher(index);
      bouton.disabled = false;
    }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1250);
    roue.style.transition = '';
  }, { signal });
  signal.addEventListener('abort', () => clearTimeout(attente), { once: true });
}
