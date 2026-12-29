// La page « Homelab », essayée par pages.mjs avec son faux pont et des données INVENTÉES.
import { secondServeur } from "./donnees-fictives.mjs";
export async function homelab({ ouvrir, fauxService, attendre, capture, deborde, hostile, check, autresTailles }) {
  const memes = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const S = fauxService(), o = await ouvrir(S, "homelab.html"), page = o.page, H = S.D.homelab;
  const onglet = async (nom) => { await page.locator(".tete .seg button", { hasText: nom }).click(); await attendre(page); };
  const b = (ou, nom) => page.locator(ou + " .b").filter({ hasText: new RegExp("^" + nom + "$") });
  const envois = (n) => S.appels.slice(n).filter((d) => !/^homelab(_reseau|_trafic|_regles|_dns)?$/.test(d.commande)).map(({ page: p, ...d }) => d);
  const sain = async (nom) => { const f = await deborde(page); check("Homelab : rien ne déborde (" + nom + ")", f.length === 0, f); };
  const presser = async (ou, nom) => { const n = S.appels.length; await b(ou, nom).first().click(); await attendre(page); return envois(n); };
  const fiche = () => page.locator(".fiche").innerText();
  const titre = () => page.locator(".fiche .ct b").first().innerText();
  await page.waitForTimeout(400); await attendre(page);

  // ----- Réseau -----
  check("Homelab : le réseau d'abord, en blocs, leur nom sur chacun", (await page.locator(".tete .seg .on").innerText()) === "Réseau" && await page.locator(".scene canvas").count() === 2 && (await page.locator(".rb-n b").allInnerTexts()).join() === "Fibre,4G,Tunnel,OPNsense,Bureau,Services,Objets", await page.locator(".rb-n b").allInnerTexts());
  check("Homelab : la frise des 24 heures laisse vide ce qui n'a pas été relevé", await page.locator(".frise .trait").count() === 2 && (await page.locator(".frise .lg").innerText()).replace(/\s+/g, " ") === "Reçu 42,4 Mbit/s Envoyé 6,2 Mbit/s", await page.locator(".frise .lg").innerText());
  const r = await page.locator(".frise svg").boundingBox(); await page.mouse.move(r.x + r.width * 0.2, r.y + 30); await attendre(page);
  check("Homelab : au survol, la frise dit l'heure et ses débits", (await page.locator(".frise .dire").innerText()) === "2:04", await page.locator(".frise .dire").innerText());
  await page.mouse.move(5, 5); await attendre(page);
  check("Homelab : « À voir » et les plus gros échanges à droite", await page.locator(".avoir .voir").count() === H.aVoir.length && await page.locator(".avoir .li").count() === 3);
  const ecart = await page.evaluate(() => { const [a, b] = [...document.querySelectorAll(".gauche > .carte")].map((n) => n.getBoundingClientRect()); return Math.round(b.top - a.bottom); });
  check("Homelab : les cartes de gauche sont espacées comme les autres", ecart === 16, ecart);
  await sain("Réseau"); await capture(page, "homelab-reseau");
  await page.locator(".rb-n", { hasText: "OPNsense" }).dispatchEvent("click"); await attendre(page);
  check("Homelab : un bloc choisi montre sa fiche, son terminal", (await titre()) === "OPNsense" && await b(".fiche", "Terminal").count() === 1);
  check("Homelab : « Terminal » n'envoie qu'un nom", memes(await presser(".fiche", "Terminal"), [{ commande: "terminal_ouvrir", nom: "opnsense" }]));
  await capture(page, "homelab-opnsense");
  await page.locator(".rb-n", { hasText: "Objets" }).dispatchEvent("click"); await attendre(page);
  check("Homelab : un réseau, ses appareils ; Internet s'y coupe par l'interrupteur prévu", (await titre()) === "Objets" && memes(await presser(".fiche", "Couper Internet"), [{ commande: "homelab_agir", ref: H.coupures[0].action.ref, sens: "on" }]));
  await page.locator(".rb-n", { hasText: "Services" }).dispatchEvent("click"); await attendre(page);
  check("Homelab : sans interrupteur prévu, rien à couper", (await titre()) === "Services" && await page.locator(".fiche .b", { hasText: "Couper" }).count() === 0);
  await page.locator(".rb-n", { hasText: "Tunnel" }).dispatchEvent("click"); await attendre(page);
  check("Homelab : le tunnel se relance", memes(await presser(".fiche", "Relancer le tunnel"), [{ commande: "homelab_agir", ref: H.tunnel.ref }]));
  await page.locator(".flux .seg button", { hasText: "Équipements" }).click(); await attendre(page); await page.waitForTimeout(300); await attendre(page);
  check("Homelab : la vue Équipements ajoute le serveur et le Wi-Fi", (await page.locator(".rb-n b").allInnerTexts()).includes("Wi-Fi") && (await titre()) === "Tunnel"); await page.keyboard.press("Escape"); await capture(page, "homelab-equipements");
  await page.locator(".flux .seg button", { hasText: "Serveur" }).click(); await attendre(page); await page.waitForTimeout(300); await attendre(page);
  check("Homelab : la vue Serveur, une machine par bloc", await page.locator(".rb-n").count() === 4 && !(await page.locator(".flux .choix-serveur").isVisible())); await capture(page, "homelab-serveur");
  await page.locator(".flux .seg button", { hasText: "Liste" }).click(); await attendre(page);
  check("Homelab : les échanges, en liste, avec une recherche", await page.locator(".scene canvas").count() === 0 && await page.locator(".flux .li").count() === S.D.homelabReseau.echanges.length);
  await page.locator(".flux .cherche input").fill("smtp"); await attendre(page);
  check("Homelab : une recherche sans réponse le dit", (await page.locator(".flux .rien").innerText()) === "Aucun résultat"); await sain("Liste des échanges");

  // ----- À voir -----
  check("Homelab : une machine ajoutée propose de l'enregistrer, d'activer ses commandes, de la modifier", (await page.locator(".voir", { hasText: "Machine ajoutée" }).locator(".b").allInnerTexts()).join() === "Enregistrer,Activer 3 commandes,Modifier", await page.locator(".voir", { hasText: "Machine ajoutée" }).locator(".b").allInnerTexts());
  check("Homelab : un appareil inconnu s'enregistre", memes(await presser(".avoir", "Enregistrer"), [{ commande: "homelab_enregistrer", ids: ["h_0000000040"] }]) && await page.locator("#question, .question").count() === 0);
  await attendre(page, 2000); await presser(".avoir .voir:has-text('Machine ajoutée')", "Modifier"); await page.locator(".fiche input").fill("vm-rangee");
  check("Homelab : la ranger envoie sa correction, puis l'enregistre", memes(await presser(".fiche", "Enregistrer"), [{ commande: "homelab_corriger", nom: "vm-rangee", id: "h_0000000041" }, { commande: "homelab_enregistrer", ids: ["h_0000000041"] }]) && (await titre()) === "vm-rangee"); await page.keyboard.press("Escape");

  // ----- Machines -----
  await onglet("Machines");
  check("Homelab : les machines par genre, sans les conteneurs de Docker", await page.locator(".tab .tr.li").count() === H.elements.length - 1 && (await page.locator(".tab .sous").allInnerTexts()).join() === "Serveurs,Machines virtuelles,Équipements réseau,Appareils");
  check("Homelab : serveur, stockages, dernière sauvegarde", (await page.locator(".haut3 .ct b").allInnerTexts()).join() === "noeud-essai,Stockage,Dernière sauvegarde" && await page.locator(".pleine").count() === 1);
  check("Homelab : une valeur inconnue est absente, pas à zéro", await page.locator(".tab .tr.li", { hasText: "commutateur-essai" }).locator(".jauge").count() === 0);
  await sain("Machines"); await capture(page, "homelab-machines");
  await page.locator(".tab .li", { hasText: "vm-essai-un" }).click(); await attendre(page);
  check("Homelab : la fiche d'une machine, ses conteneurs, son terminal", (await titre()) === "vm-essai-un" && (await fiche()).includes("taches-essai") && memes(await presser(".fiche", "Terminal"), [{ commande: "terminal_ouvrir", nom: "vm-essai-un" }]));
  await capture(page, "homelab-machine");
  check("Homelab : une commande part par sa référence, sans question dans la page", memes(await presser(".fiche", "Redémarrer"), [{ commande: "homelab_agir", ref: "c_000000000003" }]) && await page.locator("#question, .question").count() === 0);
  S.refuseHomelab = true; await presser(".fiche", "Éteindre");
  check("Homelab : refusée dans la fenêtre du service, la page le dit et n'insiste pas", (await page.locator("#mot").innerText()) === "Annulé" && S.appels.filter((d) => d.ref === "c_000000000002").length === 1); S.refuseHomelab = false;
  check("Homelab : les commandes dormantes s'activent", memes(await presser(".fiche", "Activer 2 commandes"), [{ commande: "homelab_activer", id: "h_0000000002" }]));
  await page.locator(".tab .li", { hasText: "vm-arretee" }).click(); await attendre(page);
  check("Homelab : toute machine a son terminal, un appareil non", await b(".fiche", "Terminal").count() === 1);
  await page.locator(".tab .li", { hasText: "Ordinateur d'essai" }).click(); await attendre(page);
  check("Homelab : un appareil n'a pas de terminal", await b(".fiche", "Terminal").count() === 0);
  let n = S.appels.length; await page.locator(".fiche .inter").click(); await attendre(page);
  check("Homelab : un interrupteur envoie son sens", memes(envois(n), [{ commande: "homelab_agir", ref: "c_000000000200", sens: "off" }]));
  await page.locator(".fiche .b[title='Modifier']").click(); await page.locator(".fiche input").fill("Poste");
  await page.clock.runFor(25000); await attendre(page);
  check("Homelab : une relecture n'efface pas une saisie", (await page.locator(".fiche input").inputValue()) === "Poste"); await capture(page, "homelab-modifier");
  check("Homelab : corriger n'envoie que ce qui change", memes(await presser(".fiche", "Enregistrer"), [{ commande: "homelab_corriger", nom: "Poste", id: "h_0000000006" }]) && (await titre()) === "Poste");
  check("Homelab : un nom reste du texte", (await page.locator(".tab").innerText()).includes("Lampe d'essai <b>x</b>") && await hostile(page) === 0);

  // ----- Conteneurs -----
  await onglet("Conteneurs");
  check("Homelab : les conteneurs, par machine, un terminal pour chacune", await page.locator(".tab .tr.li").count() === 9 && (await page.locator(".gm > span").allInnerTexts()).join() === "vm-essai-un,vm-essai-deux" && await page.locator(".gm .b").count() === 2);
  check("Homelab : l'espace de Docker, les mises à jour", (await page.locator(".haut3").innerText()).replace(/\s+/g, " ").includes("en marche sur 9") && (await page.locator(".haut3 .lg").innerText()).replace(/\s+/g, " ") === "Images 28 Go Volumes 103 Go", await page.locator(".haut3").innerText());
  await sain("Conteneurs"); await capture(page, "homelab-conteneurs");
  await page.locator(".tab .li", { hasText: "taches-essai" }).click(); await attendre(page);
  check("Homelab : un conteneur, ses redémarrages, son image, ses commandes", (await fiche()).includes("14") && (await fiche()).includes("exemple/taches-essai:1.3") && (await page.locator(".fiche .gestes .b").allInnerTexts()).join() === "Redémarrer,Suspendre,Arrêter", await page.locator(".fiche .gestes .b").allInnerTexts());
  await capture(page, "homelab-conteneur");
  check("Homelab : un conteneur se suspend", memes(await presser(".fiche", "Suspendre"), [{ commande: "homelab_agir", ref: "c_000000000314" }]));
  await page.locator(".tab .li", { hasText: "base-essai" }).click(); await attendre(page);
  check("Homelab : la pile d'un conteneur a ses commandes à elle", (await page.locator(".fiche .sous").allInnerTexts()).join() === "Pile exemple,Même pile" && memes(await presser(".fiche .defile", "Mettre à jour la pile"), [{ commande: "homelab_agir", ref: "c_000000000701" }])); await capture(page, "homelab-pile");
  check("Homelab : supprimer les images inutilisées", memes(await presser(".haut3", "Supprimer les images inutilisées"), [{ commande: "homelab_agir", ref: "c_000000000400" }]));
  await page.locator(".tab .seg button", { hasText: "À mettre à jour" }).click(); await attendre(page);
  check("Homelab : le filtre « À mettre à jour »", await page.locator(".tab .tr.li").count() === 3);
  check("Homelab : tout mettre à jour, et le résultat dit ce qui a été fait", memes(await presser(".haut3", "Tout mettre à jour"), [{ commande: "homelab_maj", ids: ["h_0000000004", "a_00000002", "a_00000008"] }]) && (await page.locator("#mot").innerText()) === "3 mises à jour lancées. Instantané créé : vm-essai-un. Instantané demandé, non vérifié : vm-essai-deux");
  await attendre(page, 2000); check("Homelab : après la mise à jour, la liste est relue", (await page.locator(".tab .rien").innerText()) === "Aucun conteneur");

  // ----- DNS -----
  await onglet("DNS");
  check("Homelab : le DNS, la part bloquée et les requêtes", (await page.locator(".fiche .part").innerText()).replace(/\s/g, " ") === "25 %" && await page.locator(".avec-outils .li").count() === S.D.homelabDns.requetes.length && await page.locator(".fiche .inter").count() === 4);
  await sain("DNS"); await capture(page, "homelab-dns");
  check("Homelab : la protection se suspend, puis se reprend", memes(await presser(".fiche", "Suspendre 5 min"), [{ commande: "homelab_pause", minutes: 5 }]) && (await attendre(page, 2000), (await fiche()).includes("Suspendu jusqu'à 21:09")) && memes(await presser(".fiche", "Reprendre"), [{ commande: "homelab_pause", minutes: 0 }]), await fiche());
  check("Homelab : un domaine bloqué s'autorise", memes(await presser(".avec-outils", "Autoriser"), [{ commande: "homelab_domaine", domaine: "pub0.exemple.test", autoriser: true }]) && (await page.locator(".avec-outils .li").first().innerText()).includes("Autorisée"));
  n = S.appels.length; await page.locator(".avec-outils .seg button", { hasText: "Bloquées" }).click(); await attendre(page);
  check("Homelab : « Bloquées » se demande au service", S.appels.slice(n).some((d) => d.commande === "homelab_dns" && d.bloquees === true));

  // ----- Règles -----
  await onglet("Règles");
  check("Homelab : qui peut joindre qui ; ce que personne ne dit est « inconnu »", await page.locator(".mat tbody tr").count() === 5 && (await page.locator(".mat [aria-label='Caméras vers Invités : inconnu']").innerText()) === "?");
  await sain("Règles"); await capture(page, "homelab-matrice");
  await page.locator(".mat [aria-label^='Bureau vers Services']").click(); await attendre(page);
  check("Homelab : une case dit ce qu'elle laisse passer", (await titre()) === "Bureau vers Services" && (await fiche()).includes("34"), await fiche()); await capture(page, "homelab-case");
  await presser(".fiche", "Voir les connexions refusées");
  check("Homelab : les connexions refusées", await page.locator(".mat .li").count() === 2); await capture(page, "homelab-refusees");
  await page.locator(".mat .seg button", { hasText: "Réglages" }).click(); await attendre(page);
  check("Homelab : les réglages du pare-feu ont un interrupteur, les règles d'automatisation se lisent", await page.locator(".mat .inter").count() === H.parefeu.length && await page.locator(".mat .li").count() === H.parefeu.length + 2); await capture(page, "homelab-regles");

  // ----- la recherche -----
  await page.keyboard.press("Control+f"); await attendre(page); await page.keyboard.type("essai-deux"); await attendre(page);
  check("Homelab : la recherche commune, par groupes", (await page.locator(".rech .sous").allInnerTexts()).join() === "Machines,Commandes", await page.locator(".rech").innerText()); await capture(page, "homelab-recherche");
  await sain("Recherche");
  n = S.appels.length; await page.keyboard.press("Enter"); await attendre(page);
  check("Homelab : Entrée va à la première réponse sans rien lancer", envois(n).length === 0 && (await page.evaluate("document.activeElement.textContent")).startsWith("vm-essai-deux"));
  await page.keyboard.press("Enter"); await attendre(page);
  check("Homelab : une réponse ouvre sa fiche, dans son onglet", (await titre()) === "vm-essai-deux" && (await page.locator(".tete .seg .on").innerText()) === "Machines" && await page.locator(".voile").count() === 0);
  await page.locator(".tete .b[title='Rechercher']").click(); await attendre(page); await page.keyboard.type("terminal"); await attendre(page);
  n = S.appels.length; await page.locator(".rech .li", { hasText: "OPNsense" }).click(); await attendre(page);
  check("Homelab : une commande proposée part d'ici", memes(envois(n), [{ commande: "terminal_ouvrir", nom: "opnsense" }]));
  await page.keyboard.press("Control+f"); await attendre(page); await page.keyboard.press("Escape"); await attendre(page);
  check("Homelab : Échap ferme la recherche, pas la fiche", await page.locator(".voile").count() === 0 && (await titre()) === "vm-essai-deux" && await page.evaluate("!document.querySelector('[inert]')"));
  check("Homelab : aucune requête sortie, aucune erreur, aucune commande hors de la page", o.dehors.length === 0 && o.erreurs.length === 0 && S.refuses.length === 0, { dehors: o.dehors, erreurs: o.erreurs, refuses: S.refuses });
  await o.contexte.close();

  // ----- un cœur d'Igor plus ancien -----
  const A = fauxService(); A.homelabAncien = true;
  const a = await ouvrir(A, "homelab.html"), p = a.page; await attendre(p);
  check("Homelab : un cœur d'Igor d'avant la page le dit, sans « introuvable »", (await p.locator(".g-homelab").innerText()).includes("Le cœur d'Igor est à mettre à jour") && await p.locator(".g-homelab .li").count() === 0);
  A.homelabAncien = false; A.homelab0128 = true; await p.aller("homelab.html"); await attendre(p); await p.waitForTimeout(300);
  check("Homelab, cœur 0.128 : les blocs, sans la frise", await p.locator(".rb-n").count() === 7 && !(await p.locator(".frise").isVisible())); await capture(p, "homelab-0128");
  for (const nom of ["Machines", "Conteneurs", "DNS", "Règles"]) {
    await p.locator(".tete .seg button", { hasText: nom }).click(); await attendre(p);
    const t = await p.locator(".g-homelab").innerText(), f = await deborde(p);
    check("Homelab, cœur 0.128 : " + nom + " montre ce qu'il connaît, rien d'autre", await p.locator(".gauche .li").count() > 0 && f.length === 0 && !/Stockage|sauvegarde|Mises à jour|Suspendre|Autoriser|Entre réseaux|undefined|NaN|null/.test(t), { f, t: t.slice(0, 200) });
  }
  check("Homelab, cœur 0.128 : aucune erreur", a.erreurs.length === 0 && a.dehors.length === 0, a.erreurs); await a.contexte.close();

  // ----- plusieurs serveurs -----
  const V = fauxService(); secondServeur(V.D); const v = await ouvrir(V, "homelab.html"), q = v.page; await attendre(q);
  await q.locator(".flux .seg button", { hasText: "Serveur" }).last().click(); await attendre(q); await q.waitForTimeout(300); await attendre(q);
  await q.locator(".choix-serveur button", { hasText: "noeud-second" }).click(); await attendre(q); await q.waitForTimeout(300); await attendre(q);
  check("Homelab, deux serveurs : la vue Serveur se choisit par serveur", (await q.locator(".rb-n b").allInnerTexts()).join() === "vm-second-deux,vm-second-un", await q.locator(".rb-n b").allInnerTexts()); await capture(q, "homelab-deux-serveurs");
  await q.locator(".tete .seg button", { hasText: "Machines" }).click(); await attendre(q);
  check("Homelab, deux serveurs : ses stockages et sa sauvegarde suivent", (await q.locator(".haut3").innerText()).includes("second-stockage") && (await q.locator(".haut3").innerText()).includes("En échec") && (await deborde(q)).length === 0, await deborde(q)); await capture(q, "homelab-deux-serveurs-machines");
  check("Homelab, deux serveurs : aucune erreur", v.erreurs.length === 0, v.erreurs); await v.contexte.close();

  // ----- sans WebGL -----
  const W = fauxService(), w = await ouvrir(W, "reglages.html"); await w.page.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t) { return /webgl/.test(t) ? null : g.apply(this, arguments); }; });
  await w.page.aller("homelab.html"); await attendre(w.page);
  check("Homelab, sans WebGL : les mêmes blocs, en liste", await w.page.locator(".flux .li.sel").count() === 7 && !(await w.page.locator(".scene").isVisible()) && await w.page.locator(".flux .seg button").count() === 4);
  await w.page.locator(".flux .li", { hasText: "Objets" }).click(); await attendre(w.page);
  check("Homelab, sans WebGL : une ligne montre sa fiche", (await w.page.locator(".fiche .ct b").innerText()) === "Objets" && w.erreurs.length === 0, w.erreurs); await capture(w.page, "homelab-sans-webgl"); await w.contexte.close();

  await autresTailles(fauxService(), "homelab.html", "homelab");
  for (const nom of ["Réseau", "Machines", "Conteneurs", "DNS", "Règles"]) {
    for (const taille of [{ width: 1100, height: 760 }, { width: 720, height: 900 }, { width: 480, height: 800 }]) {
      const t = await ouvrir(fauxService(), "homelab.html", taille); await attendre(t.page); await t.page.locator(".tete .seg button", { hasText: nom }).click(); await attendre(t.page);
      const f = await deborde(t.page); check("Homelab, " + nom + " à " + taille.width + " : rien ne déborde", f.length === 0 && t.erreurs.length === 0, { f, erreurs: t.erreurs });
      await capture(t.page, "homelab-" + nom.toLowerCase().replace(/[éè]/g, "e") + "-" + taille.width); await t.contexte.close();
    }
  }
}
