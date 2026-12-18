import { describe, it, expect, vi, afterEach } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MaisonEteinte, demarrerMaisonEteinte, eteinte, lireRegles, reglesSchema } from "./maison-eteinte.js";

const regles = reglesSchema.parse({ lumieres: ["light.a", "light.b"], volets: ["cover.v"], eteints_aussi: ["switch.s"] });

function maison(init: Record<string, string> = {}) {
  const e: Record<string, string> = { "light.a": "off", "light.b": "off", "cover.v": "closed", "switch.s": "off", ...init };
  return { e, lire: (id: string) => (id in e ? { state: e[id] } : undefined) };
}

describe("eteinte", () => {
  it("vrai quand tout est éteint et fermé", () => {
    expect(eteinte(maison().lire, regles)).toBe(true);
  });
  it("unknown, unavailable, absent, opening donnent faux", () => {
    for (const [k, v] of [["light.a", "unknown"], ["light.a", "unavailable"], ["cover.v", "opening"], ["switch.s", "on"]]) {
      expect(eteinte(maison({ [k]: v }).lire, regles)).toBe(false);
    }
    const m = maison();
    delete m.e["cover.v"];
    expect(eteinte(m.lire, regles)).toBe(false);
  });
  it("sans aucune entité, jamais éteinte", () => {
    expect(eteinte(() => undefined, reglesSchema.parse({ lumieres: [], volets: [] }))).toBe(false);
  });
  it("sans volets, sans lumières ou sans vidéoprojecteur déclarés : jamais éteinte (les trois sont vérifiés)", () => {
    const m = maison();
    expect(eteinte(m.lire, reglesSchema.parse({ lumieres: ["light.a"], volets: [], eteints_aussi: ["switch.s"] }))).toBe(false);
    expect(eteinte(m.lire, reglesSchema.parse({ lumieres: [], volets: ["cover.v"], eteints_aussi: ["switch.s"] }))).toBe(false);
    expect(eteinte(m.lire, reglesSchema.parse({ lumieres: ["light.a"], volets: ["cover.v"] }))).toBe(false);
  });
});

describe("MaisonEteinte", () => {
  const off = [{ to: "mur", kind: "ecran", value: "off" }, { to: "tablette", kind: "ecran", value: "off" }];
  const on = [{ to: "mur", kind: "ecran", value: "on" }, { to: "tablette", kind: "ecran", value: "on" }];

  it("off à 120 s, pas à 119 s, une seule fois", () => {
    let t = 0;
    const m = maison();
    const me = new MaisonEteinte(regles, () => t);
    expect(me.tick(m.lire, "on")).toEqual([]);
    t = 119_000;
    expect(me.tick(m.lire, "on")).toEqual([]);
    t = 120_000;
    expect(me.tick(m.lire, "on")).toEqual(off);
    t = 200_000;
    expect(me.tick(m.lire, "on")).toEqual([]);
  });

  it("maison toujours éteinte : l'ordre off est renouvelé toutes les 10 min (une tablette dont le flux était fermé le reçoit enfin)", () => {
    let t = 0;
    const m = maison();
    const me = new MaisonEteinte(regles, () => t);
    me.tick(m.lire, "on");
    t = 120_000;
    expect(me.tick(m.lire, "on")).toEqual(off);
    t = 120_000 + 599_000;
    expect(me.tick(m.lire, "on")).toEqual([]);
    t = 120_000 + 600_000;
    expect(me.tick(m.lire, "on")).toEqual(off);
    t += 300_000;
    expect(me.tick(m.lire, "on")).toEqual([]);
    t += 300_000;
    expect(me.tick(m.lire, "on")).toEqual(off);
    // la maison se réveille : on, puis plus aucune relance
    m.e["light.a"] = "on";
    expect(me.tick(m.lire, "on")).toEqual(on);
    t += 3_600_000;
    expect(me.tick(m.lire, "on")).toEqual([]);
  });

  it("relance_min : réglable, et sans objet quand la maison n'est pas éteinte", () => {
    const r = reglesSchema.parse({ lumieres: ["light.a"], volets: ["cover.v"], eteints_aussi: ["switch.s"], delai_s: 10, relance_min: 1 });
    expect(r.relance_min).toBe(1);
    expect(regles.relance_min).toBe(10);
  });

  it("une lumière allumée rallume le mur même éteint à la main (bouton ⏻), pas la tablette", () => {
    let t = 0;
    const m = maison({ "light.a": "on" }); // la maison est éveillée : la règle n'a rien éteint
    const me = new MaisonEteinte(regles, () => t);
    expect(me.tick(m.lire, "on")).toEqual([]);
    m.e["light.a"] = "off";
    t = 10_000;
    me.tick(m.lire, "on");
    m.e["light.a"] = "on";
    t = 20_000;
    expect(me.tick(m.lire, "on")).toEqual([{ to: "mur", kind: "ecran", value: "on" }]);
    // à nouveau éteinte à la main, puis rallumée : le mur est de nouveau réveillé
    m.e["light.a"] = "off";
    me.tick(m.lire, "on");
    m.e["light.a"] = "on";
    expect(me.tick(m.lire, "on")).toEqual([{ to: "mur", kind: "ecran", value: "on" }]);
  });

  it("rôle du mur absent de la règle : le « on » part quand même au mur", () => {
    const r = reglesSchema.parse({ lumieres: ["light.a"], volets: ["cover.v"], eteints_aussi: ["switch.s"], roles: ["tablette"], role_mur: "ecran-mur" });
    const m = maison({ "light.a": "off" });
    const me = new MaisonEteinte(r, () => 0);
    me.tick(m.lire, "on");
    m.e["light.a"] = "on";
    expect(me.tick(m.lire, "on")).toContainEqual({ to: "ecran-mur", kind: "ecran", value: "on" });
  });

  it("unknown ou volet opening : aucun ordre", () => {
    let t = 0;
    const m = maison({ "light.a": "unknown" });
    const me = new MaisonEteinte(regles, () => t);
    me.tick(m.lire, "on");
    t = 500_000;
    expect(me.tick(m.lire, "on")).toEqual([]);
    m.e["light.a"] = "off";
    m.e["cover.v"] = "opening";
    expect(me.tick(m.lire, "on")).toEqual([]);
  });

  it("une lumière qui passe à on après l'extinction : on immédiat", () => {
    let t = 0;
    const m = maison();
    const me = new MaisonEteinte(regles, () => t);
    me.tick(m.lire, "on");
    t = 120_000;
    me.tick(m.lire, "on");
    t = 130_000;
    m.e["light.a"] = "on";
    expect(me.tick(m.lire, "on")).toEqual(on);
    expect(me.tick(m.lire, "on")).toEqual([]);
  });

  it("site redémarré maison éteinte : la première lumière allumée rallume les écrans", () => {
    let t = 0;
    const m = maison();
    const me = new MaisonEteinte(regles, () => t);
    expect(me.tick(m.lire, "on")).toEqual([]);
    t = 5_000;
    m.e["light.a"] = "on";
    expect(me.tick(m.lire, "on")).toEqual(on);
  });

  // 14 décembre : le tactile du mur meurt avec l'écran (plus de HDMI) ; le réveil doit être automatique.
  function endormie() {
    let t = 0;
    const m = maison();
    const me = new MaisonEteinte(regles, () => t);
    me.tick(m.lire, "on");
    t = 120_000;
    expect(me.tick(m.lire, "on")).toEqual(off);
    return { m, me, avance: (ms: number) => { t += ms; } };
  }

  it("un volet qui se rouvre après l'extinction : on, une seule fois", () => {
    const { m, me, avance } = endormie();
    avance(10_000);
    m.e["cover.v"] = "opening";
    expect(me.tick(m.lire, "on")).toEqual(on);
    m.e["cover.v"] = "open";
    avance(10_000);
    expect(me.tick(m.lire, "on")).toEqual([]);
  });

  it("le vidéoprojecteur (eteints_aussi) qui s'allume après l'extinction : on", () => {
    const { m, me, avance } = endormie();
    avance(10_000);
    m.e["switch.s"] = "on";
    expect(me.tick(m.lire, "on")).toEqual(on);
  });

  it("une entité indisponible la nuit ne réveille pas les écrans", () => {
    const { m, me, avance } = endormie();
    avance(10_000);
    m.e["cover.v"] = "unavailable";
    m.e["light.a"] = "unknown";
    expect(me.tick(m.lire, "on")).toEqual([]);
    m.e["cover.v"] = "closed";
    m.e["light.a"] = "off";
    avance(500_000);
    expect(me.tick(m.lire, "on")).toEqual([]);
  });

  it("réveillée par un volet puis rendormie : le second off part (plus de « off » gardé périmé)", () => {
    const { m, me, avance } = endormie();
    avance(10_000);
    m.e["cover.v"] = "open";
    expect(me.tick(m.lire, "on")).toEqual(on);
    avance(3_600_000);
    m.e["cover.v"] = "closed";
    me.tick(m.lire, "on");
    avance(120_000);
    expect(me.tick(m.lire, "on")).toEqual(off);
  });

  it("site redémarré maison allumée : pas de « on » à la tablette, seulement le mur à la lumière allumée", () => {
    let t = 0;
    const m = maison({ "light.a": "on" });
    const me = new MaisonEteinte(regles, () => t);
    expect(me.tick(m.lire, "on")).toEqual([]);
    m.e["light.a"] = "off";
    t = 5_000;
    me.tick(m.lire, "on");
    m.e["light.a"] = "on";
    t = 6_000;
    // seul le mur est réveillé (15 déc. 2026) : la tablette, que la règle n'avait pas éteinte, ne reçoit rien
    expect(me.tick(m.lire, "on")).toEqual([{ to: "mur", kind: "ecran", value: "on" }]);
  });

  it("une lumière éteinte 10 s puis rallumée : seul le mur reçoit « on »", () => {
    let t = 0;
    const m = maison({ "light.a": "on" });
    const me = new MaisonEteinte(regles, () => t);
    expect(me.tick(m.lire, "on")).toEqual([]);
    t = 100_000;
    m.e["light.a"] = "off";
    expect(me.tick(m.lire, "on")).toEqual([]);
    t = 110_000;
    m.e["light.a"] = "on";
    expect(me.tick(m.lire, "on")).toEqual([{ to: "mur", kind: "ecran", value: "on" }]); // le mur seul, éteint peut-être à la main
    t = 400_000;
    expect(me.tick(m.lire, "on")).toEqual([]);
  });

  it("maison habitée (volet ouvert) : jamais d'extinction, même la clé illisible une heure", () => {
    let t = 0;
    const m = maison({ "cover.v": "open" });
    const me = new MaisonEteinte(regles, () => t);
    expect(me.tick(m.lire, "on")).toEqual([]);
    for (t = 1000; t <= 3_600_000; t += 60_000) expect(me.tick(m.lire, "inconnu")).toEqual([]);
  });

  it("clé retirée (off) depuis 5 min : off au mur et à la tablette, pour l'énergie ; la clé revient : on", () => {
    let t = 0;
    const m = maison({ "light.a": "on" });
    const me = new MaisonEteinte(regles, () => t);
    me.tick(m.lire, "on");
    t = 10_000;
    expect(me.tick(m.lire, "off")).toEqual([]);
    t = 10_000 + 299_000;
    expect(me.tick(m.lire, "off")).toEqual([]);
    t = 10_000 + 300_000;
    expect(me.tick(m.lire, "off")).toEqual([{ to: "mur", kind: "ecran", value: "off" }, { to: "tablette", kind: "ecran", value: "off" }]);
    t += 1000;
    expect(me.tick(m.lire, "off")).toEqual([]);
    t += 1000;
    expect(me.tick(m.lire, "on")).toEqual([{ to: "mur", kind: "ecran", value: "on" }, { to: "tablette", kind: "ecran", value: "on" }]);
  });

  it("clé illisible (Home Assistant injoignable) : le compte à rebours ne part pas et s'arrête", () => {
    let t = 0;
    const m = maison({ "light.a": "on" });
    const me = new MaisonEteinte(regles, () => t);
    me.tick(m.lire, "on");
    for (t = 1000; t <= 1_000_000; t += 60_000) expect(me.tick(m.lire, "inconnu")).toEqual([]);
    // Retirée 4 min, puis illisible : le compte repart de zéro à la prochaine absence vue.
    t = 2_000_000; me.tick(m.lire, "off");
    t = 2_240_000; me.tick(m.lire, "inconnu");
    t = 2_250_000; expect(me.tick(m.lire, "off")).toEqual([]);
    t = 2_250_000 + 299_000; expect(me.tick(m.lire, "off")).toEqual([]);
    t = 2_250_000 + 300_000; expect(me.tick(m.lire, "off")).toHaveLength(2);
  });

  it("clé retirée : seulement les rôles de la règle (une règle sans tablette ne l'éteint pas)", () => {
    let t = 0;
    const r = reglesSchema.parse({ lumieres: ["light.a"], volets: ["cover.v"], eteints_aussi: ["switch.s"], roles: ["mur"] });
    const m = maison({ "light.a": "on" });
    const me = new MaisonEteinte(r, () => t);
    me.tick(m.lire, "on");
    t = 1000;
    me.tick(m.lire, "off");
    t = 1000 + 300_000;
    expect(me.tick(m.lire, "off")).toEqual([{ to: "mur", kind: "ecran", value: "off" }]);
  });

  it("clé qui revient alors que la maison est éteinte : on, sans nouvel off", () => {
    let t = 0;
    const m = maison();
    const me = new MaisonEteinte(regles, () => t);
    me.tick(m.lire, "on");
    t = 120_000;
    me.tick(m.lire, "off");
    expect(me.tick(m.lire, "off")).toEqual([]);
    t = 500_000;
    me.tick(m.lire, "off");
    t = 600_000;
    expect(me.tick(m.lire, "on")).toEqual(on);
    t = 700_000;
    expect(me.tick(m.lire, "on")).toEqual([]);
  });

  it("au démarrage maison allumée : aucun on", () => {
    const me = new MaisonEteinte(regles, () => 0);
    expect(me.tick(maison({ "light.a": "on" }).lire, "on")).toEqual([]);
  });

  it("rôles personnalisés et délai", () => {
    let t = 0;
    const r = reglesSchema.parse({ lumieres: ["light.a"], volets: ["cover.v"], eteints_aussi: ["switch.s"], delai_s: 10, roles: ["tablette"] });
    const me = new MaisonEteinte(r, () => t);
    const m = maison();
    me.tick(m.lire, "on");
    t = 10_000;
    expect(me.tick(m.lire, "on")).toEqual([{ to: "tablette", kind: "ecran", value: "off" }]);
  });
});

describe("lireRegles", () => {
  const dir = mkdtempSync(join(tmpdir(), "maison-"));
  it("absent ou invalide : undefined sans exception", () => {
    expect(lireRegles(join(dir, "nope.json"))).toBeUndefined();
    writeFileSync(join(dir, "mal.json"), "{pas du json");
    expect(lireRegles(join(dir, "mal.json"))).toBeUndefined();
    writeFileSync(join(dir, "faux.json"), JSON.stringify({ lumieres: "x" }));
    expect(lireRegles(join(dir, "faux.json"))).toBeUndefined();
  });
  it("valide, avec alarmes", () => {
    writeFileSync(join(dir, "ok.json"), JSON.stringify({ lumieres: ["light.a"], volets: [], alarmes: ["sensor.x"] }));
    const r = lireRegles(join(dir, "ok.json"));
    expect(r?.alarmes).toEqual(["sensor.x"]);
    expect(r?.delai_s).toBe(120);
    expect(r?.roles).toEqual(["mur", "tablette"]);
    expect(r?.cle_retiree_min).toBe(5);
  });
});

describe("demarrerMaisonEteinte", () => {
  afterEach(() => vi.useRealTimers());
  const dir = mkdtempSync(join(tmpdir(), "maison2-"));
  const f = join(dir, "r.json");
  writeFileSync(f, JSON.stringify({ lumieres: ["light.a"], volets: ["cover.v"], eteints_aussi: ["switch.s"], delai_s: 30 }));

  it("fichier absent : undefined et une ligne de journal", () => {
    const log = vi.fn();
    expect(demarrerMaisonEteinte({ fichier: join(dir, "x.json"), readState: () => undefined, order: vi.fn(), log })).toBeUndefined();
    expect(log).toHaveBeenCalledTimes(1);
  });

  it("émet par order, sur l'intervalle et sur abonnement, et s'arrête", () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const order = vi.fn();
    let notifier = () => {};
    const desabo = vi.fn();
    const etats: Record<string, string> = { "light.a": "off", "cover.v": "closed", "switch.s": "off", "binary_sensor.igor_cle": "on" };
    const lire = (id: string) => (id in etats ? { state: etats[id] } : undefined);
    const h = demarrerMaisonEteinte({
      fichier: f, readState: lire, order, log: () => {}, intervalleMs: 15_000,
      abonner: (fn) => { notifier = fn; return desabo; },
    });
    expect(h).toBeDefined();
    vi.advanceTimersByTime(30_000);
    expect(order).toHaveBeenCalledWith("mur", { kind: "ecran", value: "off" });
    expect(order).toHaveBeenCalledWith("tablette", { kind: "ecran", value: "off" });
    const n = order.mock.calls.length;
    notifier();
    expect(order.mock.calls.length).toBe(n);
    h!.arreter();
    expect(desabo).toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(order.mock.calls.length).toBe(n);
  });

  it("order qui lève ou rejette : pas d'exception", () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const order = vi.fn(() => { throw new Error("boum"); });
    const h = demarrerMaisonEteinte({ fichier: f, readState: (id) => (id === "light.a" ? { state: "off" } : undefined), order, log: () => {}, intervalleMs: 15_000 });
    expect(() => vi.advanceTimersByTime(60_000)).not.toThrow();
    h!.arreter();
  });
});
