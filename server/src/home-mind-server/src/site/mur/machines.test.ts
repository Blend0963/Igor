/* eslint-disable @typescript-eslint/no-explicit-any */
// La page Machines du mur : le modèle calculé, les corrections qui l'emportent, les portes. Noms et adresses neutres.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import express, { type NextFunction, type Request, type Response } from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ECRITURES_MACHINES_PAR_MINUTE, FICHIER_CORRECTIONS, FICHIER_VUES, LECTURES_MACHINES_PAR_MINUTE, OUBLI_MS, createMachinesRouter, validerCorrections } from "./machines.js";
import { SILENCE_MS, decrireEntite, nomEntite, nomNu } from "./machines-modele.js";
import type { Role } from "../roles.js";

const role = (o: Record<string, unknown>): Role => ({ name: "mur", groups: [], users: [], read: ["sensor.*", "binary_sensor.*", "button.*", "switch.*"], except: ["sensor.secret_*"], call: [], pages: [], dashboards: [], talk: false, device: true, ...o }) as unknown as Role;
const MUR = role({ wall: true });
const M = (n: number): string => `02:00:00:00:00:${n.toString(16).padStart(2, "0")}`;
const appareil = (ip: string, name: string, m: string, vlan: string, plus: object = {}) => ({ id: ip, kind: "device", ip, name, mac: m, net: vlan, vlan, vendor: "", signal: null, ...plus });
const RESEAU = { vlans: [{ id: "10", nom: "Bureau", reseau: "192.0.2.0/26" }, { id: "20", nom: "Services", reseau: "192.0.2.64/26" }, { id: "30", nom: "Vide", reseau: "192.0.2.128/26" }], machines: [{ motif: "vm-*", vlan: "20" }] };

let server: Server, url: string, dossier: string;
let cle: string, roleCourant: Role, verrouille: boolean, proprietaire: boolean, invite: boolean, alarme: boolean, horloge: number;
let carte: any, appels: number, entites: any[], appareils: any[], etats: any[], casse: Set<string>;

const st = (entity_id: string, state: string, attributes: object = {}) => ({ entity_id, state, attributes });
function demarrer(): void {
  const app = express();
  app.use((req: Request, res: Response, next: NextFunction) => {
    (req as Request & { role?: Role }).role = roleCourant;
    res.locals.murDevice = "m".repeat(24);
    if (verrouille) res.locals.murVerrouille = true;
    next();
  });
  app.use(createMachinesRouter({
    ha: { call: async () => { appels++; if (casse.has("carte")) throw new Error("non"); return carte; } },
    ask: async (m) => { if (casse.has("registres")) throw new Error("non"); return m.map((x) => (x.type === "config/entity_registry/list" ? entites : appareils)); },
    etats: async () => { if (casse.has("etats")) throw new Error("non"); return etats; },
    readState: (id) => (id === "binary_sensor.igor_cle" ? { state: cle } : undefined),
    reseau: () => RESEAU, dataDir: dossier, proprietaireDIgor: () => proprietaire, invite: () => invite, alarme: () => alarme, now: () => horloge,
  }));
  server = app.listen(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
beforeEach(() => {
  cle = "on"; roleCourant = MUR; verrouille = false; proprietaire = true; invite = false; alarme = false; horloge = 1_800_000_000_000; appels = 0; casse = new Set();
  dossier = mkdtempSync(path.join(tmpdir(), "machines-"));
  carte = {
    error: "", nodes: [{ id: "router", kind: "router", name: "OPNsense" }, appareil("192.0.2.5", "Ordinateur", M(5), "BUREAU"), appareil("192.0.2.70", "vm-a.exemple.test", M(70), "SERVICES"),
      appareil("198.51.100.9", "Lampe", M(9), "OBJETS", { net: "maison-wifi", signal: -54, vendor: "Fabricant" }), appareil("203.0.113.2", "Portable", "", "VPN · loin", { vpn: { name: "Portable", online: true, endpoint: "203.0.113.77", handshake_s: 12, rx: 5, tx: 6 } }),
      { id: "net:Operateur", kind: "remote", name: "Operateur" }],
    edges: [], blocked: [{ a: "192.0.2.5", b: "net:Operateur", count: 3, ports: [], rules: [] }, { a: "router", b: "192.0.2.5", count: 1, ports: [], rules: [] }], rules: [], notes: [],
    vlans: [{ name: "BUREAU", gateway: "192.0.2.1" }, { name: "SERVICES", gateway: "192.0.2.65" }, { name: "OBJETS", gateway: "198.51.100.1" }],
  };
  appareils = [{ id: "dn", name: "Node noeud-a" }, { id: "d1", name: "QEMU vm-a (101)", via_device_id: "dn" }, { id: "d2", name: "LXC ct-b (102)", via_device_id: "dn" }, { id: "de", name: "vm-a" }, { id: "dc", name: "Appli", via_device_id: "de" }, { id: "dv", name: "Ancienne", via_device_id: "de" }, { id: "ds", name: "Storage noeud-a/coffre" },
    { id: "dl", name: "Lampe HA", connections: [["mac", M(9).toUpperCase()]] }];
  const e = (entity_id: string, platform: string, device_id: string, plus: object = {}) => ({ entity_id, platform, device_id, ...plus });
  entites = [e("sensor.noeud_a_cpu_used", "proxmoxve", "dn"), e("sensor.vm_a_cpu_used", "proxmoxve", "d1"), e("sensor.vm_a_memory_used_percentage", "proxmoxve", "d1"), e("binary_sensor.vm_a_status", "proxmoxve", "d1"), e("binary_sensor.ct_b_status", "proxmoxve", "d2"), e("sensor.ct_b_cpu_used", "proxmoxve", "d2"),
    e("sensor.vm_a_containers_running", "portainer", "de"), e("sensor.appli_state", "portainer", "dc"), e("sensor.appli_cpu_usage_total", "portainer", "dc"), e("sensor.ancienne_state", "portainer", "dv"), e("sensor.ancienne_cpu_usage_total", "portainer", "dv"), e("sensor.coffre_used_percentage", "proxmoxve", "ds"),
    e("sensor.lampe_puissance", "marque", "dl", { original_name: "Puissance" }), e("sensor.lampe_reseau", "marque", "dl", { entity_category: "diagnostic" }), e("sensor.secret_lampe", "marque", "dl", { original_name: "Secret" })];
  etats = [st("sensor.noeud_a_cpu_used", "34"), st("sensor.vm_a_cpu_used", "86"), st("sensor.vm_a_memory_used_percentage", "61"), st("binary_sensor.vm_a_status", "on"), st("binary_sensor.ct_b_status", "off"), st("sensor.ct_b_cpu_used", "0"), st("sensor.vm_a_containers_running", "1"), st("sensor.appli_state", "running"), st("sensor.appli_cpu_usage_total", "1"),
    st("sensor.ancienne_state", "unavailable"), st("sensor.ancienne_cpu_usage_total", "unavailable"), st("sensor.coffre_used_percentage", "93"), st("sensor.lampe_puissance", "7"), st("sensor.secret_lampe", "1"), st("sensor.noeud_a_temperature", "52", { friendly_name: "noeud-a Température", device_class: "temperature" }), st("button.vm_a_reboot", "unknown", { friendly_name: "vm-a Redémarrer" }), st("switch.prise", "on", { friendly_name: "Prise" })];
  demarrer();
});
afterEach(() => server.close());

const lire = async (): Promise<any> => (await fetch(url + "/homelab/machines")).json();
const put = (rev: string, corrections: unknown, site = true) => fetch(url + "/homelab/machines", { method: "PUT", headers: { "content-type": "application/json", ...(site ? { "x-igor-site": "1" } : {}) }, body: JSON.stringify({ rev, corrections }) });
const CORR = (o: object = {}) => ({ v: 1, vlans: [], ajouts: [], zones: {}, elements: {}, ...o });
const par = (m: any, nom: string) => m.elements.find((e: any) => e.nom === nom);
const plusTard = (ms: number) => { horloge += ms; };

describe("le modèle", () => {
  it("porte le schéma du réseau, le même que celui du PC", async () => {
    carte.traffic = [{ key: "wan", name: "WAN", in: 4, out: 1 }, { key: "opt1", name: "BUREAU", in: 1, out: 3 }];
    const m = await lire();
    expect(m.schema.internet.fibre.debit).toEqual({ recu: 4, envoye: 1 });
    expect(m.schema.reseaux[0]).toMatchObject({ nom: "Bureau", debit: { recu: 3, envoye: 1 } });
    casse = new Set(["carte", "registres"]);
    plusTard(60_000);
    expect((await lire()).schema?.routeur).toBeUndefined();
  });
  it("les VLAN d'OPNsense retrouvent leur nom et leur numéro ; un VLAN inconnu du fichier apparaît tout seul ; le site distant est à la fin", async () => {
    const m = await lire();
    expect(m.zones.map((z: any) => [z.nom, z.numero ?? null, !!z.distant])).toEqual([["Bureau", "10", false], ["Services", "20", false], ["Vide", "30", false], ["OBJETS", null, false], ["VPN · loin", null, true]]);
    expect(m.zones[0].passerelle).toBe("192.0.2.1");
    expect(m.sources).toEqual({ reseau: "ok", proxmox: "ok", docker: "ok" });
  });
  it("une machine vue par OPNsense, Proxmox et Docker n'est là qu'une fois, avec son serveur et ses conteneurs", async () => {
    const m = await lire(), vm = par(m, "vm-a"), appli = par(m, "Appli"), pve = par(m, "noeud-a");
    expect(m.elements.filter((e: any) => nomNu(e.nom) === "vm-a")).toHaveLength(1);
    expect(vm).toMatchObject({ type: "vm", zone: "20", etat: "alerte", cpu: 86, memoire: 61, hote: pve.id, adresse: "192.0.2.70", noeuds: ["192.0.2.70"] });
    expect(appli).toMatchObject({ type: "ct", hote: vm.id, zone: "20", etat: "on" });
    expect(par(m, "ct-b")).toMatchObject({ etat: "off", lxc: true, zone: null, hote: pve.id });
    expect(par(m, "ct-b").cpu).toBeUndefined();
  });
  it("Proxmox par l'intégration de HACS (`proxmoxve_custom`, entités en français) : le processeur et la mémoire sont là", async () => {
    const fr: Record<string, string> = { cpu_used: "cpu_utilise", memory_used_percentage: "memoire_utilisee_en_pourcentage", status: "etat" };
    const nom = (id: string) => id.replace(/_(cpu_used|memory_used_percentage|status)$/, (_, k) => "_" + fr[k]);
    entites = entites.map((x: any) => (x.platform === "proxmoxve" ? { ...x, platform: "proxmoxve_custom", entity_id: nom(x.entity_id) } : x));
    etats = etats.map((x: any) => ({ ...x, entity_id: nom(x.entity_id) }));
    const m = await lire();
    expect(m.sources.proxmox).toBe("ok");
    expect(m.resume.serveur).toMatchObject({ id: par(m, "noeud-a").id, cpu: 34 });
    expect(par(m, "vm-a")).toMatchObject({ cpu: 86, memoire: 61 });
  });
  it("un ancien conteneur muet n'est pas montré quand les autres répondent", async () => { expect(par(await lire(), "Ancienne")).toBeUndefined(); });
  it("un appareil : le Wi-Fi, le fabricant, et les entités ordinaires de l'appareil de même MAC, jamais une entité que le rôle ne lit pas", async () => {
    const l = par(await lire(), "Lampe");
    expect(l).toMatchObject({ fabricant: "Fabricant", wifi: { nom: "maison-wifi", signal: -54 }, etat: "on" });
    expect(l.entites).toEqual([{ id: "sensor.lampe_puissance", nom: "Puissance", genre: "valeur" }]);
  });
  it("le résumé et « À voir » ne disent que ce qui est lu", async () => {
    const m = await lire();
    expect(m.resume).toEqual({ serveur: { id: par(m, "noeud-a").id, cpu: 34 }, bloques: 4 });
    expect(m.aVoir.map((x: any) => x.titre)).toEqual(["vm-a travaille beaucoup", "coffre est presque plein"]);
    carte = { nodes: [], edges: [], error: "no opnsense: in the nives: block" }; entites = []; plusTard(120_000);
    const vide = await lire();
    expect(vide.sources).toEqual({ reseau: "absente", proxmox: "absente", docker: "absente" });
    expect(vide.resume).toEqual({});
  });
  it("aucun identifiant brut de Home Assistant ne sort", async () => {
    const t = JSON.stringify(await lire());
    for (const id of ["\"dn\"", "\"d1\"", "\"dc\""]) expect(t).not.toContain(id);
  });
  it("une source injoignable est dite, et ses éléments restent, dans un état inconnu", async () => {
    await lire(); casse.add("carte"); plusTard(20_000);
    const m = await lire();
    expect(m.sources.reseau).toBe("injoignable");
    expect(par(m, "Ordinateur")).toMatchObject({ etat: "inconnu", zone: "10" });
    expect(m.zones.some((z: any) => z.nom === "OBJETS")).toBe(true);
    expect(m.resume.bloques).toBeUndefined();
    casse.add("etats"); plusTard(20_000);
    const n = await lire();
    expect(n.sources).toEqual({ reseau: "injoignable", proxmox: "injoignable", docker: "injoignable" });
    expect(par(n, "vm-a").etat).toBe("inconnu");
    expect(par(n, "vm-a").cpu).toBeUndefined();
  });
  it("tout injoignable dès la première ouverture : un modèle vide, pas une panne", async () => {
    ["carte", "registres", "etats"].forEach((x) => casse.add(x));
    const m = await lire();
    expect(m.elements).toEqual([]);
    expect(m.zones).toHaveLength(3);
  });
  it("un appareil silencieux reste là, puis devient absent avec sa dernière vue, puis s'oublie", async () => {
    await lire(); const vu = horloge; carte.nodes = carte.nodes.filter((n: any) => n.name !== "Ordinateur");
    plusTard(SILENCE_MS / 2); expect(par(await lire(), "Ordinateur").etat).toBe("on");
    plusTard(SILENCE_MS); expect(par(await lire(), "Ordinateur")).toMatchObject({ etat: "absent", vu, zone: "10" });
    plusTard(OUBLI_MS); expect(par(await lire(), "Ordinateur")).toBeUndefined();
  });
  it("la dernière vue survit à un redémarrage du cœur", async () => {
    await lire(); server.close(); carte.nodes = carte.nodes.slice(0, 1); plusTard(3_600_000); demarrer();
    expect(par(await lire(), "Lampe").etat).toBe("absent");
  });
  it("deux machines du même nom restent deux, et ne se fondent dans aucune autre", async () => {
    carte.nodes.push(appareil("192.0.2.71", "vm-a", M(71), "SERVICES"));
    const m = await lire(), l = m.elements.filter((e: any) => nomNu(e.nom) === "vm-a");
    expect(l).toHaveLength(3);
    expect(new Set(l.map((e: any) => e.id)).size).toBe(3);
  });
});

describe("les corrections l'emportent toujours", () => {
  it("nom, VLAN, type et hôte choisis tiennent quand le nom et l'adresse changent", async () => {
    const a = await lire(), id = par(a, "Ordinateur").id;
    expect((await put(a.rev, CORR({ elements: { [id]: { nom: "Poste de Camille", zone: "20" } } }))).status).toBe(200);
    carte.nodes[1] = appareil("192.0.2.33", "autre-nom", M(5), "BUREAU"); plusTard(20_000);
    expect(par(await lire(), "Poste de Camille")).toMatchObject({ id, zone: "20", adresse: "192.0.2.33" });
  });
  it("les conteneurs suivent leur machine ; retirer met à ranger ; retiré et disparu s'oublie", async () => {
    const a = await lire(), vm = par(a, "vm-a").id, lampe = par(a, "Lampe").id;
    const { rev } = await (await put(a.rev, CORR({ elements: { [vm]: { zone: "30" }, [lampe]: { retire: true } } }))).json() as any;
    let m = await lire();
    expect(m.rev).toBe(rev);
    expect(par(m, "Appli").zone).toBe("30");
    expect(par(m, "Lampe").zone).toBeNull();
    carte.nodes = carte.nodes.filter((n: any) => n.name !== "Lampe"); plusTard(SILENCE_MS + 60_000); m = await lire();
    expect(par(m, "Lampe")).toBeUndefined();
  });
  it("un élément et un VLAN ajoutés ; le VLAN créé ensuite dans OPNsense prend la place du sien", async () => {
    const a = await lire();
    const c = CORR({ vlans: [{ id: "v_essais1", nom: "Essais" }], ajouts: [{ id: "a_onduleur", type: "appareil" }], elements: { a_onduleur: { nom: "Onduleur", zone: "v_essais1", entites: ["switch.prise"] } } });
    expect((await put(a.rev, c)).status).toBe(200);
    let m = await lire();
    expect(m.zones.find((z: any) => z.nom === "Essais")).toEqual({ id: "v_essais1", nom: "Essais", ajoute: true });
    expect(par(m, "Onduleur")).toMatchObject({ zone: "v_essais1", etat: "on", ajoute: true, choisies: true, entites: [{ id: "switch.prise", nom: "Prise", genre: "bascule" }] });
    carte.vlans.push({ name: "ESSAIS", gateway: "198.51.100.129" }); plusTard(20_000); m = await lire();
    const z = m.zones.filter((x: any) => nomNu(x.nom) === "essais");
    expect(z).toHaveLength(1);
    expect(z[0].ajoute).toBeUndefined();
    expect(par(m, "Onduleur").zone).toBe(z[0].id);
  });
  it("« la même machine que » fond deux éléments en un, et une boucle ne casse rien", async () => {
    const a = await lire(), o = par(a, "Ordinateur").id, b = par(a, "ct-b").id;
    const { rev } = await (await put(a.rev, CORR({ elements: { [o]: { meme: b } } }))).json() as any;
    let m = await lire();
    expect(par(m, "Ordinateur")).toBeUndefined();
    expect(par(m, "ct-b")).toMatchObject({ adresse: "192.0.2.5", noeuds: ["192.0.2.5"], zone: "10" });
    await put(rev, CORR({ elements: { [o]: { meme: b }, [b]: { meme: o } } })); m = await lire();
    expect(par(m, "Ordinateur")).toBeDefined();
    expect(par(m, "ct-b")).toBeDefined();
  });
  it("un VLAN découvert renommé dans OPNsense garde ses corrections (même passerelle)", async () => {
    const a = await lire(), z = a.zones.find((x: any) => x.nom === "OBJETS").id;
    await put(a.rev, CORR({ zones: { [z]: { nom: "Réseau test" } } }));
    carte.vlans[2].name = "IOT"; carte.nodes[3].vlan = "IOT"; plusTard(20_000);
    const m = await lire();
    expect(m.zones.find((x: any) => x.id === z).nom).toBe("Réseau test");
    expect(par(m, "Lampe").zone).toBe(z);
  });
  it("une entité que le rôle ne lit plus n'est pas montrée, et n'est pas perdue à l'enregistrement", async () => {
    const a = await lire(), id = par(a, "Lampe").id;
    await put(a.rev, CORR({ elements: { [id]: { entites: ["switch.prise", "sensor.lampe_puissance", "sensor.secret_lampe"] } } }));
    expect(JSON.parse(readFileSync(path.join(dossier, FICHIER_CORRECTIONS), "utf8")).elements[id].entites).toEqual(["switch.prise", "sensor.lampe_puissance"]);
    roleCourant = role({ wall: true, except: ["sensor.*"] });
    const m = await lire();
    expect(m.corrections.elements[id].entites).toEqual(["switch.prise"]);
    await put(m.rev, CORR({ elements: { [id]: { entites: [] } } }));
    expect(JSON.parse(readFileSync(path.join(dossier, FICHIER_CORRECTIONS), "utf8")).elements[id].entites).toEqual(["sensor.lampe_puissance"]);
  });
  it("la charge d'une machine n'est pas dite à un rôle qui ne la lit pas", async () => {
    roleCourant = role({ wall: true, except: ["sensor.vm_a_*"] });
    const vm = par(await lire(), "vm-a");
    expect(vm.cpu).toBeUndefined(); expect(vm.memoire).toBeUndefined(); expect(vm.etat).toBe("on");
  });
});

describe("les entités à relier", () => {
  const ent = async (q: string): Promise<any> => (await fetch(`${url}/homelab/machines/entites?${q}`)).json();
  it("celles du rôle seulement ; un bouton d'arrêt dit que la porte du mur demandera", async () => {
    const id = par(await lire(), "vm-a").id, l = (await ent(`element=${id}`)).entites;
    expect(l.slice(0, 3).map((e: any) => e.id).sort()).toEqual(["binary_sensor.vm_a_status", "sensor.vm_a_cpu_used", "sensor.vm_a_memory_used_percentage"]);
    expect(l.find((e: any) => e.id === "button.vm_a_reboot")).toEqual({ id: "button.vm_a_reboot", nom: "vm-a Redémarrer", genre: "bouton", demande: ["press"] });
    expect((await ent("element=a_nouveau&nom=Prise")).entites.map((e: any) => e.id)).toEqual(["switch.prise"]);
    expect((await ent("q=secret")).entites).toEqual([]);
    expect((await ent("q=TEMP%C3%89")).entites.map((e: any) => e.id)).toEqual(["sensor.noeud_a_temperature"]);
  });
  it("décrire une entité : une serrure ne devient jamais un bouton", () => {
    expect(decrireEntite("lock.porte", "Porte").genre).toBe("valeur");
    expect(decrireEntite("cover.portail", "Portail").genre).toBe("valeur");
    expect(nomEntite("vm-a Température", "vm-a")).toBe("Température");
    expect(nomEntite("vm-a", "vm-a")).toBe("vm-a");
  });
});

describe("les portes", () => {
  const partout = async (): Promise<number[]> => [(await fetch(url + "/homelab/machines")).status, (await fetch(url + "/homelab/machines/entites")).status, (await put("neuf", CORR())).status];
  it("sans rôle de mur, sans clé ou verrouillé : 403 partout, et rien n'est lu", async () => {
    roleCourant = role({}); expect(await partout()).toEqual([403, 403, 403]);
    roleCourant = MUR; cle = "off"; expect(await partout()).toEqual([403, 403, 403]);
    cle = "on"; verrouille = true; expect(await partout()).toEqual([403, 403, 403]);
    expect(appels).toBe(0);
  });
  it("écrire : le propriétaire d'Igor, ni en mode invité, ni en alarme", async () => {
    for (const f of [() => { proprietaire = false; }, () => { proprietaire = true; invite = true; }, () => { invite = false; alarme = true; }]) {
      f(); expect((await put("neuf", CORR())).status).toBe(403); expect((await lire()).modifiable).toBe(false);
    }
    expect(existsSync(path.join(dossier, FICHIER_CORRECTIONS))).toBe(false);
  });
  it("sans l'en-tête du site : 400 ; une empreinte périmée : 409 ; fichier privé en 0600", async () => {
    expect((await put("neuf", CORR(), false)).status).toBe(400);
    expect((await put("neuf", CORR())).status).toBe(200);
    expect((await put("neuf", CORR())).status).toBe(409);
    expect(statSync(path.join(dossier, FICHIER_CORRECTIONS)).mode & 0o777).toBe(0o600);
    await lire();
    expect(statSync(path.join(dossier, FICHIER_VUES)).mode & 0o777).toBe(0o600);
  });
  it("des corrections hors bornes ou mal formées sont refusées", () => {
    const x = "h_aaaaaaaaaaaa";
    expect(validerCorrections(CORR())).toBeDefined();
    for (const c of [{ ...CORR(), v: 2 }, CORR({ autre: 1 }), CORR({ elements: { mauvais: {} } }), CORR({ elements: { [x]: { nom: "a".repeat(41) } } }), CORR({ elements: { [x]: { nom: "a\u202eb" } } }), CORR({ elements: { [x]: { zone: "__proto__" } } }),
      CORR({ elements: { [x]: { entites: Array(13).fill("sensor.a") } } }), CORR({ elements: { [x]: { entites: ["pas une entité"] } } }), CORR({ ajouts: [{ id: "a_sansnom1", type: "vm" }] }), CORR({ vlans: [{ id: "10", nom: "Faux" }] }), CORR({ vlans: Array.from({ length: 21 }, (_, i) => ({ id: `v_aaaaaa${i}`, nom: "x" })) })]) expect(validerCorrections(c)).toBeUndefined();
    // Une clé piégée est ignorée, jamais recopiée.
    const piege = validerCorrections(JSON.parse(`{"v":1,"vlans":[],"ajouts":[],"zones":{"__proto__":{"nom":"x"}},"elements":{}}`));
    expect(Object.getPrototypeOf(piege!.zones)).not.toHaveProperty("nom");
  });
  it("un fichier abîmé n'est jamais écrasé, et la page le sait", async () => {
    writeFileSync(path.join(dossier, FICHIER_CORRECTIONS), "{oups");
    const m = await lire();
    expect(m).toMatchObject({ abime: true, modifiable: false });
    expect((await put(m.rev, CORR())).status).toBe(409);
    expect(readFileSync(path.join(dossier, FICHIER_CORRECTIONS), "utf8")).toBe("{oups");
  });
  it("le débit : lectures et écritures bornées par minute", async () => {
    let rev = "neuf";
    for (let i = 0; i < ECRITURES_MACHINES_PAR_MINUTE; i++) rev = ((await (await put(rev, CORR())).json()) as any).rev;
    expect((await put(rev, CORR())).status).toBe(429);
    for (let i = 0; i < LECTURES_MACHINES_PAR_MINUTE; i++) await lire();
    expect((await fetch(url + "/homelab/machines")).status).toBe(429);
    expect(appels).toBe(1);
    plusTard(61_000); expect((await fetch(url + "/homelab/machines")).status).toBe(200);
  });
  it("200 éléments et 20 VLAN : calculés sans peine", async () => {
    carte.vlans = Array.from({ length: 20 }, (_, i) => ({ name: `RESEAU ${i}`, gateway: `10.9.${i}.1` }));
    carte.nodes = Array.from({ length: 200 }, (_, i) => appareil(`10.9.${i % 20}.${10 + i}`, `Objet ${i}`, M(i), `RESEAU ${i % 20}`));
    const m = await lire();
    expect(m.zones.filter((z: any) => /RESEAU/.test(z.nom))).toHaveLength(20);
    expect(m.elements.filter((e: any) => e.zone && /^Objet/.test(e.nom))).toHaveLength(200);
  });
});

describe("« À voir » et ce qui est neuf, comme sur le PC", () => {
  const imprimante = () => carte.nodes.push(appareil("192.0.2.9", "Imprimante", M(90), "BUREAU"));
  const vmNeuve = () => {
    appareils.push({ id: "d3", name: "QEMU vm-neuve (103)", via_device_id: "dn" });
    entites.push({ entity_id: "sensor.vm_neuve_cpu_used", platform: "proxmoxve", device_id: "d3" }, { entity_id: "binary_sensor.vm_neuve_status", platform: "proxmoxve", device_id: "d3" });
    etats.push(st("sensor.vm_neuve_cpu_used", "2"), st("binary_sensor.vm_neuve_status", "on"));
  };
  it("rien n'est neuf au premier relevé ; ensuite le neuf se dit, et le relire ne le range pas", async () => {
    const m = await lire();
    expect(m.nouveaux).toEqual([]);
    expect(m.aVoir.map((x: any) => x.genre)).toEqual(["machine", "machine"]);
    imprimante(); vmNeuve();
    for (let i = 0; i < 4; i++) {
      plusTard(61_000);
      const v = await lire(), ids = [par(v, "vm-neuve").id, par(v, "Imprimante").id];
      expect([...v.nouveaux].sort()).toEqual([...ids].sort());
      expect(v.aVoir.filter((x: any) => x.ids).map((x: any) => [x.titre, x.genre, x.ids])).toEqual([["Machine ajoutée", "machine", [ids[0]]], ["Appareil inconnu", "appareil", [ids[1]]]]);
    }
    // Ni après un redémarrage du cœur, ni par une panne qui l'efface un moment.
    server.close(); demarrer();
    expect((await lire()).nouveaux).toHaveLength(2);
    casse = new Set(["carte", "registres", "etats"]); plusTard(61_000); await lire();
    casse = new Set(); plusTard(61_000);
    expect((await lire()).nouveaux).toHaveLength(2);
  });
  it("nommer ou ranger par « Modifier » enregistre cet élément, et lui seul ; une correction vide n'enregistre rien", async () => {
    await lire(); imprimante(); vmNeuve(); plusTard(61_000);
    let v = await lire(); const vm = par(v, "vm-neuve").id, imp = par(v, "Imprimante").id;
    expect((await put(v.rev, CORR({ elements: { [imp]: {} } }))).status).toBe(200);
    v = await lire(); expect(v.nouveaux).toHaveLength(2);
    expect((await put(v.rev, CORR({ elements: { [imp]: { nom: "Imprimante du bureau" } } }))).status).toBe(200);
    v = await lire(); expect(v.nouveaux).toEqual([vm]);
    expect(v.aVoir.filter((x: any) => x.ids).map((x: any) => x.ids)).toEqual([[vm]]);
    expect((await put(v.rev, CORR({ elements: { [imp]: { nom: "Imprimante du bureau" }, [vm]: { zone: "20" } } }))).status).toBe(200);
    v = await lire(); expect(v.nouveaux).toEqual([]);
    // La correction retirée ensuite : l'élément reste connu.
    expect((await put(v.rev, CORR())).status).toBe(200);
    expect((await lire()).nouveaux).toEqual([]);
  });
  it("les alertes et mises à jour des conteneurs y sont, dans les bornes du rôle, et aucune commande", async () => {
    entites.push({ entity_id: "binary_sensor.appli_out_of_memory", platform: "portainer", device_id: "dc", translation_key: "container_out_of_memory" }, { entity_id: "update.appli", platform: "portainer", device_id: "dc" });
    etats.push(st("binary_sensor.appli_out_of_memory", "on"), st("update.appli", "on", { supported_features: 1 }));
    // Le rôle du mur ne lit pas les `update.*` : la mise à jour n'est pas dite.
    expect((await lire()).aVoir.some((x: any) => x.genre === "maj")).toBe(false);
    roleCourant = { ...MUR, read: [...MUR.read, "update.*"] };
    const m = await lire(), appli = par(m, "Appli").id;
    expect(m.aVoir).toContainEqual({ id: appli, titre: "Appli a épuisé sa mémoire", detail: "dit par Docker", genre: "conteneur" });
    expect(m.aVoir).toContainEqual({ ids: [appli], titre: "1 conteneur à mettre à jour", detail: "Appli", genre: "maj" });
    for (const k of ["conteneurs", "piles", "actions", "parefeu", "coupures", "dnsReglages"]) expect(m[k]).toBeUndefined();
    expect(JSON.stringify(m)).not.toMatch(/"c_[0-9a-f]{12}"/);
    roleCourant = { ...roleCourant, except: ["update.*", "binary_sensor.appli_*"] };
    expect(JSON.stringify((await lire()).aVoir)).not.toMatch(/Appli/);
  });
});
