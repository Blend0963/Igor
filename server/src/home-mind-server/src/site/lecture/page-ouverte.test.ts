import { describe, expect, it } from "vitest";
import { PAGE_DUREE_MS, PageOuverte, siteDe } from "./page-ouverte.js";

describe("la page ouverte sur le mur", () => {
  it("retient la page par appareil, avec son site ; l'oublie", () => {
    const p = new PageOuverte(() => 1000);
    expect(p.lire("m1")).toEqual({ ouverte: false });
    p.retenir("m1", "https://www.exemple.fr/a?b=1");
    expect(p.lire("m1")).toEqual({ ouverte: true, url: "https://www.exemple.fr/a?b=1", site: "exemple.fr" });
    expect(p.lire("m2")).toEqual({ ouverte: false });
    expect(p.appareils()).toEqual(["m1"]);
    expect(p.oublier("m1")).toBe(true);
    expect(p.oublier("m1")).toBe(false);
    expect(p.lire("m1")).toEqual({ ouverte: false });
  });

  it("une page d'administration n'a que son nom, jamais son adresse", () => {
    const p = new PageOuverte();
    p.retenir("m1", "https://192.168.1.1/", "Routeur");
    expect(p.lire("m1")).toEqual({ ouverte: true, site: "Routeur" });
  });

  it("une page oubliée par l'agent est tenue pour fermée au bout de 8 h", () => {
    let t = 0;
    const p = new PageOuverte(() => t);
    p.retenir("m1", "https://exemple.fr/");
    t = PAGE_DUREE_MS - 1;
    expect(p.lire("m1").ouverte).toBe(true);
    t = PAGE_DUREE_MS;
    expect(p.lire("m1")).toEqual({ ouverte: false });
  });

  it("siteDe : l'hôte sans www, vide si illisible", () => {
    expect(siteDe("https://WWW.Exemple.fr/x")).toBe("exemple.fr");
    expect(siteDe("pas une adresse")).toBe("");
  });
});
