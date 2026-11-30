import { corvees, hasard, lienJeu, partager } from './commun.js';

const debuts = ['Désolé, ', 'Impossible aujourd’hui : ', 'J’aurais adoré, mais ', 'Promis, demain. Là, '];
const sujets = ['mon chat', 'mon horoscope', 'ma plante verte', 'le Wi-Fi', 'mon canapé', 'Mercure rétrograde', 'mon coach de sieste'];
const fins = ['a besoin de moi pour une sieste stratégique.', 'm’a formellement déconseillé tout effort.', 'fait une mise à jour, et moi aussi.', 'a pris mes chaussures en otage.', 'est en télétravail sur mes genoux.', 'a prévu une réunion avec moi-même.'];

function image(dossier, corvee, excuse, nuit) {
  const toile = document.createElement('canvas');
  toile.width = 1000;
  toile.height = 720;
  const ctx = toile.getContext('2d');
  ctx.fillStyle = nuit ? '#102d24' : '#effaf4';
  ctx.fillRect(0, 0, 1000, 720);
  ctx.strokeStyle = '#4dbc7c';
  ctx.lineWidth = 5;
  ctx.strokeRect(28, 28, 944, 664);
  ctx.fillStyle = nuit ? '#effaf4' : '#102d24';
  ctx.font = '26px monospace';
  ctx.fillText('FLEMME.ORG / BUREAU DES EXCUSES', 72, 100);
  ctx.font = 'bold 62px system-ui';
  ctx.fillText('Certificat de report', 72, 220);
  ctx.font = '32px system-ui';
  ctx.fillText(dossier + ' · ' + corvee, 72, 292);
  let ligne = '', y = 380;
  for (const mot of excuse.split(' ')) {
    const suivante = ligne ? ligne + ' ' + mot : mot;
    if (ctx.measureText(suivante).width > 850) {
      ctx.fillText(ligne, 72, y);
      y += 46;
      ligne = mot;
    } else ligne = suivante;
  }
  ctx.fillText(ligne, 72, y);
  ctx.font = 'bold 32px monospace';
  ctx.fillText('REPORT APPROUVÉ ✓', 72, 580);
  ctx.font = '22px system-ui';
  ctx.fillText('Document parodique, sans valeur officielle.', 72, 632);
  return new Promise(resolve => toile.toBlob(resolve, 'image/png'));
}

export function monter(zone, signal) {
  zone.innerHTML = `
    <form class="jx-reglages">
      <label>Corvée<select>${corvees.map(nom => `<option>${nom}</option>`).join('')}</select></label>
      <label>Absurdité<select><option>Discrète</option><option>Débridée</option></select></label>
      <label>Style<select><option>Menthe</option><option>Nuit</option></select></label>
      <button>Générer le certificat</button>
    </form>
    <div class="jx-certificat" aria-live="polite">
      <small>FLEMME.ORG / BUREAU DES EXCUSES</small>
      <h4>Certificat de report</h4>
      <p data-dossier></p><blockquote></blockquote>
      <strong>REPORT APPROUVÉ ✓</strong>
      <small>Document parodique, sans valeur officielle.</small>
    </div>
    <div class="jx-actions"><button data-copie>Copier le texte</button><button data-partage>Partager</button><a data-image download="certificat-flemme.png" hidden>Télécharger le PNG</a></div>
    <p role="status" data-etat></p>`;
  const form = zone.querySelector('form');
  const [choix, niveau, style] = form.querySelectorAll('select');
  const certificat = zone.querySelector('.jx-certificat');
  const citation = certificat.querySelector('blockquote');
  const dossierEl = certificat.querySelector('[data-dossier]');
  const etat = zone.querySelector('[data-etat]');
  const telecharger = zone.querySelector('[data-image]');
  let fichier, urlImage, excuse, texte, generation = 0;
  function libererImage() {
    if (urlImage) URL.revokeObjectURL(urlImage);
    urlImage = undefined;
    fichier = undefined;
    telecharger.hidden = true;
  }
  async function generer() {
    const numero = ++generation;
    const nuit = style.selectedIndex === 1;
    const corvee = choix.value;
    const dossier = 'Dossier F-' + String(Math.floor(Math.random() * 100000)).padStart(5, '0');
    libererImage();
    etat.textContent = '';
    let suivante;
    do {
      suivante = hasard(debuts) + hasard(niveau.selectedIndex ? sujets.slice(4) : sujets.slice(0, 4)) + ' ' + hasard(fins);
    } while (suivante === excuse);
    excuse = suivante;
    dossierEl.textContent = dossier + ' · ' + corvee;
    citation.textContent = excuse;
    certificat.classList.toggle('jx-nuit', nuit);
    texte = ['Certificat de report · Flemme.org', dossierEl.textContent, excuse, 'Report approuvé ✓', 'Document parodique'].join('\n');
    const blob = await image(dossier, corvee, excuse, nuit);
    if (signal.aborted || numero !== generation || !blob) return;
    fichier = new File([blob], 'certificat-flemme.png', { type: 'image/png' });
    urlImage = URL.createObjectURL(blob);
    telecharger.href = urlImage;
    telecharger.hidden = false;
  }
  form.addEventListener('submit', e => { e.preventDefault(); void generer(); }, { signal });
  zone.querySelector('[data-copie]').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(texte);
      etat.textContent = 'Certificat copié.';
    } catch {
      etat.textContent = texte;
    }
  }, { signal });
  zone.querySelector('[data-partage]').addEventListener('click', () => partager({
    title: 'Certificat de report', text: texte, url: lienJeu('bureau-excuses'), files: fichier ? [fichier] : undefined,
  }, etat), { signal });
  signal.addEventListener('abort', libererImage, { once: true });
  void generer();
}
