/* eslint-disable @typescript-eslint/no-explicit-any */
// Le croquis 237 en données : machines, serveurs, stockage, routeur, sorties, réseaux, AdGuard et courbes. Tout est inventé.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bench, type Bench } from "../app-test-kit.js";
import { creerMachines } from "../mur/machines.js";
import { parseRoles } from "../roles.js";
import { courbeDe, debitDuCompteur } from "./courbes.js";
import { debitsHa, versMbits } from "./interfaces.js";

const T0 = 2_000_000_000_000, MIN = 60_000;
const TOUT = { read: ["*"], call: [{ services: ["*"], entities: ["*"], bare: true }] };
const ROLES = { roles: [
  { name: "pc", device: true, bureau: true, admin: true },
  { name: "pc_borne", device: true, bureau: true, admin: true, except: ["sensor.opn_cpu", "sensor.vm_a_cpu", "sensor.opn_interface_wan_inbytes", "sensor.vm_a_in"] },
  { name: "tel", device: true, admin: true, phone: "tout", ...TOUT },
] };

describe("les mesures de la page Homelab", () => {
  let b: Bench, pc: Awaited<ReturnType<Bench["device"]>>, etats: any[], entites: any[], appareils: any[], carte: any, services: any, histoire: any, stats: any, demandes: any[], appels: any[], temps: number, muet: boolean;
  const json = async (r: Response) => ({ status: r.status, body: await r.json() as any });
  /** Une entité et son état. */
  const poser = (id: string, plateforme: string, appareil: string, etat: string, x: { cle?: string; nom?: string; unite?: string; attrs?: object } = {}) => {
    entites.push({ entity_id: id, platform: plateforme, device_id: appareil, ...(x.cle ? { translation_key: x.cle } : {}), ...(x.nom ? { original_name: x.nom } : {}) });
    etats.push({ entity_id: id, state: etat, attributes: { ...(x.unite ? { unit_of_measurement: x.unite } : {}), ...x.attrs } });
  };
  const oter = (r: RegExp) => { entites = entites.filter((e) => !r.test(e.entity_id)); etats = etats.filter((e) => !r.test(e.entity_id)); };
  const opn = (id: string, nom: string, etat: string, unite?: string, attrs?: object) => poser(id, "opnsense", "op", etat, { nom, unite, attrs });
  beforeEach(async () => {
    etats = []; entites = []; appareils = []; demandes = []; appels = []; histoire = {}; stats = {}; temps = T0; muet = false;
    services = { opnsense: { restart_service: {} } };
    carte = {
      error: "", notes: [], edges: [], rules: [], rules_total: 0, blocked: [], states_total: 2155,
      nodes: [{ id: "router", kind: "router", name: "OPNsense" }, { id: "192.0.2.5", kind: "device", ip: "192.0.2.5", mac: "02:00:00:00:00:05", name: "Ordinateur", vlan: "Maison" }],
      vlans: [{ name: "Maison", gateway: "192.0.2.1" }, { name: "Invités", gateway: "192.0.2.65" }],
      traffic: [{ key: "wan", name: "WAN", in: 39, out: 8.9 }, { key: "opt1", name: "Maison", in: 1, out: 11 }, { key: "opt5", name: "LTE", in: 0, out: 0 }],
      gateways: [{ name: "WAN_DHCP", key: "wan", genre: "internet", etat: "ok", active: true, delai: 8.1, perte: 0 }, { name: "LTE_DHCP", key: "opt5", genre: "mobile", etat: "ok", active: false }],
    };
    appareils.push({ id: "n1", name: "serveur-1" }, { id: "vma", name: "vm-a", via_device_id: "n1" }, { id: "vmb", name: "vm-b", via_device_id: "n1" }, { id: "cta", name: "ct-dns", via_device_id: "n1" }, { id: "s1", name: "Storage (local)", via_device_id: "n1" }, { id: "s2", name: "Storage (disque)", via_device_id: "n1" }, { id: "dk", name: "vm-a" }, { id: "c1", name: "appli", via_device_id: "dk" }, { id: "op", name: "OPNsense" }, { id: "ag", name: "AdGuard" });
    const P = "proxmoxve";
    // L'intégration officielle.
    poser("sensor.serveur_1_cpu", P, "n1", "34.24", { cle: "node_cpu", unite: "%" }); poser("sensor.serveur_1_mem", P, "n1", "61", { cle: "node_memory_percentage", unite: "%" }); poser("sensor.serveur_1_max", P, "n1", "32", { cle: "node_max_memory", unite: "GiB" });
    poser("sensor.serveur_1_disk", P, "n1", "22", { cle: "node_disk", unite: "GiB" }); poser("sensor.serveur_1_maxdisk", P, "n1", "100", { cle: "node_max_disk", unite: "GiB" }); poser("sensor.serveur_1_uptime", P, "n1", "2033-04-01T00:00:00+00:00", { attrs: { device_class: "uptime" } });
    poser("sensor.serveur_1_last", P, "n1", "2033-05-18T03:12:00Z", { cle: "node_backup_last_backup" }); poser("sensor.serveur_1_duree", P, "n1", "18", { cle: "node_backup_duration", unite: "min" });
    poser("sensor.vm_a_cpu", P, "vma", "34", { cle: "vm_cpu", unite: "%" }); poser("sensor.vm_a_max", P, "vma", "12", { cle: "vm_max_memory", unite: "GiB" }); poser("sensor.vm_a_in", P, "vma", "1.5", { cle: "vm_netin", unite: "GB" }); poser("sensor.vm_a_out", P, "vma", "1", { cle: "vm_netout", unite: "MB" });
    poser("sensor.vm_b_cpu", P, "vmb", "0", { cle: "vm_cpu", unite: "%" }); poser("binary_sensor.vm_b_status", P, "vmb", "off", { cle: "status" }); poser("sensor.vm_b_last_boot", P, "vmb", "2033-05-01T00:00:00Z");
    // La version de HACS : ses clés, ou la fin de ses identifiants en français.
    poser("sensor.lxc_ct_dns_cpu_utilise", "proxmoxve_custom", "cta", "2"); poser("sensor.lxc_ct_dns_etat", "proxmoxve_custom", "cta", "running", { cle: "container_status" });
    poser("sensor.lxc_ct_dns_memoire_libre", "proxmoxve_custom", "cta", "0.3", { unite: "GB" }); poser("sensor.lxc_ct_dns_memoire_utilisee", "proxmoxve_custom", "cta", "0.2", { unite: "GB" }); poser("sensor.lxc_ct_dns_ip_address", "proxmoxve_custom", "cta", "192.0.2.53", { cle: "ip_address" }); poser("sensor.lxc_ct_dns_dernier_demarrage", "proxmoxve_custom", "cta", "2033-05-01T00:00:00Z");
    for (const [d, u, t] of [["s1", "412", "1000"], ["s2", "324", "800"]]) { poser(`sensor.${d}_u`, P, d, u, { cle: "storage_used", unite: "GB" }); poser(`sensor.${d}_t`, P, d, t, { cle: "storage_total", unite: "GB" }); }
    poser("sensor.dk_containers_running", "portainer", "dk", "1", { cle: "containers_running" }); poser("sensor.dk_os", "portainer", "dk", "linux", { cle: "operating_system" }); poser("sensor.dk_osv", "portainer", "dk", "13", { cle: "operating_system_version" });
    poser("sensor.c1_state", "portainer", "c1", "running", { cle: "container_state" }); poser("sensor.c1_cpu", "portainer", "c1", "1", { cle: "cpu_usage_total", unite: "%" }); poser("sensor.c1_started", "portainer", "c1", "2033-05-02T00:00:00Z", { cle: "container_started_at" });
    opn("sensor.opn_cpu", "CPU Usage", "18", "%"); opn("sensor.opn_mem", "Memory Used Percentage", "38", "%"); opn("sensor.opn_boot", "System Boottime", "2033-04-25T00:00:00+00:00"); opn("sensor.opn_temp", "Temp Zone 0", "52.04", "°C", { device_class: "temperature" }); opn("sensor.opn_smart", "SMART ada0 Temperature", "70", "°C", { device_class: "temperature" });
    opn("update.opn_firmware", "Firmware Updates Available", "on", undefined, { installed_version: "26.7.8" }); opn("binary_sensor.opn_avis", "Pending Notices Present", "on", undefined, { pending_notices: [{}, {}] });
    opn("switch.opn_unbound", "Service Unbound status", "on", undefined, { service_id: "unbound", service_name: "unbound" }); opn("switch.opn_dhcp", "Service Kea status", "off", undefined, { service_id: "kea" }); opn("switch.regle_1", "Firewall: Invités: IGOR couper INVITES", "on");
    opn("sensor.opn_gw_delay", "Gateway LTE_DHCP delay", "41.2", "ms"); opn("sensor.opn_gw_loss", "Gateway LTE_DHCP loss", "0", "%");
    opn("sensor.opn_interface_wan_in", "Interface WAN Traffic In Rate", "39", "Mbit/s", { interface: "wan" }); opn("sensor.opn_interface_wan_out", "Interface WAN Traffic Out Rate", "1000", "kB/s", { interface: "wan" });
    const A = (id: string, cle: string, v: string) => poser(id, "adguard", "ag", v, { cle });
    A("sensor.ag_q", "dns_queries", "40000"); A("sensor.ag_b", "dns_queries_blocked", "10120"); A("sensor.ag_p", "dns_queries_blocked_ratio", "25.3"); A("switch.ag_protection", "protection", "on");
    const ha: any = { states: async () => etats, call: async (d: string, s: string, ids: string[], data: any) => { if (s === "net_map") return carte; appels.push([`${d}.${s}`, ids, data]); return []; } };
    const ask = async (m: readonly any[]) => m.map((x) => {
      if (x.type === "config/entity_registry/list") return entites;
      if (x.type === "config/device_registry/list") return appareils;
      if (x.type === "get_services") return services;
      demandes.push(x);
      return muet ? undefined : x.type === "history/history_during_period" ? histoire : x.type === "recorder/statistics_during_period" ? stats : undefined;
    });
    const machines = creerMachines({ ha, ask, etats: async () => etats, now: () => temps } as any);
    b = await bench(parseRoles(ROLES), { ha, ask, machines: () => machines, proprietaire: () => "alice", homelab: {} } as any);
    pc = await b.device("pc", "PC", "alice");
  });
  afterEach(() => b.close());
  const vue = async (d = pc, base = "/bureau") => { temps += 70_000; b.advance(70_000); return (await json(await d("GET", `${base}/homelab`))).body; };
  const par = (v: any, nom: string) => v.elements.find((x: any) => x.nom === nom);

  it("chaque machine : adresse, système, mémoire totale, heure de démarrage", async () => {
    const v = await vue();
    expect(par(v, "vm-a")).toMatchObject({ systeme: "Linux 13", memoireTotale: 12 * 1024 ** 3 });
    // Sans capteur de la mémoire totale, libre et utilisée la donnent exactement.
    expect(par(v, "ct-dns")).toMatchObject({ adresse: "192.0.2.53", memoireTotale: 5e8, depuis: Date.parse("2033-05-01T00:00:00Z") });
    expect(par(v, "appli").depuis).toBe(Date.parse("2033-05-02T00:00:00Z"));
    // Arrêtée : pas de durée de marche ; inconnue : pas de champ.
    expect(par(v, "vm-b")).not.toHaveProperty("depuis"); expect(par(v, "vm-b")).not.toHaveProperty("memoireTotale"); expect(par(v, "vm-a")).not.toHaveProperty("debit");
    expect(JSON.stringify(v)).not.toMatch(/(sensor|switch|update|button)\.[a-z]/);
  });

  it("les serveurs, le stockage et la durée de la sauvegarde", async () => {
    const v = await vue(), id = par(v, "serveur-1").id;
    expect(v.serveurs).toEqual([{ id, nom: "serveur-1", cpu: 34.2, memoire: 61, memoireTotale: 32 * 1024 ** 3, disque: 22, depuis: Date.parse("2033-04-01T00:00:00Z") }]);
    expect(v.stockage).toEqual({ utilise: 736e9, total: 1800e9, parts: [{ genre: "autre", octets: 412e9, nom: "local" }, { genre: "autre", octets: 324e9, nom: "disque" }] });
    expect(v.proxmox[0].sauvegarde).toEqual({ quand: Date.parse("2033-05-18T03:12:00Z"), ok: null, duree: 18 * MIN });
    // Un stockage partagé, vu deux fois, ne compte qu'une fois.
    appareils.push({ id: "s3", name: "Storage (disque)" }); poser("sensor.s3_u", "proxmoxve", "s3", "324", { cle: "storage_used", unite: "GB" }); poser("sensor.s3_t", "proxmoxve", "s3", "800", { cle: "storage_total", unite: "GB" });
    for (const d of ["s2", "s3"]) poser(`binary_sensor.${d}_storage_shared`, "proxmoxve", d, "on", { cle: "storage_shared" });
    expect((await vue()).stockage.total).toBe(1800e9);
  });

  it("le routeur : version, démarrage, température sans celle des disques, avis et services", async () => {
    const v = await vue();
    expect(v.routeur).toEqual({
      nom: "OPNsense", version: "26.7.8", depuis: Date.parse("2033-04-25T00:00:00Z"), temperature: 52, cpu: 18, memoire: 38, connexions: 2155, avis: 2, debit: { recu: 39, envoye: 8.9 },
      services: [{ nom: "Kea", marche: false }, { nom: "Unbound", marche: true, ref: expect.stringMatching(/^c_[0-9a-f]{12}$/) }],
    });
    opn("sensor.opn_pf", "pf State Table Used", "1912"); expect((await vue()).routeur.connexions).toBe(1912);
    // Rien ne parle du routeur : null, pas un routeur vide.
    oter(/opn|regle/); carte = { error: "no opnsense" };
    expect(await vue()).toMatchObject({ routeur: null, passerelles: [] });
  });

  it("relancer un service : sa question, l'action de l'intégration, et rien si Home Assistant ne l'a pas", async () => {
    const v = await vue(), ref = v.routeur.services[1].ref, post = async (c: object, d = pc) => json(await d("POST", "/bureau/homelab/action", c));
    expect((await post({ ref, sens: "on" })).status).toBe(400);
    const q = await post({ ref });
    expect(q).toMatchObject({ status: 409, body: { question: "Relancer le service « Unbound » du routeur ? Il s'arrêtera un instant." } });
    expect(appels).toEqual([]);
    expect((await post({ ref, confirme: q.body.confirme })).body).toEqual({ ok: true });
    expect(appels).toEqual([["opnsense.restart_service", [], { service_id: "unbound", entity_id: "switch.opn_unbound" }]]);
    services = {}; temps += 11 * MIN; b.advance(11 * MIN);
    expect((await vue()).routeur.services[1]).toEqual({ nom: "Unbound", marche: true });
    expect((await post({ ref })).status).toBe(404);
  });

  it("les sorties : état, délai, perte, débit et secours ; les mêmes identifiants sans net_map", async () => {
    const v = await vue();
    expect(v.passerelles).toEqual([
      { id: expect.stringMatching(/^g_/), nom: "Fibre", genre: "fibre", etat: "on", delai: 8.1, perte: 0, debit: { recu: 39, envoye: 8.9 } },
      { id: expect.stringMatching(/^g_/), nom: "4G", genre: "mobile", etat: "on", delai: 41.2, perte: 0, debit: { recu: 0, envoye: 0 }, secours: true },
    ]);
    carte = { error: "states: refused" }; opn("sensor.opn_gw_wan", "OPNsense Gateway WAN_DHCP status", "online"); opn("sensor.opn_gw_lte", "Gateway LTE_DHCP status", "down");
    const w = (await vue()).passerelles, de = (g: string) => w.find((p: any) => p.genre === g);
    expect(de("fibre")).toEqual({ id: v.passerelles[0].id, nom: "Fibre", genre: "fibre", etat: "on", debit: { recu: 39, envoye: 8 } });
    expect(de("mobile")).toEqual({ id: v.passerelles[1].id, nom: "4G", genre: "mobile", etat: "off", delai: 41.2, perte: 0 });
  });

  it("chaque réseau : son débit vu de ses appareils, ses appareils, sa coupure ; AdGuard", async () => {
    const v = await vue(), z = (n: string) => v.zones.find((x: any) => x.nom === n);
    expect(z("Maison")).toMatchObject({ appareils: 1, debit: { recu: 11, envoye: 1 } }); expect(z("Maison")).not.toHaveProperty("coupe");
    expect(z("Invités")).toMatchObject({ appareils: 0, coupe: true, ref: v.coupures[0].action.ref }); expect(z("Invités")).not.toHaveProperty("debit");
    expect(v.adguard).toEqual({ requetes: 40000, bloquees: 10120, part: 25.3, protection: true });
    oter(/\.ag_/); expect((await vue()).adguard).toBeNull();
  });

  const ligne = (t: number, s: unknown) => ({ s: String(s), lu: t / 1000 });
  it("le débit d'une machine vient de deux relevés datés de ses compteurs", async () => {
    const f = T0 + 70_000;
    histoire = { "sensor.vm_a_in": [ligne(f - 5 * MIN, 1), ligne(f - 3 * MIN, 1.1), ligne(f - 2 * MIN, 1.25), ligne(f - MIN, 1.4)], "sensor.vm_a_out": [ligne(f - 5 * MIN, 0), ligne(f - 3 * MIN, 1), ligne(f - MIN, 16)] };
    expect(par(await vue(), "vm-a").debit).toEqual({ recu: 20, envoye: 1 });
    expect(demandes.find((x) => x.entity_ids?.includes("sensor.vm_a_in"))).toMatchObject({ minimal_response: true, no_attributes: true, start_time: new Date(f - 5 * MIN).toISOString() });
    // Un compteur que le rôle ne lit pas n'est même pas demandé.
    demandes = [];
    expect(par(await vue(await b.device("pc_borne", "PC 2", "alice")), "vm-a")).not.toHaveProperty("debit");
    expect(JSON.stringify(demandes)).not.toContain("vm_a_in");
  });

  it("un historique muet n'empêche pas la page", async () => {
    muet = true;
    expect(par(await vue(), "vm-a")).toMatchObject({ etat: "on" });
    expect((await pc("GET", "/bureau/homelab/courbes")).status).toBe(503);
  });

  it("le mois : vnStat d'abord, sinon les compteurs des interfaces, avec la date où ils commencent", async () => {
    expect((await vue()).routeur).not.toHaveProperty("mois");
    const tot = (n: string, v: string) => { opn(`sensor.opn_${n.toLowerCase()}_ti`, `Interface ${n} Traffic In Total`, v, "GB"); opn(`sensor.opn_${n.toLowerCase()}_to`, `Interface ${n} Traffic Out Total`, v, "GB"); };
    tot("WAN", "1"); expect((await vue()).routeur).not.toHaveProperty("mois");
    tot("LTE", "1");
    stats = Object.fromEntries(["WAN", "LTE"].flatMap((n) => [[`sensor.opn_${n.toLowerCase()}_ti`, 10], [`sensor.opn_${n.toLowerCase()}_to`, 3]].map(([id, x]) => [id, [{ start: T0 - 3 * 3600_000, change: x }, { start: T0 - 2 * 3600_000, change: x }]])));
    expect((await vue()).routeur.mois).toEqual({ recu: 40, envoye: 12, depuis: T0 - 3 * 3600_000 });
    expect(demandes.at(-1)).toMatchObject({ types: ["change"], units: { information: "B" } });
    for (const n of ["WAN", "LTE"]) opn(`sensor.opn_vn_${n.toLowerCase()}`, `vnStat: ${n}: This Month`, "5", "GiB", { rx_bytes: 600e9, tx_bytes: 107e9 });
    expect((await vue()).routeur.mois).toEqual({ recu: 1200e9, envoye: 214e9 });
  });

  it("les courbes : processeur et sorties, une heure, une minute en mémoire, au PC et au téléphone", async () => {
    const f = T0 + 70_000;
    histoire = { "sensor.vm_a_in": [ligne(f - 3 * MIN, 1), ligne(f - MIN, 1.375)], "sensor.vm_a_out": [ligne(f - 3 * MIN, 1), ligne(f - MIN, 16)], "sensor.vm_a_cpu": [ligne(f - 60 * MIN, 10), ligne(f - 30 * MIN, "unavailable"), ligne(f - 10 * MIN, 50)], "sensor.opn_gw_delay": [ligne(f - 60 * MIN, 40)], "sensor.opn_interface_wan_in": [ligne(f - 60 * MIN, 30)], "sensor.opn_interface_wan_out": [ligne(f - 60 * MIN, 1000)] };
    for (const n of ["WAN", "LTE"]) opn(`sensor.opn_vn_${n.toLowerCase()}`, `vnStat: ${n}: This Month`, "5", "GiB", { rx_bytes: 600e9, tx_bytes: 107e9 });
    const v = await vue(), id = par(v, "vm-a").id;
    expect(par(v, "vm-a").debit).toEqual({ recu: 25, envoye: 1 });
    demandes = [];
    const { body } = await json(await pc("GET", "/bureau/homelab/courbes"));
    expect(Object.keys(body.courbes)).toEqual([id]);
    const c = body.courbes[id];
    expect(c[0]).toMatchObject({ v: 10 }); expect(c.at(-1)).toEqual({ t: f, v: 50 }); expect(c.length).toBeLessThan(26);
    // Rien entre le début de la panne et sa fin.
    expect(c.some((p: any) => p.t > f - 26 * MIN && p.t < f - 11 * MIN)).toBe(false);
    expect(body.passerelles[v.passerelles[1].id].delai.at(-1).v).toBe(40);
    expect(body.passerelles[v.passerelles[0].id].debit.at(-1).v).toBe(38);
    expect(JSON.stringify(body)).not.toMatch(/sensor/);
    const tel = await b.device("tel", "Téléphone", "alice");
    expect((await json(await tel("GET", "/homelab/courbes"))).body).toEqual(body);
    expect(demandes).toHaveLength(1);
    // Hors des droits : ni demandée, ni rendue, même quand un autre appareil vient de la lire.
    const borne = (await json(await (await b.device("pc_borne", "PC 2", "alice"))("GET", "/bureau/homelab/courbes"))).body;
    expect(borne.courbes).toEqual({}); expect(demandes.at(-1).entity_ids).not.toContain("sensor.vm_a_cpu");
    expect((await tel("GET", "/bureau/homelab/courbes")).status).toBe(403);
  });

  it("les calculs purs", () => {
    const m = 60_000;
    expect(debitDuCompteur([[0, 5]], 0, 5 * m, 1e6)).toBe(0);
    expect(debitDuCompteur([[0, 5], [m, 6]], 0, 5 * m, 1e6)).toBeUndefined();
    // Remise à zéro : on repart du premier relevé d'après.
    expect(debitDuCompteur([[0, 90], [m, 100], [2 * m, 0], [3 * m, 7.5]], 0, 4 * m, 1e6)).toBe(1);
    expect(debitDuCompteur([[0, 1], [m, 2], [2 * m, null]], 0, 3 * m, 1e6)).toBeUndefined();
    // Muet bien plus longtemps que d'habitude : le compteur ne bouge plus.
    expect(debitDuCompteur([[0, 0], [m, 0], [2 * m, 7.5]], 0, 5 * m, 1e6)).toBe(0.25);
    expect(courbeDe([[0, 10], [m, 30]], 0, 4 * m)).toEqual([{ t: 2 * m, v: 20 }, { t: 4 * m, v: 30 }]);
    expect(courbeDe([], 0, 4 * m)).toEqual([]);
    expect([versMbits("kB/s"), versMbits("Mbit/s"), versMbits("MiB/s"), versMbits("W"), versMbits(undefined)]).toEqual([0.008, 1, 8.388608, undefined, undefined]);
    const e = (id: string, nom: string | undefined, state: string) => ({ e: { id, nom, plateforme: "opnsense", appareil: "x", discrete: false }, st: { state, attributes: { unit_of_measurement: "Mbit/s" } } });
    // Le nom d'aujourd'hui l'emporte sur l'identifiant d'hier ; un seul sens ne suffit pas.
    expect(debitsHa([e("sensor.o_interface_4g_inbytes_kilobytes_per_second", "Interface LTE Traffic In Rate", "1"), e("sensor.o_interface_4g_outbytes_kilobytes_per_second", "Interface LTE Traffic Out Rate", "2"), e("sensor.o_interface_wan_inbytes_kilobytes_per_second", undefined, "3")])).toEqual([{ key: "lte", name: "LTE", in: 1, out: 2, entites: { in: expect.any(String), out: expect.any(String) } }]);
  });
});
