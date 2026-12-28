  // ===== le réseau et le pare-feu de la page Machines (croquis 197) =====
  // Ce que montrait l'ancien schéma réseau (igor-netmap-card), sans dessin : tous les éléments (avec une recherche), ce qui
  // passe d'un VLAN à l'autre et son détail, ce que le pare-feu a refusé, ses règles, les opérateurs d'internet, et ce qui
  // est à vérifier. Lu par /homelab/lire (nives.net_map), comme la carte. Ne se voit que ce qui traverse OPNsense.
  var MACHINES_RESEAU = [["elements", "Éléments"], ["echanges", "Échanges"], ["refus", "Refusés"], ["regles", "Règles"], ["internet", "Internet"], ["verifier", "À vérifier"]];
  var TOILE_MACHINES_RESEAU_CSS = [
    ".mc-page .mc-reseau { position: absolute; inset: 0; z-index: 4; background: var(--t-fond); display: flex; flex-direction: column; gap: 20px; padding: 52px 48px calc(var(--barre-h) + 10px); box-sizing: border-box; " + mouvementEntree("m-page") + " } .mc-page .mc-reseau[hidden] { display: none; }",
    ".mc-page .mc-reseau .mc-tete { position: static; flex: none; } .mc-page .mc-reseau .mc-seg, .mc-page .mc-reseau .mc-cherche { flex: none; margin: 0; }",
    ".mc-page .mc-res { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: none; padding: 12px 30px; " + MATIERE.carte + " } .mc-page .mc-res > .mc-et { margin: 22px 0 6px; }"
  ].join("\n");
  function toileMachinesReseau(boite, page) {
    var R = el("div", "mc-reseau", boite), T = el("div", "mc-tete", R), segs = el("div", "", R), c = machinesChamp(R, "", "Chercher un nom, une adresse, un réseau", 40), L = el("div", "mc-res", R);
    var onglet = "elements", filtre = null, d = null, panne = false, tour = 0, noeuds = {};
    R.hidden = true; c.className = "mc-cherche"; c.addEventListener("input", dessiner);
    function nu(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
    function cherche() { var m = nu(c.value).trim(); return function () { return !m || Array.prototype.some.call(arguments, function (x) { return nu(x).indexOf(m) >= 0; }); }; }
    // Un nœud de net_map : l'élément de la page (avec son nom et son VLAN corrigés), OPNsense ou un opérateur.
    function indexer() {
      var parNoeud = {}; noeuds = {};
      page.M.elements.forEach(function (e) { (e.noeuds || []).forEach(function (n) { parNoeud[n] = e; }); });
      ((d && d.nodes) || []).forEach(function (n) {
        var e = parNoeud[n.id], z = e && e.zone && page.zone(e.zone);
        noeuds[n.id] = { nom: n.kind === "router" ? "OPNsense" : e ? e.nom : n.name || n.ip || n.id, zone: n.kind === "router" ? "opnsense" : n.kind === "remote" ? "internet" : z ? z.id : "?", e: e, n: n };
      });
    }
    function noeud(id) { return noeuds[id] || { nom: id === "router" ? "OPNsense" : String(id).replace(/^net:/, ""), zone: id === "router" ? "opnsense" : /^net:/.test(id) ? "internet" : "?" }; }
    function nomZone(z) { return z === "opnsense" ? "OPNsense" : z === "internet" ? "Internet" : z === "?" ? "À ranger" : (page.zone(z) || {}).nom || z; }
    function ports(x) { return (x || []).slice(0, 6).join(", "); }
    function fiche(id) { var e = noeud(id).e; return e ? function () { page.fiche.ouvrir(e.id); } : null; }
    function refus(l) { l.forEach(function (x) { machinesLigne(L, "bouclier", noeud(x.a).nom + " → " + noeud(x.b).nom, [ports(x.ports), (x.rules || [])[0]].filter(Boolean).join(" · "), "×" + x.count, MACHINES_AMBRE, fiche(x.a)); }); }
    function flux(l) { l.slice().sort(function (a, b) { return b.bytes - a.bytes; }).slice(0, 60).forEach(function (x) { machinesLigne(L, "", noeud(x.a).nom + " → " + noeud(x.b).nom, ports(x.ports), human(x.bytes), "", fiche(filtre && filtre.element && noeud(x.a).e && noeud(x.a).e.id === filtre.element ? x.b : x.a)); }); }
    function regles(l) { l.slice(0, 200).forEach(function (r) { var k = machinesLigne(L, "", r.descr || r.src + " → " + r.dst, [r.descr ? r.src + " → " + r.dst : "", r.iface, r.port ? "port " + r.port : "", r.proto && r.proto !== "any" ? r.proto : "", r.enabled ? "" : "désactivée"].filter(Boolean).join(" · "), r.action === "pass" ? "passe" : r.action === "block" ? "bloque" : r.action); if (!r.enabled) k.classList.add("absent"); }); }
    function rien(t) { el("div", "mc-dim", L, t).style.padding = "26px 0"; }
    // Les règles qui nomment ce VLAN, par son nom ou son réseau.
    function reglesDe(z) { var v = page.zone(z), cles = v ? [v.nom, v.reseau].filter(Boolean).map(nu) : []; return (d.rules || []).filter(function (r) { return cles.some(function (k) { return [r.iface, r.src, r.dst, r.descr].some(function (x) { return nu(x).indexOf(k) >= 0; }); }); }); }
    // « Relancer le tunnel » : seulement si le script existe (shared/relance-tunnel.js). La porte du mur pose la question.
    var relance = null;
    function ligneRelance() {
      var h = page.toile.hassCourant, r = relanceTunnel(h && h.states);
      relance = cleRelance(r);
      if (!r) return;
      var l = machinesLigne(L, "", r.nom, r.encours ? "internet se coupe un instant" : r.quand ? "dernière relance " + machinesQuand(r.quand) : "internet se coupera un instant", r.encours ? "en cours" : "›", MACHINES_BLEU, function () {
        if (l.disabled) return;
        l.disabled = true;
        lancerRelance(page.toile.hassCourant, r.id).then(function () { dire("lancé"); }, function (e) { dire(/cancelled/.test(String(e && e.message)) ? "›" : "refusé"); }).then(function () { l.disabled = false; });
      });
      l.dataset.k = "relance"; l.disabled = r.encours;
      function dire(t) { l.querySelector(".mc-va").textContent = t; }
    }
    function cleRelance(r) { return r ? [r.id, r.encours, r.quand].join() : ""; }
    function dessiner() {
      if (R.hidden || !page.M) return;
      var ok = cherche(), zf = filtre && filtre.zone && page.zone(filtre.zone), ef = filtre && filtre.element && page.element(filtre.element);
      T.replaceChildren(); el("h2", "", T, filtre && filtre.paire ? nomZone(filtre.paire[0]) + " → " + nomZone(filtre.paire[1]) : ef ? ef.nom : zf ? zf.nom : onglet === "elements" ? "Réseau" : "Pare-feu");
      machinesPil(el("span", "", T), "Retour", function () { if (filtre && filtre.paire) { filtre = filtre.avant; dessiner(); } else fermer(); }, "mc-retour");
      segs.replaceChildren(); segs.hidden = !!filtre; if (!filtre) machinesSeg(segs, MACHINES_RESEAU, onglet, function (o) { onglet = o; L.scrollTop = 0; dessiner(); });
      c.hidden = !!filtre || onglet === "verifier";
      L.replaceChildren(); indexer();
      var edges = (d && d.edges) || [], ko = (d && d.blocked) || [], l;
      relance = null; if (!filtre && (onglet === "elements" || onglet === "internet") && !c.value.trim()) ligneRelance();
      if (onglet === "elements" && !filtre) {
        var par = {}; edges.forEach(function (x) { [x.a, x.b].forEach(function (i) { var e = noeud(i).e; if (e) par[e.id] = (par[e.id] || 0) + x.bytes; }); });
        l = page.M.elements.filter(function (e) { return ok(e.nom, e.adresse, e.mac, (page.zone(e.zone) || {}).nom); }).sort(function (a, b) { return (par[b.id] || 0) - (par[a.id] || 0) || a.nom.localeCompare(b.nom, "fr"); });
        l.forEach(function (e) { page.ligne(L, e, [(page.zone(e.zone) || { nom: "à ranger" }).nom, e.adresse, e.etat === "absent" && e.vu ? "dernière vue " + machinesQuand(e.vu) : ""].filter(Boolean).join(" · "), par[e.id] ? human(par[e.id]) : undefined); });
        if (!l.length) rien("Rien à ce nom.");
        return;
      }
      if (!d) { rien(panne ? "OPNsense ne répond pas." : "Lecture…"); return; }
      if (filtre) {
        var dedans = function (x) { var a = noeud(x.a), b = noeud(x.b); return filtre.paire ? a.zone === filtre.paire[0] && b.zone === filtre.paire[1] : ef ? (a.e && a.e.id === ef.id) || (b.e && b.e.id === ef.id) : (a.zone === filtre.zone || b.zone === filtre.zone) && a.zone !== b.zone; };
        var f = edges.filter(dedans), k = ko.filter(dedans), r = ef ? [] : filtre.paire ? reglesDe(filtre.paire[0]).concat(reglesDe(filtre.paire[1])).filter(function (x, i, t) { return t.indexOf(x) === i; }) : reglesDe(filtre.zone);
        el("div", "mc-et", L, "Ce qui passe"); if (f.length) flux(f); else rien("Rien vu passer à travers OPNsense.");
        el("div", "mc-et", L, "Refusé par le pare-feu"); if (k.length) refus(k); else rien("Rien de refusé au journal.");
        if (r.length) { el("div", "mc-et", L, "Règles concernées"); regles(r); }
        return;
      }
      if (onglet === "echanges") {
        var P = {}; function paire(x) { var a = noeud(x.a).zone, b = noeud(x.b).zone, i = a + "\n" + b; return P[i] || (P[i] = { a: a, b: b, bytes: 0, ko: 0, ports: {} }); }
        edges.forEach(function (x) { if (noeud(x.a).zone !== noeud(x.b).zone) { var p = paire(x); p.bytes += x.bytes; (x.ports || []).forEach(function (y) { p.ports[y] = 1; }); } }); ko.forEach(function (x) { paire(x).ko += x.count; });
        l = Object.keys(P).map(function (i) { return P[i]; }).filter(function (p) { return ok(nomZone(p.a), nomZone(p.b)); }).sort(function (a, b) { return b.bytes - a.bytes || b.ko - a.ko; });
        l.forEach(function (p) { machinesLigne(L, "", nomZone(p.a) + " → " + nomZone(p.b), [ports(Object.keys(p.ports)), p.ko ? "refusé ×" + p.ko : ""].filter(Boolean).join(" · "), p.bytes ? human(p.bytes) : "", "", function () { filtre = { paire: [p.a, p.b], avant: null }; L.scrollTop = 0; dessiner(); }); });
        if (!l.length) rien("Rien vu passer d'un réseau à l'autre.");
      } else if (onglet === "refus") {
        l = ko.filter(function (x) { return ok(noeud(x.a).nom, noeud(x.b).nom, x.a, x.b, (x.rules || [])[0]); }); if (l.length) refus(l); else rien("Rien de refusé au journal.");
      } else if (onglet === "regles") {
        l = (d.rules || []).filter(function (r2) { return ok(r2.descr, r2.src, r2.dst, r2.iface, r2.port); }); if (l.length) regles(l); else rien("Aucune règle lue.");
      } else if (onglet === "internet") {
        var tot = {}; edges.forEach(function (x) { [x.a, x.b].forEach(function (i) { if (noeud(i).zone === "internet") tot[i] = (tot[i] || 0) + x.bytes; }); });
        l = Object.keys(noeuds).filter(function (i) { return noeuds[i].zone === "internet" && ok(noeuds[i].nom); }).sort(function (a, b) { return (tot[b] || 0) - (tot[a] || 0); });
        l.forEach(function (i) { machinesLigne(L, "boussole", noeuds[i].nom, noeuds[i].n.cc ? countryName(noeuds[i].n.cc) : "", tot[i] ? human(tot[i]) : "", MACHINES_BLEU); });
        if (!l.length) rien("Personne pour l'instant.");
      } else {
        var sans = page.M.elements.filter(function (e) { return e.adresse && e.nom === e.adresse; });
        (d.notes || []).forEach(function (t) { var x = machinesLigne(L, "alerte", String(t), "", "", MACHINES_AMBRE); x.querySelector("b").style.whiteSpace = "normal"; });
        sans.forEach(function (e) { page.ligne(L, e, "sans nom", ""); });
        if (d.states) machinesLigne(L, "", d.states + " connexions suivies par OPNsense", "", "");
        if (!sans.length && !(d.notes || []).length) rien("Rien à vérifier.");
      }
    }
    function lire() {
      var n = ++tour;
      page.toile.poster(page.toile.api + "/homelab/lire", { service: "nives.net_map", data: {} }).then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); }).then(function (j) {
        if (n !== tour) return;
        var x = j.resultat; panne = !x || !!x.error && !(x.nodes || []).length; d = panne ? null : x; dessiner();
      }).catch(function () { if (n === tour) { panne = true; d = null; dessiner(); } });
    }
    function fermer() { if (R.hidden) return; tour++; R.hidden = true; filtre = null; c.value = ""; var k = boite.getRootNode().querySelector("igor-clavier"); if (k && !k.hidden) k.fermer(); }
    return {
      ouvrir: function (o, f) { page.fiche.fermer(); onglet = o; filtre = f || null; panne = false; R.hidden = false; L.scrollTop = 0; dessiner(); lire(); },
      // Un nouvel état : seule la ligne de la relance en dépend.
      valeurs: function () { var h = page.toile.hassCourant; if (!R.hidden && relance !== null && cleRelance(relanceTunnel(h && h.states)) !== relance) { var y = L.scrollTop; dessiner(); L.scrollTop = y; } },
      fermer: fermer, ouvert: function () { return !R.hidden; }, oublier: function () { fermer(); d = null; noeuds = {}; T.replaceChildren(); L.replaceChildren(); }
    };
  }
