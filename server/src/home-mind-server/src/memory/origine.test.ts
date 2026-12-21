import { describe, expect, it } from "vitest";
import { OrigineFaits, porteDeConversation, OUBLIES_JOURS } from "./origine.js";

const JOUR = 86_400_000;

describe("porteDeConversation : d'où vient un fait", () => {
  it("reconnaît les fils, l'application, le site, la voix et Assist", () => {
    expect(porteDeConversation("mado-thread:abc", false)).toEqual({ porte: "site", filId: "abc" });
    expect(porteDeConversation("mado-thread:app-0123456789abcdef01234567", false)).toEqual({ porte: "telephone" });
    expect(porteDeConversation("site-camille", true)).toEqual({ porte: "site" });
    expect(porteDeConversation("mado-user:camille", true)).toEqual({ porte: "voix" });
    expect(porteDeConversation("mado-user:camille", false)).toEqual({ porte: "assist" });
    expect(porteDeConversation(undefined, undefined)).toEqual({ porte: "assist" });
  });

  it("la porte donnée par le tour l'emporte (mémoire commune : la voix de la maison, le téléphone, l'autoradio)", () => {
    expect(porteDeConversation("mado-user:camille", true, "autoradio")).toEqual({ porte: "autoradio" });
    expect(porteDeConversation("mado-user:camille", false, "telephone")).toEqual({ porte: "telephone" });
    expect(porteDeConversation("mado-user:camille", true, "voix")).toEqual({ porte: "voix" });
    expect(porteDeConversation("mado-thread:app-0123456789abcdef01234567", true, "autoradio")).toEqual({ porte: "autoradio" });
  });
});

describe("OrigineFaits : l'origine écrite à côté de Shodh", () => {
  it("écrit et relit l'origine d'un fait, phrase coupée à 500 caractères", () => {
    const o = new OrigineFaits(":memory:");
    o.noter("camille", "f1", { porte: "site", filId: "abc", a: 1000, phrase: "x".repeat(800), messageId: "m1", demande: true });
    const lu = o.lire("f1")!;
    expect(lu.porte).toBe("site");
    expect(lu.filId).toBe("abc");
    expect(lu.a).toBe(1000);
    expect(lu.phrase!.length).toBe(500);
    expect(lu.messageId).toBe("m1");
    expect(lu.demande).toBe(true);
    expect(o.toutes("camille").get("f1")?.porte).toBe("site");
    expect(o.toutes("lea").size).toBe(0);
    expect(o.lire("inconnu")).toBeUndefined();
  });

  it("refuse une porte hors de la liste fermée", () => {
    const o = new OrigineFaits(":memory:");
    expect(() => o.noter("camille", "f1", { porte: "ailleurs" as never, a: 1 })).toThrow();
  });

  it("déplace l'origine vers le fait corrigé et le marque « corrigé par vous »", () => {
    const o = new OrigineFaits(":memory:");
    o.noter("camille", "f1", { porte: "voix", a: 5, phrase: "retiens que…" });
    o.deplacer("f1", "f2");
    expect(o.lire("f1")).toBeUndefined();
    expect(o.lire("f2")).toMatchObject({ porte: "voix", a: 5, corrige: true });
  });

  it("garde 30 jours ce qui est oublié, le rend, puis purge", () => {
    let now = 100 * JOUR;
    const o = new OrigineFaits(":memory:", () => now);
    o.noter("camille", "f1", { porte: "site", a: 1, phrase: "la phrase", messageId: "m1", filId: "abc" });
    const id = o.oublier("camille", { id: "f1", content: "Vous aimez le thé.", category: "preference", confidence: 0.8 }, "nettoyage");
    expect(o.lire("f1")).toBeUndefined();
    const liste = o.oublies("camille");
    expect(liste).toEqual([{ id, texte: "Vous aimez le thé.", oublieA: now, raison: "nettoyage" }]);
    expect(o.oublies("lea")).toEqual([]);
    const rendu = o.rendre("camille", id)!;
    expect(rendu).toMatchObject({ texte: "Vous aimez le thé.", categorie: "preference", confiance: 0.8, origine: { porte: "site", phrase: "la phrase", filId: "abc" } });
    expect(o.oublies("camille")).toEqual([]);
    expect(o.rendre("camille", id)).toBeUndefined();

    o.oublier("camille", { id: "f9", content: "Vieux.", category: "pattern", confidence: 0.5 }, "vous");
    expect(o.rendre("lea", o.oublies("camille")[0].id)).toBeUndefined();
    now += (OUBLIES_JOURS + 1) * JOUR;
    expect(o.oublies("camille")).toEqual([]);
    o.purger();
    expect(o.compterOublies()).toBe(0);
  });

  it("oublie sans la phrase quand le message d'origine est effacé", () => {
    const o = new OrigineFaits(":memory:");
    o.noter("camille", "f1", { porte: "site", a: 1, phrase: "secret", messageId: "m1" });
    const id = o.oublier("camille", { id: "f1", content: "Un fait.", category: "identity", confidence: 1 }, "vous", { sansPhrase: true });
    expect(o.rendre("camille", id)!.origine?.phrase).toBeUndefined();
  });

  it("efface tout ce qui touche une personne", () => {
    const o = new OrigineFaits(":memory:");
    o.noter("camille", "f1", { porte: "site", a: 1 });
    o.noter("lea", "f2", { porte: "site", a: 1 });
    o.oublier("camille", { id: "f3", content: "x", category: "identity", confidence: 1 }, "vous");
    o.effacerTout("camille");
    expect(o.lire("f1")).toBeUndefined();
    expect(o.lire("f2")).toBeDefined();
    expect(o.oublies("camille")).toEqual([]);
  });
});
