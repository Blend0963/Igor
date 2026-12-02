#!/usr/bin/env node
// Essai de la carte de tuiles selon la largeur : téléphone, tablette, ordinateur.
// Vérifie qu'une tuile reste entre ses largeurs bornes (jamais écrasée, jamais étirée),
// et qu'elles passent à la ligne. Captures dans cards/test/sortie/tuiles-<largeur>.png.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch (e) { console.error("Playwright est absent : npm install -g playwright && npx playwright install chromium"); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url));
const code = readFileSync(path.join(here, "..", "..", "nives", "rootfs", "opt", "nives", "frontend", "igor-wall.js"), "utf8");
const browser = await chromium.launch();
let bad = 0;
for (const [w, h] of [[390, 800], [820, 900], [1280, 800], [1440, 820]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent("<!doctype html><html><body style='margin:0;background:#131211;height:100vh'><div id=c style='height:100vh;padding:16px;box-sizing:border-box'></div></body></html>");
  await page.evaluate(() => { customElements.define("ha-card", class extends HTMLElement {}); });
  await page.addScriptTag({ content: code });
  const sizes = await page.evaluate(async () => {
    const tiles = Array.from({ length: 23 }, (_, i) => ({ entity: "light.l" + i, name: "Tuile " + (i + 1), icon: "mdi:lightbulb" }));
    const states = Object.fromEntries(tiles.map((t, i) => [t.entity, { state: i % 4 ? "off" : "on", attributes: { friendly_name: t.name } }]));
    const card = document.createElement("igor-tiles-card");
    card.setConfig({ size: "giant", states: true, columns: 3, tiles });
    card.style.height = "100%";
    document.getElementById("c").appendChild(card);
    card.hass = { states, entities: {}, callService: () => Promise.resolve() };
    await new Promise((r) => setTimeout(r, 400));
    return [...card.shadowRoot.querySelectorAll("button")].map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
  });
  const widths = sizes.map((s) => s[0]);
  const heights = sizes.map((s) => s[1]);
  const perLine = new Set(await page.evaluate(() => [...document.querySelector("igor-tiles-card").shadowRoot.querySelectorAll("button")].map((b) => Math.round(b.getBoundingClientRect().top)))).size;
  const ok = Math.min(...heights) >= 90 && Math.max(...widths.slice(0, -1)) <= 230 && Math.max(...heights) <= Math.max(...widths.slice(0, -1)) * 1.2;
  if (!ok) bad++;
  console.log(`${ok ? "OK    " : "ÉCHEC "} ${w}px : largeur ${Math.min(...widths)}–${Math.max(...widths.slice(0, -1))} px, hauteur min ${Math.min(...heights)} px, ${perLine} lignes`);
  await page.screenshot({ path: path.join(here, "sortie", `tuiles-${w}.png`) });
  await page.close();
}
await browser.close();
process.exit(bad ? 1 : 0);
