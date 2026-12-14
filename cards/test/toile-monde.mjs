// L'onglet « Monde » du Homelab (0.90.3) : les terres doivent se voir nettement sur le fond du mur (terres claires, frontières
// marquées), arcs et points restant lisibles. Le vrai fichier de terres (igor-world.json) est servi, des pays simulés.
//   node cards/test/toile-monde.mjs     (capture homelab-monde.png dans cards/test/sortie/)
import { readFileSync } from "node:fs";
import { playwright, check, bilan, ouvrirMur, dansToile, attendre, capture } from "./toile-banc.mjs";

const { chromium } = playwright();
const browser = await chromium.launch();
const MONDE = readFileSync(new URL("../../nives/rootfs/opt/nives/frontend/igor-world.json", import.meta.url), "utf8");
const PAYS = { status: "ok", home: "FR", located: 187, blocked: 4, countries: [{ cc: "US", count: 60 }, { cc: "DE", count: 41 }, { cc: "JP", count: 22 }, { cc: "BR", count: 12 }, { cc: "FR", count: 40 }, { cc: "AU", count: 6 }] };
const routes = (chemin, methode, corps) => {
  if (chemin === "/homelab/lire") return [200, { resultat: corps.service === "nives.dns_map" ? PAYS : { clients: [] } }];
  if (chemin === "/homelab/registre") return [200, { entities: {}, devices: {} }];
  if (chemin === "/homelab/monde") return [200, MONDE, "application/json"];
};
const { page, site } = await ouvrirMur(browser, { routes });
await attendre(page, () => !!document.querySelector("igor-toile"));
await page.waitForTimeout(600);
await page.evaluate(() => window.IgorToileHomelab.ouvrir("monde"));
await page.waitForTimeout(2500);
const m = await dansToile(page, (r) => {
  const carte = [...r.querySelectorAll("igor-piece-carte")][0];
  const find = (n, sel) => { if (n.querySelector && n.querySelector(sel)) return n.querySelector(sel); for (const c of n.querySelectorAll ? n.querySelectorAll("*") : []) { if (c.shadowRoot) { const x = find(c.shadowRoot, sel); if (x) return x; } } return null; };
  const land = find(r, ".land");
  if (!land) return null;
  const cs = getComputedStyle(land), lum = (c) => { const v = (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const fond = getComputedStyle(r.querySelector(".homelab"));
  return { fill: cs.fill, stroke: cs.stroke, lf: lum(cs.fill), ls: lum(cs.stroke), lfond: lum(fond.backgroundColor === "rgba(0, 0, 0, 0)" ? "rgb(27,26,24)" : fond.backgroundColor), arcs: find(r, ".arc") ? 1 : 0, points: find(r, ".dot") ? 1 : 0 };
});
check("Monde : les terres sont dessinées", !!m);
check(`Monde : les terres ressortent du fond (terre ${m && Math.round(m.lf)}, fond ${m && Math.round(m.lfond)})`, !!m && m.lf - 20 >= 38 && m.lf >= m.lfond + 30);
check(`Monde : les frontières sont plus claires que les terres (${m && Math.round(m.ls)} > ${m && Math.round(m.lf)})`, !!m && m.ls >= m.lf + 25);
check("Monde : arcs et points présents", !!m && m.arcs === 1 && m.points === 1);
await capture(page, "homelab-monde.png");
check("aucune erreur de la page", !site.erreurs);
await browser.close();
process.exit(bilan() ? 1 : 0);
