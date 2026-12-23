  // ===== les pages à lire du mur, suite (toile-lecture.js) : Conversations, Mémoire, Santé, Coûts, Journaux, Réglages =====
  var TOILE_LECTURE_SOI_CSS = [
    ".bul { display: flex; gap: 18px; align-items: flex-start; max-width: 860px; font-size: 31px; line-height: 1.42; color: #d8d2c8; } .bul .oeil { transform: scale(.7); } .bul.moi { align-self: flex-end; padding: 24px 36px; border-radius: 40px 40px 12px 40px; margin-bottom: 34px; background: linear-gradient(145deg,#3a3a3a,#2d2d2d); box-shadow: 0 12px 26px rgba(0,0,0,.4); }",
    ".bul .t { min-width: 0; overflow: hidden; overflow-wrap: anywhere; } .bul.moi .t { display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; } .bul:not(.moi) .t { max-height: 352px; } .bul .t strong { font-weight: 600; color: #ece7de; }",
    MDR_CSS(".lecture .mdr"),
    ".sa-haut { position: relative; height: 960px; } .sa-tete { position: absolute; left: 48px; right: 48px; top: 170px; display: flex; align-items: flex-end; gap: 70px; } .sa-tete .num { font-size: 150px; line-height: 1.1; letter-spacing: -.04em; white-space: nowrap; } .sa-tete div + div { font-size: 28px; line-height: 1.5; } .sa-tete > div + div { padding-bottom: 26px; }",
    ".sa-nuit { position: absolute; left: 48px; top: 440px; width: 984px; height: 480px; } .sa-nuit text { font: 400 25px var(--t-font); fill: #a29c92; } .sa-vide { position: absolute; left: 48px; right: 48px; top: 600px; text-align: center; font-size: 28px; color: #a29c92; }",
    ".sa-jours { display: flex; align-items: flex-end; gap: 26px; height: 190px; } .sa-jours div { flex: 1; text-align: center; font-size: 21px; color: #a29c92; } .sa-jours i { display: block; border-radius: 14px; margin-bottom: 10px; background: rgba(" + LECTURE_ROSE + ",.35); } .sa-jours .on i { background: rgba(" + LECTURE_ROSE + ",.95); }",
    ".co-total { font-size: 150px; line-height: 1.15; letter-spacing: -.04em; } .co-jours { display: flex; align-items: flex-end; gap: 9px; height: 210px; margin-top: 16px; } .co-jours i { flex: 1; min-height: 8px; border-radius: 9px; background: rgba(226,169,74,.4); } .co-jours i.on { background: rgb(226,169,74); } .co-jours i.vide { height: 8px; border-radius: 4px; background: #171717; }",
    ".jx { display: flex; align-items: flex-end; gap: 7px; height: 130px; margin-top: 34px; } .jx i { flex: 1; min-height: 8px; border-radius: 7px; background: rgba(127,199,154,.5); } .jx i.on { background: rgb(226,169,74); } .jx i.vide { background: #171717; } .jx-h { display: flex; justify-content: space-between; font-size: 20px; color: #a29c92; margin-top: 12px; }",
    ".re-oeil { flex: none; width: 250px; height: 250px; display: grid; place-items: center; } .re-oeil .oeil { width: 202px; height: 202px; border-width: 16px; } .re-oeil .oeil i { width: 74px; height: 74px; } .lecture-reglages .le-rang { gap: 64px; }"
  ].join("\n");

  // ----- les conversations (les fils d'Igor) -----
  LECTURE_PAGES.fils = {
    titre: "Conversations",
    lire: function (page) {
      page.demander(["/fils?n=60"], function (j) {
        var fils = lectureListe(j && j.fils).filter(function (f) { return f && typeof f.id === "string"; }).sort(function (a, b) { return b.maj - a.maj; }), un = fils[0];
        if (!un) { lectureRien(page, "Aucune conversation pour l'instant."); return; }
        var nom = String(un.titre || "Sans titre"), g = lectureGros(page), moi = el("div", "bul moi", g), igor = el("div", "bul", g);
        var q = el("span", "t", moi, nom); toileOeil(igor, false); var r = el("div", "t mdr", igor, un.extrait || "");
        lectureBoutons(page, g, [
          ["Reprendre", function () { page.ouvrir({ fil: un.id }); }],
          // La page des rappels s'ouvre sur un rappel déjà écrit : il reste à choisir l'heure.
          ["Me le rappeler", function () { page.ouvrir({ nouveau: "Reprendre « " + nom.slice(0, 120) + " » avec Igor" }, "rappels"); }],
          ["Oublier", function (b) { page.confirmer("Effacer la conversation « " + nom.slice(0, 80) + " » ?", function () { page.geste(b, "DELETE", "/fils/" + encodeURIComponent(un.id), null, page.lire); }); }]
        ]);
        // La dernière question et sa réponse, dès qu'elles arrivent.
        page.toile.demander_(page.toile.api + "/moi/fils/" + encodeURIComponent(un.id)).then(function (x) { return x.ok ? x.json() : null; }).then(function (f) {
          var m = lectureListe(f && f.messages), dernier = function (role) { return m.filter(function (x) { return x && x.role === role && x.texte; }).pop(); }, a = dernier("user"), b = dernier("assistant");
          if (!g.isConnected) return;
          if (a) q.textContent = String(a.texte).slice(0, 400);
          if (b) mdrRendre(r, b.texte, { liens: false, max: 900 });
        }).catch(function () { /* le titre et l'extrait restent */ });
        [["Aujourd'hui", function (f) { return lectureEcart(f.maj) >= 0; }], ["Avant", function (f) { return lectureEcart(f.maj) < 0; }]].forEach(function (x) {
          var l = fils.slice(1).filter(x[1]).slice(0, 6); if (!l.length) return;
          var c = toileObjetCarte(page.bas, x[0]);
          l.forEach(function (f) { lectureLigne(c, { icone: "bulle", titre: f.titre || "Sans titre", sous: f.enCours ? "Igor répond…" : String(f.extrait || "").slice(0, 140), valeur: lectureQuand(f.maj) }, function () { page.ouvrir({ fil: f.id }); }); });
        });
        lectureTout(page, "Toutes les conversations");
      });
    }
  };

  // ----- la mémoire -----
  // « C'est vrai » : le fait est déjà gardé ; le mur retient seulement (dans son navigateur) qu'il n'a plus à le proposer.
  var LECTURE_VUS = "igor-mur-memoire-vus";
  function lectureVus() { try { return lectureListe(JSON.parse(window.localStorage.getItem(LECTURE_VUS))); } catch (e) { return []; } }
  LECTURE_PAGES.memoire = {
    titre: "Mémoire",
    lire: function (page) {
      page.demander(["/memoire"], function (j) {
        var faits = lectureListe(j && j.faits).filter(function (f) { return f && typeof f.id === "string"; }), vus = lectureVus();
        // Ce qu'Igor a retenu de lui-même, pas ce que l'on a écrit ou corrigé à la main.
        var un = faits.filter(function (f) { var o = f.origine || {}; return !o.main && !o.corrige && vus.indexOf(f.id) < 0 && f.cree && lectureEcart(f.cree) > -7; }).sort(function (a, b) { return b.cree - a.cree; })[0];
        if (un) {
          var o = un.origine || {}, porte = { voix: "à la voix", telephone: "depuis le téléphone", site: "dans une conversation", autoradio: "en voiture" }[o.porte], quand = lectureEcart(un.cree);
          var c = el("div", "ca feuille", lectureGros(page)); c.style.borderRadius = "60px";
          lectureMots(page, c, "Appris cette semaine", "« " + un.texte + " »", o.phrase ? "Vous avez dit : « " + String(o.phrase).slice(0, 160) + " »" : lectureMaj(quand === 0 ? "aujourd'hui" : lectureQuand(un.cree)) + (porte ? ", " + porte : "") + ".", [
            ["C'est vrai", function () { try { window.localStorage.setItem(LECTURE_VUS, JSON.stringify(vus.concat(un.id).slice(-200))); } catch (e) { /* pas de stockage */ } page.lire(); }],
            ["Corriger", function () { page.ouvrir(); }],
            ["Oublier", function (b) { page.confirmer("Oublier « " + String(un.texte).slice(0, 100) + " » ?", function () { page.geste(b, "DELETE", "/memoire/" + encodeURIComponent(un.id), null, page.lire); }); }]
          ]);
        } else lectureRien(page, faits.length ? "Rien de nouveau cette semaine." : "Igor n'a encore rien retenu.");
        var c2 = toileObjetCarte(page.bas, "Ce qu'Igor sait de vous");
        [["preference", "coeur", "Préférences", "goûts, réglages", LECTURE_ROSE], ["pattern", "repetition", "Habitudes", "horaires, trajets", OBJET_BLEU], ["device", "maison", "Appareils", "la maison et la voiture", LECTURE_SARC], ["identity", "invite", "Vous et vos proches", "ce que vous lui avez dit", OBJET_VIOLET], ["baseline", "mesure", "Repères", "ce qui est normal chez vous", OBJET_VERT], ["correction", "etincelle", "Corrections", "ce que vous avez repris", OBJET_AMBRE]].forEach(function (k, i) {
          var n = faits.filter(function (f) { return f.categorie === k[0]; }).length;
          if (n || i < 4) lectureLigne(c2, { icone: k[1], titre: k[2], sous: k[3], c: k[4], valeur: String(n) }, function () { page.ouvrir(); });
        });
        lectureTout(page, "Toute la mémoire");
      });
    }
  };

  // ----- la santé -----
  LECTURE_PAGES.sante = {
    titre: "Santé", lueur: "150,58,84",
    lire: function (page) {
      var iso = function (n) { var d = new Date(); d.setHours(12); d.setDate(d.getDate() - n); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
      page.demander(["/montre/resume?de=" + iso(6) + "&a=" + iso(0)], function (r) {
        var nuit = lectureListe(r && r.nuits).slice(-1)[0], j = lectureListe(r && r.jours).slice(-1)[0], haut = el("div", "sa-haut", page.haut);
        if (nuit) {
          var t = el("div", "sa-tete", haut), a = el("div", "", t), b = el("div", "", t);
          el("div", "le-sur", a, lectureEcart(nuit.fin) === 0 ? "Cette nuit" : "La nuit de " + lectureQuand(nuit.fin)); el("div", "num", a, lectureDuree(nuit.dureeMin));
          // Le mot vient du score de la montre ; sans score, aucun mot.
          if (typeof nuit.score === "number") el("div", "", b, nuit.score >= 80 ? "Bonne nuit" : nuit.score >= 60 ? "Nuit moyenne" : "Mauvaise nuit").style.color = "rgb(" + (nuit.score >= 80 ? OBJET_VERT : nuit.score >= 60 ? OBJET_AMBRE : OBJET_BAISSE) + ")";
          el("div", "dim", b, hhmm(new Date(nuit.debut)) + " → " + hhmm(new Date(nuit.fin)));
          var rangs = { Eveil: [0, LECTURE_ROSE], Paradoxal: [1, "160,196,244"], Leger: [2, "120,140,235"], Profond: [3, "112,98,214"] }, traits = "", blocs = "", av = null, T = Math.max(1, nuit.fin - nuit.debut);
          lectureListe(nuit.phases).forEach(function (p) {
            var k = rangs[p.type], x = 130 + (p.debut - nuit.debut) / T * 854, w = (p.fin - p.debut) / T * 854; if (!k || !(w > 0)) return;
            var y = 25 + k[0] * 110;
            if (av != null && av !== y) traits += '<path d="M' + x.toFixed(1) + " " + (av + 30) + "V" + (y + 30) + '" stroke="rgba(236,231,222,.22)" stroke-width="3"/>';
            blocs += '<rect x="' + x.toFixed(1) + '" y="' + y + '" width="' + w.toFixed(1) + '" height="60" rx="' + Math.min(16, w / 2).toFixed(1) + '" fill="rgb(' + k[1] + ')"/>'; av = y;
          });
          if (blocs) toileObjetSvg(haut, "sa-nuit", "0 0 984 480", ["Éveil", "Rêve", "Léger", "Profond"].map(function (n, i) { return '<text x="0" y="' + (64 + i * 110) + '">' + n + "</text>"; }).join("") + traits + blocs);
          else el("div", "sa-vide", haut, "La montre n'a pas donné les phases de cette nuit.");
        } else el("div", "sa-vide", haut, "Aucune nuit cette semaine : elles arrivent de la montre, par le téléphone.");
        var g3 = el("div", "g3", page.bas);
        [["coeur", j && j.repos, "", "au repos", LECTURE_ROSE], ["chrono", j && j.pas, "", "pas", OBJET_VERT], ["bouclier", j && j.energieFin, " %", "énergie", LECTURE_SARC]].forEach(function (t) {
          if (typeof t[1] === "number") toileObjetTuile(g3, t[0], toileNombre(Math.round(t[1])) + t[2], t[3], t[4], "on", function () { page.ouvrir(); });
        });
        g3.hidden = !g3.children.length;
        var sem = lectureListe(r && r.semaine), max = Math.max.apply(null, sem.map(function (s) { return s.sommeilMin || 0; }).concat(1));
        if (max > 1) {
          var l = el("div", "sa-jours", toileObjetCarte(page.bas, "Sept jours de sommeil"));
          sem.forEach(function (s, i) {
            var d = el("div", i === sem.length - 1 ? "on" : "", l), dt = new Date(s.date + "T12:00:00"); d.setAttribute("role", "img");
            d.setAttribute("aria-label", dt.toLocaleDateString("fr-FR", { weekday: "long" }) + " : " + (s.sommeilMin ? lectureDuree(s.sommeilMin) : "pas de mesure"));
            el("i", "", d).style.height = (s.sommeilMin || 0) / max * 144 + "px"; d.appendChild(document.createTextNode("DLMMJVS".charAt(dt.getDay())));
          });
        }
        lectureTout(page, "Toute la santé");
      });
    }
  };

  // ----- ce qu'Igor coûte -----
  function lectureEuros(n) { return (n || 0).toLocaleString("fr-FR", { minimumFractionDigits: n ? 2 : 0, maximumFractionDigits: n && n < 0.01 ? 3 : 2 }) + " €"; }
  function lectureMois(m) { return lectureMaj(new Date(+m.slice(0, 4), +m.slice(5, 7) - 1, 15).toLocaleDateString("fr-FR", { month: "long" })); }
  LECTURE_PAGES.couts = {
    titre: "Coûts d'Igor",
    lire: function (page) {
      page.demander(["/couts"], function (d) {
        var mois = String(d && d.mois || ""), g = lectureGros(page), jours = lectureListe(d.parJour), max = Math.max.apply(null, jours.map(function (j) { return j.eur || 0; }).concat(0.0001));
        el("div", "le-sur", g, lectureMois(mois) + (d.enCours === false ? "" : ", jusqu'ici")); el("div", "co-total num", g, lectureEuros(d.total));
        var b = el("div", "co-jours", g), n = new Date(+mois.slice(0, 4), +mois.slice(5, 7), 0).getDate();
        for (var i = 0; i < n; i++) { var j = jours[i], x = el("i", !j ? "vide" : i === jours.length - 1 ? "on" : "", b); if (j) { x.style.height = (j.eur || 0) / max * 192 + "px"; x.title = i + 1 + " : " + lectureEuros(j.eur); } }
        b.setAttribute("role", "img"); b.setAttribute("aria-label", "Le coût de chaque jour du mois");
        var P = { site: ["bulle", "Conversations"], voix: ["micro", "Voix de la maison"], telephone: ["mobile", "Téléphone"], autoradio: ["fleche", "Autoradio"], taches: ["cloche", "Tâches programmées"], assist: ["maison", "Home Assistant"] };
        var portes = lectureListe(d.parPorte).filter(function (p) { return p.eur > 0; }), local = lectureListe(d.parModele).filter(function (m) { return m.local; }).reduce(function (a, m) { return a + (m.appels || 0); }, 0);
        if (portes.length || local) {
          var c = toileObjetCarte(page.bas, "Par usage");
          portes.sort(function (a, b) { return b.eur - a.eur; }).forEach(function (p) { var k = P[p.porte] || ["depenses", p.porte]; lectureLigne(c, { icone: k[0], titre: k[1], sous: d.total > 0 ? Math.round(p.eur / d.total * 100) + " % du mois" : "", valeur: lectureEuros(p.eur) }); });
          if (local) lectureLigne(c, { icone: "serveur", c: OBJET_VERT, titre: "Modèle de la maison", sous: toileNombre(local) + (local > 1 ? " demandes" : " demande"), valeur: "0 €" });
        }
        var avant = lectureListe(d.douzeMois).filter(function (m) { return m.mois < mois && m.eur > 0; }).slice(-3).reverse();
        if (avant.length) { var c2 = toileObjetCarte(page.bas, "Mois passés"); avant.forEach(function (m) { lectureLigne(c2, { icone: "depenses", titre: lectureMois(m.mois), valeur: lectureEuros(m.eur) }); }); }
        lectureTout(page, "Tous les coûts");
      });
    }
  };

  // ----- les journaux du cœur -----
  // Le nom court écrit par le cœur, en français quand il a un accent ou qu'il est en anglais ; les autres restent tels quels.
  var LECTURE_JOURNAUX = { securite: "Sécurité", systeme: "Système", couts: "Coûts", cle: "Clé", deplacements: "Déplacements", "memoire-commune": "Mémoire commune", memory: "Mémoire", tool: "Outils", scheduler: "Tâches", route: "Trajets", usage: "Consommation", devices: "Appareils", phone: "Téléphone", models: "Modèles", autre: "Autres" };
  function lectureJournal(nom) { nom = String(nom); return Object.prototype.hasOwnProperty.call(LECTURE_JOURNAUX, nom) ? LECTURE_JOURNAUX[nom] : lectureMaj(nom); }

  // Les lignes gardées depuis le dernier démarrage d'Igor (100 par catégorie) : la journée par demi-heures, ce qui a alerté, les catégories.
  LECTURE_PAGES.journaux = {
    titre: "Journaux",
    lire: function (page) {
      page.demander(["/journaux"], function (d) {
        var cats = lectureListe(d && d.categories), g = lectureGros(page), n = cats.reduce(function (a, k) { return a + (k.n || 0); }, 0), al = cats.reduce(function (a, k) { return a + (k.alertes || 0); }, 0);
        lectureMots(page, g, "Depuis le dernier démarrage d'Igor", !n ? "Rien d'écrit" : al ? al + (al > 1 ? " lignes à lire" : " ligne à lire") : "Rien d'anormal", toileNombre(n) + (n > 1 ? " lignes gardées" : " ligne gardée") + (n && !al ? ", aucune alerte." : "."));
        var lire = el("div", "ob-bas", page.bas);
        if (cats.length) {
          var c = toileObjetCarte(page.bas, "Tout");
          cats.slice().sort(function (a, b) { return b.alertes - a.alertes || b.derniere - a.derniere; }).slice(0, 8).forEach(function (k) {
            lectureLigne(c, { icone: "journal", titre: lectureJournal(k.nom), sous: k.n + (k.n > 1 ? " lignes" : " ligne") + (k.alertes ? " · " + k.alertes + (k.alertes > 1 ? " alertes" : " alerte") : ""), valeur: k.derniere ? lectureQuand(k.derniere) : null }, function () { page.ouvrir(); });
          });
        }
        lectureTout(page, "Tous les journaux");
        Promise.all(cats.slice(0, 60).map(function (k) { return page.toile.demander_(page.toile.api + "/moi/journaux/" + encodeURIComponent(k.nom), null, 15000).then(function (x) { return x.ok ? x.json() : null; }).then(function (j) { return lectureListe(j && j.lignes).map(function (l) { return { a: l.a, alerte: l.niveau !== "info", texte: String(l.texte || ""), nom: k.nom }; }); }).catch(function () { return []; }); })).then(function (l) {
          if (!g.isConnected) return;
          l = Array.prototype.concat.apply([], l);
          var minuit = new Date().setHours(0, 0, 0, 0), t = [], maxi = 1;
          for (var i = 0; i < 48; i++) t.push({ n: 0, alerte: false });
          l.forEach(function (x) { var k = t[Math.floor((x.a - minuit) / 1800000)]; if (k) { k.n++; if (x.alerte) k.alerte = true; maxi = Math.max(maxi, k.n); } });
          if (l.some(function (x) { return x.a >= minuit; })) {
            var b = el("div", "jx", g); b.setAttribute("role", "img"); b.setAttribute("aria-label", "Les lignes gardées aujourd'hui, demi-heure par demi-heure");
            t.forEach(function (k) { el("i", k.alerte ? "on" : k.n ? "" : "vide", b).style.height = 8 + k.n / maxi * 116 + "px"; });
            var h = el("div", "jx-h", g); ["minuit", "midi", "minuit"].forEach(function (x) { el("span", "", h, x); });
          }
          var a = l.filter(function (x) { return x.alerte; }).sort(function (x, y) { return y.a - x.a; }).slice(0, 4);
          if (a.length) { var c2 = toileObjetCarte(lire, "À lire"); a.forEach(function (x) { lectureLigne(c2, { icone: "alerte", c: OBJET_AMBRE, titre: x.texte.slice(0, 160), sous: lectureJournal(x.nom), valeur: lectureQuand(x.a) }, function () { page.ouvrir(); }); }); }
        });
      });
    }
  };

  // ----- les réglages -----
  LECTURE_PAGES.reglages = {
    titre: "Réglages",
    lire: function (page) {
      var t = page.toile;
      page.demander(["?/modeles-ia", "?/reglages/cles"], function (ia, cles) {
        var g = el("div", "le-rang", lectureGros(page)); toileOeil(el("span", "re-oeil", g), false);
        var qui = ia && ia.effectifs && ia.effectifs.voix, sourd = !!(t.sourdine && t.sourdine.active());
        lectureMots(page, el("div", "le-mots", g), "Igor", ia ? "Tout va bien" : "Réglages injoignables", (sourd ? "Son micro est coupé. " : "Il vous écoute quand vous l'appelez. ") + (qui === "local" ? "Le modèle de la maison répond." : qui === "en_ligne" ? "Le modèle en ligne répond." : ""));
        var aller = function (ecran, f) { return function () { t.accueil(); t.veille.aller(ecran); if (f) f(); }; }, plan = t.veille && t.veille.plan, mur = toileObjetCarte(page.bas, "Le mur");
        if (plan && plan.modifiable()) {
          lectureLigne(mur, { icone: "maison", titre: "La maquette", sous: "les meubles, au doigt", fleche: 1 }, aller("placer", function () { var b = t.r.querySelector(".placer [data-o=meubles]"); if (b) b.click(); }));
          lectureLigne(mur, { icone: "lampe", c: OBJET_AMBRE, titre: "Placer lampes et appareils", sous: "sur le plan, au doigt", fleche: 1 }, aller("placer"));
        }
        lectureLigne(mur, { icone: "lune", titre: "La nuit", sous: "l'écran s'éteint avec la maison ; ou tout de suite, ici", fleche: 1 }, function () { t.accueil(); t.veille.noir(); });
        var igor = toileObjetCarte(page.bas, "Igor");
        if (t.son && t.son.permis()) lectureLigne(igor, { icone: "micro", titre: "Sa voix et son écoute", fleche: 1 }, aller("son"));
        var n = lectureListe(cles && cles.keys).filter(function (k) { return k && k.set; }).length;
        lectureLigne(igor, { icone: "cadenas", titre: "Clés des services", sous: cles ? n + (n > 1 ? " réglées, jamais affichées" : " réglée, jamais affichée") : "", fleche: 1 }, function () { page.ouvrir(); });
        if (t.presence && t.presence.inviter) lectureLigne(igor, { icone: "invite", titre: "Mode invité", fleche: 1 }, function (l) { t.presence.inviter(l); });
        lectureTout(page, "Tous les réglages");
      });
    }
  };
