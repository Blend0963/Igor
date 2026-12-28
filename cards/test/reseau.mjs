#!/usr/bin/env node
// La carte réseau (« Relancer le tunnel », deux appuis) et la carte Proxmox avec l'intégration de HACS
// (`proxmoxve_custom`, entités en français). États simulés, noms neutres : rien contre un vrai Home Assistant.
//   node cards/test/reseau.mjs     (capture reseau.png dans cards/test/sortie/)
import { createRequire } from "node:module";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch { console.error("Playwright est absent."); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url));
const code = readFileSync(path.join(here, "..", "..", "nives", "rootfs", "opt", "nives", "frontend", "igor-wall.js"), "utf8");
let bad = 0;
const check = (nom, ok) => { if (!ok) bad++; console.log((ok ? "OK     " : "ÉCHEC  ") + nom); };
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 420, height: 720 } });
const erreurs = []; page.on("pageerror", (e) => erreurs.push(String(e)));
await page.setContent("<!doctype html><html lang=fr><body style='margin:0;padding:14px;background:#131211;display:grid;gap:14px'><div id=a></div><div id=b></div></body></html>");
await page.evaluate(() => { customElements.define("ha-card", class extends HTMLElement {}); });
await page.addScriptTag({ content: code });
await page.evaluate(() => {
  const s = (state, attributes = {}) => ({ state: String(state), attributes });
  const p = "sensor.opn_", n = "sensor.node_a_", v = "sensor.lxc_ct_b_100_";
  window.states = { [p + "interface_wan_inbytes_kilobytes_per_second"]: s(5000), [p + "gateway_wan_dhcp_status"]: s("online"), [p + "gateway_tunnel_status"]: s("online"),
    [n + "cpu_utilise"]: s(34), [n + "memoire_utilisee_en_pourcentage"]: s(61), "binary_sensor.node_a_etat": s("on"), [n + "machines_virtuelles_actives"]: s(3), [v + "cpu_utilise"]: s(7), [v + "memoire_utilisee_en_pourcentage"]: s(42), "binary_sensor.lxc_ct_b_100_etat": s("on"), "sensor.zfs_a_pool_etat": s("ONLINE") };
  const entities = {}; Object.keys(states).filter((i) => !/opn_/.test(i)).forEach((i) => { entities[i] = { platform: "proxmoxve_custom", device_id: /zfs/.test(i) ? "z" : /lxc/.test(i) ? "l" : "n" }; });
  window.appels = []; window.refuser = false;
  // Comme le site : chaque relevé recopie tous les états (jamais les mêmes objets).
  window.donner = () => { const h = { states: JSON.parse(JSON.stringify(states)), entities, devices: { n: { name: "Node a" }, l: { name: "LXC ct-b (100)" }, z: { name: "ZFS a Pool pool" } }, callWS: () => Promise.resolve({}), callApi: () => Promise.resolve([]),
    callService: (d, x, data, cible) => { appels.push([d + "." + x, cible && cible.entity_id]); return refuser ? Promise.reject(new Error("not allowed")) : Promise.resolve({}); } }; net.hass = h; pve.hass = h; };
  window.net = document.createElement("igor-net-card"); net.setConfig({ title: "opnsense · wan", down: p + "interface_wan_inbytes_kilobytes_per_second", status: { entity: p + "gateway_wan_dhcp_status" }, gateways: "auto" });
  window.pve = document.createElement("igor-proxmox-card"); pve.setConfig({ title: "proxmox" });
  a.appendChild(net); b.appendChild(pve); donner();
});
const texte = (q, c = "net") => page.evaluate(([x, k]) => { const e = window[k].shadowRoot.querySelector(x); return e && !e.hidden ? e.innerText : ""; }, [q, c]);
const clic = () => page.evaluate(() => net.shadowRoot.querySelector(".relance button").click());
const nb = () => page.evaluate(() => appels.length);
const maj = (f) => page.evaluate(`(${f})(); donner();`);

check("sans le script : pas de bouton", (await texte(".relance")) === "");
await maj(() => { states["script.relancer_tunnel"] = { state: "off", attributes: { friendly_name: "Relancer le tunnel", last_triggered: "2026-12-28T09:12:00+00:00" } }; });
check("avec le script : son nom et la dernière relance", /dernière relance 28 déc/.test(await texte(".relance")) && /Relancer le tunnel/.test(await texte(".relance")));
await page.screenshot({ path: path.join((mkdirSync(path.join(here, "sortie"), { recursive: true }), here), "sortie", "reseau.png") });
await clic();
check("premier appui : il demande, rien ne part", (await texte(".relance button")) === "Confirmer ?" && (await nb()) === 0);
await page.waitForTimeout(2000); await page.evaluate(() => donner());
check("un relevé du site pendant la question ne la retire pas", (await texte(".relance button")) === "Confirmer ?");
await page.waitForTimeout(2300);
check("sans second appui, il se désarme", (await texte(".relance button")) === "Relancer le tunnel" && (await nb()) === 0);
await clic(); await clic(); await clic();
check("second appui : le script part, une seule fois", JSON.stringify(await page.evaluate(() => appels)) === '[["script.turn_on","script.relancer_tunnel"]]');
await maj(() => { states["script.relancer_tunnel"] = { state: "on", attributes: { friendly_name: "Relancer le tunnel" } }; });
check("pendant la relance : « Relance… », bouton éteint", (await texte(".relance button")) === "Relance…" && await page.evaluate(() => net.shadowRoot.querySelector(".relance button").disabled));
await maj(() => { states["script.relancer_tunnel"] = { state: "off", attributes: { friendly_name: "Relancer le tunnel" } }; refuser = true; });
await clic(); await clic(); await page.waitForTimeout(1700);
check("refusé : le bouton revient", (await texte(".relance button")) === "Relancer le tunnel");
await maj(() => { states["script.relancer_tunnel"] = { state: "unavailable", attributes: {} }; });
check("script indisponible : pas de bouton", (await texte(".relance")) === "");
const t = await page.evaluate(() => pve.shadowRoot.textContent);
check("Proxmox de HACS : processeur, mémoire, machines (" + t.replace(/\s+/g, " ").slice(-150) + ")", /34/.test(t) && /61/.test(t) && /42/.test(t) && /ct-b/.test(t) && /3 vm/.test(t));
check("aucune erreur de la page" + erreurs.join(), !erreurs.length);
await browser.close();
process.exit(bad ? 1 : 0);
