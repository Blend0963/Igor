import { describe, expect, it } from "vitest";
import { fusionner } from "./fusion.js";

const L = (...l: string[]) => l.join("\n");
const base = L("# Travaux", "", "- [ ] Rappeler Paul", "- [ ] Acheter les joints", "- [ ] Prévenir les voisins", "", "Fin");

describe("fusionner (fusion à trois, ligne par ligne)", () => {
  it("garde les deux quand ils touchent des lignes différentes", () => {
    const mien = base.replace("- [ ] Rappeler Paul", "- [x] Rappeler Paul");
    const sien = base.replace("Fin", "Fin\nUne ligne de plus");
    expect(fusionner(base, mien, sien)).toEqual({ ok: true, texte: mien.replace("Fin", "Fin\nUne ligne de plus") });
  });
  it("prend un côté quand l'autre n'a rien changé", () => {
    const mien = L("tout", "autre");
    expect(fusionner(base, mien, base)).toEqual({ ok: true, texte: mien });
    expect(fusionner(base, base, mien)).toEqual({ ok: true, texte: mien });
  });
  it("le même changement des deux côtés n'est pas un conflit", () => {
    const x = base.replace("Fin", "Fin !");
    expect(fusionner(base, x, x)).toEqual({ ok: true, texte: x });
  });
  it("une ligne retirée d'un côté, rien de l'autre : retirée", () => {
    const mien = base.replace("- [ ] Acheter les joints\n", "");
    const sien = base.replace("Fin", "Fin.");
    expect(fusionner(base, mien, sien)).toEqual({ ok: true, texte: mien.replace("Fin", "Fin.") });
  });
  it("la même ligne changée autrement des deux côtés : conflit", () => {
    expect(fusionner(base, base.replace("Fin", "Fin A"), base.replace("Fin", "Fin B"))).toEqual({ ok: false });
  });
  it("une ligne retirée d'un côté et changée de l'autre : conflit", () => {
    expect(fusionner(base, base.replace("- [ ] Acheter les joints\n", ""), base.replace("joints", "joints gris"))).toEqual({ ok: false });
  });
  it("deux ajouts différents au même endroit : conflit (rien n'est perdu, la copie le gardera)", () => {
    expect(fusionner(base, base + "\nA", base + "\nB")).toEqual({ ok: false });
  });
  it("une note trop longue pour être comparée ligne par ligne : conflit plutôt qu'une fusion fausse", () => {
    const gros = Array.from({ length: 3000 }, (_, i) => `ligne ${i}`).join("\n");
    expect(fusionner(gros, gros + "\na", "b\n" + gros)).toEqual({ ok: false });
  });
});
