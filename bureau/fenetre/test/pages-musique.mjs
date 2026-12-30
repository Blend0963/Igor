// La page « Musique », essayée par pages.mjs avec son faux pont. Titres, artistes et paroles INVENTÉS (croquis 239) ; les pochettes
// sont celles de la surcouche en démonstration (surcouche/demo), dessinées pour Igor.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const DEMO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "surcouche", "demo");
const TITRES = [["Station-service", "Groupe inventé", "neon", 251], ["Marée basse", "Les Phares Lointains", "vagues", 178], ["Nationale 12", "Camille Untel", "route", 187], ["Retour", "Les Peupliers", "arbres", 230], ["Pluie d'été", "Camille Untel", "pluie", 199],
  ["Kiosque", "Nour et Basile", "formes", 206], ["Un très long titre qui n'en finit pas de finir", "Orchestre des Aulnaies", "arcs", 402], ["Les phares dans la brume", "Groupe inventé", "phares", 214], ["<img src=x onerror=alert(1)>", "<b>hostile</b>", "x", 60]];
const PAROLES = ["Le jour descend sur les pylônes", "On a laissé la ville au bord", "Deux phares ouvrent la brume", "Et la route chante encore", "Garde la vitre un peu baissée", "Que la nuit monte avec nous", "Il reste un café, trois chansons", "Et la mer au bout du goût"];
const PC = "media_player.pc", SEJOUR = "media_player.sejour", CUISINE = "media_player.cuisine", image = (nom) => nom.padEnd(16, "0");
const element = (i, type = "track") => ({ uri: `library://${type}/${i}`, type, nom: TITRES[i][0], artiste: TITRES[i][1], album: "", duree: type === "track" ? TITRES[i][3] : null, image: TITRES[i][2] === "x" ? null : image(TITRES[i][2]), favori: false });

export async function musique({ ouvrir, fauxService, attendre, capture, deborde, hostile, check, autresTailles }) {
  console.log("Musique");
  const service = (preparer) => {
    const S = fauxService(), avant = S.repondre;
    S.m = { enceintes: [
      { genre: "telephone", nom: "Téléphone", lecteur: "media_player.telephone", etat: "arret", ici: false, present: true, groupe: [] }, { genre: "voiture", nom: "Autoradio", lecteur: null, etat: "indisponible", ici: false, present: false, groupe: [] },
      { genre: "maison", nom: "Séjour", lecteur: SEJOUR, etat: "arret", ici: false, present: true, volume: 30, groupe: [] }, { genre: "maison", nom: "Cuisine", lecteur: CUISINE, etat: "arret", ici: false, present: true, volume: 20, groupe: [] },
      { genre: "pc", nom: "PC", lecteur: PC, etat: "lecture", ici: true, present: true, titre: "Marée basse", artiste: "Les Phares Lointains", album: "", duree: 178, position: 92, pochette: "vagues", volume: null, groupe: [] },
    ], joue: 4, proposer: null, suite: "proposer", arret: null, paroles: true, ancien: false };
    S.file = { courant: element(1), elements: [2, 4, 0, 3, 5].map((i) => element(i)), total: 5, modifiable: true };
    if (preparer) preparer(S);
    const poc = (nom) => ({ ok: true, type: "image/jpeg", image: readFileSync(join(DEMO, nom.replace(/0+$/, "") + ".jpg")).toString("base64") });
    S.repondre = async (n, doc, texte) => {
      const d = JSON.parse(texte), c = d.commande;
      if (!c.startsWith("musique") || doc !== "musique.html") return avant(n, doc, texte);
      S.appels.push(d);
      if (S.panne && S.panne[c]) return { ok: false, erreur: S.panne[c] };
      const M = S.m, ici = M.enceintes[M.joue];
      if (c === "musique") return { ok: true, musique: structuredClone(M), son_ici: true };
      if (c === "musique_etat") return { ok: true, aleatoire: false, repetition: "off" };
      if (c === "musique_image") return poc(d.image || d.v);
      if (c === "musique_paroles") return { ok: true, paroles: { titre: ici.titre, synchro: true, lignes: PAROLES.map((texte, i) => ({ ms: 74000 + i * 8000, texte })) } };
      if (c === "musique_file") return { ok: true, file: structuredClone(S.file) };
      if (c === "musique_ranger") { const [x] = S.file.elements.splice(d.de, 1); if ("vers" in d) S.file.elements.splice(d.vers, 0, x); if (S.tete) S.file.elements.unshift(S.file.elements.splice(S.file.elements.findIndex((y) => y.uri === S.tete), 1)[0]); return S.tete ? { ok: true, encours: true } : { ok: true }; }
      if (c === "musique_deplacer") { const v = M.enceintes.findIndex((x) => x.lecteur === d.vers || x.genre === d.vers), { titre, artiste, duree, position, pochette } = ici; Object.assign(M.enceintes[v], { titre, artiste, duree, position, pochette, etat: "lecture" }); Object.assign(ici, { titre: "", artiste: "", etat: "arret" }); M.joue = v; return { ok: true }; }
      if (c === "musique_arret") { M.arret = d.annuler ? null : d.fin ? { fin: true } : { a: Date.parse("2026-12-27T21:34:00+01:00") }; return { ok: true }; }
      if (c === "musique_selections") return { ok: true, selections: [{ cle: "route", titre: "Route du soir", sous: "", n: 24 }, { cle: "matin", titre: "Dimanche matin", sous: "Doux", n: 18 }, { cle: "pluie", titre: "Pluie et vitres", sous: "", n: 21 }] };
      if (c === "musique_liste") return { ok: true, recents: !!d.recents, elements: d.type === "track" ? TITRES.map((_, i) => element(i)) : d.favori && d.type === "playlist" ? [] : TITRES.slice(0, 7).map((_, i) => element(i, d.type)) };
      if (c === "musique_contenu") return { ok: true, titre: "", elements: TITRES.slice(0, 8).map((_, i) => element(i)) };
      if (c === "musique_stations") return { ok: true, stations: [element(5, "radio")] };
      if (c === "musique_chercher") return { ok: true, trouve: { titres: [element(1)], albums: [element(1, "album")], artistes: [], playlists: [], radios: [], podcasts: [] } };
      return { ok: true };
    };
    S.dits = (c) => S.appels.filter((d) => d.commande === c);
    return S;
  };
  const S = service(), o = await ouvrir(S, "musique.html"), p = o.page, calme = async (ms) => { await attendre(p, ms || 500); await p.waitForTimeout(250); await attendre(p, 100); };
  await calme();
  const texte = (s) => p.locator(s).allInnerTexts();
  check("Musique : les sections et les enceintes du croquis", (await texte(".mu-sections .mu-s")).join("|") === "Écouter|Titres|Albums|Playlists|Radios|Podcasts|Favoris" && (await texte(".mu-ou .mu-s")).join("|") === "Téléphone|Autoradio|Séjour|Cuisine|PC", await texte(".mu-s"));
  check("Musique : ce qui joue, à sa place, avec sa pochette peinte", (await texte(".mu-dro h1")).join() === "Marée basse" && await p.locator(".mu-poc canvas.peinte").count() === 1 && /^1:3\d/.test((await texte(".mu-temps")).join()), await texte(".mu-temps"));
  check("Musique : la ligne chantée est la seule claire", (await texte(".mu-f .chantee")).join() === "Deux phares ouvrent la brume", await texte(".mu-f .ici"));
  check("Musique : un titre hostile reste un texte", await hostile(p) === 0 && (await texte(".mu-c b")).includes("<img src=x onerror=alert(1)>"));
  check("Musique : rien ne déborde", (await deborde(p)).length === 0, await deborde(p));
  await p.waitForTimeout(800); await capture(p, "musique");
  // Le pas du sondage : jamais plus d'une lecture toutes les trois secondes, et plus aucune fenêtre cachée.
  let n = S.dits("musique").length; await attendre(p, 30000); n = S.dits("musique").length - n;
  check("Musique : une lecture toutes les trois secondes au plus", n >= 5 && n <= 10, n);
  await p.evaluate(() => { Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
  await attendre(p, 100); n = S.appels.length; await attendre(p, 60000);
  check("Musique : fenêtre cachée, aucune demande", S.appels.length === n, S.appels.length - n);
  await p.evaluate(() => { Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }); await calme();
  // Les commandes.
  await p.locator(".mu-cmd .mu-lire").click(); await attendre(p, 100);
  check("Musique : mettre en pause se voit tout de suite et part à la bonne enceinte", await p.locator(".mu-cmd .mu-lire").getAttribute("aria-label") === "Lire" && S.dits("musique_agir").at(-1).geste === "pause" && S.dits("musique_agir").at(-1).lecteur === PC);
  await p.locator(".mu-f button").nth(4).click(); await attendre(p, 100);
  check("Musique : toucher une ligne y va", S.dits("musique_agir").at(-1).geste === "position" && S.dits("musique_agir").at(-1).valeur === 106, S.dits("musique_agir").at(-1));
  await calme(1200);
  // La suite : tirer une ligne, la retirer, et l'ordre réel après coup.
  await p.locator(".mu-vues [title='À suivre']").click(); await calme();
  check("Musique : la suite, avec ses poignées", (await texte(".mu-file b")).join("|") === "Nationale 12|Pluie d'été|Station-service|Retour|Kiosque" && await p.locator(".mu-poignee").count() === 5);
  await p.waitForTimeout(400); await capture(p, "musique-suite");
  const b = await p.locator(".mu-poignee").nth(3).boundingBox();
  await p.mouse.move(b.x + 10, b.y + 15); await p.mouse.down(); await p.mouse.move(b.x + 10, b.y - 40, { steps: 5 }); await p.mouse.move(b.x + 10, b.y - 89, { steps: 5 }); await p.mouse.up(); await calme();
  const r = S.dits("musique_ranger").at(-1);
  check("Musique : une ligne tirée va à sa place, dite par ses rangs", r && r.de === 3 && r.vers === 1 && r.uri === "library://track/3" && r.courant === "library://track/1" && (await texte(".mu-file b")).join("|") === "Nationale 12|Retour|Pluie d'été|Station-service|Kiosque", [r, await texte(".mu-file b")]);
  S.tete = "library://track/2";
  await p.locator(".mu-poignee").nth(1).focus(); await p.keyboard.press("ArrowUp"); await calme(); n = S.dits("musique_file").length;
  await calme(5000);
  check("Musique : l'ordre réel est relu un peu plus tard et montré", S.dits("musique_file").length > n && (await texte(".mu-file b"))[0] === "Nationale 12", await texte(".mu-file b"));
  S.tete = null; await p.locator(".mu-file [title='Retirer']").nth(4).click(); await calme();
  check("Musique : retirer un titre", !("vers" in S.dits("musique_ranger").at(-1)) && await p.locator(".mu-file b").count() === 4);
  S.panne = { musique_deplacer: "remplace" };
  await p.locator(".mu-ou .mu-s", { hasText: "Téléphone" }).click(); await calme();
  check("Musique : un geste remplacé par un plus récent n'est pas un refus", !(await p.locator("#mot.ko").isVisible()));
  S.panne = { musique_deplacer: "encours" };
  await p.locator(".mu-ou .mu-s", { hasText: "Téléphone" }).click(); await calme();
  check("Musique : Music Assistant pas encore prêt est dit", (await p.locator("#mot").innerText()) === "Music Assistant prépare encore la liste");
  S.panne = null;
  // Les enceintes : déplacer, écouter ensemble.
  await p.locator(".mu-ou .mu-s", { hasText: "Séjour" }).click(); await calme();
  check("Musique : toucher une enceinte y déplace la musique", S.dits("musique_deplacer").at(-1).vers === SEJOUR && S.dits("musique_deplacer").at(-1).de === PC && (await texte(".mu-ou .joue")).join() === "Séjour");
  await p.locator(".mu-vues [title='Enceintes']").click(); await calme();
  check("Musique : écouter ensemble, avec le décalage dit", await p.locator(".mu-enc .inter").count() === 1 && (await texte(".mu-note")).join().includes("un léger décalage est possible"));
  await p.locator(".mu-enc .inter").click(); await attendre(p, 100);
  check("Musique : le groupe part à l'enceinte qui joue", S.dits("musique_agir").at(-1).geste === "joindre" && S.dits("musique_agir").at(-1).avec === CUISINE);
  check("Musique : rien ne déborde dans les enceintes", (await deborde(p)).length === 0, await deborde(p));
  await calme(); await p.waitForTimeout(300); await capture(p, "musique-enceintes");
  await p.locator(".mu-vues [title='Arrêt programmé']").click(); await attendre(p); await p.locator(".mu-arret .b", { hasText: "30 min" }).click(); await calme();
  check("Musique : l'arrêt programmé se dit et s'annule", (await texte(".mu-grand")).join() === "Arrêt à 21:34" && S.dits("musique_arret").at(-1).minutes === 30, await texte(".mu-arret"));
  await capture(p, "musique-arret"); await p.locator(".mu-arret .b").click(); await calme();
  check("Musique : arrêt annulé", S.dits("musique_arret").at(-1).annuler === true && await p.locator(".mu-arret .b").count() === 5);
  // La bibliothèque.
  await p.locator(".mu-sections [data-s=track]").click(); await calme();
  await p.locator(".mu-pose.ligne").nth(2).hover(); await p.locator(".mu-pose.ligne").nth(2).locator("[title='Lire ensuite']").click(); await attendre(p, 100);
  check("Musique : lire ensuite", S.dits("musique_agir").at(-1).mode === "next" && S.dits("musique_agir").at(-1).uri === "library://track/2");
  await p.waitForTimeout(400); await capture(p, "musique-titres");
  await p.locator(".mu-sections [data-s=album]").click(); await calme(); await p.locator(".mu-c").first().click(); await calme();
  check("Musique : un album s'ouvre avec ses titres", (await texte(".mu-album h3")).join() === "Station-service" && await p.locator(".mu-liste .mu-lig").count() === 8);
  await p.waitForTimeout(400); await capture(p, "musique-album"); await p.keyboard.press("Escape"); await calme();
  check("Musique : Échap revient aux albums", await p.locator(".mu-c").count() === 7 && await p.locator(".mu-album").count() === 0);
  await p.locator(".mu-sections [data-s=radio]").click(); await calme(); await p.locator("[title='Ajouter aux stations']").first().click(); await calme();
  check("Musique : une radio rejoint les stations", S.dits("musique_station").at(-1).nom === "Station-service" && (await texte(".mu-bloc h3")).join("|") === "Vos stations|Radios", await texte(".mu-bloc h3"));
  await p.locator(".mu-sections [data-s=favoris]").click(); await calme();
  check("Musique : les favoris, sans bloc vide", (await p.locator(".mu-bloc:visible h3").allInnerTexts()).join("|") === "Titres|Albums");
  await p.locator(".mu-mil .cherche input").fill("maree"); await calme(700);
  check("Musique : la recherche part une fois la frappe finie", S.dits("musique_chercher").length === 1 && (await texte(".mu-bloc h3")).join("|") === "Titres|Albums");
  check("Musique : aucune requête sortie, aucune erreur, aucun refus", o.dehors.length === 0 && o.erreurs.length === 0 && S.refuses.length === 0, { d: o.dehors, e: o.erreurs, r: S.refuses });
  await o.contexte.close();

  // Un Igor plus ancien : l'essentiel marche encore, et c'est dit. Puis sans musique.
  const A = service((s) => { s.m.ancien = true; s.m.paroles = false; s.m.enceintes = s.m.enceintes.filter((x) => x.genre === "maison"); s.m.joue = null; s.panne = { musique_selections: "introuvable" }; }), a = await ouvrir(A, "musique.html");
  await attendre(a.page, 600); await a.page.waitForTimeout(300); await attendre(a.page, 200);
  check("Musique : un Igor plus ancien est dit, la bibliothèque et les enceintes de la maison restent", (await a.page.locator(".mu-annonce").innerText()) === "La musique partout demande un Igor plus récent" && await a.page.locator(".mu-c").count() === 9 && await a.page.locator(".mu-vues button:visible").count() === 1);
  await a.page.locator(".mu-ou .mu-s", { hasText: "Cuisine" }).click(); await a.page.locator(".mu-c").nth(1).click(); await attendre(a.page, 200);
  check("Musique : sans musique, l'enceinte touchée est celle de la prochaine lecture", A.dits("musique_agir").at(-1).lecteur === CUISINE && A.dits("musique_deplacer").length === 0);
  await capture(a.page, "musique-ancien"); check("Musique : aucune erreur sur un Igor plus ancien", a.erreurs.length === 0, a.erreurs); await a.contexte.close();
  await autresTailles(service(), "musique.html", "musique", async (q) => { await attendre(q, 500); await q.waitForTimeout(300); });
  const E = service(), e = await ouvrir(E, "musique.html", { width: 480, height: 800 }); await attendre(e.page, 500); await e.page.waitForTimeout(300); await e.page.locator(".mu-ouvrir").click(); await attendre(e.page, 300); await e.page.waitForTimeout(500);
  check("Musique : en fenêtre étroite, la lecture s'ouvre en grand", await e.page.locator(".mu-dro").isVisible() && (await deborde(e.page)).length === 0, await deborde(e.page)); await capture(e.page, "musique-etroit-lecture"); await e.contexte.close();
}
