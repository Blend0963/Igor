import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleHomeTool } from "./home-tools.js";
import { setNotesAccess } from "./notes-outils.js";
import { HOME_EXTRA_TOOLS } from "./tool-definitions.js";
import { NotesStore } from "../notes/store.js";
import { Scheduler, setScheduler } from "../jobs/scheduler.js";
import type { IChatEngine } from "./interface.js";
import type { HomeAssistantClient } from "../ha/client.js";

describe("schedule_task avec une note (« rappelle-moi les courses dans 2 h »)", () => {
  let store: NotesStore;
  let scheduler: Scheduler;
  let courses: string, fermee: string, aLea: string;
  const ha = {} as HomeAssistantClient;
  const appel = (input: Record<string, unknown>, ctx: Record<string, unknown> = { ownerId: "alex", notesPour: "alex" }) =>
    handleHomeTool(ha, "schedule_task", { kind: "reminder", text: "les courses", in_hours: 2, ...input }, ctx) as Promise<Record<string, any>>;

  beforeEach(() => {
    store = new NotesStore();
    setNotesAccess({ store });
    scheduler = new Scheduler({ llm: {} as IChatEngine, notify: vi.fn(), timeZone: async () => "Europe/Paris" });
    setScheduler(scheduler);
    courses = store.creer("alex", { corps: "# Courses\n- [ ] lait", sorte: "liste", igor: "ajout" }, "site").note.id;
    fermee = store.creer("alex", { corps: "# Banque" }, "site").note.id;
    aLea = store.creer("lea", { corps: "# À Léa", igor: "lecture" }, "site").note.id;
  });
  afterEach(() => setNotesAccess(undefined));

  it("la définition de l'outil prend `note`, facultatif", () => {
    const def = HOME_EXTRA_TOOLS.find((t) => t.name === "schedule_task")!;
    expect(Object.keys(def.parameters.properties as object)).toContain("note");
    expect(def.parameters.required).toEqual(["kind", "text"]);
  });

  it("attache une note ouverte à Igor, par son identifiant", async () => {
    const r = await appel({ note: courses });
    expect(r.success).toBe(true);
    expect(r.note).toBe("Courses");
    expect(scheduler.list("alex")[0].note).toBe(courses);
  });

  it("une note fermée à Igor, d'un autre ou inconnue ne peut pas être attachée par Igor ; rien n'est créé", async () => {
    for (const n of [fermee, aLea, "inconnue-123"]) {
      const r = await appel({ note: n });
      expect(r.error).toBeTruthy();
      expect(JSON.stringify(r)).not.toContain("Banque");
    }
    expect(scheduler.list("alex")).toHaveLength(0);
  });

  it("hors du tour de la personne (pas de `notesPour`), ou pour une tâche : refusé", async () => {
    expect((await appel({ note: courses }, { ownerId: "alex" })).error).toBeTruthy();
    expect((await appel({ note: courses, kind: "task" })).error).toBeTruthy();
    expect(scheduler.list("alex")).toHaveLength(0);
  });

  it("sans note, rien ne change", async () => {
    const r = await appel({}, { ownerId: "alex" });
    expect(r.success).toBe(true);
    expect(scheduler.list("alex")[0].note).toBeUndefined();
  });
});
