/**
 * Le banc d'essai du site : la vraie passerelle, la vraie page et les vraies
 * cartes, dans un vrai navigateur, sans Home Assistant.
 *
 *   npx tsx scripts/banc-site.ts <dossier des tableaux de bord> [dossier de sortie]
 *
 * Le dossier contient des fichiers igor-*.yaml (la configuration brute des
 * tableaux de bord) ; il n'est pas dans ce dépôt, qui est public. Les états
 * sont inventés d'après les entités que les tableaux de bord nomment. Le banc
 * joue aussi le proxy : /igor-…/… et /nives_static/… comme en service.
 *
 * BANC_THEME="Igor Journal" habille les pages avec ce thème (par défaut : Igor Sobre, comme le site).
 * BANC_PAGES=igor-wall/maison,igor-admin/igor ne passe que ces pages.
 *
 * Il vérifie : chaque page de chaque tableau de bord s'affiche sans erreur
 * de script ; un rôle ne voit pas le tableau de bord d'un autre ; une
 * commande hors du rôle est refusée. Une capture par page est écrite.
 */
import express from "express";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadDashboards, mdiIcon, themeCss } from "../src/site/dashboards.js";
import { parseRoles } from "../src/site/roles.js";
import { createSiteRouter, type SiteState } from "../src/site/router.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..", "..", "..", "..");
const dir = process.argv[2];
const out = path.resolve(process.argv[3] ?? path.join(here, "sortie"));
if (!dir) {
  console.error("usage : npx tsx scripts/banc-site.ts <dossier des tableaux de bord> [sortie]");
  process.exit(2);
}
const dashboards = loadDashboards(dir);
const names = [...dashboards.keys()];
if (!names.length) {
  console.error("aucun fichier igor-*.yaml dans " + dir);
  process.exit(2);
}

// Des états plausibles pour chaque entité nommée.
const ids = new Set(JSON.stringify([...dashboards.values()]).match(/\b[a-z_]+\.[a-z0-9_]+\b/g) ?? []);
const DOMAINS: Record<string, string> = { light: "off", switch: "on", input_boolean: "off", binary_sensor: "off", cover: "closed", fan: "off", vacuum: "docked", media_player: "idle", scene: "2026-01-01T00:00:00+00:00", weather: "cloudy", camera: "idle", input_text: "", input_number: "1.5", input_button: "unknown", select: "Tout", input_select: "Vidange", number: "100", text: "", button: "unknown", device_tracker: "home", zone: "0", assist_satellite: "idle", script: "off", notify: "unknown" };
const now = new Date().toISOString();
const states: SiteState[] = [...ids]
  .filter((id) => id.split(".")[0] in DOMAINS || id.startsWith("sensor."))
  .map((id, i) => {
    const domain = id.split(".")[0];
    const sensor = domain === "sensor";
    return { entity_id: id, state: sensor ? String(10 + (i % 60)) : DOMAINS[domain], attributes: sensor ? { unit_of_measurement: /temp/.test(id) ? "°C" : "%" } : domain === "weather" ? { temperature: 7, temperature_unit: "°C", wind_speed: 11 } : domain === "light" ? { friendly_name: "Salon", brightness: 150, supported_color_modes: ["color_temp", "rgb"], min_color_temp_kelvin: 2000, max_color_temp_kelvin: 6500, color_temp_kelvin: 3000 } : {}, last_changed: now, last_updated: now };
  });
if (states[0]) states.find((s) => s.entity_id.startsWith("light."))!.state = "on";

const calls: string[] = [];
const roles = parseRoles({
  roles: [
    { name: "tout", users: ["tout"], read: ["*"], talk: true, call: [{ services: ["*"], entities: ["*"], bare: true }], dashboards: names, home: "/" + names[0], ...(process.env.BANC_THEME ? { theme: process.env.BANC_THEME } : {}) },
    { name: "un-seul", users: ["un-seul"], read: ["light.*"], call: [{ services: ["light.*"], entities: ["light.*"] }], dashboards: [names[0]] },
  ],
});
const app = express();
// Le proxy : il dit qui est là (ici, d'après un cookie d'essai) et réécrit les adresses.
app.use((req, _res, next) => {
  req.headers["remote-user"] = /banc=([a-z-]+)/.exec(req.headers.cookie ?? "")?.[1] ?? "tout";
  if (/^\/igor-/.test(req.url)) req.url = "/site/t" + req.url;
  else if (req.url.startsWith("/nives_static/")) req.url = "/site" + req.url;
  next();
});
app.use(
  "/site/api",
  createSiteRouter({
    roles,
    trustedProxies: ["127.0.0.1", "::1", "::ffff:127.0.0.1"],
    dashboards: async () => dashboards,
    icon: mdiIcon,
    themeCss: ((themed) => (name?: string, d?: string) => themed(name ?? (d === "igor-voiture" ? "Igor Journal" : undefined)))(themeCss(path.join(repo, "nives/rootfs/opt/igor-themes/igor-journal.yaml"), "Igor Sobre")),
    log: () => {},
    ha: {
      states: async () => states,
      call: async (d, s, e, _data, wantResponse) => {
        if (!wantResponse) calls.push(`${d}.${s} ${e.join(",")}`);
        return d === "weather" ? Object.fromEntries(e.map((id) => [id, { forecast: [1, 2, 3, 4, 5, 6].map((h) => ({ datetime: new Date(Date.now() + h * 3600e3).toISOString(), temperature: 5 + h, templow: 2, condition: "cloudy" })) }])) : {};
      },
      // Une courbe par entité : une valeur par heure sur deux jours.
      history: async (_start, ids) => ids.map((id, k) => Array.from({ length: 48 }, (_x, i) => ({ entity_id: id, state: String(20 + k + Math.sin(i / 4) * 5), last_changed: new Date(Date.now() - (48 - i) * 3600e3).toISOString() }))),
    },
    ask: async (messages) => messages.map(() => ({})),
    // Igor, pour le banc : il répète, et « choisit » les deux premières cartes.
    igor: { ask: async (_user, text) => ({ answer: `Presque. La lumière du salon est allumée. (Vous avez demandé : ${text})`, actions: [] }), judge: async () => '{"cartes":["c1","c4"]}' },
  })
);
app.use("/site/nives_static", express.static(path.join(repo, "nives/rootfs/opt/nives/frontend")));
app.get(/^\/site\/t\/igor-/, (_req, res) => res.sendFile(path.join(here, "..", "public", "site", "mur.html")));
app.use(express.static(path.join(here, "..", "public")));
const server = app.listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;

const { chromium } = createRequire(import.meta.url)("playwright") as typeof import("playwright");
const browser = await chromium.launch();
mkdirSync(out, { recursive: true });
let failed = 0;
const check = (ok: boolean, label: string, detail = "") => {
  console.log((ok ? "  ok   " : "  RATÉ ") + label + (detail ? " — " + detail : ""));
  if (!ok) failed++;
};

const SIZES: Record<string, [number, number]> = { "igor-mur": [1920, 1080], "igor-voiture": [1024, 600], "igor-admin": [412, 915], "igor-tablette": [1280, 800] };
for (const name of names) {
  const [width, height] = SIZES[name] ?? [1600, 900];
  const page = await browser.newPage({ viewport: { width, height } });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let first = true;
  for (const view of dashboards.get(name)!.views as { path?: string; cards?: { type?: string }[] }[]) {
    const label = `${name}/${view.path ?? ""}`;
    if (process.env.BANC_PAGES && !process.env.BANC_PAGES.split(",").includes(label)) continue;
    if (view.cards?.[0]?.type === "custom:igor-gps-card") {
      console.log("  --   " + label + " — la carte (Igor Explorer) n'est pas encore sur le site");
      continue;
    }
    errors.length = 0;
    // La première page est ouverte par son adresse (avec l'écran de démarrage
    // d'Igor), les suivantes comme le font les onglets et les boutons du mur.
    if (first) await page.goto(`${origin}/${label}`);
    else await page.evaluate(`history.pushState(null, "", "/${label}"); window.dispatchEvent(new CustomEvent("location-changed"))`);
    await page.waitForTimeout(first ? 9000 : 2500);
    first = false;
    const drawn = (await page.evaluate(`(() => {
      const root = document.querySelector("home-assistant")?.shadowRoot?.querySelector("home-assistant-main")?.shadowRoot?.querySelector("ha-panel-lovelace")?.shadowRoot?.querySelector("hui-root")?.shadowRoot;
      const top = root?.querySelector("#view")?.firstElementChild;
      return top && location.pathname === "/${label}" ? top.localName + " " + Math.round(top.getBoundingClientRect().height) : "";
    })()`)) as string;
    if ((await page.evaluate("location.pathname")) !== "/" + label) {
      console.log("  --   " + label + " — onglet retiré du site (il ne mène qu'à Home Assistant)");
      continue;
    }
    await page.screenshot({ path: path.join(out, `${name}--${view.path ?? "0"}.png`) });
    check(!!drawn && !/ 0$/.test(drawn) && !errors.length, label, errors[0] ?? drawn);
  }
  await page.close();
}

// Parler à Igor : la question écrite, la réponse et les cartes choisies.
{
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${origin}/${names.includes("igor-mur") ? "igor-mur" : names[0]}/`);
  await page.waitForTimeout(9000);
  await page.screenshot({ path: path.join(out, "igor--veille.png") });
  await page.evaluate(`window.IgorVoice.ask("je pars, est-ce que tout est bon ?")`);
  await page.waitForTimeout(3500);
  await page.screenshot({ path: path.join(out, "igor--reponse.png") });
  const shown = (await page.evaluate(`(() => { const r = [...document.body.children].find((n) => n.shadowRoot && n.shadowRoot.querySelector(".veil")); return r ? r.shadowRoot.querySelector(".a").textContent + " | " + r.shadowRoot.querySelectorAll(".scene > div").length : ""; })()`)) as string;
  check(/^Presque.* \| 2$/.test(shown) && !errors.length, "Igor répond et l'écran montre les cartes choisies", errors[0] ?? shown);
  // L'appui long : les réglages d'une lumière.
  const light = states.find((s) => s.entity_id.startsWith("light."))?.entity_id;
  if (light) {
    await page.evaluate(`window.IgorVoice && document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); window.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: "${light}" } }))`);
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(out, "igor--reglages.png") });
    const sheet = (await page.evaluate(`(() => { const r = [...document.body.children].find((n) => n.shadowRoot && n.shadowRoot.querySelector(".sheet")); return r ? r.shadowRoot.querySelectorAll("input[type=range]").length + " " + r.shadowRoot.querySelectorAll(".dots button").length : ""; })()`)) as string;
    check(sheet === "2 10" && !errors.length, "l'appui long ouvre les réglages d'une lumière (intensité, chaleur, couleurs)", errors[0] ?? sheet);
  }
  await page.close();
}

// Les droits.
const ctx = await browser.newContext();
await ctx.addCookies([{ name: "banc", value: "un-seul", url: origin }]);
const page = await ctx.newPage();
await page.goto(`${origin}/${names[0]}/`);
const rights = (await page.evaluate(`(async () => {
  const post = (body) => fetch("/site/api/service", { method: "POST", headers: { "Content-Type": "application/json", "X-Igor-Site": "1" }, body: JSON.stringify(body) }).then((r) => r.status);
  const other = ${JSON.stringify(names[1] ?? "")};
  return {
    other: other ? (await fetch("/site/api/dashboard/" + other)).status : 404,
    states: (await (await fetch("/site/api/states")).json()).every((s) => s.entity_id.startsWith("light.")),
    light: await post({ service: "light.turn_on", entity_id: "light.essai" }),
    cover: await post({ service: "cover.open_cover", entity_id: "cover.essai" }),
    bare: await post({ service: "script.essai" }),
  };
})()`)) as { other: number; states: boolean; light: number; cover: number; bare: number };
check(rights.other === 404, "un rôle ne voit pas le tableau de bord d'un autre", String(rights.other));
check(rights.states, "un rôle ne lit que ses entités");
check(rights.light === 200 && calls.includes("light.turn_on light.essai"), "une commande du rôle passe", String(rights.light));
check(rights.cover === 403 && rights.bare === 403, "une commande hors du rôle est refusée", `${rights.cover} ${rights.bare}`);

await browser.close();
server.close();
console.log(failed ? `\n${failed} point(s) raté(s)` : "\nTout est bon. Captures : " + out);
process.exit(failed ? 1 : 0);
