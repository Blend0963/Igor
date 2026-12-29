import { describe, expect, it } from "vitest";
import commandes from "./cas-commandes.json" with { type: "json" };
import secrets from "./cas-secrets.json" with { type: "json" };
import { commandeNette, modifie } from "./classement.js";
import { MASQUE, masquer } from "./masque.js";

describe("lecture ou modification, et masque des secrets (cas partagés avec le PC)", () => {
  it("chaque commande est classée ; un doute vaut « modifie »", () => {
    expect(commandes.filter((c) => modifie(c.commande) !== c.modifie)).toEqual([]);
    // Plus strict ici que sur le PC : un tube entre deux lectures, sudo et les guillemets valent un doute.
    for (const c of ["dmesg | tail", "ls && pwd", "sudo ls", "grep 'a b' c", "ls *.log", "echo $HOME", "constructor", "toString a", undefined, 3]) expect([c, modifie(c)]).toEqual([c, true]);
  });
  it("une commande rendue tient sur une ligne, sans signe invisible", () => {
    for (const c of ["ls\nrm a", "a\u202eb", "a\u200bb", "a\tb", "a\u0007", "", " ", "x".repeat(501), 3]) expect(commandeNette(c)).toBeUndefined();
    expect(commandeNette(" docker ps ")).toBe("docker ps");
  });
  it("chaque secret disparaît, le reste se lit encore", () => {
    for (const c of secrets) for (const x of c.doit_disparaitre) expect(masquer(c.texte)).not.toContain(x);
    expect(masquer("DB_PASSWORD=FAUX\nAUTRE=visible")).toBe(`DB_PASSWORD=${MASQUE}\nAUTRE=visible`);
    const banal = "CONTAINER ID   IMAGE            STATUS\n3f2a9c1b7d10   exemple:1.2.3    Up 3 days (healthy)\n/dev/sda1  50G  12G  36G  25% /\nerror: connection refused at 192.0.2.9:443\nsha de l'image exemple@sha256:" + "ab12".repeat(16);
    expect(masquer(banal)).toBe(banal);
    expect(masquer(masquer("token: FAUX"))).toBe(`token: ${MASQUE}`);
  });
  it("un long texte hostile ne bloque pas le cœur", () => {
    const t = Date.now();
    for (const x of ["pass".repeat(2000), "a-".repeat(4000), "<token ".repeat(1100), "key:".repeat(2000), "A1a".repeat(2700), "mysql ".repeat(1300), "-----BEGIN ".repeat(700), `${"A".repeat(60)}\n`.repeat(130), "x://".repeat(2000)]) masquer(x);
    expect(Date.now() - t).toBeLessThan(1500);
  });
});
