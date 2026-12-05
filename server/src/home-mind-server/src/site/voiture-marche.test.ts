/**
 * « La voiture est en marche », poussée au téléphone du même propriétaire. D'abord la logique
 * (minuterie, destinataires, ouverture du flux), puis le passage d'ensemble par la porte des
 * applications. Tout est inventé : ni appareil ni personne de la maison.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseRoles } from "./roles.js";
import type { Device } from "./devices.js";
import type { Outgoing } from "./device-messages.js";
import { bench } from "./app-test-kit.js";
import { MARCHE_ARRET_MS, VoitureMarche } from "./voiture-marche.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], phone: "tout" },
  { name: "autoradio", device: true, vehicle: true, read: ["sensor.*"], phone: "telecommande" },
  { name: "tablette", device: true, read: ["light.*"] },
] });

const appareil = (id: string, role: string, owner?: string, state: Device["state"] = "active") =>
  ({ id, role, owner, state, name: id, createdAt: 0 }) as unknown as Device;

describe("la voiture en marche : la logique", () => {
  let poussés: Array<[string, Outgoing]>;
  let ouverture: (d: Device) => Outgoing[];
  let liste: Device[];
  const car = appareil("a".repeat(24), "autoradio", "proprietaire");
  const tel = appareil("b".repeat(24), "telephone", "proprietaire");
  const autreTel = appareil("c".repeat(24), "telephone", "quelqu-un-d-autre");
  const orphelin = appareil("d".repeat(24), "telephone");
  const revoque = appareil("e".repeat(24), "telephone", "proprietaire", "revoked" as Device["state"]);
  const tablette = appareil("f".repeat(24), "tablette", "proprietaire");
  const carSansPersonne = appareil("9".repeat(24), "autoradio");

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(2_000_000_000_000);
    poussés = [];
    liste = [car, tel, autreTel, orphelin, revoque, tablette, carSansPersonne];
  });
  afterEach(() => { vi.useRealTimers(); });

  const nouvelle = () => new VoitureMarche({
    roles: ROLES,
    devices: { list: () => liste },
    messages: { push: (id, out) => { poussés.push([id, out]); return true; }, onOpening: (f) => { ouverture = f; } },
  });

  it("en marche dès un régime ≥ 300 : `{marche: true, a}` au seul téléphone du même propriétaire, une fois", () => {
    const m = nouvelle();
    m.mesure(car, { "0C": 299, "0D": 0 });
    expect(poussés).toEqual([]);
    const t = Date.now();
    m.mesure(car, { "0C": 300 });
    m.mesure(car, { "0C": 2400, "0D": 90 });
    expect(poussés).toEqual([[tel.id, { event: "voiture", data: { marche: true, a: t } }]]);
    expect(Object.keys(poussés[0][1].data).sort()).toEqual(["a", "marche"]);
  });

  it("plus en marche 60 s après la dernière mesure de régime (une mesure sans régime ne prolonge pas)", () => {
    const m = nouvelle();
    m.mesure(car, { "0C": 800 });
    vi.advanceTimersByTime(40_000);
    m.mesure(car, { "0C": 900 });
    vi.advanceTimersByTime(30_000);
    m.mesure(car, { "0D": 10 });
    m.mesure(car, { "0C": 0 });
    expect(poussés).toHaveLength(1);
    vi.advanceTimersByTime(MARCHE_ARRET_MS - 30_000 - 1);
    expect(poussés).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(poussés[1]).toEqual([tel.id, { event: "voiture", data: { marche: false, a: Date.now() } }]);
    expect(m.etat("proprietaire")).toEqual({ marche: false, a: Date.now() });
    vi.advanceTimersByTime(10 * MARCHE_ARRET_MS);
    expect(poussés).toHaveLength(2);
    // Elle repart : de nouveau en marche.
    m.mesure(car, { "0C": 750 });
    expect(poussés[2][1].data).toEqual({ marche: true, a: Date.now() });
  });

  it("un autoradio sans propriétaire, ou une valeur absurde, ne dit rien à personne", () => {
    const m = nouvelle();
    m.mesure(carSansPersonne, { "0C": 3000 });
    m.mesure(car, { "0C": Number.NaN });
    m.mesure(car, { "0C": Number.POSITIVE_INFINITY });
    expect(poussés).toEqual([]);
  });

  it("à l'ouverture du flux d'un téléphone du propriétaire : l'état connu, rien s'il n'est pas connu ; rien aux autres", () => {
    const m = nouvelle();
    expect(ouverture(tel)).toEqual([]);
    const t = Date.now();
    m.mesure(car, { "0C": 1000 });
    vi.advanceTimersByTime(5000);
    expect(ouverture(tel)).toEqual([{ event: "voiture", data: { marche: true, a: t } }]);
    for (const d of [autreTel, orphelin, tablette, car]) expect(ouverture(d)).toEqual([]);
    vi.advanceTimersByTime(MARCHE_ARRET_MS);
    expect(ouverture(tel)).toEqual([{ event: "voiture", data: { marche: false, a: t + MARCHE_ARRET_MS } }]);
  });
});

describe("la voiture en marche : par la porte des applications", () => {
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
  const voitures = (text: string) => [...text.matchAll(/event: (\w+)\ndata: (.*)\n\n/g)].filter((x) => x[1] === "voiture").map((x) => JSON.parse(x[2]) as unknown);

  it("les mesures de l'autoradio poussent `voiture` au téléphone du même propriétaire, et à lui seul", async () => {
    const b = await bench(ROLES, { events: { subscribe: () => () => {} }, streamCheckMs: 1000, heartbeatMs: 1000, voiture: { webhook: async () => true } });
    try {
      const car = await b.device("autoradio"), tel = await b.device("telephone"), autre = await b.device("telephone", "Autre", "quelqu-un-d-autre");
      const tab = await b.device("tablette");
      const flux = await Promise.all([tel, autre, tab, car].map((d) => d("GET", "/evenements")));
      const lus = flux.map((res) => listen(res, 400));
      await wait(40);
      const res = await car("POST", "/voiture/mesures", { v: 1, at: 2_000_000_000_000, available: true, device: "Essai", pids: { "0C": 850, "0D": 30 } });
      expect(res.status).toBe(200);
      const [vuTel, vuAutre, vuTab, vuCar] = (await Promise.all(lus)).map(voitures);
      expect(vuTel).toEqual([{ marche: true, a: 2_000_000_000_000 }]);
      expect(vuAutre).toEqual([]);
      expect(vuTab).toEqual([]);
      expect(vuCar).toEqual([]);
      // Un flux rouvert reçoit l'état connu.
      expect(voitures(await listen(await tel("GET", "/evenements"), 150))).toEqual([{ marche: true, a: 2_000_000_000_000 }]);
    } finally { b.close(); }
  });
});
