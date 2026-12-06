/**
 * « L'autoradio est en ligne », poussé au téléphone du même propriétaire. D'abord la logique
 * (destinataires, ouverture et fermeture du flux de l'autoradio, ouverture du flux du téléphone),
 * puis le passage d'ensemble par la porte des applications. Tout est inventé : ni appareil ni
 * personne de la maison.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseRoles } from "./roles.js";
import type { Device } from "./devices.js";
import { DeviceMessages, type Outgoing } from "./device-messages.js";
import { bench } from "./app-test-kit.js";
import { AutoradioEnLigne, REGARDE_MS, SIGNE_DE_VIE_MS } from "./autoradio-en-ligne.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], phone: "tout" },
  { name: "autoradio", device: true, vehicle: true, read: ["sensor.*"], phone: "telecommande" },
  { name: "telecommande", device: true, read: ["sensor.*"], phone: "telecommande" },
  { name: "tablette", device: true, read: ["light.*"] },
] });

const appareil = (id: string, role: string, owner?: string, state: Device["state"] = "active") =>
  ({ id, role, owner, state, name: id, createdAt: 0 }) as unknown as Device;

describe("l'autoradio en ligne : la logique", () => {
  let poussés: Array<[string, Outgoing]>;
  let journal: string[];
  let ouverture: (d: Device) => Outgoing[];
  let flux: (deviceId: string, ouvert: boolean) => void;
  let liste: Device[];
  const car = appareil("a".repeat(24), "autoradio", "proprietaire");
  const car2 = appareil("2".repeat(24), "autoradio", "proprietaire");
  const tel = appareil("b".repeat(24), "telephone", "proprietaire");
  const autreTel = appareil("c".repeat(24), "telephone", "quelqu-un-d-autre");
  const orphelin = appareil("d".repeat(24), "telephone");
  const revoque = appareil("e".repeat(24), "telephone", "proprietaire", "revoked" as Device["state"]);
  const tablette = appareil("f".repeat(24), "tablette", "proprietaire");
  const carSansPersonne = appareil("9".repeat(24), "autoradio");
  // Un rôle « telecommande » sans `vehicle` n'est pas un autoradio.
  const telecommande = appareil("8".repeat(24), "telecommande", "proprietaire");

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(2_000_000_000_000);
    poussés = [];
    journal = [];
    liste = [car, car2, tel, autreTel, orphelin, revoque, tablette, carSansPersonne, telecommande];
  });
  afterEach(() => { vi.useRealTimers(); });

  const nouvelle = () => new AutoradioEnLigne({
    roles: ROLES,
    devices: { list: () => liste },
    messages: {
      push: (id, out) => { poussés.push([id, out]); return true; },
      onOpening: (f) => { ouverture = f; },
      onStreams: (f) => { flux = f; },
    },
    log: (l) => journal.push(l),
  });

  it("le flux de l'autoradio s'ouvre : `{enLigne: true, a}` au seul téléphone du même propriétaire, une fois", () => {
    const a = nouvelle();
    const t = Date.now();
    flux(car.id, true);
    flux(car.id, true);
    expect(poussés).toEqual([[tel.id, { event: "autoradio", data: { enLigne: true, a: t } }]]);
    expect(Object.keys(poussés[0][1].data).sort()).toEqual(["a", "enLigne"]);
    expect(a.etat("proprietaire")).toEqual({ enLigne: true, a: t });
  });

  it("il se ferme : `{enLigne: false, a}` ; rouvert, de nouveau en ligne", () => {
    nouvelle();
    flux(car.id, true);
    vi.advanceTimersByTime(5000);
    flux(car.id, false);
    expect(poussés[1]).toEqual([tel.id, { event: "autoradio", data: { enLigne: false, a: Date.now() } }]);
    vi.advanceTimersByTime(1000);
    flux(car.id, true);
    expect(poussés[2]).toEqual([tel.id, { event: "autoradio", data: { enLigne: true, a: Date.now() } }]);
    expect(poussés).toHaveLength(3);
  });

  it("deux autoradios du même propriétaire : hors ligne seulement quand les deux le sont", () => {
    nouvelle();
    flux(car.id, true);
    flux(car2.id, true);
    flux(car.id, false);
    expect(poussés).toHaveLength(1);
    flux(car2.id, false);
    expect(poussés[1][1].data.enLigne).toBe(false);
  });

  it("le flux d'un autoradio retiré entre-temps se ferme quand même (le propriétaire est retenu à l'ouverture)", () => {
    nouvelle();
    flux(car.id, true);
    liste = liste.filter((d) => d.id !== car.id);
    flux(car.id, false);
    expect(poussés.map((p) => p[1].data.enLigne)).toEqual([true, false]);
  });

  it("un autoradio sans propriétaire, un appareil qui n'est pas un autoradio, un inconnu : rien à personne", () => {
    nouvelle();
    for (const d of [carSansPersonne, tel, tablette, telecommande]) { flux(d.id, true); flux(d.id, false); }
    flux("0".repeat(24), true);
    flux("0".repeat(24), false);
    expect(poussés).toEqual([]);
    expect(journal).toEqual([]);
  });

  it("à l'ouverture du flux d'un téléphone du propriétaire : l'état connu, rien s'il n'est pas connu ; rien aux autres", () => {
    nouvelle();
    expect(ouverture(tel)).toEqual([]);
    const t = Date.now();
    flux(car.id, true);
    expect(ouverture(tel)).toEqual([{ event: "autoradio", data: { enLigne: true, a: t } }]);
    for (const d of [autreTel, orphelin, tablette, car, telecommande]) expect(ouverture(d)).toEqual([]);
    vi.advanceTimersByTime(3000);
    flux(car.id, false);
    expect(ouverture(tel)).toEqual([{ event: "autoradio", data: { enLigne: false, a: t + 3000 } }]);
  });

  // --- le signe de vie : une coupure brutale (contact coupé) laisse le flux « ouvert » côté site de longues minutes ---

  it("les délais : 90 s sans signe de vie, regardé toutes les 15 s", () => {
    expect(SIGNE_DE_VIE_MS).toBe(90_000);
    expect(REGARDE_MS).toBe(15_000);
  });

  it("le flux reste ouvert mais l'autoradio ne dit plus rien depuis 90 s : hors ligne, sans attendre la fermeture", () => {
    const radio = appareil("7".repeat(24), "autoradio", "proprietaire");
    liste = [radio, tel];
    const a = nouvelle();
    const t = Date.now();
    flux(radio.id, true);
    vi.advanceTimersByTime(SIGNE_DE_VIE_MS - 1);
    expect(poussés.map((p) => p[1].data.enLigne)).toEqual([true]);
    vi.advanceTimersByTime(REGARDE_MS + 1);
    expect(poussés.map((p) => p[1].data.enLigne)).toEqual([true, false]);
    const hors = poussés[1][1].data.a as number;
    expect(hors - t).toBeGreaterThanOrEqual(SIGNE_DE_VIE_MS);
    expect(hors - t).toBeLessThanOrEqual(SIGNE_DE_VIE_MS + REGARDE_MS);
    expect(a.etat("proprietaire")?.enLigne).toBe(false);
    // La vraie fermeture, bien plus tard : rien de plus.
    vi.advanceTimersByTime(15 * 60_000);
    flux(radio.id, false);
    expect(poussés).toHaveLength(2);
  });

  it("une demande signée de l'autoradio (mesures, état…) est un signe de vie : il reste en ligne", () => {
    const radio = appareil("7".repeat(24), "autoradio", "proprietaire");
    liste = [radio, tel];
    nouvelle();
    flux(radio.id, true);
    for (let i = 0; i < 20; i++) {
      vi.advanceTimersByTime(60_000);
      (radio as { lastSeenAt?: number }).lastSeenAt = Date.now();
    }
    expect(poussés.map((p) => p[1].data.enLigne)).toEqual([true]);
  });

  it("coupé net puis revenu avant que le site ne voie la fermeture : de nouveau en ligne (la montée se déclenche)", () => {
    const radio = appareil("7".repeat(24), "autoradio", "proprietaire");
    liste = [radio, tel];
    nouvelle();
    flux(radio.id, true);
    vi.advanceTimersByTime(5 * 60_000); // contact coupé : l'ancien flux reste « ouvert », muet
    expect(poussés.map((p) => p[1].data.enLigne)).toEqual([true, false]);
    // Contact remis : le nouveau flux est une demande signée ; le premier flux n'étant pas fermé, seule l'heure le dit.
    (radio as { lastSeenAt?: number }).lastSeenAt = Date.now();
    vi.advanceTimersByTime(REGARDE_MS);
    expect(poussés.map((p) => p[1].data.enLigne)).toEqual([true, false, true]);
  });

  it("plus aucun flux d'autoradio : la minuterie s'arrête", () => {
    nouvelle();
    flux(car.id, true);
    expect(vi.getTimerCount()).toBe(1);
    flux(car.id, false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("le journal dit le changement, jamais le propriétaire ni l'appareil", () => {
    nouvelle();
    flux(car.id, true);
    flux(car.id, false);
    expect(journal).toHaveLength(2);
    for (const l of journal) {
      expect(l).toMatch(/^\[autoradio\] /);
      expect(l).not.toContain("proprietaire");
      expect(l).not.toContain(car.id);
    }
  });
});

describe("DeviceMessages : l'ouverture et la fermeture des flux d'un appareil", () => {
  it("dit ouvert au premier flux et fermé au dernier", () => {
    const m = new DeviceMessages({ roles: ROLES, devices: { list: () => [] } } as unknown as ConstructorParameters<typeof DeviceMessages>[0]);
    const vus: Array<[string, boolean]> = [];
    m.onStreams((id, ouvert) => vus.push([id, ouvert]));
    const a = m.subscribe("x", () => {});
    const b = m.subscribe("x", () => {});
    a();
    a();
    expect(vus).toEqual([["x", true]]);
    b();
    expect(vus).toEqual([["x", true], ["x", false]]);
  });
});

describe("l'autoradio en ligne : par la porte des applications", () => {
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  async function listen(res: Response, ms: number): Promise<string> {
    const reader = res.body!.getReader();
    let text = "";
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const part = await Promise.race([reader.read(), wait(end - Date.now()).then(() => null)]);
      if (!part || part.done) break;
      text += new TextDecoder().decode(part.value);
    }
    reader.cancel().catch(() => {});
    return text;
  }
  const autoradios = (text: string) => [...text.matchAll(/event: (\w+)\ndata: (.*)\n\n/g)].filter((x) => x[1] === "autoradio").map((x) => JSON.parse(x[2]) as { enLigne: boolean; a: number });

  it("le flux de l'autoradio ouvert puis fermé : `autoradio` au téléphone du même propriétaire, et à lui seul", async () => {
    const b = await bench(ROLES, { events: { subscribe: () => () => {} }, streamCheckMs: 1000, heartbeatMs: 1000 });
    try {
      const car = await b.device("autoradio"), tel = await b.device("telephone"), autre = await b.device("telephone", "Autre", "quelqu-un-d-autre");
      const flux = await Promise.all([tel, autre].map((d) => d("GET", "/evenements")));
      const lus = flux.map((res) => listen(res, 500));
      await wait(40);
      const abandon = new AbortController();
      const fluxCar = await car("GET", "/evenements", undefined, undefined, abandon.signal);
      expect(fluxCar.status).toBe(200);
      await wait(80);
      abandon.abort();
      const [vuTel, vuAutre] = (await Promise.all(lus)).map(autoradios);
      expect(vuTel.map((e) => e.enLigne)).toEqual([true, false]);
      expect(vuTel.every((e) => Number.isInteger(e.a) && e.a > 0)).toBe(true);
      expect(vuAutre).toEqual([]);
      // Un flux rouvert reçoit l'état connu.
      expect(autoradios(await listen(await tel("GET", "/evenements"), 150)).map((e) => e.enLigne)).toEqual([false]);
    } finally { b.close(); }
  });
});
