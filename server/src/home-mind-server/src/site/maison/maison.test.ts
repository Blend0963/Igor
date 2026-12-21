import { describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { EtatDiscussion } from "../mur/discussion.js";
import { MaisonEcoute, SEUL_MS } from "./maison.js";

const fabriquer = (o: { reglages?: Record<string, unknown>; cle?: string; fichier?: string; t?: { v: number } } = {}) => {
  const notes: Array<{ type: string; extra: Record<string, unknown> }> = [];
  const lignes: string[] = [];
  const tus: string[] = [];
  const t = o.t ?? { v: Date.UTC(2026, 11, 21, 12) };
  const m = new MaisonEcoute({
    discussion: new EtatDiscussion(() => t.v),
    notifier: (type, _titre, _texte, extra) => { notes.push({ type, extra }); },
    readState: () => ({ state: o.cle ?? "on" }),
    reglage: (c) => o.reglages?.[c],
    nomProprietaire: () => "Camille",
    taire: () => tus.push("tu"),
    ...(o.fichier ? { fichier: o.fichier } : {}),
    now: () => t.v,
    log: (l) => lignes.push(l),
  });
  return { m, notes, lignes, tus, t };
};

describe("la maison qui écoute : l'état commun (arrêt, sourdine, invité, locuteur)", () => {
  it("arrêter : annule les tours, met « arreter » en file, ferme la réponse du mur", () => {
    const { m, tus } = fabriquer();
    const tour = m.tours.commencer("mur1");
    expect(m.arreter("mur")).toBe(1);
    expect(tour.signal.aborted).toBe(true);
    expect(m.ordres.enAttente(0).map((o) => o.type)).toEqual(["arreter"]);
    expect(tus).toEqual(["tu"]);
  });

  it("sourdine : ordre à l'oreille, notification au téléphone, état au mur", () => {
    const { m, notes } = fabriquer();
    m.reglerSourdine(true, "1h", "bouton");
    expect(m.ordres.enAttente(0)).toEqual([expect.objectContaining({ type: "sourdine", active: true })]);
    expect(notes[0]).toMatchObject({ type: "sourdine", extra: { active: true, cause: "bouton" } });
    expect(m.etatMur().sourdine).toMatchObject({ active: true, cause: "bouton" });
    expect(m.etatTelephone()).toMatchObject({ sourdine: { active: true }, invite: false });
  });

  it("invité : le mur l'ouvre seulement ; ordre à l'oreille ; notification", () => {
    const { m, notes } = fabriquer();
    expect(m.reglerInvite(false, "mur")).toEqual({ ok: false, erreur: "seul_le_telephone" });
    expect(m.reglerInvite(true, "mur")).toEqual({ ok: true, actif: true });
    expect(m.ordres.enAttente(0)).toEqual([expect.objectContaining({ type: "invite", actif: true })]);
    expect(notes.map((n) => n.type)).toEqual(["invite"]);
    expect(m.etatMur().invite).toBe(true);
  });

  it("un tour du mur en mode invité a sa propre session (jamais l'historique du mur du propriétaire)", () => {
    const { m } = fabriquer();
    const signal = new AbortController().signal;
    expect(m.optionsTourMur("mur1", signal)).toEqual({ signal });
    m.reglerInvite(true, "mur");
    const o = m.optionsTourMur("mur1", signal);
    expect(o.invite).toBe(true);
    expect(o.conversationId).toMatch(/^mado-thread:invite-/);
    expect(m.optionsTourMur("mur1", signal).conversationId).toBe(o.conversationId);
  });

  it("le locuteur : toujours journalisé ; montré au mur seulement réglage en marche", () => {
    const arret = fabriquer();
    const v = arret.m.noterLocuteur("oreille1", { score: 0.62, modele: "resnet34" });
    expect(v.qui).toBe("appareil");
    expect(arret.lignes.some((l) => /0\.62/.test(l))).toBe(true);
    expect(arret.m.etatMur().locuteur).toBeNull();
    expect(arret.m.etatMur().seul).toBeNull();
    // Le prénom du propriétaire est toujours donné au mur (mode invité : « Rendre le mur à … »), jamais écrit en dur.
    expect(arret.m.etatMur().proprietaire).toBe("Camille");
    const marche = fabriquer({ reglages: { reconnaissance_voix: true, ordres_sans_nom: true } });
    expect(marche.m.noterLocuteur("oreille1", { score: 0.62, modele: "resnet34" }).qui).toBe("proprietaire");
    expect(marche.m.etatMur().locuteur).toEqual({ nom: "Camille", etat: "reconnu" });
    expect(marche.m.etatMur().seul).toBe(true);
    marche.m.noterLocuteur("oreille1", { score: 0.1, modele: "resnet34" });
    expect(marche.m.etatMur().locuteur).toEqual({ nom: null, etat: "inconnu" });
    expect(marche.m.etatMur().seul).toBe(false);
    marche.t.v += SEUL_MS + 1;
    marche.m.noterLocuteur("oreille1", { score: 0.7, modele: "resnet34" });
    expect(marche.m.etatMur().seul).toBe(true);
  });

  it("les seuils se règlent", () => {
    const { m } = fabriquer({ reglages: { reconnaissance_voix: true, locuteur_seuil_haut: 0.7 } });
    expect(m.noterLocuteur("o", { score: 0.62, modele: "resnet34" }).qui).toBe("invite");
  });

  it("la clé retirée 5 min met la sourdine (tic) ; l'état sourdine/invité se garde sur le disque", () => {
    const fichier = path.join(mkdtempSync(path.join(tmpdir(), "maison-")), "maison-ecoute.json");
    const t = { v: Date.UTC(2026, 11, 21, 12) };
    const a = fabriquer({ cle: "off", fichier, t });
    a.m.tic();
    t.v += 5 * 60_000 + 1;
    a.m.tic();
    expect(a.m.etatMur().sourdine).toMatchObject({ cause: "cle" });
    a.m.reglerInvite(true, "telephone");
    const b = fabriquer({ cle: "off", fichier, t });
    expect(b.m.etatMur()).toMatchObject({ sourdine: { cause: "cle" }, invite: true });
  });
});
