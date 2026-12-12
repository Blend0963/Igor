import { afterEach, describe, expect, it, vi } from "vitest";
import { creerLecteurEtats } from "./etats-lecteur.js";
import type { SiteState } from "./router.js";

const st = (entity_id: string, state: string): SiteState => ({ entity_id, state, attributes: {}, last_changed: "", last_updated: "" });

describe("le lecteur d'états synchrone (la clé du mur, la maison éteinte)", () => {
  afterEach(() => vi.useRealTimers());

  it("rien tant que rien n'est lu ; puis l'état lu ; puis les changements en direct", async () => {
    vi.useFakeTimers();
    let ecoute: ((s: SiteState) => void) | undefined;
    const l = creerLecteurEtats({ states: async () => [st("binary_sensor.igor_cle", "off")], events: { subscribe: (f) => { ecoute = f; return () => { ecoute = undefined; }; } } });
    expect(l.lire("binary_sensor.igor_cle")).toBeUndefined();
    await vi.advanceTimersByTimeAsync(0);
    expect(l.lire("binary_sensor.igor_cle")).toEqual({ state: "off" });
    ecoute!(st("binary_sensor.igor_cle", "on"));
    expect(l.lire("binary_sensor.igor_cle")?.state).toBe("on");
    l.arreter();
    expect(ecoute).toBeUndefined();
  });

  it("Home Assistant injoignable plus de 30 s : plus rien (donc verrouillé), même si un état était connu", async () => {
    vi.useFakeTimers();
    let panne = false;
    const l = creerLecteurEtats({ states: async () => { if (panne) throw new Error("down"); return [st("binary_sensor.igor_cle", "on")]; } });
    await vi.advanceTimersByTimeAsync(0);
    expect(l.lire("binary_sensor.igor_cle")?.state).toBe("on");
    panne = true;
    await vi.advanceTimersByTimeAsync(25_000);
    expect(l.lire("binary_sensor.igor_cle")?.state).toBe("on");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(l.lire("binary_sensor.igor_cle")).toBeUndefined();
    panne = false;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(l.lire("binary_sensor.igor_cle")?.state).toBe("on");
    l.arreter();
  });

  it("une entité absente rend undefined ; le retour de la ligne relit tout", async () => {
    vi.useFakeTimers();
    let retour: (() => void) | undefined;
    let liste = [st("light.salon", "on")];
    const l = creerLecteurEtats({ states: async () => liste, events: { subscribe: (_f, r) => { retour = r; return () => {}; } } });
    await vi.advanceTimersByTimeAsync(0);
    expect(l.lire("binary_sensor.igor_cle")).toBeUndefined();
    liste = [st("binary_sensor.igor_cle", "on")];
    retour!();
    await vi.advanceTimersByTimeAsync(0);
    expect(l.lire("binary_sensor.igor_cle")?.state).toBe("on");
    expect(l.lire("light.salon")).toBeUndefined();
    l.arreter();
  });
});
