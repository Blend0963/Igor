// Essai de la carte de veille du mur (custom:igor-standby-card) : ce qui bouge, et ce qui ne doit pas bouger.
//   node cards/test/veille.mjs
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch (e) { console.error("Playwright est absent : npm install -g playwright && npx playwright install chromium"); process.exit(2); }
const wall = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../nives/rootfs/opt/nives/frontend/igor-wall.js");
let failed = 0;
const check = (name, ok) => { console.log((ok ? "OK      " : "ÉCHEC   ") + name); if (!ok) failed++; };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.setContent("<!doctype html><html><body style='margin:0;background:#131211'></body></html>");
await page.evaluate(() => { customElements.define("ha-card", class extends HTMLElement {}); });
await page.addScriptTag({ path: wall });
await page.evaluate(() => {
  const st = (state, attributes = {}) => ({ state, attributes });
  window.states = {
    "sensor.dedans": st("20.5", { unit_of_measurement: "°C" }), "sensor.train": st("6", { unit_of_measurement: "min" }),
    "sensor.demain": st("3"), "binary_sensor.cle": st("on"), "light.salon": st("on"),
  };
  const card = document.createElement("igor-standby-card");
  card.setConfig({
    glance: [{ entity: "sensor.dedans", name: "Dedans" }, { entity: "sensor.train", name: "Ligne J" }],
    lights: [{ entity: "light.salon", name: "Salon" }],
    watch: [{ entity: "binary_sensor.cle", state: "off", text: "La clé n'est pas sur son socle." }],
    phrases: [{ entity: "sensor.demain", text: "Demain : {}° le matin." }, { entity: "sensor.absent", text: "Jamais affichée {}." }],
    phrase_seconds: 0.6,
  });
  document.body.appendChild(card); window.card = card;
  window.push = (changes) => { Object.assign(window.states, changes); card.hass = { states: { ...window.states } }; };
  window.push({});
});
const root = () => page.evaluateHandle(() => window.card.shadowRoot);
const q = (sel) => page.evaluate((s) => { const e = window.card.shadowRoot.querySelector(s); return e ? e.textContent : null; }, sel);

check("la phrase de la maison s'affiche", (await q(".say .tx")) === "Tout va bien à la maison.");
await page.evaluate(() => { window.firstRow = window.card.shadowRoot.querySelector(".row"); });
await page.evaluate(() => window.push({}));
check("une mise à jour sans changement ne refait pas les lignes", await page.evaluate(() => window.firstRow === window.card.shadowRoot.querySelector(".row")));
check("rien n'est marqué comme changé au premier affichage", await page.evaluate(() => !window.card.shadowRoot.querySelector(".row.chg")));

await page.evaluate(() => window.push({ "sensor.train": { state: "18", attributes: { unit_of_measurement: "min" } } }));
check("la valeur qui change est mise à jour", (await page.evaluate(() => window.card.shadowRoot.querySelectorAll(".row b")[1].textContent)).startsWith("18"));
check("seule la ligne qui change est marquée", await page.evaluate(() => { const r = window.card.shadowRoot.querySelectorAll(".row"); return !r[0].classList.contains("chg") && r[1].classList.contains("chg"); }));

await page.waitForTimeout(1500);
const seen = new Set();
for (let i = 0; i < 12; i++) { seen.add(await q(".say .tx")); await page.waitForTimeout(250); }
check("la phrase alterne avec les phrases données", seen.has("Tout va bien à la maison.") && seen.has("Demain : 3° le matin."));
check("une phrase dont l'entité manque n'est jamais affichée", ![...seen].some((t) => t && t.includes("Jamais")));

await page.evaluate(() => window.push({ "binary_sensor.cle": { state: "off", attributes: {} } }));
await page.waitForTimeout(1600);
const during = new Set();
for (let i = 0; i < 8; i++) { during.add(await q(".say .tx")); await page.waitForTimeout(250); }
check("quand quelque chose ne va pas, la phrase le dit et ne tourne plus", during.size === 1 && [...during][0].includes("La clé n'est pas sur son socle."));

check("le mouvement se coupe si l'appareil le demande (prefers-reduced-motion)", await page.evaluate(() => [...window.card.shadowRoot.querySelectorAll("style")].some((s) => s.textContent.includes("prefers-reduced-motion"))));
await page.screenshot({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "sortie/veille.png") });
await browser.close();
console.log(failed ? `\n${failed} ÉCHEC` : "\nTout passe.");
process.exit(failed ? 1 : 0);
