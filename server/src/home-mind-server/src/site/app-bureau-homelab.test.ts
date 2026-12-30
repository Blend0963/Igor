/* eslint-disable @typescript-eslint/no-explicit-any */
// La page « Homelab » du PC administrateur : lue dans le modèle du mur, commandée par références. Noms et adresses neutres.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { bench, type Bench } from "./app-test-kit.js";
import { parseRoles } from "./roles.js";
import { creerMachines } from "./mur/machines.js";
import { ACTIONS_PAR_MINUTE, commandesDe, gesteDe } from "./app-bureau-homelab.js";
import { brancherAlarme } from "../llm/alarme-interrupteur.js";
import type { HaGate } from "./router.js";

const ROLES = { roles: [
  { name: "pc", device: true, bureau: true, admin: true },
  { name: "pc_except", device: true, bureau: true, admin: true, except: ["switch.*", "button.vm_a_*"] },
  { name: "bureau", device: true, bureau: true, talk: true },
  { name: "telephone", device: true, admin: true, read: ["*"], call: [{ services: ["*"], entities: ["*"], bare: true }] },
] };
const st = (entity_id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id, state, attributes });
const json = async (r: Response) => ({ status: r.status, body: await r.json() as any });
type Appareil = Awaited<ReturnType<Bench["device"]>>;

describe("la page Homelab du PC", () => {
  let b: Bench, pc: Appareil, appels: { service: string; ids: string[]; data?: any }[], demandes: any[], etats: any[], entites: any[], carte: any, dns: any, panne: boolean, refus: boolean;
  beforeEach(async () => {
    appels = []; demandes = []; panne = false; refus = false;
    carte = {
      error: "", notes: ["une note"],
      nodes: [{ id: "router", kind: "router", name: "OPNsense" }, { id: "192.0.2.70", kind: "device", ip: "192.0.2.70", name: "vm-a.exemple.test", vlan: "SERVICES" }, { id: "192.0.2.5", kind: "device", ip: "192.0.2.5", name: "Ordinateur", vlan: "BUREAU" }, { id: "net:Operateur", kind: "remote", name: "Operateur" }],
      edges: [{ a: "192.0.2.5", b: "net:Operateur", bytes: 500, ports: ["https"] }, { a: "192.0.2.70", b: "192.0.2.5", bytes: 2000, ports: ["ssh"] }],
      blocked: [{ a: "192.0.2.5", b: "router", count: 2, ports: ["telnet"], rules: ["Refus"] }, { a: "192.0.2.70", b: "net:Operateur", count: 9, ports: [], rules: [] }],
      rules: [{ descr: "Laisser passer", src: "any", dst: "any", iface: "lan", port: "443", proto: "TCP", action: "pass", enabled: true }, { descr: "", action: "block", enabled: false }],
      vlans: [{ name: "BUREAU", gateway: "192.0.2.1" }, { name: "SERVICES", gateway: "192.0.2.65" }],
    };
    const e = (entity_id: string, platform: string, device_id: string, plus: object = {}) => ({ entity_id, platform, device_id, ...plus });
    entites = [
      e("sensor.noeud_a_cpu_used", "proxmoxve", "dn"), e("sensor.vm_a_cpu_used", "proxmoxve", "d1"), e("binary_sensor.vm_a_status", "proxmoxve", "d1"),
      e("button.vm_a_start", "proxmoxve", "d1", { translation_key: "start" }), e("button.vm_a_shutdown", "proxmoxve", "d1", { translation_key: "shutdown" }), e("button.vm_a_reboot", "proxmoxve", "d1", { translation_key: "reboot" }),
      e("button.noeud_a_reboot", "proxmoxve", "dn", { translation_key: "reboot" }), e("button.vm_a_reset", "proxmoxve", "d1", { translation_key: "reset", disabled_by: "integration" }),
      e("sensor.vm_a_containers_running", "portainer", "de"), e("sensor.appli_state", "portainer", "dc"), e("sensor.appli_cpu_usage_total", "portainer", "dc"), e("button.vm_a_docker_prune", "portainer", "de", { translation_key: "images_prune" }), e("switch.appli_container", "portainer", "dc"),
      e("switch.opnsense_filter_1", "opnsense", "do", { original_name: "Laisser passer" }), e("switch.opnsense_service_unbound", "opnsense", "do", { original_name: "Unbound" }), e("switch.salon", "zha", "dz"),
    ];
    etats = [st("sensor.noeud_a_cpu_used", "34"), st("sensor.vm_a_cpu_used", "12"), st("binary_sensor.vm_a_status", "on"), st("button.vm_a_start", "unknown"), st("button.vm_a_shutdown", "unknown"), st("button.vm_a_reboot", "unknown"), st("button.noeud_a_reboot", "unknown"),
      st("sensor.vm_a_containers_running", "1"), st("sensor.appli_state", "running"), st("sensor.appli_cpu_usage_total", "2"), st("button.vm_a_docker_prune", "unknown"), st("switch.appli_container", "on"), st("switch.opnsense_filter_1", "on"), st("switch.opnsense_service_unbound", "on"), st("switch.salon", "on"),
      st("script.relancer_tunnel", "off", { friendly_name: "Relancer le tunnel", last_triggered: "2026-12-01T10:00:00Z" })];
    dns = { error: "", entries: [
      { time: "2026-12-01T10:00:02Z", client: "192.0.2.5", name: "Ordinateur", domain: "pub.exemple.test", type: "A", status: "blocked", rule: "||pub^", answer: [], cached: false, ms: 0.4 },
      { time: "2026-12-01T10:00:01Z", client: "192.0.2.5", name: "Ordinateur", domain: "exemple.test", type: "A", status: "allowed", rule: "", answer: ["192.0.2.80"], cached: true, ms: 3 },
      { time: "2026-12-01T10:00:00Z", client: "192.0.2.70", name: "", domain: "pub.exemple.test", type: "AAAA", status: "blocked", rule: "||pub^", answer: [], cached: false, ms: 1 },
    ] };
    const ha = {
      states: async () => { if (panne) throw new Error("panne"); return etats; },
      call: async (d: string, s: string, ids: string[], data?: any) => {
        if (panne) throw new Error("panne");
        if (d === "nives") { demandes.push([s, data]); return s === "dns_log" ? dns : carte; }
        appels.push({ service: `${d}.${s}`, ids, data }); return [];
      },
    } as unknown as HaGate;
    const ask = async (m: readonly Record<string, unknown>[]) => m.map((x) => {
      if (x.type === "config/entity_registry/list") return entites;
      if (x.type === "config/device_registry/list") return [{ id: "dn", name: "Node noeud-a" }, { id: "d1", name: "QEMU vm-a (101)", via_device_id: "dn" }, { id: "de", name: "vm-a" }, { id: "dc", name: "Appli", via_device_id: "de" }, { id: "do", name: "OPNsense" }, { id: "dz", name: "Prise" }];
      if (x.type === "config/entity_registry/get") return entites.find((y) => y.entity_id === x.entity_id);
      if (refus) return undefined;
      demandes.push(x); return {};
    });
    const machines = creerMachines({ ha, ask, etats: async () => etats, dataDir: mkdtempSync(path.join(tmpdir(), "homelab-")) });
    b = await bench(parseRoles(ROLES), { ha, ask, machines: () => machines } as any);
    pc = await b.device("pc", "PC", "alice");
  });
  afterEach(async () => { brancherAlarme(() => undefined); await b?.close(); });

  const vue = async (d = pc) => (await json(await d("GET", "/bureau/homelab"))).body;
  const machine = (v: any, nom: string) => v.elements.find((x: any) => x.nom === nom);
  const agir = async (corps: object, d = pc) => json(await d("POST", "/bureau/homelab/action", corps));

  it("les machines, leur charge et leurs commandes en français ; aucune entité ni aucun service n'est rendu", async () => {
    const v = await vue();
    expect(machine(v, "vm-a")).toMatchObject({ type: "vm", etat: "on", cpu: 12, adresse: "192.0.2.70", dormantes: 1 });
    expect(machine(v, "vm-a").actions.map((a: any) => [a.nom, !!a.coupe])).toEqual([["Démarrer", false], ["Éteindre", true], ["Redémarrer", true], ["Nettoyer les images", true]]);
    expect(machine(v, "Appli").actions).toEqual([{ ref: expect.stringMatching(/^c_[0-9a-f]{12}$/), nom: "En marche", genre: "bascule", actif: true }]);
    expect(v.parefeu.map((x: any) => [x.nom, x.groupe, x.actif])).toEqual([["Laisser passer", "Règles", true], ["Unbound", "Services", true]]);
    expect(v.tunnel).toMatchObject({ nom: "Relancer le tunnel", encours: false, quand: Date.parse("2026-12-01T10:00:00Z") });
    expect(JSON.stringify(v)).not.toMatch(/(button|switch|sensor|script)\.[a-z]/);
  });

  it("porte le schéma du réseau, sans identifiant de Home Assistant", async () => {
    carte.gateways = [{ name: "SORTIE", key: "wan", genre: "internet", etat: "ok", active: true }];
    carte.edges[0].mbps = 5;
    const { schema } = (await json(await pc("GET", "/bureau/homelab"))).body;
    expect(schema.internet.fibre).toEqual({ nom: "Internet", etat: "on", active: true });
    expect(schema.echanges).toEqual([{ de: "Ordinateur", vers: "Operateur", sous: "BUREAU", internet: true, debit: 5 }]);
    expect(JSON.stringify(schema)).not.toMatch(/(sensor|switch|button)\./);
  });

  it("démarrer agit ; arrêter et redémarrer demandent, avec un jeton lié à cette commande", async () => {
    const [demarrer, eteindre, redemarrer] = machine(await vue(), "vm-a").actions;
    expect(await agir({ ref: demarrer.ref })).toEqual({ status: 200, body: { ok: true } });
    const q = await agir({ ref: eteindre.ref });
    expect(q).toMatchObject({ status: 409, body: { question: "Éteindre « vm-a » ?" } });
    expect((await agir({ ref: redemarrer.ref, confirme: q.body.confirme })).status).toBe(409);        // le jeton d'une autre commande, brûlé
    const q2 = await agir({ ref: eteindre.ref });
    expect((await agir({ ref: eteindre.ref, confirme: q2.body.confirme })).status).toBe(200);
    expect((await agir({ ref: machine(await vue(), "noeud-a").actions[0].ref })).body.question).toMatch(/Toutes ses machines/);
    expect(appels).toEqual([{ service: "button.press", ids: ["button.vm_a_start"], data: {} }, { service: "button.press", ids: ["button.vm_a_shutdown"], data: {} }]);
  });

  it("un interrupteur a un sens ; le pare-feu demande dans les deux sens, le tunnel aussi", async () => {
    const v = await vue(), [regle] = v.parefeu, appli = machine(v, "Appli").actions[0];
    expect((await agir({ ref: appli.ref })).status).toBe(400);
    expect((await agir({ ref: appli.ref, sens: "on" })).status).toBe(200);
    expect((await agir({ ref: appli.ref, sens: "off" })).body.question).toBe("Arrêter le conteneur « Appli » ?");
    const q = await agir({ ref: regle.ref, sens: "off" });
    expect(q.body.question).toBe("Désactiver la règle « Laisser passer » du pare-feu ?");
    expect((await agir({ ref: regle.ref, sens: "on", confirme: q.body.confirme })).status).toBe(409);   // le jeton d'un sens ne vaut pas pour l'autre
    const t = await agir({ ref: v.tunnel.ref });
    expect((await agir({ ref: v.tunnel.ref, confirme: t.body.confirme })).status).toBe(200);
    expect(appels.map((a) => [a.service, ...a.ids])).toEqual([["switch.turn_on", "switch.appli_container"], ["script.turn_on", "script.relancer_tunnel"]]);
  });

  it("une commande désactivée dans Home Assistant s'active, avec une question", async () => {
    const id = machine(await vue(), "vm-a").id, activer = async (corps: object) => json(await pc("POST", "/bureau/homelab/activer", corps));
    const q = await activer({ id });
    expect(q.status).toBe(409);
    expect(await activer({ id, confirme: q.body.confirme })).toEqual({ status: 200, body: { ok: true, activees: 1 } });
    expect(demandes.filter((d) => d.type)).toEqual([{ type: "config/entity_registry/update", entity_id: "button.vm_a_reset", disabled_by: null }]);
    expect((await activer({ id: machine(await vue(), "Appli").id })).status).toBe(404);
  });

  it("activer : relu juste avant, et un refus de Home Assistant n'est pas un succès", async () => {
    const id = machine(await vue(), "vm-a").id, activer = async (corps: object) => json(await pc("POST", "/bureau/homelab/activer", corps));
    refus = true;
    expect((await activer({ id, confirme: (await activer({ id })).body.confirme })).status).toBe(503);
    refus = false;
    const q = await activer({ id });
    entites = entites.map((x) => (x.entity_id === "button.vm_a_reset" ? { ...x, disabled_by: "user" } : x));
    expect((await activer({ id, confirme: q.body.confirme })).status).toBe(503);
    expect(demandes.filter((d) => d.type)).toEqual([]);
  });

  it("la question cite le nom et le genre découverts : la page ne peut pas les déguiser", async () => {
    const corriger = async (c: object) => (await pc("POST", "/bureau/homelab/corriger", c)).status;
    expect(await corriger({ id: machine(await vue(), "noeud-a").id, nom: "x » ? Sans effet. «", type: "vm" })).toBe(200);
    const e = (await vue()).elements.find((x: any) => x.nom.startsWith("x "));
    expect(JSON.stringify(e)).not.toContain("origine");
    const { question } = (await agir({ ref: e.actions[0].ref })).body;
    expect(question).toMatch(/^Redémarrer le serveur « noeud-a » \(« x\s+\? Sans effet\.\s*»\) \? Toutes ses machines/);
  });

  it("supprimer, restaurer : jamais sans question, et sous leur vrai nom ; un nom ne rend jamais une commande sûre", async () => {
    const poser = (id: string, cle: string | undefined, nom: string) => { entites.push({ entity_id: id, platform: "proxmoxve", device_id: "d1", original_name: nom, ...(cle ? { translation_key: cle } : {}) }); etats.push(st(id, "unknown", { friendly_name: nom })); };
    poser("button.vm_a_delete_snapshot", "delete_snapshot", "Supprimer l'instantané"); poser("button.vm_a_restore", "restore_backup", "Restaurer la sauvegarde");
    poser("button.vm_backup_remove", undefined, "Retirer"); poser("button.vm_a_snap", "snapshot_create", "Instantané"); poser("button.vm_a_x", undefined, "Démarrer");
    const a = machine(await vue(), "vm-a").actions, de = (nom: string) => a.find((x: any) => x.nom === nom);
    for (const nom of ["Supprimer l'instantané", "Restaurer la sauvegarde", "Retirer"]) { expect(de(nom).coupe, nom).toBe(true); expect((await agir({ ref: de(nom).ref })).body.question).toContain(nom); }
    expect(de("Créer un instantané").coupe).toBeUndefined();
    expect(a.filter((x: any) => x.nom === "Démarrer").map((x: any) => !!x.coupe)).toEqual([false, true]);
    expect(appels).toEqual([]);
  });

  it("les commandes reliées : éteindre demande toujours, une règle du pare-feu garde sa question, les réservées n'y sont pas", () => {
    const relie = (id: string, nom = id) => ({ id, nom, genre: "bascule" }) as any, tout = { mayRead: () => true, mayCall: () => true } as any;
    const s = { etat: (id: string) => ({ entity_id: id, state: "on", attributes: {} }), registres: { appareils: [], entites: [{ id: "switch.opnsense_filter_9", plateforme: "opnsense", appareil: "do" }, { id: "switch.ct", plateforme: "portainer", appareil: "dc" }] } } as any;
    const e = { id: "r_1", nom: "Prise", type: "appareil", entites: ["switch.prise_baie", "switch.portail", "switch.opnsense_filter_9", "switch.ct", "switch.masque", "script.relancer_tunnel"].map((x) => relie(x)) } as any;
    const c = commandesDe(e, s, [], tout, new Set(["switch.masque"]));
    expect(c.map((x) => x.entite)).toEqual(["switch.prise_baie", "switch.portail"]);
    expect(c.map((x) => [x.nom, !!x.question.on, !!x.question.off])).toEqual([["Commande", false, true], ["Commande", true, true]]);
  });

  it("le réseau : les plus bavards, les échanges, les refus et les règles, avec les noms choisis", async () => {
    const id = machine(await vue(), "vm-a").id, corriger = async (c: object) => (await pc("POST", "/bureau/homelab/corriger", c)).status;
    expect(await corriger({ id, nom: "Serveur web" })).toBe(200);
    const r = (await json(await pc("GET", "/bureau/homelab/reseau"))).body;
    expect(r.bavards[0]).toEqual({ nom: "Ordinateur", octets: 2500, vers: ["Serveur web", "Operateur"] });
    expect(r.echanges[1]).toMatchObject({ de: "Ordinateur", vers: "Operateur", internet: true, ports: ["https"] });
    expect(r.refuses.map((x: any) => [x.de, x.vers, x.fois])).toEqual([["Serveur web", "Operateur", 9], ["Ordinateur", "OPNsense", 2]]);
    expect(r.regles.map((x: any) => [x.nom, x.active])).toEqual([["Laisser passer", true], ["Sans nom", false]]);
    expect(await corriger({ id, nom: "" })).toBe(200);
    expect(machine(await vue(), "vm-a")).toBeDefined();
    for (const c of [{ id }, { id, zone: "inconnue" }, { id, type: "x" }, { id, nom: "a", autre: 1 }]) expect(await corriger(c), JSON.stringify(c)).toBe(400);
    expect(await corriger({ id: "h_000000000000", nom: "a" })).toBe(404);
  });

  it("le DNS : les requêtes, la part bloquée, les plus bavards ; la recherche va à Home Assistant", async () => {
    const r = (await json(await pc("GET", "/bureau/homelab/dns?q=exemple&bloquees=1"))).body;
    expect(demandes.at(-1)).toEqual(["dns_log", { limit: 400, blocked_only: true, search: "exemple" }]);
    expect(r.requetes[0]).toMatchObject({ client: "Ordinateur", domaine: "pub.exemple.test", etat: "bloquee" });
    expect(r.resume).toMatchObject({ total: 3, bloquees: 2, cache: 1, clients: [{ nom: "Ordinateur", total: 2, bloquees: 1 }, { nom: "192.0.2.70", total: 1, bloquees: 1 }], domaines: [{ nom: "pub.exemple.test", total: 2 }] });
    expect((await pc("GET", "/bureau/homelab/dns?bloquees=oui")).status).toBe(400);
    dns = { error: "unreachable", entries: [] };
    expect((await json(await pc("GET", "/bureau/homelab/dns"))).body.etat).toBe("injoignable");
  });

  it("au PC administrateur seulement ; `except` retire ce qu'il nomme ; une référence inventée n'agit pas", async () => {
    for (const role of ["bureau", "telephone"]) {
      const d = await b.device(role, "X", "alice");
      for (const [m, r] of [["GET", ""], ["GET", "/reseau"], ["GET", "/dns"], ["POST", "/action"], ["POST", "/activer"], ["POST", "/corriger"]]) expect((await d(m, `/bureau/homelab${r}`, m === "POST" ? { ref: "c_000000000000" } : undefined)).status, `${role} ${r}`).toBe(403);
    }
    const entier = await vue(), borne = await b.device("pc_except", "PC 2", "alice"), v = await vue(borne);
    expect(v.parefeu).toEqual([]);
    expect(machine(v, "vm-a").actions).toEqual([]);
    expect((await agir({ ref: entier.parefeu[0].ref, sens: "off" }, borne)).status).toBe(404);
    for (const c of [{ ref: "switch.salon", sens: "on" }, { ref: "c_000000000000", service: "lock.unlock" }, {}]) expect((await agir(c)).status).toBe(400);
    expect((await agir({ ref: "c_000000000000" })).status).toBe(404);
    expect(appels).toEqual([]);
  });

  it("l'interrupteur de l'alarme relié à une machine ne s'éteint pas par ici", async () => {
    brancherAlarme(() => "input_boolean.alarme");
    etats.push(st("input_boolean.alarme", "on", { friendly_name: "Alarme" }));
    const machines = creerMachines({ ha: { call: async () => carte } as any, etats: async () => etats });
    const m = (await machines.modele(parseRoles(ROLES)[0])).m;
    expect(m.elements.length).toBeGreaterThan(0);
    const { s } = await machines.modele(parseRoles(ROLES)[0]);
    const c = commandesDe({ ...m.elements[0], entites: [{ id: "input_boolean.alarme", nom: "Alarme", genre: "bascule" } as any] }, s, [], { mayRead: () => true, mayCall: () => true });
    expect(c[0].question.off).toBeDefined();                               // au pire, une question ; la route refuse ensuite (desarmerait)
  });

  it("quota, et Home Assistant muet : 503", async () => {
    const ref = machine(await vue(), "vm-a").actions[0].ref;
    for (let i = 0; i < ACTIONS_PAR_MINUTE; i++) expect((await agir({ ref })).status).toBe(200);
    expect((await agir({ ref })).status).toBe(429);
    b.advance(61_000); panne = true;
    expect((await agir({ ref })).status).toBe(503);
    expect((await pc("GET", "/bureau/homelab/dns")).status).toBe(503);
  });
});

describe("le geste d'un bouton", () => {
  it.each([["start", "Démarrer"], ["Tout démarrer", "Démarrer tout"], ["shutdown", "Éteindre"], ["stop", "Forcer l'arrêt"], ["stop_all", "Arrêter tout"], ["Redémarrer le conteneur", "Redémarrer"], ["snapshot_create", "Créer un instantané"]])("%s → %s", (quoi, nom) => {
    expect(gesteDe(quoi)).toEqual({ nom });
  });
  it("un mot inconnu n'est pas deviné", () => expect(gesteDe("identify")).toBeUndefined());
});
