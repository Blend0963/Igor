import { describe, expect, it } from "vitest";
import { ECOUTE_MS, EcouteMur, FIN_MS, ENTEND_MS, DIT_MS, VOIX_CONNUE_MS, SOURD_APRES_ARRET_MS, TOUR_VOCAL_MS } from "./ecoute.js";

describe("EcouteMur : la conversation vocale vue du mur", () => {
  it("écoute, puis demande (même id), puis fin : un tour, une seule fois", () => {
    let t = 0;
    const e = new EcouteMur(() => t);
    expect(e.lire()).toBeUndefined();
    e.ecouter();
    expect(e.lire()).toEqual({ id: 1, phase: "ecoute" });
    e.demander("quelle heure est-il");
    expect(e.lire()).toEqual({ id: 1, phase: "demande", demande: "quelle heure est-il" });
    e.finir();
    expect(e.lire()).toEqual({ id: 1, phase: "fin", demande: "quelle heure est-il" });
    t += FIN_MS + 1;
    expect(e.lire()).toBeUndefined();
  });

  it("juste après un arrêt (« silence »), une écoute annoncée par l'oreille ne rouvre rien ; plus tard, si", () => {
    let t = 0;
    const e = new EcouteMur(() => t);
    e.ecouter();
    e.taire();
    const silence = e.lire();
    t += 500;
    e.ecouter();
    expect(e.lire()).toEqual(silence);
    t += SOURD_APRES_ARRET_MS;
    e.ecouter();
    expect(e.lire()).toMatchObject({ phase: "ecoute" });
  });

  it("une phrase d'une traite (sans écoute avant) prend un nouvel id ; deux tours, deux ids", () => {
    const e = new EcouteMur(() => 0);
    e.demander("a");
    e.finir();
    e.demander("b");
    expect(e.lire()).toMatchObject({ id: 2, phase: "demande", demande: "b" });
  });

  it("une nouvelle écoute pendant un tour qui répond ne l'interrompt pas", () => {
    const e = new EcouteMur(() => 0);
    e.demander("a");
    e.ecouter();
    expect(e.lire()).toMatchObject({ phase: "demande" });
  });

  it("l'écoute sans suite expire, le tour aussi ; l'échec se dit, le faux départ s'annule", () => {
    let t = 0;
    const e = new EcouteMur(() => t);
    e.ecouter();
    t = ECOUTE_MS + 1;
    expect(e.lire()).toBeUndefined();
    e.demander("a");
    t += TOUR_VOCAL_MS - 1;
    expect(e.lire()?.phase).toBe("demande");
    e.echec();
    expect(e.lire()?.phase).toBe("echec");
    e.ecouter();
    e.annuler();
    expect(e.lire()).toBeUndefined();
  });

  it("limite la phrase gardée à 500 caractères", () => {
    const e = new EcouteMur(() => 0);
    e.demander("x".repeat(900));
    expect(e.lire()?.demande).toHaveLength(500);
  });

  it("« tais-toi » : une phase « silence » au numéro neuf, lue 30 s, qui remplace l'écoute (0.96.0)", () => {
    let t = 0;
    const e = new EcouteMur(() => t);
    e.ecouter();
    const avant = e.lire()!.id;
    e.taire();
    const l = e.lire()!;
    expect(l.phase).toBe("silence");
    expect(l.id).toBeGreaterThan(avant);
    expect(l.demande).toBeUndefined();
    t = FIN_MS + 1;
    expect(e.lire()).toBeUndefined();
  });

  // Les deux « petits liens » (croquis 171, planche E) : ce que l'oreille sait vraiment, dit au mur.
  it("voix : rien tant que l'oreille n'a rien signalé (une oreille d'avant)", () => {
    expect(new EcouteMur(() => 0).voix()).toBeUndefined();
  });

  it("voix : « entend » suit l'oreille et retombe seul au bout de 10 s (un signal de fin perdu)", () => {
    let t = 0;
    const e = new EcouteMur(() => t);
    e.signaler({ entend: true });
    expect(e.voix()).toEqual({ entend: true, dit: false });
    e.signaler({ entend: false });
    expect(e.voix()).toEqual({ entend: false, dit: false });
    e.signaler({ entend: true });
    t = ENTEND_MS + 1;
    expect(e.voix()).toEqual({ entend: false, dit: false });
  });

  it("voix : « dit » suit la vraie lecture de la réponse et retombe seul au bout de 150 s", () => {
    let t = 0;
    const e = new EcouteMur(() => t);
    e.signaler({ dit: true });
    expect(e.voix()).toEqual({ entend: false, dit: true });
    t = 60_000;
    expect(e.voix()?.dit).toBe(true);
    e.signaler({ dit: false });
    expect(e.voix()?.dit).toBe(false);
    e.signaler({ dit: true });
    t += DIT_MS + 1;
    expect(e.voix()?.dit).toBe(false);
  });

  it("voix : sans signal depuis 10 min, l'oreille est tenue pour ancienne (le mur reprend sa durée estimée)", () => {
    let t = 0;
    const e = new EcouteMur(() => t);
    e.signaler({ dit: false });
    t = VOIX_CONNUE_MS + 1;
    expect(e.voix()).toBeUndefined();
  });

  it("voix : un arrêt (Stop, ×, « tais-toi ») fait retomber les deux tout de suite", () => {
    const e = new EcouteMur(() => 0);
    e.signaler({ entend: true, dit: true });
    e.taire();
    expect(e.voix()).toEqual({ entend: false, dit: false });
  });
});
