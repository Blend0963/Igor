#!/usr/bin/env node
// Essai de la carte « Son du salon » (igor-sound-card) : volume, Bluetooth, appareil connecté.
// Vérifie les appels envoyés et le texte affiché, sans Home Assistant (appels enregistrés).
// Capture dans cards/test/sortie/son.png.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch (e) { console.error("Playwright est absent."); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url));
const code = readFileSync(path.join(here, "..", "..", "nives", "rootfs", "opt", "nives", "frontend", "igor-wall.js"), "utf8");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 420, height: 320 } });
await page.setContent("<!doctype html><html><body style='margin:0;background:#131211'><div id=c style='padding:16px'></div></body></html>");
await page.evaluate(() => { customElements.define("ha-card", class extends HTMLElement {}); });
await page.addScriptTag({ content: code });
const r = await page.evaluate(async () => {
  const out = {};
  const calls = [];
  const st = (state, attributes) => ({ state, attributes: attributes || {}, last_changed: "", last_updated: "" });
  const states = {
    "input_number.volume_tele": st("40", { min: 0, max: 80, step: 2, unit_of_measurement: "%" }),
    "input_boolean.bluetooth": st("on"),
    "input_button.bluetooth_appairer": st("unknown"),
    "input_button.bluetooth_deconnecter": st("unknown"),
    "input_text.bluetooth_appareil": st("<img src=x onerror=window.pwned=1>Casque"),
  };
  const card = document.createElement("igor-sound-card");
  card.setConfig({});
  document.getElementById("c").appendChild(card);
  card.hass = { states, entities: {}, callService: (d, s, data, target) => { calls.push([d + "." + s, target && target.entity_id, data]); return Promise.resolve(); } };
  const root = card.shadowRoot;
  const range = root.querySelector("input[type=range]");
  out.range = [range.min, range.max, range.step, range.value];
  out.shown = root.querySelector(".val").textContent;
  out.device = root.querySelector(".dev").textContent;
  out.pwned = !!window.pwned;
  range.value = "60"; range.dispatchEvent(new Event("input"));
  out.callsAfterInput = calls.length;
  out.shownWhileMoving = root.querySelector(".val").textContent;
  range.dispatchEvent(new Event("change"));
  root.querySelector("button.bt").click();
  root.querySelector("button.pair").click();
  root.querySelector("button.drop").click();
  out.calls = calls.slice();
  out.btOn = root.querySelector("button.bt").classList.contains("on");
  // Plus d'appareil, Bluetooth éteint, volume absent.
  const s2 = Object.assign({}, states, { "input_text.bluetooth_appareil": st(""), "input_boolean.bluetooth": st("off") });
  delete s2["input_number.volume_tele"];
  card.hass = { states: s2, entities: {}, callService: (d, s, data, target) => { calls.push([d + "." + s, target && target.entity_id, data]); return Promise.resolve(); } };
  out.device2 = root.querySelector(".dev").textContent;
  out.rangeDisabled = root.querySelector("input[type=range]").disabled;
  out.btOff = !root.querySelector("button.bt").classList.contains("on");
  // Une configuration d'un mauvais domaine retombe sur l'entité par défaut.
  const c2 = document.createElement("igor-sound-card");
  c2.setConfig({ volume: "light.salon", bluetooth: "script.x" });
  out.fallback = [c2.config.volume, c2.config.bluetooth];
  return out;
});
await page.screenshot({ path: path.join(here, "sortie", "son.png") });
await browser.close();
const expect = [
  ["curseur aux bornes de l'entité", JSON.stringify(r.range) === JSON.stringify(["0", "80", "2", "40"])],
  ["valeur affichée", r.shown === "40 %"],
  ["appareil en texte, jamais en HTML", r.device.includes("<img") && !r.pwned],
  ["rien d'envoyé pendant le glissement", r.callsAfterInput === 0 && r.shownWhileMoving === "60 %"],
  ["volume envoyé au relâcher", JSON.stringify(r.calls[0]) === JSON.stringify(["input_number.set_value", "input_number.volume_tele", { value: 60 }])],
  ["Bluetooth basculé", JSON.stringify(r.calls[1]) === JSON.stringify(["input_boolean.toggle", "input_boolean.bluetooth", {}])],
  ["appairer", JSON.stringify(r.calls[2]) === JSON.stringify(["input_button.press", "input_button.bluetooth_appairer", {}])],
  ["déconnecter", JSON.stringify(r.calls[3]) === JSON.stringify(["input_button.press", "input_button.bluetooth_deconnecter", {}])],
  ["Bluetooth allumé montré", r.btOn],
  ["aucun appareil", r.device2 === "Aucun appareil connecté"],
  ["volume absent : curseur désactivé", r.rangeDisabled],
  ["Bluetooth éteint montré", r.btOff],
  ["mauvais domaine refusé", JSON.stringify(r.fallback) === JSON.stringify(["input_number.volume_tele", "input_boolean.bluetooth"])],
];
let bad = 0;
for (const [name, ok] of expect) { if (!ok) bad++; console.log((ok ? "OK     " : "ÉCHEC  ") + name); }
if (bad) { console.log(JSON.stringify(r, null, 1)); process.exit(1); }
