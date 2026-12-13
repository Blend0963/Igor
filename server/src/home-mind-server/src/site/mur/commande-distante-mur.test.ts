import { describe, it, expect } from "vitest";
import { coteMurDuBranchement } from "./commande-distante-mur.js";
import { TableauToile } from "../regisseur.js";
import { EnCoursMur } from "./en-cours.js";
import { Admission, type ToileDeps } from "../toile-routes.js";
import { PlafondToile } from "../toile.js";
import type { DemandePieces } from "../../pieces/demande.js";
import type { Role } from "../roles.js";
import type { DeviceReach } from "../../llm/device-turn.js";

const roleMur = { name: "mur", device: true, wall: true, talk: true } as unknown as Role;
const reach: DeviceReach = { mayCall: () => false, mayRead: () => true };

function monter(o: { appareils?: Array<{ id: string; state: string; role?: string }>; cle?: string; tours?: number } = {}) {
  let t = 1_000_000;
  const tableau = new TableauToile(() => t);
  const recents: Array<{ appareil: string; question: string }> = [];
  const ordres: Array<{ a: string; ordre: unknown }> = [];
  const derniersRecents = new Map<string, string>([["mur1", "r0"]]);
  const deps = { tableau, enCours: new EnCoursMur(), derniersRecents, apresPlan: (appareil: string, question: string) => { recents.push({ appareil, question }); return "r1"; } } as unknown as ToileDeps;
  const tours = new PlafondToile(o.tours ?? 300, () => t);
  const plafond = new PlafondToile(500, () => t);
  const admission = new Admission(() => tours, () => plafond, () => t);
  const demandeDuMur = (role: Role, appareil: string, r: DeviceReach, types: DemandePieces["types"]): DemandePieces => ({
    ecran: "mur", types, acteur: { porte: "mur", personne: "maison", role: role.name, appareil }, droits: { peutAppeler: () => false, son: false }, lisible: (id) => r.mayRead(id),
  });
  const cote = coteMurDuBranchement({
    roleMur,
    devices: { list: () => (o.appareils ?? [{ id: "mur1", state: "active", role: "mur" }]) as never },
    messages: { order: (a: string, ordre: unknown) => { ordres.push({ a, ordre }); return 1; } } as never,
    readState: (id) => (id === "binary_sensor.igor_cle" ? { state: o.cle ?? "on" } : undefined),
    reachOf: async () => reach,
    deps, demandeDuMur, admission,
  })!;
  return { cote, tableau, recents, ordres, derniersRecents, avancer: (ms: number) => { t += ms; } };
}

describe("le côté du mur des commandes à distance", () => {
  it("rien sans rôle de mur", () => {
    expect(coteMurDuBranchement({ roleMur: undefined } as never)).toBeUndefined();
  });

  it("lit la clé du mur à la même source que le verrou", () => {
    expect(monter().cote.cle()).toBe("on");
    expect(monter({ cle: "off" }).cote.cle()).toBe("off");
    expect(monter({ cle: "unavailable" }).cote.cle()).toBe("inconnu");
  });

  it("publie la calculatrice sur la toile, et la range dans les Récents du mur", async () => {
    const m = monter();
    const r = await m.cote.publier({ type: "calculatrice", ref: { expression: "2 + 3 x 4" } }, "Voici la calculatrice sur le mur.", "la calculatrice");
    expect(r).toMatchObject({ ok: true });
    const e = m.tableau.etat("on", false);
    expect(e.mode).toBe("toile");
    const plan = e.plan as unknown as { phrase: string; pieces: Array<{ type: string; ref: unknown }> };
    expect(plan.phrase).toBe("Voici la calculatrice sur le mur.");
    expect(plan.pieces.map((p) => [p.type, p.ref])).toEqual([["calculatrice", { expression: "2 + 3 x 4" }]]);
    expect(m.recents).toEqual([{ appareil: "mur1", question: "la calculatrice" }]);
  });

  it("publie un onglet (contrat : donnees.onglet)", async () => {
    const m = monter();
    expect(await m.cote.publier({ type: "onglet", ref: { onglet: "meteo" } }, "J'ouvre Météo sur le mur.", "onglet")).toMatchObject({ ok: true });
    const plan = m.tableau.etat("on", false).plan as unknown as { pieces: Array<{ type: string; donnees: unknown }> };
    expect(plan.pieces).toEqual([expect.objectContaining({ type: "onglet", donnees: { onglet: "meteo" } })]);
  });

  it("refuse une pièce mal formée, et sans mur actif", async () => {
    const m = monter();
    expect(await m.cote.publier({ type: "calculatrice", ref: { expression: "alert(1)" } }, "x", "x")).toMatchObject({ ok: false });
    expect(m.tableau.etat("on", false).mode).toBe("veille");
    const sans = monter({ appareils: [{ id: "mur1", state: "revoked", role: "mur" }] });
    expect(await sans.cote.publier({ type: "calculatrice", ref: {} }, "x", "x")).toMatchObject({ ok: false });
    expect(sans.cote.vider()).toBe(false);
    expect(sans.cote.ecran("on")).toBe(false);
  });

  it("vider : la toile revient tout de suite à l'accueil, l'id du Récent est oublié", async () => {
    const m = monter();
    await m.cote.publier({ type: "calculatrice", ref: {} }, "x", "x");
    expect(m.tableau.etat("on", false).mode).toBe("toile");
    m.avancer(1000);
    expect(m.cote.vider()).toBe(true);
    expect(m.tableau.etat("on", false).mode).toBe("veille");
    expect(m.derniersRecents.has("mur1")).toBe(false);
  });

  it("l'écran : l'ordre ecran existant, au mur seulement", () => {
    const m = monter({ appareils: [{ id: "tel", state: "active", role: "telephone" }, { id: "mur1", state: "active", role: "mur" }] });
    expect(m.cote.ecran("veille")).toBe(true);
    expect(m.cote.ecran("on")).toBe(true);
    expect(m.ordres).toEqual([{ a: "mur1", ordre: { kind: "ecran", value: "veille" } }, { a: "mur1", ordre: { kind: "ecran", value: "on" } }]);
  });

  it("les quotas du mur : admis, puis le plafond du jour le dit", () => {
    const m = monter({ tours: 1 });
    expect(m.cote.admettre()).toBeUndefined();
    expect(m.cote.admettre()).toBe("Le plafond du jour du mur est atteint.");
    m.cote.rendre();
    expect(m.cote.admettre()).toBeUndefined();
  });
});
