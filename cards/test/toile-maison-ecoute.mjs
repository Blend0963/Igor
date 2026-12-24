// Le lot « maison qui écoute » au mur (croquis 166 à 170) : la voix reconnue dans la zone d'écoute (B2), Stop pendant la
// réponse, la vitre derrière le son, les notifications et les confirmations (règle F), la sourdine (S1, S3, bandeau), la
// pastille « Mode maison » / « Mode invité » et le mur invité (G2a), la puce « seul », la météo Doux et sa baie.
//   node cards/test/toile-maison-ecoute.mjs   (captures dans cards/test/sortie/, ou dans $CAPTURES si donné)
import { mkdirSync } from "node:fs";
import path from "node:path";
import { playwright, check, bilan, ouvrirMur, dansToile, attendre, SORTIE } from "./toile-banc.mjs";

const DOSSIER = process.env.CAPTURES || SORTIE;
mkdirSync(DOSSIER, { recursive: true });
const capture = (page, nom) => page.screenshot({ path: path.join(DOSSIER, nom) });
const { chromium } = playwright();
const browser = await chromium.launch();
const recus = { arreter: 0, sourdine: [], invite: [] };
const METEO = { meteo: { maintenant: { code: 61, jour: true, temp: 8.4 }, heures: [0, 1, 2, 3, 4, 5].map((i) => ({ t: Date.now() + i * 3600000, code: [61, 3, 2, 0, 0, 1][i], jour: true, temp: 8 + i })), jours: [] } };
const routes = (p, m, corps) => {
  if (p === "/toile/arreter" && m === "POST") { recus.arreter++; return [200, { ok: true }]; }
  if (p === "/toile/sourdine" && m === "POST") { recus.sourdine.push(corps); return [200, { ok: true }]; }
  if (p === "/toile/invite" && m === "POST") { recus.invite.push(corps); return corps.actif === true ? [200, { ok: true }] : [403, { erreur: "seul_le_telephone" }]; }
  if (p === "/notifications" && m === "GET") return [200, { notifications: [{ id: "n1", source: "maison", titre: "Lave-linge terminé", texte: "Le cycle est fini.", a: Date.now() - 600000 }], maison: "ok" }];
  return undefined;
};
const { page, site } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 }, routes, meteo: METEO,
  son: { general: { volume: 40, muet: false, sortie: "enceintes" }, tele: { volume: null }, bluetooth: null } });
await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
await page.waitForTimeout(1200);
const host = (page, k) => dansToile(page, (r, k) => r.host.dataset[k], k);
// Croquis 193 : la cloche et le micro sont au bas de l'accueil quand la barre ne les montre pas ; on les touche là.
const SUR_ACCUEIL = `(e) => { const b = e && e.closest(".barre > .gauche > button"); if (!b || b.getBoundingClientRect().width) return e; const c = ["cloche", "sourdine"].find((x) => b.classList.contains(x)), d = c && r.querySelector(".du-mur [data-pour=" + c + "]"); if (d) d.scrollIntoView({ block: "center" }); return d || e; }`;
const clic = async (page, fn) => { const b = await dansToile(page, `(r) => { const e = (${SUR_ACCUEIL})((${fn})(r)); if (!e) return null; if (e.getBoundingClientRect().top < 0) e.scrollIntoView({ block: "center" }); const x = e.getBoundingClientRect(); return { x: x.x + x.width / 2, y: x.y + x.height / 2 }; }`); if (b) await page.mouse.click(b.x, b.y); return !!b; };

// ---------- la météo Doux et la baie (accueil) ----------
const ciel = await dansToile(page, (r) => ({ grand: !!r.querySelector(".accueil .meteo .m-haut > svg.i-t"), heures: r.querySelectorAll(".accueil .meteo .m-hs svg.i-t").length, baie: !!r.querySelector(".accueil .baie") }));
check("accueil : le ciel au trait, sans bandeau (croquis 175)", ciel.grand && ciel.heures >= 2 && !ciel.baie, JSON.stringify(ciel));
await capture(page, "01-accueil-mode-maison-meteo-doux.png");

// ---------- la pastille « Mode maison » ----------
const puce = await dansToile(page, (r) => { const b = r.querySelector(".accueil .entete .presence .mode"); return b ? { t: b.textContent, tag: b.localName } : null; });
check("l'en-tête : « Mode maison », un vrai bouton", puce && puce.t === "Mode maison" && puce.tag === "button", JSON.stringify(puce));
check("… « Vous êtes là » n'est plus écrit", await dansToile(page, (r) => !/Vous êtes là/.test(r.textContent)));
check("… pas de puce « seul » sans `seul` dans l'état", await dansToile(page, (r) => r.querySelector(".accueil .presence .seul").hidden));

// ---------- la puce « seul » ----------
site.etat = { mode: "veille", version: 1, seul: true };
await attendre(page, () => !document.querySelector("igor-toile").shadowRoot.querySelector(".accueil .presence .seul").hidden, 4000);
check("seul : « Seul · ordres sans le nom »", /Seul · ordres sans le nom/.test(await dansToile(page, (r) => r.querySelector(".accueil .presence .seul").textContent)));
await capture(page, "02-puce-seul.png");
site.etat = { mode: "veille", version: 1, seul: false };
await page.waitForTimeout(2500);
check("pas seul : « Pas seul · dites « Igor » »", /Pas seul/.test(await dansToile(page, (r) => r.querySelector(".accueil .presence .seul").textContent)));

// ---------- le son : une page du mur (croquis 193), plus une fenêtre sur la vitre ----------
await clic(page, "(r) => r.querySelector('.barre .gauche .son')");
await page.waitForTimeout(600);
check("le son : sa page, sans vitre", !(await host(page, "vitre")) && await dansToile(page, (r) => !r.querySelector(".panneau-son").hidden && r.querySelector(".ecrans").dataset.ecran === "son"));
await capture(page, "03-son.png");
await clic(page, "(r) => r.querySelector('.barre .gauche .son')");
await page.waitForTimeout(500);
check("… un second toucher sur « Son » ramène l'accueil", await dansToile(page, (r) => r.querySelector(".panneau-son").hidden && r.querySelector(".ecrans").dataset.ecran === "accueil"));

// ---------- les notifications ----------
if (await clic(page, "(r) => r.querySelector('.barre .gauche .cloche')")) {
  await page.waitForTimeout(700);
  const vn = await dansToile(page, (r) => ({ vitre: r.host.dataset.vitre || "", ouvert: !r.querySelector(".panneau-notifs").hidden }));
  check("les notifications : une page entière, plus de mur flou derrière (croquis 193)", vn.vitre === "" && vn.ouvert, JSON.stringify(vn));
  await capture(page, "03b-notifications.png");
  await clic(page, "(r) => r.querySelector('.barre .gauche .cloche')");
  await page.waitForTimeout(500);
} else check("la cloche est dans la barre", false);

// ---------- la sourdine : un toucher, l'état du site, le bandeau ----------
await clic(page, "(r) => r.querySelector('.barre .gauche .sourdine')");
await page.waitForTimeout(400);
check("sourdine : un toucher envoie { active: true, duree: toujours }", recus.sourdine.length === 1 && recus.sourdine[0].active === true && recus.sourdine[0].duree === "toujours", JSON.stringify(recus.sourdine));
site.etat = { mode: "veille", version: 1, seul: false, sourdine: { active: true, jusqu_a: null, cause: "bouton" } };
await attendre(page, () => document.querySelector("igor-toile").dataset.sourdine === "bouton", 4000);
const sd = await dansToile(page, (r) => ({ bouton: r.querySelector(".barre .sourdine").classList.contains("on"), pilule: r.querySelector(".barre .demande").classList.contains("sourd"), bandeau: (r.querySelector(".bandeau-sourdine") || {}).textContent || "" }));
check("sourdine : bouton ambre, pilule « Réveiller Igor », zone « Igor n'écoute pas » et « Réactiver »", sd.bouton && sd.pilule && /Igor n'écoute pas/.test(sd.bandeau) && /jusqu'à ce que vous le réveilliez/.test(sd.bandeau) && /Réactiver/.test(sd.bandeau), JSON.stringify(sd));
await page.waitForTimeout(600);
await capture(page, "04-sourdine-bandeau.png");
site.etat = { ...site.etat, version: 2, vocal: { id: 40, phase: "ecoute" } };
await page.waitForTimeout(2500);
check("sourdine : pas de zone d'écoute", await dansToile(page, (r) => !r.querySelector(".ecoute")));
await clic(page, "(r) => r.querySelector('.barre .demande')");
await page.waitForTimeout(400);
check("sourdine : la pilule réveille Igor (sans ouvrir le champ)", recus.sourdine.length === 2 && recus.sourdine[1].active === false && !(await host(page, "mode") === "toile"), JSON.stringify(recus.sourdine));
site.etat = { mode: "veille", version: 3, seul: false, sourdine: null };
await attendre(page, () => !document.querySelector("igor-toile").dataset.sourdine, 4000);
check("réveillé : le bandeau part", await dansToile(page, (r) => !r.querySelector(".bandeau-sourdine")));

// ---------- S3 : l'appui long, les durées ----------
const bs = await dansToile(page, `(r) => { const b = (${SUR_ACCUEIL})(r.querySelector(".barre .sourdine")).getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }`);
await page.mouse.move(bs.x, bs.y); await page.mouse.down(); await page.waitForTimeout(800); await page.mouse.up();
await page.waitForTimeout(500);
const s3 = await dansToile(page, (r) => { const c = r.querySelector(".sourdine-choix"); return c ? { t: c.textContent, vitre: r.host.dataset.vitre || "", n: c.querySelectorAll(".opt").length } : null; });
check("S3 : l'appui long ouvre « Mettre Igor en sourdine », trois durées, sur la vitre", s3 && /Mettre Igor en sourdine/.test(s3.t) && s3.n === 3 && s3.vitre === "fenetre", JSON.stringify(s3));
check("S3 : l'appui long n'a rien envoyé", recus.sourdine.length === 2);
await clic(page, "(r) => r.querySelector('.sourdine-choix .opt[data-duree=\"1h\"]')");
await capture(page, "05-sourdine-duree-S3.png");
await clic(page, "(r) => r.querySelector('.sourdine-choix .oui')");
await page.waitForTimeout(400);
check("S3 : « Sourdine » envoie { active: true, duree: 1h }", recus.sourdine.length === 3 && recus.sourdine[2].duree === "1h", JSON.stringify(recus.sourdine));
check("S3 : la fenêtre se ferme, la vitre se lève", await dansToile(page, (r) => !r.querySelector(".sourdine-choix") && !r.host.dataset.vitre));

// ---------- la zone d'écoute avec la voix reconnue (B2), puis Stop ----------
site.etat = { mode: "veille", version: 4, seul: false, vocal: { id: 50, phase: "ecoute" }, locuteur: { nom: "Camille", etat: "reconnu" } };
await attendre(page, () => { const z = document.querySelector("igor-toile").shadowRoot.querySelector(".ecoute"); return z && z.dataset.etat === "ecoute"; }, 5000);
await page.waitForTimeout(900);
const b2 = await dansToile(page, (r) => { const q = r.querySelector(".ecoute .qui"); return q && !q.hidden ? { c: q.className, t: q.textContent } : null; });
check("B2 : le prénom et la reconnaissance, en clair sous « Igor écoute »", b2 && /reconnu/.test(b2.c) && b2.t === "Camille · voix reconnue", JSON.stringify(b2));
await capture(page, "06-ecoute-voix-reconnue.png");
// Retours du 21 déc. : sans niveau du micro ni mots entendus, ni onde imitée ni « … » (une barre de points sans rien dire).
const sobre = await dansToile(page, (r) => { const z = r.querySelector(".ecoute"); return { onde: !!z.querySelector("canvas, .onde, .points"), h: z.getBoundingClientRect().height, oeil: Math.round(z.querySelector(".oz").offsetWidth), croix: Math.round(z.querySelector(".croix").getBoundingClientRect().width) }; });
check("écoute (croquis 175) : une zone de 128 px, l'œil de 72, × de 84, aucune onde ni point", !sobre.onde && sobre.h === 128 && sobre.oeil === 72 && sobre.croix === 84, JSON.stringify(sobre));
site.etat = { ...site.etat, version: 5, vocal: { id: 50, phase: "demande", demande: "allume la lumière du salon" }, locuteur: { nom: "Camille", etat: "incertain" } };
await attendre(page, () => { const z = document.querySelector("igor-toile").shadowRoot.querySelector(".ecoute"); return z && z.dataset.etat === "reflechit"; }, 5000);
await page.waitForTimeout(2200);
check("réflexion : la demande entre guillemets, le prénom incertain devant", (await dansToile(page, (r) => r.querySelector(".ecoute .qui").textContent)) === "Camille ? · « allume la lumière du salon »");
await capture(page, "07-reflechit-voix-incertaine.png");
site.etat = { mode: "toile", version: 6, vocal: { id: 50, phase: "fin", demande: "allume la lumière du salon" }, plan: { v: 1, phrase: "C'est allumé, la lumière du salon est à soixante pour cent, et la lampe reste éteinte comme vous l'aviez laissée.", niveau: 1, raison: "essai", suite: [], pieces: [], source: "mur" }, locuteur: null };
await attendre(page, () => { const z = document.querySelector("igor-toile").shadowRoot.querySelector(".ecoute"); return z && z.dataset.etat === "parle"; }, 5000);
await page.waitForTimeout(800);
await capture(page, "08-igor-repond-stop.png");
const avantStop = recus.arreter;
await page.mouse.click(300, 400); // un toucher ailleurs : rien n'arrête Igor
await page.waitForTimeout(300);
check("pendant la réponse : un toucher ailleurs n'arrête pas Igor", recus.arreter === avantStop);
await clic(page, "(r) => r.querySelector('.ecoute .stop')");
await page.waitForTimeout(500);
check("Stop : POST /toile/arreter", recus.arreter === avantStop + 1);
await capture(page, "09-arrete.png");
check("Stop : « Arrêté » dans la pilule, la réponse s'en va", (await dansToile(page, (r) => r.querySelector(".ecoute .arret").textContent)) === "Arrêté" && (await host(page, "mode")) === "veille");
await page.waitForTimeout(2500);

// ---------- × pendant l'écoute : la zone ne revient pas (retours du 21 déc.) ----------
site.etat = { mode: "veille", version: 61, vocal: { id: 60, phase: "ecoute" } };
await attendre(page, () => { const z = document.querySelector("igor-toile").shadowRoot.querySelector(".ecoute"); return z && z.dataset.etat === "ecoute"; }, 5000);
await page.waitForTimeout(700);
const avantCroix = recus.arreter;
await clic(page, "(r) => r.querySelector('.ecoute .croix')");
await page.waitForTimeout(300);
check("× : POST /toile/arreter", recus.arreter === avantCroix + 1);
// La phrase déjà partie de ce tour arrive quand même : elle ne rouvre rien.
site.etat = { mode: "veille", version: 62, vocal: { id: 60, phase: "demande", demande: "quelle heure est-il" } };
await page.waitForTimeout(3500);
const apres = await dansToile(page, (r) => { const z = r.querySelector(".ecoute"); return { etat: z ? z.dataset.etat : null, mode: r.host.dataset.mode }; });
check("× : la zone ne revient pas, même si la phrase de ce tour arrive", (apres.etat === null || apres.etat === "arrete" || apres.etat === "repos") && apres.mode === "veille", JSON.stringify(apres));
await page.waitForTimeout(1500);

// ---------- la discussion : la zone verte ----------
site.etat = { mode: "veille", version: 7, discussion: { presente: true, actif: true, jusqua: Date.now() + 90000 } };
await attendre(page, () => { const z = document.querySelector("igor-toile").shadowRoot.querySelector(".ecoute"); return z && z.dataset.etat === "discussion"; }, 5000);
await page.waitForTimeout(900);
check("discussion : zone verte « On discute », vitre légère", (await host(page, "vitre")) === "discussion");
// Règle du 21 déc. : rien d'imité. Sans niveau du micro, pas d'onde non plus en discussion ; la traînée (le vrai compte à rebours) reste.
const disc = await dansToile(page, (r) => { const z = r.querySelector(".ecoute"); const vu = (e) => e && getComputedStyle(e).display !== "none"; return { onde: !!z.querySelector("canvas, .onde"), trainee: vu(z.querySelector(".trainee")), finir: vu(z.querySelector(".finir")) }; });
check("discussion sans micro : pas d'onde imitée, la traînée et « Finir » restent", !disc.onde && disc.trainee && disc.finir, JSON.stringify(disc));
await capture(page, "10-discussion-zone-verte.png");
site.etat = { mode: "veille", version: 8 };
await attendre(page, () => !document.querySelector("igor-toile").shadowRoot.querySelector(".ecoute"), 5000);

// ---------- le mode invité ----------
await clic(page, "(r) => r.querySelector('.accueil .entete .presence .mode')");
await page.waitForTimeout(500);
const g1 = await dansToile(page, (r) => { const b = r.querySelector(".presence-boite"); return b ? { t: b.textContent, vitre: r.host.dataset.vitre || "" } : null; });
check("« Mode maison » : la confirmation « Passer en mode invité ? » sur la vitre", g1 && /Passer en mode invité \?/.test(g1.t) && g1.vitre === "fenetre", JSON.stringify(g1));
await capture(page, "11-confirmer-mode-invite.png");
await clic(page, "(r) => r.querySelector('.presence-boite .oui')");
await page.waitForTimeout(400);
check("… POST /toile/invite { actif: true }", recus.invite.length === 1 && recus.invite[0].actif === true);
site.etat = { mode: "veille", version: 9, invite: true, seul: true, proprietaire: "Camille" };
await attendre(page, () => document.querySelector("igor-toile").dataset.invite === "", 5000);
await page.waitForTimeout(1500);
const g2 = await dansToile(page, (r) => { const m = r.querySelector(".mur-invite"); const vis = (e) => !!e && getComputedStyle(e).display !== "none";
  return { page: vis(m), ecrans: vis(r.querySelector(".ecrans")), puce: (m.querySelector(".presence .mode") || {}).textContent, seul: m.querySelector(".presence .seul").hidden,
    lum: m.querySelectorAll(".grille button").length, serrure: /Serrure|Alarme/.test(m.textContent),
    barre: [...r.querySelectorAll(".barre .gauche > button")].filter(vis).map((b) => b.className), pilule: r.querySelector(".barre .demande").textContent }; });
check("invité : le mur restreint à la place des écrans", g2.page && !g2.ecrans, JSON.stringify(g2));
check("invité : la pastille « Mode invité », pas de puce « seul »", g2.puce === "Mode invité" && g2.seul, JSON.stringify(g2));
check("invité : lumières et télé, ni serrure ni alarme", g2.lum >= 2 && !g2.serrure, JSON.stringify(g2));
check("invité : la barre réduite (Accueil, Son, Sourdine) et « Dites « Igor… » »", g2.barre.every((c) => /accueil|son|sourdine/.test(c)) && /Dites « Igor… »/.test(g2.pilule), JSON.stringify(g2));
await capture(page, "12-mur-invite-G2a.png");
// Retours du 21 déc. : la prévision sous la température, comme l'accueil normal, jamais à sa droite.
const cielInv = await dansToile(page, (r) => { const c = r.querySelector(".mur-invite .meteo-c"); const t = c && c.querySelector(".m-t"), h = c && c.querySelector(".m-hs"); if (!t || !h || !h.children.length) return null; return { tBas: t.getBoundingClientRect().bottom, hHaut: h.getBoundingClientRect().top }; });
check("invité : la prévision sous la température", cielInv && cielInv.hHaut >= cielInv.tBas - 2, JSON.stringify(cielInv));
await clic(page, "(r) => r.querySelector('.mur-invite .presence .mode')");
await page.waitForTimeout(500);
const g4 = await dansToile(page, (r) => (r.querySelector(".presence-boite") || {}).textContent || "");
check("« Mode invité » touché : « Seul le téléphone de Camille peut le désactiver. » (prénom venu de l'état)", /Seul le téléphone de Camille peut le désactiver\./.test(g4), g4);
check("… et rien n'est envoyé au site", recus.invite.length === 1);
await capture(page, "13-mode-invite-explication.png");
await clic(page, "(r) => r.querySelector('.presence-boite .oui')");
site.etat = { mode: "veille", version: 10 };
await attendre(page, () => document.querySelector("igor-toile").dataset.invite === undefined, 5000);
check("fin du mode invité (par le téléphone) : les écrans reviennent", await dansToile(page, (r) => getComputedStyle(r.querySelector(".ecrans")).display !== "none"));

check("aucune erreur de la page", !site.erreurs, JSON.stringify(site.erreurs));
await page.close();
await browser.close();
process.exit(bilan() ? 1 : 0);
