import { corvees, hasard, lire, record, recompense } from './commun.js';

const largeur = 360;
const hauteur = 492;
const rayon = 25;

export function touche(a, b, objet) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distance = dx * dx + dy * dy;
  if (!distance) return false;
  const t = Math.max(0, Math.min(1, ((objet.x - a.x) * dx + (objet.y - a.y) * dy) / distance));
  return Math.hypot(a.x + t * dx - objet.x, a.y + t * dy - objet.y) <= rayon;
}

export function monter(zone, signal) {
  zone.innerHTML = `
    <p>Maintenez et glissez pour découper les corvées. Épargnez les canapés. Au clavier, utilisez les flèches et Espace dans l’arène.</p>
    <div class="jx-actions"><button data-mode="arcade">Arcade · 30 s</button><button data-mode="zen">Mode zen</button><button data-stop hidden>Arrêter</button></div>
    <div class="jx-hud"><span data-score>Score · 0</span><span data-temps>30 s</span><span data-record></span></div>
    <canvas class="jx-arene" tabindex="0" aria-label="Arène de Flemme Ninja"></canvas>
    <p role="status" data-etat></p>`;
  const canvas = zone.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const densite = Math.min(devicePixelRatio || 1, 2);
  canvas.width = largeur * densite;
  canvas.height = hauteur * densite;
  ctx.scale(densite, densite);
  const scoreEl = zone.querySelector('[data-score]');
  const tempsEl = zone.querySelector('[data-temps]');
  const recordEl = zone.querySelector('[data-record]');
  const etat = zone.querySelector('[data-etat]');
  const stop = zone.querySelector('[data-stop]');
  const reduit = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const commandes = [...zone.querySelectorAll('[data-mode]')];
  let objets = [], coupes = [], trace = [], geste, curseur, combo, mode, score, dernier, prochaine, fin, raf;

  function dessiner() {
    ctx.fillStyle = '#102d24';
    ctx.fillRect(0, 0, largeur, hauteur);
    ctx.strokeStyle = '#24483a';
    ctx.lineWidth = 1;
    for (let x = 20; x < largeur; x += 32) {
      for (let y = 22; y < hauteur; y += 32) ctx.strokeRect(x, y, 2, 2);
    }
    for (const objet of objets) {
      ctx.fillStyle = objet.canape ? '#ffe19f' : '#a9efc8';
      ctx.beginPath();
      ctx.arc(objet.x, objet.y, rayon, 0, Math.PI * 2);
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.font = '23px system-ui';
      ctx.fillText(objet.icone, objet.x, objet.y + 8);
      ctx.fillStyle = '#fff';
      ctx.font = '600 13px system-ui';
      ctx.fillText(objet.nom, objet.x, objet.y + 42);
    }
    for (const coupe of coupes) {
      ctx.save();
      ctx.translate(coupe.x, coupe.y);
      ctx.rotate(coupe.angle);
      ctx.globalAlpha = coupe.vie / 0.35;
      ctx.fillStyle = coupe.canape ? '#ffe19f' : '#a9efc8';
      for (const sens of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(0, sens * (4 + (0.35 - coupe.vie) * 55), rayon, sens > 0 ? 0 : Math.PI, sens > 0 ? Math.PI : Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#faffc4';
    ctx.lineWidth = 5;
    ctx.beginPath();
    trace.forEach(({ x, y }, i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.stroke();
    if (curseur) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.strokeRect(curseur.x - 12, curseur.y - 12, 24, 24);
    }
  }

  function decouper(a, b) {
    if (Math.hypot(b.x - a.x, b.y - a.y) < 3) return;
    if (!reduit) trace.push({ ...b, instant: performance.now() });
    objets = objets.filter(objet => {
      if (!touche(a, b, objet)) return true;
      if (!reduit) coupes.push({ ...objet, angle: Math.atan2(b.y - a.y, b.x - a.x), vie: 0.35 });
      if (objet.canape) {
        score = Math.max(0, score - 10);
        combo = 0;
      } else {
        combo += 1;
        score += 10 * Math.min(combo, 4);
      }
      scoreEl.textContent = `Score · ${score}${combo > 1 ? ' · Combo ×' + Math.min(combo, 4) : ''}`;
      return false;
    });
  }

  function terminer(message) {
    const arcade = mode === 'arcade';
    mode = undefined;
    cancelAnimationFrame(raf);
    objets = []; coupes = []; trace = []; geste = undefined; curseur = undefined;
    if (arcade) recordEl.textContent = 'Record · ' + record('ninja', score);
    if (arcade && score >= 100) message += ' · ' + recompense('ninja', 'Sabre du moindre effort');
    etat.textContent = `${message} · ${score} points`;
    stop.hidden = true;
    commandes[0].focus({ preventScroll: true });
    dessiner();
  }

  function boucle(instant) {
    const dt = Math.min((instant - dernier) / 1000, 0.05);
    dernier = instant;
    if (instant >= fin) {
      terminer('Temps écoulé');
      return;
    }
    tempsEl.textContent = mode === 'arcade' ? Math.ceil((fin - instant) / 1000) + ' s' : 'Temps libre';
    if (instant >= prochaine) {
      const canape = mode === 'arcade' && Math.random() < 0.18;
      const x = 65 + Math.random() * (largeur - 130);
      objets.push({
        x, y: hauteur + rayon, vx: (largeur / 2 - x) * 0.48,
        vy: -(450 + Math.random() * 100), canape, nom: canape ? 'Canapé' : hasard(corvees),
        icone: canape ? '🛋' : hasard(['🧺', '🧽', '📨', '📦']),
      });
      prochaine = instant + (mode === 'arcade' ? 510 : 830) + Math.random() * 250;
    }
    for (const objet of objets) {
      objet.x += objet.vx * dt;
      objet.y += objet.vy * dt;
      objet.vy += 360 * dt;
    }
    objets = objets.filter(objet => objet.y < hauteur + rayon || objet.vy < 0);
    trace = trace.filter(point => instant - point.instant < 120);
    coupes.forEach(coupe => { coupe.vie -= dt; });
    coupes = coupes.filter(coupe => coupe.vie > 0);
    dessiner();
    raf = requestAnimationFrame(boucle);
  }

  function lancer(nouveauMode) {
    cancelAnimationFrame(raf);
    mode = nouveauMode;
    objets = []; coupes = []; trace = []; geste = undefined; curseur = undefined;
    score = 0; combo = 0;
    dernier = performance.now();
    prochaine = dernier;
    fin = mode === 'arcade' ? dernier + 30000 : Infinity;
    scoreEl.textContent = 'Score · 0';
    etat.textContent = '';
    stop.hidden = false;
    canvas.scrollIntoView({ block: 'nearest' });
    canvas.focus({ preventScroll: true });
    raf = requestAnimationFrame(boucle);
  }

  function position(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * largeur / r.width, y: (e.clientY - r.top) * hauteur / r.height };
  }

  canvas.addEventListener('pointerdown', e => {
    if (!mode || geste || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    geste = { id: e.pointerId, point: position(e) };
    combo = 0;
    trace = reduit ? [] : [{ ...geste.point, instant: performance.now() }];
  }, { signal });
  canvas.addEventListener('pointermove', e => {
    if (geste?.id !== e.pointerId) return;
    const point = position(e);
    if (Math.hypot(point.x - geste.point.x, point.y - geste.point.y) < 3) return;
    decouper(geste.point, point);
    geste.point = point;
  }, { signal });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(event, e => {
      if (geste?.id === e.pointerId) geste = undefined;
    }, { signal });
  }
  canvas.addEventListener('keydown', e => {
    const deplacements = { ArrowLeft: [-32, 0], ArrowRight: [32, 0], ArrowUp: [0, -32], ArrowDown: [0, 32] };
    if (!mode || (!Object.hasOwn(deplacements, e.key) && e.code !== 'Space')) return;
    e.preventDefault();
    curseur ??= { x: largeur / 2, y: hauteur * 0.65 };
    if (e.code === 'Space') {
      combo = 0;
      decouper({ ...curseur, x: curseur.x - 38 }, { ...curseur, x: curseur.x + 38 });
      return;
    }
    const [dx, dy] = deplacements[e.key];
    curseur.x = Math.min(largeur - 12, Math.max(12, curseur.x + dx));
    curseur.y = Math.min(hauteur - 12, Math.max(12, curseur.y + dy));
  }, { signal });
  commandes.forEach(b => b.addEventListener('click', () => lancer(b.dataset.mode), { signal }));
  stop.addEventListener('click', () => terminer('Partie arrêtée'), { signal });
  signal.addEventListener('abort', () => cancelAnimationFrame(raf), { once: true });
  recordEl.textContent = 'Record · ' + lire('ninja');
  dessiner();
}
