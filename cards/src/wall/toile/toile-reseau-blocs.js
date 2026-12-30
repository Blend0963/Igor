  // ===== le réseau en blocs (croquis 234 et 235) : la même scène pour le mur et la page Homelab du PC =====
  // Une seule forme, le pavé aux arêtes cassées, posé en étages sur un socle : Internet en haut, la maison en bas. Le nom
  // est écrit dessus, la jauge est sur la tranche ; ambre : à voir ; sombre : arrêté. Trois vues : « Échanges » (épaisseur
  // des traits et petits paquets selon les débits), « Équipements » et « Serveur ». Une valeur que personne ne donne est absente.
  //   reseauBlocs(boite, { vue, choisir(id | null), format?, panne?(oui) }) →
  //     { donnees(d), vue(nom, idServeur?), choisi(id | null), montrer(oui), detruire(), dessine }
  //     d : { schema, zones, elements } (GET …/homelab) ; format : "large" ou "haut", sinon selon la boîte ;
  //     vue("serveur", id) : les machines de ce serveur (sinon le premier) ; lisible : la taille des noms (13 px) en dessous
  //     de laquelle la scène s'agrandit et défile au lieu de rapetisser encore. Relire avec `donnees` ne refait que ce qui change ;
  //     dessine : faux sans WebGL (ou quand le dessin est perdu : `panne` le dit), l'appelant montre alors sa liste.
  //     Toucher un bloc le choisit et appelle `choisir` ; `choisi(id)` le choisit sans l'appeler.
  // Pures, sans page ni WebGL : reseauBlocsVues, reseauBlocsServeurs, reseauBlocsDisposer, reseauBlocsEclaire, reseauBlocsAppareils,
  // reseauBlocsFiche, reseauBlocsDit. Ce fichier sert tel quel dans la page fermée du PC : il ne connaît que `maquette`,
  // ne lit rien au dehors, et n'écrit que par le DOM.
  var RB_SOL = 24, RB_REPOS = 1.08;

  // ----- les mots et les nombres -----
  function rbNombre(x) { return typeof x === "number" && isFinite(x) && x >= 0 ? x : null; }
  function rbDebit(d) { var r = d && rbNombre(d.recu), e = d && rbNombre(d.envoye); return r == null && e == null ? null : (r || 0) + (e || 0); }
  function rbVirgule(x, n) { return x.toFixed(n).replace(/\.0+$/, "").replace(".", ","); }
  // Un débit en Mbit/s : « 0,4 Mbit/s », « 42 Mbit/s », « 1,2 Gbit/s » ; vide quand personne ne le donne.
  function reseauBlocsDit(x) {
    if (rbNombre(x) == null) return "";
    if (x < .05) return x < .005 ? "0\u00a0Mbit/s" : "<\u00a00,1\u00a0Mbit/s";
    return x >= 999.5 ? rbVirgule(x / 1000, 1) + "\u00a0Gbit/s" : rbVirgule(x, x < 99.95 ? 1 : 0) + "\u00a0Mbit/s";
  }
  function rbNb(n, un, plusieurs) { return n + "\u00a0" + (n > 1 ? plusieurs : un); }
  function rbAppareils(n) { return n ? rbNb(n, "appareil", "appareils") : "Aucun appareil"; }
  function rbVit(e) { return e.etat === "on" || e.etat === "alerte"; }
  function rbListe(x) { return Array.isArray(x) ? x : []; }
  // L'état d'une sortie en un ou deux mots ; vide quand on ne sait pas.
  function rbSortie(cle, s) {
    if (s.etat === "off") return "Hors ligne";
    if (s.etat === "lent") return "Connexion lente";
    if (cle === "tunnel") return s.etat === "on" ? "Connecté" : "";
    if (s.etat === "on") return s.active === false ? "En secours" : "En ligne";
    return "";
  }
  function rbSorties(schema) {
    var i = (schema && schema.internet) || {};
    return ["fibre", "mobile", "tunnel"].filter(function (k) { return i[k]; }).map(function (k) { return { cle: k, id: "s:" + k, s: i[k], debit: rbDebit(i[k].debit) }; });
  }
  // Les serveurs : plusieurs, ou le seul qu'un cœur plus ancien donne.
  function reseauBlocsServeurs(d) { var s = d && d.schema; return !s ? [] : rbListe(s.serveurs).length ? s.serveurs : s.serveur ? [s.serveur] : []; }
  // Les machines d'un serveur (le premier, sans précision) : celles qui marchent d'abord, puis par nom ; un ordre qui ne saute pas avec la charge.
  function rbMachines(d, id) {
    var l = reseauBlocsServeurs(d), s = l.filter(function (x) { return x.id === id; })[0] || l[0];
    return !s ? [] : rbListe(d.elements).filter(function (e) { return e.hote === s.id && e.type !== "ct" && e.etat !== "absent"; })
      .sort(function (a, b) { return (a.etat === "off") - (b.etat === "off") || String(a.nom).localeCompare(String(b.nom), "fr", { numeric: true }); });
  }
  // Les vues qui ont de quoi se montrer : [[nom, titre]].
  function reseauBlocsVues(d) {
    var s = d && d.schema; if (!s) return [];
    var z = rbListe(s.reseaux), l = [];
    if (s.routeur || z.some(function (x) { return x.debit; })) l.push(["echanges", "Échanges"]);
    if (s.routeur || z.length || reseauBlocsServeurs(d).length || rbListe(s.equipements).length) l.push(["reseau", "Équipements"]);
    if (reseauBlocsServeurs(d).some(function (x) { return rbMachines(d, x.id).length; })) l.push(["serveur", "Serveur"]);
    return l;
  }

  // ----- la disposition : des données aux blocs et aux traits (unités du plan) -----
  // L'épaisseur d'un trait et ses paquets suivent le débit, ramené au plus gros (au moins 50 Mbit/s : une maison calme reste fine).
  function rbEchelle(debits) { return Math.max.apply(null, [50].concat(debits.filter(function (x) { return x != null; }))); }
  function reseauBlocsTrait(x, echelle) {
    if (rbNombre(x) == null) return { epais: 3, paquets: 0 };
    var k = Math.min(1, x / echelle);
    return { epais: 3 + 17 * k, paquets: x < .01 ? 0 : Math.max(1, Math.round(5 * k)) };
  }
  // Une rangée, ou plusieurs : sauf la dernière, elles ont un nombre pair de blocs, et le trait passe au milieu, entre eux.
  function rbRangees(n, max) {
    var l = []; if (n <= max) return n ? [n] : l;
    while (n > 12) { l.push(6); n -= 6; }
    if (n <= 6) return l.concat([n]);
    var a = 2 * Math.round(n / 4); if (n - a > 6) a += 2;
    return l.concat([a, n - a]);
  }
  // Les places d'une rangée de blocs de même largeur : [x, largeur].
  function rbRang(n, L, marge, ecart, plus, trou) {
    var g = trou ? 16 : 0, pas = Math.min(plus + ecart, (L - 2 * marge + ecart - 2 * g) / n), l = [];
    for (var i = 0; i < n; i++) l.push([L / 2 + (i - (n - 1) / 2) * pas + (trou ? (i < n / 2 ? -g : g) : 0), pas - ecart]);
    return l;
  }
  function reseauBlocsDisposer(d, vue, format, serveur) {
    var S = (d && d.schema) || {}, g = format !== "haut", L = g ? 1560 : 1200, m = L / 2, blocs = [], cables = [];
    var plan = { vue: vue, format: g ? "large" : "haut", cadre: [0, 0, L, 0], blocs: blocs, cables: cables };
    function bloc(id, nom, sous, x, y, l, p, h, plus) { blocs.push(Object.assign({ id: id, nom: String(nom || ""), sous: sous || "", x: x, y: y, l: l, p: p, h: h }, plus)); }
    // `haut` : le bout du côté d'Internet, `bas` : le côté de la maison. `sens` : 1, le débit descend vers la maison.
    function cable(haut, bas, pts, debit, ech) {
      var x = debit ? rbDebit(debit) : null, t = vue === "echanges" ? reseauBlocsTrait(x, ech) : { epais: 3, paquets: x != null && x >= .01 ? 1 : 0 };
      cables.push({ haut: haut, bas: bas, pts: pts.filter(function (p, i) { return !i || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]; }), epais: t.epais, paquets: t.paquets, sens: debit && (debit.envoye || 0) > (debit.recu || 0) ? -1 : 1 });
    }
    if (vue === "serveur") return rbServeur(d, plan, bloc, g, L, serveur);

    var ech = vue === "echanges", R = S.routeur, sorties = rbSorties(S), zones = rbListe(S.reseaux), debits = zones.map(function (z) { return rbDebit(z.debit); });
    var total = R ? rbDebit(R.debit) : null, echelle = rbEchelle(debits.concat(sorties.map(function (s) { return s.debit; })));
    var Y = ech ? (g ? [130, 470, 0, 880] : [140, 520, 0, 1010]) : g ? [120, 400, 700, 1010] : [130, 440, 770, 1120], fin = ech ? (g ? 150 : 165) : g ? 140 : 180;
    var prof = g ? 140 : 150, y = sorties.length ? Y[0] : Y[0] + 10, yS = y, yO = null, base = [];
    // Internet : une à trois sorties. Elles gardent leur place : la fibre, la 4G, le tunnel.
    var xs = { 1: [0], 2: [-240, 240], 3: g ? [-400, 0, 400] : [-385, 0, 385] }[sorties.length] || [];
    if (sorties.length && R) yO = y + Y[1] - Y[0]; else if (R) yO = y + 20;
    sorties.forEach(function (s, i) {
      var x = s.s, mot = rbSortie(s.cle, x), off = x.etat === "off" || (x.etat === "on" && x.active === false && s.cle !== "tunnel" && !(s.debit > .05)), jauge = ech && s.debit != null ? s.debit / Math.max(total || 0, s.debit, .01) * 100 : null;
      bloc(s.id, x.nom, ech && !off && x.etat !== "lent" && s.debit != null ? reseauBlocsDit(s.debit) : mot, m + xs[i], yS, 300, prof, 34, { off: off, alerte: x.etat === "off" || x.etat === "lent", jauge: jauge });
      if (R) { var y0 = (yS + yO) / 2; cable(s.id, "opn", [[m + xs[i], yS], [m + xs[i], y0], [m, y0], [m, yO]], x.debit || null, echelle); cables[cables.length - 1].actif = x.active === true && s.cle !== "tunnel"; }
    });
    if (sorties.length && !cables.some(function (c) { return c.actif; })) { var seul = cables.filter(function (c) { return c.haut === "s:fibre"; })[0] || cables[0]; if (seul) seul.actif = true; }
    if (R) bloc("opn", R.nom || "OPNsense", ech ? [reseauBlocsDit(total), rbNombre(R.refus) != null ? rbNb(R.refus, "refus", "refus") : ""].filter(Boolean).join(", ") : "Routeur et pare-feu", m, yO, g ? 460 : 440, 170, 56, { fort: true, jauge: null });
    var bas = R ? yO : sorties.length ? yS : null, yB = null, depart = null;

    // Les équipements, le serveur, le Wi-Fi : une rangée, deux quand ils sont nombreux.
    if (!ech) {
      var porteurs = rbListe(S.equipements).map(function (e) { return { id: e.id, nom: e.nom, sous: e.etat === "alerte" ? "À voir" : e.etat === "on" ? "En marche" : e.etat === "off" ? "Arrêté" : e.etat === "absent" ? "Absent" : "", off: e.etat === "off" || e.etat === "absent", alerte: e.etat === "alerte" }; });
      if (S.wifi) porteurs.push({ id: "wifi", nom: "Wi-Fi", sous: rbAppareils(S.wifi.n), off: !S.wifi.n });
      var sv = reseauBlocsServeurs(d).map(function (x) {
        return { id: x.id, nom: /^serveur/i.test(x.nom) ? x.nom : "Serveur " + x.nom, serveur: true, sous: rbNb(x.machines, "machine", "machines") + (x.aVoir ? ", " + x.aVoir + " à voir" : ""), off: x.etat === "off", alerte: x.etat === "alerte" || x.aVoir > 0 };
      });
      var n = porteurs.length + sv.length, max = g ? 5 : 4, lignes = [], moitie = Math.floor(porteurs.length / 2);
      if (n > max) for (var a = sv.concat(porteurs); a.length;) lignes.push(a.splice(0, a.length <= max ? a.length : a.length - max <= 2 ? 2 : 4));
      else if (n) lignes = [porteurs.slice(0, moitie).concat(sv, porteurs.slice(moitie))];
      lignes.forEach(function (l, i) {
        var yl = bas == null ? Y[0] + 30 : bas + (i ? (g ? 250 : 260) : Y[2] - Y[1]), double = i < lignes.length - 1, avant = bas; bas = yl;
        rbMilieu(l, L, g, double).forEach(function (q) {
          var e = q.e, h = e.serveur ? 56 : 38;
          bloc(e.id, e.nom, e.sous, q.x, yl, q.l, e.serveur ? 170 : g ? 145 : 155, h, { fort: !!e.serveur, off: e.off, alerte: e.alerte, pct: null, jauge: null });
          if (R) {
            // Une seule rangée : le trait sort sur le côté du routeur (croquis 235) ; deux : il descend au milieu.
            var yc = lignes.length > 1 ? (avant + yl) / 2 : null;
            cable("opn", e.id, yc == null ? (Math.abs(q.x - m) < 1 ? [[m, yO], [m, yl]] : [[m, yO], [q.x, yO], [q.x, yl]]) : [[m, yO], [m, yc], [q.x, yc], [q.x, yl]], null);
          }
          if (!e.serveur && i === lignes.length - 1) base.push({ id: e.id, x: q.x, y: yl });
        });
      });
    }

    // Un bloc par réseau de la maison, une ou deux rangées.
    var rz = rbRangees(zones.length, g ? 6 : 5), vu = 0, pasY = g ? 245 : 255;
    rz.forEach(function (nz, i) {
      var yz = bas == null ? Y[0] : bas + (i ? pasY : ech ? Y[3] - Y[1] : lignesBas()), trou = i < rz.length - 1;
      if (!i && R) { yB = ech ? (bas + yz) / 2 + 20 : (bas + yz) / 2 + 10; depart = racineBas(); }
      var yc = i ? (bas + yz) / 2 : yB, l = rbRang(nz, L, 40, g ? (ech ? 30 : 50) : 20, ech ? 300 : 310, trou);
      l.forEach(function (q) {
        var z = zones[vu], x = debits[vu], vide = !z.appareils; vu++;
        bloc("z:" + z.id, z.nom, ech ? (x == null ? rbAppareils(z.appareils) : x < .005 ? "Aucun échange" : reseauBlocsDit(x)) : rbAppareils(z.appareils), q[0], yz, q[1], prof, 34,
          { off: ech && x != null ? x < .005 : vide, jauge: ech && x != null ? x / Math.max(total || 0, echelleZones(), .01) * 100 : null });
        if (R) cable(depart, "z:" + z.id, (ech ? [[m, yO]] : [[m, yB]]).concat([[m, yc], [q[0], yc], [q[0], yz]]), z.debit || null, echelle);
      });
      bas = yz;
    });
    function echelleZones() { return Math.max.apply(null, debits.map(function (x) { return x || 0; })); }
    function lignesBas() { return Y[3] - (base.length || (sv && sv.length) ? Y[2] : Y[1]); }
    // Ce qui relie la rangée des réseaux au routeur, dans la vue Équipements.
    function racineBas() {
      if (ech) return "opn";
      if (base.length) base.forEach(function (b) { cable(b.id, "bus", [[b.x, b.y], [b.x, yB], [m, yB]], null); });
      else if (sv && sv.length) { var x0 = sv.length > 1 ? 24 : m - (g ? 330 : 300); cable("opn", "bus", [[m, yO], [x0, yO], [x0, yB], [m, yB]], null); }
      else cable("opn", "bus", [[m, yO], [m, yB]], null);
      return "bus";
    }
    plan.cadre[3] = Math.max(420, (bas == null ? 0 : bas) + fin);
    return plan;
  }
  // La rangée du milieu : le serveur est plus large que les équipements ; tout rétrécit ensemble quand la place manque.
  function rbMilieu(l, L, g, trou) {
    var c = g ? 340 : 280, s = g ? 460 : 420, e = g ? 100 : 60, larg = l.map(function (x) { return x.serveur ? s : c; }), r = [], x;
    function somme(a) { return a.reduce(function (p, q) { return p + q; }, 0); }
    if (trou) {
      var n = l.length / 2, plus = Math.max(somme(larg.slice(0, n)), somme(larg.slice(n))), k = Math.min(1, (L / 2 - 20 - 36 - 30 * (n - 1)) / plus);
      x = L / 2 - 20 - somme(larg.slice(0, n)) * k - 30 * (n - 1);
      l.forEach(function (q, i) { if (i === n) x = L / 2 + 20; r.push({ e: q, x: x + larg[i] * k / 2, l: larg[i] * k }); x += larg[i] * k + 30; });
      return r;
    }
    var t = somme(larg), f = Math.min(1, (L - 90 - 30 * (l.length - 1)) / t), ec = l.length > 1 ? Math.min(e, (L - 90 - t * f) / (l.length - 1)) : 0;
    x = (L - t * f - ec * (l.length - 1)) / 2;
    l.forEach(function (q, i) { r.push({ e: q, x: x + larg[i] * f / 2, l: larg[i] * f }); x += larg[i] * f + ec; });
    return r;
  }
  function rbServeur(d, plan, bloc, g, L, serveur) {
    var l = rbMachines(d, serveur), n = l.length, c = g ? (n > 20 ? 6 : n > 12 ? 5 : 4) : n > 12 ? 4 : 3, conteneurs = {};
    rbListe(d.elements).forEach(function (e) { if (e.type === "ct" && e.hote) conteneurs[e.hote] = (conteneurs[e.hote] || 0) + 1; });
    if (n < c) c = Math.max(1, n);
    var w = Math.min((L - 80) / c, g ? 400 : 380), h = g ? (c > 4 ? 250 : 290) : c > 3 ? 235 : 265, H = Math.ceil(n / c) * h + 80, x0 = (L - w * c) / 2;
    l.forEach(function (e, i) {
      var off = e.etat === "off", cpu = off ? null : rbNombre(e.cpu), ct = conteneurs[e.id];
      bloc(e.id, e.nom, off ? "Arrêtée" : ct ? rbNb(ct, "conteneur", "conteneurs") : e.etat === "alerte" ? "À voir" : e.etat === "on" && cpu == null ? "En marche" : "", x0 + w * (i % c + .5), 40 + h * (Math.floor(i / c) + .5), w - (c > 4 ? 34 : 50), h - (c > 4 ? 80 : 95), 44,
        { off: off, alerte: e.etat === "alerte", pct: cpu == null ? null : Math.round(cpu), jauge: cpu });
    });
    plan.cadre[3] = Math.max(420, H);
    return plan;
  }

  // Le cadrage : l'éloignement et la hauteur qui montrent tout le socle, au plus grand, au milieu d'une boîte de cette
  // forme (largeur / hauteur). La même optique que `matrice` (toile-maquette.js), vue de face. `large` : c'est la largeur
  // qui retient, une boîte plus haute ne grandirait plus rien ; `echelle(y)` : la part de la hauteur que prend une unité du plan.
  function rbCadrage(cadre, forme) {
    var f = 1 / Math.tan(.36), ci = Math.cos(RB_REPOS), si = Math.sin(RB_REPOS), dl = (cadre[2] + 1) / 2, dh = (cadre[3] + 2) / 2, d0 = Math.max(dl * f / forme, (dh * si + 70 * ci) * f) + dh * ci * .6, a = .8, b = 2.4, bon;
    function essai(z) {
      var d = d0 / z, haut = dh * si + 60 * ci, loin = d + dh * ci - 60 * si, bas = -(dh + 12) * si - 26 * ci, pres = d - (dh + 12) * ci + 26 * si, s = -(haut / loin + bas / pres) / (1 / loin + 1 / pres);
      var large = f / forme * (dl + 12) / pres > .965;
      return { zoom: z, baisse: (105 * si * ci - 20 * ci - s) / ci, ok: pres > 0 && !large && f * (haut + s) / loin <= .95, large: large, echelle: function (y) { return f * si / 2 / (d + (dh - y) * ci); } };
    }
    bon = essai(a);
    for (var i = 0; i < 18; i++) { var m = essai((a + b) / 2); if (m.ok) { a = m.zoom; bon = m; } else { b = m.zoom; bon.large = m.large; } }
    return bon;
  }
  // La hauteur de la scène : celle de la boîte, ou plus (la scène défile) quand les noms n'y seraient plus lisibles.
  function rbHauteur(plan, l, h, lisible) {
    function texte(H) { var c = rbCadrage(plan.cadre, l / H); return { large: c.large, t: Math.min.apply(null, plan.blocs.map(function (b) { var u = c.echelle(b.y) * H; return Math.min(b.p * u / (b.fort ? 3.05 : 2.65), b.l * .94 * u / Math.sin(RB_REPOS) / (b.fort ? 9.6 : 8)); })) }; }
    var H = h;
    for (var i = 0; i < 24; i++) { var x = texte(H); if (x.t >= lisible || x.large) break; H *= 1.08; }
    return Math.round(H);
  }

  // ----- le bloc choisi : ce qui reste éclairé avec lui, jusqu'à Internet -----
  // → null (rien de choisi, ou un bloc qui n'est pas là : tout reste éclairé) ou { blocs: {id: true}, cables: [vrai | faux] }.
  function reseauBlocsEclaire(plan, id) {
    if (id == null || !plan.blocs.some(function (b) { return b.id === id; })) return null;
    var r = { blocs: {}, cables: plan.cables.map(function () { return false; }) }, vus = {}, file = [id];
    r.blocs[id] = true;
    if (id === "opn" || /^s:/.test(id)) {
      plan.cables.forEach(function (c, i) { if (c.haut === id || c.bas === id) { r.cables[i] = r.blocs[c.haut] = r.blocs[c.bas] = true; } });
      return r;
    }
    while (file.length) {
      var x = file.pop(); if (vus[x]) continue; vus[x] = true;
      plan.cables.forEach(function (c, i) { if (c.bas === x && (x !== "opn" || c.actif)) { r.cables[i] = r.blocs[c.haut] = true; file.push(c.haut); } });
    }
    return r;
  }

  // ----- la fiche d'un bloc qui n'est pas une machine -----
  // Les appareils d'un réseau (`z:…`) ou du Wi-Fi : ceux qui répondent d'abord, puis par nom.
  function reseauBlocsAppareils(d, id) {
    var z = /^z:/.test(id) ? String(id).slice(2) : null;
    return z == null && id !== "wifi" ? [] : rbListe(d && d.elements).filter(function (e) { return z != null ? e.zone === z && e.type !== "ct" : e.wifi && rbVit(e) && e.wifi.signal !== undefined; })
      .sort(function (a, b) { return rbVit(b) - rbVit(a) || String(a.nom).localeCompare(String(b.nom), "fr", { numeric: true }); });
  }
  // → { titre, sous, lignes: [{ nom, valeur, ton? }] } ; ton : "bon", "alerte" ou "arret". Rien (null) pour une machine.
  function reseauBlocsFiche(d, id) {
    var S = d && d.schema, l = [], f = null; if (!S) return null;
    function ligne(nom, valeur, ton) { if (valeur) l.push(ton ? { nom: nom, valeur: valeur, ton: ton } : { nom: nom, valeur: valeur }); }
    function pct(x) { x = rbNombre(x); return x == null ? "" : Math.round(x) + "\u00a0%"; }
    function debit(x) { if (x) { ligne("Reçu", reseauBlocsDit(x.recu)); ligne("Envoyé", reseauBlocsDit(x.envoye)); } }
    if (id === "opn" && S.routeur) {
      f = { titre: S.routeur.nom || "OPNsense", sous: "Routeur et pare-feu", lignes: l }; debit(S.routeur.debit);
      if (rbNombre(S.routeur.refus) != null) ligne("Refus au journal", String(S.routeur.refus));
      ligne("Processeur", pct(S.routeur.cpu), S.routeur.cpu >= 80 ? "alerte" : ""); ligne("Mémoire", pct(S.routeur.memoire), S.routeur.memoire >= 90 ? "alerte" : "");
    } else if (id === "wifi" && S.wifi) {
      f = { titre: "Wi-Fi", sous: rbAppareils(S.wifi.n), lignes: l };
    } else if (/^s:/.test(id)) {
      var s = rbSorties(S).filter(function (x) { return x.id === id; })[0]; if (!s) return null;
      var e = s.s; f = { titre: e.nom, sous: s.cle === "tunnel" ? "Accès à distance" : "Accès à Internet", lignes: l };
      ligne("État", rbSortie(s.cle, e), e.etat === "on" ? (e.active === false && s.cle !== "tunnel" ? "" : "bon") : e.etat === "inconnu" ? "" : "alerte"); debit(e.debit);
      if (rbNombre(e.delai) != null) ligne("Délai", rbVirgule(e.delai, e.delai < 10 ? 1 : 0) + "\u00a0ms");
      if (rbNombre(e.perte) != null) ligne("Paquets perdus", rbVirgule(e.perte, 1) + "\u00a0%", e.perte > 0 ? "alerte" : "");
    } else if (/^z:/.test(id)) {
      var z = rbListe(S.reseaux).filter(function (x) { return "z:" + x.id === id; })[0]; if (!z) return null;
      f = { titre: z.nom, sous: rbAppareils(z.appareils), lignes: l }; debit(z.debit);
    }
    return f;
  }

  // ----- le dessin -----
  var RB_CSS = [
    ".rb { position: absolute; inset: 0; } .rb-scene { position: relative; width: 100%; height: 100%; } .rb.defile { overflow-x: hidden; overflow-y: auto; scrollbar-width: none; overscroll-behavior: contain; --rb-h: 0px; --rb-b: 0px; -webkit-mask-image: linear-gradient(transparent, #000 var(--rb-h), #000 calc(100% - var(--rb-b)), transparent); mask-image: linear-gradient(transparent, #000 var(--rb-h), #000 calc(100% - var(--rb-b)), transparent); } .rb.avant { --rb-h: 56px; } .rb.apres { --rb-b: 56px; } .rb.defile .rb-n { touch-action: pan-y; }",
    ".rb[hidden] { display: none; } .rb .rb-paquets { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }",
    ".rb .rb-noms { position: absolute; inset: 0; pointer-events: none; overflow: hidden; font-size: 16px; }",
    ".rb .rb-n { position: absolute; left: 0; top: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .06em; margin: 0; padding: .1em .3em; min-width: 0; min-height: 0; height: auto; box-sizing: border-box; border: 0; border-radius: .6em; background: none; box-shadow: none; outline: 0; font: 500 1em/1.18 Barlow, sans-serif; color: #f4efe6; text-align: center; text-shadow: 0 1px 2px rgba(0,0,0,.65); cursor: pointer; pointer-events: auto; touch-action: none; user-select: none; -webkit-tap-highlight-color: transparent; transition: opacity .3s; }",
    ".rb .rb-n span { display: flex; align-items: baseline; justify-content: center; gap: .3em; max-width: 100%; } .rb .rb-n b { font-weight: 500; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-bottom: .06em; } .rb .rb-n i { flex: none; font: 400 .88em Rubik, Barlow, sans-serif; color: #e2dbd0; white-space: nowrap; }",
    ".rb .rb-n u { display: block; max-width: 100%; text-decoration: none; font-weight: 400; font-size: .86em; color: #e2dbd0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-bottom: .08em; } .rb .rb-n u:empty { display: none; }",
    ".rb .rb-n.fort { font-size: 1.2em; } .rb .rb-n.fort u { font-size: .8em; } .rb .rb-n.off { color: #b0a99f; } .rb .rb-n.off u, .rb .rb-n.off i { color: #a9a298; } .rb .rb-n.alerte u, .rb .rb-n.alerte i { color: rgb(240,189,98); } .rb .rb-n.loin { opacity: .34; } .rb .rb-n.choisi { color: #fff; }",
    ".rb .rb-n:focus-visible { box-shadow: 0 0 0 2px #ece7de; opacity: 1; }",
    "@media (prefers-reduced-motion: reduce) { .rb .rb-n { transition: none; } }"
  ].join("\n"), RB_FEUILLE = null;
  // Une feuille construite : elle suit la page (ou la racine d'ombre) sans balise, donc aussi là où la page refuse un style écrit.
  function rbHabiller(n) {
    var r = n.getRootNode(); if (!r || !r.adoptedStyleSheets) r = document;
    try { if (!RB_FEUILLE) { RB_FEUILLE = new CSSStyleSheet(); RB_FEUILLE.replaceSync(RB_CSS); } if (Array.prototype.indexOf.call(r.adoptedStyleSheets, RB_FEUILLE) < 0) r.adoptedStyleSheets = Array.prototype.slice.call(r.adoptedStyleSheets).concat([RB_FEUILLE]); } catch (e) { /* navigateur ancien : les noms gardent le style de la page */ }
  }
  // Un pavé aux arêtes cassées : contour arrondi, chanfrein, normales lissées ; `vif` : 6 ou 7, une couleur qui éclaire.
  function rbPave(S, CX, CY, boite, r, axe, d0, d1, b, t, vif) {
    var c = [], u0 = boite[0], v0 = boite[1], u1 = boite[2], v1 = boite[3], PI = Math.PI, R = Math.SQRT1_2, i;
    [[u1 - r, v0 + r, -PI / 2], [u1 - r, v1 - r, 0], [u0 + r, v1 - r, PI / 2], [u0 + r, v0 + r, PI]].forEach(function (q) { for (var k = 0; k <= 6; k++) { var a = q[2] + k * PI / 12; c.push([q[0] + Math.cos(a) * r, q[1] + Math.sin(a) * r]); } });
    var n = c.length, m = [(u0 + u1) / 2, (v0 + v1) / 2];
    function P(q, d) { return axe === "z" ? [q[0], q[1], d] : [q[0], d, q[1]]; }
    function s(p, q) { S.push(p[0] - CX, p[1] - CY, p[2], q[0], q[1], q[2], t, vif || 2, 0, 0); }
    function quad(p, q) { [0, 1, 2, 0, 2, 3].forEach(function (k) { s(p[k], q[k]); }); }
    var N = c.map(function (p, k) { var a = c[(k + n - 1) % n], q = c[(k + 1) % n], x = q[0] - a[0], y = q[1] - a[1], l = Math.hypot(x, y) || 1; return [y / l, -x / l]; }), I = c.map(function (p, k) { return [p[0] - N[k][0] * b, p[1] - N[k][1] * b]; });
    function bout(j, x, y, w) {
      function h(q) { return P([q[0] * R, q[1] * R], w * R); }
      quad([P(c[i], y), P(c[j], y), P(I[j], x), P(I[i], x)], [h(N[i]), h(N[j]), h(N[j]), h(N[i])]);
      var f = P([0, 0], w); s(P(m, x), f); s(P(I[i], x), f); s(P(I[j], x), f);
    }
    for (i = 0; i < n; i++) { var j = (i + 1) % n, a = P(N[i], 0), e = P(N[j], 0); quad([P(c[i], d0 + b), P(c[j], d0 + b), P(c[j], d1 - b), P(c[i], d1 - b)], [a, e, e, a]); bout(j, d1, d1 - b, 1); bout(j, d0, d0 + b, -1); }
  }
  // Le contour convexe d'un nuage de points de l'écran : ce qu'un bloc cache.
  function rbContour(pts) {
    var l = pts.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    function demi(q) { var h = []; q.forEach(function (p) { while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (p[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (p[0] - h[h.length - 2][0]) <= 0) h.pop(); h.push(p); }); h.pop(); return h; }
    return demi(l).concat(demi(l.slice().reverse()));
  }
  // La largeur d'un nom, en tailles de texte ; au delà de dix (une vingtaine de lettres), il sera coupé plutôt que de rapetisser les autres.
  function rbLargeur(c, b) {
    if (!c) return 6;
    c.font = "500 100px Barlow, sans-serif"; var n = c.measureText(b.nom).width / 100 + .6; if (b.pct != null) n += c.measureText(b.pct + " %").width / 100 + .5;
    c.font = "400 86px Barlow, sans-serif"; return Math.max(2, Math.min(10.5, Math.max(n, c.measureText(b.sous).width / 100 + .6)));
  }
  // Le bout d'un trait qui finit sous un bloc est ramené juste sous son bord : rien ne transparaît sur le dessus. Vide : tout est dessous.
  function rbBord(blocs, a, p) {
    if (!a || !p) return null;
    var r = [a[0], a[1]];
    for (var i = 0; i < blocs.length; i++) {
      var b = blocs[i], w = b.l / 2 - 14, h = b.p / 2 - 14;
      if (Math.abs(a[0] - b.x) >= w || Math.abs(a[1] - b.y) >= h) continue;
      if (Math.abs(p[0] - b.x) < w && Math.abs(p[1] - b.y) < h) return null;
      if (p[0] !== a[0]) r[0] = b.x + (p[0] > a[0] ? w : -w); else r[1] = b.y + (p[1] > a[1] ? h : -h);
      return r;
    }
    return r;
  }
  // Où passe un paquet, à `d` du début d'un trait : [x, y, vrai si le trait va de côté].
  function rbSur(pts, d) {
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i], l = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
      if (d <= l || i === pts.length - 1) { var k = Math.min(1, d / (l || 1)); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[1] === b[1]]; }
      d -= l;
    }
    return [pts[0][0], pts[0][1], false];
  }
  function rbLong(pts) { return pts.reduce(function (s, p, i) { return i ? s + Math.abs(p[0] - pts[i - 1][0]) + Math.abs(p[1] - pts[i - 1][1]) : 0; }, 0); }
  function rbWebgl() {
    try { var g = document.createElement("canvas").getContext("webgl"), x = g && g.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); return !!g; } catch (e) { return false; }
  }

  function reseauBlocs(boite, o) {
    o = o || {};
    var racine = document.createElement("div"), scene = document.createElement("div"), toile2 = document.createElement("canvas"), noms = document.createElement("div"), c2 = toile2.getContext("2d");
    racine.className = "rb"; scene.className = "rb-scene"; toile2.className = "rb-paquets"; noms.className = "rb-noms"; toile2.setAttribute("aria-hidden", "true");
    scene.appendChild(toile2); scene.appendChild(noms); racine.appendChild(scene); boite.appendChild(racine);
    if (getComputedStyle(boite).position === "static") boite.style.position = "relative";
    var q = null, D = null, P = null, vue = o.vue || "echanges", choisi = null, eclaire = null, visible = true, perdu = false, fini = false;
    var options = null, vuK = "", defile = false, montree = null, serveur = null, signature = "", format = "", boutons = {}, projeter = null, caches = [], boucle = 0, dernier = 0, taille = null, calme = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    var api = {
      dessine: rbWebgl(),
      donnees: function (d) { D = d || null; composer(); },
      vue: function (nom, id) { id = id || null; if (nom === vue && id === serveur) return; vue = nom; serveur = id; choisi = null; racine.scrollTop = 0; composer(); },
      choisi: function (id) { if (id === undefined) id = null; if (id === choisi) return; choisi = id; composer(); },
      montrer: function (oui) { visible = !!oui; racine.hidden = !visible; if (visible) composer(); veiller(); },
      detruire: function () {
        if (fini) return;
        fini = true; arreter(); observateur.disconnect(); document.removeEventListener("visibilitychange", veiller); if (document.fonts) document.fonts.removeEventListener("loadingdone", polices);
        if (calme && calme.removeEventListener) calme.removeEventListener("change", veiller);
        if (q) { q.detruire(); q = null; }
        racine.remove(); D = P = projeter = null; boutons = {}; caches = [];
      }
    };
    function loin(id) { return !!eclaire && !eclaire.blocs[id]; }
    function haut(b) { return RB_SOL + b.h + (b.id === choisi ? 20 : 0); }

    // Des données à la scène ; rien n'est refait quand rien ne change.
    function composer() {
      if (fini || !D || !api.dessine || !visible) return;
      var w = boite.clientWidth, h = boite.clientHeight; if (!w || !h) return;
      format = o.format || (w / h >= 1.15 ? "large" : "haut");
      var n = reseauBlocsDisposer(D, vue, format, serveur), s = JSON.stringify([n, choisi]);
      if (s === signature) return;
      var meme = P && q && P.cadre.join() === n.cadre.join();
      signature = s; P = n; eclaire = reseauBlocsEclaire(P, choisi);
      etirer();
      if (!P.blocs.length) { if (q) { q.detruire(); q = null; } projeter = null; ecrire(); veiller(); return; }
      if (meme) { boites(q.boites); q.refaire(true); } else monter();
      if (!q) return;
      cadrer();
      ecrire(); if (projeter) placer(); if (montree !== choisi) { montree = choisi; approcher(); } veiller();
    }
    // La boîte change de forme : la vue suit ; un angle choisi au doigt reste quand rien ne bouge.
    function cadrer() {
      var c = rbCadrage(P.cadre, scene.clientWidth / scene.clientHeight), k = c.zoom.toFixed(3) + c.baisse.toFixed(1); if (k === vuK) return;
      vuK = k; options.baisse = c.baisse; q.repos({ a: 0, i: RB_REPOS, z: c.zoom }); q.aller(0, RB_REPOS, c.zoom);
    }
    // Trop de blocs pour la boîte : la scène est plus haute qu'elle et défile, avec un fondu là où il y a une suite.
    function etirer() {
      var h = boite.clientHeight, H = P && P.blocs.length ? rbHauteur(P, boite.clientWidth, h, o.lisible || 13) : h; defile = H > h + 2;
      scene.style.height = defile ? H + "px" : "100%"; racine.classList.toggle("defile", defile); if (q) q.el.style.touchAction = defile ? "pan-y" : "none"; suite();
    }
    function suite() { racine.classList.toggle("avant", defile && racine.scrollTop > 4); racine.classList.toggle("apres", defile && racine.scrollTop + racine.clientHeight < racine.scrollHeight - 4); }
    // Les boîtes du moteur : les traits au sol, puis le socle et le cœur des blocs, qui donnent l'ombre de contact.
    function boites(M) {
      M.length = 0;
      P.cables.forEach(function (c, j) {
        var vif = !eclaire || eclaire.cables[j], t = vif ? (eclaire ? .6 : .42) : .14;
        c.pts.slice(1).forEach(function (p, i) { var a = c.pts[i], e = c.epais; a = rbBord(P.blocs, a, p); p = rbBord(P.blocs, p, a); if (a && p) M.push([Math.min(a[0], p[0]) - e, Math.min(a[1], p[1]) - e, Math.max(a[0], p[0]) + e, Math.max(a[1], p[1]) + e, RB_SOL, RB_SOL + 5 + (vif ? .5 : 0), t, 6]); });
      });
      M.push([6, 6, P.cadre[2] - 6, P.cadre[3] - 6, 0, 18, 1]);
      P.blocs.forEach(function (b) { M.push([b.x - b.l / 2 + 6, b.y - b.p / 2 + 6, b.x + b.l / 2 - 6, b.y + b.p / 2 - 6, 0, 30, 1]); });
      return M;
    }
    function formes(S, CX, CY) {
      rbPave(S, CX, CY, P.cadre, 14, "z", 0, RB_SOL, 3, .24);
      P.blocs.forEach(function (b) {
        var x0 = b.x - b.l / 2, x1 = b.x + b.l / 2, y1 = b.y + b.p / 2, h = haut(b), pale = loin(b.id);
        rbPave(S, CX, CY, [x0, b.y - b.p / 2, x1, y1], 14, "z", RB_SOL, h, 4, (b.off ? .34 : b.fort ? .86 : .66) * (pale ? .5 : 1) + (b.id === choisi ? .3 : 0));
        if (b.off || pale) return;
        // La tranche : une jauge quand un nombre est connu, sinon un trait allumé.
        var u0 = x0 + 22, u1 = x1 - 22, z = (RB_SOL + h) / 2, r = 3.4, k = b.jauge == null ? 1 : Math.max(.03, Math.min(1, b.jauge / 100));
        if (b.jauge != null) rbPave(S, CX, CY, [u0, z - r, u1, z + r], r - .1, "y", y1 - 1, y1 + .6, .3, .16);
        if (b.jauge !== 0) rbPave(S, CX, CY, [u0, z - r, u0 + (u1 - u0) * k, z + r], r - .1, "y", y1 - .5, y1 + 1.4, .3, 1, b.alerte ? 7 : 6);
      });
    }
    function monter() {
      if (q) { q.detruire(); q = null; }
      projeter = null; taille = null; rbHabiller(boite); perdu = false;
      var L = P.cadre[2], H = P.cadre[3], c = rbCadrage(P.cadre, scene.clientWidth / scene.clientHeight);
      vuK = c.zoom.toFixed(3) + c.baisse.toFixed(1);
      q = maquette(scene, options = {
        plan: { cadre: P.cadre.slice(), hauteur: 118, murs: [], meubles: [{ boites: boites([]) }] }, seul: true, repos: { a: 0, i: RB_REPOS, z: c.zoom }, baisse: c.baisse, jour: .07, vif: [.36, .74, .52], vif2: [.97, .68, .27], portee: 620,
        extra: function (face, CX, CY, S) { formes(S, CX, CY); }, apres: function (ecran) { projeter = ecran; placer(); if (!boucle) peindre(dernier); },
        panne: function (oui) { perdu = oui; api.dessine = !oui; noms.hidden = toile2.hidden = oui; veiller(); if (o.panne) o.panne(oui); }
      });
      if (!q) { api.dessine = false; P = null; signature = ""; noms.replaceChildren(); boutons = {}; if (o.panne) o.panne(true); return; }
      q.lampes([{ id: "a", x: L * .16, y: H * .75, z: 620, on: true, force: .2, couleur: [255, 216, 178] }, { id: "b", x: L * .85, y: H * .7, z: 640, on: true, force: .17, couleur: [196, 216, 240] }, { id: "c", x: L * .5, y: H * .3, z: 600, on: true, force: .17, couleur: [226, 226, 226] }]);
      if (defile) q.el.style.touchAction = "pan-y";
      toucher(q.el);
    }

    // ----- les noms, des boutons posés sur les blocs -----
    function ecrire() {
      var avant = boutons; boutons = {};
      (P ? P.blocs : []).forEach(function (b, i) {
        var n = avant[b.id] || nom(b.id); delete avant[b.id]; boutons[b.id] = n;
        n.className = "rb-n" + (b.fort ? " fort" : "") + (b.off ? " off" : "") + (b.alerte ? " alerte" : "") + (loin(b.id) ? " loin" : "") + (b.id === choisi ? " choisi" : "");
        poser(n.querySelector("b"), b.nom); poser(n.querySelector("i"), b.pct == null ? "" : b.pct + "\u00a0%"); poser(n.querySelector("u"), b.sous);
        n.querySelector("i").hidden = b.pct == null;
        n.setAttribute("aria-label", [b.nom, b.pct == null ? "" : b.pct + " %", b.sous].filter(Boolean).join(", ")); n.setAttribute("aria-pressed", b.id === choisi ? "true" : "false");
        if (noms.children[i] !== n) noms.insertBefore(n, noms.children[i] || null);
      });
      Object.keys(avant).forEach(function (k) { avant[k].remove(); });
      taille = null;
    }
    // Le bloc choisi ailleurs (une liste, une recherche) vient dans la partie visible.
    function approcher() {
      var b = choisi != null && defile && P.blocs.filter(function (x) { return x.id === choisi; })[0]; if (!b || !boutons[b.id]) return;
      var c = scene.getBoundingClientRect(), n = boutons[b.id].getBoundingClientRect(), y = n.top - c.top, m = 70;
      if (y - m < racine.scrollTop || y + n.height + m > racine.scrollTop + racine.clientHeight) racine.scrollTop = y + n.height / 2 - racine.clientHeight / 2;
    }
    function poser(n, t) { if (n.textContent !== t) n.textContent = t; }
    function nom(id) {
      var n = document.createElement("button"), s = document.createElement("span");
      n.type = "button"; n.dataset.bloc = id; s.appendChild(document.createElement("b")); s.appendChild(document.createElement("i")); n.appendChild(s); n.appendChild(document.createElement("u"));
      // Le doigt posé sur un nom tourne aussi la scène : le geste passe au dessin, qui sait ensuite quel bloc est touché.
      n.addEventListener("pointerdown", function (ev) { if (!ev.isTrusted || !q) return; depart = null; q.el.dispatchEvent(new PointerEvent("pointerdown", { pointerId: ev.pointerId, pointerType: ev.pointerType, isPrimary: ev.isPrimary, clientX: ev.clientX, clientY: ev.clientY, button: ev.button, buttons: ev.buttons })); });
      n.addEventListener("click", function (ev) { if (depart && ev.detail && Math.hypot(ev.clientX - depart[0], ev.clientY - depart[1]) > 8) return; choisir(id); });
      return n;
    }
    function choisir(id) {
      id = id === choisi ? null : id; if (id === choisi) return;
      choisi = id; composer(); if (o.choisir) o.choisir(id);
    }
    // Chaque nom tient dans le dessus de son bloc : une seule taille de texte par scène, celle du bloc le plus petit. Un nom
    // court y est toujours entier ; un nom long est coupé plutôt que de rapetisser tous les autres.
    function placer() {
      if (!projeter || !P) return;
      var L = noms.clientWidth, H = noms.clientHeight, cle = L + "x" + H, petit = 28, serre = 99, dur = 99; if (!L || !H) return;
      caches = P.blocs.map(function (b) {
        var pts = [], z = haut(b); [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (s) { [z, RB_SOL].forEach(function (h) { var p = projeter(b.x + s[0] * b.l / 2, b.y + s[1] * b.p / 2, h); pts.push([p[0] * L, p[1] * H]); }); });
        var n = boutons[b.id], g = projeter(b.x - b.l / 2, b.y, z), d = projeter(b.x + b.l / 2, b.y, z), a = projeter(b.x, b.y - b.p / 2, z), f = projeter(b.x, b.y + b.p / 2, z);
        var large = Math.hypot((d[0] - g[0]) * L, (d[1] - g[1]) * H), pro = Math.hypot((f[0] - a[0]) * L, (f[1] - a[1]) * H);
        petit = Math.min(petit, pro / (b.fort ? 3.05 : 2.65)); if (taille !== cle) { var tient = (large - 8) * .95 / (rbLargeur(c2, b) * (b.fort ? 1.2 : 1)); serre = Math.min(serre, tient); if (b.nom.length < 15) dur = Math.min(dur, tient); }
        if (n) { n.style.width = Math.max(30, large - 8).toFixed(1) + "px"; n.style.transform = "translate(" + ((a[0] + f[0]) / 2 * L).toFixed(1) + "px," + ((a[1] + f[1]) / 2 * H).toFixed(1) + "px) translate(-50%,-50%)"; }
        return rbContour(pts);
      });
      if (taille !== cle) { taille = cle; noms.style.fontSize = Math.max(11, Math.min(petit, dur, Math.max(serre, o.lisible || 13, petit * .66))).toFixed(2) + "px"; }
    }

    // ----- toucher la scène -----
    var depart = null;
    function sous(x, y) {
      var l = null;
      if (q && P) P.blocs.forEach(function (b) { [haut(b), (haut(b) + RB_SOL) / 2, RB_SOL].forEach(function (z) { var s = q.sol(x, y, z); if (s && Math.abs(s[0] - b.x) <= b.l / 2 && Math.abs(s[1] - b.y) <= b.p / 2 + 1) l = b.id; }); });
      return l;
    }
    function toucher(T) {
      T.addEventListener("pointerdown", function (ev) { depart = [ev.clientX, ev.clientY]; });
      T.addEventListener("pointermove", function (ev) { if (!ev.buttons) T.style.cursor = sous(ev.clientX, ev.clientY) ? "pointer" : "grab"; });
      T.addEventListener("click", function (ev) { if (depart && Math.hypot(ev.clientX - depart[0], ev.clientY - depart[1]) <= 8) choisir(sous(ev.clientX, ev.clientY)); });
    }

    // ----- les petits paquets, sur un calque à plat : la géométrie n'est pas refaite -----
    function anime() { return visible && !fini && !perdu && !document.hidden && !(calme && calme.matches) && !!P && P.cables.some(function (c, j) { return c.paquets && (!eclaire || eclaire.cables[j]); }); }
    function arreter() { cancelAnimationFrame(boucle); boucle = 0; }
    function veiller() {
      if (fini) return;
      if (q) q.montrer(visible && !document.hidden);
      if (anime()) { if (!boucle) boucle = requestAnimationFrame(tour); } else { arreter(); peindre(dernier); }
    }
    function tour(t) { boucle = anime() ? requestAnimationFrame(tour) : 0; if (t - dernier < 30) return; dernier = t; peindre(t); }
    function peindre(t) {
      if (!c2 || !visible || perdu) return;
      var L = scene.clientWidth, H = scene.clientHeight, k = Math.min(2, window.devicePixelRatio || 1), w = Math.round(L * k), h = Math.round(H * k);
      if (toile2.width !== w || toile2.height !== h) { toile2.width = w; toile2.height = h; } else c2.clearRect(0, 0, w, h);
      if (!P || !projeter) return;
      c2.setTransform(k, 0, 0, k, 0, 0); c2.globalCompositeOperation = "source-over"; c2.fillStyle = "rgb(124,255,179)";
      P.cables.forEach(function (c, j) {
        if (!c.paquets || (eclaire && !eclaire.cables[j])) return;
        var l = rbLong(c.pts), g = c.epais + 1;
        for (var i = 0; i < c.paquets; i++) {
          var d = ((t || 1200) * .07 + j * 97 + i * l / c.paquets) % l, p = rbSur(c.pts, c.sens < 0 ? l - d : d), a = p[2] ? 13 : g, b = p[2] ? g : 13;
          trace([[-a, -b], [a, -b], [a, b], [-a, b]].map(function (s) { var x = projeter(p[0] + s[0], p[1] + s[1], RB_SOL + 7); return [x[0] * L, x[1] * H]; }));
        }
      });
      // Un paquet passe sous les blocs : ce qu'ils cachent est effacé.
      c2.globalCompositeOperation = "destination-out"; c2.fillStyle = "#000"; caches.forEach(trace); c2.setTransform(1, 0, 0, 1, 0, 0);
    }
    function trace(l) { c2.beginPath(); l.forEach(function (p, i) { if (i) c2.lineTo(p[0], p[1]); else c2.moveTo(p[0], p[1]); }); c2.closePath(); c2.fill(); }

    // Les polices arrivent parfois après la scène : la taille des noms est alors refaite.
    function polices() { taille = null; if (projeter && !fini) placer(); }
    if (document.fonts) { document.fonts.addEventListener("loadingdone", polices); }
    var observateur = new ResizeObserver(function () { composer(); if (P && visible && boite.clientWidth && boite.clientHeight) { etirer(); if (q) cadrer(); } taille = null; if (projeter) placer(); if (!boucle) peindre(dernier); });
    observateur.observe(boite); racine.addEventListener("scroll", suite, { passive: true });
    // Quand la scène défile, la molette fait défiler ; elle n'approche plus.
    racine.addEventListener("wheel", function (ev) { if (defile) ev.stopPropagation(); }, { capture: true, passive: true });
     document.addEventListener("visibilitychange", veiller);
    if (calme && calme.addEventListener) calme.addEventListener("change", veiller);
    return api;
  }
