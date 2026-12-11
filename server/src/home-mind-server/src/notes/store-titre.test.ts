import { describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { NotesStore, type Note } from "./store.js";

describe("NotesStore : le titre d'Igor", () => {
  it("ajoute les colonnes à une base d'avant, sans rien perdre, et plusieurs fois sans erreur", () => {
    const chemin = path.join(mkdtempSync(path.join(tmpdir(), "notes-")), "notes.db");
    const db = new Database(chemin);
    db.exec(`CREATE TABLE notes (
        id TEXT PRIMARY KEY, proprietaire TEXT NOT NULL, commune INTEGER NOT NULL DEFAULT 0,
        sorte TEXT NOT NULL, corps TEXT NOT NULL, etiquettes TEXT NOT NULL DEFAULT '[]',
        epinglee INTEGER NOT NULL DEFAULT 0, igor TEXT NOT NULL DEFAULT 'fermee', local INTEGER NOT NULL DEFAULT 0,
        version INTEGER NOT NULL, cree INTEGER NOT NULL, modifiee INTEGER NOT NULL, par TEXT NOT NULL,
        conflit INTEGER NOT NULL DEFAULT 0, supprimee INTEGER)`);
    db.prepare("INSERT INTO notes (id, proprietaire, sorte, corps, version, cree, modifiee, par) VALUES ('ancienne1', 'alex', 'note', '# Vieille', 1, 1, 1, 'site')").run();
    db.close();
    const s1 = new NotesStore({ chemin });
    expect(s1.lire("alex", "ancienne1")?.titre).toBe("Vieille");
    s1.fermer();
    const s2 = new NotesStore({ chemin });
    const cols = (new Database(chemin).prepare("PRAGMA table_info(notes)").all() as Array<{ name: string }>).map((c) => c.name);
    expect(cols).toEqual(expect.arrayContaining(["titre_ia", "titre_ia_longueur"]));
    expect(s2.titreIaDe("ancienne1")).toEqual({ longueur: undefined, titre: undefined });
    s2.fermer();
  });

  it("le titre d'Igor s'affiche sans titre choisi ; modifiee avance, version ne bouge pas", () => {
    let t = 1000;
    const s = new NotesStore({ now: () => t });
    const n = s.creer("alex", { corps: "acheter un cadeau pour Léa avant samedi", igor: "lecture" }, "site").note;
    t = 1000; // même milliseconde : modifiee doit quand même avancer
    const apres = s.poserTitreIa(n.id, "Cadeau pour Léa", 39)!;
    expect(apres.titre).toBe("Cadeau pour Léa");
    expect(apres.version).toBe(1);
    expect(apres.modifiee).toBeGreaterThan(n.modifiee);
    expect(apres.corps).toBe(n.corps);
    expect(s.titreIaDe(n.id)).toEqual({ titre: "Cadeau pour Léa", longueur: 39 });
    expect(s.lister("alex", n.modifiee).map((x) => x.id)).toEqual([n.id]);
    // Un titre choisi l'emporte.
    const r = s.envoyer("alex", n.id, "# Anniversaire\nacheter un cadeau", 1, "site");
    expect(r.note.titre).toBe("Anniversaire");
  });

  it("n'écrit rien sur une note à la corbeille", () => {
    const s = new NotesStore();
    const n = s.creer("alex", { corps: "texte assez long pour un titre", igor: "lecture" }, "site").note;
    s.supprimer("alex", n.id);
    expect(s.poserTitreIa(n.id, "Titre", 30)).toBeUndefined();
    expect(s.titreIaDe(n.id)?.titre).toBeUndefined();
  });

  it("le passage à « fermee » efface le titre d'Igor ; les autres réglages le gardent", () => {
    const s = new NotesStore();
    const n = s.creer("alex", { corps: "texte assez long pour un titre", igor: "ajout" }, "site").note;
    s.poserTitreIa(n.id, "Titre d'Igor", 30);
    expect(s.regler("alex", n.id, { epinglee: true }, "site").titre).toBe("Titre d'Igor");
    const f = s.regler("alex", n.id, { igor: "fermee" }, "site");
    expect(f.titre).toBe("texte assez long pour un titre");
    expect(s.titreIaDe(n.id)).toEqual({ titre: undefined, longueur: undefined });
  });

  it("prévient après une création et un changement de texte, pas sans changement", () => {
    const s = new NotesStore();
    const vues: Note[] = [];
    s.quandTexteChange = (n) => { vues.push(n); throw new Error("une erreur ne remonte jamais"); };
    const n = s.creer("alex", { corps: "un" }, "site").note;
    s.creer("alex", { id: n.id, corps: "un" }, "site"); // rejouée : rien de nouveau
    s.envoyer("alex", n.id, "un", 1, "site"); // pas de changement
    s.envoyer("alex", n.id, "deux", 1, "site");
    s.regler("alex", n.id, { epinglee: true }, "site");
    expect(vues.map((v) => v.corps)).toEqual(["un", "deux"]);
  });

  it("une création sans « # » en tête reste valable", () => {
    const s = new NotesStore();
    const n = s.creer("alex", { corps: "" }, "site").note;
    expect(n.titre).toBe("Note");
    expect(n.corps).toBe("");
  });
});
