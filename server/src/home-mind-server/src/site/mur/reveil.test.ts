/**
 * Le réveil de l'Accueil du mur : la recherche de l'appareil (registre, entités lisibles seulement), la vue
 * (jetons, sonnerie) et la route GET /toile/accueil. Tout est inventé (aucun nom d'entité réel).
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import express, { type NextFunction, type Request, type Response } from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createEcransMurRouter, type DepsEcrans } from "./ecrans.js";
import { RecentsMur } from "./recents.js";
import { fabriqueJetons } from "./jetons-mur.js";
import { JetonsAction } from "../../pieces/actions.js";
import { trouverReveil, trouverReveils, vueReveil, heureDe } from "./reveil.js";
import { valeurBornee, lireAppelValeur } from "../../pieces/agir-valeur.js";
import type { RegistreHa } from "./maison.js";
import type { Role } from "../roles.js";

const E = (entity_id: string, state: string) => ({ entity_id, state, attributes: {} });
const IDS = ["time.matin_alarm_time", "switch.matin_enabled", "switch.matin_monday", "switch.matin_tuesday", "sensor.matin_next_alarm", "sensor.matin_state", "button.matin_snooze", "button.matin_dismiss"];
const registre = (extra: [string, string, string][] = []): RegistreHa => ({
  caches: new Set(),
  appareils: new Map([...IDS.map((i) => [i, { id: "dev_reveil", nom: "Matin" }] as const), ["light.salon", { id: "dev_lampe", nom: "Lampe" }], ...extra.map(([i, id, nom]) => [i, { id, nom }] as const)]),
});
let sonnerie = "idle";
const etats = () => [
  E("time.matin_alarm_time", "07:30:00"), E("switch.matin_enabled", "on"), E("switch.matin_monday", "on"), E("switch.matin_tuesday", "off"),
  E("sensor.matin_next_alarm", "2027-01-04T06:30:00+00:00"), E("sensor.matin_state", sonnerie), E("button.matin_snooze", "unknown"), E("button.matin_dismiss", "unknown"), E("light.salon", "on"),
];
const acteur = { porte: "mur", personne: "maison", role: "mur", appareil: "m".repeat(24) } as never;
const tout = { peutAppeler: () => true, son: false };

describe("trouverReveil", () => {
  it("trouve l'appareil qui a une entité d'heure de réveil, avec ses seules entités", () => {
    const r = trouverReveil(registre(), () => true)!;
    expect(r.nom).toBe("Matin");
    expect(r).toMatchObject({ heure: "time.matin_alarm_time", actif: "switch.matin_enabled", prochain: "sensor.matin_next_alarm", etat: "sensor.matin_state", repeter: "button.matin_snooze", arreter: "button.matin_dismiss" });
    expect(r.jours).toEqual({ monday: "switch.matin_monday", tuesday: "switch.matin_tuesday" });
    expect(JSON.stringify(r)).not.toContain("light.salon");
  });
  it("sans registre, ou sans réveil : rien ; une entité que le rôle ne lit pas est écartée (pas d'heure : pas de réveil)", () => {
    expect(trouverReveil(undefined, () => true)).toBeUndefined();
    expect(trouverReveil({ caches: new Set(), appareils: new Map([["light.salon", { id: "a", nom: "Lampe" }]]) }, () => true)).toBeUndefined();
    expect(trouverReveil(registre(), (i) => i !== "time.matin_alarm_time")).toBeUndefined();
    const r = trouverReveil(registre(), (i) => i !== "button.matin_dismiss")!;
    expect(r.arreter).toBeUndefined();
  });
  it("une entité d'un autre appareil au nom ressemblant n'est jamais prise", () => {
    const r = trouverReveil(registre([["button.autre_dismiss", "dev_autre", "Autre"]]), () => true)!;
    expect(r.arreter).toBe("button.matin_dismiss");
  });
});

describe("vueReveil", () => {
  it("l'heure, l'activation, les jours, la prochaine sonnerie et des jetons pour chaque réglage", () => {
    sonnerie = "idle";
    const jetons = new JetonsAction();
    const v = vueReveil(trouverReveil(registre(), () => true)!, etats(), fabriqueJetons(acteur, tout, jetons));
    expect(v).toMatchObject({ nom: "Matin", actif: true, heure: "07:30", prochain: "2027-01-04T06:30:00.000Z", sonne: false });
    expect(v.jours.map((j) => [j.nom, j.on])).toEqual([["lun", true], ["mar", false]]);
    expect(Object.keys(v.jeton!).sort()).toEqual(["actif", "arreter", "heure", "repeter"]);
    expect(v.jours.every((j) => typeof j.jeton === "string")).toBe(true);
  });
  it("pendant la sonnerie (ringing) ou la répétition (snoozed) : sonne", () => {
    const f = fabriqueJetons(acteur, tout, new JetonsAction());
    const r = trouverReveil(registre(), () => true)!;
    sonnerie = "ringing"; expect(vueReveil(r, etats(), f)).toMatchObject({ sonne: true, etat: "sonne" });
    sonnerie = "snoozed"; expect(vueReveil(r, etats(), f)).toMatchObject({ sonne: true, etat: "repetition" });
  });
  it("pendant la sonnerie : depuis quand elle dure, si Home Assistant le dit ; jamais en répétition ni sans date", () => {
    const f = fabriqueJetons(acteur, tout, new JetonsAction());
    const r = trouverReveil(registre(), () => true)!;
    const avec = (quand?: string) => etats().map((e) => (e.entity_id === "sensor.matin_state" ? { ...e, last_changed: quand } : e));
    sonnerie = "ringing"; expect(vueReveil(r, avec("2027-01-04T06:30:00+00:00"), f).depuis).toBe("2027-01-04T06:30:00.000Z");
    expect(vueReveil(r, avec(), f).depuis).toBeUndefined(); expect(vueReveil(r, avec("hier"), f).depuis).toBeUndefined();
    sonnerie = "snoozed"; expect(vueReveil(r, avec("2027-01-04T06:30:00+00:00"), f).depuis).toBeUndefined();
    sonnerie = "idle";
  });
  it("pendant la sonnerie, « pause » met en pause les lecteurs qui jouent et que le mur lit (aucun sinon)", () => {
    const jetons = new JetonsAction();
    const f = fabriqueJetons(acteur, tout, jetons);
    const r = trouverReveil(registre(), () => true)!;
    const avecMusique = () => [...etats(), E("media_player.salon", "playing"), E("media_player.chambre", "playing"), E("media_player.cuisine", "paused"), E("media_player.cache", "playing")];
    const lisible = (i: string) => i !== "media_player.cache";
    sonnerie = "idle";
    expect(vueReveil(r, avecMusique(), f, lisible).jeton).not.toHaveProperty("pause");
    sonnerie = "ringing";
    const v = vueReveil(r, avecMusique(), f, lisible);
    expect(v.jeton?.pause).toMatch(/^[A-Za-z0-9_-]{22}$/);
    const lu = jetons.lire(v.jeton!.pause!) as { arguments: Record<string, unknown> } | undefined;
    expect(lu?.arguments).toMatchObject({ domain: "media_player", service: "media_pause", entity_id: ["media_player.salon", "media_player.chambre"] });
    expect(vueReveil(r, etats(), f, lisible).jeton).not.toHaveProperty("pause");
    sonnerie = "snoozed";
    expect(vueReveil(r, avecMusique(), f, lisible).jeton?.pause).toBeTruthy();
  });
  it("éteint : pas de prochaine sonnerie ; un rôle sans droit n'a aucun jeton", () => {
    sonnerie = "idle";
    const r = trouverReveil(registre(), () => true)!;
    const eteint = etats().map((e) => (e.entity_id === "switch.matin_enabled" ? E(e.entity_id, "off") : e));
    const ve = vueReveil(r, eteint, fabriqueJetons(acteur, tout, new JetonsAction()));
    expect(ve.actif).toBe(false);
    expect(ve).not.toHaveProperty("prochain");
    const v = vueReveil(r, etats(), fabriqueJetons(acteur, { peutAppeler: () => false, son: false }, new JetonsAction()));
    expect(v.jeton).toBeUndefined();
    expect(v.jours.some((j) => j.jeton)).toBe(false);
  });
  it("les autres réveils : nom, heure, allumé ou non, et le jeton de leur interrupteur ; rien quand il n'y en a qu'un", () => {
    const f = fabriqueJetons(acteur, tout, new JetonsAction());
    const reg = registre([["time.repos_alarm_time", "dev_repos", "Repos"], ["switch.repos_enabled", "dev_repos", "Repos"], ["time.sans_alarm_time", "dev_sans", "Sans interrupteur"], ["time.vide_alarm_time", "dev_vide", "Vide"]]);
    const lus = [...etats(), E("time.repos_alarm_time", "09:15:00"), E("switch.repos_enabled", "off"), E("time.sans_alarm_time", "10:00:00"), E("time.vide_alarm_time", "unavailable")];
    const [un, ...autres] = trouverReveils(reg, () => true);
    expect(un.nom).toBe("Matin");
    const v = vueReveil(un, lus, f, () => true, autres);
    // « Vide » n'a pas d'heure lisible : il n'est pas montré (aucune heure inventée).
    expect(v.autres).toEqual([{ nom: "Repos", heure: "09:15", actif: false, jeton: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/) }, { nom: "Sans interrupteur", heure: "10:00", actif: false }]);
    expect(vueReveil(un, etats(), f)).not.toHaveProperty("autres");
  });
  it("le matin : avance et montée du son, seulement si le réveil les donne et qu'elles sont réglées", () => {
    const f = fabriqueJetons(acteur, tout, new JetonsAction());
    const r = trouverReveil(registre([["number.matin_pre_offset", "dev_reveil", "Matin"], ["number.matin_volume_ramp", "dev_reveil", "Matin"], ["select.matin_ringtone", "dev_reveil", "Matin"]]), () => true)!;
    const N = (id: string, state: string, unite?: string) => ({ entity_id: id, state, attributes: unite ? { unit_of_measurement: unite } : {} });
    const v = vueReveil(r, [...etats(), N("number.matin_pre_offset", "10", "min"), N("number.matin_volume_ramp", "90", "s"), E("select.matin_ringtone", "Oiseaux")], f);
    expect(v.matin).toEqual({ avance: 10, monte: 1.5, sonnerie: "Oiseaux" });
    // Zéro, illisible ou sans unité connue : rien.
    expect(vueReveil(r, [...etats(), N("number.matin_pre_offset", "0", "min"), N("number.matin_volume_ramp", "30"), E("select.matin_ringtone", "unknown")], f)).not.toHaveProperty("matin");
    expect(vueReveil(trouverReveil(registre(), () => true)!, etats(), f)).not.toHaveProperty("matin");
  });
  it("heureDe lit « 07:30:00 » et « 7:5 », refuse le reste", () => {
    expect(heureDe("07:30:00")).toBe("07:30");
    expect(heureDe("7:5")).toBe("07:05");
    expect(heureDe("24:00")).toBeUndefined();
    expect(heureDe("unknown")).toBeUndefined();
  });
});

describe("time.set_value : la valeur « HH:MM »", () => {
  it("borne l'heure et la rend « HH:MM:00 » ; refuse le reste", () => {
    const b = { genre: "heure" } as const;
    expect(valeurBornee("time", b, "07:30")).toBe("07:30:00");
    expect(valeurBornee("time", b, "23:59")).toBe("23:59:00");
    for (const v of ["24:00", "7:30", "07:60", "07:30:00", 730, "'; drop", [1, 2, 3]]) expect(valeurBornee("time", b, v)).toBeUndefined();
  });
  it("le jeton ne vaut que pour time.set_value sur une entité time.*", () => {
    const ok = { domain: "time", service: "set_value", entity_id: ["time.matin_alarm_time"], cle: "time", borne: { genre: "heure" } };
    expect(lireAppelValeur(ok)).toBeTruthy();
    expect(lireAppelValeur({ ...ok, domain: "light", service: "turn_on", entity_id: ["light.salon"] })).toBeUndefined();
    expect(lireAppelValeur({ ...ok, entity_id: ["light.salon"] })).toBeUndefined();
  });
});

describe("GET /toile/accueil : le réveil", () => {
  let server: Server, url = "", reg: RegistreHa | undefined, peut = true;
  beforeEach(async () => {
    reg = registre(); peut = true; sonnerie = "idle";
    const MUR = { name: "mur", groups: [], users: [], read: [], except: [], call: [], pages: [], dashboards: [], talk: false, device: true, wall: true } as unknown as Role;
    const d: DepsEcrans = {
      readState: (id) => (id === "binary_sensor.igor_cle" ? { state: "on" } : undefined),
      etats: async () => etats(), pieces: () => [],
      portee: async () => ({ lisible: (i: string) => i !== "sensor.matin_next_alarm", droits: { peutAppeler: () => peut, son: false } }),
      registre: () => reg,
      proprietaire: () => "alice", fuseau: () => "Europe/Paris", recents: new RecentsMur({ now: () => 0 }), rouvrir: async () => undefined, now: () => 1_800_000_000_000,
    };
    const app = express();
    app.use((req: Request, res: Response, next: NextFunction) => { (req as Request & { role?: Role }).role = MUR; res.locals.murDevice = "m".repeat(24); next(); });
    app.use(createEcransMurRouter(d));
    server = app.listen(0);
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/toile/accueil`;
  });
  afterEach(() => server.close());
  it("le réveil est dans l'accueil, sans la prochaine sonnerie que le rôle ne lit pas", async () => {
    const a = await (await fetch(url)).json() as { reveil?: { nom: string; heure: string; prochain?: string; jeton?: Record<string, string> } };
    expect(a.reveil).toMatchObject({ nom: "Matin", heure: "07:30" });
    expect(a.reveil?.prochain).toBeUndefined();
    expect(a.reveil?.jeton?.repeter).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });
  it("sans réveil au registre : pas de champ ; sonnerie sans droit d'agir : le champ est là, sans jeton", async () => {
    reg = undefined;
    expect(await (await fetch(url)).json()).not.toHaveProperty("reveil");
    reg = registre(); peut = false; sonnerie = "ringing";
    const a = await (await fetch(url)).json() as { reveil?: { sonne: boolean; jeton?: unknown } };
    expect(a.reveil?.sonne).toBe(true);
    expect(a.reveil?.jeton).toBeUndefined();
  });
});
