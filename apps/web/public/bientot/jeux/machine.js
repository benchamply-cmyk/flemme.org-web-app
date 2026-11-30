import { lire, record, recompense, lienJeu, partager } from './commun.js';

export function monter(zone, signal) {
  zone.innerHTML = `
    <p>Un moment sans objectif. Arrêtez la machine quand vous voulez.</p>
    <div class="jx-panneau jx-machine"><span aria-hidden="true">☁</span><p data-chrono>0 s</p></div>
    <div class="jx-actions"><button data-pause>Démarrer la pause</button><button data-partage hidden>Partager mon diplôme</button></div>
    <p role="status"></p>`;
  const bouton = zone.querySelector('[data-pause]');
  const partage = zone.querySelector('[data-partage]');
  const chrono = zone.querySelector('[data-chrono]');
  const etat = zone.querySelector('[role=status]');
  const panneau = zone.querySelector('.jx-machine');
  let depart, timer, diplome;
  etat.textContent = 'Plus longue pause · ' + lire('machine') + ' s';
  const secondes = () => Math.floor((performance.now() - depart) / 1000);
  bouton.addEventListener('click', () => {
    if (depart === undefined) {
      depart = performance.now();
      chrono.textContent = '0 s';
      partage.hidden = true;
      panneau.classList.add('jx-active');
      bouton.textContent = 'Terminer la pause';
      etat.textContent = 'Pause en cours.';
      timer = setInterval(() => { chrono.textContent = secondes() + ' s'; }, 250);
      return;
    }
    const duree = secondes();
    clearInterval(timer);
    depart = undefined;
    chrono.textContent = duree + ' s';
    panneau.classList.remove('jx-active');
    bouton.textContent = 'Reprendre une pause';
    const titre = duree >= 30 ? recompense('machine', 'Maître du temps libre') : 'Diplôme de pause';
    diplome = `${titre} · ${duree} s à ne rien faire avec Flemme.org.`;
    etat.textContent = diplome + ' Record · ' + record('machine', duree) + ' s.';
    partage.hidden = false;
  }, { signal });
  partage.addEventListener('click', () => partager({ title: 'Machine à ne rien faire', text: diplome, url: lienJeu('machine') }, etat), { signal });
  signal.addEventListener('abort', () => clearInterval(timer), { once: true });
}
