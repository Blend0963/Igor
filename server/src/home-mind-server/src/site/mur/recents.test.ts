import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { RecentsMur, EPINGLES_MAX, RECENTS_MAX } from "./recents.js";

const piece = (type: string, ref: Record<string, unknown> = {}) => ({ id: "pAAAAAAAAAA", type, sorte: "native", ref, donnees: { secret: 1 }, boutons: [{ id: "b1", libelle: "x", genre: "action", jeton: "j".repeat(22) }] }) as never;
const PLAN = { phrase: "Voici la météo.", pieces: [piece("meteo", { lieu: "maison" }), piece("question", { question: "?" })] };

describe("les Récents du mur", () => {
  it("garde le plan sans données ni jetons, et le relit après un redémarrage", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "recents-"));
    const fichier = path.join(dir, "mur-recents.json");
    const r = new RecentsMur({ fichier });
    const a = r.ajouter("m1", "Quel temps ?", PLAN)!;
    expect(a.pieces).toEqual([{ type: "meteo", ref: { lieu: "maison" } }]);
    expect(fs.readFileSync(fichier, "utf8")).not.toContain("jjjj");
    expect(fs.statSync(fichier).mode & 0o777).toBe(0o600);
    expect(new RecentsMur({ fichier }).liste("m1")[0]).toMatchObject({ id: a.id, question: "Quel temps ?", phrase: "Voici la météo." });
    expect(new RecentsMur({ fichier }).liste("autre")).toEqual([]);
  });

  it("n'en garde que 7 jours, sauf les épinglées ; 6 épingles au plus", () => {
    let t = Date.UTC(2026, 11, 1);
    const r = new RecentsMur({ now: () => t });
    const vieux = r.ajouter("m1", "a", PLAN)!;
    const epingle = r.ajouter("m1", "b", PLAN)!;
    expect(r.epingler("m1", epingle.id, true)).toBe(true);
    t += 8 * 86_400_000;
    expect(r.liste("m1").map((x) => x.id)).toEqual([epingle.id]);
    expect(r.lire("m1", vieux.id)).toBeUndefined();
    for (let i = 0; i < EPINGLES_MAX - 1; i++) r.epingler("m1", r.ajouter("m1", `q${i}`, PLAN)!.id, true);
    expect(r.epingler("m1", r.ajouter("m1", "trop", PLAN)!.id, true)).toBe(false);
    expect(r.epingles("m1")).toHaveLength(EPINGLES_MAX);
  });

  it("remplace la même question, oublie, et respecte le plafond", () => {
    const r = new RecentsMur();
    const a = r.ajouter("m1", "Quel temps ?", PLAN)!;
    r.epingler("m1", a.id, true);
    const b = r.ajouter("m1", "quel temps ?", PLAN)!;
    expect(r.liste("m1")).toHaveLength(1);
    expect(r.liste("m1")[0]).toMatchObject({ id: b.id, epingle: true });
    expect(r.oublier("m1", b.id)).toBe(true);
    expect(r.oublier("m1", b.id)).toBe(false);
    for (let i = 0; i < RECENTS_MAX + 5; i++) r.ajouter("m1", `q${i}`, PLAN);
    expect(r.liste("m1")).toHaveLength(RECENTS_MAX);
    expect(r.ajouter("m1", "rien", { phrase: "x", pieces: [piece("question")] })).toBeUndefined();
  });
});
