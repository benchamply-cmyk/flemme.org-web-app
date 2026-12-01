/**
 * FLEMME — synchronisation automatique du Google Sheet de référence des feature flags (demande de Ben du 01/12/2026).
 * Classeur : « Flags v2.5.0 — validation » (1o3Nl8Sa-DHt3sDEX7iuHDZJGScjdbLd1PLVktVKMZl4), Drive REPO DRIVE FLEMME.ORG.
 *
 * Chaque minute, lit /api/flags-reference (fonction de bord Netlify, données publiques, aucun secret) sur la preprod et la
 * prod, puis tient à jour deux onglets créés par ce script, sans toucher aux onglets existants :
 *   - « En vigueur (synchro auto) » : une ligne par flag, valeurs du code (registre) et de /admin (base), état appliqué,
 *     valeur validée par Ben dans l’onglet « Flags v2.5.0 » et écart éventuel ;
 *   - « Journal (synchro auto) » : une ligne par changement détecté (date, flag, quoi, avant, après, origine code ou /admin).
 * Rien n’est écrit si rien n’a changé.
 *
 * Installation (une fois, par le propriétaire du classeur) : Extensions › Apps Script, coller ce fichier à la place du
 * contenu, enregistrer, choisir la fonction « installer » puis Exécuter, et accepter les autorisations demandées
 * (lire et modifier ce classeur, appeler un service externe, déclencheurs). Un menu « Flags » apparaît ensuite dans le classeur.
 * Source de ce fichier : docs/flags-sheet/synchro.gs du dépôt flemme.org-web-app.
 */

var SOURCES = [
  { nom: 'preprod', url: 'https://preprod--flemmeorg.netlify.app/api/flags-reference' },
  { nom: 'prod', url: 'https://flemme.org/api/flags-reference' },
];
var ONGLET_VIGUEUR = 'En vigueur (synchro auto)';
var ONGLET_JOURNAL = 'Journal (synchro auto)';
var ONGLET_VALIDATION = 'Flags v2.5.0';
var ENVS = ['beta', 'preprod', 'prod'];

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Flags')
    .addItem('Synchroniser maintenant', 'synchroniser')
    .addItem('Installer la synchro automatique (chaque minute)', 'installer')
    .addToUi();
}

/** Crée le déclencheur « chaque minute » (une seule fois) et lance une première synchronisation. */
function installer() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'synchroniser') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('synchroniser').timeBased().everyMinutes(1).create();
  synchroniser();
}

/** Lien de commande (si le script est déployé en application Web) : ouvrir l’adresse lance une synchronisation. */
function doGet() {
  var r = synchroniser();
  return ContentService.createTextOutput(r);
}

function lireSource(source) {
  try {
    var rep = UrlFetchApp.fetch(source.url, { muteHttpExceptions: true, followRedirects: false, headers: { Accept: 'application/json' } });
    if (rep.getResponseCode() !== 200) return null;
    var json = JSON.parse(rep.getContentText());
    return json && Array.isArray(json.flags) ? json : null;
  } catch (e) {
    return null;
  }
}

/** Valeurs validées dans l’onglet « Flags v2.5.0 » : clé (colonne C) → { beta, preprod, prod } (colonnes D, E, F). */
function lireValidation(classeur) {
  var onglet = classeur.getSheetByName(ONGLET_VALIDATION);
  var res = {};
  if (!onglet) return res;
  var valeurs = onglet.getDataRange().getValues();
  for (var i = 0; i < valeurs.length; i++) {
    var cle = String(valeurs[i][2] || '').trim();
    if (/^[a-z]+\.[a-z_]+$/.test(cle)) res[cle] = { beta: valeurs[i][3], preprod: valeurs[i][4], prod: valeurs[i][5] };
  }
  return res;
}

function synchroniser() {
  var verrou = LockService.getScriptLock();
  if (!verrou.tryLock(20000)) return 'occupé';
  try {
    var classeur = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById('1o3Nl8Sa-DHt3sDEX7iuHDZJGScjdbLd1PLVktVKMZl4');
    var lus = {};
    SOURCES.forEach(function (s) { lus[s.nom] = lireSource(s); });
    // Code de référence : celui de la preprod (en avance sur la prod) ; à défaut, celui de la prod.
    var code = lus.preprod || lus.prod;
    if (!code) return 'aucune source joignable';
    var validation = lireValidation(classeur);
    var parCle = {};
    ['preprod', 'prod'].forEach(function (nom) {
      if (!lus[nom]) return;
      lus[nom].flags.forEach(function (f) { parCle[f.cle] = parCle[f.cle] || {}; parCle[f.cle][nom] = f; });
    });

    var entete = ['Clé', 'Domaine', 'Libellé',
      'Code bêta', 'Code preprod', 'Code prod',
      '/admin bêta', '/admin preprod', '/admin prod',
      'Appliqué bêta', 'Appliqué preprod', 'Appliqué prod',
      'Validé bêta', 'Validé preprod', 'Validé prod', 'Écart avec la validation', 'Description'];
    var lignes = code.flags.map(function (f) {
      var p = (parCle[f.cle] || {}).preprod, q = (parCle[f.cle] || {}).prod;
      var adm = { beta: p ? p.base.beta : undefined, preprod: p ? p.base.preprod : undefined, prod: q ? q.base.prod : undefined };
      var app = {
        beta: p ? p.effectif.beta : f.defaut.beta,
        preprod: p ? p.effectif.preprod : f.defaut.preprod,
        prod: q ? q.effectif.prod : f.defaut.prod,
      };
      var v = validation[f.cle] || {};
      var ecarts = ENVS.filter(function (e) { return v[e] && v[e] !== app[e]; }).map(function (e) { return e + ' : validé ' + v[e] + ', appliqué ' + app[e]; });
      var txt = function (x) { return x === undefined ? 'non lu' : x === null ? '(code)' : x; };
      return [f.cle, f.domaine, f.libelle,
        f.defaut.beta, f.defaut.preprod, f.defaut.prod,
        txt(adm.beta), txt(adm.preprod), txt(adm.prod),
        app.beta, app.preprod, app.prod,
        v.beta || '', v.preprod || '', v.prod || '', ecarts.join(' ; ') || (validation[f.cle] ? 'aucun' : 'pas dans la validation'), f.description];
    });

    var empreinte = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(lignes)));
    var proprietes = PropertiesService.getScriptProperties();
    if (proprietes.getProperty('empreinte') === empreinte && classeur.getSheetByName(ONGLET_VIGUEUR)) return 'inchangé';

    journaliser(classeur, proprietes, lignes);
    var onglet = classeur.getSheetByName(ONGLET_VIGUEUR) || classeur.insertSheet(ONGLET_VIGUEUR, 0);
    onglet.clearContents();
    var maintenant = Utilities.formatDate(new Date(), 'Europe/Paris', 'dd/MM/yyyy HH:mm');
    var sources = SOURCES.map(function (s) { return s.nom + ' : ' + (lus[s.nom] ? 'lu (code ' + (lus[s.nom].commit || '?') + ')' : 'non joignable, valeurs du code'); }).join(' · ');
    onglet.getRange(1, 1, 3, 1).setValues([
      ['Référence des feature flags — synchronisée automatiquement (ne pas modifier cet onglet : il est réécrit à chaque changement).'],
      ['Dernier changement détecté : ' + maintenant + ' (Paris). Vérifié chaque minute. Sources : ' + sources + '.'],
      ['« Code » = défaut du registre (packages/shared/src/flags.ts) ; « /admin » = réglage en base, « (code) » si aucun ; « Appliqué » = ce que voit le site ; « Validé » = colonnes Proposé de l’onglet « ' + ONGLET_VALIDATION + ' ».'],
    ]);
    onglet.getRange(5, 1, 1, entete.length).setValues([entete]).setFontWeight('bold');
    onglet.getRange(6, 1, lignes.length, entete.length).setValues(lignes);
    onglet.setFrozenRows(5);
    proprietes.setProperty('empreinte', empreinte);
    proprietes.setProperty('lignes', JSON.stringify(lignes));
    return 'mis à jour';
  } finally {
    verrou.releaseLock();
  }
}

/** Ajoute au journal chaque valeur changée depuis la synchronisation précédente. */
function journaliser(classeur, proprietes, lignes) {
  var avant = {};
  try { (JSON.parse(proprietes.getProperty('lignes') || '[]')).forEach(function (l) { avant[l[0]] = l; }); } catch (e) {}
  if (!Object.keys(avant).length) return;
  var noms = ['Code bêta', 'Code preprod', 'Code prod', '/admin bêta', '/admin preprod', '/admin prod', 'Appliqué bêta', 'Appliqué preprod', 'Appliqué prod'];
  var date = Utilities.formatDate(new Date(), 'Europe/Paris', 'dd/MM/yyyy HH:mm');
  var nouvelles = [];
  lignes.forEach(function (l) {
    var a = avant[l[0]];
    if (!a) { nouvelles.push([date, l[0], 'nouveau flag', '', '', 'code']); return; }
    for (var i = 3; i <= 11; i++) {
      if (a[i] !== l[i]) nouvelles.push([date, l[0], noms[i - 3], a[i], l[i], i <= 5 ? 'code' : i <= 8 ? '/admin' : 'résultat']);
    }
  });
  Object.keys(avant).forEach(function (cle) {
    if (!lignes.some(function (l) { return l[0] === cle; })) nouvelles.push([date, cle, 'flag retiré', '', '', 'code']);
  });
  if (!nouvelles.length) return;
  var j = classeur.getSheetByName(ONGLET_JOURNAL);
  if (!j) { j = classeur.insertSheet(ONGLET_JOURNAL, 1); j.appendRow(['Date (Paris)', 'Flag', 'Quoi', 'Avant', 'Après', 'Origine']); j.setFrozenRows(1); }
  j.getRange(j.getLastRow() + 1, 1, nouvelles.length, 6).setValues(nouvelles);
}
