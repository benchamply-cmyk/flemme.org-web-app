// Flemme Pro, lot 2 : facturation des entreprises (3 déc. 2026). Prix et avantages de Flemme Pro validés par Ben le 03/12/2026 ;
// avantage n° 2 : « une facture mensuelle unique avec TVA (abonnement et frais), et l’export pour votre comptable ».
// Ce module vérifie le profil de facturation (SIREN, TVA intracommunautaire) et produit le relevé mensuel exportable en CSV.
// Le serveur applique les mêmes contrôles (migration 20261203130000, supabase/tests/pro-facturation.test.mjs).
// La facture elle-même sera émise par Stripe Billing (lot 2b, avec les paiements réels).

export type ProfilFacturation = {
  raisonSociale: string;
  siren: string;
  /** TVA intracommunautaire ; vide = non assujetti (franchise en base). */
  tva: string;
  adresse: string;
  codePostal: string;
  ville: string;
  /** E-mail qui reçoit les factures (sinon celui du compte). */
  emailFacturation: string;
};

export type LigneReleve = { date: string; taskId: string; titre: string; prix: number; frais: number; regle: 'pro' | 'bareme' | 'taux' };
export type Releve = { mois: string; profil: ProfilFacturation | null; lignes: LigneReleve[]; totalPrix: number; totalFrais: number };

/** SIREN : 9 chiffres et clé de Luhn (espaces tolérés). */
export function sirenValide(siren: string): boolean {
  const s = siren.replace(/\s/g, '');
  if (!/^\d{9}$/.test(s)) return false;
  let somme = 0;
  for (let i = 0; i < 9; i++) {
    let d = Number(s[8 - i]);
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    somme += d;
  }
  return somme % 10 === 0;
}

/** Numéro de TVA intracommunautaire français déduit du SIREN : FR + clé (12 + 3 × (SIREN mod 97)) mod 97 + SIREN. */
export function tvaDepuisSiren(siren: string): string {
  const s = siren.replace(/\s/g, '');
  if (!sirenValide(s)) throw new Error('SIREN invalide.');
  const cle = (12 + 3 * (Number(s) % 97)) % 97;
  return 'FR' + String(cle).padStart(2, '0') + s;
}

/** Normalise et vérifie un profil ; lève une erreur lisible au premier champ qui ne va pas. */
export function verifierProfil(p: ProfilFacturation): ProfilFacturation {
  const t = (s: string) => s.trim().replace(/\s+/g, ' ');
  const profil = { raisonSociale: t(p.raisonSociale), siren: p.siren.replace(/\s/g, ''), tva: p.tva.replace(/\s/g, '').toUpperCase(),
    adresse: t(p.adresse), codePostal: p.codePostal.replace(/\s/g, ''), ville: t(p.ville), emailFacturation: p.emailFacturation.trim().toLowerCase() };
  if (profil.raisonSociale.length < 2 || profil.raisonSociale.length > 120) throw new Error('Indiquez la raison sociale.');
  if (!sirenValide(profil.siren)) throw new Error('SIREN invalide : 9 chiffres, vérifiez la saisie.');
  if (profil.tva && profil.tva !== tvaDepuisSiren(profil.siren)) throw new Error(`Numéro de TVA incohérent avec le SIREN (attendu ${tvaDepuisSiren(profil.siren)}).`);
  if (profil.adresse.length < 3 || profil.adresse.length > 200) throw new Error('Indiquez l’adresse de facturation.');
  if (!/^\d{5}$/.test(profil.codePostal)) throw new Error('Code postal invalide.');
  if (profil.ville.length < 1 || profil.ville.length > 100) throw new Error('Indiquez la ville.');
  if (profil.emailFacturation && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profil.emailFacturation)) throw new Error('E-mail de facturation invalide.');
  return profil;
}

const euros = (c: number) => (c / 100).toFixed(2).replace('.', ',');
const cellule = (v: string) => /[";\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;

/**
 * Relevé mensuel au format CSV (séparateur « ; », décimales à la virgule, comme l'attend Excel en français).
 * Les frais Flemme sont indiqués TTC ; le prix de la mission est versé au Brigadier (particulier, hors champ de la TVA de Flemme).
 */
export function releveCsv(r: Releve): string {
  const lignes = [['Date', 'Mission', 'Prix de la mission (€)', 'Frais Flemme TTC (€)', 'Règle de frais'].join(';')];
  for (const l of r.lignes) lignes.push([l.date.slice(0, 10), cellule(l.titre), euros(l.prix), euros(l.frais), l.regle === 'pro' ? 'Flemme Pro' : l.regle === 'bareme' ? 'Barème' : 'Taux fixe'].join(';'));
  lignes.push(['Total', '', euros(r.totalPrix), euros(r.totalFrais), ''].join(';'));
  return '﻿' + lignes.join('\r\n') + '\r\n';
}

/** Mois au format AAAA-MM (par défaut le mois en cours, heure de Paris). */
export function moisCourant(maintenant = new Date()): string {
  return new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit' }).format(maintenant);
}
