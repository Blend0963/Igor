// Essai de la cloche du mur (lot L8, 13 décembre 2026) sur la vraie page (1080 × 1920) : la cloche est dans la
// barre, à gauche de « Demander à Igor », la barre tient toujours sur la largeur (cibles ≥ 56 px) ; la pastille dit
// les non lues ; elle ouvre une page entière (croquis 193) : la dernière en grand, puis Aujourd'hui, Hier ; « Revoir » n'est là que pour une vraie image ;
// une ligne touchée se déplie avec sa source et ses gestes ; un texte venu du site reste du texte (aucune balise interprétée) ; « Effacer » envoie le jeton ;
// « Tout effacer » demande un second toucher ; une notification qui porte une note ouvre l'onglet Notes ; une
// notification nouvelle fait osciller la cloche ; clé retirée (403), la cloche disparaît. Le site est simulé.
//   node cards/test/toile-notifications.mjs   (captures dans cards/test/sortie/ et, si L8_CAPTURES est donné, là aussi)
import { mkdirSync, copyFileSync } from "node:fs";
import path from "node:path";
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, avancer, capture, SORTIE } from "./toile-banc.mjs";

mkdirSync(SORTIE, { recursive: true });
const { chromium } = playwright();
const browser = await chromium.launch();
const copier = (nom) => { if (process.env.L8_CAPTURES) { mkdirSync(process.env.L8_CAPTURES, { recursive: true }); copyFileSync(path.join(SORTIE, nom), path.join(process.env.L8_CAPTURES, "L8-" + nom)); } };

const T0 = Date.UTC(2026, 11, 13, 18, 30, 0);
const j = (n) => "J" + String(n).padStart(21, "0");
const NOTIFS = () => [
  { jeton: j(1), source: "igor", titre: "Rappel", texte: "Sortir les poubelles\n- **jaune** ce soir\n- verre demain", a: T0 - 2 * 60000 },
  { jeton: j(2), source: "maison", titre: "Nouveaux appareils détectés", texte: "Voir les intégrations.", a: T0 - 60 * 60000 },
  { jeton: j(3), source: "igor", titre: "Courses", texte: "Lait, pain <img src=x onerror=alert(1)>", a: T0 - 30 * 60000, ouvre: "notes" },
  { jeton: j(4), source: "autres", titre: "Colis", texte: "Le colis est devant la porte.", a: T0 - 10 * 60000 },
  { jeton: j(5), source: "maison", titre: "Connexion refusée", texte: "Tentative depuis (adresse interne).", a: T0 - 26 * 3600000 },
];

function routes(s) {
  return (p, m, corps) => {
    if (p === "/notifications" && m === "GET") { s.lectures++; return s.verrouille ? [403, { error: "not allowed" }] : [200, { notifications: s.liste, maison: s.maison }]; }
    if (p === "/notifications/effacer" && m === "POST") { s.effaces.push(corps); s.liste = s.liste.filter((n) => n.jeton !== corps.jeton); return [200, { ok: true }]; }
    if (p === "/notifications/tout-effacer" && m === "POST") { s.tout.push(corps); const n = s.liste.length; s.liste = []; return [200, { effacees: n }]; }
    return undefined;
  };
}

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const s = { liste: NOTIFS(), maison: "ok", lectures: 0, effaces: [], tout: [], verrouille: false };
const { page, site, context } = await ouvrirMur(browser, { routes: routes(s), son: { general: { volume: 40, muet: false, sortie: "enceintes" }, tele: { volume: null }, bluetooth: null }, horloge: T0 });
await page.evaluate(() => { window.__onglets = []; window.addEventListener("igor-mur-onglet", (e) => window.__onglets.push(e.detail && e.detail.id)); });
await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
// La boucle de lecture de la toile passe toutes les 5 s : on avance l'horloge.
await avancer(page, 6000);
const vue = await attendre(page, () => { const r = document.querySelector("igor-toile").shadowRoot; const c = r.querySelector(".barre .cloche"); return c && !c.hidden; }, 4000);
check("la cloche apparaît dans la barre quand le site sert /notifications", vue);

const barre = await dansToile(page, (r) => {
  const b = r.querySelector(".barre").getBoundingClientRect();
  const boutons = [...r.querySelectorAll(".barre button")].filter((x) => !x.hidden && x.offsetParent).map((x) => { const q = x.getBoundingClientRect(); return { c: x.className, g: q.left, d: q.right, h: q.height, w: q.width }; });
  const cl = r.querySelector(".barre .cloche").getBoundingClientRect(), dem = r.querySelector(".barre .demande").getBoundingClientRect();
  const pa = r.querySelector(".barre .cloche .pastille");
  return { g: b.left, d: b.right, boutons, clocheD: cl.right, demG: dem.left, pastille: pa.hidden ? null : pa.textContent, label: r.querySelector(".barre .cloche").getAttribute("aria-label") };
});
check("la cloche est à gauche de « Demander à Igor »", barre.clocheD <= barre.demG);
check("aucun bouton de la barre ne dépasse ni ne se chevauche", barre.boutons.every((b) => b.g >= barre.g - 0.5 && b.d <= barre.d + 0.5) && barre.boutons.every((a, i) => barre.boutons.every((b, k) => i === k || a.d <= b.g + 0.5 || b.d <= a.g + 0.5)));
check("chaque bouton de la barre fait au moins 56 px (cloche comprise)", barre.boutons.every((b) => b.h >= 56 && b.w >= 56));
check("la pastille dit les 5 non lues, et l'étiquette aussi", barre.pastille === "5" && /5 non lues/.test(barre.label));
await capture(page, "notifications-barre.png"); copier("notifications-barre.png");

await toucher(page, (r) => r.querySelector(".barre .cloche"));
await attendre(page, () => { const p = document.querySelector("igor-toile").shadowRoot.querySelector(".panneau-notifs"); return !p.hidden && !p.getAnimations().length; }, 2000);
const pan = await dansToile(page, (r) => {
  const p = r.querySelector(".panneau-notifs");
  if (!p || p.hidden) return null;
  const q = p.getBoundingClientRect(), b = r.querySelector(".barre").getBoundingClientRect();
  return {
    haut: q.top, bas: q.bottom, dessus: !!(r.elementFromPoint(b.left + 40, (b.top + b.bottom) / 2) || p).closest(".barre"), droite: q.right, gauche: q.left,
    secs: [...p.querySelectorAll(".n")].map((x) => x.dataset.source), dits: [...p.querySelectorAll(".n .n-dit")].map((x) => x.textContent), traits: p.querySelectorAll(".n .n-corps > .ic > svg.i-t").length,
    titres: [...p.querySelectorAll(".n .n-t")].map((x) => x.textContent),
    gras: [...p.querySelectorAll(".n .n-x strong")].map((x) => x.textContent),
    img: !!p.querySelector("img"), texteBrut: p.textContent.includes("<img src=x"),
    nouvelles: p.querySelectorAll(".n.nouvelle").length,
    cibles: [...p.querySelectorAll("button")].filter((x) => !x.hidden && x.offsetParent).map((x) => { const z = x.getBoundingClientRect(); return [z.width, z.height]; }),
    pastille: r.querySelector(".barre .cloche .pastille").hidden,
    grande: (() => { const g = p.querySelector(".n.grande"); return g && { t: g.querySelector(".n-t").textContent, quand: g.querySelector(".n-h").textContent, gestes: [...g.querySelectorAll(".n-gestes button")].filter((x) => x.offsetParent).map((x) => x.textContent) }; })(),
    jours: [...p.querySelectorAll(".ob-bas .ca")].map((c) => c.firstElementChild.textContent + ":" + c.querySelectorAll(".n").length),
    heures: [...p.querySelectorAll(".n .n-h")].map((x) => x.textContent),
  };
});
check("la cloche ouvre une page entière, la barre par-dessus", pan && pan.haut === 0 && pan.bas === 1920 && pan.gauche === 0 && pan.droite === 1080 && pan.dessus);
check("chaque ligne garde sa source (dite une fois dépliée) et son pictogramme au trait", pan && pan.secs.join(",") === "igor,autres,igor,maison,maison" && pan.dits.join("|") === "|Envoyée par l'extérieur|Igor|Home Assistant|Home Assistant" && pan.traits === 4);
check("la dernière en grand, « C'est vu » dessous, sans « Revoir » : elle n'a pas d'image", pan && pan.grande && pan.grande.t === "Rappel" && /minutes?$/.test(pan.grande.quand) && pan.grande.gestes.join() === "C'est vu", JSON.stringify(pan && pan.grande));
check("les autres, jour par jour", pan && pan.jours.join() === "Aujourd'hui:3,Hier:1", JSON.stringify(pan && pan.jours));
check("les plus récentes d'abord", pan && pan.titres.join("|") === "Rappel|Colis|Courses|Nouveaux appareils détectés|Connexion refusée");
check("l'heure seule, sous le titre du jour", pan && pan.heures[3] === new Date(T0 - 3600000).getHours().toString().padStart(2, "0") + ":30" && /^\d\d:\d\d$/.test(pan.heures[4]));
check("gras et puces rendus en nœuds, une balise reste du texte", pan && pan.gras.includes("jaune") && !pan.img && pan.texteBrut);
check("les non lues sont marquées, la pastille se cache panneau ouvert", pan && pan.nouvelles === 5 && pan.pastille);
check("chaque bouton du panneau fait au moins 56 px", pan && pan.cibles.every(([w, h]) => w >= 56 && h >= 56));
await page.waitForTimeout(300);
{ const v = await dansToile(page, (r) => { const c = getComputedStyle(r.querySelector(".panneau-notifs")); return { flou: c.backdropFilter, fond: c.backgroundColor, vitre: r.host.dataset.vitre || "" }; }); check("la page est opaque, rien n'est flouté derrière", /^rgb\(/.test(v.fond) && v.flou === "none" && !v.vitre, JSON.stringify(v)); }
await capture(page, "notifications-panneau.png"); copier("notifications-panneau.png");

// Effacer une notification : la ligne touchée se déplie, le jeton part, elle disparaît.
check("repliée, une ligne ne montre aucun geste (croquis 175)", await dansToile(page, (r) => ![...r.querySelectorAll(".panneau-notifs .n:not(.grande) .effacer")].some((b) => b.offsetParent)));
await toucher(page, (r) => [...r.querySelectorAll(".panneau-notifs .n")].find((n) => n.querySelector(".n-t").textContent === "Colis").querySelector(".n-corps"));
await avancer(page, 6000);
check("dépliée, elle le reste quand le panneau se relit", await dansToile(page, (r) => { const b = [...r.querySelectorAll(".panneau-notifs .n")].find((n) => n.querySelector(".n-t").textContent === "Colis").querySelector(".effacer"); return !!b.offsetParent && b.getBoundingClientRect().height >= 64; }));
await toucher(page, (r) => [...r.querySelectorAll(".panneau-notifs .n")].find((n) => n.querySelector(".n-t").textContent === "Colis").querySelector(".effacer"));
check("« Effacer » envoie le seul jeton de la notification", await attendre(page, () => true, 300) && s.effaces.length === 1 && s.effaces[0].jeton === j(4) && Object.keys(s.effaces[0]).length === 1);
check("la notification effacée disparaît du panneau", await attendre(page, () => ![...document.querySelector("igor-toile").shadowRoot.querySelectorAll(".panneau-notifs .n-t")].some((x) => x.textContent === "Colis"), 2000));

// « Tout effacer » : un premier toucher ne fait rien partir.
await toucher(page, (r) => r.querySelector(".panneau-notifs .tout-effacer"));
const conf = await dansToile(page, (r) => r.querySelector(".panneau-notifs .tout-effacer").textContent);
check("« Tout effacer » demande un second toucher, rien ne part", /Toucher encore/.test(conf) && s.tout.length === 0);
await capture(page, "notifications-confirmer.png"); copier("notifications-confirmer.png");
await toucher(page, (r) => r.querySelector(".panneau-notifs .tout-effacer"));
check("au second toucher, tous les jetons partent", await attendre(page, () => true, 300) && s.tout.length === 1 && s.tout[0].jetons.length === 4);
check("le panneau dit « Aucune notification. »", await attendre(page, () => /Aucune notification/.test(document.querySelector("igor-toile").shadowRoot.querySelector(".panneau-notifs").textContent), 2000));
await toucher(page, (r) => r.querySelector(".barre .cloche"));
check("la cloche, touchée de nouveau, referme la page", await dansToile(page, (r) => r.querySelector(".panneau-notifs").hidden));

// Une nouvelle notification : la cloche oscille, la pastille revient ; elle porte une note → l'onglet Notes.
await page.evaluate(() => { window.__sonne = 0; const c = document.querySelector("igor-toile").shadowRoot.querySelector(".barre .cloche"); new MutationObserver(() => { if (c.classList.contains("sonne")) window.__sonne++; }).observe(c, { attributes: true, attributeFilter: ["class"] }); });
s.liste = [{ jeton: j(9), source: "igor", titre: "Liste de courses", texte: "Trois articles", a: T0 + 60000, ouvre: "notes" }];
await avancer(page, 36000);
const sonne = await attendre(page, () => { const c = document.querySelector("igor-toile").shadowRoot.querySelector(".barre .cloche"); return window.__sonne > 0 && !c.querySelector(".pastille").hidden; }, 3000);
check("une notification nouvelle fait osciller la cloche et remet la pastille", sonne);
await toucher(page, (r) => r.querySelector(".barre .cloche"));
await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".panneau-notifs .n .n-va"), 2000);
await toucher(page, (r) => r.querySelector(".panneau-notifs .n .n-va"));
const ouv = await attendre(page, () => { const r = document.querySelector("igor-toile").shadowRoot; return r.querySelector(".panneau-notifs").hidden && (window.__onglets.includes("notes") || (r.querySelector(".onglet-mur") && !r.querySelector(".onglet-mur").hidden)); }, 2000);
check("en grand, « Ouvrir la note » ouvre l'onglet Notes et ferme le panneau", ouv);

// Une image : dans son cadre, « Revoir » la montre entière ; une image qui ne se charge pas emporte « Revoir ». « C'est vu » efface.
await page.route("**/notifications/image/**", (r) => (r.request().url().endsWith("/bonne") ? r.fulfill({ status: 200, contentType: "image/png", body: PNG }) : r.fulfill({ status: 404, body: "" })));
await page.evaluate(() => window.igorMur.ouvrirOnglet("maison"));
s.liste = [{ jeton: j(11), source: "maison", titre: "Mouvement au portail", texte: "Une image.", a: T0 + 120000, images: [{ id: "bonne" }] }, { jeton: j(12), source: "maison", titre: "Mouvement au garage", texte: "Sans image.", a: T0 + 110000, images: [{ id: "absente" }] }];
await avancer(page, 36000);
await toucher(page, (r) => r.querySelector(".barre .cloche"));
const grande = (sel) => dansToile(page, (r, c) => { const x = r.querySelector(".panneau-notifs .grande " + c); return x && x.offsetParent ? { t: x.textContent, w: x.getBoundingClientRect().width, h: x.getBoundingClientRect().height } : null; }, sel);
await attendre(page, () => { const i = document.querySelector("igor-toile").shadowRoot.querySelector(".panneau-notifs .grande img"); return i && i.complete && i.naturalWidth; }, 3000);
const im = await grande(".n-img"), rv = await grande(".revoir");
check("l'image de la dernière dans son cadre, et « Revoir »", im && im.w === 250 && im.h === 340 && rv && rv.t === "Revoir", JSON.stringify([im, rv]));
await capture(page, "notifications-image.png");
await toucher(page, (r) => r.querySelector(".panneau-notifs .grande .revoir"));
const im2 = await grande(".n-img");
check("« Revoir » montre l'image sur toute la largeur", im2 && im2.w > 800, JSON.stringify(im2));
await toucher(page, (r) => r.querySelector(".panneau-notifs .grande .effacer"));
check("« C'est vu » efface la dernière, la suivante passe en grand", await attendre(page, () => { const t = document.querySelector("igor-toile").shadowRoot.querySelector(".panneau-notifs .grande .n-t"); return t && t.textContent === "Mouvement au garage"; }, 3000) && s.effaces.at(-1).jeton === j(11));
check("une image qui ne se charge pas : ni cadre, ni « Revoir »", await attendre(page, () => { const g = document.querySelector("igor-toile").shadowRoot.querySelector(".panneau-notifs .grande"); return !g.querySelector(".revoir") && !g.querySelector(".n-cadre").offsetParent; }, 3000));
check("en grand aussi, la source se dit : Home Assistant", / · Home Assistant$/.test((await grande(".n-h")).t));
s.liste = [{ jeton: j(13), source: "autres", titre: "Colis", texte: "Devant la porte.", a: T0 + 130000 }];
await avancer(page, 6000);
check("en grand aussi, « envoyée par l'extérieur »", await attendre(page, () => { const h = document.querySelector("igor-toile").shadowRoot.querySelector(".panneau-notifs .grande .n-h"); return / · envoyée par l'extérieur$/.test(h.textContent); }, 3000));

// Clé retirée : le site répond 403, la cloche disparaît.
s.verrouille = true;
await avancer(page, 36000);
check("clé retirée (403) : plus de cloche, plus de panneau", await attendre(page, () => { const r = document.querySelector("igor-toile").shadowRoot; return r.querySelector(".barre .cloche").hidden && r.querySelector(".panneau-notifs").hidden; }, 3000));
check("aucune erreur de la page", !site.erreurs);
check("aucune adresse refusée par la porte Nginx du mur", !site.refusNginx.length);
await context.close();
await browser.close();
process.exit(bilan() ? 1 : 0);
