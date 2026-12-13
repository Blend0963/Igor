import { describe, expect, it } from "vitest";
import { Agenda } from "../agenda/agenda.js";
import { NotesStore } from "../notes/store.js";
import { bornesDuJour, remplirSuivi, resoudreAgenda, setVieAcces } from "./resolveurs-vie.js";
import { resoudre } from "./resolveurs.js";

const T = Date.parse("2026-12-14T09:00:00Z");

function monter() {
  const notes = new NotesStore();
  notes.creer("camille", { corps: "# Travail\n- [ ] Rapport\n- [x] Devis", sorte: "liste", igor: "lecture" }, "site");
  notes.creer("camille", { corps: "# Secret\n- [ ] x", sorte: "liste", igor: "fermee" }, "site");
  const agenda = new Agenda({ chemin: ":memory:", fuseau: () => "Europe/Paris" });
  setVieAcces({ notes, agenda, proprietaire: () => "camille", fuseau: () => "Europe/Paris" });
  return { notes, agenda };
}
const ctx = (personne?: string) => ({ ecran: "fil" as const, lisible: () => true, etats: async () => [], now: () => T, ...(personne ? { personne } : {}) });

describe("les pièces de la vie", () => {
  it("bornes du jour de la maison", () => {
    const b = bornesDuJour("demain", T, "Europe/Paris");
    expect(b.date).toBe("2026-12-15");
    expect(b.a - b.de).toBe(86_400_000);
  });

  it("tâches : la liste Travail, un compte dans le résumé, jamais une liste fermée", async () => {
    monter();
    const r = await resoudre("taches", {}, ctx());
    expect(r.ok && r.resume).toBe("liste : 1 à faire sur 2");
    expect(r.ok && JSON.stringify(r.resume)).not.toContain("Rapport");
    const f = await resoudre("taches", { liste: "Secret" }, ctx());
    expect(f.ok && f.donnees.liste).toBeNull();
  });

  it("agenda : vide sans rendez-vous, une autre personne ne voit rien", async () => {
    monter();
    const r = await resoudreAgenda({}, ctx("lea"));
    expect(r.ok && r.donnees.evenements).toEqual([]);
  });

  it("suivi : rempli depuis les listes", () => {
    monter();
    const l = remplirSuivi("Dossier : {taches:Travail}\nReste : {reste:Travail}\nÉchéance : {agenda:subvention}\nUne note libre", "camille", T, "Europe/Paris");
    expect(l).toEqual([
      { libelle: "Dossier", valeur: "1/2 faits" },
      { libelle: "Reste", valeur: "Rapport" },
      { libelle: "Échéance", valeur: "aucune échéance" },
      { libelle: "Une note libre", valeur: "" },
    ]);
  });

  it("page : https seulement", async () => {
    expect((await resoudre("page", { url: "https://www.exemple.fr/a" }, ctx())).ok).toBe(true);
    expect((await resoudre("page", { url: "http://exemple.fr" }, ctx())).ok).toBe(false);
    // Une adresse privée ou locale venue du modèle ne devient jamais une pièce page (I-2).
    // M-d : l'hôte public du site, même écrit avec un point final, n'est pas une page.
    const avant = process.env.SITE_PUBLIC_HOST;
    process.env.SITE_PUBLIC_HOST = "igor.exemple.fr";
    try {
      expect((await resoudre("page", { url: "https://igor.exemple.fr./a" }, ctx())).ok).toBe(false);
      expect((await resoudre("page", { url: "https://igor.exemple.fr/a" }, ctx())).ok).toBe(false);
    } finally {
      if (avant === undefined) delete process.env.SITE_PUBLIC_HOST; else process.env.SITE_PUBLIC_HOST = avant;
    }
    for (const url of ["https://192.168.1.1/", "https://[fd00::1]/", "https://routeur.lan/", "https://nas/", "https://exemple.fr:8443/"]) expect([url, (await resoudre("page", { url }, ctx())).ok]).toEqual([url, false]);
  });
});
