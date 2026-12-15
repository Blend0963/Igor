/**
 * L'appel du téléphone suivi par le site (0.90.6, la maison en kit mains-libres) : l'état reçu, sa durée, son
 * expiration sans nouvelles, qui l'écoute ; le haut-parleur des actions `appeler` et `appel_repondre` ; les 30
 * messages du mur dont l'autoradio ne reçoit que les 5 premiers. Tout est inventé.
 */
import { describe, expect, it } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { parseRoles } from "./roles.js";
import { DeviceRegistry } from "./devices.js";
import { DeviceMessages, type Outgoing } from "./device-messages.js";
import { EN_COURS_SANS_NOUVELLES_MS, PhoneBridge, SONNE_SANS_NOUVELLES_MS, type AppelTelephone } from "./phone-bridge.js";
import { ACTIONS } from "./phone-actions.js";
import { MESSAGES_AUTORADIO_MAX, MESSAGES_LISTE_MAX } from "./phone-messages.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], phone: "tout" },
  { name: "autoradio", device: true, read: ["sensor.*"], phone: "telecommande" },
] });
const T0 = 2_000_000_000_000;
const spki = () => generateKeyPairSync("ec", { namedCurve: "P-256" }).publicKey.export({ format: "der", type: "spki" }).toString("base64");

function make() {
  let t = T0;
  const now = () => t;
  const logs: string[] = [];
  const registry = new DeviceRegistry({ now, startedAt: T0 - 3_600_000, isDeviceRole: (r) => ROLES.some((x) => x.name === r && x.device) });
  const messages = new DeviceMessages({ roles: ROLES, devices: registry, now, log: (l) => logs.push(l) });
  const bridge = new PhoneBridge({ roles: ROLES, devices: registry, messages, now, log: (l) => logs.push(l) });
  const pair = (role: string, owner = "proprietaire") => {
    const claimed = registry.claim(registry.createCode(role, "Banc").code, spki(), "192.0.2.1");
    if (!claimed.ok) throw new Error("claim");
    registry.confirm(claimed.deviceId, owner);
    return claimed.deviceId;
  };
  return { registry, messages, bridge, pair, logs, advance: (ms: number) => { t += ms; } };
}

describe("l'appel suivi par le site", () => {
  it("garde l'état, sa durée depuis son début, et le dit à qui l'écoute", () => {
    const k = make();
    const tel = k.pair("telephone");
    const vus: AppelTelephone[] = [];
    k.bridge.surAppel((_d, a) => vus.push(a));
    expect(k.bridge.appelDe(tel)).toBeUndefined();
    expect(k.bridge.postPhoneState(tel, { appel: { etat: "sonne", numero: "06 00 00 00 00", nom: "Personne d'essai" } })).toBe("ok");
    expect(k.bridge.appelDe(tel)).toEqual({ etat: "sonne", numero: "06 00 00 00 00", nom: "Personne d'essai", depuis: T0 });
    k.advance(5_000);
    k.bridge.postPhoneState(tel, { appel: { etat: "sonne", nom: "Personne d'essai" } });
    expect(k.bridge.appelDe(tel)?.depuis).toBe(T0);
    k.advance(5_000);
    k.bridge.postPhoneState(tel, { appel: { etat: "en_cours", nom: "Personne d'essai" } });
    expect(k.bridge.appelDe(tel)).toEqual({ etat: "en_cours", nom: "Personne d'essai", depuis: T0 + 10_000 });
    expect(vus.map((a) => a.etat)).toEqual(["sonne", "sonne", "en_cours"]);
    // Jamais de numéro ni de nom dans le journal.
    expect(k.logs.join("\n")).not.toMatch(/06 00|Personne/);
  });

  it("un état sans bloc d'appel ne change rien ; sans nouvelles, la sonnerie et l'appel expirent", () => {
    const k = make();
    const tel = k.pair("telephone");
    k.bridge.postPhoneState(tel, { appel: { etat: "sonne" } });
    k.advance(1_000);
    k.bridge.postPhoneState(tel, { media: { lecture: false } });
    expect(k.bridge.appelDe(tel)?.etat).toBe("sonne");
    k.advance(SONNE_SANS_NOUVELLES_MS);
    expect(k.bridge.appelDe(tel)?.etat).toBe("aucun");
    k.bridge.postPhoneState(tel, { appel: { etat: "en_cours" } });
    k.advance(EN_COURS_SANS_NOUVELLES_MS - 1);
    expect(k.bridge.appelDe(tel)?.etat).toBe("en_cours");
    k.advance(1);
    expect(k.bridge.appelDe(tel)?.etat).toBe("aucun");
  });

  it("joignable seulement flux ouvert", () => {
    const k = make();
    const tel = k.pair("telephone");
    expect(k.bridge.joignable(tel)).toBe(false);
    const fermer = k.messages.subscribe(tel, () => {});
    expect(k.bridge.joignable(tel)).toBe(true);
    fermer();
    expect(k.bridge.joignable(tel)).toBe(false);
  });

  it("un appareil oublié perd son appel", () => {
    const k = make();
    const tel = k.pair("telephone");
    k.bridge.postPhoneState(tel, { appel: { etat: "sonne" } });
    k.bridge.forget(tel);
    expect(k.bridge.appelDe(tel)).toBeUndefined();
  });
});

describe("le haut-parleur (contrat de l'application)", () => {
  it("`appeler` et `appel_repondre` prennent un booléen facultatif `hautParleur`, rien d'autre", () => {
    expect(ACTIONS.appeler.arguments.safeParse({ numero: "0600000000" }).success).toBe(true);
    expect(ACTIONS.appeler.arguments.safeParse({ numero: "0600000000", hautParleur: true }).success).toBe(true);
    expect(ACTIONS.appeler.arguments.safeParse({ numero: "0600000000", hautParleur: "oui" }).success).toBe(false);
    expect(ACTIONS.appel_repondre.arguments.safeParse({}).success).toBe(true);
    expect(ACTIONS.appel_repondre.arguments.safeParse({ hautParleur: true }).success).toBe(true);
    expect(ACTIONS.appel_repondre.arguments.safeParse({ hautParleur: true, autre: 1 }).success).toBe(false);
  });

  it("part tel quel au téléphone", async () => {
    const k = make();
    const tel = k.pair("telephone");
    k.messages.postState(tel, { capacites: ["appels"] });
    const recu: Outgoing[] = [];
    k.messages.subscribe(tel, (o) => recu.push(o));
    const r = k.bridge.ask(tel, "appel_repondre", { hautParleur: true });
    const action = recu.find((o) => o.event === "action")!.data as { id: string; arguments: unknown };
    expect(action.arguments).toEqual({ hautParleur: true });
    k.bridge.answer(tel, { id: action.id, ok: true, resultat: {} });
    expect(await r).toEqual({ ok: true, resultat: {} });
  });
});

describe("30 messages pour le mur, 5 pour l'autoradio", () => {
  const ID = (i: number) => `0f8fad5b-d9cb-469f-a165-${String(i).padStart(12, "0")}`;
  const MESSAGES = { nonLus: 30, liste: Array.from({ length: MESSAGES_LISTE_MAX }, (_, i) => ({ id: ID(i), app: "Messagerie", de: "Essai", texte: "Texte " + i, a: T0 - i, repondre: true })) };

  it("le téléphone peut en envoyer 30 ; le mur les a tous, l'autoradio les 5 premiers", () => {
    expect(MESSAGES_LISTE_MAX).toBe(30);
    const k = make();
    const tel = k.pair("telephone");
    k.messages.postState(tel, { capacites: ["telecommande", "notifications"] });
    k.bridge.trigger(tel, { nom: "voiture", actif: true, at: T0 });
    const car = k.pair("autoradio");
    const recu: Outgoing[] = [];
    k.messages.subscribe(car, (o) => recu.push(o));
    expect(k.bridge.postPhoneState(tel, { messages: MESSAGES })).toBe("ok");
    expect(k.bridge.messagesDe("proprietaire")?.liste).toHaveLength(30);
    const etat = recu.find((o) => o.event === "telephone")!.data as { messages: { nonLus: number; liste: { id: string }[] } };
    expect(etat.messages.nonLus).toBe(30);
    expect(etat.messages.liste.map((m) => m.id)).toEqual(MESSAGES.liste.slice(0, MESSAGES_AUTORADIO_MAX).map((m) => m.id));
  });

  it("31 : refusé", () => {
    const k = make();
    const tel = k.pair("telephone");
    expect(k.bridge.postPhoneState(tel, { messages: { nonLus: 1, liste: [...MESSAGES.liste, MESSAGES.liste[0]] } })).toBe("bad request");
  });
});

describe("l'appel hors de la voiture (ce qu'envoie l'application, 0.90.6)", () => {
  // Hors de la voiture : l'appel seul, avec une musique vide (les null sont retirés par l'application), puis `{}` une fois.
  const HORS = (etat: string) => ({ appel: { etat, nom: "Personne d'essai" }, media: { lecture: false } });

  it("le schéma l'accepte ; `{}` finit l'appel suivi", () => {
    const k = make();
    const tel = k.pair("telephone");
    const vus: string[] = [];
    k.bridge.surAppel((_d, a) => vus.push(a.etat));
    expect(k.bridge.postPhoneState(tel, HORS("sonne"))).toBe("ok");
    k.advance(1_000);
    expect(k.bridge.postPhoneState(tel, HORS("en_cours"))).toBe("ok");
    k.advance(1_000);
    expect(k.bridge.postPhoneState(tel, {})).toBe("ok");
    expect(vus).toEqual(["sonne", "en_cours", "aucun"]);
    expect(k.bridge.appelDe(tel)?.etat).toBe("aucun");
  });

  it("un état d'appel seul ne remet pas le téléphone « dans la voiture » : ni le déclencheur, ni les messages à l'autoradio", () => {
    const k = make();
    const tel = k.pair("telephone");
    k.messages.postState(tel, { capacites: ["telecommande", "notifications", "appels"] });
    k.bridge.trigger(tel, { nom: "voiture", actif: true, at: T0 });
    const car = k.pair("autoradio");
    const recu: Outgoing[] = [];
    k.messages.subscribe(car, (o) => recu.push(o));
    // Le téléphone s'est tu plus de 10 min (sorti sans pouvoir le dire) : « hors de la voiture ».
    k.advance(11 * 60_000);
    expect(k.bridge.triggers(tel).voiture?.actif).toBe(false);
    expect(k.bridge.postPhoneState(tel, HORS("sonne"))).toBe("ok");
    expect(k.bridge.triggers(tel).voiture?.actif).toBe(false);
    k.advance(1_000);
    expect(k.bridge.postPhoneState(tel, { ...HORS("sonne"), messages: { nonLus: 0, liste: [] } })).toBe("ok");
    // Un état avec des messages, lui, est une nouvelle de la voiture (le comportement d'avant).
    expect(k.bridge.triggers(tel).voiture?.actif).toBe(true);
  });

  it("téléphone sorti (déclencheur éteint) : l'autoradio ne reçoit jamais ses messages", () => {
    const k = make();
    const tel = k.pair("telephone");
    k.messages.postState(tel, { capacites: ["telecommande", "notifications"] });
    k.bridge.trigger(tel, { nom: "voiture", actif: false, at: T0 });
    const car = k.pair("autoradio");
    const recu: Outgoing[] = [];
    k.messages.subscribe(car, (o) => recu.push(o));
    k.bridge.postPhoneState(tel, { ...HORS("sonne"), messages: { nonLus: 1, liste: [{ id: "0f8fad5b-d9cb-469f-a165-70867728950e", app: "SMS", de: "Essai", texte: "x", a: T0, repondre: false }] } });
    const etat = recu.find((o) => o.event === "telephone")!.data as Record<string, unknown>;
    expect(etat.messages).toBeUndefined();
    expect(k.bridge.triggers(tel).voiture?.actif).toBe(false);
  });
});
