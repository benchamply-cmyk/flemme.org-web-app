export const corvees = [
  'Vaisselle', 'Courrier CAF', 'Repassage', 'Déclaration d’impôts', 'Monter l’armoire',
  'Tri des cartons', 'Relancer le syndic', 'Résilier la box', 'Laver les vitres',
  'Prendre RDV', 'Trier les mails', 'Changer l’ampoule', 'Recoudre le bouton', 'Faire le CV',
];

export const hasard = (liste) => liste[Math.floor(Math.random() * liste.length)];

export function lire(cle, defaut = 0) {
  try {
    return JSON.parse(localStorage.getItem('flemme-jeux.' + cle)) ?? defaut;
  } catch {
    return defaut;
  }
}

export function ecrire(cle, valeur) {
  try {
    localStorage.setItem('flemme-jeux.' + cle, JSON.stringify(valeur));
  } catch {
    // Le jeu reste utilisable quand le stockage est bloqué.
  }
}

export function record(cle, valeur) {
  const meilleur = Math.max(Number(lire(cle)) || 0, valeur);
  ecrire(cle, meilleur);
  return meilleur;
}

export function recompense(cle, libelle) {
  ecrire('medaille.' + cle, libelle);
  return libelle;
}

export function lienJeu(id) {
  const url = new URL(location.href);
  url.hash = id;
  return url.href;
}

export async function partager({ title, text, url, files }, etat) {
  try {
    if (files && navigator.canShare?.({ files })) {
      await navigator.share({ title, text, files });
    } else if (navigator.share) {
      await navigator.share({ title, text, url });
    } else {
      await navigator.clipboard.writeText([text, url].filter(Boolean).join('\n'));
      etat.textContent = 'Copié dans le presse-papiers.';
    }
  } catch (erreur) {
    if (erreur.name !== 'AbortError') {
      etat.textContent = [text, url].filter(Boolean).join(' ');
    }
  }
}
