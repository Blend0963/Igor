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

// La nuit et l'alerte : une seconde carte, avec ses réglages.
await page.evaluate(() => {
  const st = (state, attributes = {}) => ({ state, attributes });
  Object.assign(window.states, { "light.salon": st("on"), "binary_sensor.passage": st("off"), "binary_sensor.sonnette": st("off"),
    "camera.entree": st("idle", { entity_picture: "/site/api/picture/camera.entree?v=1" }) });
  window.calls = [];
  const card = document.createElement("igor-standby-card");
  card.setConfig({
    night: { when_off: ["light.salon"], presence: "binary_sensor.passage", wake_seconds: 0.6 },
    alerts: [{ entity: "binary_sensor.sonnette", state: "on", title: "On sonne", text: "Porte d'entrée", camera: "camera.entree",
      actions: [{ name: "Ouvrir le portail", service: "cover.open_cover", entity: "cover.portail" }] }],
  });
  document.body.replaceChildren(card); window.card = card;
  window.push = (changes) => { for (const k in changes) window.states[k] = typeof changes[k] === "string" ? { state: changes[k], attributes: window.states[k].attributes } : changes[k];
    card.hass = { states: { ...window.states }, callService: (d, s, data) => window.calls.push([d, s, data]) }; };
  window.push({});
});
const has = (cls) => page.evaluate((c) => window.card.shadowRoot.querySelector("ha-card").classList.contains(c), cls);
check("lumière allumée : ce n'est pas la nuit", !(await has("night")));
await page.evaluate(() => window.push({ "light.salon": "off" }));
check("tout est éteint : la veille passe en nuit", await has("night"));
await page.evaluate(() => window.push({ "binary_sensor.passage": "on" }));
check("quelqu'un passe : la veille complète revient", !(await has("night")));
await page.evaluate(() => window.push({ "binary_sensor.passage": "off" }));
await page.waitForTimeout(900);
check("puis elle s'éteint de nouveau", await has("night"));
await page.evaluate(() => window.card.shadowRoot.querySelector("ha-card").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
check("un toucher réveille aussi", !(await has("night")));

check("pas d'alerte au repos", !(await has("alert")));
await page.evaluate(() => window.push({ "binary_sensor.sonnette": "on" }));
check("la sonnette prend l'écran", (await has("alert")) && (await q(".al .ti")) === "On sonne" && (await q(".al .tx2")) === "Porte d'entrée");
check("l'alerte sort de la nuit", !(await has("night")));
check("l'image de la caméra est celle de l'entité", await page.evaluate(() => (window.card.shadowRoot.querySelector(".al img") || {}).src.endsWith("/site/api/picture/camera.entree?v=1")));
await page.evaluate(() => window.card.shadowRoot.querySelector(".al button.act").click());
check("le bouton appelle le service prévu", await page.evaluate(() => JSON.stringify(window.calls) === JSON.stringify([["cover", "open_cover", { entity_id: "cover.portail" }]])));
await page.evaluate(() => window.card.shadowRoot.querySelector(".al button.no").click());
check("« Ignorer » referme l'alerte", !(await has("alert")));
await page.evaluate(() => window.push({}));
check("elle ne revient pas tant que l'état n'a pas changé", !(await has("alert")));
await page.evaluate(() => { window.push({ "binary_sensor.sonnette": "off" }); window.push({ "binary_sensor.sonnette": "on" }); });
check("une nouvelle sonnerie la rouvre", await has("alert"));
await page.waitForTimeout(1200);
await page.screenshot({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "sortie/veille-alerte.png") });

// Le compte à rebours : la clé retirée, l'écran s'éteindra dans cinq minutes (c'est Home Assistant qui l'éteint).
await page.evaluate(() => {
  const card = document.createElement("igor-standby-card");
  card.setConfig({ watch: [{ entity: "binary_sensor.cle", state: "off", text: "Clé retirée : l'écran s'éteint dans {}.", countdown: 5 }] });
  document.body.replaceChildren(card); window.card = card;
  card.hass = { states: { "binary_sensor.cle": { state: "off", attributes: {}, last_changed: new Date(Date.now() - 20000).toISOString() } } };
});
const c1 = await q(".say .tx");
check("clé retirée : la phrase donne le temps restant", /^Clé retirée : l'écran s'éteint dans 4 min \d\d\.$/.test(c1 || ""));
await page.waitForTimeout(2200);
const c2 = await q(".say .tx");
check("le compte à rebours descend", !!c2 && c2 !== c1 && /dans 4 min \d\d\.$/.test(c2));
await page.evaluate(() => { window.card.hass = { states: { "binary_sensor.cle": { state: "off", attributes: {}, last_changed: new Date(Date.now() - 400000).toISOString() } } }; });
await page.waitForTimeout(700);
check("temps écoulé : il s'arrête à zéro", ((await q(".say .tx")) || "").endsWith("dans 0 min 00."));
await page.evaluate(() => { window.card.hass = { states: { "binary_sensor.cle": { state: "on", attributes: {}, last_changed: new Date().toISOString() } } }; });
await page.waitForTimeout(800);
check("clé remise : la phrase calme revient", (await q(".say .tx")) === "Tout va bien à la maison.");

check("le mouvement se coupe si l'appareil le demande (prefers-reduced-motion)", await page.evaluate(() => [...window.card.shadowRoot.querySelectorAll("style")].some((s) => s.textContent.includes("prefers-reduced-motion"))));
await page.screenshot({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "sortie/veille.png") });
await browser.close();
console.log(failed ? `\n${failed} ÉCHEC` : "\nTout passe.");
process.exit(failed ? 1 : 0);
