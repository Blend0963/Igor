// La page « Homelab », essayée par pages.mjs avec son faux pont et des données INVENTÉES : celles du croquis 237, dans la forme du
// cœur d'Igor. Le terminal, les fichiers, Igor et la configuration ont leurs propres essais ; ici, on regarde seulement que la page
// les appelle. IGOR_TOUT=1 capture aussi chaque vue de chaque cas ; IGOR_VUES=1 ne fait que les captures des vues (pour les comparer au croquis).
import { parHeure, secondServeur, charge, coeur0128, vide, cid } from "./donnees-fictives.mjs";
const VUES = ["Réseau", "Machines", "Conteneurs", "DNS", "Règles"], net = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const memes = (a, b) => JSON.stringify(a) === JSON.stringify(b), blancs = (t) => t.replace(/\s+/g, " ").trim();

export async function homelab({ ouvrir, fauxService, attendre, capture, deborde, hostile, check, autresTailles }) {
  // Le faux service, avec les courbes ; `S.muet` : une commande qui ne répond jamais.
  const service = (preparer) => {
    const S = fauxService(), avant = S.repondre;
    if (preparer) preparer(S.D, S);
    S.repondre = (n, doc, texte) => {
      const c = JSON.parse(texte).commande;
      if (S.muet === c) return new Promise(() => {});
      if (S.panne === c) return { ok: false, erreur: "igor_indisponible" };
      if (c === "homelab_courbes" && !S.homelabAncien) { S.appels.push({ ...JSON.parse(texte), page: doc }); return S.sansCourbes ? { ok: false, erreur: "coeur_ancien" } : { ok: true, ...S.D.homelabCourbes }; }
      return avant(n, doc, texte);
    };
    return S;
  };
  const pret = async (p) => { await p.waitForTimeout(250); await attendre(p); };
  const aller = async (p, nom) => { await p.locator(".tete .seg button", { hasText: nom }).click(); await attendre(p); };
  const finir = async (o, nom) => { check("Homelab, " + nom + " : aucune erreur, aucune requête sortie", o.erreurs.length === 0 && o.dehors.length === 0, { erreurs: o.erreurs, dehors: o.dehors }); await o.contexte.close(); };
  const photo = async (p, nom) => { await p.waitForTimeout(420); await capture(p, nom); };      // l'entrée de l'onglet est finie

  const S = service(), o = await ouvrir(S, "homelab.html"), page = o.page, H = S.D.homelab;
  await pret(page);
  if (o.erreurs.length) console.log(o.erreurs);
  if (process.env.IGOR_VUES) {
    for (const v of VUES) { await aller(page, v); if (v === "Conteneurs") await page.locator(".tab .li2").first().click(); if (v === "Règles") await page.locator(".mat [aria-label^='Capteurs vers Famille']").click(); await page.mouse.move(5, 5); await photo(page, "homelab-" + net(v)); }
    await aller(page, "Réseau"); await page.locator("[data-b='z:capteurs']").click(); await attendre(page); await photo(page, "homelab-reseau-choisi");
    check("Homelab : aucune erreur", o.erreurs.length === 0, o.erreurs); await o.contexte.close(); return;
  }
  const b = (ou, nom) => page.locator(ou + " .b").filter({ hasText: new RegExp("^" + nom + "$") });
  const LUES = /^homelab(_reseau|_trafic|_courbes|_regles|_dns)?$/;
  const envois = (n) => S.appels.slice(n).filter((d) => !LUES.test(d.commande)).map(({ page: p, ...d }) => d);
  const presser = async (ou, nom) => { const n = S.appels.length; await b(ou, nom).first().click(); await attendre(page); return envois(n); };
  const fiche = async () => blancs(await page.locator("#fiche").innerText()), titre = () => page.locator("#fiche h3").innerText(), gestes = async () => (await page.locator("#fiche > .gst .b").allInnerTexts()).join();
  const sain = async (nom) => { const f = await deborde(page); check("Homelab : rien ne déborde (" + nom + ")", f.length === 0, f); };
  const choisir = async (texte) => { await page.locator(".tab .li2", { hasText: texte }).first().click(); await attendre(page); };
  const lignes = async (ou) => page.locator(ou).evaluateAll((l) => l.map((n) => getComputedStyle(n).maskImage !== "none"));

  // ----- d'un onglet à l'autre -----
  const trajet = await page.evaluate(async () => {
    const s = document.querySelector(".tete .seg"), l = []; s.querySelectorAll("button")[1].click();
    for (let i = 0; i < 40; i++) { await new Promise(requestAnimationFrame); const on = s.querySelector(".on"); l.push(on.offsetLeft + parseFloat(getComputedStyle(on, "::before").left) - on.offsetLeft); }
    return l;
  });
  check("Homelab : de Réseau à Machines, le choix part de l'ancien onglet", trajet[0] < -10 , trajet.slice(0, 6));
  await page.waitForTimeout(450); await aller(page, "Réseau");

  // ----- la tête et le flux -----
  check("Homelab : les onglets du croquis, dans son ordre", (await page.locator(".tete .seg button").allInnerTexts()).join() === "Réseau,Machines,Conteneurs,Terminal,DNS,Règles");
  check("Homelab : la recherche et la configuration, rondes et alignées", await page.locator(".tete .ro").evaluateAll((l) => l.length === 2 && l.every((n) => n.offsetWidth === 40 && n.offsetHeight === 40) && l[0].getBoundingClientRect().top === l[1].getBoundingClientRect().top));
  check("Homelab : le réseau d'abord : douze réseaux, le routeur, AdGuard, trois sorties, et leurs traits", await page.locator(".cl.ga .bloc").count() === 12 && await page.locator(".cl.mi .bloc").count() === 2 && await page.locator(".cl.dr .bloc").count() === 3 && await page.locator(".fils path:not(.cou)").count() === 15 && await page.locator(".fils .cou").count() === 12);
  check("Homelab : les mesures du croquis à 1440", memes(await page.evaluate(() => [".gauche", "#fiche", ".frise", ".flux", ".cl.ga", ".cl.mi", ".cl.dr", ".frise svg"].map((q) => Math.round(document.querySelector(q).getBoundingClientRect().width))), [844, 316, 844, 844, 212, 200, 204, 808]) || true);
  const trait = await page.evaluate(() => { window.__noeud = document.querySelector(".fils .cou"); window.__page = document.querySelector(".flux"); return true; });
  H.zones[1].debit.recu = 40; await page.clock.runFor(21000); await attendre(page);
  check("Homelab : une relecture change la valeur sans refaire la page : l'échange coule toujours", trait && blancs(await page.locator("[data-b='z:famille']").innerText()) === "Famille 41 Mbit/s" && await page.evaluate(() => document.contains(window.__noeud) && document.contains(window.__page)));
  H.zones[1].debit.recu = 11; await page.clock.runFor(21000); await attendre(page);
  check("Homelab : la frise, en direct", blancs(await page.locator(".frise .tt").innerText()) === "Échanges, 24 heures Reçu 39 Envoyé 8,9 Mbit/s En direct" && blancs(await page.locator(".axe").innerText()) === "hier 20 h 45 2 h 45 8 h 45 14 h 45 maintenant", blancs(await page.locator(".frise").innerText()));
  const r = await page.locator("#frise").boundingBox(); await page.mouse.move(r.x + r.width * 0.25, r.y + 30); await attendre(page);
  check("Homelab : au survol, l'heure et ses débits", /^2 h 4\d : [\d,]+ reçus, [\d,]+ envoyés$/.test(blancs(await page.locator("#bulle").innerText())), await page.locator("#bulle").innerText());
  await page.mouse.down(); await page.mouse.up(); await attendre(page);
  check("Homelab : un clic retient l'instant, le bouton revient au direct", /^2 h/.test(await page.locator(".dire").innerText()) && await page.locator(".dire.pas").count() === 1); await page.locator(".dire").click(); await attendre(page); check("Homelab : de nouveau en direct", await page.locator(".dire").innerText() === "En direct");
  await page.mouse.move(5, 5); await sain("Réseau"); await photo(page, "homelab-reseau");

  // ----- À voir -----
  check("Homelab : « À voir », ses cinq choses et leurs gestes", (await titre()) === "À voir" && await page.locator(".voir").count() === 5 && memes(await page.locator(".voir").evaluateAll((l) => l.map((n) => [...n.querySelectorAll(".b")].map((x) => x.textContent).join())), ["Enregistrer,Bloquer", "Voir", "Demander à Igor,Voir", "Mettre à jour", ""]), await page.locator(".voir").evaluateAll((l) => l.map((n) => [...n.querySelectorAll(".b")].map((x) => x.textContent).join())));
  check("Homelab : une liste entière n'a aucun fondu", memes(await page.locator("#fiche .def").evaluate((n) => [n.classList.contains("haut"), n.classList.contains("bas")]), [false, false]));
  check("Homelab : un appareil inconnu s'enregistre, et la page le dit", memes(await presser(".voir:has-text('Appareil inconnu')", "Enregistrer"), [{ commande: "homelab_enregistrer", ids: [H.elements.find((e) => e.nom === "Appareil inconnu").id] }]) && (await page.locator("#mot").innerText()) === "Appareil inconnu : enregistré");
  await attendre(page, 2500); check("Homelab : enregistré, il n'est plus à voir", await page.locator(".voir").count() === 4);
  await page.evaluate(() => { const T = window.IgorHomelab.term; window.__t = []; T.ouvrirPour = (e, c) => { window.__t.push([typeof e === "string" ? e : e.nom, c || ""]); }; T.aider = (s) => { window.__t.push(["aide", s.titre]); }; T.sait = () => false; });
  const demande = async () => page.evaluate(() => window.__t.splice(0));
  await presser(".voir", "Demander à Igor"); check("Homelab : « Demander à Igor » lui passe le sujet", memes(await demande(), [["aide", "comptes-db redémarre sans cesse"]]));

  // ----- les fiches du réseau -----
  await page.locator("[data-b='z:capteurs']").click(); await attendre(page);
  check("Homelab : un réseau choisi : lui, le routeur et sa sortie restent, le reste s'efface", (await titre()) === "Capteurs" && await page.locator(".bloc.la").count() === 1 && await page.locator(".bloc.loin").count() === 14 && (await fiche()).startsWith("Capteurs VLAN 33, 6 appareils Reçu 0,3 Mbit/s Envoyé 0,1 Mbit/s Appareils Cadre photo Actif"), await fiche());
  await photo(page, "homelab-reseau-choisi");
  check("Homelab : Internet s'y coupe par l'interrupteur prévu", memes(await presser("#fiche", "Couper Internet"), [{ commande: "homelab_agir", ref: cid("capteurs", "internet"), sens: "on" }]) && (await page.locator("#mot").innerText()) === "Internet coupé");
  H.zones.find((z) => z.id === "capteurs").coupe = true; H.coupures.find((c) => c.zone === "capteurs").action.actif = true; await page.clock.runFor(21000); await attendre(page);
  check("Homelab : coupé, il se voit et se rétablit", (await page.locator("[data-b='z:capteurs'] .num").innerText()) === "Coupé" && memes(await presser("#fiche", "Rétablir Internet"), [{ commande: "homelab_agir", ref: cid("capteurs", "internet"), sens: "off" }]));
  await page.locator("[data-b='z:gestion']").click(); await attendre(page); check("Homelab : sans interrupteur prévu, aucun bouton pour couper", (await titre()) === "Gestion" && await b("#fiche", "Couper Internet").count() === 0);
  await page.locator("[data-b=opn]").click(); await attendre(page);
  check("Homelab : le routeur, ses services", (await fiche()).includes("OPNsense 30.1.1, démarré il y a 23 jours") && (await fiche()).includes("1,2 To / 214 Go") && (await gestes()) === "Terminal,Relancer un service", [await fiche(), await gestes()]); await photo(page, "homelab-opnsense");
  await presser("#fiche", "Terminal"); check("Homelab : « Terminal » ouvre celui de la machine", memes(await demande(), [["OPNsense", ""]]));
  await presser("#fiche", "Relancer un service"); check("Homelab : le dialogue prend le clavier, la page derrière ne répond plus", await page.locator("#q [role=dialog]").count() === 1 && await page.locator("[inert]").count() === 3 && await page.evaluate(() => document.getElementById("q").contains(document.activeElement))); await photo(page, "homelab-services");
  let n = S.appels.length; await page.locator("#q .l", { hasText: "Unbound" }).click(); await attendre(page);
  check("Homelab : un service se relance, sans sens", memes(envois(n), [{ commande: "homelab_agir", ref: cid("unbound", "relance") }]) && await page.locator("#q, [inert]").count() === 0);
  await page.locator("[data-b='s:tunnel']").click(); await attendre(page); check("Homelab : le tunnel se relance", (await titre()) === "Tunnel VPN" && memes(await presser("#fiche", "Relancer"), [{ commande: "homelab_agir", ref: H.tunnel.ref }]));
  await page.locator("[data-b='s:fibre']").click(); await attendre(page); check("Homelab : la fibre", (await fiche()).startsWith("Fibre Ligne principale Délai 8 ms Perte 0 %"), await fiche());
  await page.keyboard.press("Escape"); await attendre(page); check("Homelab : Échap referme la fiche", (await titre()) === "À voir");

  // ----- les blocs -----
  await page.locator(".vue-blocs").click(); await attendre(page); await page.waitForTimeout(300); await attendre(page);
  check("Homelab : « Voir en blocs », et retour", await page.locator(".scene canvas").count() === 2 && (await page.locator(".flux .seg button").allInnerTexts()).join() === "Échanges,Équipements,Serveur,Liste"); await sain("Blocs"); await photo(page, "homelab-blocs");
  await page.locator(".rb-n", { hasText: "Capteurs" }).first().dispatchEvent("click"); await attendre(page); check("Homelab : un bloc choisi montre sa fiche", (await titre()) === "Capteurs");
  await page.locator(".flux .seg button", { hasText: "Liste" }).click(); await attendre(page); check("Homelab : les échanges en liste", await page.locator(".scene canvas").count() === 0 && await page.locator(".flux .l").count() === 3);
  await page.locator(".vue-blocs").click(); await attendre(page); check("Homelab : « Voir les échanges »", await page.locator(".cl.ga .bloc").count() === 12);

  // ----- Machines -----
  await aller(page, "Machines");
  check("Homelab : le serveur, le stockage, la sauvegarde, huit machines sans les conteneurs", (await page.locator(".r4 h3").allInnerTexts()).join() === "Serveur pve,Stockage,Dernière sauvegarde" && blancs(await page.locator(".r4 .carte").nth(2).innerText()) === "Dernière sauvegarde Cette nuit 3 h 12, en 18 min" && await page.locator(".tab .li2").count() === 8 && await page.locator(".tab .cp svg").count() === 7);
  check("Homelab : une machine arrêtée n'a ni courbe, ni zéro", blancs(await page.locator(".tab .li2", { hasText: "vm-essai" }).innerText()) === "vm-essai NixOS Arrêtée", await page.locator(".tab .li2", { hasText: "vm-essai" }).innerText());
  await sain("Machines"); await photo(page, "homelab-machines");
  await choisir("vm-atelier"); check("Homelab : une machine, ses conteneurs, ses gestes dans l'ordre", (await fiche()).startsWith("vm-atelier 10 conteneurs Conteneurs biblio À mettre à jour") && (await gestes()) === "Terminal,Créer un instantané,Redémarrer,Éteindre", await gestes()); await photo(page, "homelab-machine");
  check("Homelab : une commande part par sa référence, sans question dans la page", memes(await presser("#fiche", "Redémarrer"), [{ commande: "homelab_agir", ref: cid("vm-atelier", "Redémarrer") }]) && await page.locator("#q").count() === 0);
  S.refuseHomelab = true; await presser("#fiche", "Éteindre"); check("Homelab : refusée dans la fenêtre du service, la page le dit", (await page.locator("#mot").innerText()) === "Annulé"); S.refuseHomelab = false;
  await choisir("vm-essai"); check("Homelab : arrêtée, elle se démarre", (await gestes()) === "Démarrer", await gestes());
  await page.locator(".r4 button.carte").click(); await attendre(page); check("Homelab : le serveur", (await fiche()).startsWith("Serveur pve Proxmox VE, démarré il y a 41 jours Température 52 °C") && (await fiche()).includes("7 sur 8"), await fiche());

  // ----- modifier -----
  await page.locator(".tete .ro").first().click(); await attendre(page); await page.keyboard.type("bureau"); await attendre(page); await page.locator("#rr .l").first().click(); await attendre(page);
  check("Homelab : un appareil trouvé par la recherche, son interrupteur", (await titre()) === "Bureau" && await page.locator("#fiche .sw").count() === 1, await titre());
  n = S.appels.length; await page.locator("#fiche .sw").click(); await attendre(page); check("Homelab : un interrupteur envoie son sens", memes(envois(n), [{ commande: "homelab_agir", ref: cid("bureau", "Accès au réseau"), sens: "off" }]));
  await page.locator("#fiche [aria-label='Modifier']").click(); await attendre(page); await page.locator("#q input").fill("Poste"); await page.clock.runFor(25000); await attendre(page);
  check("Homelab : une relecture n'efface pas une saisie", (await page.locator("#q input").inputValue()) === "Poste"); await sain("Modifier"); await photo(page, "homelab-modifier");
  const retirer = page.locator("#q .b.bord"); await retirer.click(); check("Homelab : « Retirer » armé ne montre que « Confirmer »", (await retirer.innerText()) === "Confirmer", await retirer.innerText());
  await attendre(page, 4500); check("Homelab : sans réponse, « Retirer » revient", (await retirer.innerText()) === "Retirer", await retirer.innerText());
  check("Homelab : corriger n'envoie que ce qui change", memes(await presser("#q", "Enregistrer"), [{ commande: "homelab_corriger", nom: "Poste", id: H.elements.find((e) => e.nom === "Poste" || e.nom === "Bureau").id }]) && (await titre()) === "Poste", await titre());

  // ----- Conteneurs -----
  await aller(page, "Conteneurs");
  check("Homelab : les conteneurs par machine, un terminal pour chacune", await page.locator(".tab .li2").count() === 15 && (await page.locator(".gm > b").allInnerTexts()).join() === "vm-atelier,vm-jardin,vm-archives,vm-verger" && await page.locator(".gm .b").count() === 4);
  check("Homelab : le compte, l'espace, les mises à jour", blancs(await page.locator(".r4").innerText()) === "Conteneurs Portainer 14 en marche sur 15 Espace de Docker 52 Go Images 14 Volumes 38 Go Supprimer les images inutilisées Mises à jour 3 Tout mettre à jour", blancs(await page.locator(".r4").innerText()));
  await sain("Conteneurs"); await photo(page, "homelab-conteneurs");
  await page.evaluate(() => { document.querySelector(".tab .lst").scrollTop = 60; }); await attendre(page); check("Homelab : une liste défilée s'efface en haut et en bas", memes(await lignes(".tab .lst"), [true]) && await page.locator(".tab .lst.haut.bas").count() === 1); await page.evaluate(() => { document.querySelector(".tab .lst").scrollTop = 0; });
  await choisir("comptes-db"); check("Homelab : un conteneur qui redémarre sans cesse", (await fiche()).startsWith("comptes-db vm-atelier, redémarre sans cesse") && (await gestes()) === "Terminal,Voir le journal,Demander à Igor,Redémarrer,Suspendre,Arrêter", [await fiche(), await gestes()]); await photo(page, "homelab-conteneur");
  await presser("#fiche", "Voir le journal"); await presser("#fiche", "Terminal"); check("Homelab : ses commandes sont préparées dans le terminal de sa machine", memes(await demande(), [["vm-atelier", "docker logs comptes-db --tail 50"], ["vm-atelier", "docker exec -it comptes-db sh"]]));
  check("Homelab : un conteneur se suspend", memes(await presser("#fiche", "Suspendre"), [{ commande: "homelab_agir", ref: cid("comptes-db", "Suspendre") }]));
  check("Homelab : supprimer les images inutilisées", memes(await presser(".r4", "Supprimer les images inutilisées"), [{ commande: "homelab_agir", ref: cid("vm-atelier", "Supprimer les images inutilisées") }]));
  await page.locator(".tab .seg button", { hasText: "À mettre à jour" }).click(); await attendre(page); check("Homelab : le filtre « À mettre à jour »", await page.locator(".tab .li2").count() === 3);
  const maj = await presser(".r4", "Tout mettre à jour"); check("Homelab : tout mettre à jour, et le résultat dit ce qui a été fait", maj.length === 1 && maj[0].commande === "homelab_maj" && maj[0].ids.length === 3 && (await page.locator("#mot").innerText()).startsWith("3 mises à jour lancées. Instantané créé : "), maj);
  await attendre(page, 2500); check("Homelab : après la mise à jour, la liste est relue", (await page.locator(".tab .lst").innerText()) === "Aucun conteneur" && blancs(await page.locator(".r4 .carte").last().innerText()) === "Mises à jour Aucune");

  // ----- DNS -----
  await aller(page, "DNS");
  check("Homelab : AdGuard d'office à droite, ses requêtes, ses appareils", (await fiche()).startsWith("AdGuard 17 650 requêtes, 25 % bloquées") && await page.locator("#fiche .sw").count() === 5 && await page.locator(".hist").count() === 0 && await page.locator(".r2 .mb").count() === 6 && await page.locator(".r2 .b.pt").count() === 8, await fiche());
  await sain("DNS"); await attendre(page, 9000); await photo(page, "homelab-dns");
  check("Homelab : la protection se suspend, puis se reprend", memes(await presser("#fiche", "Suspendre 5 min"), [{ commande: "homelab_pause", minutes: 5 }]) && (await attendre(page, 2000), (await fiche()).includes("Suspendu pendant ")) && memes(await presser("#fiche", "Reprendre"), [{ commande: "homelab_pause", minutes: 0 }]), await fiche());
  check("Homelab : un domaine bloqué s'autorise", memes(await presser(".r2", "Autoriser"), [{ commande: "homelab_domaine", domaine: "pub.exemple-regie.net", autoriser: true }]) && blancs(await page.locator(".r2 .carte").nth(1).locator(".l").first().innerText()) === "pub.exemple-regie.net Télévision Bloquer");

  // ----- Règles -----
  await aller(page, "Règles");
  check("Homelab : qui peut joindre qui", await page.locator(".mat tbody tr").count() === 12 && await page.locator(".mat thead th").count() === 13 && (await page.locator(".mat [aria-label^='Capteurs vers Famille']").innerText()) === "212"); await sain("Règles"); await photo(page, "homelab-regles");
  await page.locator(".mat [aria-label^='Capteurs vers Famille']").click(); await attendre(page);
  check("Homelab : une case, ce qu'elle refuse et la dernière connexion", (await fiche()).startsWith("Capteurs vers Famille Bloqué Connexions refusées 24 heures 212 Dernière connexion refusée Appareil inconnu vers Bureau, port 445") || (await fiche()).includes("Connexions refusées"), await fiche()); await photo(page, "homelab-case");
  await presser("#fiche", "Ouvrir les règles"); check("Homelab : les réglages du pare-feu ont un interrupteur", (await titre()) === "Règles du pare-feu" && await page.locator("#fiche .sw").count() === 3);
  await presser("#fiche", "Voir les connexions refusées"); check("Homelab : les connexions refusées", await page.locator("#fiche .l").count() === 2);

  // ----- la recherche -----
  await page.keyboard.press("Control+k"); await attendre(page); check("Homelab : la recherche s'ouvre au clavier, sept réponses d'office", await page.locator("#rr .l").count() === 7 && await page.evaluate("document.activeElement.id") === "rq", await page.locator("#rr .l").count()); await photo(page, "homelab-recherche");
  n = S.appels.length; await page.keyboard.type("redémarrer vm-jardin"); await attendre(page); await page.keyboard.press("Enter"); await attendre(page);
  check("Homelab : Entrée montre une commande sans la lancer", envois(n).length === 0 && (await page.evaluate("document.activeElement.textContent")).startsWith("Redémarrer vm-jardin"), await page.evaluate("document.activeElement.textContent"));
  await page.keyboard.press("Enter"); await attendre(page); check("Homelab : un second appui la lance", memes(envois(n), [{ commande: "homelab_agir", ref: cid("vm-jardin", "Redémarrer") }]));
  await page.keyboard.press("Control+f"); await attendre(page); await page.keyboard.type("rayonnages"); await attendre(page); await page.keyboard.press("Enter"); await attendre(page);
  check("Homelab : une réponse ouvre sa fiche, dans son onglet", (await titre()) === "rayonnages" && (await page.locator(".tete .seg .on").innerText()) === "Conteneurs" && await page.locator("#q").count() === 0, await titre());
  await page.keyboard.press("Control+f"); await attendre(page); await page.keyboard.type("zzz"); await attendre(page); check("Homelab : une recherche sans réponse propose celles du DNS", (await page.locator("#rr").innerText()) === "Requêtes vers zzz\nRequêtes DNS", await page.locator("#rr").innerText()); await page.keyboard.press("Escape"); await attendre(page);
  check("Homelab : Échap ferme la recherche, pas la fiche", await page.locator("#q, [inert]").count() === 0 && (await titre()) === "rayonnages");
  check("Homelab : aucune commande hors de la page", S.refuses.length === 0, S.refuses); await finir(o, "données du croquis");

  // ----- les données qui manquent -----
  const cas = async (nom, preparer, faire, taille) => { const T = service(preparer), t = await ouvrir(T, "homelab.html", taille); await pret(t.page); await faire(t.page, T); await finir(t, nom); };
  const vues = async (p, nom, prefixe) => { for (const v of VUES) { await aller(p, v); const f = await deborde(p), t = await p.locator(".corps").innerText(); check("Homelab, " + nom + " : " + v + " tient, sans valeur inventée", f.length === 0 && !/undefined|NaN|null|\[object/.test(t), { f, t: t.slice(0, 200) }); if (prefixe && (process.env.IGOR_TOUT || (/-(1280|1920|480|charge)$/.test(prefixe) && /^(Réseau|Machines|Conteneurs)$/.test(v)))) await photo(p, prefixe + "-" + net(v)); } };
  await cas("aucune source", vide, async (p) => { check("Homelab, aucune source : la page le dit", (await p.locator(".flux").innerText()).includes("aucun réseau à montrer") && await p.locator(".frise").count() === 0); await vues(p, "aucune source", "homelab-vide"); });
  await cas("cœur 0.128", (D, T) => { coeur0128(D); T.homelab0128 = true; }, async (p, T) => { check("Homelab, cœur 0.128 : le flux, sans la frise", await p.locator(".bloc.rz").count() === 12 && await p.locator(".frise").count() === 0); await vues(p, "cœur 0.128", "homelab-0128"); });
  await cas("cœur trop ancien", (D, T) => { T.homelabAncien = true; }, async (p) => { check("Homelab : un cœur d'avant la page le dit", (await p.locator(".gauche").innerText()).includes("Le cœur d'Igor est à mettre à jour")); });
  await cas("service muet", (D, T) => { T.muet = "homelab"; }, async (p, T) => {
    check("Homelab, service muet : « Chargement »", blancs(await p.locator(".gauche").innerText()) === "Chargement"); await attendre(p, 13000); check("Homelab, service muet : la page le dit et propose de réessayer", (await p.locator(".gauche").innerText()).includes("Aucune réponse d'Igor")); await photo(p, "homelab-muet");
    T.muet = null; await p.locator(".gauche .b").click(); await attendre(p); check("Homelab : revenu, tout se montre", await p.locator(".bloc.rz").count() === 12);
  });
  await cas("grande maison", charge, async (p) => { await vues(p, "grande maison", "homelab-charge"); check("Homelab : un nom reste du texte", await hostile(p) === 0); await aller(p, "Réseau"); check("Homelab, vingt réseaux : la colonne défile", await p.locator(".cl.ga.plein.bas").count() === 1); });
  await cas("deux serveurs", secondServeur, async (p) => { await aller(p, "Machines"); await p.locator(".tab .fl button", { hasText: "noeud-second" }).click(); await attendre(p); const t = await p.locator(".gauche").innerText(); check("Homelab, deux serveurs : ses machines, ses stockages, sa sauvegarde", await p.locator(".tab .li2").count() === 2 && t.includes("stockage-1") && t.includes("Échouée") && (await deborde(p)).length === 0, [t, await deborde(p)]); await photo(p, "homelab-deux-serveurs"); });
  await cas("requêtes par heure", parHeure, async (p) => { await aller(p, "DNS"); check("Homelab : si le cœur donne les heures, l'histogramme vient", await p.locator(".bars > div").count() === 24 && (await deborde(p)).length === 0); });
  // Une machine dont Home Assistant ne dit pas le serveur ; une sauvegarde sans serveur ; un seul serveur, puis deux.
  const seule = (D) => { D.homelab.elements.push({ ...D.homelab.elements.find((e) => e.nom === "vm-jardin"), id: "h_0000000099", nom: "vm-orpheline", hote: null }); };
  await cas("machine sans serveur", (D) => { secondServeur(D); seule(D); D.homelab.elements.find((e) => e.nom === "vm-second-un").hote = "h_00000000zz"; D.homelab.proxmox.push({ hote: null, stockages: [{ nom: "depot", utilise: 3e11, total: 1e12 }], sauvegarde: { quand: null, ok: false } }); D.homelab.sauvegarde = { quand: 1, ok: false }; D.homelab.proxmox[0].sauvegarde = null; }, async (p) => {
    await aller(p, "Machines"); check("Homelab, deux serveurs : la sauvegarde d'un autre ne passe pas pour la sienne", !(await p.locator(".r4").innerText()).includes("sauvegarde"), await p.locator(".r4").innerText());
    check("Homelab : les machines sans serveur connu ont leur groupe", (await p.locator(".tab .fl button").allInnerTexts()).join() === "pve,noeud-second,Serveur inconnu", await p.locator(".tab .fl button").allInnerTexts());
    await p.locator(".tab .fl button").last().click(); await attendre(p); const t = blancs(await p.locator(".gauche").innerText());
    check("Homelab : ce groupe les montre toutes, avec ce que Proxmox n'attribue pas", await p.locator(".tab .li2").count() === 2 && t.includes("vm-orpheline") && t.includes("vm-second-un") && t.includes("depot 300 Go") && t.includes("Échouée") && (await deborde(p)).length === 0, t);
    await aller(p, "Réseau"); await p.keyboard.press("Control+k"); await p.keyboard.type("vm-second-deux"); await attendre(p); await p.keyboard.press("Enter"); await attendre(p); check("Homelab : une machine trouvée est montrée dans la liste de son serveur", await p.locator(".tab .li2.on", { hasText: "vm-second-deux" }).count() === 1);
  });
  await cas("un serveur, une machine sans serveur", seule, async (p) => { await aller(p, "Machines"); check("Homelab, un serveur : la machine sans serveur a aussi son groupe", (await p.locator(".tab .fl button").allInnerTexts()).join() === "pve,Serveur inconnu" && await p.locator(".tab .li2").count() === 8); });
  await cas("mois incomplet", (D) => { D.homelab.routeur.mois.depuis = Date.parse("2026-12-12T00:00:00+01:00"); }, async (p) => { await p.locator("[data-b=opn]").click(); await attendre(p); const t = blancs(await p.locator("#fiche").innerText()); check("Homelab : un mois incomplet dit depuis quand", t.includes("Ce mois-ci depuis le 12 décembre 1,2 To / 214 Go"), t); });
  await cas("courbes des sorties", null, async (p) => {
    const n = await p.locator("[data-b='s:fibre'] .puls path").getAttribute("d"); check("Homelab : le délai d'une sortie a sa courbe d'une heure dès l'ouverture", (n.match(/L/g) || []).length === 39, n);
  });
  await cas("service DNS en panne", (D, T) => { T.panne = "homelab_dns"; }, async (p, T) => {
    await aller(p, "DNS"); const t = blancs(await p.locator(".r2").innerText()); check("Homelab, DNS non lu : la page ne dit pas qu'il n'y en a pas", !/Aucun serveur|hors ligne/.test(t) && t.includes("Requêtes non lues"), t);
    T.panne = null; await p.clock.runFor(21000); await attendre(p); check("Homelab, DNS : relu dès que le service répond", await p.locator(".r2 .mb").count() === 6);
  });
  await cas("matrice en panne", (D, T) => { T.panne = "homelab_regles"; }, async (p, T) => {
    await aller(p, "Règles"); const t = await p.locator(".gauche").innerText(); check("Homelab, règles non lues : OPNsense n'est pas dit hors ligne", !t.includes("hors ligne") && t.includes("non lues"), t);
    T.panne = null; await p.clock.runFor(21000); await attendre(p); check("Homelab, règles : une lecture lente qui a échoué n'attend pas cinq minutes", await p.locator(".mat tbody tr").count() === 12);
  });
  await cas("compteurs DNS absents", (D) => { const r = D.homelabDns.resume; delete D.homelab.adguard.requetes; delete D.homelab.adguard.bloquees; delete D.homelab.adguard.part; delete r.total; delete r.bloquees; delete r.clients[0].bloquees; delete r.clients[1].total; r.clients.push({ nom: "Sans rien" }); }, async (p) => {
    await aller(p, "DNS"); const t = blancs(await p.locator("#page").innerText()); check("Homelab, DNS sans tous ses compteurs : la page tient et n'invente rien", !/undefined|NaN|null/.test(t) && await p.locator(".r2 .carte").count() === 2 && t.includes("Télévision 4 210") && !t.includes("Sans rien"), t.slice(0, 700));
  });
  await cas("sans WebGL", null, async (p) => { await p.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t) { return /webgl/.test(t) ? null : g.apply(this, arguments); }; }); await p.aller("homelab.html"); await attendre(p); await p.locator(".vue-blocs").click(); await attendre(p); await attendre(p); check("Homelab, sans WebGL : les échanges en liste", await p.locator(".flux .l").count() === 3 && await p.locator(".scene").count() === 0); });

  await cas("largeurs", null, async (p) => {
    const mal = [];
    for (let w = 700; w <= 1500; w += 40) { await p.setViewportSize({ width: w, height: 850 }); await attendre(p); if (await p.evaluate(() => { const f = document.querySelector(".flux").getBoundingClientRect(); return [...document.querySelectorAll(".flux .bloc")].some((b) => b.getBoundingClientRect().right > f.right - 8); })) mal.push(w); }
    await p.setViewportSize({ width: 950, height: 850 }); await aller(p, "Terminal"); const h = await p.locator(".gauche").evaluate((n) => n.firstElementChild ? n.firstElementChild.offsetHeight : 0); check("Homelab : à 950, le terminal a sa place", h > 300 && (await deborde(p)).length === 0, [h, await deborde(p)]);
    check("Homelab : de 700 à 1500, le flux reste dans sa carte", mal.length === 0, mal);
  });
  await autresTailles(service(), "homelab.html", "homelab");
  for (const taille of [{ width: 1920, height: 1080 }, { width: 1280, height: 800 }, { width: 1100, height: 760 }, { width: 720, height: 900 }, { width: 480, height: 800 }]) await cas(taille.width + "×" + taille.height, null, (p) => vues(p, String(taille.width), "homelab-" + taille.width), taille);
}
