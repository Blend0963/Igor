/*
 * Les calculs purs de la carte Sport du site (croquis 95 ; conception « finir la montre », §1) : le flux
 * préparé (distance, allure, pente, vitesse), la couleur du tracé selon la mesure (le défaut selon le sport,
 * le choix retenu par sport), les bornes kilométriques, les portions (chaque kilomètre, les montées de plus
 * de 30 m) et la place d'une photo (sa position, sinon son heure sur le tracé). Aucun DOM ici : essayé par
 * site/sport-calculs.test.ts. Exposé en `window.SportCalculs`.
 */
(function (racine) {
  "use strict";
  /** Les mesures qui colorent le tracé (et le profil). */
  var MESURES = [["allure", "Allure"], ["pouls", "Pouls"], ["altitude", "Altitude"], ["vitesse", "Vitesse"], ["puissance", "Puissance"], ["pente", "Pente"]];
  /** Ce que dit chaque bout de l'échelle. */
  var LEGENDES = { allure: ["lent", "rapide"], pouls: ["bas", "haut"], altitude: ["bas", "haut"], vitesse: ["lente", "rapide"], puissance: ["faible", "forte"], pente: ["descente", "montée"] };
  /** Les cinq couleurs d'Igor, du calme au fort. */
  var COULEURS = ["#5aa9d6", "#7fb58f", "#e2c84a", "#e2a94a", "#e0372f"];
  var SANS = "#6b665e";
  var CLE = "igor.sport.couleur.";

  function hav(a1, o1, a2, o2) {
    var R = 6371000, r = Math.PI / 180, dA = (a2 - a1) * r, dO = (o2 - o1) * r;
    var h = Math.sin(dA / 2) * Math.sin(dA / 2) + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.sin(dO / 2) * Math.sin(dO / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function liste(v, n) { return Array.isArray(v) && v.length === n ? v : null; }

  /**
   * La séance préparée : `_d` (distance cumulée, m), `_idx` (1 500 points au plus pour dessiner), `_allure`
   * (s/km, lissée sur ~20 s), `_pente` (%, sur ~60 m), `_vitesse` (km/h), `_gps`.
   */
  function preparer(s) {
    var f = s.flux, n = f.t.length, d = new Array(n);
    var lat = liste(f.lat, n), lon = liste(f.lon, n), vit = liste(f.vitesse, n), alt = liste(f.alt, n);
    var gps = !!(lat && lon), prec = -1;
    for (var i = 0; i < n; i++) {
      d[i] = i ? d[i - 1] : 0;
      if (gps && lat[i] != null && lon[i] != null) { if (prec >= 0) d[i] += hav(lat[prec], lon[prec], lat[i], lon[i]); prec = i; }
      else if (!gps && i && vit && vit[i] != null) d[i] += vit[i] * (f.t[i] - f.t[i - 1]);
    }
    var pas = Math.max(1, Math.ceil(n / 1500)), idx = [];
    for (var k = 0; k < n; k += pas) idx.push(k);
    if (n && idx[idx.length - 1] !== n - 1) idx.push(n - 1);
    var allure = new Array(n), pente = new Array(n), vitesse = new Array(n), j = 0, m = 0;
    for (i = 0; i < n; i++) {
      while (f.t[i] - f.t[j] > 20) j++;
      var dd = d[i] - d[j], dt = f.t[i] - f.t[j];
      allure[i] = dd > 5 && dt > 0 ? dt / dd * 1000 : (vit && vit[i] > 0.3 ? 1000 / vit[i] : null);
      vitesse[i] = vit && vit[i] != null ? vit[i] * 3.6 : (allure[i] ? 3600 / allure[i] : null);
      while (d[i] - d[m] > 60) m++;
      pente[i] = alt && d[i] - d[m] > 20 && alt[i] != null && alt[m] != null ? (alt[i] - alt[m]) / (d[i] - d[m]) * 100 : null;
    }
    s._d = d; s._idx = idx; s._allure = allure; s._pente = pente; s._vitesse = vitesse; s._gps = gps && !!s.gps;
    return s;
  }

  /** La mesure par défaut selon le sport (conception, choix) : allure pour la course et la marche, pouls pour le vélo, altitude pour la randonnée, vitesse pour le reste. */
  function mesureParDefaut(sport) {
    if (sport === "course" || sport === "trail" || sport === "marche") return "allure";
    if (sport === "velo" || sport === "vtt") return "pouls";
    if (sport === "randonnee") return "altitude";
    return "vitesse";
  }
  function connue(m) { for (var i = 0; i < MESURES.length; i++) if (MESURES[i][0] === m) return true; return false; }
  /** La mesure retenue pour ce sport (`stockage` : localStorage), sinon celle par défaut. */
  function mesureRetenue(sport, stockage) {
    var v = null;
    try { v = stockage && stockage.getItem(CLE + sport); } catch (e) { v = null; }
    return connue(v) ? v : mesureParDefaut(sport);
  }
  function retenir(sport, mesure, stockage) {
    if (!connue(mesure)) return;
    try { if (stockage) stockage.setItem(CLE + sport, mesure); } catch (e) { /* stockage plein ou refusé : le choix vaut pour la page */ }
  }

  /** Les valeurs de la mesure, point par point (null sans valeur) ; l'allure est inversée (rapide = fort). */
  function valeurs(s, mesure) {
    var f = s.flux, n = f.t.length;
    if (mesure === "allure") return s._allure.map(function (a) { return a ? -a : null; });
    if (mesure === "pouls") return liste(f.bpm, n) || [];
    if (mesure === "altitude") return liste(f.alt, n) || [];
    if (mesure === "vitesse") return s._vitesse;
    if (mesure === "puissance") return liste(f.puissance, n) || [];
    if (mesure === "pente") return s._pente;
    return [];
  }
  function quantiles(vals) {
    var v = vals.filter(function (x) { return x != null && isFinite(x); }).sort(function (a, b) { return a - b; });
    if (!v.length) return null;
    return [v[Math.floor(v.length * 0.05)], v[Math.min(v.length - 1, Math.floor(v.length * 0.95))]];
  }
  /** La classe (0 à 4) de chaque point selon la mesure ; -1 sans valeur. La pente a des seuils fixes. */
  function classeur(s, mesure) {
    var vals = valeurs(s, mesure);
    if (mesure === "pente") return function (i) { var g = vals[i]; return g == null ? -1 : g < -4 ? 0 : g < 1 ? 1 : g < 4 ? 2 : g < 8 ? 3 : 4; };
    var q = quantiles(vals);
    if (!q) return function () { return -1; };
    return function (i) { var v = vals[i]; if (v == null || !isFinite(v)) return -1; var x = (v - q[0]) / Math.max(1e-6, q[1] - q[0]); return Math.max(0, Math.min(4, Math.floor(x * 5))); };
  }
  function couleur(c) { return c < 0 ? SANS : COULEURS[c]; }
  /** Une mesure a-t-elle des valeurs dans cette séance ? */
  function disponible(s, mesure) { return valeurs(s, mesure).some(function (v) { return v != null && isFinite(v); }); }

  /** Les arrêts d'un dégradé le long du tracé (`line-progress` de 0 à 1), 240 au plus, strictement croissants. */
  function arrets(s, idx, cl) {
    var d = s._d, total = d[idx[idx.length - 1]] - d[idx[0]] || 1, out = [], dernier = -1, pas = Math.max(1, Math.ceil(idx.length / 240));
    for (var n = 0; n < idx.length; n += pas) {
      var p = (d[idx[n]] - d[idx[0]]) / total;
      if (p <= dernier) continue;
      out.push(p, couleur(cl(idx[n]))); dernier = p;
    }
    if (out.length < 4) out = [0, COULEURS[2], 1, COULEURS[2]];
    return out;
  }

  /** L'écart entre deux bornes : 1 km jusqu'à 30 km, 5 km jusqu'à 150, sinon 10. */
  function pasBornes(totalM) { return totalM <= 30000 ? 1000 : totalM <= 150000 ? 5000 : 10000; }
  /** Les bornes kilométriques : le premier point de position qui passe chaque palier. */
  function bornes(s) {
    var d = s._d, f = s.flux, n = d.length, out = [];
    if (!n) return out;
    var pas = pasBornes(d[n - 1]), prochain = pas;
    for (var i = 0; i < n; i++) {
      if (d[i] < prochain) continue;
      if (f.lat && f.lat[i] != null && f.lon && f.lon[i] != null) out.push({ km: Math.round(prochain / 1000), i: i });
      while (d[i] >= prochain) prochain += pas;
    }
    return out;
  }

  /** Chaque kilomètre entier : temps, allure, dénivelé positif. Le dernier bout de moins de 1 km n'en est pas un. */
  function portionsKm(s) {
    var d = s._d, f = s.flux, n = d.length, out = [], de = 0, alt = liste(f.alt, n);
    for (var i = 1, km = 1; i < n; i++) {
      if (d[i] < km * 1000) continue;
      var dur = f.t[i] - f.t[de], dist = d[i] - d[de], plus = 0;
      if (alt) for (var k = de + 1; k <= i; k++) if (alt[k] != null && alt[k - 1] != null && alt[k] > alt[k - 1]) plus += alt[k] - alt[k - 1];
      out.push({ km: km, de: de, a: i, dureeS: dur, distanceM: dist, allureS: dist > 0 ? dur / dist * 1000 : null, dPlus: alt ? Math.round(plus) : null });
      de = i;
      while (d[i] >= km * 1000) km++;
    }
    return out;
  }

  /**
   * Les montées de plus de `seuil` m (30 par défaut) : de leur point le plus bas à leur sommet, une redescente
   * de moins de `tolerance` m (10) ne les coupe pas. L'altitude est d'abord lissée sur 5 points.
   */
  function montees(s, seuil, tolerance) {
    seuil = seuil == null ? 30 : seuil; tolerance = tolerance == null ? 10 : tolerance;
    var f = s.flux, n = f.t.length, alt = liste(f.alt, n), out = [];
    if (!alt) return out;
    var a = new Array(n);
    for (var i = 0; i < n; i++) {
      var t = 0, c = 0;
      for (var k = Math.max(0, i - 2); k <= Math.min(n - 1, i + 2); k++) if (alt[k] != null) { t += alt[k]; c++; }
      a[i] = c ? t / c : null;
    }
    var bas = -1, haut = -1;
    function fermer() {
      if (bas >= 0 && haut > bas && a[haut] - a[bas] >= seuil) {
        var dist = s._d[haut] - s._d[bas];
        out.push({ de: bas, a: haut, gain: Math.round(a[haut] - a[bas]), distanceM: dist, dureeS: f.t[haut] - f.t[bas], penteMoy: dist > 0 ? (a[haut] - a[bas]) / dist * 100 : null });
      }
    }
    for (i = 0; i < n; i++) {
      if (a[i] == null) continue;
      if (bas < 0) { bas = haut = i; continue; }
      if (a[i] > a[haut]) haut = i;
      else if (a[i] < a[haut] - tolerance || a[i] < a[bas]) { fermer(); bas = haut = i; }
      else if (haut === bas) bas = haut = i;
    }
    fermer();
    return out;
  }

  function chercher(t, x) { var a = 0, b = t.length - 1; while (a < b) { var m = (a + b) >> 1; if (t[m] < x) a = m + 1; else b = m; } return a; }
  /** Le point du tracé (parmi `idx`) le plus proche d'une position. */
  function procheIndex(s, lat, lon, idx) {
    var f = s.flux, best = -1, bd = Infinity, k = Math.cos(lat * Math.PI / 180);
    (idx || s._idx).forEach(function (i) {
      if (f.lat[i] == null || f.lon[i] == null) return;
      var da = f.lat[i] - lat, dO = (f.lon[i] - lon) * k, dd = da * da + dO * dO;
      if (dd < bd) { bd = dd; best = i; }
    });
    return best;
  }
  /**
   * La place d'une photo : sa position si elle en a une (`parHeure: false`), sinon le point du tracé à
   * l'heure de la prise (5 min de marge avant et après la séance), sinon null.
   */
  function placerPhoto(ph, s) {
    var f = s.flux;
    if (ph.lat != null && ph.lon != null && isFinite(ph.lat) && isFinite(ph.lon)) {
      return { lat: ph.lat, lon: ph.lon, i: s._gps ? procheIndex(s, ph.lat, ph.lon) : -1, parHeure: false };
    }
    if (ph.t == null || !s._gps || !f.t.length) return null;
    var x = (ph.t - s.debut) / 1000, fin = f.t[f.t.length - 1];
    if (x < -300 || x > fin + 300) return null;
    var i = chercher(f.t, Math.max(0, Math.min(fin, x)));
    for (var e = 0; e < f.t.length; e++) {
      var j = i - e >= 0 && f.lat[i - e] != null ? i - e : i + e < f.t.length && f.lat[i + e] != null ? i + e : -1;
      if (j >= 0 && f.lon[j] != null) return { lat: f.lat[j], lon: f.lon[j], i: j, parHeure: true };
    }
    return null;
  }

  var api = {
    MESURES: MESURES, LEGENDES: LEGENDES, COULEURS: COULEURS, SANS: SANS,
    hav: hav, preparer: preparer, mesureParDefaut: mesureParDefaut, mesureRetenue: mesureRetenue, retenir: retenir,
    valeurs: valeurs, quantiles: quantiles, classeur: classeur, couleur: couleur, disponible: disponible, arrets: arrets,
    pasBornes: pasBornes, bornes: bornes, portionsKm: portionsKm, montees: montees, chercher: chercher, procheIndex: procheIndex, placerPhoto: placerPhoto,
  };
  racine.SportCalculs = api;
})(typeof window !== "undefined" ? window : this);
