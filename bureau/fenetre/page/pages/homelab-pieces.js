// La page « Homelab » : son état, et les pièces que ses vues partagent. Trois choses ici :
//  - lire le modèle du cœur d'Igor. TOUT champ peut manquer : une valeur que personne ne donne vaut null, et sa place disparaît
//    de l'écran (ni zéro, ni tiret, jamais « undefined ») ;
//  - les pièces du croquis 237 (tete, corps, l, jg, b, rd, sw, puls), en nœuds : toute valeur est posée en texte ;
//  - poser() : une vue se redessine SUR PLACE. Les nœuds restent, seul ce qui a changé change : ni saut, ni clavier perdu, et les
//    échanges ne s'arrêtent pas de couler. Les gestes sont donc des propriétés (onclick…), qui passent d'un nœud à l'autre.
(function () {
  "use strict";
  var I = window.Igor, el = I.el, NS = "http://www.w3.org/2000/svg";
  var H = window.IgorHomelab = Object.assign(window.IgorHomelab || {}, { vues: {}, dom: {}, etat: { onglet: "reseau", h: null, r: null, d: null, trafic: null, matrice: null, courbes: null, choix: null, blocs: false, bloc: "echanges", serveur: null, instant: null, conteneurs: "tous", domaines: {}, occupe: {}, attente: "" } });
  var etat = H.etat, memo = { h: null, l: [] }, blocs = { h: null, d: null }, delais = {};
  H.ETATS = { on: "En marche", off: "Arrêtée", alerte: "À surveiller", absent: "Absente", inconnu: "" };
  H.ETATS_CT = { on: "En marche", off: "Arrêté", pause: "Suspendu", alerte: "À surveiller", inconnu: "" };
  H.TYPE = [["hote", "Serveur"], ["vm", "Machine virtuelle"], ["ct", "Conteneur LXC"], ["reseau", "Équipement réseau"], ["appareil", "Appareil"]];

  // ===== lire le modèle =====
  function num(v) { return typeof v === "number" && isFinite(v) ? v : null; }
  function un() { for (var i = 0; i < arguments.length; i++) if (num(arguments[i]) !== null) return arguments[i]; return null; }
  function liste(x) { return Array.isArray(x) ? x : []; }
  function parId(l, id) { return id ? H.trouver(l, function (x) { return x.id === id; }) : null; }
  function debit(d) {      // {recu, envoye}, ou un total
    if (typeof d === "number") return { recu: null, envoye: null, total: num(d) };
    var r = d ? num(d.recu) : null, e = d ? num(d.envoye) : null;
    return { recu: r, envoye: e, total: r === null && e === null ? null : (r || 0) + (e || 0) };
  }
  H.num = num; H.un = un; H.liste = liste; H.debit = debit;
  H.trouver = function (l, f) { l = liste(l); for (var i = 0; i < l.length; i++) if (f(l[i])) return l[i]; return null; };
  H.element = function (id) { return etat.h ? parId(etat.h.elements, id) : null; };
  H.zone = function (id) { return etat.h ? parId(etat.h.zones, id) : null; };
  H.docker = function (e) { return e.type === "ct" && !e.lxc; };
  H.marche = function (e) { return e.etat === "on" || e.etat === "alerte"; };
  H.nouveau = function (id) { return !!etat.h && liste(etat.h.nouveaux).indexOf(id) >= 0; };
  H.pileDe = function (c) { return c && c.pile ? H.trouver(etat.h.piles, function (p) { return p.nom === c.pile && (p.hote === c.hote || !p.hote); }) : null; };
  // Un cœur d'Igor d'avant la 0.129.0 ne détaille pas les conteneurs : la page les lit alors parmi les machines.
  H.conteneurs = function () {
    var h = etat.h;
    if (!h) return [];
    if (memo.h === h) return memo.l;
    memo.h = h;
    memo.l = Array.isArray(h.conteneurs) ? h.conteneurs.map(function (c) {
      var e = H.element(c.id), vues = liste(c.actions).map(function (a) { return a.ref; });
      return Object.assign({}, c, { depuis: un(c.depuis, e && e.depuis), actions: liste(c.actions).concat(e ? liste(e.actions).filter(function (a) { return vues.indexOf(a.ref) < 0; }) : []) });
    }) : liste(h.elements).filter(H.docker).map(function (e) {
      return { id: e.id, nom: e.nom, hote: e.hote, pile: null, etat: e.etat === "absent" ? "off" : e.etat, cpu: e.cpu, memoireMo: null, redemarrages: null, image: null, majDispo: false, depuis: e.depuis, actions: liste(e.actions) };
    });
    return memo.l;
  };
  H.conteneur = function (id) { return parId(H.conteneurs(), id); };
  H.conteneursDe = function (id) { return H.conteneurs().filter(function (c) { return c.hote === id; }); };
  // Un élément de la page par son identifiant, conteneur et routeur compris.
  H.elementDe = function (id) { return id === "opn" ? H.routeurElement() : H.conteneur(id) || H.element(id); };
  H.machines = function (hote) { return liste(etat.h.elements).filter(function (e) { return e.hote === hote && !H.docker(e); }); };
  H.aJour = function () { return H.conteneurs().filter(function (c) { return c.majDispo; }); };
  // Pourquoi un conteneur est à surveiller, quand Docker le dit.
  var RAISONS = { relances: "Redémarre sans cesse", memoire: "Mémoire épuisée", sante: "En mauvaise santé" };
  H.etatCt = function (c) { return c.etat === "alerte" ? [RAISONS[c.raison] || H.ETATS_CT.alerte, "rge"] : c.majDispo ? ["À mettre à jour", "amb"] : [H.ETATS_CT[c.etat] || "", c.etat === "on" ? "vert" : ""]; };

  // Les réseaux, avec leur débit, leurs appareils, et l'interrupteur prévu pour y couper Internet.
  H.zones = function () {
    var h = etat.h, l = h.schema ? liste(h.schema.reseaux) : [];
    return liste(h.zones).map(function (z) {
      var s = parId(l, z.id) || {}, d = debit(z.debit || s.debit), c = H.trouver(h.coupures, function (x) { return x.zone === z.id; }), a = c ? c.action : z.ref ? { ref: z.ref, actif: z.coupe === true } : null;
      return { id: z.id, nom: z.nom, numero: z.numero, distant: z.distant === true, passerelle: z.passerelle, recu: d.recu, envoye: d.envoye, total: d.total, coupure: a, coupe: a && typeof a.actif === "boolean" ? a.actif : z.coupe === true,
        appareils: un(z.appareils, s.appareils, liste(h.elements).filter(function (e) { return e.zone === z.id && !H.docker(e); }).length) };
    });
  };
  H.zoneVue = function (id) { return parId(H.zones(), id); };
  H.coupure = function (id) { var z = id && H.zoneVue(id); return z && z.coupure ? z : null; };
  // Les sorties : la fibre, la 4G, le tunnel. Leur clé est celle des blocs (« s:fibre ») tant qu'il n'y en a qu'une par genre.
  H.sorties = function () {
    var h = etat.h, i = h.schema && h.schema.internet || {}, vues = {}, l = liste(h.passerelles).length ? h.passerelles.map(function (p) {
      var genre = ["fibre", "mobile", "tunnel"].indexOf(p.genre) >= 0 ? p.genre : null, cle = genre && !vues[genre] ? genre : p.id;
      if (genre) vues[genre] = true;
      return Object.assign({ cle: "s:" + cle }, p);
    }) : ["fibre", "mobile", "tunnel"].filter(function (g) { return i[g]; }).map(function (g) { return Object.assign({}, i[g], { cle: "s:" + g, id: g, genre: g, secours: g === "mobile" && i[g].active === false }); });
    return l.map(function (p) { return Object.assign({}, p, { debit: debit(p.debit), delai: num(p.delai), perte: num(p.perte), gigue: num(p.gigue) }); });
  };
  H.routeur = function () {
    var h = etat.h, s = h.schema && h.schema.routeur || null, r = h.routeur || null;
    if (!r && !s) return null;
    r = r || {}; s = s || {};
    return Object.assign({}, r, { nom: r.nom || s.nom || "OPNsense", cpu: un(r.cpu, s.cpu), memoire: un(r.memoire, s.memoire), temperature: num(r.temperature), connexions: num(r.connexions), debit: debit(r.debit || s.debit), services: liste(r.services), refus: un(s.refus, h.bloques) });
  };
  // Le routeur, comme une machine : c'est ce que le terminal reçoit.
  H.routeurElement = function () {
    var r = etat.h && H.routeur(), z = etat.h && H.trouver(etat.h.zones, function (x) { return !!x.passerelle; });
    return r ? { id: "opn", nom: r.nom, type: "routeur", etat: "on", adresse: r.adresse || (z ? z.passerelle : "") } : null;
  };
  H.adguard = function () {
    var a = etat.h && etat.h.adguard || null, s = etat.d && etat.d.resume || null, g = etat.h && etat.h.dnsReglages || null;
    if (!a && !g && !(s && s.total)) return null;
    a = a || {};
    var q = un(a.requetes, s && s.total), n = un(a.bloquees, s && s.bloquees), p = q !== null && n !== null ? (q ? 100 * n / q : null) : num(a.part);
    var jusqua = g && g.pause ? num(g.pause.jusqua) : null;
    return { requetes: q, bloquees: n, part: p, protection: g && g.protection ? g.protection.actif !== false : a.protection !== false, reglages: g, delai: num(a.delai), regles: num(a.regles), jusqua: jusqua !== null && jusqua > Date.now() ? jusqua : null };
  };
  // Les serveurs, celui qui porte le plus de machines d'abord ; celui qu'on regarde dans « Machines ».
  H.serveurs = function () {
    return liste(etat.h.elements).filter(function (e) { return e.type === "hote"; }).map(function (e) {
      var s = parId(etat.h.serveurs, e.id) || {};
      return Object.assign({}, e, { nom: e.nom || s.nom, cpu: un(s.cpu, e.cpu), memoire: un(s.memoire, e.memoire), memoireTotale: un(s.memoireTotale, e.memoireTotale), disque: un(s.disque, e.disque), depuis: un(s.depuis, e.depuis), porte: H.machines(e.id).length });
    }).sort(function (a, b) { return b.porte - a.porte; });
  };
  H.serveur = function () { var l = H.serveurs(); return parId(l, etat.serveur) || l[0] || null; };
  // Les machines dont le serveur n'est pas connu, et ce que Proxmox n'attribue à aucun : elles ont leur groupe, « Serveur inconnu ».
  H.INCONNU = "?";
  H.sansServeur = function () { var l = H.serveurs(); return l.length ? liste(etat.h.elements).filter(function (e) { return (e.type === "vm" || (e.type === "ct" && e.lxc)) && !parId(l, e.hote); }) : []; };
  H.serveurDe = function (id) { var e = H.element(id); if (e) etat.serveur = parId(H.sansServeur(), id) ? H.INCONNU : e.type === "hote" ? e.id : e.hote || etat.serveur; };
  H.proxmoxInconnu = function () { var l = H.serveurs(); return l.length > 1 ? H.trouver(etat.h.proxmox, function (x) { return !parId(l, x.hote); }) : null; };
  H.proxmox = function (s) { return s && H.trouver(etat.h.proxmox, function (x) { return x.hote === s.id; }) || (H.serveurs().length < 2 && H.trouver(etat.h.proxmox, function (x) { return !x.hote; })) || null; };
  H.sauvegardeDe = function (p) { var x = p && p.sauvegarde || null; return x && (num(x.quand) !== null || typeof x.ok === "boolean") ? x : null; };
  H.sauvegarde = function (s) { return H.sauvegardeDe(H.proxmox(s)); };

  // Le réseau tel que le module des blocs le lit (homelab-blocs.js) : une valeur inconnue y est absente, pas nulle.
  function plein(x) { var r = {}; Object.keys(x).forEach(function (k) { if (x[k] !== null && x[k] !== "") r[k] = x[k]; }); return r; }
  H.donnees = function () {
    if (blocs.h !== etat.h) blocs = { h: etat.h, d: { schema: etat.h.schema, zones: liste(etat.h.zones).map(plein), elements: liste(etat.h.elements).map(plein) } };
    return blocs.d;
  };

  // Les courbes : celles du cœur, sinon les délais lus depuis l'ouverture de la page. Aucun point n'est inventé.
  H.courbe = function (id) { var c = etat.courbes && etat.courbes.courbes, l = c && Object.prototype.hasOwnProperty.call(c, id) ? liste(c[id]) : []; return l.filter(function (p) { return p && num(p.v) !== null; }); };
  H.releverDelais = function () { H.sorties().forEach(function (s) { if (s.delai === null) return; var l = delais[s.cle] = delais[s.cle] || []; l.push({ t: Date.now(), v: s.delai }); if (l.length > 40) l.shift(); }); };
  H.delais = function (s) { var c = etat.courbes && etat.courbes.passerelles, x = c && Object.prototype.hasOwnProperty.call(c, s.id) ? c[s.id] : null, l = x ? liste(x.delai) : []; return l.length > 1 ? l : delais[s.cle] || []; };

  // ===== dire une valeur =====
  function fr(n, d) { return n.toLocaleString("fr-FR", { maximumFractionDigits: d === undefined ? 1 : d }); }
  H.fr = fr;
  H.pct = function (v) { return num(v) === null ? "" : fr(v, 0) + " %"; };
  H.deb = function (v) { return num(v) === null ? "" : v < 0.05 ? "0" : fr(v, v < 9.95 ? 1 : 0); };
  H.mbits = function (v) { return num(v) === null ? "" : v >= 999.5 ? fr(v / 1000, 1) + " Gbit/s" : H.deb(v) + " Mbit/s"; };
  function unite(n) { var u = ["o", "Ko", "Mo", "Go", "To"], i = 0; while (n >= 999.5 && i < 4) { n /= 1000; i++; } return [fr(n, i > 3 || (i && n < 9.95) ? 1 : 0), u[i]]; }
  H.octets = function (n) { return num(n) === null ? "" : unite(n).join(" "); };
  // Une mémoire se vend en puissances de deux : 12 Go, pas 12,9.
  H.memoire = function (n) { if (num(n) === null) return ""; var g = n / 1073741824; return g < 0.95 ? fr(n / 1048576, 0) + " Mo" : fr(g, g < 9.95 && Math.abs(g - Math.round(g)) > 0.06 ? 1 : 0) + " Go"; };
  H.partage = function (l) { var u = l.map(function (n) { return unite(n); }), seule = u.every(function (x) { return x[1] === u[0][1]; }); return u.map(function (x, i) { return seule && i < u.length - 1 ? x[0] : x.join(" "); }); };
  H.pluriel = function (n, mot) { return fr(n, 0) + " " + mot.split(" ").map(function (m) { return m + (n > 1 ? "s" : ""); }).join(" "); };
  H.heure = function (ms) { var d = new Date(ms); return d.getHours() + " h " + I.deux(d.getMinutes()); };
  // Une date (ms depuis 1970) ou une durée (ms) : « 41 jours ».
  H.duree = function (v) {
    if (num(v) === null) return "";
    var s = (v > 1e11 ? Date.now() - v : v) / 1000;
    if (!(s >= 0)) return "";
    return s < 60 ? Math.round(s) + " s" : s < 3600 ? Math.round(s / 60) + " min" : s < 172800 ? Math.round(s / 3600) + " h" : H.pluriel(Math.round(s / 86400), "jour");
  };
  H.ilYA = function (v) { var t = H.duree(v); return t ? "il y a " + t : ""; };
  H.nuit = function (ms) {      // « Cette nuit », « Hier », « Mardi »
    var d = new Date(ms), a = new Date(), n = Math.round((new Date(a).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86400000);
    return n === 0 ? (d.getHours() < 8 ? "Cette nuit" : "Aujourd'hui") : n === 1 ? (d.getHours() >= 21 ? "Cette nuit" : "Hier") : n > 1 && n < 7 ? I.JOURS[d.getDay()] : d.getDate() + " " + I.MOIS[d.getMonth()].toLowerCase();
  };
  H.valeur = function (t) { return /^\d{4}-\d\d-\d\dT/.test(t) ? I.quand(Date.parse(t)) : String(t); };
  H.net = function (t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); };
  H.contient = function (q, textes) { return !q || H.net(textes.join(" ")).indexOf(H.net(q)) >= 0; };

  // ===== les pièces du croquis =====
  var TRACES = { loupe: "M11 4.500a6.500 6.500 0 1 0 0 13a6.500 6.500 0 0 0 0-13zM16 16l4 4", croix: "M6 6l12 12M18 6L6 18", texte: "M6 3.500h8l4 4v13H6zM9 12h6M9 16h6", relance: "M18.500 9A7 7 0 1 0 19 13M19 5v4.500h-4.500", crayon: "M5 19l1-4L16 5l3 3L9 18z",
    blocs: "M12 3.500l7.500 4.200v8.600L12 20.500l-7.500-4.200V7.700zM4.500 7.700L12 12l7.500-4.300M12 12v8.500", echanges: "M4 7.500h5c4 0 3 9 7 9h4M4 16.500h5c1.500 0 2.300-1.200 2.900-2.700M13.500 10c.6-1.500 1.300-2.500 2.500-2.500h4M17.500 5l2.500 2.500L17.500 10M17.500 14l2.500 2.500-2.500 2.500",
    engrenage: "M9.200 12a2.800 2.800 0 1 0 5.600 0a2.800 2.800 0 1 0-5.600 0zM10.300 3.500h3.400l.5 2.400 1.700 1 2.300-.8 1.700 2.900-1.800 1.600v2l1.800 1.600-1.700 2.900-2.300-.8-1.700 1-.5 2.400h-3.400l-.5-2.400-1.700-1-2.300.8-1.700-2.900 1.800-1.600v-2L4.100 9l1.700-2.900 2.300.8 1.700-1z" };
  function svg(nom, attributs, enfants) { var n = document.createElementNS(NS, nom); Object.keys(attributs || {}).forEach(function (k) { n.setAttribute(k, attributs[k]); }); (enfants || []).forEach(function (x) { if (x) n.appendChild(x); }); return n; }
  H.svg = svg;
  H.ic = function (nom) { return svg("svg", { viewBox: "0 0 24 24", "class": "ic", "aria-hidden": "true" }, [svg("path", { d: TRACES[nom] || TRACES.texte })]); };
  function clic(n, action) { if (n.tagName === "BUTTON") n.type = "button"; if (action) n.onclick = function (ev) { action(ev, n); }; return n; }
  H.clic = clic;
  // Une clé retrouve un nœud d'un dessin à l'autre.
  H.cle = function (n, cle) { n.dataset.cle = cle; return n; };
  // Un bouton : texte, geste, classe (« cl2 » : clair ; « pt » : petit), clé de son envoi (éteint pendant qu'il part).
  H.b = function (texte, action, classe, cle) { var b = clic(el("button", "b" + (classe ? " " + classe : ""), texte), action); if (cle) { H.cle(b, cle); b.disabled = !!etat.occupe[cle]; } return b; };
  H.rd = function (icone, titre, action, on) { var b = clic(el("button", "ro" + (on ? " on" : ""), null, [H.ic(icone)]), action); b.dataset.t = titre; b.setAttribute("aria-label", titre); return H.cle(b, "r:" + titre); };
  // Une ligne : nom, précision, valeur (texte ou nœud), ton (vert, amb, rge), geste.
  H.l = function (nom, sous, valeur, ton, action) {
    var v = valeur && typeof valeur === "object" ? valeur : el("span", "v" + (ton ? " " + ton : ""), valeur === null || valeur === undefined ? "" : valeur);
    var n = clic(el(action ? "button" : "div", "l", null, [el("div", null, null, [el("b", null, nom), sous ? (typeof sous === "object" ? sous : el("small", null, sous)) : null]), v]), action);
    if (action) H.cle(n, "l:" + nom);
    return n;
  };
  H.long = function (nom, sous, valeur, ton) { var n = H.l(nom, sous, valeur, ton); n.classList.add("long"); return n; };
  H.st = function (texte) { return el("p", "st", texte); };
  H.barre = function (v) { var i = el("i"); i.style.width = Math.max(0, Math.min(100, v)) + "%"; return i; };
  H.jg = function (nom, v, couleur) { if (num(v) === null) return null; var j = el("div", "jg", null, [el("span", null, nom), el("u", null, null, [H.barre(v)]), el("em", null, H.pct(v))]); if (couleur) j.style.setProperty("--c", "var(--" + couleur + ")"); return j; };
  H.sw = function (nom, valeur, action, cle) {
    var b = clic(el("button", "sw"), function () { action(!valeur); });
    b.setAttribute("role", "switch"); b.setAttribute("aria-checked", valeur ? "true" : "false"); b.setAttribute("aria-label", nom);
    H.cle(b, cle || "s:" + nom); b.disabled = !!etat.occupe[cle];
    return el("div", "l", null, [el("div", null, null, [el("b", null, nom)]), b]);
  };
  // Une ligne brisée dans L × haut ; `maxi` : la valeur du haut. Un relevé manquant laisse un trou.
  H.trait = function (points, L, haut, maxi) {
    var a = points[0].t, d = points[points.length - 1].t - a || 1, pas = points.slice(1).map(function (p, i) { return p.t - points[i].t; }).sort(function (u, v) { return u - v; }), trou = 3 * (pas[Math.floor(pas.length / 2)] || d);
    return points.map(function (p, i) { return (i && p.t - points[i - 1].t <= trou ? "L" : "M") + ((p.t - a) / d * L).toFixed(1) + " " + (haut - Math.min(1, Math.max(0, p.v / maxi)) * haut).toFixed(1); }).join("");
  };
  // La petite courbe des délais ; sa place reste, vide, tant qu'il n'y a pas deux mesures.
  H.puls = function (points) {
    var s = svg("svg", { viewBox: "0 0 160 26", preserveAspectRatio: "none", "class": "puls", "aria-hidden": "true" });
    if (!points || points.length < 2) return s;
    // Un délai régulier reste une ligne basse ; ce qui saute monte.
    var v = points.map(function (p) { return p.v; }), echelle = Math.max(Math.max.apply(null, v) * 1.18, Math.min.apply(null, v) * 4) || 1;
    s.appendChild(svg("path", { d: H.trait(points, 160, 24, echelle), fill: "none", stroke: "#a9a298", "stroke-width": "1.5", "vector-effect": "non-scaling-stroke" }));
    return s;
  };
  H.legende = function (l) { return el("div", "lg", null, l.map(function (x) { var i = el("i"); i.style.setProperty("--c", "var(--" + x[0] + ")"); return el("span", null, null, [i, document.createTextNode(x[1] + (x[2] ? " " : "")), x[2] ? el("b", null, x[2]) : null, x[3] ? document.createTextNode(" " + x[3]) : null]); })); };
  H.tt = function (titre, droite) { return el("div", "tt", null, [el("h3", null, titre)].concat(droite || [])); };
  H.carte = function (classe, enfants) { return el("div", "carte" + (classe ? " " + classe : ""), null, enfants); };
  H.gst = function (l) { l = liste(l).filter(Boolean); return l.length ? el("div", "gst", null, l) : null; };
  // La tête d'une fiche : son titre, une ligne dessous, la croix si quelque chose est choisi.
  H.tete = function (titre, sous, outils) {
    var x = etat.choix ? clic(el("button", "x", null, [H.ic("croix")]), function () { H.fermerFiche(); }) : null;
    if (x) { x.setAttribute("aria-label", "Fermer"); H.cle(x, "croix"); }
    return [H.tt(titre, liste(outils).concat(x ? [x] : [])), sous ? el("p", "sous", sous) : null];
  };
  H.corps = function (enfants, gestes) { return [H.cle(el("div", "def", null, liste(enfants)), "def:" + (etat.choix || etat.onglet)), H.gst(gestes)]; };
  H.segments = function (choix, valeur, action, classe) {
    return el("div", "seg" + (classe ? " " + classe : ""), null, choix.map(function (c) { var b = clic(el("button", c[0] === valeur ? "on" : "", c[1]), function () { action(c[0]); }); b.setAttribute("aria-pressed", c[0] === valeur ? "true" : "false"); return H.cle(b, "o:" + c[0]); }));
  };

  // ===== redessiner sur place =====
  var GESTES = ["onclick", "onfocus", "onblur"];
  function meme(a, b) { return a.nodeType === b.nodeType && a.nodeName === b.nodeName && (a.nodeType !== 1 || (a.dataset && a.dataset.cle) === (b.dataset && b.dataset.cle)) && a.id === b.id; }
  function accorder(v, n) {
    if (v.nodeType !== 1) { if (v.nodeValue !== n.nodeValue) v.nodeValue = n.nodeValue; return; }
    if (v.dataset && v.dataset.tenu !== undefined) return;      // ce nœud vit sa vie (les blocs)
    Array.prototype.slice.call(v.attributes).forEach(function (a) { if (a.name !== "style" && !n.hasAttribute(a.name)) v.removeAttribute(a.name); });
    Array.prototype.forEach.call(n.attributes, function (a) { if (a.name !== "style" && v.getAttribute(a.name) !== a.value) v.setAttribute(a.name, a.value); });
    if (v.style && v.style.cssText !== n.style.cssText) v.style.cssText = n.style.cssText;
    GESTES.forEach(function (g) { if (v[g] !== n[g]) v[g] = n[g]; });
    H.poser(v, Array.prototype.slice.call(n.childNodes));
  }
  H.poser = function (boite, neufs) {
    var ici = boite.firstChild;
    liste(neufs).forEach(function (n) {
      if (!n) return;
      var v = ici, cle = n.dataset && n.dataset.cle;
      if (cle) { while (v && !meme(v, n)) v = v.nextSibling; }      // une ligne déplacée garde son nœud
      if (v && meme(v, n)) { if (v !== ici) boite.insertBefore(v, ici); else ici = ici.nextSibling; accorder(v, n); return; }
      boite.insertBefore(n, ici);
      if (ici && !(ici.dataset && ici.dataset.cle) && ici.nodeName === n.nodeName) { var vieux = ici; ici = ici.nextSibling; boite.removeChild(vieux); }
    });
    while (ici) { var suite = ici.nextSibling; boite.removeChild(ici); ici = suite; }
  };
  // Ce qui défile s'efface dans son bord, seulement du côté où il y a une suite.
  function bord(d) { d.classList.toggle("haut", d.scrollTop > 3); d.classList.toggle("bas", d.scrollTop + d.clientHeight < d.scrollHeight - 3); }
  H.bords = function () { document.querySelectorAll("#fiche .def, .corps .lst, .corps .mw, .cl.ga, #q .lst").forEach(function (d) { if (!d.bordSuivi) { d.bordSuivi = true; d.addEventListener("scroll", function () { bord(d); }, { passive: true }); } bord(d); }); };

  // ===== les commandes : une référence opaque ; ce qui coupe est confirmé par le service, dans sa propre fenêtre =====
  H.envoyer = function (commande, args, cle, dit) {
    if (etat.occupe[cle]) return Promise.resolve({ ok: false });
    etat.occupe[cle] = true; H.dessiner();
    return I.demander(commande, args).then(function (r) {
      delete etat.occupe[cle];
      if (r.ok) { I.dire(typeof dit === "function" ? dit(r) : dit || "Commande envoyée", "bon"); setTimeout(H.charger, 1500); } else I.erreur(r);
      H.dessiner();
      return r;
    });
  };
  H.agir = function (a, sens) { return H.envoyer("homelab_agir", { ref: a.ref, sens: sens }, a.ref, a.nom + " : commande envoyée"); };
  H.bascule = function (nom, a) { return H.sw(nom, a.actif === true, function (v) { H.agir({ ref: a.ref, nom: nom }, v ? "on" : "off"); }, a.ref); };
  H.boutonAction = function (a, classe) { return H.b(a.nom, function () { H.agir(a); }, classe, a.ref); };
  // « Couper Internet » : l'interrupteur du pare-feu prévu pour ce réseau. Allumé, Internet y est coupé.
  H.boutonCoupure = function (z, nom) {
    var c = z.coupe, ref = z.coupure.ref;
    return H.b((c ? "Rétablir Internet" : "Couper Internet") + (nom ? " pour " + nom : ""), function () { H.envoyer("homelab_agir", { ref: ref, sens: c ? "off" : "on" }, ref, c ? "Internet rétabli" : "Internet coupé"); }, "", ref);
  };
  H.boutonActiver = function (e) { return H.b(e.dormantes > 1 ? "Activer " + e.dormantes + " commandes" : "Activer une commande", function () { H.envoyer("homelab_activer", { id: e.id }, "a" + e.id, "Commandes activées dans Home Assistant"); }, "", "a" + e.id); };
  H.enregistrer = function (ids, cle) { return H.envoyer("homelab_enregistrer", { ids: ids }, cle, function () { var e = H.element(ids[0]); return ids.length > 1 ? "Ajouts enregistrés" : (e ? e.nom + " : enregistré" : "Enregistré"); }); };
  H.maj = function (ids, cle) {
    return H.envoyer("homelab_maj", { ids: ids.slice(0, 60) }, cle, function (r) {
      var faits = r.faites ? (r.faites > 1 ? r.faites + " mises à jour lancées" : "Mise à jour lancée") : "Aucune mise à jour lancée";
      return faits + (liste(r.instantanes).length ? ". Instantané créé : " + r.instantanes.join(", ") : "") + (liste(r.nonVerifies).length ? ". Instantané demandé, non vérifié : " + r.nonVerifies.join(", ") : "") + (liste(r.refusees).length ? ". Mise à jour refusée : " + r.refusees.join(", ") : "");
    }).then(function (r) { if (r.erreur === "trop_de_demandes") I.dire("Mise à jour déjà en cours, ou trop de demandes à la suite", "ko"); return r; });
  };

  // ===== le terminal, tenu par homelab-terminal.js =====
  H.aTerminal = function (e) { return !!H.term && !!e && e.type !== "appareil" && !H.docker(e); };
  H.boutonTerminal = function (e, classe, cle) { return H.aTerminal(e) ? H.b("Terminal", function () { H.term.ouvrirPour(e); }, classe === undefined ? "cl2" : classe, "t:" + (cle || "") + e.id) : null; };
  H.aider = function (sujet, classe) { return H.term && H.term.aider ? H.b("Demander à Igor", function () { H.term.aider(sujet); }, classe === undefined ? "cl2" : classe, "ig:" + (sujet.id || sujet.titre || "")) : null; };
  // La page web d'une machine : son adresse et son port viennent de la liste des machines, la page n'en donne que le nom.
  H.boutonWeb = function (e, nom, port) {
    var m = e && H.poste && H.poste.machineDe ? H.poste.machineDe(e) : null, cle = "w:" + nom;
    if (!m || !(port || (m.web && m.web.port))) return null;
    return H.b("Ouvrir " + nom, function () { H.poste.appel("web", port ? { nom: m.nom, port: port } : { nom: m.nom }).then(function (r) { if (r.ok) I.dire(nom + " s'ouvre dans le navigateur", "bon"); else I.dire(H.poste.phrase(r.erreur), "ko"); }); }, "cl2", cle);
  };

  H.choisir = function (id) { etat.choix = id && etat.choix === id ? null : id || null; H.dessiner(); };
  H.fermerFiche = function () { etat.choix = null; H.dessiner(); };
  // Montrer un élément là où il se lit : son onglet, puis sa fiche.
  H.montrer = function (onglet, id) { if (onglet === "machines" && id) H.serveurDe(id); etat.choix = id || null; H.ouvrir(onglet, true); };
})();
