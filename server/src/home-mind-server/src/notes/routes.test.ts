import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { banc, type Banc } from "../site/coeur-test-kit.js";
import { mountNotes } from "./routes.js";
import { NotesStore } from "./store.js";

const PROPRIO = ["camille", "admins"] as const;
const FAMILLE = ["lea", "famille"] as const;
const INVITE = ["zoe", "invites"] as const;
const TEL_CAMILLE = "aaaaaaaaaaaaaaaaaaaaaaaa";
const TEL_LEA = "bbbbbbbbbbbbbbbbbbbbbbbb";
const AUTORADIO = "cccccccccccccccccccccccc";
const TEL_SANS_PROPRIETAIRE = "eeeeeeeeeeeeeeeeeeeeeeee";

describe("Notes : les routes des deux portes", () => {
  let b: Banc;
  let store: NotesStore;
  const journal: string[] = [];

  beforeAll(async () => {
    b = await banc((router, porte) => mountNotes(router, { store: () => store, proprietaire: () => "camille", log: (l) => journal.push(l) }, porte));
  });
  afterAll(() => b.close());
  beforeEach(() => {
    store = new NotesStore();
    journal.length = 0;
  });
  const site = (m: string, p: string, body?: unknown, qui: readonly [string, string] = PROPRIO) => b.site(m, p, qui[0], qui[1], body);
  const json = async (r: globalThis.Response) => (await r.json()) as Record<string, any>;

  it("crée, liste, lit, modifie, supprime et restaure une note ; le journal ne porte jamais le texte", async () => {
    const r = await site("POST", "/notes", { corps: "# Banque secrète\nQuestions" });
    expect(r.status).toBe(200);
    const { note } = await json(r);
    expect(note).toMatchObject({ titre: "Banque secrète", igor: "fermee", version: 1 });
    expect((await json(await site("GET", "/notes"))).notes).toHaveLength(1);
    const p = await json(await site("PUT", `/notes/${note.id}`, { corps: "# Banque secrète\nQuestions\nUne de plus", base: 1 }));
    expect(p).toMatchObject({ fusion: "aucune", note: { version: 2 } });
    expect((await site("DELETE", `/notes/${note.id}`)).status).toBe(200);
    expect((await site("GET", `/notes/${note.id}`)).status).toBe(200);
    expect((await json(await site("GET", "/notes"))).notes).toHaveLength(0);
    expect((await json(await site("POST", `/notes/${note.id}/restaurer`))).note.supprimee).toBeUndefined();
    expect(journal.join("\n")).not.toMatch(/Banque|secrète|Questions/);
    expect(journal.some((l) => l.includes("[notes]"))).toBe(true);
  });

  it("le téléphone de la personne voit les mêmes notes que le site ; la note d'un autre répond 404", async () => {
    const { note } = await json(await site("POST", "/notes", { corps: "# À moi" }));
    expect((await json(await b.app("GET", "/notes", TEL_CAMILLE))).notes.map((n: { id: string }) => n.id)).toEqual([note.id]);
    expect((await b.app("GET", `/notes/${note.id}`, TEL_LEA)).status).toBe(404);
    expect((await site("GET", `/notes/${note.id}`, undefined, FAMILLE)).status).toBe(404);
    expect((await site("PUT", `/notes/${note.id}`, { corps: "x", base: 1 }, FAMILLE)).status).toBe(404);
  });

  it("refuse un invité, un rôle d'appareil sans droit, un appareil sans propriétaire, un geste sans X-Igor-Site", async () => {
    expect((await site("GET", "/notes", undefined, INVITE)).status).toBe(403);
    expect((await b.app("GET", "/notes", AUTORADIO)).status).toBe(403);
    expect((await b.app("GET", "/notes", TEL_SANS_PROPRIETAIRE)).status).toBe(403);
    expect((await b.site("POST", "/notes", "camille", "admins", { corps: "x" }, false)).status).toBe(400);
  });

  it("le PC (rôle bureau) parle à Igor mais ne lit ni n'écrit les notes de son propriétaire : une clé volée n'y donne pas accès", async () => {
    const PC = "ffffffffffffffffffffffff";
    const { note } = await json(await site("POST", "/notes", { corps: "# Privé\nRien pour le PC" }));
    expect((await b.app("GET", "/notes", PC)).status).toBe(403);
    expect((await b.app("GET", `/notes/${note.id}`, PC)).status).toBe(403);
    expect((await b.app("POST", "/notes", PC, { corps: "# Du PC" })).status).toBe(403);
    expect((await b.app("DELETE", `/notes/${note.id}`, PC)).status).toBe(403);
    expect((await json(await site("GET", "/notes"))).notes).toHaveLength(1);
  });

  it("la liste de courses commune : chacun ajoute (sans doublon) et coche ; seul l'auteur ouvre à Igor", async () => {
    const { note } = await json(await site("POST", "/notes", { corps: "# Courses\n", sorte: "liste", commune: true, igor: "ajout" }));
    const o = await json(await b.app("POST", `/notes/${note.id}/ops`, TEL_LEA, { ops: [{ op: "ajoute", texte: "lait" }, { op: "ajoute", texte: "des œufs" }] }));
    expect(o.ajoutes).toEqual(["Lait", "Œufs"]);
    const d = await json(await site("POST", `/notes/${note.id}/dicter`, { phrase: "deux litres de lait et du pain" }, FAMILLE));
    expect(d.ajoutes).toEqual(["Pain"]);
    expect(d.deja).toEqual(["Lait (2 L)"]);
    expect((await site("PATCH", `/notes/${note.id}`, { igor: "fermee" }, FAMILLE)).status).toBe(403);
    expect((await site("PATCH", `/notes/${note.id}`, { epinglee: true }, FAMILLE)).status).toBe(200);
    expect((await site("DELETE", `/notes/${note.id}`, undefined, FAMILLE)).status).toBe(403);
  });

  it("hors ligne : la création rejouée ne double pas, un envoi en retard est fusionné ou copié", async () => {
    const id = "a1b2c3d4-0000-4000-8000-000000000001";
    const a = await json(await b.app("POST", "/notes", TEL_CAMILLE, { id, corps: "# Noël\nidée" }));
    const bis = await json(await b.app("POST", "/notes", TEL_CAMILLE, { id, corps: "# Noël\nidée" }));
    expect([a.deja, bis.deja]).toEqual([false, true]);
    await site("PUT", `/notes/${id}`, { corps: "# Noël\nidée A", base: 1 });
    const c = await json(await b.app("PUT", `/notes/${id}`, TEL_CAMILLE, { corps: "# Noël\nidée B", base: 1 }));
    expect(c.fusion).toBe("copie");
    expect(c.copie.titre).toMatch(/^Noël \(conflit, téléphone, /);
  });

  it("refuse un corps mal formé, une clé inconnue, une note trop longue", async () => {
    expect((await site("POST", "/notes", { corps: 3 })).status).toBe(400);
    expect((await site("POST", "/notes", { corps: "x", inconnu: true })).status).toBe(400);
    expect((await site("POST", "/notes", { corps: "x", igor: "tout" })).status).toBe(400);
    expect((await site("POST", "/notes", { corps: "x".repeat(101 * 1024) })).status).toBe(413);
    expect((await site("GET", "/notes/..%2F..")).status).toBe(404);
  });

  it("les versions, et revenir à une version (« Annuler ce qu'Igor a ajouté »)", async () => {
    const { note } = await json(await site("POST", "/notes", { corps: "a" }));
    await site("PUT", `/notes/${note.id}`, { corps: "a\nb", base: 1 });
    expect((await json(await site("GET", `/notes/${note.id}/versions`))).versions.map((v: { version: number }) => v.version)).toEqual([2, 1]);
    expect((await json(await site("POST", `/notes/${note.id}/revenir`, { version: 1 }))).note).toMatchObject({ corps: "a", version: 3 });
  });

  it("lister « depuis » donne aussi l'heure du cœur, pour la prochaine synchronisation", async () => {
    await site("POST", "/notes", { corps: "a" });
    const r = await json(await b.app("GET", "/notes?depuis=0", TEL_CAMILLE));
    expect(r.notes).toHaveLength(1);
    expect(typeof r.maintenant).toBe("number");
    expect((await b.app("GET", "/notes?depuis=abc", TEL_CAMILLE)).status).toBe(400);
  });
});
