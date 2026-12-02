// Essai de l'écran qui répond (public/site/site-igor.js) : ce qui s'anime quand on parle à Igor.
// Le site, Igor et les cartes sont simulés ; seul le script de la page est le vrai.
//   node scripts/essai-ecran-igor.mjs
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch (e) { console.error("Playwright est absent."); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url));
let failed = 0;
const check = (name, ok) => { console.log((ok ? "OK      " : "ÉCHEC   ") + name); if (!ok) failed++; };

const answers = [
  { answer: "Demain à Paris, trois degrés le matin.", scene: [{ type: "meteo" }, { type: "agenda" }, { type: "train" }] },
  { answer: "Vingt-quatre minutes pour le dentiste.", scene: [{ type: "meteo" }, { type: "trajet" }] },
];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.route("**/x/igor/ask", async (route) => { await new Promise((r) => setTimeout(r, 500)); await route.fulfill({ json: answers.shift() }); });
await page.route("**/page", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><html><body style='margin:0;background:#131211'></body></html>" }));
await page.goto("http://essai.invalid/page");
await page.evaluate(() => {
  window.IgorSite = { api: "/x", me: () => ({ talk: true, voice: false }), hass: () => ({ states: {} }), onHass: () => () => {},
    createCard: (cfg) => { const d = document.createElement("div"); d.textContent = cfg.type; d.dataset.type = cfg.type; return d; } };
});
await page.addScriptTag({ path: path.join(here, "../public/site/site-igor.js") });
const sh = (js) => page.evaluate(`(() => { const r = [...document.body.children].find((n) => n.shadowRoot && n.shadowRoot.querySelector(".veil")).shadowRoot; ${js} })()`);

await page.evaluate(() => { window.IgorVoice.start(); window.IgorVoice.listen(); });
check("à l'écoute, les barres de la voix sont là", (await sh(`return r.querySelectorAll(".wave i").length`)) >= 5);

await page.evaluate(() => window.IgorVoice.ask("quel temps fait-il demain à Paris ?"));
check("la question s'écrit mot à mot", (await sh(`return r.querySelectorAll(".q .w").length`)) === 7);
await page.waitForTimeout(900);
check("la réponse s'écrit mot à mot", (await sh(`return r.querySelectorAll(".a .w").length`)) === 7);
check("trois cartes arrivent", (await sh(`return r.querySelectorAll(".scene > div").length`)) === 3);
check("elles arrivent en décalé", (await sh(`return [...r.querySelectorAll(".scene > div")].map((d) => d.style.animationDelay).join(",")`)) === "0s,0.25s,0.5s");
check("le filet du temps restant tourne", (await sh(`const b = r.querySelector(".left"); return !!b && getComputedStyle(b).animationName !== "none" && parseFloat(getComputedStyle(b).animationDuration) >= 20`)));

await sh(`window.keep = r.querySelector('.scene [data-type="meteo"]').parentElement;`);
await page.evaluate(() => window.IgorVoice.ask("et pour aller chez le dentiste ?"));
await page.waitForTimeout(150);
check("pendant la seconde demande, les cartes restent à l'écran", (await sh(`return r.querySelectorAll(".scene > div").length`)) === 3 && (await sh(`return r.querySelector(".scene").classList.contains("wait")`)));
await page.waitForTimeout(900);
check("la carte commune n'est pas refaite", await sh(`return window.keep === r.querySelector('.scene [data-type="meteo"]').parentElement && window.keep.isConnected`));
check("les cartes devenues inutiles partent", (await sh(`return [...r.querySelectorAll(".scene > div:not(.gone) [data-type]")].map((d) => d.dataset.type).join(",")`)) === "meteo,trajet");
check("la nouvelle carte est cernée un instant", await sh(`return r.querySelector('.scene [data-type="trajet"]').parentElement.classList.contains("new") && !window.keep.classList.contains("new")`));
check("le mouvement se coupe si l'appareil le demande", await sh(`return r.querySelector("style").textContent.includes("prefers-reduced-motion")`));
await page.waitForTimeout(700);
await page.screenshot({ path: path.join(here, "../../../../cards/test/sortie/ecran-igor.png") });
await browser.close();
console.log(failed ? `\n${failed} ÉCHEC` : "\nTout passe.");
process.exit(failed ? 1 : 0);
