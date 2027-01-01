import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { parseRoles } from "./roles.js";
import { DeviceRegistry } from "./devices.js";
import { DeviceMessages, parseOrder, type Outgoing } from "./device-messages.js";
import { PHONE_ABORD_MS, PhoneBridge, type PhoneAccess } from "./phone-bridge.js";
import { ACTIONS, REMOTE_ACTIONS } from "./phone-actions.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], sendPosition: true, phone: "tout" },
  { name: "autoradio", device: true, read: ["sensor.*"], positions: ["telephone"], phone: "telecommande" },
  { name: "tablette", device: true, views: ["commandes"] },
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
  const pair = (role: string, name = "Banc") => {
    const claimed = registry.claim(registry.createCode(role, name).code, spki(), "192.0.2.1");
    if (!claimed.ok) throw new Error("claim");
    registry.confirm(claimed.deviceId, "proprietaire");
    return claimed.deviceId;
  };
  /** A stream opened by the device: what it is sent. */
  const open = (id: string) => {
    const got: Outgoing[] = [];
    const stop = messages.subscribe(id, (o) => got.push(o));
    return { got, stop };
  };
  return { registry, messages, bridge, pair, open, logs, advance: (ms: number) => { t += ms; }, now };
}

describe("the closed list of actions", () => {
  it("names the contract's actions and the head unit's short list", () => {
    expect(Object.keys(ACTIONS).sort()).toEqual([
      "agenda_creer", "agenda_lire", "appel_en_cours", "appel_raccrocher", "appel_repondre", "appeler", "appels_journal", "application_ouvrir",
      "contacts_chercher", "etat", "lampe", "medias", "medias_etat", "message_lu", "message_repondre", "minuteur", "notification_repondre", "notifications_lire", "notifications_vider",
      "position", "reveil_prochain", "reveil_regler", "sms_envoyer", "sms_lire", "son_regler", "trajet_aller", "trajet_arreter", "trajet_carte", "trajet_choisir", "trajet_contourner", "trajet_etape", "trajet_etapes", "trajet_ouvrir",
    ]);
    expect([...REMOTE_ACTIONS].sort()).toEqual([
      "appel_en_cours", "appel_raccrocher", "appel_repondre", "appeler", "appels_journal", "contacts_chercher", "medias", "medias_etat",
      "message_lu", "message_repondre", "trajet_aller", "trajet_arreter", "trajet_carte", "trajet_choisir", "trajet_contourner", "trajet_etape", "trajet_etapes", "trajet_ouvrir",
    ]);
  });
  it("checks the arguments strictly", () => {
    expect(ACTIONS.sms_envoyer.arguments.safeParse({ numero: "+33 6 12 34 56 78", texte: "Bonjour" }).success).toBe(true);
    expect(ACTIONS.sms_envoyer.arguments.safeParse({ numero: "+33612345678", texte: "x".repeat(481) }).success).toBe(false);
    expect(ACTIONS.appeler.arguments.safeParse({ numero: "*#06#" }).success).toBe(false);
    expect(ACTIONS.appeler.arguments.safeParse({ numero: "0612345678", en_plus: 1 }).success).toBe(false);
    expect(ACTIONS.minuteur.arguments.safeParse({ secondes: 0 }).success).toBe(false);
    expect(ACTIONS.agenda_lire.arguments.safeParse({ debut: T0, fin: T0 + 32 * 86_400_000 }).success).toBe(false);
    expect(ACTIONS.agenda_lire.arguments.safeParse({ debut: T0, fin: T0 + 86_400_000 }).success).toBe(true);
    expect(ACTIONS.reveil_regler.arguments.safeParse({ heure: 7, minute: 30, jours: [1, 2, 8] }).success).toBe(false);
  });
});

describe("asking the phone, answering once", () => {
  let k: ReturnType<typeof make>;
  beforeEach(() => { k = make(); });
  afterEach(() => { vi.useRealTimers(); });

  it("is a PhoneAccess", () => {
    const access: PhoneAccess = k.bridge;
    expect(typeof access.ask).toBe("function");
  });
  it("a device without an open stream is « hors_ligne », at once", async () => {
    const phone = k.pair("telephone");
    expect(await k.bridge.ask(phone, "etat", {})).toEqual({ ok: false, erreur: "hors_ligne" });
  });
  it("an unknown action or bad arguments are « invalide », sent nowhere", async () => {
    const phone = k.pair("telephone");
    const s = k.open(phone);
    expect(await k.bridge.ask(phone, "formater", {})).toMatchObject({ ok: false, erreur: "invalide" });
    expect(await k.bridge.ask(phone, "etat", { en_plus: true })).toMatchObject({ ok: false, erreur: "invalide" });
    expect(s.got).toEqual([]);
  });
  it("a capability not announced is refused before anything is sent", async () => {
    const phone = k.pair("telephone");
    const s = k.open(phone);
    k.messages.postState(phone, { capacites: ["sms"] });
    expect(await k.bridge.ask(phone, "appeler", { numero: "0612345678" })).toMatchObject({ ok: false, erreur: "refuse" });
    expect(s.got).toEqual([]);
  });
  it("a device that is not a phone of Igor is refused", async () => {
    const car = k.pair("autoradio");
    k.open(car);
    expect(await k.bridge.ask(car, "etat", {})).toMatchObject({ ok: false, erreur: "refuse" });
  });
  it("sends an « action » living 20 s, and the phone's answer comes back", async () => {
    const phone = k.pair("telephone");
    const s = k.open(phone);
    k.messages.postState(phone, { capacites: ["contacts"] });
    const asked = k.bridge.ask(phone, "contacts_chercher", { requete: "Paul" });
    expect(s.got).toHaveLength(1);
    const { event, data } = s.got[0];
    expect(event).toBe("action");
    expect(data).toMatchObject({ nom: "contacts_chercher", arguments: { requete: "Paul" }, at: T0, expire: T0 + 20_000 });
    expect(String(data.id)).toMatch(/^[0-9a-f-]{36}$/);
    const resultat = { contacts: [{ nom: "Paul", numeros: [{ numero: "+33612345678", type: "mobile" }] }] };
    expect(k.bridge.answer(phone, { id: data.id, ok: true, resultat })).toBe("ok");
    expect(await asked).toEqual({ ok: true, resultat });
  });
  it("the answer of another device is refused; the right one still counts", async () => {
    const phone = k.pair("telephone");
    const other = k.pair("telephone", "Autre");
    const s = k.open(phone);
    const asked = k.bridge.ask(phone, "etat", {});
    const id = s.got[0].data.id;
    expect(k.bridge.answer(other, { id, ok: true, resultat: { capacites: [] } })).toBe("inconnu");
    expect(k.bridge.answer(phone, { id, ok: true, resultat: { capacites: [] } })).toBe("ok");
    expect(await asked).toEqual({ ok: true, resultat: { capacites: [] } });
  });
  it("a second answer is refused", async () => {
    const phone = k.pair("telephone");
    const s = k.open(phone);
    const asked = k.bridge.ask(phone, "etat", {});
    const id = s.got[0].data.id;
    expect(k.bridge.answer(phone, { id, ok: false, erreur: "echec" })).toBe("ok");
    expect(k.bridge.answer(phone, { id, ok: true, resultat: { capacites: [] } })).toBe("inconnu");
    expect(await asked).toEqual({ ok: false, erreur: "echec" });
  });
  it("waits 15 s, then « delai »; a late answer is unknown", async () => {
    vi.useFakeTimers();
    const phone = k.pair("telephone");
    const s = k.open(phone);
    let done: unknown;
    void k.bridge.ask(phone, "etat", {}).then((a) => { done = a; });
    await vi.advanceTimersByTimeAsync(14_900);
    expect(done).toBeUndefined();
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toEqual({ ok: false, erreur: "delai" });
    expect(k.bridge.answer(phone, { id: s.got[0].data.id, ok: true, resultat: { capacites: [] } })).toBe("inconnu");
  });
  it("a result of the wrong shape is « echec »", async () => {
    const phone = k.pair("telephone");
    const s = k.open(phone);
    k.messages.postState(phone, { capacites: ["medias"] });
    const asked = k.bridge.ask(phone, "medias_etat", {});
    expect(k.bridge.answer(phone, { id: s.got[0].data.id, ok: true, resultat: { lecture: "oui" } })).toBe("bad request");
    expect(await asked).toMatchObject({ ok: false, erreur: "echec" });
  });
  it("an error code outside the list is « echec »; a known one is passed on with its short text", async () => {
    const phone = k.pair("telephone");
    const s = k.open(phone);
    k.messages.postState(phone, { capacites: ["sms"] });
    const a = k.bridge.ask(phone, "sms_lire", {});
    k.bridge.answer(phone, { id: s.got[0].data.id, ok: false, erreur: "boum" });
    expect(await a).toMatchObject({ ok: false, erreur: "echec" });
    const b = k.bridge.ask(phone, "sms_envoyer", { numero: "0612345678", texte: "Salut" });
    k.bridge.answer(phone, { id: s.got[1].data.id, ok: false, erreur: "limite", message: "10 SMS par heure\u0000" });
    expect(await b).toEqual({ ok: false, erreur: "limite", message: "10 SMS par heure" });
  });
  it("nulls the phone sends for absent fields are dropped", async () => {
    const phone = k.pair("telephone");
    const s = k.open(phone);
    k.messages.postState(phone, { capacites: ["medias"] });
    const asked = k.bridge.ask(phone, "medias_etat", {});
    k.bridge.answer(phone, { id: s.got[0].data.id, ok: true, resultat: { application: null, titre: "Titre", lecture: true } });
    expect(await asked).toEqual({ ok: true, resultat: { titre: "Titre", lecture: true } });
  });
  it("a malformed answer is refused and leaves the question waiting", async () => {
    const phone = k.pair("telephone");
    const s = k.open(phone);
    const asked = k.bridge.ask(phone, "etat", {});
    expect(k.bridge.answer(phone, { ok: true })).toBe("bad request");
    expect(k.bridge.answer(phone, "texte")).toBe("bad request");
    k.bridge.answer(phone, { id: s.got[0].data.id, ok: true, resultat: { capacites: ["sms"], batterie: 80 } });
    expect(await asked).toEqual({ ok: true, resultat: { capacites: ["sms"], batterie: 80 } });
  });
  it("the journal names the action, never its arguments", async () => {
    const phone = k.pair("telephone");
    const s = k.open(phone);
    k.messages.postState(phone, { capacites: ["sms"] });
    const asked = k.bridge.ask(phone, "sms_envoyer", { numero: "0612345678", texte: "Mot secret" });
    k.bridge.answer(phone, { id: s.got[0].data.id, ok: true, resultat: {} });
    await asked;
    const all = k.logs.join("\n");
    expect(all).toContain("sms_envoyer");
    expect(all).not.toContain("0612345678");
    expect(all).not.toContain("Mot secret");
  });
});

describe("which phone, what it can do, where it is", () => {
  it("the asking device when it is a phone, else the phone seen last; none without one", () => {
    const k = make();
    const car = k.pair("autoradio");
    expect(k.bridge.target(car)).toBeUndefined();
    const a = k.pair("telephone", "Un");
    const b = k.pair("telephone", "Deux");
    expect(k.bridge.target(a)).toEqual({ id: a, name: "Un", owner: "proprietaire" });
    // Seen: the registry notes it at every signed request; here by hand.
    const seen = (id: string, at: number) => { (k.registry as unknown as { devices: Array<{ id: string; lastSeenAt?: number }> }).devices.find((d) => d.id === id)!.lastSeenAt = at; };
    seen(a, T0 + 10); seen(b, T0 + 20);
    expect(k.bridge.target(car)).toMatchObject({ id: b, name: "Deux" });
    expect(k.bridge.target()).toMatchObject({ id: b, name: "Deux" });
    k.registry.revoke(b);
    expect(k.bridge.target(car)).toMatchObject({ id: a, name: "Un" });
  });
  it("the capabilities announced, of the closed list only", () => {
    const k = make();
    const phone = k.pair("telephone");
    expect(k.bridge.capacites(phone)).toEqual([]);
    expect(k.messages.postState(phone, { battery: 50, capacites: ["sms", "teleportation", "appels"], declencheurs: ["voiture", "lune"] })).toBe("ok");
    expect(k.bridge.capacites(phone)).toEqual(["sms", "appels"]);
    expect(k.messages.reported(phone)).toMatchObject({ battery: 50, capacites: ["sms", "appels"], declencheurs: ["voiture"] });
    const car = k.pair("autoradio");
    k.advance(3000);
    k.messages.postState(car, { capacites: ["sms"] });
    expect(k.bridge.capacites(car)).toEqual([]);
  });
  it("where: the last position kept and the state reported, no coordinate in the journal", () => {
    const k = make();
    const phone = k.pair("telephone");
    expect(k.bridge.where(phone)).toEqual({});
    k.messages.postPosition(phone, { lat: 48.8566, lon: 2.3522, accuracy: 10, at: T0 });
    k.messages.postState(phone, { battery: 42, charging: false });
    const w = k.bridge.where(phone);
    expect(w.position).toMatchObject({ lat: 48.8566, lon: 2.3522, accuracy: 10, at: T0 });
    expect(w.state).toMatchObject({ battery: 42, charging: false });
    expect(k.logs.join("\n")).not.toContain("48.85");
  });
  it("orders « lien » (https) and « texte » to the phone only", () => {
    const k = make();
    const phone = k.pair("telephone");
    const car = k.pair("autoradio");
    expect(k.bridge.order(phone, { kind: "lien", value: "https://exemple.org/page" })).toBe(true);
    expect(k.bridge.order(phone, { kind: "lien", value: "http://exemple.org/" })).toBe(false);
    expect(k.bridge.order(phone, { kind: "lien", value: "javascript:alert(1)" })).toBe(false);
    expect(k.bridge.order(phone, { kind: "texte", value: "Le code de la porte du garage" })).toBe(true);
    expect(k.bridge.order(phone, { kind: "texte", value: "x".repeat(1001) })).toBe(false);
    expect(k.bridge.order(car, { kind: "texte", value: "x" })).toBe(false);
    expect(k.bridge.order("telephone", { kind: "texte", value: "x" })).toBe(false);
    expect(k.messages.pending(phone).map((o) => o.data.kind)).toEqual(["lien", "texte"]);
  });
});

describe("the new orders", () => {
  it("lien: https only, 2000 characters at most; texte: 1000 at most", () => {
    expect(parseOrder({ kind: "lien", value: "https://exemple.org/a?b=c" })).toEqual({ kind: "lien", value: "https://exemple.org/a?b=c" });
    expect(parseOrder({ kind: "lien", value: `https://exemple.org/${"a".repeat(2000)}` })).toBeUndefined();
    expect(parseOrder({ kind: "lien", value: "ftp://exemple.org/" })).toBeUndefined();
    expect(parseOrder({ kind: "lien", value: "https://exemple.org/ a" })).toBeUndefined();
    expect(parseOrder({ kind: "texte", value: "Bonjour" })).toEqual({ kind: "texte", value: "Bonjour" });
    expect(parseOrder({ kind: "texte", value: "" })).toBeUndefined();
    expect(parseOrder({ kind: "texte", value: "é".repeat(1001) })).toBeUndefined();
  });
});

describe("the phone's rights in the roles file", () => {
  it("is « none » by default, for device roles only, and « tout » needs admin", () => {
    expect(parseRoles({ roles: [{ name: "tablette", device: true }] })[0].phone).toBe("none");
    expect(() => parseRoles({ roles: [{ name: "telephone", device: true, phone: "tout" }] })).toThrow(/admin/);
    expect(() => parseRoles({ roles: [{ name: "proprietaire", groups: ["admins"], phone: "telecommande" }] })).toThrow(/device/);
    expect(() => parseRoles({ roles: [{ name: "autoradio", device: true, phone: "partout" }] })).toThrow();
    expect(parseRoles({ roles: [{ name: "autoradio", device: true, phone: "telecommande" }] })[0].phone).toBe("telecommande");
  });
});

describe("the size of an answer", () => {
  /** A text of n characters of two bytes each (« é »): the worst a French text weighs. */
  const heavy = (n: number) => "é".repeat(n);
  const at = T0;
  const biggest: Record<string, Record<string, unknown>> = {
    notifications_lire: { notifications: Array.from({ length: 20 }, () => ({ cle: heavy(300), application: heavy(100), titre: heavy(200), texte: heavy(900), at, repondre: true })) },
    sms_lire: { sms: Array.from({ length: 10 }, () => ({ de: "+33 6 12 34 56 78 90 12 34 56 78 90 12 3", nom: heavy(100), texte: heavy(2000), at })) },
    agenda_lire: { evenements: Array.from({ length: 50 }, () => ({ titre: heavy(200), debut: at, fin: at, lieu: heavy(200), journee: false })) },
    contacts_chercher: { contacts: Array.from({ length: 10 }, () => ({ nom: heavy(100), numeros: Array.from({ length: 10 }, () => ({ numero: "+33 6 12 34 56 78 90 12 34 56 78 90 12 3", type: heavy(30) })) })) },
    appels_journal: { appels: Array.from({ length: 20 }, () => ({ numero: "+33 6 12 34 56 78 90 12 34 56 78 90 12 3", nom: heavy(100), type: "manque", at, duree_s: 99999 })) },
  };

  it("the contract's largest results hold in the 64 KB of /reponse", () => {
    for (const [nom, resultat] of Object.entries(biggest)) {
      expect(ACTIONS[nom as keyof typeof ACTIONS].resultat.safeParse(resultat).success, nom).toBe(true);
      const bytes = Buffer.byteLength(JSON.stringify({ id: "00000000-0000-4000-8000-000000000000", ok: true, resultat }));
      expect(bytes, nom).toBeLessThanOrEqual(64 * 1024);
    }
    // A notification's text is 900 characters at most (2000 would not hold).
    expect(ACTIONS.notifications_lire.resultat.safeParse({ notifications: [{ cle: "k", application: "a", titre: "t", texte: "x".repeat(901), at, repondre: false }] }).success).toBe(false);
  });

  it("refuses an answer of more than 64 KB, whoever hands it", async () => {
    const k = make();
    const phone = k.pair("telephone");
    const s = k.open(phone);
    const asked = k.bridge.ask(phone, "etat", {});
    const id = (s.got[0].data as { id: string }).id;
    expect(k.bridge.answer(phone, { id, ok: true, resultat: { capacites: [], x: "a".repeat(65 * 1024) } })).toBe("bad request");
    expect(k.bridge.answer(phone, { id, ok: true, resultat: { capacites: [] } })).toBe("ok");
    await asked;
  });
});

describe("« téléphone à bord » se périme", () => {
  it("le déclencheur `voiture` vaut « hors de la voiture » après 10 min sans nouvel état du téléphone", () => {
    const k = make();
    const phone = k.pair("telephone");
    expect(k.bridge.trigger(phone, { nom: "voiture", actif: true, at: T0 })).toBe("ok");
    expect(k.bridge.trigger(phone, { nom: "chargeur", actif: true, at: T0 })).toBe("ok");
    expect(k.bridge.triggers(phone).voiture).toEqual({ actif: true, at: T0 });
    k.advance(PHONE_ABORD_MS - 1);
    expect(k.bridge.triggers(phone).voiture?.actif).toBe(true);
    k.advance(1);
    expect(k.bridge.triggers(phone).voiture).toEqual({ actif: false, at: T0 });
    // Les autres déclencheurs ne sont pas touchés.
    expect(k.bridge.triggers(phone).chargeur?.actif).toBe(true);
    // Et le choix du « téléphone dans la voiture » ne le compte plus.
    expect(k.bridge.phoneOf("proprietaire")).toBeDefined();
  });

  it("tout nouvel état du téléphone le garde à bord : son état, sa position, son appel ou sa musique, un déclencheur", () => {
    const k = make();
    const phone = k.pair("telephone");
    k.bridge.trigger(phone, { nom: "voiture", actif: true, at: T0 });
    k.advance(9 * 60_000);
    expect(k.messages.postState(phone, { battery: 80 })).toBe("ok");
    k.advance(9 * 60_000);
    expect(k.bridge.triggers(phone).voiture?.actif).toBe(true);
    expect(k.messages.postPosition(phone, { lat: 10.5, lon: 20.25, accuracy: 5, speed: 10, bearing: 0, altitude: null, at: T0 + 18 * 60_000 })).toBe("ok");
    k.advance(9 * 60_000);
    expect(k.bridge.triggers(phone).voiture?.actif).toBe(true);
    expect(k.bridge.postPhoneState(phone, { media: { lecture: true } })).toBe("ok");
    k.advance(9 * 60_000);
    expect(k.bridge.triggers(phone).voiture?.actif).toBe(true);
    expect(k.bridge.trigger(phone, { nom: "wifi_maison", actif: false, at: k.now() })).toBe("ok");
    k.advance(9 * 60_000);
    expect(k.bridge.triggers(phone).voiture?.actif).toBe(true);
    k.advance(60_000);
    expect(k.bridge.triggers(phone).voiture?.actif).toBe(false);
    // Le téléphone redit qu'il y est : de nouveau à bord.
    expect(k.bridge.trigger(phone, { nom: "voiture", actif: true, at: k.now() })).toBe("ok");
    expect(k.bridge.triggers(phone).voiture?.actif).toBe(true);
  });
});

describe("a revoked phone leaves nothing behind", () => {
  it("its triggers, their news and its last state go with it (the same forget as the messages)", async () => {
    const { actOnDevice } = await import("./devices-admin.js");
    const k = make();
    const phone = k.pair("telephone");
    expect(k.bridge.trigger(phone, { nom: "voiture", actif: true, at: T0 })).toBe("ok");
    expect(k.bridge.postPhoneState(phone, { appel: { etat: "aucun" } })).not.toBe("not allowed");
    expect(k.bridge.triggers(phone).voiture?.actif).toBe(true);
    expect(actOnDevice(k.registry, k.messages, "revoke", phone)).toBe(true);
    const kept = k.bridge as unknown as Record<string, Map<string, unknown>>;
    expect(k.bridge.triggers(phone)).toEqual({});
    for (const map of ["triggerStates", "triggerNews", "phoneStates"]) expect(kept[map].has(phone), map).toBe(false);
    expect([...kept.triggerTimes.keys()].some((key) => key.startsWith(phone))).toBe(false);
  });
});
