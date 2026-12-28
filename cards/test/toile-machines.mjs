// Essai de la page Machines du mur (croquis 197, 1080 × 1920) : la maquette, entrer dans un VLAN, la fiche, « Modifier »
// (glisser, ajouter, renommer, annuler, terminer), le réseau et le pare-feu, et les cas limites (20 VLAN, 40 appareils,
// VLAN vide, noms longs, deux machines du même nom, source injoignable, élément disparu, maquette refusée).
// Le site est simulé, noms et adresses neutres. Rien n'a été essayé contre un vrai Home Assistant ni un vrai OPNsense.
//   node cards/test/toile-machines.mjs     (captures machines-*.png dans cards/test/sortie/)
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, capture } from "./toile-banc.mjs";

const { chromium } = playwright();
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const VIDE = { v: 1, vlans: [], ajouts: [], zones: {}, elements: {} };
const E = (id, nom, type, zone, plus = {}) => ({ id, nom, type, zone, etat: "on", entites: [], ...plus });
const modele = () => ({
  rev: "r1", modifiable: true, sources: { reseau: "ok", proxmox: "ok", docker: "ok" },
  zones: [{ id: "10", nom: "Bureau", numero: "10", reseau: "192.0.2.0/26", passerelle: "192.0.2.1" }, { id: "20", nom: "Services", numero: "20" }, { id: "30", nom: "Vide", numero: "30" }, { id: "d_loin00000000", nom: "Site distant", distant: true }],
  elements: [
    E("h_noeud0000000", "noeud-a", "hote", "20", { cpu: 34 }), E("h_vmaaaaaaaaaa", "vm-a", "vm", "20", { etat: "alerte", cpu: 86, hote: "h_noeud0000000", adresse: "192.0.2.70", mac: "02:00:00:00:00:70", noeuds: ["192.0.2.70"],
      entites: [{ id: "sensor.vm_a_cpu", nom: "Processeur", genre: "valeur" }, { id: "button.vm_a_reboot", nom: "Redémarrer", genre: "bouton", demande: ["press"] }, { id: "button.vm_a_clone", nom: "Sauvegarder", genre: "bouton" }] }),
    E("h_vmbbbbbbbbbb", "vm-b", "vm", "20", { etat: "off", hote: "h_noeud0000000" }), E("h_appli0000000", "Appli", "ct", "20", { hote: "h_vmaaaaaaaaaa" }),
    E("r_ordi00000000", "Ordinateur", "appareil", "10", { adresse: "192.0.2.5", noeuds: ["192.0.2.5"] }), E("r_jumeau000001", "Lampe", "appareil", "10"), E("r_jumeau000002", "Lampe", "appareil", "10", { etat: "absent", vu: Date.now() - 86400000 }),
    E("h_loin00000000", "Sauvegardes", "hote", "d_loin00000000"), E("r_perdu0000000", "Imprimante", "appareil", null), E("r_borne0000000", "Borne", "reseau", null),
  ],
  resume: { serveur: { id: "h_noeud0000000", cpu: 34 }, bloques: 4 }, aVoir: [{ id: "h_vmaaaaaaaaaa", titre: "vm-a travaille beaucoup", detail: "processeur", valeur: "86 %" }], corrections: JSON.parse(JSON.stringify(VIDE)),
});
const CARTE = {
  error: "", states: 12, notes: ["firewall log: HTTP 403"], vlans: [{ name: "BUREAU" }, { name: "SERVICES" }],
  nodes: [{ id: "router", kind: "router", name: "OPNsense" }, { id: "192.0.2.5", kind: "device", ip: "192.0.2.5", name: "ordi", vlan: "BUREAU" }, { id: "192.0.2.70", kind: "device", ip: "192.0.2.70", name: "vm-a", vlan: "SERVICES" }, { id: "net:Operateur", kind: "remote", name: "Operateur", cc: "FR" }],
  edges: [{ a: "192.0.2.5", b: "192.0.2.70", count: 3, bytes: 2500000, ports: ["https"] }, { a: "192.0.2.70", b: "net:Operateur", count: 2, bytes: 9000, ports: ["https"] }],
  blocked: [{ a: "net:Operateur", b: "192.0.2.5", count: 4, ports: ["ssh"], rules: ["Refus par défaut"] }], rules: [{ action: "pass", enabled: true, iface: "BUREAU", src: "BUREAU net", dst: "192.0.2.70", port: "443", proto: "tcp", descr: "Bureau vers appli" }],
};
let M = modele(), lire = 200, ecrire = 200, carte = 200; const puts = [], demandes = []; let lectures = 0;
const PROPOSEES = [{ id: "switch.prise", nom: "Prise", genre: "bascule" }, { id: "sensor.ondul", nom: "Batterie", genre: "valeur" }];
const routes = (chemin, methode, corps, url) => {
  if (chemin === "/homelab/machines" && methode === "PUT") { puts.push(corps); if (ecrire !== 200) return [ecrire, {}]; M.rev = "r" + (puts.length + 1); M.corrections = corps.corrections; return [200, { ok: true, rev: M.rev }]; }
  if (chemin === "/homelab/machines") { lectures++; return [lire, lire === 200 ? M : {}]; }
  if (chemin === "/homelab/machines/entites") { demandes.push(url.searchParams.get("q")); return [200, { entites: PROPOSEES.filter((x) => x.nom.toLowerCase().includes(url.searchParams.get("q").toLowerCase())), autres: 0 }]; }
  if (chemin === "/homelab/lire") return [carte, { resultat: CARTE }];
  if (chemin === "/homelab/registre") return [200, { entities: {}, devices: {} }];
};
const states = { "script.relancer_tunnel": { entity_id: "script.relancer_tunnel", state: "off", attributes: { friendly_name: "Relancer le tunnel", last_triggered: new Date().toISOString() } }, "sensor.vm_a_cpu": { entity_id: "sensor.vm_a_cpu", state: "86.4", attributes: { unit_of_measurement: "%" } }, "switch.prise": { entity_id: "switch.prise", state: "on", attributes: {} } };
const { page, site } = await ouvrirMur(browser, { routes, states });
const services = []; let demander = false;
await page.route("**/api/service", async (r) => { const b = JSON.parse(r.request().postData()); services.push(b); return b.service === "button.press" && /reboot/.test(b.entity_id) && !b.confirme ? r.fulfill({ status: 409, json: { confirmer: "Redémarrer vm-a ?", nonce: "n" } }) : b.service === "script.turn_on" && !b.confirme ? r.fulfill({ status: 409, json: { confirmer: "Lancer « script.relancer_tunnel » ?", nonce: "n" } }) : r.fulfill({ json: { ok: true } }); });
await page.waitForTimeout(700);
const ouvrir = async () => { await page.evaluate(() => { window.IgorToileHomelab.fermer(); window.IgorToileHomelab.ouvrir(); }); await page.waitForTimeout(1200); };
const texte = (s) => dansToile(page, (r, q) => { const n = r.querySelector(q); return n ? n.innerText : ""; }, s);
const t = (s, i = 0) => toucher(page, (r, [q, j]) => r.querySelectorAll(q)[j], [s, i]);
const images = () => page.evaluate(() => window.IgorToileHomelab.machines.images());
const pause = (ms) => page.waitForTimeout(ms);
const ecris = async (sel, v) => { await dansToile(page, (r, [q, x]) => { const c = r.querySelector(q); c.value = x; c.dispatchEvent(new Event("input", { bubbles: true })); }, [sel, v]); };

// ---------- voir ----------
await ouvrir();
const noms = await dansToile(page, (r) => [...r.querySelectorAll(".mc-noms .vn")].map((v) => v.innerText.replace(/\s+/g, " ")));
check("la maquette : OPNsense et les quatre VLAN, avec leur nombre (" + noms.join(" | ") + ")", noms.length === 5 && noms.includes("Bureau 3") && noms.includes("Services 4") && noms.includes("Vide vide"));
check("le résumé, « À voir » et les sous-écrans", /34 %/.test(await texte(".mc-g3")) && /4 au journal/.test(await texte(".mc-g3")) && /vm-a travaille beaucoup/.test(await texte(".mc-voir")) && /DNS\s+Monde\s+Bavards\s+Pare-feu/.test(await texte(".mc-plus")));
await capture(page, "machines-1.png");
await pause(2500); const i0 = await images(); await pause(1500);
check("rien n'est dessiné au repos", (await images()) === i0 && i0 > 0);
await t('.vn[data-z="20"]'); await pause(1200);
check("entrer dans un VLAN : ses machines, son numéro ; le conteneur dit où il est", /Services/.test(await texte(".mc-tete")) && /VLAN 20/.test(await texte(".mc-bas")) && /conteneur sur vm-a/.test(await texte(".mc-bas")) && /arrêtée/.test(await texte(".mc-bas")));
await t('.mc-bas [data-e="h_vmaaaaaaaaaa"]'); await pause(600);
check("la fiche : le VLAN, le serveur, l'adresse et la valeur lue", /Services \(VLAN 20\) · sur noeud-a/.test(await texte(".mc-feuille")) && /192\.0\.2\.70/.test(await texte(".mc-feuille")) && /86 %/.test(await texte(".mc-feuille")));
await capture(page, "machines-2-fiche.png");

// ---------- un bouton relié : toujours une question, jamais deux ----------
await t('.mc-feuille [data-k="button.vm_a_reboot"]'); await pause(400);
check("une action lourde : la question du site, une seule", services.length === 1 && await dansToile(page, (r) => r.querySelectorAll(".confirmer").length === 1 && /Redémarrer vm-a/.test(r.querySelector(".confirmer").innerText)));
await t(".confirmer button"); await pause(300);
check("« Annuler » : rien n'est fait", services.length === 1 && !(await dansToile(page, (r) => r.querySelector(".confirmer"))));
await t('.mc-feuille [data-k="button.vm_a_clone"]'); await pause(300);
check("une action simple : la question vient d'ici, avant tout envoi", services.length === 1 && /Sauvegarder/.test(await texte(".confirmer")));
await t(".confirmer button.rouge"); await pause(300);
check("confirmée, elle part une fois", services.length === 2 && services[1].service === "button.press" && services[1].entity_id === "button.vm_a_clone");
await t(".mc-feuille .mc-x"); await t(".mc-tete .mc-retour"); await pause(900);

// ---------- par serveur, au doigt sur la maquette ----------
await t('.mc-mode [data-s="hote"]'); await pause(500);
check("par serveur : un plateau par serveur, le réseau, les appareils, le site distant", /Serveur noeud-a/.test(await texte(".mc-noms")) && /Appareils/.test(await texte(".mc-noms")) && /Site distant/.test(await texte(".mc-noms")));
await t('.mc-mode [data-s="vlan"]'); await pause(900);
const point = await dansToile(page, (r) => { const v = r.querySelector('.vn[data-z="30"]').getBoundingClientRect(); return { x: v.left + v.width / 2, y: v.top - 14 }; });
await page.mouse.click(point.x, point.y); await pause(900);
check("toucher un plateau y entre ; un VLAN vide le dit", /Vide/.test(await texte(".mc-tete")) && /Personne pour l'instant/.test(await texte(".mc-bas")));
await t(".mc-tete .mc-retour"); await pause(900);

// ---------- modifier ----------
await t(".mc-modif"); await pause(700);
check("à ranger : ce qui n'a pas de VLAN", await dansToile(page, (r) => r.querySelectorAll(".mc-ranger .mc-bac").length === 2));
const de = await dansToile(page, (r) => { const b = r.querySelector('.mc-bac[data-e="r_perdu0000000"]').getBoundingClientRect(); return { x: b.left + 40, y: b.top + 30 }; }), a = await dansToile(page, (r) => { const v = r.querySelector('.vn[data-z="10"]').getBoundingClientRect(); return { x: v.left + v.width / 2, y: v.top - 8 }; });
await page.mouse.move(de.x, de.y); await page.mouse.down(); await page.mouse.move(a.x, a.y, { steps: 8 }); await pause(200);
check("le VLAN visé se signale", await dansToile(page, (r) => r.querySelector('.vn[data-z="10"]').classList.contains("cible")));
await capture(page, "machines-3-glisser.png");
await page.mouse.up(); await pause(400);
check("lâché, l'élément y est rangé", await dansToile(page, (r) => r.querySelectorAll(".mc-bac").length === 1) && /Bureau\s*4/.test(await texte('.vn[data-z="10"]')));
await t('[data-n="vlan"]'); await pause(400);
await t(".mc-titre input"); await pause(500);
const place = await dansToile(page, (r) => { const k = r.querySelector("igor-clavier").getBoundingClientRect(), f = r.querySelector(".mc-feuille").getBoundingClientRect(); return [f.bottom, k.top, k.height, f.top]; });
check("le clavier du mur s'ouvre, la feuille passe au-dessus (" + place.map(Math.round).join(", ") + ")", place[2] > 200 && place[0] <= place[1] + 1 && place[3] > 0);
await capture(page, "machines-4-clavier.png");
await ecris(".mc-titre input", "Essais"); await t(".mc-go"); await pause(500);
check("le VLAN ajouté est là, avant le site distant, et le clavier est fermé", /Essais/.test(await texte(".mc-noms")) && await dansToile(page, (r) => r.querySelector("igor-clavier").hidden));
await t('[data-n="el"]'); await pause(300); await ecris(".mc-titre input", "Onduleur");
await toucher(page, (r) => [...r.querySelectorAll(".mc-feuille [data-t]")].find((b) => b.dataset.t === "appareil"));
check("choisir garde le nom écrit", (await dansToile(page, (r) => r.querySelector(".mc-titre input").value)) === "Onduleur");
await toucher(page, (r) => [...r.querySelectorAll(".mc-feuille [data-z]")].find((b) => b.textContent === "Essais"));
await t(".mc-go"); await pause(500);
await t('.mc-feuille [data-k="sensor.ondul"]'); await pause(300);
await capture(page, "machines-5-relier.png");
await ecris(".mc-cherche", "pri"); await pause(700);
check("chercher une entité", demandes.at(-1) === "pri" && await dansToile(page, (r) => r.querySelectorAll(".mc-feuille [data-k]").length === 1));
await t('.mc-feuille [data-k="switch.prise"]'); await t(".mc-feuille .mc-x"); await pause(400);
check("la fiche de l'ajout montre ses entités ; la prise est un interrupteur", await dansToile(page, (r) => r.querySelectorAll(".mc-feuille .mc-inter.on").length === 1) && /Batterie/.test(await texte(".mc-feuille")));
await t(".mc-feuille .mc-x"); await pause(300);
// renommer, déplacer, « même machine que »
await page.evaluate(() => window.IgorToileHomelab.machines.fiche.ouvrir("h_vmaaaaaaaaaa")); await pause(400);
await ecris(".mc-titre input", "vm-principale"); await toucher(page, (r) => r.querySelector('.mc-feuille .mc-pt [data-z="10"]')); await pause(300);
check("renommée et déplacée, avec son conteneur", await page.evaluate(() => { const m = window.IgorToileHomelab.machines.M.elements, f = (i) => m.find((e) => e.id === i); return f("h_vmaaaaaaaaaa").nom === "vm-principale" && f("h_vmaaaaaaaaaa").zone === "10" && f("h_appli0000000").zone === "10"; }));
await capture(page, "machines-6-modifier-fiche.png");
await t(".mc-feuille .mc-x"); await page.evaluate(() => window.IgorToileHomelab.machines.fiche.ouvrir("r_ordi00000000")); await pause(300);
await t(".mc-meme"); await pause(300); await toucher(page, (r) => r.querySelector('.mc-feuille [data-e="h_vmbbbbbbbbbb"]')); await pause(300);
check("« la même machine que » : il n'en reste qu'une, avec l'adresse", /192\.0\.2\.5/.test(await texte(".mc-feuille")) && await page.evaluate(() => !window.IgorToileHomelab.machines.element("r_ordi00000000")));
await t(".mc-feuille .mc-x"); await pause(200);
const avantAttente = lectures; await page.evaluate(() => window.IgorToileHomelab.machines.lire());
check("pas de relecture pendant une modification", lectures === avantAttente);
ecrire = 403; await t(".mc-modif"); await pause(500);
check("refusé : c'est dit, et rien n'est perdu", /Réservé au propriétaire/.test(await texte(".mc-bas")) && /Essais/.test(await texte(".mc-noms")));
ecrire = 409; await t(".mc-modif"); await pause(500); check("changé ailleurs : c'est dit", /ont changé ailleurs/.test(await texte(".mc-bas")));
ecrire = 200; await t(".mc-modif"); await pause(900);
const c = puts.at(-1).corrections, vlan = c.vlans[0], aj = c.ajouts[0];
check("« Terminé » envoie toutes les corrections, et l'empreinte", puts.at(-1).rev === "r1" && vlan.nom === "Essais" && aj.type === "appareil" && c.elements[aj.id].zone === vlan.id && c.elements[aj.id].entites.join() === "sensor.ondul,switch.prise" && c.elements.r_perdu0000000.zone === "10" && c.elements.h_vmaaaaaaaaaa.nom === "vm-principale" && c.elements.r_ordi00000000.meme === "h_vmbbbbbbbbbb");
check("après, on revoit la page", /Modifier/.test(await texte(".mc-tete")) && !(await texte(".mc-ranger")));
// annuler et quitter
M = modele(); await ouvrir(); await t(".mc-modif"); await pause(300);
await page.evaluate(() => { const p = window.IgorToileHomelab.machines; p.ajouterVlan("Perdu"); p.retirer(p.element("r_ordi00000000")); p.tout(); }); await pause(200);
check("retirer met à ranger", await dansToile(page, (r) => r.querySelectorAll(".mc-bac").length === 3));
const nb = puts.length; await t(".mc-annule"); await pause(600);
check("« Annuler » remet tout, sans rien envoyer", !/Perdu/.test(await texte(".mc-noms")) && /Bureau\s*3/.test(await texte(".mc-noms")) && puts.length === nb);
await t(".mc-modif"); await page.evaluate(() => { const p = window.IgorToileHomelab.machines; p.ajouterVlan("Perdu"); p.tout(); }); await ouvrir();
check("quitter sans « Terminé » ne garde rien", !/Perdu/.test(await texte(".mc-noms")) && puts.length === nb);
// relier hors de « Modifier » : gardé en fermant
await page.evaluate(() => window.IgorToileHomelab.machines.fiche.ouvrir("r_ordi00000000")); await t(".mc-relier"); await pause(500);
await t('.mc-feuille [data-k="switch.prise"]'); await t(".mc-feuille .mc-x"); await t(".mc-feuille .mc-x"); await pause(500);
check("relier hors de « Modifier » : gardé en fermant la fiche", puts.length === nb + 1 && puts.at(-1).corrections.elements.r_ordi00000000.entites.join() === "switch.prise");

// ---------- le réseau et le pare-feu ----------
M = modele(); await ouvrir(); await t(".mc-g3 .mc-tuile", 1); await pause(700);
check("« Relancer le tunnel » : la ligne est là, avec la dernière relance", /Relancer le tunnel/.test(await texte('.mc-res [data-k="relance"]')) && /dernière relance/.test(await texte('.mc-res [data-k="relance"]')));
await capture(page, "machines-relance.png");
{ const n = services.length; await t('.mc-res [data-k="relance"]'); await pause(400);
  check("la question du site, une seule ; « Annuler » ne fait rien", services.length === n + 1 && /relancer_tunnel/.test(await texte(".confirmer"))); await t(".confirmer button"); await pause(300);
  check("annulé : rien n'est parti", services.length === n + 1);
  await t('.mc-res [data-k="relance"]'); await pause(400); await t(".confirmer button.rouge"); await pause(300);
  const s = services.at(-1); check("confirmé : le script part", s.service === "script.turn_on" && s.entity_id === "script.relancer_tunnel" && s.confirme === true && /lancé/.test(await texte('.mc-res [data-k="relance"]'))); }
check("Réseau : tous les éléments, leur trafic, le plus bavard d'abord", await dansToile(page, (r) => r.querySelectorAll(".mc-res .mc-li").length === 11) && /2,5 Mo/.test(await texte(".mc-res")));
await ecris(".mc-reseau .mc-cherche", "192.0.2.5"); check("chercher par adresse", await dansToile(page, (r) => r.querySelectorAll(".mc-res .mc-li").length === 1));
await ecris(".mc-reseau .mc-cherche", "");
const vues = {}; for (const o of ["echanges", "refus", "regles", "internet", "verifier"]) { await t('.mc-reseau [data-s="' + o + '"]'); await pause(150); vues[o] = await texte(".mc-res"); }
check("échanges d'un réseau à l'autre, avec les refus", /Bureau → Services/.test(vues.echanges) && /Internet → Bureau/.test(vues.echanges) && /refusé ×4/.test(vues.echanges));
check("refusés, règles, internet, à vérifier", /Operateur → Ordinateur/.test(vues.refus) && /Refus par défaut/.test(vues.refus) && /Bureau vers appli[^]*passe/.test(vues.regles) && /Operateur[^]*France/.test(vues.internet) && /firewall log/.test(vues.verifier));
await t('.mc-reseau [data-s="echanges"]'); await t(".mc-res .mc-li"); await pause(200);
check("le détail d'une paire : ce qui passe, ce qui est refusé, ses règles", /Bureau → Services/.test(await texte(".mc-reseau .mc-tete")) && /Ordinateur → vm-a/.test(await texte(".mc-res")) && /Bureau vers appli/.test(await texte(".mc-res")));
await capture(page, "machines-7-echanges.png");
await t(".mc-reseau .mc-retour"); await t(".mc-reseau .mc-retour"); await pause(200);
check("« Retour » deux fois : la maquette", await dansToile(page, (r) => r.querySelector(".mc-reseau").hidden));
await page.evaluate(() => window.IgorToileHomelab.ouvrir("reseau")); await pause(400);
check("ouvrir(\"reseau\") montre les échanges", /Bureau → Services/.test(await texte(".mc-res")));
carte = 502; await page.evaluate(() => window.IgorToileHomelab.ouvrir("reseau")); await pause(500); check("OPNsense muet : c'est dit", /ne répond pas/.test(await texte(".mc-res"))); carte = 200;

// ---------- les cas limites ----------
M = modele(); M.sources.reseau = "injoignable"; delete M.resume.bloques; delete M.resume.serveur; M.elements.forEach((e) => { if (/^r_/.test(e.id)) e.etat = "inconnu"; }); await ouvrir();
check("une source injoignable est dite ; aucun chiffre inventé", /OPNsense ne répond pas/.test(await texte(".mc-voir")) && !/journal|%/.test(await texte(".mc-g3")));
await t('.vn[data-z="10"]'); await pause(500); check("état inconnu : pas d'état écrit", !/présent|absent/.test(await texte(".mc-bas")));
M = modele(); await ouvrir(); await t(".mc-tete .mc-retour"); await t('.vn[data-z="10"]'); await pause(500);
check("deux éléments du même nom ; celui qui a disparu est grisé, avec sa dernière vue", (await texte(".mc-bas")).split("Lampe").length === 3 && /dernière vue hier à/.test(await texte(".mc-bas")) && await dansToile(page, (r) => r.querySelectorAll(".mc-bas .absent").length === 1));
await t(".mc-tete .mc-retour");
M = modele(); M.modifiable = false; await ouvrir(); check("qui ne peut pas modifier n'a pas le bouton", !(await dansToile(page, (r) => r.querySelector(".mc-modif"))));
const long = "Un nom de réseau vraiment très long 40 sig";
M = modele(); M.zones = Array.from({ length: 20 }, (_, i) => ({ id: "z" + i, nom: i === 3 ? long : "Réseau " + i, numero: String(i + 1) }));
M.elements = [...Array.from({ length: 40 }, (_, i) => E("r_obj" + String(i).padStart(8, "0"), i ? "Objet " + i : long, "appareil", "z0")), ...Array.from({ length: 30 }, (_, i) => E("h_vm" + String(i).padStart(8, "0"), "machine-" + i, "vm", "z" + (1 + (i % 18)), { cpu: i * 3 })), ...Array.from({ length: 30 }, (_, i) => E("r_ran" + String(i).padStart(8, "0"), "Nouveau " + i, "appareil", null))];
await ouvrir(); await pause(400);
const cadre = await dansToile(page, (r) => { const v = [...r.querySelectorAll(".mc-noms .vn")].map((n) => n.getBoundingClientRect()); let c2 = 0; v.forEach((p, i) => v.forEach((q, j) => { if (j > i && p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom) c2++; })); return { n: v.length, dedans: v.every((p) => p.left >= 0 && p.right <= 1080 && p.top >= 60), c2 }; });
check("vingt VLAN : tous les noms sont là, dans l'écran, sans se couvrir (" + JSON.stringify(cadre) + ")", cadre.n === 21 && cadre.dedans && cadre.c2 === 0);
await capture(page, "machines-8-vingt.png");
await t('.vn[data-z="z0"]'); await pause(1200);
check("quarante appareils dans un VLAN : la liste défile, rien ne déborde sur la barre", await dansToile(page, (r) => { const d = r.querySelector(".mc-defile"); return d.children.length === 40 && d.scrollHeight > d.clientHeight && r.querySelector(".mc-bas").getBoundingClientRect().bottom <= 1756 && r.querySelector(".mc-bas").scrollWidth <= 984; }));
check("ses noms restent près de leurs blocs, sans se couvrir ni monter sur la tête", await dansToile(page, (r) => { const v = [...r.querySelectorAll(".mc-noms .vn")].filter((n) => n.style.visibility !== "hidden").map((n) => n.getBoundingClientRect()); return v.length >= 8 && v.every((p, i) => p.top >= 140 && v.every((q, j) => j <= i || !(p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom))); }));
await capture(page, "machines-9-quarante.png");
await t(".mc-modif"); await pause(400); check("trente éléments à ranger : une rangée qui défile", await dansToile(page, (r) => { const d = r.querySelector(".mc-ranger"); return d.scrollWidth > d.clientWidth && r.querySelector(".mc-bas").getBoundingClientRect().bottom <= 1756; }));
await t(".mc-annule"); await pause(300);
// le contexte graphique perdu, puis rendu
M = modele(); await ouvrir();
await dansToile(page, (r) => { const g = r.querySelector(".mc-arch canvas").getContext("webgl"); window.__p = g.getExtension("WEBGL_lose_context"); window.__p.loseContext(); }); await pause(400);
check("dessin perdu : la liste des VLAN le remplace", /Bureau/.test(await texte(".mc-secours")));
await t('.mc-secours [data-z="20"]'); await pause(300); check("la liste mène aux VLAN", /Services/.test(await texte(".mc-tete"))); await t(".mc-tete .mc-retour");
await page.evaluate(() => window.__p.restoreContext()); await pause(600); check("dessin rendu : la maquette revient", !(await dansToile(page, (r) => r.querySelector(".mc-secours"))) && await dansToile(page, (r) => !r.querySelector(".mc-arch").hidden));
// la page fermée ne lit ni ne dessine ; le site muet est dit
await page.evaluate(() => window.IgorToileHomelab.fermer()); const l0 = lectures, i1 = await images(); await pause(800); check("fermée : ni lecture, ni dessin", lectures === l0 && (await images()) === i1);
await page.evaluate(() => window.IgorToileHomelab.oublier()); lire = 502; await ouvrir(); check("le site ne lit rien : c'est dit, avec « Réessayer »", /ne répond pas/.test(await texte(".mc-bas")) && /Réessayer/.test(await texte(".mc-bas")));
lire = 200; await t(".mc-bas .panne button"); await pause(600); check("« Réessayer » lit", /Bureau/.test(await texte(".mc-noms")));
await page.evaluate(() => window.IgorToileHomelab.oublier()); check("clé retirée : plus rien en mémoire", await page.evaluate(() => window.IgorToileHomelab.machines.M === null) && !(await texte(".mc-noms")));
check("aucune adresse refusée par le Nginx du mur, aucune erreur de la page", !site.refusNginx.length && !site.erreurs);
await page.context().close();

// ---------- sans WebGL ----------
const sans = await ouvrirMur(browser, { routes, states, init: () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (n, o) { return /webgl/.test(n) ? null : g.call(this, n, o); }; } });
await sans.page.waitForTimeout(600);
check("les styles de la page restent chez elle : la grille « machines » de l'écran Maison garde les siens", await dansToile(sans.page, (r) => { const d = document.createElement("div"); d.className = "maison"; d.innerHTML = '<div class="machines"></div>'; r.appendChild(d); const c = getComputedStyle(d.firstChild), ok = c.position === "static" && c.display === "grid" && getComputedStyle(d.firstChild, "::before").content === "none"; d.remove(); return ok; }));
await sans.page.evaluate(() => window.IgorToileHomelab.ouvrir()); await sans.page.waitForTimeout(900);
check("sans WebGL : une liste, et tout reste accessible", await dansToile(sans.page, (r) => /Bureau/.test(r.querySelector(".mc-secours").innerText) && r.querySelectorAll(".mc-tuile").length === 3) && !sans.site.erreurs);
await browser.close();
process.exit(bilan() ? 1 : 0);
