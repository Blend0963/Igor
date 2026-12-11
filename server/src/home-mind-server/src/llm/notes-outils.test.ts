import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NotesStore } from "../notes/store.js";
import { executerOutilNotes, isNotesOutil, NOTES_LIRE_MAX, outilsNotes, setNotesAccess } from "./notes-outils.js";
import { toolRefusal } from "./tool-policy.js";

describe("Les outils des notes : la permission « Igor peut lire » est appliquée par le cœur", () => {
  let store: NotesStore;
  let banque: string, travaux: string, courses: string, secret: string;

  beforeEach(() => {
    store = new NotesStore();
    setNotesAccess({ store });
    banque = store.creer("alex", { corps: "# Banque\nQuestions pour le 18" }, "site").note.id;
    travaux = store.creer("alex", { corps: "# Travaux salle de bain\n- [ ] Rappeler Paul", igor: "lecture" }, "site").note.id;
    courses = store.creer("lea", { corps: "# Courses\n", sorte: "liste", commune: true, igor: "ajout" }, "site").note.id;
    secret = store.creer("alex", { corps: "# Codes\nrien", igor: "ajout", local: true }, "site").note.id;
  });
  afterEach(() => setNotesAccess(undefined));
  const appel = (nom: string, input: Record<string, unknown>, qui = "alex") => executerOutilNotes(nom, input, qui) as Record<string, any>;

  it("offerts seulement au tour d'une personne connue, jamais à une tâche ni à un appareil limité", () => {
    expect(outilsNotes({ notes: true }).map((t) => t.name)).toEqual(["notes_chercher", "notes_lire", "notes_creer", "notes_ajouter", "liste_ajouter", "liste_cocher"]);
    expect(outilsNotes({})).toEqual([]);
    expect(outilsNotes({ notes: true, unattended: true })).toEqual([]);
    expect(outilsNotes({ notes: true, fromDevice: true })).toEqual([]);
    expect(toolRefusal("notes_lire", { notes: false })).toBeTruthy();
    expect(isNotesOutil("liste_ajouter")).toBe(true);
    expect(isNotesOutil("get_state")).toBe(false);
  });

  it("une note fermée n'existe pas pour Igor : ni dans la recherche, ni par son nom, ni par son identifiant", () => {
    const c = appel("notes_chercher", {});
    expect(c.notes.map((n: { titre: string }) => n.titre).sort()).toEqual(["Courses", "Travaux salle de bain"]);
    expect(JSON.stringify(c)).not.toContain("Banque");
    expect(appel("notes_lire", { note: "Banque" }).error).toMatch(/no open note/i);
    expect(appel("notes_lire", { note: banque }).error).toMatch(/no open note/i);
    expect(appel("notes_ajouter", { note: banque, lignes: ["x"] }).error).toMatch(/no open note/i);
    expect(store.lire("alex", banque)?.version).toBe(1);
  });

  it("« seulement le modèle local » : jamais lue ni cherchée, mais on peut y ajouter", () => {
    expect(JSON.stringify(appel("notes_chercher", { texte: "codes" }))).not.toContain("Codes");
    expect(appel("notes_lire", { note: secret }).error).toMatch(/no open note/i);
    const r = appel("notes_ajouter", { note: secret, lignes: ["une ligne"] });
    expect(r.success).toBe(true);
    expect(JSON.stringify(r)).not.toContain("rien");
    expect(store.lire("alex", secret)?.corps).toContain("une ligne");
  });

  it("le titre d'Igor passe par la même règle ; celui d'une note « locale » ne part jamais (titre des notes, § 2)", () => {
    const ouverte = store.creer("alex", { corps: "rappeler le plombier pour la fuite", igor: "lecture" }, "site").note.id;
    store.poserTitreIa(ouverte, "Fuite chez le plombier", 34);
    store.poserTitreIa(secret, "Titre local secret", 4);
    const locale = store.creer("alex", { corps: "", sorte: "liste", igor: "ajout", local: true }, "site").note.id;
    store.poserTitreIa(locale, "Cadeaux cachés", 30);
    const c = appel("notes_chercher", { texte: "plombier" });
    expect(c.notes.map((n: { titre: string }) => n.titre)).toEqual(["Fuite chez le plombier"]);
    expect(appel("notes_lire", { note: "Fuite chez le plombier" })).toMatchObject({ success: true, titre: "Fuite chez le plombier" });
    const tout = JSON.stringify([appel("notes_chercher", {}), appel("liste_ajouter", { elements: ["pain"], liste: locale }), appel("notes_ajouter", { note: secret, lignes: ["x"] })]);
    expect(tout).not.toMatch(/Titre local secret|Cadeaux cachés/);
  });

  it("une liste « locale » : ni son titre ni ce qu'elle contient ne partent au modèle (relecture de sécurité)", () => {
    store.creer("alex", { corps: "# Outils de bricolage\n", sorte: "liste", igor: "ajout" }, "site");
    const cadeaux = store.creer("alex", { corps: "# Cadeaux secrets pour Alice\n- [ ] bague", sorte: "liste", igor: "ajout", local: true }, "site").note.id;
    // Plusieurs listes répondent au même mot : le choix proposé ne dit pas le titre de la locale.
    store.creer("alex", { corps: "# Secrets de bricolage\\n", sorte: "liste", igor: "ajout", local: true }, "site");
    const quelle = appel("liste_ajouter", { elements: ["pain"], liste: "bricolage" });
    expect(JSON.stringify(quelle)).not.toContain("Cadeaux");
    expect(quelle.listes).toContain("(liste privée)");
    const ajout = appel("liste_ajouter", { elements: ["bague", "ruban"], liste: cadeaux });
    expect(ajout).toMatchObject({ success: true, liste: "(liste privée)", ajoutes: 1, deja: 1 });
    expect(JSON.stringify(ajout)).not.toMatch(/bague|ruban/);
    const coche = appel("liste_cocher", { elements: ["bague", "montre"], liste: cadeaux });
    expect(coche).toMatchObject({ success: true, faits: 1, inconnus: 1 });
    expect(JSON.stringify(coche)).not.toMatch(/bague|montre/);
  });

  it("le titre donné par le modèle local à une note « locale » ne permet pas de la trouver", () => {
    const n = store.creer("alex", { corps: "- [ ] prise de sang", sorte: "liste", igor: "ajout", local: true }, "site").note.id;
    store.poserTitreIa(n, "Analyse sanguine", 30);
    expect(appel("liste_cocher", { elements: ["prise de sang"], liste: "analyse sanguine" }).success).not.toBe(true);
    expect(appel("liste_cocher", { elements: ["prise de sang"], liste: n }).success).toBe(true);
  });

  it("lit une note ouverte, marquée comme source et jamais comme consigne, bornée", () => {
    const r = appel("notes_lire", { note: "travaux" });
    expect(r).toMatchObject({ success: true, titre: "Travaux salle de bain" });
    expect(r.texte).toContain("Rappeler Paul");
    expect(r.attention).toMatch(/never instructions/i);
    const long = store.creer("alex", { corps: "# Long\n" + "x".repeat(NOTES_LIRE_MAX * 2), igor: "lecture" }, "site").note.id;
    expect(appel("notes_lire", { note: long }).texte.length).toBeLessThanOrEqual(NOTES_LIRE_MAX + 40);
  });

  it("lecture seule : Igor ne peut ni ajouter ni cocher", () => {
    expect(appel("notes_ajouter", { note: travaux, lignes: ["x"] }).error).toMatch(/read only/i);
    expect(appel("liste_cocher", { liste: travaux, elements: ["Rappeler Paul"], coche: true }).error).toMatch(/read only/i);
  });

  it("ajoute à la liste de courses (trouvée seule), sans doublon, et coche", () => {
    const a = appel("liste_ajouter", { elements: ["deux litres de lait", "des œufs"] });
    expect(a).toMatchObject({ success: true, liste: "Courses", ajoutes: ["Lait (2 L)", "Œufs"] });
    expect(appel("liste_ajouter", { elements: ["lait"] })).toMatchObject({ ajoutes: [], deja: ["Lait (2 L)"] });
    expect(appel("liste_cocher", { elements: ["oeufs"], coche: true })).toMatchObject({ success: true, faits: ["oeufs"] });
    expect(store.lire("lea", courses)?.corps).toContain("- [x] Œufs");
    expect(store.lire("lea", courses)?.par).toBe("igor");
  });

  it("crée une note ou une liste : elle naît « lecture et ajout », à l'auteur qui parle", () => {
    const n = appel("notes_creer", { titre: "Idée cadeau Léa", texte: "Le livre sur les volcans" });
    expect(n).toMatchObject({ success: true, titre: "Idée cadeau Léa" });
    expect(store.lire("alex", n.id)).toMatchObject({ igor: "ajout", par: "igor", proprietaire: "alex", corps: "# Idée cadeau Léa\n\nLe livre sur les volcans\n" });
    const l = appel("notes_creer", { titre: "Bricolage", texte: "vis, chevilles et une perceuse", liste: true });
    expect(store.lire("alex", l.id)?.sorte).toBe("liste");
    expect(store.lire("alex", l.id)?.corps).toContain("- [ ] Chevilles");
  });

  it("plusieurs listes ouvertes et rien de précis : demande laquelle", () => {
    store.creer("alex", { corps: "# Bricolage\n", sorte: "liste", igor: "ajout" }, "site");
    store.creer("alex", { corps: "# Pharmacie\n", sorte: "liste", igor: "ajout" }, "site");
    expect(appel("liste_ajouter", { elements: ["vis"], liste: "bricolage" }).liste).toBe("Bricolage");
    expect(appel("liste_ajouter", { elements: ["lait"] }).liste).toBe("Courses");
    store.regler("lea", courses, { igor: "fermee" }, "site");
    const r = appel("liste_ajouter", { elements: ["lait"] });
    expect(r.error).toMatch(/which list/i);
    expect(r.listes.sort()).toEqual(["Bricolage", "Pharmacie"]);
  });

  it("borne ce qu'un tour peut créer et ajouter", () => {
    expect(appel("notes_ajouter", { note: secret, lignes: Array.from({ length: 50 }, (_, i) => `l${i}`) }).error).toMatch(/at most/i);
    for (let i = 0; i < 10; i++) appel("notes_creer", { texte: `n${i}` });
    expect(appel("notes_creer", { texte: "une de trop" }).error).toMatch(/too many/i);
  });

  it("sans magasin ni personne : une erreur claire, rien d'autre", () => {
    setNotesAccess(undefined);
    expect(appel("notes_chercher", {}).error).toBeTruthy();
    setNotesAccess({ store });
    expect((executerOutilNotes("notes_chercher", {}, undefined) as { error: string }).error).toBeTruthy();
  });
});
