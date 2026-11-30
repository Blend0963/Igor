  // The « Carte 3D » window, over the whole screen, from any card (the phone's
  // map: its « Couches » button): the same window and the same settings as
  // Réglages → Carte 3D on the head unit — one look for both screens.
  // `host`: where the window lives. Inside the map's own card: a card in
  // full screen (requestFullscreen) shows nothing but itself, and a window
  // hung on the page's body stayed invisible behind it — opened « once in
  // two », only after a back gesture had left the full screen.
  // `from`: the phone's Mapbox map (Igor Explorer) — its window then keeps
  // only what Mapbox leaves to choose, in the map's colours of the hour.
  function openMap3dWindow(hass, id, host, from) {
    var w = document.createElement("igor-settings-card");
    w.setConfig({ map3d: id, window_only: true, map3d_mapbox: !!(from && from.mapboxCfg) });
    if (from && from.mapboxCfg) { w.classList.add("mbx"); map3dTint(w, from); }
    w.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;z-index:2147482000";
    (host || document.fullscreenElement || document.body).appendChild(w);
    w.hass = hass;
    w.mapFrom = from || null;
    w.openMap3d();
    return w;
  }

  // The phone's colours of the hour (dawn, day, dusk, night) given to the window.
  // The same four palettes as the card (ha-card.mbx.lp-*), solid for a window.
  var MAP3D_PAL = {
    night: { ui: "#111a2e", ui2: "#1f2c4b", bd: "#33466d", tx: "#e3eaff", dim: "#93a3c9", acc: "#62b6ff", accTx: "#061a30" },
    dusk: { ui: "#2e1f38", ui2: "#4a3258", bd: "#6d4c72", tx: "#fbeae2", dim: "#cfaab4", acc: "#ffa35a", accTx: "#2b1404" },
    dawn: { ui: "#fff7f5", ui2: "#f7e8e6", bd: "#e2c8c6", tx: "#3b2a35", dim: "#8b6f7b", acc: "#e0697d", accTx: "#ffffff" },
    day: { ui: "#ffffff", ui2: "#eef2f7", bd: "#c8d0dc", tx: "#1d2733", dim: "#637087", acc: "#2f80ed", accTx: "#ffffff" }
  };
  function map3dTint(w, from) {
    var P = MAP3D_PAL[(from && from.mbPreset) || "night"] || MAP3D_PAL.night;
    // Through the attribute: the settings card has a `style` of its own (its CSS).
    var keep = String(w.getAttribute("style") || "").replace(/--m-[^;]+;?/g, "");
    w.setAttribute("style", keep + (keep && !/;\s*$/.test(keep) ? ";" : "") + Object.keys(P).map((k) => "--m-" + k + ":" + P[k]).join(";"));
  }
  // On Mapbox: the light follows the hour by itself, the buildings, ground,
  // colours and names are Mapbox's — none of TomTom's settings apply.
  var MAP3D_MBX = ["mb", "mf", "rn", "mv", "ro", "rw", "rc", "md", "ms", "rc2", "gl", "tr", "tf", "jm", "pi", "zm", "zp", "az", "cy", "fl", "px", "aa", "ips", "cpt"];

  // ----- The 3D map's look, set from the head unit's settings -----
  // One input_text holds it, short: « p=epure;bo=80;fw=none » — the preset,
  // then only what differs from it. The phone's map (igor-gps-card
  // `settings:`) applies it live; igor-settings-card `map3d:` edits it.
  var MAP3D_PRESETS = {
    epure: { name: "Épuré", sub: "comme la navigation TomTom", v: { b3: 1, bo: 85, fw: "none", lw: 0, wc: "style", sh: 0, rf: 0, tf: "aucun", aa: "auto", bz: 15, rw: "normale", rc: "tomtom", rc2: "cyan", md: "balise", ms: "epingle", gl: 35, tr: "pale", rl: 0, ns: "normale", poi: "igor", jm: "degrade", sf: 1, ts: 0, wd: 0, fl: 1, px: "max", ips: 45, cpt: 0 } },
    realiste: { name: "Réaliste", sub: "fenêtres, ombres, arbres", v: { tf: "tout", aa: "auto", b3: 1, bo: 100, fw: "mixed", lw: 60, wc: "variee", sh: 70, rf: 40, bz: 15, rw: "normale", rc: "tomtom", rc2: "cyan", md: "balise", ms: "epingle", gl: 35, tr: "pale", rl: 1, ns: "normale", poi: "igor", jm: "degrade", sf: 1, ts: 1, wd: 0.5, fl: 1, px: "max", ips: 60, cpt: 0 } },
    lisible: { name: "Lisible", sub: "route et noms avant tout", v: { tf: "aucun", aa: "auto", b3: 1, bo: 60, fw: "none", lw: 0, wc: "unie", sh: 0, rf: 0, bz: 15, rw: "large", rc: "tomtom", rc2: "cyan", md: "balise", ms: "epingle", gl: 50, tr: "pale", rl: 0, ns: "grande", poi: "igor", jm: "degrade", sf: 1, ts: 0, wd: 0, fl: 1, px: "max", ips: 45, cpt: 0 } },
    economie: { name: "Économie", sub: "téléphone chaud ou lent", v: { tf: "aucun", aa: "non", b3: 1, bo: 100, fw: "none", lw: 0, wc: "style", sh: 0, rf: 0, bz: 16, rw: "normale", rc: "tomtom", rc2: "cyan", md: "balise", ms: "epingle", gl: 20, tr: "cache", rl: 0, ns: "normale", poi: "igor", jm: "degrade", sf: 0, ts: 0, wd: 0, fl: 1, px: "eco", ips: 30, cpt: 0 } }
  };
  // Each setting: key, tab, label, hint, kind (seg | sw | sl), choices or range.
  var MAP3D_ROWS = [
    ["b3", "Bâtiments", "Bâtiments en 3D", "", "sw"],
    ["bo", "Bâtiments", "Opacité", "plus bas : la route se voit au travers", "sl", 30, 100, 5, "%"],
    ["fw", "Bâtiments", "Fenêtres", "", "seg", [["none", "aucune"], ["mixed", "mixtes"], ["residential", "logements"], ["office", "bureaux"], ["glass", "verre"]]],
    ["lw", "Bâtiments", "Fenêtres allumées la nuit", "", "sl", 0, 100, 10, "%"],
    ["eb", "Bâtiments", "Éclairage des bâtiments la nuit", "fenêtres et façades éclairées, comme la navigation TomTom", "seg", [[0, "non"], [1, "oui"]]],
    ["wc", "Bâtiments", "Couleur des murs", "", "seg", [["style", "du style"], ["unie", "unie"], ["variee", "variée"]]],
    ["sh", "Bâtiments", "Ombres portées", "0 : aucune", "sl", 0, 100, 10, "%"],
    ["rf", "Bâtiments", "Reflets du ciel", "", "sl", 0, 100, 10, "%"],
    ["bz", "Bâtiments", "Bâtiments dès le zoom", "plus haut : moins de calcul", "seg", [[14, "14"], [15, "15"], [16, "16"], [17, "17"]]],
    ["rw", "Route & noms", "Épaisseur", "", "seg", [["fine", "petite"], ["normale", "moyenne"], ["large", "large"]]],
    ["rc", "Route & noms", "Couleur", "", "seg", [["tomtom", "TomTom"], ["bleu", "bleu"], ["cyan", "cyan"], ["violet", "violet"], ["jaune", "jaune"]]],
    ["md", "Route & noms", "Repère d'arrivée", "nom et heure d'arrivée au-dessus", "seg", [["epingle", "épingle"], ["balise", "balise"], ["anneau", "anneau au sol"], ["damier", "damier"], ["drapeau", "drapeau"]]],
    ["ms", "Route & noms", "Repère des étapes", "numérotées, couleur « après l'étape »", "seg", [["epingle", "épingle"], ["balise", "balise"], ["anneau", "anneau au sol"], ["damier", "damier"], ["drapeau", "drapeau"]]],
    ["rc2", "Route & noms", "Couleur après l'étape", "la suite du trajet, comme Waze", "seg", [["cyan", "cyan"], ["bleu", "bleu"], ["violet", "violet"], ["gris", "gris"]]],
    ["gl", "Route & noms", "Halo lumineux", "", "sl", 0, 100, 5, "%"],
    ["mv", "Route & noms", "Apparition des manœuvres sur l'autoradio", "au dernier moment : environ 12 s avant (150-200 m en ville, 250-300 m sur route, 400-600 m sur autoroute) · plus tôt : une fois et demie · dès connue : comme avant", "seg", [["tard", "au dernier moment"], ["tot", "un peu plus tôt"], ["avant", "dès connue"]]],
    ["ro", "Route & noms", "Trajet à travers les bâtiments", "sur Mapbox · 100 : trajet et flèches par-dessus les bâtiments, jamais dans leur ombre · moins : entre les bâtiments, vus au travers à ce point · 0 : cachés derrière", "sl", 0, 100, 10, "%"],
    ["tr", "Route & noms", "Trajet déjà parcouru", "effacé sous la flèche, pâle (sa couleur estompée) ou laissé tel quel", "seg", [["cache", "effacé"], ["pale", "pâle"], ["visible", "laissé"]]],
    ["tf", "Route & noms", "Trafic sur toute la carte", "« aucun » : seulement sur votre itinéraire", "seg", [["aucun", "aucun"], ["tout", "traits TomTom"]]],
    ["jm", "Route & noms", "Bouchons", "", "seg", [["degrade", "en dégradé"], ["traits", "en traits"], ["aucun", "aucun"]]],
    ["rl", "Route & noms", "Noms cachés par les bâtiments", "comme dans la réalité", "sw"],
    ["ns", "Route & noms", "Taille des noms de rues", "", "seg", [["petite", "petite"], ["normale", "normale"], ["grande", "grande"]]],
    ["sf", "Sol & nature", "Sol texturé", "eau, herbe, champs", "sw"],
    ["ts", "Sol & nature", "Arbres des bois", "ceux du SDK de TomTom · très lourd, déconseillé sur téléphone", "sw"],
    ["te", "Sol & nature", "Relief", "collines, vallées et leur ombrage · coupé pendant le guidage (sinon les bâtiments cachent la route)", "sw"],
    ["wd", "Sol & nature", "Vent", "feuilles et eau", "seg", [[0, "calme"], [0.5, "léger"], [1, "fort"]]],
    ["mf", "Lumière", "Police de la carte", "DIN Pro : celle de Mapbox · Barlow : celle de la carte d'Igor, étroite et nette · Rubik : ronde", "seg", [["din", "Mapbox (DIN Pro)"], ["barlow", "Igor (Barlow)"], ["rubik", "Rubik"]]],
    ["rn", "Lumière", "Noms des rues", "de près : ils apparaissent en zoomant, disparaissent de loin", "seg", [["pres", "de près"], ["toujours", "toujours"]]],
    ["mb", "Lumière", "Style de la carte", "Mapbox : ses lieux, ses noms de rues, sa police · Igor Signature : les épingles d'Igor, la police Rubik · la vignette d'Igor au toucher d'un lieu, dans les deux", "seg", [["mapbox", "Mapbox"], ["igor", "Igor Signature"]]],
    ["dn", "Lumière", "Jour et nuit", "", "seg", [["auto", "selon le soleil"], ["day", "toujours jour"], ["night", "toujours nuit"]]],
    ["tn", "Lumière", "Couleurs de la carte la nuit", "toute la carte (sol, eau, parcs, routes, noms) : indigo d'Igor, bleu nuit, TomTom ou celles du style", "seg", [["indigo", "indigo"], ["bleu", "bleu nuit"], ["tomtom", "TomTom"], ["gris", "du style"]]],
    ["tj", "Lumière", "Couleurs de la carte le jour", "vives : verts francs, eau turquoise, bâtiments gris-bleu · ou celles de TomTom", "seg", [["vive", "vives"], ["tomtom", "TomTom"]]],
    ["ne", "Lumière", "Nuit quand le soleil passe sous", "en degrés au-dessus de l'horizon", "seg", [[0, "0°"], [3, "3°"], [6, "6°"], [10, "10°"]]],
    ["pi", "Caméra", "Inclinaison", "", "sl", 0, 75, 5, "°"],
    ["zm", "Caméra", "Zoom", "", "sl", 15, 18.5, 0.5, ""],
    ["zp", "Caméra", "Inclinaison selon le zoom", "en 3D de près, à plat en dézoomant, comme la carte d'un jeu", "sw"],
    ["az", "Caméra", "Zoom selon la vitesse", "dézoome sur route rapide", "sw"],
    ["cy", "Caméra", "Voiture à l'écran", "plus bas : plus de route devant", "seg", [["haut", "plus haut"], ["milieu", "au milieu"], ["bas", "plus bas"]]],
    ["fl", "Performance", "Mode fluide", "allège tout seul quand ça rame", "sw"],
    ["px", "Performance", "Netteté", "", "seg", [["eco", "économe"], ["normale", "normale"], ["max", "maximale"]]],
    ["aa", "Performance", "Lissage des bords", "coûteux sur téléphone ; inutile sur un écran très fin · au prochain affichage de la carte", "seg", [["auto", "auto"], ["oui", "oui"], ["non", "non"]]],
    ["ips", "Performance", "Images par seconde", "30 : fluide et frais ; 60 : le plus doux, chauffe plus", "seg", [[30, "30"], [45, "45"], [60, "60"]]],
    ["cpt", "Performance", "Compteur d'images", "affiche les images par seconde en coin de carte", "sw"]
  ];
  // Not in the presets (left to the dashboard until changed here).
  var MAP3D_FREE = { mv: "tard", ro: 100, mb: "mapbox", dn: "auto", ne: 3, pi: 60, zm: 17, az: 1, cy: "milieu", tn: "indigo", tj: "vive", zp: 1 };
  function map3dParse(str) {
    var out = { p: "epure", o: {} };
    String(str || "").split(";").forEach((kv) => {
      var i = kv.indexOf("="); if (i < 1) return;
      var k = kv.slice(0, i).trim(), v = kv.slice(i + 1).trim();
      if (k === "p") { if (MAP3D_PRESETS[v]) out.p = v; return; }
      out.o[k] = v !== "" && isFinite(Number(v)) ? Number(v) : v;
    });
    // Settings saved by an older version, brought to today's choices: the
    // thickness is small, medium or large; the map's traffic, TomTom's lines
    // or none; the route's place, the street trees, the hills' shading alone are no longer chosen.
    var o = out.o;
    if (o.rw != null && ["fine", "normale", "large"].indexOf(o.rw) < 0) o.rw = "normale";
    if (o.tf === "chaussee") o.tf = "tout";
    delete o.rp; delete o.xo; delete o.to; delete o.hs;
    return out;
  }
  function map3dResolve(str) { var x = map3dParse(str); return Object.assign({ p: x.p }, MAP3D_PRESETS[x.p].v, x.o); }
  function map3dEncode(p, o) {
    var base = MAP3D_PRESETS[p] ? MAP3D_PRESETS[p].v : {};
    var parts = ["p=" + p];
    Object.keys(o).forEach((k) => { if (o[k] !== undefined && o[k] !== base[k]) parts.push(k + "=" + o[k]); });
    return parts.join(";").slice(0, 255);
  }

