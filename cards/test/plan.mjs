// Essai de la carte du plan (custom:igor-plan-card) : les pièces en volumes, leur lumière, le toucher.
//   node cards/test/plan.mjs
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch (e) { console.error("Playwright est absent : npm install -g playwright && npx playwright install chromium"); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url));
const wall = path.resolve(here, "../../nives/rootfs/opt/nives/frontend/igor-wall.js");
let failed = 0;
const check = (name, ok) => { console.log((ok ? "OK      " : "ÉCHEC   ") + name); if (!ok) failed++; };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.setContent("<!doctype html><html><body style='margin:0;background:#131211'></body></html>");
await page.evaluate(() => { customElements.define("ha-card", class extends HTMLElement {}); });
await page.addScriptTag({ path: wall });
await page.evaluate(() => {
  window.calls = []; window.more = [];
  window.states = { "light.sejour": { state: "off", attributes: {} }, "light.cuisine": { state: "on", attributes: {} }, "cover.volet": { state: "open", attributes: { current_position: 100 } } };
  const card = document.createElement("igor-plan-card");
  card.setConfig({
    rooms: [
      { name: "Séjour", light: "light.sejour", points: [[47, 47], [803, 47], [803, 673], [47, 673]] },
      { name: "Cuisine", light: "light.cuisine", points: [[47, 673], [403, 673], [403, 820], [47, 820]] },
      { name: "Placard", height: 150, points: [[403, 673], [560, 673], [560, 1170], [403, 1170]] },
    ],
    cover: { entity: "cover.volet", from: [203, 0], to: [683, 0] },
  });
  document.body.appendChild(card); window.card = card;
  card.addEventListener("hass-more-info", (e) => window.more.push(e.detail.entityId));
  window.push = (changes) => { Object.assign(window.states, changes); card.hass = { states: { ...window.states }, callService: (d, s, data) => window.calls.push([d, s, data]) }; };
  window.push({});
});
const ev = (js) => page.evaluate(`(() => { const r = window.card.shadowRoot; ${js} })()`);
check("trois pièces sont dessinées, numérotées", (await ev(`return [...r.querySelectorAll(".room .num")].map((t) => t.textContent).join(",")`)) === "1,2,3");
check("la pièce dont la lumière est allumée est marquée, les autres non", (await ev(`return [...r.querySelectorAll(".room")].map((g) => g.classList.contains("on")).join(",")`)) === "false,true,false");
check("une pièce sans rien de connecté ne se touche pas", (await ev(`return [...r.querySelectorAll(".room")].map((g) => g.classList.contains("can")).join(",")`)) === "true,true,false");
await page.evaluate(() => window.firstTop = window.card.shadowRoot.querySelector(".room .top"));
await ev(`r.querySelector(".room .top").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); r.querySelector(".room .top").dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));`);
check("toucher une pièce bascule sa lumière", await page.evaluate(() => JSON.stringify(window.calls) === JSON.stringify([["light", "toggle", { entity_id: "light.sejour" }]])));
await page.evaluate(() => window.push({ "light.sejour": { state: "on", attributes: {} } }));
check("la lumière allumée éclaire la pièce, sans redessiner le plan", await ev(`return r.querySelector(".room").classList.contains("on") && window.firstTop === r.querySelector(".room .top")`));
await ev(`r.querySelector(".room .top").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));`);
await page.waitForTimeout(700);
await ev(`r.querySelector(".room .top").dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));`);
check("un appui long ouvre les réglages de la lumière, sans la basculer", await page.evaluate(() => JSON.stringify(window.more) === JSON.stringify(["light.sejour"]) && window.calls.length === 1));
await ev(`r.querySelectorAll(".room .top")[2].dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); r.querySelectorAll(".room .top")[2].dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));`);
check("toucher le placard ne fait rien", await page.evaluate(() => window.calls.length === 1));
const open = await ev(`return r.querySelector(".cover").getBBox().height`);
await page.evaluate(() => window.push({ "cover.volet": { state: "closed", attributes: { current_position: 0 } } }));
const closed = await ev(`return r.querySelector(".cover").getBBox().height`);
check("le volet descend sur la fenêtre quand il se ferme", closed > open + 5);
check("une pièce mal décrite est refusée à la configuration", await page.evaluate(() => { try { document.createElement("igor-plan-card").setConfig({ rooms: [{ name: "x", points: [[0, 0]] }] }); return false; } catch (e) { return /pièce|points/i.test(e.message); } }));
check("le mouvement se coupe si l'appareil le demande", await ev(`return r.querySelector("style").textContent.includes("prefers-reduced-motion")`));
await page.waitForTimeout(900);
await page.screenshot({ path: path.join(here, "sortie/plan.png") });
await browser.close();
console.log(failed ? `\n${failed} ÉCHEC` : "\nTout passe.");
process.exit(failed ? 1 : 0);
