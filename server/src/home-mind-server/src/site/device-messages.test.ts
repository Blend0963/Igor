import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseRoles } from "./roles.js";
import type { Device } from "./devices.js";
import { ACCUSES_MAX, cleanText, DeviceMessages, parseOrder, parsePosition, type Outgoing } from "./device-messages.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, notify: true, sendPosition: true },
  { name: "autoradio", device: true, positions: ["telephone"] },
  { name: "tablette", device: true, views: ["commandes"] },
] });
const T0 = 2_000_000_000_000;
const dev = (id: string, role: string, state: Device["state"] = "active"): Device => ({ id, name: `Appareil ${id.slice(0, 2)}`, role, publicKey: "", fingerprint: "", state, createdAt: 0 });
const PHONE = "a".repeat(24), CAR = "b".repeat(24), TAB = "c".repeat(24), OLD = "d".repeat(24), PHONE2 = "e".repeat(24);

function make(options: { file?: string; devices?: Device[] } = {}) {
  let t = T0;
  const devices = options.devices ?? [dev(PHONE, "telephone"), dev(CAR, "autoradio"), dev(TAB, "tablette"), dev(OLD, "telephone", "revoked")];
  const m = new DeviceMessages({ roles: ROLES, devices: { list: () => devices }, now: () => t, file: options.file, log: () => {} });
  return { m, devices, advance: (ms: number) => { t += ms; }, now: () => t };
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("cleaning what goes to a device", () => {
  it("removes control characters, keeps the lines of a text, cuts what is too long", () => {
    expect(cleanText("Bon\u0000jour\u001b[31m‮ici", 80, false)).toBe("Bonjour[31mici");
    expect(cleanText("ligne 1\r\nligne 2\tfin", 1000, true)).toBe("ligne 1\nligne 2 fin");
    expect(cleanText("un\ndeux", 80, false)).toBe("un deux");
    const cut = cleanText("é".repeat(100), 80, false);
    expect(Array.from(cut)).toHaveLength(80);
    expect(cut.endsWith("…")).toBe(true);
    expect(cleanText("😀".repeat(5), 3, false)).toBe("😀😀…");
  });
});

describe("orders, a closed list", () => {
  it("accepts the contract's orders and nothing else", () => {
    expect(parseOrder({ kind: "ecran", value: "on" })).toEqual({ kind: "ecran", value: "on" });
    expect(parseOrder({ kind: "ecran", value: "veille" })).toEqual({ kind: "ecran", value: "veille" });
    expect(parseOrder({ kind: "ecran", value: "dodo" })).toBeUndefined();
    expect(parseOrder({ kind: "luminosite", value: 40 })).toEqual({ kind: "luminosite", value: 40 });
    expect(parseOrder({ kind: "luminosite", value: 101 })).toBeUndefined();
    expect(parseOrder({ kind: "luminosite", value: 2.5 })).toBeUndefined();
    expect(parseOrder({ kind: "accueil" })).toEqual({ kind: "accueil", value: null });
    expect(parseOrder({ kind: "sonner", value: null })).toEqual({ kind: "sonner", value: null });
    expect(parseOrder({ kind: "sonner", value: "fort" })).toBeUndefined();
    expect(parseOrder({ kind: "ouvrir", value: "conversation" })).toEqual({ kind: "ouvrir", value: "conversation" });
    expect(parseOrder({ kind: "ouvrir", value: "tableau/igor-admin" })).toBeDefined();
    expect(parseOrder({ kind: "ouvrir", value: "tableau/igor-admin/maison" })).toBeDefined();
    for (const bad of ["tableau/", "tableau/../x", "tableau/A", "https://exemple.invalid", "tableau/a/b/c", "conversation ", "tableau/a b"])
      expect(parseOrder({ kind: "ouvrir", value: bad })).toBeUndefined();
    expect(parseOrder({ kind: "obd", value: "effacer" })).toEqual({ kind: "obd", value: "effacer" });
    expect(parseOrder({ kind: "obd", value: "relire" })).toEqual({ kind: "obd", value: "relire" });
    expect(parseOrder({ kind: "obd", value: "AT Z" })).toBeUndefined();
    expect(parseOrder({ kind: "obd" })).toBeUndefined();
    expect(parseOrder({ kind: "executer", value: "rm" })).toBeUndefined();
    expect(parseOrder({ kind: "ecran", value: "on", extra: 1 })).toBeUndefined();
  });
});

describe("a position, within its bounds", () => {
  const ok = { lat: 48.85, lon: 2.35, accuracy: 12, speed: 3.2, bearing: 90, altitude: 35, at: T0 };
  it("keeps a good one, with the optional fields null when absent", () => {
    expect(parsePosition(ok, T0)).toEqual(ok);
    expect(parsePosition({ lat: 1, lon: 2, accuracy: 3, at: T0 }, T0)).toEqual({ lat: 1, lon: 2, accuracy: 3, speed: null, bearing: null, altitude: null, at: T0 });
  });
  it("refuses what is out of bounds or not a number", () => {
    for (const bad of [{ lat: 91 }, { lat: -90.1 }, { lon: 181 }, { lon: -181 }, { accuracy: -1 }, { accuracy: 100_001 }, { speed: 201 }, { speed: -1 }, { bearing: 361 }, { altitude: -1001 }, { altitude: 20_001 }, { lat: "48" }, { lat: Number.NaN }, { extra: true }])
      expect(parsePosition({ ...ok, ...bad }, T0)).toBeUndefined();
    expect(parsePosition({ lat: 1, lon: 2, accuracy: 3 }, T0)).toBeUndefined();
    expect(parsePosition([ok], T0)).toBeUndefined();
  });
  it("replaces a time far from now by now", () => {
    expect(parsePosition({ ...ok, at: T0 - 2 * 86_400_000 }, T0)!.at).toBe(T0);
    expect(parsePosition({ ...ok, at: T0 + 2 * 86_400_000 }, T0)!.at).toBe(T0);
    expect(parsePosition({ ...ok, at: T0 - 3_600_000 }, T0)!.at).toBe(T0 - 3_600_000);
  });
});

describe("the queue of each device", () => {
  it("sends a notification to a role, a device or all, active devices only", () => {
    const { m } = make();
    expect(m.notify("telephone", "Titre", "Texte")).toBe(1);
    expect(m.notify(CAR, "Titre", "Texte")).toBe(1);
    expect(m.notify("all", "Titre", "Texte")).toBe(3);
    expect(m.notify(OLD, "Titre", "Texte")).toBeUndefined();
    expect(m.notify("inconnu", "Titre", "Texte")).toBeUndefined();
    const phone = m.pending(PHONE);
    expect(phone).toHaveLength(2);
    expect(phone[0].event).toBe("message");
    expect(phone[0].data).toMatchObject({ kind: "notification", title: "Titre", text: "Texte", at: T0 });
    expect(phone[0].data.id).toMatch(UUID);
    expect(m.pending(OLD)).toEqual([]);
  });
  it("gives Igor's notifications to the roles that want them", () => {
    const { m } = make();
    expect(m.notifyRoles("⏰ Rappel", "Sortir le pain")).toBe(1);
    expect(m.pending(PHONE)).toHaveLength(1);
    expect(m.pending(CAR)).toHaveLength(0);
  });
  it("keeps notifications 24 hours and orders 2 minutes", () => {
    const { m, advance } = make();
    m.notify(PHONE, "n", "n");
    m.order(PHONE, { kind: "ecran", value: "on" });
    expect(m.pending(PHONE).map((o) => o.event)).toEqual(["message", "ordre"]);
    advance(121_000);
    expect(m.pending(PHONE).map((o) => o.event)).toEqual(["message"]);
    advance(24 * 3_600_000);
    expect(m.pending(PHONE)).toEqual([]);
  });
  it("an order carries its kind and value as the contract says", () => {
    const { m } = make();
    m.order(TAB, { kind: "accueil", value: null });
    expect(m.pending(TAB)[0]).toMatchObject({ event: "ordre", data: { kind: "accueil", value: null, at: T0 } });
  });
  it("forgets what was acknowledged, by its own device only", () => {
    const { m } = make();
    m.notify("all", "t", "x");
    const mine = m.pending(PHONE).map((o) => String(o.data.id));
    const theirs = m.pending(CAR).map((o) => String(o.data.id));
    expect(m.ack(CAR, mine)).toBe(0);
    expect(m.pending(PHONE)).toHaveLength(1);
    expect(m.ack(PHONE, mine)).toBe(1);
    expect(m.pending(PHONE)).toHaveLength(0);
    expect(m.pending(CAR).map((o) => o.data.id)).toEqual(theirs);
  });
  it("keeps 200 at most per device, the oldest forgotten", () => {
    const { m, advance } = make();
    for (let i = 0; i < 205; i++) { m.notify(PHONE, "t", `n${i}`); advance(1); }
    const left = m.pending(PHONE);
    expect(left).toHaveLength(200);
    expect(left[0].data.text).toBe("n5");
  });
  it("pushes at once to who listens, and stops when asked", () => {
    const { m } = make();
    const got: Outgoing[] = [];
    const stop = m.subscribe(PHONE, (o) => got.push(o));
    m.notify("telephone", "t", "x");
    m.notify(CAR, "t", "x");
    expect(got).toHaveLength(1);
    stop();
    m.notify("telephone", "t", "x");
    expect(got).toHaveLength(1);
  });
  it("a device removed loses its queue, its state and its position", () => {
    const { m, devices } = make();
    m.notify(PHONE, "t", "x");
    expect(m.postState(PHONE, { battery: 50 })).toBe("ok");
    expect(m.postPosition(PHONE, { lat: 1, lon: 2, accuracy: 3, at: T0 })).toBe("ok");
    devices[0].state = "revoked";
    m.forget(PHONE);
    expect(m.pending(PHONE)).toEqual([]);
    expect(m.reported(PHONE)).toEqual({});
    expect(m.positions()).toEqual([]);
  });
});

describe("positions between devices", () => {
  const pos = (at = T0) => ({ lat: 48.85, lon: 2.35, accuracy: 12, at });
  it("only a role that sends positions may, once every 5 seconds", () => {
    const { m, advance } = make();
    expect(m.postPosition(CAR, pos())).toBe("not allowed");
    expect(m.postPosition(OLD, pos())).toBe("not allowed");
    expect(m.postPosition(PHONE, { lat: 100 })).toBe("bad request");
    expect(m.postPosition(PHONE, pos())).toBe("ok");
    advance(4_000);
    expect(m.postPosition(PHONE, pos())).toBe("too soon");
    advance(1_000);
    expect(m.postPosition(PHONE, pos())).toBe("ok");
  });
  it("goes live to the roles that receive it, never to the sender nor to others", () => {
    const devices = [dev(PHONE, "telephone"), dev(CAR, "autoradio"), dev(TAB, "tablette"), dev(PHONE2, "telephone")];
    const { m } = make({ devices });
    const seen: Record<string, Outgoing[]> = { [PHONE]: [], [CAR]: [], [TAB]: [], [PHONE2]: [] };
    for (const id of Object.keys(seen)) m.subscribe(id, (o) => seen[id].push(o));
    m.postPosition(PHONE, { ...pos(), speed: 10 });
    expect(seen[CAR]).toEqual([{ event: "position", data: { from: "Appareil aa", lat: 48.85, lon: 2.35, accuracy: 12, speed: 10, bearing: null, altitude: null, at: T0 } }]);
    expect(seen[PHONE]).toEqual([]);
    expect(seen[TAB]).toEqual([]);
    expect(seen[PHONE2]).toEqual([]);
  });
  it("the last one known is given at the opening when it is less than 10 minutes old", () => {
    const { m, advance } = make();
    m.postPosition(PHONE, pos());
    expect(m.pending(CAR)).toEqual([{ event: "position", data: expect.objectContaining({ from: "Appareil aa", lat: 48.85 }) }]);
    expect(m.pending(TAB)).toEqual([]);
    expect(m.pending(PHONE)).toEqual([]);
    advance(10 * 60_000);
    expect(m.pending(CAR)).toEqual([]);
  });
  it("lists the positions of active devices for the API", () => {
    const { m } = make();
    m.postPosition(PHONE, pos());
    expect(m.positions()).toEqual([{ device: PHONE, name: "Appareil aa", role: "telephone", lat: 48.85, lon: 2.35, accuracy: 12, speed: null, bearing: null, altitude: null, at: T0, receivedAt: T0 }]);
  });
});

describe("the state a device reports", () => {
  it("keeps battery, charging and screen, within bounds", () => {
    const { m, advance } = make();
    expect(m.postState(PHONE, { battery: 101 })).toBe("bad request");
    expect(m.postState(PHONE, { screen: "veille" })).toBe("bad request");
    expect(m.postState(PHONE, { battery: 80, charging: true, extra: 1 })).toBe("bad request");
    expect(m.postState(PHONE, { battery: 80, charging: true })).toBe("ok");
    expect(m.postState(PHONE, { screen: "off" })).toBe("too soon");
    advance(2_000);
    expect(m.postState(PHONE, { screen: "off" })).toBe("ok");
    m.postPosition(PHONE, { lat: 1, lon: 2, accuracy: 3, at: T0 });
    expect(m.reported(PHONE)).toEqual({ battery: 80, charging: true, screen: "off", stateAt: T0 + 2_000, positionAt: T0 + 2_000 });
    expect(m.postState(OLD, { battery: 1 })).toBe("not allowed");
  });
});

describe("the file", () => {
  let dir = "";
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  it("is written mode 600, atomically, and read again at the start", () => {
    dir = mkdtempSync(path.join(tmpdir(), "igor-msg-"));
    const file = path.join(dir, "device-messages.json");
    const first = make({ file });
    first.m.notify(PHONE, "Titre", "Texte");
    first.m.postState(PHONE, { battery: 42 });
    first.m.postPosition(PHONE, { lat: 1, lon: 2, accuracy: 3, at: T0 });
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(() => statSync(`${file}.tmp`)).toThrow();
    // States and positions wait to be written (at most every 30 s), flush() writes them.
    expect(JSON.parse(readFileSync(file, "utf8")).states[PHONE]).toBeUndefined();
    first.m.flush();
    const again = make({ file });
    expect(again.m.pending(PHONE)).toHaveLength(1);
    expect(again.m.reported(PHONE)).toMatchObject({ battery: 42, positionAt: T0 });
  });
  it("a damaged file starts empty, without failing", () => {
    dir = mkdtempSync(path.join(tmpdir(), "igor-msg-"));
    const file = path.join(dir, "device-messages.json");
    writeFileSync(file, "{pas du json");
    const { m } = make({ file });
    expect(m.pending(PHONE)).toEqual([]);
    m.notify(PHONE, "t", "x");
    expect(JSON.parse(readFileSync(file, "utf8")).queues[PHONE]).toHaveLength(1);
  });
});

describe("role names the API could not tell apart", () => {
  it("« all » and a device id are refused as names", () => {
    expect(() => parseRoles({ roles: [{ name: "all", device: true }] })).toThrow(/reserved/);
    expect(() => parseRoles({ roles: [{ name: "0123456789abcdef01234567", device: true }] })).toThrow(/reserved/);
  });
});

describe("the roles' new fields", () => {
  it("default to nothing, and are for device roles only", () => {
    const [r] = parseRoles({ roles: [{ name: "telephone", device: true }] });
    expect(r).toMatchObject({ notify: false, sendPosition: false, positions: [] });
    expect(() => parseRoles({ roles: [{ name: "famille", groups: ["f"], notify: true }] })).toThrow(/device roles only/);
    expect(() => parseRoles({ roles: [{ name: "famille", groups: ["f"], positions: ["telephone"] }, { name: "telephone", device: true }] })).toThrow(/device roles only/);
    expect(() => parseRoles({ roles: [{ name: "autoradio", device: true, positions: ["inconnu"] }] })).toThrow(/not a device role/);
    expect(() => parseRoles({ roles: [{ name: "autoradio", device: true, positions: ["famille"] }, { name: "famille", groups: ["f"] }] })).toThrow(/not a device role/);
  });
});

describe("l'ordre « obd » ne va qu'à la voiture", () => {
  const roles = parseRoles({ roles: [
    { name: "telephone", device: true, admin: true, notify: true },
    { name: "autoradio", device: true, vehicle: true },
    { name: "tablette", device: true, views: ["commandes"] },
  ] });
  const devices = [dev(PHONE, "telephone"), dev(CAR, "autoradio"), dev(TAB, "tablette")];
  const m = () => new DeviceMessages({ roles, devices: { list: () => devices }, now: () => T0, log: () => {} });
  it("« all » ne le donne qu'aux appareils dont le rôle a vehicle", () => {
    const x = m();
    expect(x.order("all", { kind: "obd", value: "effacer" })).toBe(1);
    expect(x.pending(CAR).map((o) => o.data)).toMatchObject([{ kind: "obd", value: "effacer" }]);
    expect(x.pending(PHONE)).toEqual([]);
    expect(x.pending(TAB)).toEqual([]);
  });
  it("visé à un téléphone, il ne part pas", () => {
    const x = m();
    expect(x.order(PHONE, { kind: "obd", value: "relire" })).toBe(0);
    expect(x.order("telephone", { kind: "obd", value: "relire" })).toBe(0);
    expect(x.pending(PHONE)).toEqual([]);
    expect(x.order("autoradio", { kind: "obd", value: "relire" })).toBe(1);
  });
  it("les autres ordres vont comme avant", () => {
    expect(m().order("all", { kind: "sonner", value: null })).toBe(3);
  });
});

describe("le retour à la maison, aux tablettes seulement (Igor Connect M2)", () => {
  const POINTS: Array<[number, number]> = [[45.1, 5.7], [45.10012, 5.70003], [45.12345, 5.71234]];
  it("seuls les appareils du rôle tablette le reçoivent ; ni le téléphone ni l'autoradio", () => {
    const { m } = make();
    const vus: Record<string, Outgoing[]> = { [PHONE]: [], [CAR]: [], [TAB]: [] };
    for (const id of Object.keys(vus)) m.subscribe(id, (o) => vus[id].push(o));
    expect(m.retour(POINTS)).toBe(1);
    expect(vus[PHONE]).toEqual([]);
    expect(vus[CAR]).toEqual([]);
    expect(vus[TAB]).toHaveLength(1);
    const { event, data } = vus[TAB][0];
    expect(event).toBe("message");
    // `kind` et `points` ; seuls `id` et `at`, ceux de tout message de la file, s'y ajoutent.
    expect(Object.keys(data).sort()).toEqual(["at", "id", "kind", "points"]);
    expect(data).toMatchObject({ kind: "retour", points: POINTS, at: T0 });
    expect(m.pending(PHONE)).toEqual([]);
    expect(m.pending(CAR)).toEqual([]);
    expect(m.pending(TAB)).toHaveLength(1);
  });
  it("gardé 5 minutes seulement : une tablette rallumée plus tard ne montre pas un vieux tracé", () => {
    const { m, advance } = make();
    m.retour(POINTS);
    advance(4 * 60_000);
    expect(m.pending(TAB)).toHaveLength(1);
    advance(2 * 60_000);
    expect(m.pending(TAB)).toEqual([]);
  });
  it("un tracé hors de sa forme n'est envoyé à personne", () => {
    const { m } = make();
    const trop = Array.from({ length: 301 }, (_, i) => [45 + i / 1e4, 5] as [number, number]);
    for (const mauvais of [[], trop, [[91, 5]], [[45, 5, 3]], [[45, Number.NaN]], [["45", "5"]]] as unknown as Array<Array<[number, number]>>) {
      expect(m.retour(mauvais)).toBe(0);
    }
    expect(m.pending(TAB)).toEqual([]);
  });
  it("sans tablette active : rien", () => {
    const { m } = make({ devices: [dev(PHONE, "telephone"), dev(CAR, "autoradio"), dev(TAB, "tablette", "revoked")] });
    expect(m.retour(POINTS)).toBe(0);
  });
  it("le tracé n'est jamais écrit sur le disque du site (relecture de sécurité M2)", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "retour-"));
    try {
      const file = path.join(dir, "device-messages.json");
      const { m } = make({ file });
      m.retour(POINTS);
      m.notify("all", "Titre", "Un mot");
      m.flush();
      const ecrit = readFileSync(file, "utf8");
      expect(ecrit).not.toContain("retour");
      expect(ecrit).not.toContain("45.12345");
      expect(ecrit).toContain("Un mot");
      expect(m.pending(TAB).map((e) => e.data.kind)).toContain("retour");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe("un ordre suivi : l'accusé de réception de l'appareil", () => {
  it("rend l'accusé « accuse » dès que l'appareil acquitte l'ordre", async () => {
    const { m } = make();
    const suivi = m.ordreSuivi(TAB, { kind: "ecran", value: "veille" }, 5_000);
    expect(suivi).toBeDefined();
    const [id] = m.pending(TAB).filter((o) => o.event === "ordre").map((o) => String(o.data.id));
    setTimeout(() => m.ack(TAB, [id]), 10);
    expect(await suivi!.resultat).toBe("accuse");
  });

  it("sans accusé dans le délai : « sans_accuse », et l'ordre reste en file (rejoué à l'ouverture, moins de 2 min)", async () => {
    const { m } = make();
    const suivi = m.ordreSuivi(TAB, { kind: "ecran", value: "veille" }, 30);
    expect(await suivi!.resultat).toBe("sans_accuse");
    expect(m.pending(TAB).filter((o) => o.event === "ordre")).toHaveLength(1);
  });

  it("l'accusé d'un autre appareil ne compte pas", async () => {
    const { m } = make();
    const suivi = m.ordreSuivi(TAB, { kind: "ecran", value: "veille" }, 30);
    const [id] = m.pending(TAB).filter((o) => o.event === "ordre").map((o) => String(o.data.id));
    m.ack(CAR, [id]);
    expect(await suivi!.resultat).toBe("sans_accuse");
  });

  it("les attentes d'accusé sont bornées : au-delà de ACCUSES_MAX, rien ne part (undefined)", () => {
    const { m } = make();
    for (let i = 0; i < ACCUSES_MAX; i++) expect(m.ordreSuivi(TAB, { kind: "ecran", value: "veille" }, 5_000), String(i)).toBeDefined();
    expect(m.ordreSuivi(TAB, { kind: "ecran", value: "veille" }, 5_000)).toBeUndefined();
  });

  it("appareil inconnu ou retiré, ordre invalide ou personnel : rien ne part (undefined)", () => {
    const { m } = make();
    expect(m.ordreSuivi(OLD, { kind: "ecran", value: "veille" }, 30)).toBeUndefined();
    expect(m.ordreSuivi("f".repeat(24), { kind: "ecran", value: "veille" }, 30)).toBeUndefined();
    expect(m.ordreSuivi(TAB, { kind: "ecran", value: "dodo" } as never, 30)).toBeUndefined();
    expect(m.ordreSuivi(TAB, { kind: "rentrer", value: "pied" } as never, 30)).toBeUndefined();
  });
});
