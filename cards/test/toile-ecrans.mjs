// Essai des écrans du mur (équipe B1, croquis 126 à 129) : accueil, Maison, Explorer, Récents, Nuit, minuteurs,
// gestes « le doigt pousse », rangée d'indication, retour seul après 2 min, et le retour à l'accueil d'un seul
// toucher depuis tout état. Captures 1080×1920 de chaque écran dans cards/test/sortie/.
//   node cards/test/toile-ecrans.mjs
// Le fond de carte (mapbox-gl) n'est pas rendu ici : la carte de l'Explorer est essayée sans son moteur.
// Les écrans se rejoignent par la barre (Maison), l'accueil (Explorer) et le glisser ; l'essai passe par l'API de l'écran.
const aller = (page, nom) => page.evaluate((n) => document.querySelector("igor-toile").veille.aller(n), nom).then(() => page.waitForTimeout(300));
import { playwright, check, bilan, ouvrirMur, mode, dansToile, toucher, attendre, capture, accueil, avancer, ACCUEIL, RECENTS } from "./toile-banc.mjs";

const { chromium } = playwright();
const browser = await chromium.launch();
const ecran = (page) => dansToile(page, (r) => { const e = r.querySelector(".ecrans"); return e.hidden ? "caché" : e.dataset.tiroir || e.dataset.ecran; });
const glisser = async (page, x1, y1, x2, y2) => { await page.mouse.move(x1, y1); await page.mouse.down(); await page.mouse.move(x2, y2, { steps: 10 }); await page.mouse.up(); await page.waitForTimeout(400); };
const OK_AGIR = (b) => (b.confirme || b.jeton !== "w".repeat(22) ? [200, { ok: true, message: "Fait." }] : [200, { ok: false, confirmer: "Déverrouiller Serrure ?" }]);

// ----- l'accueil -----
{
  const { page, site, context } = await ouvrirMur(browser, { recents: RECENTS, agir: OK_AGIR, meteo: { etat: "ok", lieu: { id: "maison", nom: "Maison" }, meteo: { maintenant: { temp: 8, code: 2 }, heures: Array.from({ length: 12 }, (_, i) => ({ t: new Date(Date.now() + i * 3600000).toISOString(), temp: 8 + (i % 4), code: 2, pluieProba: i === 5 ? 70 : 0 })) } } });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  await page.waitForTimeout(800);
  check("veille : l'accueil des écrans du mur", (await ecran(page)) === "accueil");
  const texte = await dansToile(page, (r) => r.querySelector(".pan.accueil").textContent);
  check("accueil : météo heure par heure", texte.includes("8°") && texte.includes("70 %"));
  check("accueil : passages de l'arrêt le plus proche", texte.includes("Gare Centre") && texte.includes("Hôtel de ville"));
  check("accueil : agenda du jour", texte.includes("Dentiste") && texte.includes("journée"));
  check("accueil : la pièce épinglée", texte.includes("La météo de la semaine"));
  check("accueil : en bas, Tout éteindre, Minuteur, Rappel et l'emplacement du mini-lecteur", await dansToile(page, (r) => !!r.querySelector(".pan.accueil .bas .eteindre") && !!r.querySelector(".bas .minuteur") && !!r.querySelector(".bas .rappel") && !!r.querySelector(".bas .lecteur")));
  check("accueil : plus de bascule Maison/Travail ni de rangée « ‹ Maison · Récents · Explorer › » (tâche 12)", await dansToile(page, (r) => !r.querySelector(".bascule") && !r.querySelector(".rangee")));
  await capture(page, "ecrans-accueil.png");
  await toucher(page, (r) => r.querySelector(".bas .eteindre"));
  await page.waitForTimeout(300);
  check("« Tout éteindre » passe par un jeton ⚡", site.agirs.length === 1 && site.agirs[0][0].jeton === ACCUEIL.allumes.jeton);
  // Minuteurs multiples.
  await toucher(page, (r) => r.querySelector(".bas .minuteur"));
  await toucher(page, (r) => [...r.querySelectorAll(".panneau-min .durees button")][1]);
  await toucher(page, (r) => [...r.querySelectorAll(".panneau-min .durees button")][2]);
  check("deux minuteurs tournent", (await dansToile(page, (r) => r.querySelectorAll(".panneau-min .m").length)) === 2);
  await capture(page, "ecrans-minuteurs.png");
  await accueil(page);
  check("Accueil (panneau Minuteur ouvert) : fermé", await dansToile(page, (r) => r.querySelector(".panneau-min").hidden));
  check("les minuteurs restent affichés à l'accueil", (await dansToile(page, (r) => r.querySelectorAll(".minuteurs-cours span").length)) === 2);
  // Rappel : le champ prérempli.
  await toucher(page, (r) => r.querySelector(".bas .rappel"));
  check("« Rappel » ouvre la demande, préremplie", (await dansToile(page, (r) => r.querySelector(".demander .champ").value)) === "Rappelle-moi ");
  await accueil(page);

  // ----- les gestes : le doigt pousse -----
  await glisser(page, 900, 900, 200, 920);
  check("glisser vers la gauche : l'Explorer", (await ecran(page)) === "explorer");
  const ex = await dansToile(page, (r) => r.querySelector(".pan.explorer").textContent);
  check("Explorer : les passages en haut", ex.includes("Gare Centre"));
  await toucher(page, (r) => [...r.querySelectorAll(".raccourcis button")].find((b) => b.textContent === "Boulangeries"));
  await page.waitForTimeout(600);
  check("Explorer : un raccourci liste les lieux autour de la maison", (await dansToile(page, (r) => r.querySelector(".resultats").textContent)).includes("Boulangerie du Marché"));
  await toucher(page, (r) => r.querySelector(".resultats button"));
  check("Explorer : la fiche du lieu", (await dansToile(page, (r) => r.querySelector(".feuille .tete .n").textContent)) === "Boulangerie du Marché");
  await toucher(page, (r) => [...r.querySelectorAll(".feuille button")].find((b) => b.textContent === "Envoyer au téléphone"));
  await page.waitForTimeout(300);
  check("« Envoyer au téléphone » : la position et le nom partent au site", site.envois.length === 1 && site.envois[0].lat === 45.7601 && site.envois[0].nom === "Boulangerie du Marché");
  await toucher(page, (r) => r.querySelector(".feuille .tete .x"));
  check("Explorer : la croix ferme la fiche, la recherche revient", await dansToile(page, (r) => r.querySelector(".feuille").hidden && !r.querySelector(".cherche").hidden));
  // Recherche par le clavier flottant.
  await toucher(page, (r) => r.querySelector(".cherche textarea"));
  check("Explorer : la recherche ouvre le clavier flottant", await dansToile(page, (r) => !r.querySelector("igor-clavier").hidden));
  await page.evaluate(() => { const c = document.querySelector("igor-toile").shadowRoot.querySelector(".cherche textarea"); c.value = "pharma"; c.dispatchEvent(new CustomEvent("valider")); });
  await page.waitForTimeout(300);
  check("Explorer : la recherche trouve par le nom", (await dansToile(page, (r) => r.querySelector(".resultats").textContent)).includes("Pharmacie Centrale"));
  await capture(page, "ecrans-explorer.png");
  await glisser(page, 600, 900, 100, 900);
  check("sur l'Explorer, glisser au milieu reste à la carte", (await ecran(page)) === "explorer");
  await glisser(page, 30, 900, 800, 900);
  check("depuis le bord gauche : retour à l'accueil", (await ecran(page)) === "accueil");
  await glisser(page, 200, 900, 900, 880);
  check("glisser vers la droite : la Maison", (await ecran(page)) === "maison");
  await page.waitForTimeout(400);
  // ----- la Maison -----
  const m = await dansToile(page, (r) => r.querySelector(".pan.maison").textContent);
  check("Maison : une tuile par pièce et « Réseau et home lab »", m.includes("Salon") && m.includes("Entrée") && m.includes("Réseau et home lab"));
  check("Maison : le résumé d'une pièce (« 1 lumière allumée »)", m.includes("1 lumière allumée"));
  await capture(page, "ecrans-maison.png");
  await toucher(page, (r) => r.querySelector('.pieces .piece-tuile[data-piece="salon"]'));
  await page.waitForTimeout(300);
  const m2 = await dansToile(page, (r) => r.querySelector(".pan.maison").textContent);
  check("Maison : la pièce ouvre ses commandes en grand (onglets et gestes de groupe)", m2.includes("Lumières") && m2.includes("Volets") && m2.includes("Télé et son") && m2.includes("Tout éteindre") && m2.includes("Tout à 30 %"));
  check("Maison : les appareils de la pièce en tuiles, avec leur état", await dansToile(page, (r) => { const t = r.querySelector('.pan.maison .app[data-entite="light.salon"] .tuile'); return !!t && /allumé · 60 %/.test(t.textContent) && t.getBoundingClientRect().height >= 56; }));
  await toucher(page, (r) => r.querySelector('.pieces .piece-tuile[data-piece="entree"]'));
  await page.waitForTimeout(300);
  check("Maison : l'entrée ouvre l'onglet Sécurité", (await dansToile(page, (r) => r.querySelector(".onglets button.on").textContent)) === "Sécurité");
  await toucher(page, (r) => r.querySelector('.app[data-entite="lock.entree"] .tuile'));
  await page.waitForTimeout(200);
  await toucher(page, (r) => [...r.querySelectorAll('.app[data-entite="lock.entree"] button')].find((b) => b.textContent === "Déverrouiller"));
  await page.waitForTimeout(300);
  check("action lourde : une question de confirmation", (await dansToile(page, (r) => r.querySelector(".pan.maison .p-confirmer") ? r.querySelector(".pan.maison .p-confirmer").textContent : "")).includes("Déverrouiller Serrure ?"));
  await capture(page, "ecrans-maison-confirmer.png");
  await toucher(page, (r) => r.querySelector(".pan.maison .p-confirmer .oui"));
  await page.waitForTimeout(300);
  check("un toucher de confirmation, puis l'action (confirme)", site.agirs.at(-1)[0].confirme === true);
  await toucher(page, (r) => r.querySelector('.pieces .piece-tuile[data-piece="reseau"]'));
  await page.waitForTimeout(300);
  const res = await dansToile(page, (r) => r.querySelector(".pan.maison .liste").textContent);
  check("Réseau et home lab : une phrase et les trois demandes prêtes", res.includes("Rien à signaler") && res.includes("Les machines") && res.includes("Le schéma réseau") && res.includes("Ce qui consomme"));
  await capture(page, "ecrans-reseau.png");
  await accueil(page);
  check("Accueil (Maison) : un toucher ramène l'accueil", (await mode(page)) === "veille" && (await ecran(page)) === "accueil");

  // ----- les Récents -----
  await glisser(page, 540, 1200, 560, 600);
  check("glisser vers le haut : les Récents", (await ecran(page)) === "recents");
  check("Récents : les compositions de la semaine", (await dansToile(page, (r) => r.querySelectorAll(".tiroir .rec").length)) === 2);
  await capture(page, "ecrans-recents.png");
  await toucher(page, (r) => r.querySelectorAll(".tiroir .rec")[1].querySelector("button"));
  await page.waitForTimeout(300);
  check("Rouvrir : la toile montre le plan, sans demander à Igor", (await mode(page)) === "toile" && site.rouverts.length === 1 && site.demandes.length === 0);
  check("le plan rouvert est dessiné", (await dansToile(page, (r) => r.querySelector(".phrase").textContent)) === "Les prochains bus.");
  await accueil(page);
  await aller(page, "recents");
  await page.waitForTimeout(500);
  await toucher(page, (r) => [...r.querySelectorAll(".tiroir .rec")[1].querySelectorAll("button")].find((b) => b.textContent === "Épingler"));
  await page.waitForTimeout(300);
  check("Épingler : vers l'accueil", site.gestesRecents.some(([q, b]) => q === "epingle" && b.oui === true));
  await toucher(page, (r) => [...r.querySelectorAll(".tiroir .rec")[0].querySelectorAll("button")].find((b) => b.textContent === "Refaire avec Igor"));
  await page.waitForTimeout(300);
  check("Refaire avec Igor : la même question, un nouveau tour", site.demandes.length === 1 && site.demandes[0].question === "La météo de la semaine");

  // ----- retour à l'accueil d'un toucher, depuis tout état -----
  const etats = {
    "la toile (une réponse)": async () => {},
    "la Maison": async () => { await accueil(page); await toucher(page, (r) => [...r.querySelectorAll(".barre button")].find((b) => b.textContent.trim() === "Maison")); },
    "l'Explorer, clavier ouvert": async () => { await accueil(page); await aller(page, "explorer"); await toucher(page, (r) => r.querySelector(".cherche textarea")); },
    "les Récents": async () => { await accueil(page); await aller(page, "recents"); },
    "le panneau Minuteur": async () => { await accueil(page); await toucher(page, (r) => r.querySelector(".bas .minuteur")); },
    "la demande, clavier ouvert": async () => { await toucher(page, (r) => r.querySelector(".barre .demande")); },
  };
  for (const [nom, aller] of Object.entries(etats)) {
    await aller();
    await page.waitForTimeout(200);
    await accueil(page);
    await page.waitForTimeout(350);
    const ok = (await mode(page)) === "veille" && (await ecran(page)) === "accueil" && (await dansToile(page, (r) => r.querySelector("igor-clavier").hidden && !r.querySelector(".demander").offsetParent && r.querySelector(".panneau-min").hidden && !r.querySelector(".tiroir").classList.contains("ouvert")));
    check("Accueil depuis " + nom + " : l'accueil, d'un seul toucher", ok);
  }
  check("aucune erreur dans la page", !site.erreurs);
  await context.close();
}

// ----- retour seul à l'accueil après 2 min -----
{
  const { page, site, context } = await ouvrirMur(browser, { horloge: Date.now() });
  await avancer(page, 3000, 500);
  await toucher(page, (r) => [...r.querySelectorAll(".barre button")].find((b) => b.textContent.trim() === "Maison"));
  await avancer(page, 60000, 5000);
  check("après 1 min sans toucher : toujours la Maison", (await ecran(page)) === "maison");
  await avancer(page, 65000, 5000);
  check("après 2 min sans toucher : l'accueil, seul", (await ecran(page)) === "accueil");
  check("aucune erreur dans la page (horloge)", !site.erreurs);
  await context.close();
}

// ----- la nuit -----
{
  const nuit = { ...ACCUEIL, nuit: { active: true, eteindre: false, reveil: Date.now() + 7 * 3600000, restes: [{ entite: "light.couloir", nom: "Couloir", etat: "on", jeton: "N".repeat(22) }, { entite: "cover.salon", nom: "Volet du salon", etat: "open", jeton: "V".repeat(22) }] } };
  const { page, site, context } = await ouvrirMur(browser, { accueil: nuit, agir: () => [200, { ok: true, message: "Fait." }] });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  await page.waitForTimeout(1200);
  check("nuit : l'heure, le réveil, ce qui est resté allumé", await dansToile(page, (r) => { const n = r.querySelector(".nuit"); return !n.hidden && n.textContent.includes("Réveil") && n.textContent.includes("Couloir") && n.textContent.includes("Volet du salon"); }));
  check("nuit : « Accueil » reste visible", await dansToile(page, (r) => { const b = r.querySelector(".barre .accueil").getBoundingClientRect(); return b.height >= 64 && b.bottom <= 1920; }));
  await capture(page, "ecrans-nuit.png");
  await toucher(page, (r) => [...r.querySelectorAll(".nuit .restes button")].find((b) => b.textContent === "Éteindre"));
  await page.waitForTimeout(300);
  check("nuit : le bouton éteint ce qui est resté allumé (jeton)", site.agirs.length === 1 && site.agirs[0][0].jeton === "N".repeat(22));
  await page.mouse.click(540, 300);
  await page.waitForTimeout(300);
  check("nuit : un toucher réveille (les écrans pour 30 s)", await dansToile(page, (r) => r.querySelector(".nuit").hidden));
  site.accueil = { ...nuit, nuit: { ...nuit.nuit, eteindre: true } };
  await page.evaluate(() => document.querySelector("igor-toile").shadowRoot.querySelector(".nuit").dispatchEvent(new Event("x")));
  await page.waitForTimeout(31000);
  check("maison éteinte depuis le délai : l'écran passe au noir", await dansToile(page, (r) => { const n = r.querySelector(".nuit"); return !n.hidden && n.classList.contains("noir"); }));
  await capture(page, "ecrans-nuit-noir.png");
  await page.mouse.click(540, 600);
  await page.waitForTimeout(300);
  check("noir : un toucher montre la nuit", await dansToile(page, (r) => { const n = r.querySelector(".nuit"); return !n.hidden && !n.classList.contains("noir"); }));
  await accueil(page);
  await page.waitForTimeout(300);
  check("Accueil depuis la nuit : l'accueil, d'un seul toucher", await dansToile(page, (r) => r.querySelector(".nuit").hidden && r.querySelector(".ecrans").dataset.ecran === "accueil"));
  check("aucune erreur dans la page (nuit)", !site.erreurs);
  await context.close();
}

// ----- les pièces explorer et passages, les boutons de réponse, /service confirmé -----
{
  const plan = {
    v: 1, phrase: "Voici la carte et les passages.", niveau: 2, raison: "composé par Igor",
    pieces: [
      { id: "pEx00000007", type: "explorer", sorte: "native", titre: "Carte", ref: { centre: "maison" }, donnees: { centre: { lat: 45.76, lon: 4.84 }, zoom: 14, maison: true }, boutons: [{ id: "b3", libelle: "Plein écran", genre: "ouvrir", cible: { ecran: "explorer" } }] },
      { id: "pEx00000020", type: "passages", sorte: "native", titre: "Gare Centre", ref: { arret: "habituel" }, donnees: { arret: { nom: "Gare Centre", sorte: "station" }, departs: [{ mode: "bus", ligne: "4", direction: "Hôtel de ville", min: 3, retard: 2 }] } },
    ],
    suite: [{ id: "b1", libelle: "Et demain ?", genre: "demande", texte: "Et demain ?" }, { id: "b2", libelle: "Les horaires du soir", genre: "demande", texte: "Les horaires du soir" }],
  };
  const { page, site, context } = await ouvrirMur(browser, { etat: { mode: "toile", version: 1, plan } });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "toile");
  await page.waitForTimeout(800);
  check("pièce explorer native (plus de repli)", await dansToile(page, (r) => !!r.querySelector("igor-piece-explorer") && !r.querySelector("igor-piece-absente")));
  check("pièce passages native", await dansToile(page, (r) => { const p = r.querySelector("igor-piece-passages"); return !!p && p.shadowRoot.textContent.includes("Hôtel de ville"); }));
  check("boutons de réponse juste au-dessus de la barre", await dansToile(page, (r) => { const s = r.querySelector(".suite").getBoundingClientRect(), b = r.querySelector(".barre").getBoundingClientRect(); return r.querySelectorAll(".suite button").length === 2 && s.bottom <= b.top && b.top - s.bottom < 80; }));
  await capture(page, "ecrans-pieces.png");
  await toucher(page, (r) => [...r.querySelectorAll(".piece button")].find((b) => b.textContent === "Plein écran"));
  await page.waitForTimeout(500);
  check("« Plein écran » ouvre l'écran Explorer", (await mode(page)) === "veille" && (await ecran(page)) === "explorer");
  // /service : une action lourde demande une confirmation (site-hass.js, 409 → window.IgorConfirmer).
  const fini = page.evaluate(() => window.IgorSite.hass().callService("lock", "unlock", {}, { entity_id: "lock.entree" }).then(() => "ok", (e) => e.message));
  await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".confirmer"));
  check("/service : la question de confirmation s'affiche", (await dansToile(page, (r) => r.querySelector(".confirmer").textContent)).includes("Ouvrir la serrure ?"));
  await capture(page, "ecrans-service-confirmer.png");
  await toucher(page, (r) => r.querySelector(".confirmer button.rouge"));
  check("/service : confirmé, la même demande repart avec confirme", (await fini) === "ok" && site.services.length === 2 && site.services[1].confirme === true);
  check("aucune erreur dans la page (pièces)", !site.erreurs);
  await context.close();
}

await browser.close();
process.exit(bilan() ? 1 : 0);
