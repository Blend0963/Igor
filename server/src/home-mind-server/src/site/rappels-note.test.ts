import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mountRappels } from "./rappels-routes.js";
import { banc, APPAREILS_BANC, ROLES_BANC, type Banc } from "./coeur-test-kit.js";
import { livraisonRappels, livrerAlerteAgenda, type RappelsDeps } from "./rappels.js";
import { ligneNote } from "./rappels-note.js";
import { Scheduler } from "../jobs/scheduler.js";
import { NotesStore } from "../notes/store.js";
import type { IChatEngine } from "../llm/interface.js";

const PROPRIO = ["camille", "admins"] as const;
const FAMILLE = ["lea", "famille"] as const;
const TEL_CAMILLE = "aaaaaaaaaaaaaaaaaaaaaaaa";
const TEL_LEA = "bbbbbbbbbbbbbbbbbbbbbbbb";
const JOUR = 86_400_000;

describe("Rappels attachés à une note", () => {
  let b: Banc;
  let scheduler: Scheduler;
  let notes: NotesStore;
  const notifies: Array<{ to: string; title: string; text: string; ouvre?: string }> = [];
  const pousses: Array<{ owner: string; sorte?: string; titre?: string; texte?: string }> = [];
  const repli = vi.fn().mockResolvedValue(undefined);
  let deps: RappelsDeps;

  beforeAll(async () => {
    scheduler = new Scheduler({ llm: { chat: vi.fn() } as unknown as IChatEngine, notify: vi.fn().mockResolvedValue(undefined), timeZone: async () => "Europe/Paris" });
    deps = {
      scheduler,
      proprietaire: () => "camille",
      appareils: { list: () => APPAREILS_BANC },
      roles: ROLES_BANC,
      messages: { notify: (to, title, text, _extra, ouvre) => { notifies.push({ to, title, text, ...(ouvre ? { ouvre } : {}) }); return 1; } },
      autoradio: { pousser: (owner, d) => { pousses.push({ owner: owner!, sorte: d.sorte, titre: d.titre, texte: d.texte }); return 1; } },
      repli,
      notes: () => notes,
      log: () => {},
    };
    b = await banc((router, porte) => mountRappels(router, deps, porte));
  });
  afterAll(() => b.close());
  beforeEach(() => {
    notes = new NotesStore();
    notifies.length = 0;
    pousses.length = 0;
    repli.mockClear();
  });

  const site = (m: string, p: string, body?: unknown, qui: readonly [string, string] = PROPRIO) => b.site(m, p, qui[0], qui[1], body);
  const demain = () => Date.now() + JOUR;
  const courses = () => notes.creer("camille", { corps: "# Courses\n- [ ] lait\n- [ ] œufs secrets\n- [x] pain\n", sorte: "liste" }, "site").note;

  it("crée un rappel avec une note de la personne ; K5 rend `note` ; l'essai dit le compte, jamais les éléments", async () => {
    const n = courses();
    const r = await site("POST", "/rappels", { texte: "Les courses", quand: demain(), note: n.id });
    expect(r.status).toBe(200);
    const { id } = (await r.json()) as { id: string };
    expect(scheduler.get(id)?.note).toBe(n.id);
    const liste = (await (await site("GET", "/rappels")).json()) as { rappels: Array<{ id: string; note?: string }> };
    expect(liste.rappels.find((x) => x.id === id)?.note).toBe(n.id);
    await site("POST", `/rappels/${id}/essai`);
    expect(notifies).toEqual([{ to: TEL_CAMILLE, title: "⏰ Rappel (essai)", text: "Les courses\nCourses : 2 articles", ouvre: `note/${n.id}` }]);
    expect(JSON.stringify(notifies)).not.toMatch(/lait|œufs|pain/);
  });

  it("refuse la note d'un autre, une note inconnue ou à la corbeille, une note sur une tâche", async () => {
    const aLea = notes.creer("lea", { corps: "# Secret de Léa" }, "site").note;
    expect((await site("POST", "/rappels", { texte: "x", quand: demain(), note: aLea.id })).status).toBe(400);
    expect((await site("POST", "/rappels", { texte: "x", quand: demain(), note: "inconnue-0000" })).status).toBe(400);
    const n = courses();
    notes.supprimer("camille", n.id);
    expect((await site("POST", "/rappels", { texte: "x", quand: demain(), note: n.id })).status).toBe(400);
    const m = notes.creer("camille", { corps: "# Ok" }, "site").note;
    expect((await site("POST", "/rappels", { texte: "x", quand: demain(), note: m.id, sorte: "tache" })).status).toBe(400);
    expect((await site("POST", "/rappels", { texte: "x", quand: demain(), note: "../../etc" })).status).toBe(400);
  });

  it("un rappel commun ne porte qu'une note commune", async () => {
    const privee = notes.creer("camille", { corps: "# À moi" }, "site").note;
    expect((await site("POST", "/rappels", { texte: "x", quand: demain(), commun: true, note: privee.id })).status).toBe(400);
    const commune = notes.creer("camille", { corps: "# Maison\n- [ ] sel\n", sorte: "liste", commune: true }, "site").note;
    const { id } = (await (await site("POST", "/rappels", { texte: "Courses de la maison", quand: demain(), commun: true, note: commune.id })).json()) as { id: string };
    await site("POST", `/rappels/${id}/essai`);
    // Les deux téléphones : la liste commune se lit par chacun.
    expect(notifies.map((x) => [x.to, x.text, x.ouvre])).toEqual(expect.arrayContaining([
      [TEL_CAMILLE, "Courses de la maison\nMaison : 1 article", `note/${commune.id}`],
      [TEL_LEA, "Courses de la maison\nMaison : 1 article", `note/${commune.id}`],
    ]));
    // Léa voit le lien dans la liste.
    const lea = (await (await site("GET", "/rappels", undefined, FAMILLE)).json()) as { rappels: Array<{ id: string; note?: string }> };
    expect(lea.rappels.find((x) => x.id === id)?.note).toBe(commune.id);
  });

  it("modifier : attacher, changer, détacher (null)", async () => {
    const { id } = (await (await site("POST", "/rappels", { texte: "x", quand: demain() })).json()) as { id: string };
    const n = notes.creer("camille", { corps: "# Devis" }, "site").note;
    expect((await site("PATCH", `/rappels/${id}`, { note: n.id })).status).toBe(200);
    expect(scheduler.get(id)?.note).toBe(n.id);
    const aLea = notes.creer("lea", { corps: "# Pas à vous" }, "site").note;
    expect((await site("PATCH", `/rappels/${id}`, { note: aLea.id })).status).toBe(400);
    expect((await site("PATCH", `/rappels/${id}`, { note: null })).status).toBe(200);
    expect(scheduler.get(id)?.note).toBeUndefined();
  });

  it("à la livraison : note supprimée ou d'un autre → le rappel part sans lien ; note privée → « Note privée »", async () => {
    const livrer = livraisonRappels(deps);
    const n = notes.creer("camille", { corps: "# Plombier\nappeler avant midi" }, "site").note;
    const base = { id: "z1", userId: "camille", kind: "reminder" as const, text: "Plombier", schedule: { type: "once" as const, at: "" }, nextRunAt: "", createdAt: "", where: ["telephone" as const, "autoradio" as const] };
    await livrer({ ...base, note: n.id }, "⏰ Rappel", "Plombier");
    expect(notifies[0]).toEqual({ to: TEL_CAMILLE, title: "⏰ Rappel", text: "Plombier\nPlombier", ouvre: `note/${n.id}` });
    expect(pousses[0]).toMatchObject({ owner: "camille", sorte: "maison", texte: "Plombier\nPlombier" });
    notes.supprimer("camille", n.id);
    notifies.length = 0;
    await livrer({ ...base, note: n.id }, "⏰ Rappel", "Plombier");
    expect(notifies[0]).toEqual({ to: TEL_CAMILLE, title: "⏰ Rappel", text: "Plombier" });
    const aLea = notes.creer("lea", { corps: "# Léa" }, "site").note;
    notifies.length = 0;
    await livrer({ ...base, note: aLea.id }, "⏰ Rappel", "Plombier");
    expect(notifies[0]).toEqual({ to: TEL_CAMILLE, title: "⏰ Rappel", text: "Plombier" });
    const locale = notes.creer("camille", { corps: "# Banque\n- [ ] code", sorte: "liste", local: true }, "site").note;
    notifies.length = 0;
    await livrer({ ...base, note: locale.id }, "⏰ Rappel", "Plombier");
    expect(notifies[0].text).toBe("Plombier\nNote privée");
  });

  it("la ligne d'une note : liste sans titre → « Liste », jamais un élément ; 1 article ; aucun", () => {
    const sansTitre = notes.creer("camille", { corps: "- [ ] caviar\n- [ ] truffes\n", sorte: "liste" }, "site").note;
    expect(ligneNote(sansTitre)).toBe("Liste : 2 articles");
    const un = notes.creer("camille", { corps: "# Bricolage\n- [ ] vis\n- [x] clous\n", sorte: "liste" }, "site").note;
    expect(ligneNote(un)).toBe("Bricolage : 1 article");
    const vide = notes.creer("camille", { corps: "# Vide\n- [x] fait\n", sorte: "liste" }, "site").note;
    expect(ligneNote(vide)).toBe("Vide : rien à prendre");
  });

  it("l'alerte d'agenda passe par le même chemin : téléphones avec `ouvre`, autoradio en « conseil », jamais le repli", async () => {
    const ouvre = "agenda/0b5c9a3e-6f1d-4c2a-9e7b-1a2b3c4d5e6f_1765443600000";
    expect(await livrerAlerteAgenda(deps, "camille", { titre: "Rendez-vous dans 15 min", texte: "Dentiste · Centre", ouvre })).toBe(true);
    expect(notifies).toEqual([{ to: TEL_CAMILLE, title: "Rendez-vous dans 15 min", text: "Dentiste · Centre", ouvre }]);
    expect(pousses).toEqual([{ owner: "camille", sorte: "conseil", titre: "Rendez-vous dans 15 min", texte: "Dentiste · Centre" }]);
    // Personne pour la recevoir : aucun repli (l'alerte n'est pas un rappel du propriétaire).
    const vide = { ...deps, appareils: { list: () => [] } };
    notifies.length = 0;
    await livrerAlerteAgenda(vide, "camille", { titre: "T", texte: "x" });
    expect(repli).not.toHaveBeenCalled();
  });
});
