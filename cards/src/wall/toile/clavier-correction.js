  // ----- l'aide à la frappe du clavier du mur : zones de toucher ajustées, correction automatique, suggestions -----
  // Tout est local à la page et sans modèle : un petit modèle de lettres du français (fréquences et bigrammes) pour
  // choisir la touche quand le doigt tombe près d'une frontière, et une liste de mots français fréquents (servie à
  // part, GET /toile/mots : `public/site/mur-mots-fr.txt`, jamais dans ce fichier) pour corriger à l'espace.
  var CLAVIER_DICO = { liste: [], ensemble: null, parLettre: {} };
  // Les lettres du français par fréquence (pour mille) et les bigrammes les plus courants (par rang).
  var CLAVIER_LETTRE_FREQ = { e: 147, a: 76, i: 75, s: 79, n: 71, r: 66, t: 72, o: 54, l: 55, u: 63, d: 37, c: 32, m: 30, p: 25, é: 19, v: 16, q: 14, f: 11, b: 9, g: 9, h: 7, j: 6, x: 4, y: 3, z: 3, w: 1, k: 1 };
  var CLAVIER_BIGRAMMES = ("es en le de re on nt er te el la se ou ai it ur ie et an ne me ti ra ue ed ma ll ns ec ar tr ss ce ou ch pa co " +
    "ro ve is or ep ri nd ac mm om em po pr qu io ta st di no ui al ir li un ad ca ge bo ba fa mi na mo pe su vo so cr ni fo").split(" ");
  // Les voisines de l'AZERTY : position (rangée décalée comme sur un clavier), pour le coût d'une faute de frappe.
  var CLAVIER_POS = (function () {
    var p = {};
    [["azertyuiop", 0], ["qsdfghjklm", 0.25], ["wxcvbn", 0.75]].forEach(function (r, y) { r[0].split("").forEach(function (l, i) { p[l] = [i + r[1], y]; }); });
    return p;
  })();
  function clavierVoisines(a, b) {
    var x = CLAVIER_POS[a], y = CLAVIER_POS[b];
    return !!x && !!y && a !== b && Math.hypot(x[0] - y[0], x[1] - y[1]) <= 1.5;
  }
  // Le coût d'une lettre à la place d'une autre : 0, 0,5 (touche voisine), 1.
  function clavierCoutSubst(a, b) { return a === b ? 0 : clavierVoisines(a, b) ? 0.5 : 1; }
  // La distance d'édition (insertion, retrait : 1 ; substitution : selon la proximité des touches ; deux lettres
  // permutées : 0,7), la plus basse entre deux mots.
  function clavierDistance(a, b, max) {
    var n = a.length, m = b.length;
    if (Math.abs(n - m) > max) return max + 1;
    var d = [], i, j;
    for (i = 0; i <= n; i++) { d[i] = [i]; }
    for (j = 1; j <= m; j++) d[0][j] = j;
    for (i = 1; i <= n; i++) {
      for (j = 1; j <= m; j++) {
        var v = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + clavierCoutSubst(a[i - 1], b[j - 1]));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, d[i - 2][j - 2] + 0.7);
        d[i][j] = v;
      }
    }
    return d[n][m];
  }
  // Charge la liste (un mot par ligne, du plus fréquent au moins fréquent) : la forme repliée sert à la recherche.
  function clavierDicoCharger(texte) {
    var l = String(texte || "").split("\n").map(function (m) { return m.trim(); }).filter(function (m) { return m && m.length <= 30; }).slice(0, 25000);
    CLAVIER_DICO.liste = l;
    CLAVIER_DICO.ensemble = {};
    l.forEach(function (m) { CLAVIER_DICO.ensemble[m] = 1; });
    CLAVIER_DICO.parLettre = {};
    l.forEach(function (m, i) { var c = clavierPlier(m).charAt(0); (CLAVIER_DICO.parLettre[c] = CLAVIER_DICO.parLettre[c] || []).push(i); });
  }
  function clavierChargerMots(toile) {
    if (CLAVIER_DICO.ensemble || !toile || !toile.demander_ || !toile.api) return;
    toile.demander_(toile.api + "/toile/mots").then(function (x) { return x.ok ? x.text() : ""; }).then(clavierDicoCharger).catch(function () { /* sans liste : pas de correction */ });
  }
  function clavierConnu(mot) {
    var m = String(mot).toLowerCase();
    if (CLAVIER_DICO.ensemble && CLAVIER_DICO.ensemble[m]) return true;
    if (CLAVIER_MOTS.indexOf(m) >= 0) return true;
    return clavierMotsMaison().indexOf(m) >= 0;
  }
  // Le mot corrigé, ou null. Jamais : un mot connu (ou de la maison), un nombre, un mot en majuscules, un mot court
  // (moins de 3 lettres) ou qui porte un chiffre ou un signe. Le meilleur est le plus proche (touches voisines
  // comptées moins), à égalité le plus fréquent ; une seule faute de frappe, ou deux touches voisines.
  function clavierCorriger(mot) {
    if (!CLAVIER_DICO.ensemble || typeof mot !== "string") return null;
    if (mot.length < 3 || mot.length > 24 || !/^[A-Za-zÀ-ÿ]+$/.test(mot)) return null;
    if (mot === mot.toUpperCase()) return null;
    if (/[A-ZÀ-Ý]/.test(mot.slice(1))) return null;
    var bas = mot.toLowerCase();
    if (clavierConnu(bas)) return null;
    var pliee = clavierPlier(bas), meilleur = null, dm = 1.01, liste = CLAVIER_DICO.liste;
    for (var i = 0; i < liste.length; i++) {
      var c = liste[i];
      if (Math.abs(c.length - bas.length) > 1) continue;
      var d = clavierDistance(clavierPlier(c), pliee, 1.01);
      if (d < dm - 1e-9) { dm = d; meilleur = c; if (d <= 0.5) break; }
    }
    if (!meilleur) return null;
    return /^[A-ZÀ-Ý]/.test(mot) ? meilleur.charAt(0).toUpperCase() + meilleur.slice(1) : meilleur;
  }
  // La vraisemblance d'une lettre après ce début de mot : les bigrammes, puis les mots de la liste qui continuent ainsi.
  function clavierVraisemblance(prefixe, lettre) {
    var p = clavierPlier(prefixe), l = clavierPlier(lettre);
    var s = (CLAVIER_LETTRE_FREQ[l] || 1) / 20;
    if (p) {
      var r = CLAVIER_BIGRAMMES.indexOf(p.charAt(p.length - 1) + l);
      s *= r >= 0 ? 3 + (CLAVIER_BIGRAMMES.length - r) / 25 : 0.6;
    }
    if (p && CLAVIER_DICO.ensemble) {
      var idx = CLAVIER_DICO.parLettre[p.charAt(0)] || [], n = 0, deb = p + l;
      for (var i = 0; i < idx.length && i < 15000; i++) { if (clavierPlier(CLAVIER_DICO.liste[idx[i]]).indexOf(deb) === 0) { n++; if (n >= 20) break; } }
      s *= 0.3 + n;
    }
    return s;
  }
  // Parmi les touches proches du doigt ([{ k, d }] : d, la distance en px au bord de la touche, 0 dedans), la plus
  // probable : le poids est la vraisemblance, atténué par l'éloignement. Dedans et seule : celle-là.
  function clavierChoisir(candidats, prefixe) {
    if (!candidats.length) return null;
    var meilleur = null, mv = -1;
    candidats.forEach(function (c) {
      var v = clavierVraisemblance(prefixe, c.k) * Math.exp(-c.d / 5);
      if (v > mv) { mv = v; meilleur = c.k; }
    });
    return meilleur;
  }
  // Trois suggestions pour le début de mot : la correction d'abord (un mot inconnu), puis les mots de la liste qui
  // commencent ainsi, du plus fréquent au moins.
  function clavierSuggestionsListe(debut, deja) {
    var out = [], d = clavierPlier(debut);
    if (!d || !CLAVIER_DICO.ensemble) return out;
    var c = clavierCorriger(debut);
    if (c && deja.indexOf(c) < 0) out.push(c);
    var idx = CLAVIER_DICO.parLettre[d.charAt(0)] || [];
    for (var i = 0; i < idx.length && out.length < 3; i++) {
      var m = CLAVIER_DICO.liste[idx[i]], p = clavierPlier(m);
      if (p.indexOf(d) === 0 && p !== d && m.length > d.length && out.indexOf(m) < 0 && deja.indexOf(m) < 0) out.push(m);
    }
    return out;
  }
