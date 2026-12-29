import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { FICHIERS_ONGLETS } from "./mur/onglets.js";

// La mise en mots de la section « Interphone » (public/site/reglages-interphone.js), chargée comme dans la page.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Lu = any;
const SOURCE = readFileSync(join(__dirname, "../../public/site/reglages-interphone.js"), "utf8");
const PAGE = readFileSync(join(__dirname, "../../public/site/reglages.html"), "utf8");
function charger(): Lu {
  const window: Lu = {};
  runInNewContext(SOURCE, { window });
  return window.InterphoneMots;
}
const M = charger();
const JOUR = 86_400_000;
const NOW = Date.parse("2026-12-29T12:00:00Z");
const fin = (j: number) => new Date(NOW + j * JOUR).toISOString();

describe("InterphoneMots.certificat", () => {
  it("dit si le fichier est là, et la date de fin", () => {
    expect(M.certificat({ identite: "vide", sortie: 1 }, NOW)).toEqual({ valeur: "Aucun fichier", ton: "dim", note: null });
    expect(M.certificat({ identite: "reglee", sortie: 1, expire: "2027-06-14T12:00:00.000Z" }, NOW)).toEqual({ valeur: "Jusqu'au 14 juin 2027", ton: "ok", note: null });
    expect(M.certificat({ identite: "reglee", sortie: 1 }, NOW)).toEqual({ valeur: "Déposé", ton: "ok", note: null });
  });
  it("prévient trente jours avant, et dit qu'il est expiré", () => {
    expect(M.certificat({ identite: "reglee", expire: fin(12) }, NOW)).toMatchObject({ ton: "attente", note: "Appairage à refaire sur place avant cette date." });
    expect(M.certificat({ identite: "reglee", expire: fin(-1) }, NOW)).toMatchObject({ valeur: "Expiré le 28 déc. 2026", ton: "ko", note: "Appairage à refaire sur place." });
  });
});

describe("InterphoneMots.pret", () => {
  it("il faut une identité et une platine", () => {
    expect(M.pret({ identite: "reglee", platine: 1281, sortie: 1 })).toBe(true);
    expect(M.pret({ identite: "reglee", sortie: 1 })).toBe(false);
    expect(M.pret({ identite: "vide", platine: 1281, sortie: 1 })).toBe(false);
  });
});

describe("InterphoneMots.echec", () => {
  it("chaque mot du programme a sa phrase, sans le mot brut", () => {
    for (const mot of ["demande", "identite", "expiree", "refusee", "injoignable", "occupee", "rejetee", "delai", "interne", "absent"]) {
      const p = M.echec(502, mot);
      expect(p.length, mot).toBeGreaterThan(10);
      expect(p, mot).not.toBe(M.echec(502, "mot inconnu"));
    }
  });
  it("les refus du site, et un mot inconnu n'est jamais recopié", () => {
    expect(M.echec(403, "not allowed")).toBe("Réservé au propriétaire d'Igor.");
    expect(M.echec(409, "en cours")).toBe("Une commande est déjà en cours.");
    expect(M.echec(429, "too soon")).toBe("Trop rapproché : attendre quelques secondes.");
    expect(M.echec(503, "interphone non réglé")).toBe("L'interphone n'est pas réglé.");
    expect(M.echec(502, "<b>x</b>")).toBe("La commande a échoué.");
    // Le délai ne dit pas que rien n'a bougé : l'ordre est peut-être parti.
    expect(M.echec(502, "delai")).toContain("vérifier le portail");
  });
});

describe("la page", () => {
  it("la section est cachée au départ et son fichier est servi", () => {
    expect(PAGE).toContain('<section id="interphone" hidden>');
    expect(PAGE).toContain('<script src="/site/reglages-interphone.js"></script>');
    expect(FICHIERS_ONGLETS).toContain("reglages-interphone.js");
  });
  it("le contenu du fichier ne va que dans la demande au serveur", () => {
    expect(SOURCE).not.toMatch(/innerHTML|insertAdjacentHTML|localStorage|sessionStorage|console\./);
  });
});
