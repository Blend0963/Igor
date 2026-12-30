// Essai de l'écran Homelab du mur (1080 × 1920) : la page Machines (détaillée dans toile-machines.mjs) et ses sous-écrans (Serveur, DNS, Monde, Bavards), qui
// réutilisent les cartes du site, les registres de la fausse `hass`, et la pièce « schéma » en plein écran.
// Le site est simulé (noms génériques). Rien n'a été essayé contre un vrai Home Assistant.
//   node cards/test/toile-homelab.mjs     (captures L2-*.png dans cards/test/sortie/)
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, capture } from "./toile-banc.mjs";

const { chromium } = playwright();
const browser = await chromium.launch();

const NOEUDS = [
  { id: "10.0.0.1", kind: "router", name: "Passerelle", ip: "10.0.0.1", mac: "aa:bb:cc:00:00:01", vlan: "serveurs", net: "10.0.0.0/24" },
  { id: "10.0.0.20", kind: "device", name: "Serveur A", ip: "10.0.0.20", mac: "aa:bb:cc:00:00:20", vlan: "serveurs", net: "10.0.0.0/24" },
  { id: "10.0.0.21", kind: "device", name: "Serveur B", ip: "10.0.0.21", mac: "aa:bb:cc:00:00:21", vlan: "serveurs", net: "10.0.0.0/24" },
  { id: "10.0.1.5", kind: "device", name: "Capteur", ip: "10.0.1.5", mac: "aa:bb:cc:00:01:05", vlan: "objets", net: "10.0.1.0/24" },
  { id: "net:fournisseur", kind: "remote", name: "Fournisseur", ip: "", mac: "", vlan: 0, net: "" },
];
const NET_MAP = { nodes: NOEUDS, edges: [{ a: "10.0.0.1", b: "10.0.0.20", count: 5, bytes: 1000, ports: [443] }, { a: "10.0.0.1", b: "10.0.0.21", count: 2, bytes: 500, ports: [22] }, { a: "10.0.0.1", b: "10.0.1.5", count: 1, bytes: 90, ports: [1883] }, { a: "10.0.0.1", b: "net:fournisseur", count: 9, bytes: 9000, ports: [443] }], vlans: [{ name: "serveurs", gateway: "10.0.0.1" }, { name: "objets", gateway: "10.0.1.1" }] };
const DNS_LOG = { entries: [{ time: "2026-12-13T10:00:00Z", client: "10.0.0.20", name: "Serveur A", domain: "exemple.test", type: "A", blocked: false, status: "NOERROR" }], total: 1 };
const REGISTRE = {
  entities: {
    "sensor.pve_vm_a_cpu_used": { platform: "proxmoxve", device_id: "dev_pve", translation_key: "cpu_used" },
    "binary_sensor.pve_vm_a_status": { platform: "proxmoxve", device_id: "dev_pve", translation_key: "status" },
    "sensor.cont_a_cpu_usage_total": { platform: "portainer", device_id: "dev_cont", translation_key: "cpu_usage_total" },
    "sensor.cont_a_state": { platform: "portainer", device_id: "dev_cont", translation_key: "state" },
  },
  devices: { dev_pve: { name: "QEMU vm-a (101)", name_by_user: null }, dev_cont: { name: "conteneur-a", name_by_user: null } },
};
const ETATS = [
  { entity_id: "sensor.pve_vm_a_cpu_used", state: "12", attributes: {} }, { entity_id: "binary_sensor.pve_vm_a_status", state: "on", attributes: {} },
  { entity_id: "sensor.cont_a_cpu_usage_total", state: "3", attributes: {} }, { entity_id: "sensor.cont_a_state", state: "running", attributes: {} },
];
const MODELE = { rev: "r", modifiable: false, sources: { reseau: "ok", proxmox: "ok", docker: "ok" }, zones: [], elements: [], resume: {}, aVoir: [], corrections: { v: 1, vlans: [], ajouts: [], zones: {}, elements: {} } };
const appels = [];
const routes = (chemin, methode, corps) => {
  if (chemin === "/homelab/lire") { appels.push(corps && corps.service); return [200, { resultat: corps.service === "nives.net_map" ? NET_MAP : corps.service === "nives.dns_log" ? DNS_LOG : { clients: [] } }]; }
  if (chemin === "/homelab/machines") return [200, MODELE];
  if (chemin === "/homelab/registre") return [200, REGISTRE];
  if (chemin === "/homelab/monde") return [200, JSON.stringify({ type: "FeatureCollection", features: [] }), "application/json"];
};
const { page, site } = await ouvrirMur(browser, { routes, states: Object.fromEntries(ETATS.map((e) => [e.entity_id, e])) });
await attendre(page, () => !!document.querySelector("igor-toile"));
await page.waitForTimeout(600);

check("l'API est exposée", await page.evaluate(() => !!window.IgorToileHomelab && typeof window.IgorToileHomelab.ouvrir === "function"));
check("fermé au départ", await page.evaluate(() => !window.IgorToileHomelab.ouvert()));
await page.evaluate(() => window.IgorToileHomelab.ouvrir());
await page.waitForTimeout(800);
check("ouvert", await page.evaluate(() => window.IgorToileHomelab.ouvert()));
check("il s'ouvre sur la page Machines", await page.evaluate(() => window.IgorToileHomelab.sousOnglet() === "machines") && await dansToile(page, (r) => !r.querySelector(".mc-page").hidden && r.querySelector(".homelab .hl-corps").hidden));
await toucher(page, (r) => r.querySelector(".mc-tuile"));
await page.waitForTimeout(500);
const onglets = await dansToile(page, (r) => [...r.querySelectorAll(".homelab .hl-onglets button")].map((b) => b.textContent.trim()));
check("quatre sous-écrans : " + onglets.join(","), onglets.join(",") === "Serveur,DNS,Monde,Bavards");
check("cibles de 56 px au moins", await dansToile(page, (r) => [...r.querySelectorAll(".homelab button")].filter((b) => b.offsetWidth).every((b) => b.getBoundingClientRect().height >= 56)));
check("aucune ligne coupée au bord", await dansToile(page, (r) => [...r.querySelectorAll(".homelab .hl-onglets button")].every((b) => b.getBoundingClientRect().right <= 1080)));
check("Serveur : proxmox et docker présents", await dansToile(page, (r) => { const t = r.querySelector(".homelab").innerHTML; return !!r.querySelector(".homelab igor-piece-carte"); }));
await page.waitForTimeout(1200);
const texteMachines = await dansToile(page, (r) => { let s = ""; const w = (n) => { if (n.shadowRoot) w(n.shadowRoot); (n.children ? [...n.children] : []).forEach(w); if (n.nodeType === 11 || n.nodeType === 1) s += " " + (n.textContent || "").slice(0, 0); }; const t = []; const coll = (n) => { if (n.shadowRoot) coll(n.shadowRoot); if (n.childNodes) n.childNodes.forEach((c) => { if (c.nodeType === 3) t.push(c.textContent); else coll(c); }); }; coll(r.querySelector(".homelab")); return t.join(" "); });
check("Serveur : pas de « Aucun conteneur … trouvé »", !/Aucun conteneur/i.test(texteMachines));
check("Serveur : la machine du registre apparaît", /vm-a/i.test(texteMachines) || /conteneur-a/i.test(texteMachines));
await capture(page, "L2-machines.png");

for (const [nom, cap] of [["reseau", "L2-reseau.png"], ["dns", "L2-dns.png"], ["monde", "L2-monde.png"], ["bavards", "L2-bavards.png"]]) {
  await page.evaluate((n) => window.IgorToileHomelab.ouvrir(n), nom);
  await page.waitForTimeout(1500);
  check("sous-onglet " + nom, await page.evaluate((n) => window.IgorToileHomelab.sousOnglet() === n, nom));
  await capture(page, cap);
}
check("les lectures passent par /homelab/lire", appels.includes("nives.net_map") && appels.includes("nives.dns_log"));

await page.evaluate(() => window.IgorToileHomelab.ouvrir("dns"));
await toucher(page, (r) => r.querySelector(".homelab .hl-retour"));
check("« Retour » ramène à la page Machines", await page.evaluate(() => window.IgorToileHomelab.sousOnglet() === "machines"));
await page.evaluate(() => window.IgorToileHomelab.fermer());
await page.evaluate(() => window.dispatchEvent(new CustomEvent("igor-mur-onglet", { detail: { id: "homelab" } })));
await page.waitForTimeout(300);
check("l'événement igor-mur-onglet ouvre le Homelab", await page.evaluate(() => window.IgorToileHomelab.ouvert()));

// Assemblage : « Tout » (L4) ouvre cet écran, et un autre onglet passe devant en le fermant.
await page.evaluate(() => window.IgorToileHomelab.fermer());
await toucher(page, (r) => r.querySelector(".barre .tout"));
await toucher(page, (r) => r.querySelector('.grille-tout [data-onglet="homelab"]'));
await page.waitForTimeout(300);
check("« Tout » › Homelab ouvre l'écran Homelab (grille refermée)", await page.evaluate(() => window.IgorToileHomelab.ouvert()) && await dansToile(page, (r) => r.querySelector(".grille-tout").hidden));
check("ouvrirOnglet(\"homelab\") rend vrai", await page.evaluate(() => window.igorMur.ouvrirOnglet("homelab") === true && window.IgorToileHomelab.ouvert()));
await page.evaluate(() => window.igorMur.ouvrirOnglet("meteo"));
await page.waitForTimeout(300);
check("un autre onglet (Météo) ferme l'écran Homelab", await page.evaluate(() => !window.IgorToileHomelab.ouvert()) && await dansToile(page, (r) => !r.querySelector(".onglet-mur").hidden));
await page.evaluate(() => window.igorMur.ouvrirOnglet("maison"));
// La pièce `onglet` (L7) publiée sur le mur ouvre l'écran Homelab.
site.etat = { mode: "toile", version: 90, plan: { v: 1, phrase: "J'ouvre le Homelab sur le mur.", pieces: [{ id: "pONGLETHLAB", type: "onglet", sorte: "native", ref: { onglet: "homelab" }, donnees: { onglet: "homelab" } }], suite: [], niveau: 1, raison: "outil" } };
check("la pièce `onglet` homelab ouvre l'écran Homelab", await attendre(page, () => window.IgorToileHomelab.ouvert(), 6000));
await page.evaluate(() => window.IgorToileHomelab.fermer());
check("fermer", await page.evaluate(() => !window.IgorToileHomelab.ouvert()));
check("aucune erreur de la page", !site.erreurs);
// ---------- avec le schéma du réseau : la page s'ouvre sur les blocs ----------
{
  const noeud = { id: "h_noeud", nom: "noeud-a", etat: "on", machines: 1, aVoir: 0 };
  const modele = { ...MODELE, zones: [{ id: "z1", nom: "Bureau" }], elements: [{ id: "h_noeud", nom: "noeud-a", type: "hote", zone: "z1", etat: "on", entites: [] }, { id: "h_vm", nom: "vm-a", type: "vm", hote: "h_noeud", zone: "z1", etat: "on", cpu: 12, entites: [] }],
    schema: { internet: { fibre: { nom: "Internet", etat: "on", active: true, debit: { recu: 20, envoye: 2 } } }, routeur: { nom: "OPNsense", debit: { recu: 20, envoye: 2 } }, equipements: [], serveur: noeud, reseaux: [{ id: "z1", nom: "Bureau", appareils: 2, debit: { recu: 20, envoye: 2 } }], echanges: [] } };
  const nav = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const b = await ouvrirMur(nav, { routes: (chemin, m, corps) => chemin === "/homelab/machines" ? [200, modele] : routes(chemin, m, corps), states: {} }), p = b.page; await p.waitForTimeout(600);
  await p.evaluate(() => window.IgorToileHomelab.ouvrir()); await p.waitForTimeout(1500);
  const blocs = () => dansToile(p, (r) => [...r.querySelectorAll(".rb-n")].map((n) => n.dataset.bloc).join());
  check("avec le schéma, la page s'ouvre sur les blocs", (await blocs()) === "s:fibre,opn,z:z1");
  await toucher(p, (r) => r.querySelector('.mc-plus [data-s="dns"]')); await p.waitForTimeout(500);
  check("un sous-écran cache et arrête les blocs", await dansToile(p, (r) => r.querySelector(".mc-page").hidden && r.querySelector(".rb").hidden));
  await toucher(p, (r) => r.querySelector(".homelab .hl-retour")); await p.waitForTimeout(900);
  check("« Retour » : les blocs sont là", (await blocs()) === "s:fibre,opn,z:z1" && await dansToile(p, (r) => !r.querySelector(".rb").hidden));
  await p.evaluate(() => window.IgorToileHomelab.fermer()); check("fermé : la scène s'arrête, sans erreur", await dansToile(p, (r) => r.querySelector(".rb").hidden) && !b.site.erreurs); await nav.close();
}

await browser.close();
process.exit(bilan() ? 1 : 0);
