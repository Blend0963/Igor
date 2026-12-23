  // ===== la page Machines (croquis 197) : le modèle devient un dessin =====
  // Pur : du modèle (GET /homelab/machines, site/mur/machines-modele.ts) aux boîtes de la maquette (toile-maquette.js),
  // aux noms à poser et aux endroits à toucher. Rien n'est écrit en dur : ajouter un VLAN ou une machine ne demande rien
  // d'autre. Un VLAN ou un serveur est un plateau relié au pare-feu ; un bloc est une machine, d'autant plus haut qu'elle
  // travaille ; les petits cubes posés dessus sont ses conteneurs ; gris, c'est éteint, absent ou inconnu.
  var MACHINES_VERT = "127,199,154", MACHINES_AMBRE = "226,169,74", MACHINES_BLEU = "108,182,230", MACHINES_GRIS = "162,156,146";
  var MACHINES_CADRE = [198, 172, 1047, 1570], MACHINES_MX = 622;
  var MACHINES_TYPES = { vm: ["Machine virtuelle", "serveur"], ct: ["Conteneur", "couches"], hote: ["Serveur", "serveur"], reseau: ["Matériel réseau", "boussole"], appareil: ["Appareil", "maison"] };
  function machinesType(e) { return e.lxc && e.type === "vm" ? "Conteneur Proxmox" : MACHINES_TYPES[e.type][0]; }
  function machinesVit(e) { return e.etat === "on" || e.etat === "alerte"; }
  function machinesCouleur(e) { return e.etat === "alerte" ? MACHINES_AMBRE : e.etat === "on" ? MACHINES_VERT : MACHINES_GRIS; }
  function machinesBloc(e) { return e.type === "vm" || e.type === "hote"; }
  // L'état en un mot ; rien quand on ne sait pas.
  function machinesEtat(e) {
    var m = machinesBloc(e) || e.type === "ct";
    if (e.etat === "inconnu") return "";
    if (e.etat === "absent") return m ? "disparue" : "absent";
    if (e.etat === "off") return m ? "arrêtée" : "absent";
    if (machinesBloc(e) && e.cpu !== undefined) return Math.round(e.cpu) + " %";
    return m ? "en marche" : "présent";
  }
  // Ce qui est posé, et sur quoi : par identifiant (deux machines peuvent porter le même nom).
  function machinesIndex(modele) { var i = {}; modele.elements.forEach(function (e) { i[e.id] = e; }); return i; }
  function machinesHoteFinal(e, index) { var x = e; for (var i = 0; i < 6 && x.hote && index[x.hote]; i++) x = index[x.hote]; return x; }
  // Les plateaux : un par VLAN, ou un par serveur puis le réseau, les appareils et les sites distants.
  function machinesGroupes(modele, mode) {
    var poses = modele.elements.filter(function (e) { return e.zone; }), index = machinesIndex(modele);
    if (mode !== "hote") return modele.zones.map(function (z) { return { id: z.id, nom: z.nom, zone: z, e: poses.filter(function (e) { return e.zone === z.id; }) }; });
    var loin = {}, g = [], hotes = {};
    modele.zones.forEach(function (z) { if (z.distant) loin[z.id] = z; });
    var ici = poses.filter(function (e) { return !loin[e.zone]; });
    ici.forEach(function (e) { var h = machinesHoteFinal(e, index); if (h !== e) (hotes[h.id] = hotes[h.id] || []).push(e); });
    Object.keys(hotes).sort(function (a, b) { return hotes[b].length - hotes[a].length || (index[a].nom < index[b].nom ? -1 : 1); }).forEach(function (h) { g.push({ id: "h:" + h, nom: "Serveur " + index[h].nom, hote: index[h], e: hotes[h] }); });
    var seules = ici.filter(function (e) { return (machinesBloc(e) || e.type === "ct") && machinesHoteFinal(e, index) === e && !hotes[e.id]; });
    if (seules.length) g.push({ id: "h:-seules", nom: "Sans serveur connu", e: seules });
    g.push({ id: "h:-reseau", nom: "Le réseau", e: ici.filter(function (e) { return e.type === "reseau"; }) }, { id: "h:-appareils", nom: "Appareils", e: ici.filter(function (e) { return e.type === "appareil"; }) });
    Object.keys(loin).forEach(function (z) { g.push({ id: "h:" + z, nom: loin[z].nom, zone: loin[z], e: poses.filter(function (e) { return e.zone === z; }) }); });
    return g;
  }
  // Les éléments qui ont leur propre place : tous, sauf un conteneur dont la machine est sur le même plateau.
  function machinesSocles(e) { return e.filter(function (x) { return !(x.type === "ct" && x.hote && e.some(function (y) { return y.id === x.hote; })); }); }
  // Le dessin : { boites, places: [{e | groupe, r, haut}], noms: [{x, y, z, dy, c, nom, dit, m, petit, groupe, e, feu}] }.
  //   o : { mode, vue (l'id d'un plateau où l'on est entré), choisi (l'id d'un élément) }
  function machinesDisposer(modele, o) {
    var M = [], places = [], noms = [], G = machinesGroupes(modele, o.mode), MX = MACHINES_MX, X0 = 214, X1 = 1031, Y1 = 1554;
    function alerte(e) { return e.some(function (x) { return x.etat === "alerte"; }); }
    function blocs(e, r, gros) {
      var l = machinesSocles(e), w = r[2] - r[0], h = r[3] - r[1] - (gros ? 0 : 50), c = 1, s = 0, u = 0;
      if (!l.length) return;
      for (var k = 1; k <= l.length; k++) { var t = Math.min(w / k, h / Math.ceil(l.length / k)); if (t > s) { s = t; c = k; } }
      s = Math.min(s, gros ? 330 : G.length < 6 ? 190 : 112);
      var nl = Math.ceil(l.length / c);
      l.forEach(function (x, i) {
        var li = Math.floor(i / c), nb = li === nl - 1 ? l.length - li * c : c, m = machinesBloc(x), vit = machinesVit(x), cpu = vit && x.cpu !== undefined ? Math.min(1, x.cpu / 100) : 0;
        var px = (r[0] + r[2]) / 2 + (i % c - (nb - 1) / 2) * Math.min(s * 1.25, w / c), py = r[1] + h / 2 + (li - (nl - 1) / 2) * Math.min(s * 1.2, h / nl);
        var d = s * (m ? .33 : .25), b = 15, haut = b + (m ? (gros ? 60 : 34) + cpu * (gros ? 230 : 130) : gros ? 44 : 24), g = x.etat === "alerte" ? 7 : 6;
        M.push([px - d, py - d, px + d, py + d, b, haut, vit ? (o.choisi === x.id ? 1.7 : 1.25) : o.choisi === x.id ? 1.1 : .7]);
        if (vit && m) { var z = b + (haut - b) * .62; M.push([px - d - 1.5, py - d - 1.5, px + d + 1.5, py + d + 1.5, z, z + (gros ? 6 : 4), 1, g]); }
        else if (vit) M.push([px - d * .3, py - d * .3, px + d * .3, py + d * .3, haut, haut + 2, 1, g]);
        var ct = e.filter(function (y) { return y.type === "ct" && y.hote === x.id; }), q = Math.ceil(Math.sqrt(ct.length)); u = 2 * d / (q || 1);
        ct.forEach(function (y, j) { var cx = px - d + u * (j % q + .5), cy = py - d + u * (Math.floor(j / q) + .5); M.push([cx - u * .3, cy - u * .3, cx + u * .3, cy + u * .3, haut, haut + u * .5, machinesVit(y) ? 1.55 : .75]); });
        places.push({ e: x, r: [px - d, py - d, px + d, py + d], haut: haut });
        if (gros) noms.push({ x: px, y: py, z: haut + (ct.length ? u * .5 : 0), dy: -58, c: machinesCouleur(x), m: true, nom: x.nom, dit: machinesEtat(x), e: x });
      });
    }
    var ici = o.vue && G.filter(function (x) { return x.id === o.vue; })[0];
    if (ici) {
      M.push([240, 330, 1005, 1412, 0, 14, 1.05], [MX - 4, 190, MX + 4, 330, 4, 9, 1, alerte(ici.e) ? 7 : 6]);
      blocs(ici.e, [270, 380, 975, 1370], true);
      if (noms.length > 9) noms.forEach(function (n) { n.dit = ""; n.petit = true; });
      return { boites: M, places: places, noms: noms, groupes: G };
    }
    // Le pare-feu en tête, l'épine lumineuse, une branche par plateau ; deux colonnes équilibrées, la place suit le contenu.
    M.push([MX - 105, 190, MX + 105, 300, 0, 74, 1.35], [MX - 107, 188, MX + 107, 302, 44, 49, 1, 6]);
    noms.push({ x: MX, y: 245, z: 74, dy: -46, c: modele.sources.reseau === "ok" ? MACHINES_BLEU : MACHINES_GRIS, nom: "OPNsense", dit: modele.sources.reseau === "ok" ? "Internet" : "", feu: true });
    var col = [[], []], s = [0, 0], bout = 300, E0 = G.length > 16 ? 14 : 22;
    function poids(x) { return Math.min(5, 1.1 + Math.ceil(Math.max(1, machinesSocles(x.e).length) / 3) * .8); }
    G.forEach(function (x) { var k = s[0] <= s[1] ? 0 : 1; col[k].push(x); s[k] += poids(x); });
    col.forEach(function (l, k) {
      var h = Y1 - 340 - E0 * (l.length - 1), y = 340;
      l.forEach(function (x) {
        var p = Math.min(h * poids(x) / s[k], G.length > 6 ? 330 : 1000), r = k ? [MX + 42, y, X1, y + p] : [X0, y, MX - 42, y + p], a = alerte(x.e) ? 7 : 6, m = y + p / 2;
        y += p + E0; bout = Math.max(bout, m);
        M.push([r[0], r[1], r[2], r[3], 0, 14, x.e.length ? 1.05 : .72]);
        if (x.e.length) M.push(k ? [MX, m - 3, r[0], m + 3, 3, 8, 1, a] : [r[2], m - 3, MX, m + 3, 3, 8, 1, a]);
        places.push({ groupe: x, r: r, haut: 14 });
        blocs(x.e, [r[0] + 14, r[1] + 12, r[2] - 14, r[3] - 4], false);
        noms.push({ x: (r[0] + r[2]) / 2, y: r[3] - 26, z: 16, dy: 0, c: alerte(x.e) ? MACHINES_AMBRE : x.e.some(machinesVit) ? MACHINES_VERT : MACHINES_GRIS, nom: x.nom, dit: x.e.length ? String(x.e.length) : "vide", groupe: x.id });
      });
    });
    M.push([MX - 4, 300, MX + 4, bout, 3, 8, 1, 6]);
    return { boites: M, places: places, noms: noms, groupes: G };
  }
