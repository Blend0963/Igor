import { afterEach, describe, expect, it, vi } from "vitest";
import type { HomeAssistantClient } from "../ha/client.js";
import { NotesStore } from "../notes/store.js";
import { setNotesAccess } from "./notes-outils.js";
import { handleToolCall, type ToolContext } from "./tool-handler.js";

const ha = {} as HomeAssistantClient;
const REACH = { mayCall: () => true, mayRead: () => true };

describe("Les outils des notes dans le gestionnaire commun", () => {
  afterEach(() => {
    setNotesAccess(undefined);
    vi.restoreAllMocks();
  });

  it("refusés sans la personne du tour, à un appareil borné, à une tâche, même si le modèle les nomme", async () => {
    const store = new NotesStore();
    setNotesAccess({ store });
    store.creer("camille", { corps: "# Ouverte\nx", igor: "lecture" }, "site");
    for (const ctx of [{}, { fromDevice: REACH, notesPour: "camille" }, { unattended: true, notesPour: "camille" }] as ToolContext[]) {
      const out = (await handleToolCall(ha, "notes_chercher", {}, ctx)) as { error?: string };
      expect(out.error, JSON.stringify(ctx)).toMatch(/Notes are only reachable/);
    }
  });

  it("lire une note est une lecture privée : plus de web ni d'envoi ensuite ; le journal ne porte aucun mot de la note", async () => {
    const store = new NotesStore();
    setNotesAccess({ store });
    store.creer("camille", { corps: "# Travaux\nle code du coffre est 4321", igor: "lecture" }, "site");
    const lignes: string[] = [];
    vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => { lignes.push(a.map(String).join(" ")); });
    const ctx: ToolContext = { notesPour: "camille" };
    const out = (await handleToolCall(ha, "notes_lire", { note: "Travaux coffre" }, ctx)) as { texte?: string; error?: string };
    expect(out.texte ?? out.error).toBeTruthy();
    const lu = (await handleToolCall(ha, "notes_lire", { note: "travaux" }, ctx)) as { texte: string };
    expect(lu.texte).toContain("4321");
    expect(ctx.lecturePrivee).toBe(true);
    const web = (await handleToolCall(ha, "web_search", { query: "4321" }, ctx)) as { error?: string };
    expect(web.error).toBeTruthy();
    expect(lignes.join("\n")).not.toMatch(/4321|coffre|Travaux/);
  });
});

describe("L'outil musiques_reconnues dans le gestionnaire commun", () => {
  it("lire les musiques reconnues est une lecture privée : plus de web ni d'envoi ensuite ; le journal sans titre", async () => {
    const { ReconnuesStore } = await import("../musique/reconnues.js");
    const { setReconnuesAccess } = await import("./musiques-reconnues-outil.js");
    const store = new ReconnuesStore();
    store.ranger("camille", { titre: "Chanson Secrète", artiste: "Artiste", album: null, dureeS: null, deezer: null }, "telephone");
    setReconnuesAccess({ store, fuseau: () => "Europe/Paris" });
    const lignes: string[] = [];
    vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => { lignes.push(a.map(String).join(" ")); });
    try {
      const ctx: ToolContext = { notesPour: "camille" };
      const out = (await handleToolCall(ha, "musiques_reconnues", {}, ctx)) as { morceaux: unknown[] };
      expect(out.morceaux).toHaveLength(1);
      expect(ctx.lecturePrivee).toBe(true);
      const web = (await handleToolCall(ha, "web_search", { query: "Chanson Secrète" }, ctx)) as { error?: string };
      expect(web.error).toBeTruthy();
      expect(lignes.join("\n")).not.toMatch(/Chanson|Secrète/);
    } finally {
      setReconnuesAccess(undefined);
    }
  });
});
