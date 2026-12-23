// Essai des retours du 23 décembre 2026 sur l'accueil du mur : les favoris du téléphone au-dessus des prochains passages,
// l'arrêt favori le plus proche d'abord ; ce qui s'enfonce est ce qu'on touche (un passage seul, le réveil en entier).
//   node cards/test/toile-passages.mjs     (capture passages-favoris.png dans cards/test/sortie/, ou dans $CAPTURES)
import path from "node:path";
import { playwright, check, bilan, ouvrirMur, dansToile, attendre, SORTIE, ACCUEIL, PASSAGES } from "./toile-banc.mjs";

const { chromium } = playwright();
const browser = await chromium.launch();
const F = (ligne, direction, min, nom, plus = {}) => ({ mode: "bus", ligne, direction, min, arret: { nom, lat: 45.5, lon: 4.8 }, ...plus });
const J = (c) => c.repeat(22);
const REVEIL = { nom: "Réveil", actif: true, heure: "07:00", prochain: new Date(Date.now() + 8 * 3600000).toISOString(), sonne: false, jours: [], jeton: { actif: J("a"), heure: J("b") } };
const lignes = (page) => dansToile(page, (r) => [...r.querySelectorAll(".pan.accueil .passages .ligne")].map((l) => l.textContent.replace(/\s+/g, " ").trim()));
const pret = (page) => attendre(page, () => document.querySelector("igor-toile")?.shadowRoot?.querySelectorAll(".pan.accueil .passages .ligne").length > 0, 9000);
const ouvrir = async (passages) => { const m = await ouvrirMur(browser, { passages, accueil: { ...ACCUEIL, reveil: REVEIL } }); await pret(m.page); await m.page.waitForTimeout(500); return m; };

{
  // Deux favoris de deux arrêts ; le « 4 » est aussi à l'arrêt du mur : il n'est pas répété.
  const { page, context } = await ouvrir({ ...PASSAGES, favoris: [F("4", "Hôtel de ville", 9, "Mairie", { retard: 2 }), F("J", "Mantes", 1, "Gare Nord", { couleur: "#D5C900" })] });
  const l = await lignes(page);
  check("les favoris d'abord, dans l'ordre du site (le plus proche de la maison), même si un autre part avant", l.length === 3 && l[0].startsWith("4Hôtel de ville") && l[1].startsWith("JMantes"));
  check("un favori dit son arrêt et son retard", l[0].includes("Mairie · retard 2 min") && l[1].includes("Gare Nord"));
  check("puis l'arrêt du mur, sans répéter un favori", l[2].startsWith("T1Campus"));

  // L'appui : ce qui s'enfonce est ce qu'on touche.
  const appui = async (s) => {
    const b = await dansToile(page, (r, q) => { const x = r.querySelector(".pan.accueil " + q).getBoundingClientRect(); return { x: x.left + 40, y: x.top + 24 }; }, s);
    await page.mouse.move(b.x, b.y); await page.mouse.down(); await page.waitForTimeout(200);
    const r = await dansToile(page, (r) => [...new Set([...r.querySelectorAll("m-calque")].map((c) => (c.parentElement.className || c.parentElement.localName)))]);
    const image = await page.screenshot({ path: path.join(process.env.CAPTURES || SORTIE, "appui-" + s.replace(/\W+/g, "") + ".png") });
    return [r, image];
  };
  check("un passage touché : lui seul s'enfonce", (await appui(".passages .ligne"))[0].join() === "ligne");
  const large = await dansToile(page, (r) => { const l = r.querySelector(".pan.accueil .passages .ligne"), c = l.closest(".carte"); return c.offsetWidth - l.offsetWidth; });
  check("il prend toute la largeur de la carte, à une fine marge près", large > 20 && large < 40);
  await page.mouse.move(900, 1500); await page.mouse.up(); await page.waitForTimeout(700);
  // Le coin du réveil, loin de l'heure : la carte entière.
  check("le réveil touché dans son coin : la carte entière s'enfonce", (await appui(".carte.reveil"))[0].join() === "carte objet reveil");
  await page.mouse.up(); await page.waitForTimeout(700);
  check("et il se déplie", await dansToile(page, (r) => !r.querySelector(".pan.accueil .panneau-reveil").hidden));
  check("déplié, l'en-tête seul s'enfonce, pas tout le réglage", (await dansToile(page, (r) => r.querySelector(".pan.accueil .reveil .tete").dataset.appui)) === undefined);
  await context.close();
}
{
  // L'arrêt du mur ne répond pas, ou il n'y en a aucun : les favoris restent.
  for (const etat of ["indisponible", "aucun"]) {
    const { page, context } = await ouvrir({ etat, departs: [], favoris: [F("4", "Centre", 3, "Mairie"), F("9", "Port", 5, "Mairie"), F("J", "Mantes", 1, "Gare Nord"), F("L", "Nord", 1, "Gare Nord")] });
    const l = await lignes(page);
    check(`arrêt ${etat} : trois favoris, pas un de plus`, l.length === 3 && l[2].startsWith("J"));
    await context.close();
  }
}
await browser.close();
bilan();
