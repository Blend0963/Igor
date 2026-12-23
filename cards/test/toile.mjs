// Essai de la page de la toile du mur (T8) : verrou, alarme, veille, toile, barre du bas.
// Exigence : tactile seul, portrait 1080×1920, jamais bloqué (« Accueil » ramène toujours la veille).
//   node cards/test/toile.mjs
import { playwright, check, bilan, ouvrirMur, mode, dansToile, toucher, centre, attendre, avancer, capture, accueil, PLAN_DEUX } from "./toile-banc.mjs";

const { chromium } = playwright();
const browser = await chromium.launch();

// ---------- verrou ----------
{
  const { page, site, context } = await ouvrirMur(browser, { etat: { mode: "verrou", version: 3 }, horloge: new Date("2026-12-12T21:47:00") });
  await avancer(page, 3000);
  check("verrou : la page affiche le mode verrou", (await mode(page)) === "verrou");
  const txt = await dansToile(page, (r) => r.querySelector(".verrou").innerText);
  check("verrou : l'heure, la date et « Verrouillé »", txt.includes("21:47") && /samedi 12 décembre/i.test(txt) && txt.includes("Verrouillé"));
  check("verrou : aucun bouton visible", await dansToile(page, (r) => [...r.querySelectorAll("button")].every((b) => !b.offsetParent)));
  check("verrou : ni barre du bas, ni veille, ni pièce", await dansToile(page, (r) => !r.querySelector(".barre").offsetParent && !r.querySelector(".pile .piece") && !r.querySelector("igor-standby-card")));
  check("verrou : l'œil est fermé", await dansToile(page, (r) => !!r.querySelector(".verrou .oeil.ferme")));
  await capture(page, "toile-verrou.png");
  await avancer(page, 61000, 2000);
  check("verrou : noir après 60 s sans toucher", await dansToile(page, (r) => r.querySelector(".verrou").classList.contains("noir")));
  await capture(page, "toile-verrou-noir.png");
  await page.mouse.click(540, 960);
  await avancer(page, 200, 100);
  check("verrou : l'heure revient au toucher", await dansToile(page, (r) => !r.querySelector(".verrou").classList.contains("noir")));
  check("verrou : aucune erreur dans la page", !site.erreurs);
  await context.close();
}

// ---------- alarme ----------
{
  const { page, context } = await ouvrirMur(browser, { etat: { mode: "alarme", version: 4 }, horloge: new Date("2026-12-12T21:47:00") });
  await avancer(page, 3000);
  check("alarme : « ALARME » en plein écran", (await mode(page)) === "alarme" && (await dansToile(page, (r) => r.querySelector(".alarme").innerText.trim())) === "ALARME");
  const boite = await centre(page, (r) => r.querySelector(".alarme"));
  check("alarme : tout l'écran", boite && boite.w >= 1080 && boite.h >= 1920);
  check("alarme : aucun bouton visible", await dansToile(page, (r) => [...r.querySelectorAll("button")].every((b) => !b.offsetParent)));
  await capture(page, "toile-alarme.png");
  await context.close();
}

// ---------- plus de réponse du site pendant 30 s : verrou ----------
{
  const { page, site, context } = await ouvrirMur(browser, { etat: { mode: "toile", version: 5, plan: PLAN_DEUX }, horloge: new Date("2026-12-12T15:00:00") });
  await avancer(page, 3000);
  check("toile : le plan est affiché", (await mode(page)) === "toile");
  site.muet = true;
  await avancer(page, 20000, 2000);
  check("silence de 20 s : encore la toile", (await mode(page)) === "toile");
  await avancer(page, 12000, 2000);
  check("silence de plus de 30 s : verrou", (await mode(page)) === "verrou");
  check("silence : les dernières données ne restent pas affichées", await dansToile(page, (r) => !r.querySelector(".pile .piece") && !r.querySelector("igor-standby-card")));
  site.muet = false;
  await avancer(page, 3000);
  check("le site répond de nouveau : la toile revient", (await mode(page)) === "toile");
  // Renouvellement de la session toutes les 5 min, et refus : un bandeau « Reconnexion… », la page reste (0.94.1).
  const avant = site.renouvellements;
  await avancer(page, 5 * 60000, 5000);
  check("la session est renouvelée toutes les 5 min", site.renouvellements === avant + 1);
  site.renouveler = 401;
  await avancer(page, 5 * 60000, 5000);
  await avancer(page, 3000, 500);
  // Ici le site répond encore à la sonde : la page voit la session revenue et se recharge sur elle-même.
  await page.waitForTimeout(500);
  check("renouvellement refusé : la page ne part jamais sur /ouvrir (lien mort), elle reste sur la page du mur", await page.evaluate(() => location.pathname.startsWith("/site/app/mur") && location.pathname !== "/site/app/mur/ouvrir"));
  await context.close();
}

// ---------- toile : deux pièces, injection, glisser, Accueil ----------
{
  const plan = { phrase: "Trois pièces.", niveau: 2, raison: "essai", pieces: [
    { type: "tableau", titre: "Piège", colonnes: ["Nom", "Prix"], lignes: [["<img src=x onerror=alert(1)>", 3], ["b", 1]] },
    { type: "texte", titre: "Deuxième", corps: "Un texte <b>pas gras</b>." },
    { type: "calculatrice", expression: "2+3×4" },
  ] };
  const { page, site, context } = await ouvrirMur(browser, { etat: { mode: "toile", version: 6, plan } });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "toile");
  await page.waitForTimeout(600);
  const types = await dansToile(page, (r) => [...r.querySelectorAll(".pile .piece")].map((p) => p.dataset.type).join(","));
  check("3 pièces s'affichent dans l'ordre", types === "tableau,texte,calculatrice");
  check("la phrase du plan est affichée", (await dansToile(page, (r) => r.querySelector(".phrase").textContent)) === "Trois pièces.");
  const cellule = await dansToile(page, (r) => { const t = r.querySelector(".piece[data-type=tableau] .contenu > *"); return t.shadowRoot.querySelector("td").textContent; });
  check("une cellule en HTML est affichée littéralement", cellule === "<img src=x onerror=alert(1)>");
  check("aucun élément img n'est créé", await page.evaluate(() => { const all = []; (function walk(n) { n.querySelectorAll("*").forEach((e) => { all.push(e); if (e.shadowRoot) walk(e.shadowRoot); }); })(document); return !all.some((e) => e.localName === "img" && e.getAttribute("src") === "x"); }));
  check("aucune alerte ouverte", !site.dialogues);
  check("le texte du plan n'est pas interprété", await dansToile(page, (r) => { const t = r.querySelector(".piece[data-type=texte] .contenu > *"); return !t.shadowRoot.querySelector("b") && t.shadowRoot.textContent.includes("<b>pas gras</b>"); }));
  check("chaque pièce a sa croix", (await dansToile(page, (r) => r.querySelectorAll(".pile .piece .fermer").length)) === 3);
  // Glisser la 2e pièce vers le bas, par sa poignée.
  const p2 = await centre(page, (r) => r.querySelectorAll(".pile .piece .tete")[1]);
  await page.mouse.move(p2.x, p2.y); await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(p2.x, p2.y + i * 30);
  await page.mouse.up();
  await page.waitForTimeout(600);
  const restent = await dansToile(page, (r) => [...r.querySelectorAll(".pile .piece")].map((p) => p.dataset.type).join(","));
  check("glisser la 2e vers le bas la retire", restent === "tableau,calculatrice");
  check("un geste sur la toile prévient le site (touche)", site.touches >= 1);
  // Un petit glissement ne ferme pas.
  const p1 = await centre(page, (r) => r.querySelectorAll(".pile .piece .tete")[0]);
  await page.mouse.move(p1.x, p1.y); await page.mouse.down(); await page.mouse.move(p1.x, p1.y + 40); await page.mouse.up();
  await page.waitForTimeout(500);
  check("un petit glissement ne ferme pas la pièce", (await dansToile(page, (r) => r.querySelectorAll(".pile .piece").length)) === 2);
  // La croix ferme.
  await toucher(page, (r) => r.querySelectorAll(".pile .piece .fermer")[1]);
  await page.waitForTimeout(500);
  check("la croix ferme la pièce", (await dansToile(page, (r) => [...r.querySelectorAll(".pile .piece")].map((p) => p.dataset.type).join(","))) === "tableau");
  // Accueil depuis une pièce ouverte.
  await accueil(page);
  check("Accueil (pièce ouverte) : un toucher ramène la veille", (await mode(page)) === "veille");
  await page.waitForTimeout(2600);
  check("le même plan, redonné par le site, ne revient pas après Accueil", (await mode(page)) === "veille");
  site.etat = { mode: "toile", version: 7, plan: PLAN_DEUX };
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "toile", 5000);
  check("un nouveau plan rouvre la toile", (await mode(page)) === "toile");
  await context.close();
}

// ---------- captures, compteur, cibles, Demander à Igor ----------
{
  const { page, site, context } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 } });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  await page.waitForTimeout(1500);
  check("veille : les écrans du mur (accueil) remplacent la carte de veille", await dansToile(page, (r) => !!r.querySelector(".ecrans") && !r.querySelector(".ecrans").hidden && r.querySelector(".ecrans").dataset.ecran === "accueil"));
  check("veille : « Accueil » est visible en bas", await dansToile(page, (r) => { const b = r.querySelector(".barre .accueil").getBoundingClientRect(); return b.bottom <= 1920 && b.top > 1600 && b.height >= 64; }));
  // 0.90.0 (croquis 134) : le compteur du jour a quitté la barre (il reste dans Réglages › Le mur).
  check("le compteur du jour n'est plus dans la barre", await dansToile(page, (r) => !r.querySelector(".barre .compteur") && !/Aujourd'hui|plafond/.test(r.querySelector(".barre").textContent)));
  check("« Demander à Igor » est tout à droite de la barre", await dansToile(page, (r) => { const b = r.querySelector(".barre").getBoundingClientRect(), d = r.querySelector(".barre .demande").getBoundingClientRect(); return b.right - d.right <= 24 && [...r.querySelectorAll(".barre .gauche > button")].every((x) => x.hidden || x.getBoundingClientRect().right <= d.left); }));
  await capture(page, "toile-veille.png");

  site.etat = { mode: "toile", version: 2, plan: PLAN_DEUX };
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "toile", 5000);
  await page.waitForTimeout(2500);
  await capture(page, "toile-deux-pieces.png");
  // Toutes les cibles font au moins 64 px (la zone touchée : une pièce dessinée plus petite l'agrandit par un ::after ou un ::before).
  const petites = await page.evaluate(() => {
    const out = [];
    (function walk(root) {
      root.querySelectorAll("*").forEach((e) => {
        if (e.shadowRoot) walk(e.shadowRoot);
        if (!(e.localName === "button" || e.getAttribute("role") === "button" || e.localName === "th")) return;
        const r = e.getBoundingClientRect(), b = { width: r.width, height: r.height };
        ["::before", "::after"].forEach((q) => { const c = getComputedStyle(e, q); if (c.content !== "none" && c.position === "absolute" && parseFloat(c.top) < 0 && parseFloat(c.bottom) < 0) { b.height = Math.max(b.height, parseFloat(c.height)); b.width = Math.max(b.width, parseFloat(c.width)); } });
        if (b.width && b.height && (b.height < 64 || b.width < 64)) out.push(e.localName + "." + e.className + " " + Math.round(b.width) + "×" + Math.round(b.height) + " « " + e.textContent.trim().slice(0, 20) + " »");
      });
    })(document.querySelector("igor-toile").shadowRoot);
    return out;
  });
  check("toutes les cibles font au moins 64 px" + (petites.length ? " (" + petites.join(" ; ") + ")" : ""), petites.length === 0);
  check("aucune règle au survol (:hover) dans la toile", await page.evaluate(() => { let n = 0; (function walk(root) { root.querySelectorAll("style").forEach((s) => { if (s.textContent.includes(":hover")) n++; }); root.querySelectorAll("*").forEach((e) => { if (e.shadowRoot && /^igor-(toile|piece|clavier)/.test(e.localName)) walk(e.shadowRoot); }); })(document.querySelector("igor-toile").shadowRoot); return n === 0; }));

  // Appui long sur une ligne du tableau : menu, puis Accueil.
  const ligne = await page.evaluate(() => { const t = document.querySelector("igor-toile").shadowRoot.querySelector(".piece[data-type=tableau] .contenu > *"); const tr = t.shadowRoot.querySelectorAll("tbody tr")[2]; const b = tr.getBoundingClientRect(); return { x: b.left + 200, y: b.top + b.height / 2 }; });
  await page.mouse.move(ligne.x, ligne.y); await page.mouse.down(); await page.waitForTimeout(900); await page.mouse.up();
  await page.waitForTimeout(300);
  check("appui long : le menu « Demander à Igor sur cette ligne » s'ouvre", await dansToile(page, (r) => { const m = r.querySelector(".menu"); return !!m.offsetParent && m.textContent.includes("Demander à Igor sur cette ligne") && m.textContent.includes("Musique"); }));
  check("le menu a un bouton pour le fermer", await dansToile(page, (r) => [...r.querySelectorAll(".menu button")].some((b) => /Fermer|Annuler/.test(b.textContent))));
  await capture(page, "toile-tableau-menu.png");
  await accueil(page);
  check("Accueil (menu d'appui long ouvert) : veille et menu fermé", (await mode(page)) === "veille" && (await dansToile(page, (r) => !r.querySelector(".menu").offsetParent)));

  // Demander à Igor : le résumé de l'écran part avec la question.
  site.etat = { mode: "toile", version: 3, plan: { ...PLAN_DEUX, phrase: "Vos abonnements, de nouveau." } };
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "toile", 5000);
  await page.waitForTimeout(800);
  await page.mouse.move(ligne.x, ligne.y); await page.mouse.down(); await page.waitForTimeout(900); await page.mouse.up();
  await page.waitForTimeout(300);
  await toucher(page, (r) => [...r.querySelectorAll(".menu button")].find((b) => b.textContent.includes("Demander à Igor")));
  check("« Demander à Igor sur cette ligne » ouvre le champ et le clavier", await dansToile(page, (r) => !!r.querySelector(".demander").offsetParent && !!r.querySelector("igor-clavier:not([hidden])")));
  site.plan = { phrase: "Musique : 11,99 € par mois depuis 2022.", niveau: 2, raison: "composé par Mistral", pieces: [{ type: "texte", corps: "Abonnement musique." }] };
  await page.evaluate(() => { const r = document.querySelector("igor-toile").shadowRoot; const c = r.querySelector(".demander textarea, .demander input"); c.value = "c'est cher ?"; c.dispatchEvent(new Event("input")); });
  await toucher(page, (r) => r.querySelector(".demander .envoyer"));
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".phrase").textContent.startsWith("Musique"), 4000);
  const d = site.demandes[0] || {};
  check("la demande part avec la question", d.question === "c'est cher ?");
  check("le résumé de l'écran accompagne la demande, avec la ligne touchée", typeof d.ecran === "string" && d.ecran.includes("tableau") && d.ecran.includes("Musique") && d.ecran.length <= 1200);
  check("la réponse s'affiche : phrase puis pièces", (await dansToile(page, (r) => r.querySelectorAll(".pile .piece").length)) === 1);
  check("aucune erreur dans la page", !site.erreurs);
  await context.close();
}

// ---------- resumeEcran ----------
{
  const { page, context } = await ouvrirMur(browser, {});
  await attendre(page, () => !!window.IgorToile);
  const r = await page.evaluate(() => {
    const pieces = [{ type: "tableau", titre: "Abonnements", colonnes: ["a"], lignes: Array.from({ length: 6 }, (_, i) => ["l" + i]) }, { type: "meteo" }];
    return window.IgorToile.resumeEcran(pieces, { piece: 0, ligne: "Musique", a: Date.now() - 3000 });
  });
  check("resumeEcran : nombre de pièces, tableau, ligne touchée, doigt", r.startsWith("écran : 2 pièces") && r.includes("tableau « Abonnements », 6 lignes") && r.includes("« Musique »") && r.includes("doigt : sur la pièce 1"));
  const long = await page.evaluate(() => window.IgorToile.resumeEcran([{ type: "texte", titre: "x", corps: "y".repeat(1500) }, { type: "tableau", titre: "t".repeat(300), colonnes: ["a"], lignes: [] }, { type: "texte", corps: "z".repeat(1500) }], null));
  check("resumeEcran : au plus 1 200 caractères", long.length <= 1200);
  await context.close();
}

// ---------- le casque Bluetooth (chantier du 17 décembre) ----------
{
  const son = { v: 1, general: { volume: 40, muet: false, sortie: "enceintes" }, tele: { volume: 20 }, igor: { volume: 70 },
    bluetooth: { actif: true, appareil: null, appareils: [{ mac: "00:11:22:33:44:55", nom: "Casque d'essai", connecte: false }] } };
  const { page, site, context } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 }, son });
  await attendre(page, () => { const b = document.querySelector("igor-toile").shadowRoot.querySelector(".barre .son"); return !!b && !b.hidden; });
  await toucher(page, (r) => r.querySelector(".barre .son"));
  await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".panneau-son .casques .connecter"));
  check("casque : la liste montre le casque appairé avec « Connecter »", await dansToile(page, (r) => r.querySelector(".panneau-son .casques .nom-c").textContent === "Casque d'essai"));
  await toucher(page, (r) => r.querySelector(".panneau-son .casques .connecter"));
  await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".panneau-son .casques .vers-enceintes"));
  await capture(page, "toile-casque.png");
  await toucher(page, (r) => r.querySelector(".panneau-son .casques .vers-enceintes"));
  await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".panneau-son .casques .vers-casque"));
  await toucher(page, (r) => r.querySelector(".panneau-son .casques .deconnecter"));
  await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".panneau-son .casques .connecter"));
  check("casque : connecter, enceintes, déconnecter passent par /son/bluetooth", JSON.stringify(site.sonGestes.map((g) => g[1])) === JSON.stringify([{ action: "connecter", appareil: "00:11:22:33:44:55" }, { action: "enceintes" }, { action: "deconnecter" }]));
  await context.close();
}

// ---------- l'appli Bluetooth (18 décembre) ----------
{
  const son = { v: 1, general: { volume: 40, muet: false, sortie: "casque" }, tele: { volume: 20 }, igor: { volume: 70 },
    bluetooth: { actif: true, appareil: "Casque d'essai", adaptateur: true, recherche: false, trouves: [], qualite: { profil: "telephone", codec: "mSBC" },
      appareils: [{ mac: "00:11:22:33:44:55", nom: "Casque d'essai", connecte: true, batterie: 80 }, { mac: "00:11:22:33:44:77", nom: "Vieux casque", connecte: false }] } };
  const { page, site, context } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 }, son });
  await attendre(page, () => { const b = document.querySelector("igor-toile").shadowRoot.querySelector(".barre .son"); return !!b && !b.hidden; });
  await toucher(page, (r) => r.querySelector(".barre .son"));
  await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".panneau-son .casques .musique"));
  check("bluetooth : la qualité téléphone se voit, avec la batterie", await dansToile(page, (r) => /téléphone/.test(r.querySelector(".panneau-son .casques .qualite.tel").textContent) && r.querySelector(".panneau-son .casques .bat").textContent === "80 %"));
  await capture(page, "toile-bluetooth-telephone.png");
  await toucher(page, (r) => r.querySelector(".panneau-son .casques .musique"));
  await attendre(page, () => { const q = document.querySelector("igor-toile").shadowRoot.querySelector(".panneau-son .casques .qualite"); return !!q && /AAC/.test(q.textContent); });
  await toucher(page, (r) => r.querySelector(".panneau-son .casques .rechercher"));
  await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".panneau-son .casques .appairer"));
  check("bluetooth : la recherche montre l'enceinte trouvée, bouton désactivé", await dansToile(page, (r) => r.querySelector(".panneau-son .casques .rechercher").disabled && /Enceinte/.test(r.querySelector(".panneau-son .casques .trouve").textContent)));
  await capture(page, "toile-bluetooth-recherche.png");
  await toucher(page, (r) => r.querySelector(".panneau-son .casques .appairer"));
  await attendre(page, () => !document.querySelector("igor-toile").shadowRoot.querySelector(".panneau-son .casques .appairer"));
  await toucher(page, (r) => r.querySelector(".panneau-son .casques .oublier"));
  await toucher(page, (r) => r.querySelector(".panneau-son .casques .oublier"));
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelectorAll(".panneau-son .casques .oublier").length === 1);
  check("bluetooth : musique, rechercher, appairer, oublier (deux appuis) passent par /son/bluetooth",
    JSON.stringify(site.sonGestes.map((g) => g[1])) === JSON.stringify([{ action: "musique" }, { action: "rechercher" }, { action: "appairer", appareil: "00:11:22:33:44:66" }, { action: "oublier", appareil: "00:11:22:33:44:55" }]));
  await context.close();
}
{
  const son = { v: 1, general: { volume: 40, muet: false, sortie: "enceintes" }, tele: { volume: 20 }, bluetooth: { actif: false, appareil: null, adaptateur: false } };
  const { page, context } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 }, son });
  await attendre(page, () => { const b = document.querySelector("igor-toile").shadowRoot.querySelector(".barre .son"); return !!b && !b.hidden; });
  await toucher(page, (r) => r.querySelector(".barre .son"));
  await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".panneau-son .casques .sous-c"));
  check("bluetooth : sans adaptateur des casques, l'écran le dit", await dansToile(page, (r) => /Adaptateur des casques/.test(r.querySelector(".panneau-son .casques .sous-c").textContent)));
  await context.close();
}

// ---------- le son de la maison ----------
{
  const son = { v: 1, general: { volume: 40, muet: false, sortie: "enceintes" }, tele: { volume: 20 }, igor: { volume: 70 }, bluetooth: { actif: false, appareil: null } };
  const { page, site, context } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 }, son });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  await attendre(page, () => { const b = document.querySelector("igor-toile").shadowRoot.querySelector(".barre .son"); return !!b && !b.hidden; });
  check("son : le bouton est dans la barre, au doigt (≥ 64 px)", await dansToile(page, (r) => { const b = r.querySelector(".barre .son").getBoundingClientRect(); return b.height >= 64 && b.width >= 64 && b.top > 1600; }));
  check("son : « Accueil » et « Demander à Igor » restent visibles", await dansToile(page, (r) => !!r.querySelector(".barre .accueil").offsetParent && !!r.querySelector(".barre .demande").offsetParent));
  await toucher(page, (r) => r.querySelector(".barre .son"));
  await attendre(page, () => !document.querySelector("igor-toile").shadowRoot.querySelector(".panneau-son").hidden);
  check("son : le panneau montre la télé, la musique grisée tant que rien ne joue, et Igor (plus de « Maison »)", await dansToile(page, (r) => { const c = [...r.querySelectorAll(".panneau-son .col")].filter((l) => !l.hidden); const v = c.map((l) => l.querySelector(".nom").textContent + "=" + l.querySelector(".val").textContent + (l.classList.contains("eteinte") ? "/grisée" : "")); return JSON.stringify(v) === JSON.stringify(["Musique=—/grisée", "Télé=20", "Igor=70"]); }));
  await capture(page, "toile-son.png");
  { const g = await dansToile(page, (r) => { const x = r.querySelectorAll(".panneau-son .glisse")[1].getBoundingClientRect(); return { x: x.left + 0.45 * x.width, y: x.top + x.height / 2 }; }); await page.mouse.move(g.x, g.y); await page.mouse.down(); await page.mouse.up(); }
  await toucher(page, (r) => r.querySelector(".panneau-son .muet"));
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".panneau-son .muet").classList.contains("on"));
  check("son : la barre (fin du geste) et Muet passent par /son avec X-Igor-Site", JSON.stringify(site.sonGestes) === JSON.stringify([["volume", { cible: "tele", volume: 45 }, "1"], ["muet", { muet: true }, "1"]]));
  await accueil(page);
  check("son : « Accueil » quitte la page", await dansToile(page, (r) => r.querySelector(".panneau-son").hidden));
  site.etat = { mode: "verrou", version: 2 };
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "verrou", 5000);
  check("son : verrouillé, ni bouton ni panneau", await dansToile(page, (r) => r.querySelector(".barre .son").hidden && r.querySelector(".panneau-son").hidden));
  await context.close();
}
{
  const { page, context } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 } });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  await page.waitForTimeout(500);
  check("son : un site sans /son ne montre pas de bouton", await dansToile(page, (r) => r.querySelector(".barre .son").hidden));
  await context.close();
}

await browser.close();
process.exit(bilan() ? 1 : 0);
