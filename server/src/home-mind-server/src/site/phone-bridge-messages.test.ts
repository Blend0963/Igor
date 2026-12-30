/**
 * Les messages du téléphone, lus à voix haute par l'autoradio : le schéma du bloc `messages` de
 * `POST /site/app/telephone`, puis le relais. Le texte d'un message ne va qu'à l'autoradio du MÊME
 * propriétaire, quand le téléphone se laisse piloter et qu'il est dans la voiture ; il n'est gardé
 * qu'en mémoire et n'est jamais journalisé. Tout est inventé : ni personne, ni appareil de la maison.
 */
import { describe, expect, it } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { parseRoles } from "./roles.js";
import { DeviceRegistry } from "./devices.js";
import { DeviceMessages, type Outgoing } from "./device-messages.js";
import { PHONE_ABORD_MS, PhoneBridge } from "./phone-bridge.js";
import { lireMessages, MESSAGES_LISTE_MAX } from "./phone-messages.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], phone: "tout" },
  { name: "autoradio", device: true, read: ["sensor.*"], phone: "telecommande" },
] });
const T0 = 2_000_000_000_000;
const spki = () => generateKeyPairSync("ec", { namedCurve: "P-256" }).publicKey.export({ format: "der", type: "spki" }).toString("base64");
const ID1 = "0f8fad5b-d9cb-469f-a165-70867728950e";
const ID2 = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

/** Un message inventé, tel que le téléphone l'envoie. */
const MESSAGE = { id: ID1, app: "Messagerie", de: "Personne d'essai", texte: "On se retrouve à l'essai ce soir ?", a: T0 - 60_000, repondre: true };
const MESSAGES = { nonLus: 2, liste: [MESSAGE, { ...MESSAGE, id: ID2, repondre: false }] };
const MEDIA = { media: { application: "Lecteur", titre: "Un titre", lecture: true } };

function make() {
  let t = T0;
  const now = () => t;
  const logs: string[] = [];
  const registry = new DeviceRegistry({ now, startedAt: T0 - 3_600_000, isDeviceRole: (r) => ROLES.some((x) => x.name === r && x.device) });
  const messages = new DeviceMessages({ roles: ROLES, devices: registry, now, log: (l) => logs.push(l) });
  const bridge = new PhoneBridge({ roles: ROLES, devices: registry, messages, now, log: (l) => logs.push(l) });
  const pair = (role: string, owner: string | null = "proprietaire") => {
    const claimed = registry.claim(registry.createCode(role, "Banc").code, spki(), "192.0.2.1");
    if (!claimed.ok) throw new Error("claim");
    registry.confirm(claimed.deviceId, owner ?? undefined);
    return claimed.deviceId;
  };
  const open = (id: string) => {
    const got: Outgoing[] = [];
    messages.subscribe(id, (o) => got.push(o));
    return got;
  };
  /** Un téléphone qui se laisse piloter, dans la voiture (ou non). */
  const phone = (owner: string | null = "proprietaire", inCar = true) => {
    const id = pair("telephone", owner);
    messages.postState(id, { capacites: ["telecommande", "notifications"] });
    if (inCar) bridge.trigger(id, { nom: "voiture", actif: true, at: t });
    return id;
  };
  return { registry, messages, bridge, pair, phone, open, logs, advance: (ms: number) => { t += ms; } };
}

describe("le schéma des messages", () => {
  it("prend la forme du contrat telle quelle", () => {
    expect(lireMessages(MESSAGES)).toEqual(MESSAGES);
    expect(lireMessages({ nonLus: 0, liste: [] })).toEqual({ nonLus: 0, liste: [] });
  });

  it("nettoie les textes (contrôles, invisibles, marques bidi, retours à la ligne) puis les coupe à leur borne", () => {
    const sale = { ...MESSAGE, app: " Messa​gerie‮ ", de: "Personne\u0007\nd'essai", texte: "Ligne une\nligne⁦ deux\t!" };
    expect(lireMessages({ nonLus: 1, liste: [sale] })!.liste[0]).toMatchObject({ app: "Messagerie", de: "Personne d'essai", texte: "Ligne une ligne deux !" });
    const long = lireMessages({ nonLus: 1, liste: [{ ...MESSAGE, app: "a".repeat(100), de: "d".repeat(200), texte: "t".repeat(1500) }] })!.liste[0];
    expect([...long.app].length).toBe(40);
    expect([...long.de].length).toBe(60);
    expect([...long.texte].length).toBe(500);
    expect(long.texte.endsWith("…")).toBe(true);
  });

  it("refuse une clé inconnue, null, un mauvais type, une borne passée", () => {
    const mauvais: unknown[] = [
      { ...MESSAGES, en_plus: 1 },
      { nonLus: 2 },
      { liste: [] },
      { nonLus: 100, liste: [] },
      { nonLus: -1, liste: [] },
      { nonLus: 1.5, liste: [] },
      { nonLus: "1", liste: [] },
      { nonLus: 1, liste: Array.from({ length: MESSAGES_LISTE_MAX + 1 }, () => MESSAGE) },
      { nonLus: 1, liste: [{ ...MESSAGE, cle: "0|paquet|1|x|10" }] },
      { nonLus: 1, liste: [{ ...MESSAGE, id: "pas-un-uuid" }] },
      { nonLus: 1, liste: [{ ...MESSAGE, id: ID1.toUpperCase() }] },
      { nonLus: 1, liste: [{ ...MESSAGE, a: -1 }] },
      { nonLus: 1, liste: [{ ...MESSAGE, a: 1.5 }] },
      { nonLus: 1, liste: [{ ...MESSAGE, repondre: "oui" }] },
      { nonLus: 1, liste: [{ ...MESSAGE, de: null }] },
      { nonLus: 1, liste: [{ ...MESSAGE, texte: "t".repeat(2001) }] },
      { nonLus: 1, liste: [{ ...MESSAGE, app: " ​ " }] },
      null,
    ];
    for (const m of mauvais) expect(lireMessages(m), JSON.stringify(m)?.slice(0, 80)).toBeUndefined();
  });

  it("dans l'état du téléphone : un bloc mal formé refuse tout l'état", () => {
    const k = make();
    const tel = k.phone();
    expect(k.bridge.postPhoneState(tel, { ...MEDIA, messages: { nonLus: 1, liste: [{ ...MESSAGE, id: "x" }] } })).toBe("bad request");
    expect(k.bridge.postPhoneState(tel, { ...MEDIA, messages: MESSAGES })).toBe("ok");
  });
});

describe("le relais des messages à l'autoradio", () => {
  const telephones = (got: Outgoing[]) => got.filter((o) => o.event === "telephone").map((o) => o.data);

  it("va à l'autoradio du même propriétaire quand le téléphone est dans la voiture", () => {
    const k = make();
    const tel = k.phone();
    const car = k.pair("autoradio");
    const got = k.open(car);
    expect(k.bridge.postPhoneState(tel, { ...MEDIA, messages: MESSAGES })).toBe("ok");
    expect(telephones(got)).toEqual([{ ...MEDIA, messages: MESSAGES }]);
  });

  it("l'autoradio d'un autre propriétaire, ou sans propriétaire, reçoit l'état sans les messages", () => {
    const k = make();
    const tel = k.phone();
    const autre = k.open(k.pair("autoradio", "quelqu-un-d-autre"));
    const orpheline = k.open(k.pair("autoradio", null));
    expect(k.bridge.postPhoneState(tel, { ...MEDIA, messages: MESSAGES })).toBe("ok");
    expect(telephones(autre)).toEqual([MEDIA]);
    expect(telephones(orpheline)).toEqual([MEDIA]);
  });

  it("un téléphone sans propriétaire ne donne ses messages à personne", () => {
    const k = make();
    const tel = k.phone(null);
    const car = k.open(k.pair("autoradio", null));
    k.bridge.postPhoneState(tel, { ...MEDIA, messages: MESSAGES });
    expect(telephones(car)).toEqual([MEDIA]);
  });

  it("hors de la voiture (déclencheur absent, éteint, ou périmé) : pas de messages", () => {
    const k = make();
    const car = k.pair("autoradio");
    const got = k.open(car);
    const dehors = k.phone("proprietaire", false);
    k.bridge.postPhoneState(dehors, { ...MEDIA, messages: MESSAGES });
    expect(telephones(got)).toEqual([MEDIA]);

    const eteint = k.phone();
    k.advance(2_500);
    k.bridge.trigger(eteint, { nom: "voiture", actif: false, at: T0 });
    k.bridge.postPhoneState(eteint, { ...MEDIA, messages: MESSAGES });
    expect(telephones(got).at(-1)).toEqual(MEDIA);
    // À l'ouverture du flux non plus.
    expect(telephones(k.messages.pending(car))).toEqual([MEDIA]);
  });

  it("à l'ouverture du flux : la même règle, et rien quand le téléphone n'est plus dans la voiture", () => {
    const k = make();
    const tel = k.phone();
    const car = k.pair("autoradio");
    const autre = k.pair("autoradio", "quelqu-un-d-autre");
    k.bridge.postPhoneState(tel, { ...MEDIA, messages: MESSAGES });
    const ouverture = (id: string) => telephones(k.messages.pending(id));
    expect(ouverture(car)).toEqual([{ ...MEDIA, messages: MESSAGES }]);
    expect(ouverture(autre)).toEqual([MEDIA]);
    // Dix minutes sans nouvelles : « hors de la voiture » ; l'état (moins de 10 min) reste, sans les messages.
    k.advance(PHONE_ABORD_MS - 1_000);
    expect(ouverture(car)).toEqual([{ ...MEDIA, messages: MESSAGES }]);
    k.advance(1_000);
    expect(ouverture(car)).toEqual([]);
  });

  it("le reste de l'état passe comme avant, sans bloc de messages", () => {
    const k = make();
    const tel = k.phone();
    const got = k.open(k.pair("autoradio"));
    k.bridge.postPhoneState(tel, MEDIA);
    expect(telephones(got)).toEqual([MEDIA]);
  });

  it("croquis 144 : « sur le socle » passe tel quel ; il n'est qu'un booléen", () => {
    const k = make();
    const tel = k.phone();
    const got = k.open(k.pair("autoradio"));
    expect(k.bridge.postPhoneState(tel, { ...MEDIA, socle: false })).toBe("ok");
    expect(telephones(got)).toEqual([{ ...MEDIA, socle: false }]);
    expect(k.bridge.postPhoneState(tel, { ...MEDIA, socle: "oui" })).toBe("bad request");
  });

  it("sans « télécommande », l'autoradio du propriétaire apprend seulement que le téléphone est là, puis parti", () => {
    const k = make();
    const tel = k.pair("telephone");
    const got = k.open(k.pair("autoradio"));
    const autre = k.open(k.pair("autoradio", "quelqu-un-d-autre"));
    k.bridge.postPhoneState(tel, { appel: { etat: "sonne", nom: "Personne d'essai" }, ...MEDIA, messages: MESSAGES, socle: true });
    expect(telephones(got)).toEqual([{ appel: { etat: "aucun" }, media: { lecture: false }, socle: true }]);
    // Un autoradio qui s'ouvre ensuite l'apprend aussi.
    expect(telephones(k.messages.pending(k.pair("autoradio")))).toHaveLength(1);
    k.advance(2_000);
    k.bridge.postPhoneState(tel, {});
    expect(telephones(got)).toHaveLength(2);
    expect(telephones(got)[1]).toEqual({});
    expect(telephones(autre)).toEqual([]);
  });

  it("rien des messages n'est journalisé", () => {
    const k = make();
    const tel = k.phone();
    k.open(k.pair("autoradio"));
    k.open(k.pair("autoradio", "quelqu-un-d-autre"));
    k.bridge.postPhoneState(tel, { ...MEDIA, messages: MESSAGES });
    k.advance(1_500);
    k.bridge.postPhoneState(tel, { ...MEDIA, messages: { nonLus: 1, liste: [{ ...MESSAGE, id: "x" }] } });
    const journal = k.logs.join("\n");
    for (const mot of ["essai", "Personne", "Messagerie", ID1, ID2]) expect(journal).not.toContain(mot);
  });
});
