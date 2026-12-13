#!/usr/bin/env node
// Essai de la carte « Son du salon » (igor-sound-card) : volume, Bluetooth, appareil connecté ;
// sur le site d'Igor, le son de la maison par /son (simulé), et le repli sur Home Assistant.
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
  // Sur le site d'Igor (hass.igorSite) : /son d'abord ; l'état de la machine du son, les gestes par le site.
  const api = [];
  let etatSon = { v: 1, general: { volume: 35, muet: false, sortie: "casque" }, tele: { volume: 20 }, bluetooth: { actif: true, appareil: "<b>Casque</b>" } };
  const c3 = document.createElement("igor-sound-card");
  c3.setConfig({});
  document.getElementById("c").appendChild(c3);
  const callsAvant = calls.length;
  c3.hass = { igorSite: true, states, entities: {}, callService: () => { calls.push(["ha"]); return Promise.resolve(); },
    callApi: (m, chemin, corps) => {
      api.push([m, chemin, corps || null]);
      if (m === "POST" && chemin === "igor/son/muet") etatSon = Object.assign({}, etatSon, { general: Object.assign({}, etatSon.general, { muet: corps.muet }) });
      return Promise.resolve(JSON.parse(JSON.stringify(etatSon)));
    } };
  await new Promise((r) => setTimeout(r, 50));
  const r3 = c3.shadowRoot;
  const glissieres = [...r3.querySelectorAll("input[type=range]")];
  out.site = {
    shown: r3.querySelector(".val").textContent,
    dev: r3.querySelector(".dev").textContent,
    deux: glissieres.length === 2 && glissieres.every((g) => !g.closest(".vol").hidden),
    valeurs: glissieres.map((g) => g.value),
  };
  glissieres[0].value = "50"; glissieres[0].dispatchEvent(new Event("input")); glissieres[0].dispatchEvent(new Event("change"));
  glissieres[1].value = "10"; glissieres[1].dispatchEvent(new Event("input")); glissieres[1].dispatchEvent(new Event("change"));
  [...r3.querySelectorAll("button")].find((b) => b.textContent === "Muet").click();
  r3.querySelector("button.bt").click();
  r3.querySelector("button.pair").click();
  await new Promise((r) => setTimeout(r, 50));
  out.site.api = api.slice();
  out.site.muetMontre = r3.querySelector(".val").textContent;
  out.site.aucunAppelHa = calls.length === callsAvant;
  // Un site qui ne propose pas /son : l'ancien chemin par Home Assistant.
  const c4 = document.createElement("igor-sound-card");
  c4.setConfig({});
  document.getElementById("c").appendChild(c4);
  c4.hass = { igorSite: true, states, entities: {}, callService: () => Promise.resolve(), callApi: () => Promise.reject(new Error("403")) };
  await new Promise((r) => setTimeout(r, 50));
  out.repli = [c4.shadowRoot.querySelector(".val").textContent, [...c4.shadowRoot.querySelectorAll(".vol")].filter((v) => !v.hidden).length];
  c3.remove(); c4.remove();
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
  ["site : l'état de /son montré (général, casque, appareil en texte)", r.site.shown === "35 %" && r.site.dev === "Connecté : <b>Casque</b> · casque" && r.site.deux && JSON.stringify(r.site.valeurs) === JSON.stringify(["35", "20"])],
  ["site : les gestes passent par /son", JSON.stringify(r.site.api.slice(1).map((a) => [a[0], a[1], a[2]])) === JSON.stringify([
    ["POST", "igor/son/volume", { cible: "general", volume: 50 }], ["POST", "igor/son/volume", { cible: "tele", volume: 10 }],
    ["POST", "igor/son/muet", { muet: true }], ["POST", "igor/son/bluetooth", { action: "eteindre" }], ["POST", "igor/son/bluetooth", { action: "appairer" }]]) && r.site.aucunAppelHa],
  ["site : muet montré", r.site.muetMontre.startsWith("Muet")],
  ["site sans /son : l'ancien chemin", r.repli[0] === "40 %" && r.repli[1] === 1],
  ["volume absent : curseur désactivé", r.rangeDisabled],
  ["Bluetooth éteint montré", r.btOff],
  ["mauvais domaine refusé", JSON.stringify(r.fallback) === JSON.stringify(["input_number.volume_tele", "input_boolean.bluetooth"])],
];
let bad = 0;
for (const [name, ok] of expect) { if (!ok) bad++; console.log((ok ? "OK     " : "ÉCHEC  ") + name); }
if (bad) { console.log(JSON.stringify(r, null, 1)); process.exit(1); }
