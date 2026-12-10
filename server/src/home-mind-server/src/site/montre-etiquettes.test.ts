import express from "express";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import { Carnets, CarnetMontre } from "./montre-carnet.js";
import { createSiteRouter } from "./router.js";
import { lireSeance } from "./montre-contrat.js";
import { CATEGORIES, NOM_MAX, categorieDuSport, lireEtiquette, nettoyerNom } from "./montre-etiquettes.js";
import { seance, seanceSalle } from "./montre-test-kit.js";

// Demande 9 du 10 décembre : une séance se renomme et se range dans une catégorie. Tout est inventé.
const ROLES = parseRoles({ roles: [
  { name: "proprietaire", groups: ["admins"], read: ["*"] },
  { name: "telephone", device: true, admin: true, phone: "tout", read: ["*"] },
  { name: "mur", device: true, admin: true, read: ["*"] },
] });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Lu = any;
const ID = "s-3999999999-1100000000";

describe("les étiquettes d'une séance : règles pures", () => {
  it("une liste courte et fixe de catégories, déduite du sport de la montre par défaut", () => {
    expect(CATEGORIES).toEqual(["course", "velo", "randonnee", "marche", "natation", "musculation", "autre"]);
    expect(categorieDuSport("course")).toBe("course");
    expect(categorieDuSport("trail")).toBe("course");
    expect(categorieDuSport("velo")).toBe("velo");
    expect(categorieDuSport("vtt")).toBe("velo");
    expect(categorieDuSport("randonnee")).toBe("randonnee");
    expect(categorieDuSport("marche")).toBe("marche");
    expect(categorieDuSport("natation")).toBe("natation");
    expect(categorieDuSport("salle")).toBe("musculation");
    expect(categorieDuSport("autre")).toBe("autre");
    expect(categorieDuSport("inconnu")).toBe("autre");
  });

  it("un nom nettoyé : invisibles et contrôles retirés, espaces resserrées, coupé à 60, vide = aucun nom", () => {
    expect(nettoyerNom("  Bords​ du\tlac\n ")).toBe("Bords du lac");
    expect(nettoyerNom("‮abc‬")).toBe("abc");
    expect(nettoyerNom("   ")).toBeNull();
    expect(nettoyerNom("​‏")).toBeNull();
    const long = "é".repeat(200);
    expect(nettoyerNom(long)).toBe("é".repeat(NOM_MAX));
    // Un émoji n'est jamais coupé en deux.
    const emoji = "a".repeat(NOM_MAX - 1) + "🏃x";
    expect([...nettoyerNom(emoji)!]).toHaveLength(NOM_MAX);
    expect(nettoyerNom(emoji)!.endsWith("🏃")).toBe(true);
  });

  it("la lecture est stricte : clés inconnues, catégorie hors liste, corps vide ou trop long refusés", () => {
    expect(lireEtiquette({ nom: "Col du Plan" })).toEqual({ nom: "Col du Plan" });
    expect(lireEtiquette({ categorie: "velo" })).toEqual({ categorie: "velo" });
    expect(lireEtiquette({ nom: null, categorie: null })).toEqual({ nom: null, categorie: null });
    expect(lireEtiquette({ nom: "   " })).toEqual({ nom: null });
    expect(lireEtiquette({})).toBeUndefined();
    expect(lireEtiquette({ nom: "x", sport: "velo" })).toBeUndefined();
    expect(lireEtiquette({ categorie: "Vélo" })).toBeUndefined();
    expect(lireEtiquette({ nom: 12 })).toBeUndefined();
    expect(lireEtiquette({ nom: "x".repeat(2000) })).toBeUndefined();
    expect(lireEtiquette(null)).toBeUndefined();
    expect(lireEtiquette([])).toBeUndefined();
  });
});

describe("les étiquettes dans le carnet", () => {
  it("sans étiquette : aucun nom, la catégorie du sport ; puis gardées, relues partout, retirées par null", () => {
    const c = new CarnetMontre(":memory:");
    c.ecrireSeance(lireSeance(seance())!);
    c.ecrireSeance(lireSeance(seanceSalle())!);
    expect(c.lireSeance(ID)).toMatchObject({ nom: null, categorie: "course" });
    expect(c.lireSeances(Number.MAX_SAFE_INTEGER, 10).map((s) => s.categorie).sort()).toEqual(["course", "musculation"]);

    expect(c.ecrireEtiquette(ID, { nom: "Bords du lac", categorie: "randonnee" })).toEqual({ nom: "Bords du lac", categorie: "randonnee" });
    expect(c.lireSeance(ID)).toMatchObject({ nom: "Bords du lac", categorie: "randonnee", sport: "course" });
    expect(c.lireSeances(Number.MAX_SAFE_INTEGER, 10).find((s) => s.id === ID)).toMatchObject({ nom: "Bords du lac", categorie: "randonnee" });

    // Un champ absent ne change pas ; null rend la valeur par défaut.
    expect(c.ecrireEtiquette(ID, { nom: "Tour du lac" })).toEqual({ nom: "Tour du lac", categorie: "randonnee" });
    expect(c.ecrireEtiquette(ID, { categorie: null })).toEqual({ nom: "Tour du lac", categorie: "course" });
    expect(c.ecrireEtiquette(ID, { nom: null })).toEqual({ nom: null, categorie: "course" });
    expect(c.ecrireEtiquette("s-absente", { nom: "x" })).toBeUndefined();
  });

  it("effacer la séance (ou tout) efface son étiquette", () => {
    const c = new CarnetMontre(":memory:");
    c.ecrireSeance(lireSeance(seance())!);
    c.ecrireEtiquette(ID, { nom: "Bords du lac" });
    c.effacerSeance(ID);
    c.ecrireSeance(lireSeance(seance())!);
    expect(c.lireSeance(ID)?.nom).toBeNull();
    c.ecrireEtiquette(ID, { nom: "Bords du lac" });
    c.effacerTout();
    c.ecrireSeance(lireSeance(seance())!);
    expect(c.lireSeance(ID)?.nom).toBeNull();
  });
});

let ouvert: Bench | undefined;
afterEach(() => { ouvert?.close(); ouvert = undefined; });

describe("renommer une séance : POST /montre/seance/:id/nom", () => {
  it("le téléphone de la personne renomme et range ; le journal ne dit jamais le nom", async () => {
    const lignes: string[] = [];
    const carnets = new Carnets({ fuseau: () => "Europe/Paris" });
    const b = await bench(ROLES, { log: (l) => lignes.push(l), montre: { carnets, fuseau: () => "Europe/Paris" } });
    ouvert = b;
    const tel = await b.device("telephone");
    expect((await tel("POST", "/montre/seance", seance())).status).toBe(200);
    const r = await tel("POST", `/montre/seance/${ID}/nom`, { nom: "Bords du lac secret", categorie: "randonnee" });
    expect(r.status).toBe(200);
    expect(await r.json() as Lu).toEqual({ ok: true, nom: "Bords du lac secret", categorie: "randonnee" });
    const l = await (await tel("GET", "/montre/seances")).json() as Lu;
    expect(l.seances[0]).toMatchObject({ nom: "Bords du lac secret", categorie: "randonnee" });
    expect((await (await tel("GET", `/montre/seance/${ID}`)).json() as Lu).nom).toBe("Bords du lac secret");
    expect(lignes.join("\n")).not.toContain("secret");
    expect(lignes.join("\n")).toContain("séance renommée");

    expect((await tel("POST", `/montre/seance/${ID}/nom`, { categorie: "ski" })).status).toBe(400);
    expect((await tel("POST", `/montre/seance/${ID}/nom`, {})).status).toBe(400);
    expect((await tel("POST", "/montre/seance/s-inconnue/nom", { nom: "x" })).status).toBe(404);
    expect((await tel("POST", "/montre/seance/S..x/nom", { nom: "x" })).status).not.toBe(200);
    // Un autre rôle d'appareil (le mur) : refusé, comme toute la montre.
    const mur = await b.device("mur");
    expect((await mur("POST", `/montre/seance/${ID}/nom`, { nom: "x" })).status).toBe(403);
    // Le téléphone d'une autre personne ne voit pas cette séance.
    const autre = await b.device("telephone", "Autre", "dominique");
    expect((await autre("POST", `/montre/seance/${ID}/nom`, { nom: "x" })).status).toBe(404);
  });

  it("le navigateur aussi (X-Igor-Site exigé), pour la personne connectée seulement", async () => {
    const carnets = new Carnets({ fuseau: () => "Europe/Paris" });
    carnets.pour("camille").ecrireSeance(lireSeance(seance())!);
    const app = express();
    app.use("/site/api", createSiteRouter({ roles: ROLES, trustedProxies: ["127.0.0.1"], ha: { states: async () => [], call: async () => ({}) } as never, montre: { carnets, fuseau: () => "Europe/Paris" }, log: () => {} }));
    const s = app.listen(0, "127.0.0.1");
    await new Promise((r) => s.once("listening", r));
    const base = `http://127.0.0.1:${(s.address() as AddressInfo).port}/site/api`;
    const send = (user: string, body: unknown, siteHeader = true) => fetch(`${base}/montre/seance/${ID}/nom`, { method: "POST", headers: { "remote-user": user, "remote-groups": "admins", "content-type": "application/json", ...(siteHeader ? { "x-igor-site": "1" } : {}) }, body: JSON.stringify(body) });
    try {
      expect((await send("camille", { nom: "Col du Plan" }, false)).status).toBe(400);
      expect((await send("dominique", { nom: "Col du Plan" })).status).toBe(404);
      const r = await send("camille", { nom: "Col du Plan", categorie: "velo" });
      expect(r.status).toBe(200);
      expect(carnets.pour("camille").lireSeance(ID)).toMatchObject({ nom: "Col du Plan", categorie: "velo" });
    } finally {
      s.close();
    }
  });
});
