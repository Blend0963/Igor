import { describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { CORPS_MAX, ErreurNotes, NOTES_PAR_PERSONNE, NotesStore, VERSIONS_GARDEES } from "./store.js";

const nouveau = (now = () => 1_000_000) => new NotesStore({ now, fuseau: "Europe/Paris" });
const code = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof ErreurNotes ? e.code : String(e);
  }
  return "rien";
};

describe("NotesStore : créer, lire, lister", () => {
  it("une note est fermée à Igor par défaut, et son titre vient du texte", () => {
    const s = nouveau();
    const { note } = s.creer("alex", { corps: "# Banque\nQuestions" }, "site");
    expect(note).toMatchObject({ proprietaire: "alex", titre: "Banque", sorte: "note", igor: "fermee", local: false, commune: false, version: 1, par: "site" });
    expect(s.lire("alex", note.id)?.corps).toBe("# Banque\nQuestions");
  });
  it("chacun ne voit que ses notes et les listes communes", () => {
    const s = nouveau();
    const a = s.creer("alex", { corps: "# A" }, "site").note;
    const c = s.creer("alex", { corps: "# Courses", sorte: "liste", commune: true }, "site").note;
    s.creer("lea", { corps: "# L" }, "site");
    expect(s.lire("lea", a.id)).toBeUndefined();
    expect(s.lister("lea").map((n) => n.titre).sort()).toEqual(["Courses", "L"]);
    expect(s.lire("lea", c.id)?.titre).toBe("Courses");
  });
  it("créer deux fois avec le même identifiant (la file du téléphone rejouée) ne crée qu'une note", () => {
    const s = nouveau();
    const a = s.creer("alex", { id: "abcdefgh-1234", corps: "x" }, "telephone");
    const b = s.creer("alex", { id: "abcdefgh-1234", corps: "x" }, "telephone");
    expect(a.deja).toBe(false);
    expect(b.deja).toBe(true);
    expect(s.lister("alex")).toHaveLength(1);
    expect(code(() => s.creer("lea", { id: "abcdefgh-1234", corps: "y" }, "telephone"))).toBe("identifiant_pris");
  });
  it("borne la taille d'une note et le nombre de notes", () => {
    const s = nouveau();
    expect(code(() => s.creer("alex", { corps: "é".repeat(CORPS_MAX) }, "site"))).toBe("trop_longue");
    for (let i = 0; i < NOTES_PAR_PERSONNE; i++) s.creer("alex", { corps: `n${i}` }, "site");
    expect(code(() => s.creer("alex", { corps: "une de trop" }, "site"))).toBe("trop_de_notes");
  });
  it("lister avec « depuis » rend aussi les suppressions, pour la copie du téléphone", () => {
    let t = 1000;
    const s = nouveau(() => t);
    const a = s.creer("alex", { corps: "a" }, "site").note;
    t = 2000;
    s.supprimer("alex", a.id);
    expect(s.lister("alex")).toHaveLength(0);
    expect(s.lister("alex", 1500).map((n) => [n.id, !!n.supprimee])).toEqual([[a.id, true]]);
  });
});

describe("NotesStore : envoyer un texte (hors ligne et conflits)", () => {
  it("même version de départ : accepté, version +1", () => {
    const s = nouveau();
    const n = s.creer("alex", { corps: "a\nb" }, "site").note;
    const r = s.envoyer("alex", n.id, "a\nb\nc", 1, "telephone");
    expect(r.fusion).toBe("aucune");
    expect(r.note).toMatchObject({ corps: "a\nb\nc", version: 2, par: "telephone" });
  });
  it("version de départ dépassée, lignes différentes : fusionné", () => {
    const s = nouveau();
    const n = s.creer("alex", { corps: "# T\na\nb\nc" }, "site").note;
    s.envoyer("alex", n.id, "# T\na\nb\nc\nd", 1, "site");
    const r = s.envoyer("alex", n.id, "# T\nA\nb\nc", 1, "telephone");
    expect(r.fusion).toBe("fusionnee");
    expect(r.note.corps).toBe("# T\nA\nb\nc\nd");
    expect(r.note.version).toBe(3);
  });
  it("même ligne changée des deux côtés : la version du cœur reste, la vôtre devient une copie signalée", () => {
    const s = nouveau(() => Date.UTC(2026, 11, 10, 13, 32));
    const n = s.creer("alex", { corps: "# Noël\nidée", etiquettes: ["maison"], igor: "lecture" }, "site").note;
    s.envoyer("alex", n.id, "# Noël\nidée A", 1, "site");
    const r = s.envoyer("alex", n.id, "# Noël\nidée B", 1, "telephone");
    expect(r.fusion).toBe("copie");
    expect(r.note.corps).toBe("# Noël\nidée A");
    expect(r.copie?.corps).toBe("# Noël (conflit, téléphone, 10 déc. 14:32)\nidée B");
    expect(r.copie).toMatchObject({ igor: "lecture", etiquettes: ["maison"], conflit: true });
  });
  it("un envoi sans changement ne fait pas de version", () => {
    const s = nouveau();
    const n = s.creer("alex", { corps: "x" }, "site").note;
    expect(s.envoyer("alex", n.id, "x", 1, "site").note.version).toBe(1);
  });
  it("garde les 20 dernières versions, et revient à une version (« Annuler ce qu'Igor a ajouté »)", () => {
    const s = nouveau();
    const n = s.creer("alex", { corps: "v1" }, "site").note;
    for (let v = 2; v <= 30; v++) s.envoyer("alex", n.id, `v${v}`, v - 1, "site");
    expect(s.versions("alex", n.id).map((v) => v.version)).toHaveLength(VERSIONS_GARDEES);
    const r = s.revenir("alex", n.id, 29, "site");
    expect(r.corps).toBe("v29");
    expect(r.version).toBe(31);
    expect(code(() => s.revenir("alex", n.id, 2, "site"))).toBe("version_inconnue");
  });
});

describe("NotesStore : opérations de liste", () => {
  it("ajoute, coche, sans doublon ; borne le nombre d'éléments et d'opérations", () => {
    const s = nouveau();
    const n = s.creer("alex", { corps: "# Courses\n", sorte: "liste", commune: true }, "site").note;
    const r = s.operations("lea", n.id, [{ op: "ajoute", texte: "lait" }, { op: "ajoute", texte: "du lait" }, { op: "coche", texte: "lait" }], "telephone");
    expect(r.note.corps).toBe("# Courses\n\n## Frais\n- [x] Lait\n");
    expect(r.resultat.ajoutes).toEqual(["Lait"]);
    expect(code(() => s.operations("alex", n.id, Array.from({ length: 201 }, () => ({ op: "vide_panier" as const })), "site"))).toBe("trop_d_operations");
    const beaucoup = Array.from({ length: 501 }, (_, i) => ({ op: "ajoute" as const, texte: `article ${i} unique` }));
    expect(code(() => s.operations("alex", n.id, beaucoup.slice(0, 200), "site"))).toBe("rien");
    expect(code(() => s.operations("alex", n.id, beaucoup.slice(200, 400), "site"))).toBe("rien");
    expect(code(() => s.operations("alex", n.id, beaucoup.slice(400), "site"))).toBe("trop_d_elements");
  });
  it("« ajoute » n'existe que pour une liste ; cocher marche sur toute note", () => {
    const s = nouveau();
    const n = s.creer("alex", { corps: "# T\n- [ ] Rappeler Paul" }, "site").note;
    expect(code(() => s.operations("alex", n.id, [{ op: "ajoute", texte: "x" }], "site"))).toBe("pas_une_liste");
    expect(s.operations("alex", n.id, [{ op: "coche", texte: "rappeler paul" }], "site").note.corps).toBe("# T\n- [x] Rappeler Paul\n");
  });
});

describe("NotesStore : régler, supprimer", () => {
  it("seul l'auteur change l'accès d'Igor, le partage, ou supprime ; tout le monde coche une liste commune", () => {
    const s = nouveau();
    const n = s.creer("alex", { corps: "# Courses\n- [ ] Lait", sorte: "liste", commune: true }, "site").note;
    expect(code(() => s.regler("lea", n.id, { igor: "ajout" }, "site"))).toBe("reserve_a_l_auteur");
    expect(code(() => s.supprimer("lea", n.id))).toBe("reserve_a_l_auteur");
    expect(s.regler("lea", n.id, { epinglee: true }, "site").epinglee).toBe(true);
    expect(s.regler("alex", n.id, { igor: "ajout", local: true, etiquettes: [" maison ", "maison", "x".repeat(50)] }, "site")).toMatchObject({ igor: "ajout", local: true, etiquettes: ["maison", "x".repeat(30)] });
  });
  it("la corbeille garde 30 jours, puis la note disparaît", () => {
    let t = 0;
    const s = nouveau(() => t);
    const n = s.creer("alex", { corps: "a" }, "site").note;
    s.supprimer("alex", n.id);
    expect(s.restaurer("alex", n.id).supprimee).toBeUndefined();
    s.supprimer("alex", n.id);
    t = 31 * 24 * 3600 * 1000;
    s.purger();
    expect(s.lire("alex", n.id)).toBeUndefined();
  });
  it("garde les notes sur disque", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "notes-"));
    const a = new NotesStore({ chemin: path.join(dir, "notes.db") });
    const id = a.creer("alex", { corps: "# Gardée" }, "site").note.id;
    a.fermer();
    expect(new NotesStore({ chemin: path.join(dir, "notes.db") }).lire("alex", id)?.titre).toBe("Gardée");
  });
});
