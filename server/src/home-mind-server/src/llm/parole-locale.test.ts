import { describe, expect, it } from "vitest";
import { choisirParole, clientParole, consigneParole, ligneTemps, modeleEnLigne, PAROLE_DELAI_MS, paroleUrl } from "./parole-locale.js";

const URL = { LOCAL_SPEECH_URL: "http://192.0.2.10:8182" };

describe("la parole locale", () => {
  it("sans adresse réglée : jamais", () => {
    expect(paroleUrl({})).toBeUndefined();
    expect(choisirParole({ dit: true, images: false, env: {} })).toBeUndefined();
    expect(choisirParole({ modeleDemande: "igor-local", dit: false, images: false, env: {} })).toBeUndefined();
  });
  it("un tour dit, rôle voix local (défaut) : la parole", () => {
    expect(choisirParole({ dit: true, images: false, env: URL })).toBe("voix");
  });
  it("rôle voix en ligne, ou tout en ligne : comme avant", () => {
    expect(choisirParole({ dit: true, images: false, env: { ...URL, IA_ROLE_VOIX: "en_ligne" } })).toBeUndefined();
    expect(choisirParole({ dit: true, images: false, env: { ...URL, IA_MODE: "en_ligne" } })).toBeUndefined();
  });
  it("un fil écrit ne change pas ; un fil réglé sur Igor local, si", () => {
    expect(choisirParole({ dit: false, images: false, env: URL })).toBeUndefined();
    expect(choisirParole({ modeleDemande: "igor-local", dit: false, images: false, env: URL })).toBe("fil");
    expect(choisirParole({ modeleDemande: "mistral-large-latest", dit: true, images: false, env: URL })).toBeUndefined();
  });
  it("une image, ou la préchauffe : jamais la parole", () => {
    expect(choisirParole({ dit: true, images: true, env: URL })).toBeUndefined();
    expect(choisirParole({ dit: true, images: false, prewarm: true, env: URL })).toBeUndefined();
  });
  it("« igor-local » n'est jamais envoyé au modèle en ligne", () => {
    expect(modeleEnLigne("igor-local")).toBeUndefined();
    expect(modeleEnLigne("mistral-large-latest")).toBe("mistral-large-latest");
  });
  it("la consigne : vouvoiement, phrases courtes, jamais « Monsieur » ni « Madame »", () => {
    const c = consigneParole(true);
    expect(c).toMatch(/vouvoy/);
    expect(c).toMatch(/« Monsieur », « Madame »/);
    expect(c).toMatch(/majordome/);
    expect(c).toMatch(/phrases courtes/);
    expect(consigneParole(false)).not.toMatch(/voix haute/);
  });
  it("le client : délai court, aucun nouvel essai, /v1 ajouté", () => {
    const c = clientParole("http://192.0.2.10:8182", undefined);
    expect(c.baseURL).toBe("http://192.0.2.10:8182/v1");
    expect(c.timeout).toBe(PAROLE_DELAI_MS);
    expect(c.maxRetries).toBe(0);
    expect(clientParole("http://192.0.2.10:8182", undefined)).toBe(c);
  });
  it("la ligne du journal des temps", () => {
    expect(ligneTemps("local", 812.4)).toBe("[temps] voix modele=local ms=812");
    expect(ligneTemps("en_ligne", 2000, true)).toBe("[temps] voix modele=en_ligne ms=2000 repli=en_ligne");
  });
});
