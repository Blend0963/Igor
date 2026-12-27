/**
 * Les pages d'Igor en fenêtre (portable NixOS, 0.113.0) n'ajoutent AUCUNE route : le service du PC appelle, par la
 * porte signée des applications, les routes que le téléphone administrateur appelle déjà. Cet essai le tient :
 * pour chaque page du lot, un PC administrateur (`bureau` et `admin`) est admis comme le téléphone du même
 * propriétaire, un PC borné (`bureau` seul) reçoit 403, et la lecture des réglages ne rend jamais la valeur d'un
 * secret. Données inventées (« camille »).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseRoles } from "./roles.js";
import { bench, type Bench, type Send } from "./app-test-kit.js";
import { mountFils } from "./fils-routes.js";
import { Fils, FilsRegistre } from "./fils.js";
import { mountNotes } from "../notes/routes.js";
import { NotesStore } from "../notes/store.js";
import { mountMemoire } from "./memoire-routes.js";
import { fausseMemoire } from "./coeur-test-kit.js";
import { OrigineFaits } from "../memory/origine.js";
import { InMemoryConversationStore } from "../memory/conversation-memory.js";
import { RunningTurns } from "../api/running-turns.js";
import { mountActualites } from "./actualites-routes.js";
import { mountBourse } from "./bourse-routes.js";
import { mountCouts } from "./couts-routes.js";
import { Compteur } from "./couts.js";
import { ReglagesStore } from "../settings/store.js";
import { appReglagesCoeurRoutes } from "./reglages-coeur-routes.js";

const TOUT = [{ services: ["*"], entities: ["*"], bare: true }];
const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, talk: true, notify: true, read: ["*"], call: TOUT, phone: "tout", sendPosition: true },
  { name: "pc", device: true, bureau: true, admin: true, talk: true, notify: true, read: ["*"], call: TOUT },
  { name: "bureau", device: true, bureau: true, talk: true, notify: true, read: ["light.*"], call: [{ services: ["light.toggle"], entities: ["light.bureau"] }] },
] });
const json = async <T = Record<string, any>>(r: Response) => (await r.json()) as T;

describe("les routes des pages d'Igor en fenêtre, par la porte signée", () => {
  let b: Bench, tel: Send, pc: Send, borne: Send, store: ReglagesStore;

  beforeAll(async () => {
    const magasin = new InMemoryConversationStore();
    const notes = new NotesStore();
    store = new ReglagesStore({ dir: mkdtempSync(path.join(tmpdir(), "pages-pc-")), log: () => undefined, env: {} });
    expect(store.modifier({ proprietaire: "camille" }, "essai").ok).toBe(true);
    const lire = (cle: string) => store.valeur(cle);
    const reglagesCouts = { lire, ecrire: async (v: Record<string, unknown>, par: string) => { if (!store.modifier({ ...v }, par).ok) throw new Error("refusé"); } };
    const fils = new Fils({
      conversations: magasin, llm: { chat: async () => ({ response: "Bien reçu.", toolsUsed: [], factsLearned: 0 }) } as never, running: new RunningTurns(), registre: new FilsRegistre({}),
      memory: { clearUserFacts: async () => 1 }, proprietaire: () => "camille", log: () => {},
    });
    b = await bench(ROLES, {
      coeur: (router, bodyOf) => {
        appReglagesCoeurRoutes(router, { store, log: () => undefined, bodyOf });
        mountFils(router, fils, "app", () => {}, () => "camille");
        mountNotes(router, { store: () => notes, proprietaire: () => "camille", log: () => {} }, "app");
        mountMemoire(router, { memoire: fausseMemoire(), origines: new OrigineFaits(":memory:"), conversations: magasin, proprietaire: () => "camille", log: () => {} }, "app");
        mountActualites(router, { proprietaire: () => "camille", log: () => {}, actualites: async () => ({ titres: [{ titre: "Un titre inventé", source: "Journal fictif", lien: "https://exemple.invalid/a" }] }) as never }, "app");
        mountBourse(router, {
          proprietaire: () => "camille", log: () => {},
          serie: async (nom, periode) => ({ nom, symbole: "X", devise: "EUR", cours: 10, variation_pct: 1, ouvert: true, periode, points: [{ t: 1, o: 1, h: 1, l: 1, c: 1 }] }) as never,
          chercher: async (q) => [{ valeur: "FICT.PA", nom: q, place: "Paris", type: "action" }] as never,
          actus: async () => [{ titre: "Un titre inventé", source: "Journal fictif", quand: null, lien: "https://exemple.invalid/b" }],
        }, "app");
        mountCouts(router, { compteur: new Compteur({ reglages: reglagesCouts, log: () => undefined }), reglages: reglagesCouts, proprietaire: () => "camille", log: () => undefined }, "app");
      },
    });
    tel = await b.device("telephone", "Téléphone", "camille");
    pc = await b.device("pc", "Portable", "camille");
    borne = await b.device("bureau", "Poste borné", "camille");
  });
  afterAll(() => b.close());

  it("/me dit au service du PC s'il est administrateur : c'est d'après lui qu'il ouvre ou ferme les pages", async () => {
    expect((await json(await pc("GET", "/me"))).admin).toBe(true);
    expect((await json(await borne("GET", "/me"))).admin).not.toBe(true);
  });

  // La Bourse dit les valeurs que le propriétaire suit : fermée au PC borné par le site lui-même (0.113.0), sans rien
  // changer pour le téléphone ni pour le PC administrateur.
  const LECTURES = ["/fils", "/memoire", "/notes?depuis=0", "/actualites", "/couts", "/couts/tarifs", "/reglages/coeur",
    "/bourse", "/bourse/serie?nom=Fictive&periode=mois", "/bourse/chercher?q=fictive", "/bourse/actus?nom=Fictive"];

  it("chaque lecture du lot : le PC administrateur est admis comme le téléphone, le PC borné reçoit 403", async () => {
    for (const chemin of LECTURES) {
      const [duTel, duPc, duBorne] = [await tel("GET", chemin), await pc("GET", chemin), await borne("GET", chemin)];
      expect([chemin, duTel.status]).toEqual([chemin, 200]);
      expect([chemin, duPc.status]).toEqual([chemin, 200]);
      // Les actualités (des titres publics, rien de personnel) sont ouvertes par le site à tout appareil appairé ;
      // c'est le SERVICE du PC qui ferme toutes ses pages à un PC borné, d'après /me (bureau/igor_bureau/pages).
      expect([chemin, duBorne.status]).toEqual([chemin, chemin === "/actualites" ? 200 : 403]);
    }
  });

  it("les écritures du lot : mémoire, notes, fils, seuil d'alerte ; fermées au PC borné", async () => {
    const souvenir = await pc("POST", "/memoire", { texte: "Préfère le thé au café", categorie: "preference" });
    expect(souvenir.status).toBeLessThan(300);
    const idSouvenir = (await json(souvenir)).id as string;
    expect((await pc("PATCH", `/memoire/${idSouvenir}`, { texte: "Préfère le thé vert" })).status).toBeLessThan(300);
    expect((await borne("POST", "/memoire", { texte: "Depuis le poste borné", categorie: "preference" })).status).toBe(403);
    expect((await borne("DELETE", `/memoire/${idSouvenir}`)).status).toBe(403);

    const note = await json(await pc("POST", "/notes", { corps: "# Écrite du PC\n\n- [ ] une case" }));
    const id = note.note.id as string;
    const ecrite = await pc("PUT", `/notes/${id}`, { corps: "# Écrite du PC\n\n- [x] une case", base: note.note.version });
    expect(ecrite.status).toBe(200);
    expect((await json(await tel("GET", `/notes/${id}`))).note.corps).toContain("[x] une case");
    expect((await borne("PUT", `/notes/${id}`, { corps: "x", base: 2 })).status).toBe(403);
    expect((await pc("DELETE", `/notes/${id}`)).status).toBeLessThan(300);
    expect((await pc("POST", `/notes/${id}/restaurer`, {})).status).toBeLessThan(300);

    const fil = await json(await pc("POST", "/fils", {}));
    expect((await pc("PATCH", `/fils/${fil.id}`, { titre: "Renommé du PC", epingle: true })).status).toBeLessThan(300);
    expect(JSON.stringify(await json(await tel("GET", "/fils")))).toContain("Renommé du PC");
    expect((await borne("PATCH", `/fils/${fil.id}`, { titre: "x" })).status).toBe(403);
    expect((await borne("DELETE", `/fils/${fil.id}`)).status).toBe(403);
    expect((await pc("DELETE", `/fils/${fil.id}`)).status).toBeLessThan(300);

    expect((await pc("PUT", "/couts/alerte", { eur: 15 })).status).toBe(200);
    expect((await json(await tel("GET", "/couts"))).alerte).toBe(15);
    expect((await borne("PUT", "/couts/alerte", { eur: 1 })).status).toBe(403);
  });

  it("les actualités rendent des titres ; le lien ne sert qu'aux applications qui ouvrent un navigateur (la fenêtre du PC le jette)", async () => {
    const themes = (await json(await pc("GET", "/actualites"))).themes as { titres: { titre: string }[] }[];
    expect(themes.some((t) => t.titres.some((x) => x.titre === "Un titre inventé"))).toBe(true);
  });

  it("la lecture des réglages ne rend jamais la valeur d'un secret : seulement « reglee » ou « vide »", async () => {
    const r = await json(await pc("GET", "/reglages/coeur"));
    expect(Array.isArray(r.secretsSchema) && r.secretsSchema.length > 0).toBe(true);
    for (const v of Object.values(r.secrets as Record<string, unknown>)) expect(["reglee", "vide"]).toContain(v);
    // Aucune clé d'un secret ne figure parmi les valeurs ordinaires.
    const secrets = new Set((r.secretsSchema as { cle: string }[]).map((s) => s.cle));
    for (const cle of Object.keys(r.valeurs as Record<string, unknown>)) expect(secrets.has(cle)).toBe(false);
  });
});
