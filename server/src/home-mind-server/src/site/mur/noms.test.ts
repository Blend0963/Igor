import { describe, expect, it } from "vitest";
import { nomPropre, sansAdresse } from "./noms.js";
import { ficheDe } from "./fiche.js";
import { appareilsReseau } from "./maison.js";
import { resoudre, type ContexteResolution, type EtatHa } from "../../pieces/resolveurs.js";
import "../../pieces/resolveurs-formes.js";
import { lireRef } from "../../pieces/schema.js";

const E = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): EtatHa => ({ entity_id, state, attributes });
// Des adresses de documentation seulement.
describe("sansAdresse (pure)", () => {
  it("retire les motifs IPv4, IPv6 et MAC d'un nom", () => {
    expect(sansAdresse("NAS 192.0.2.10")).toBe("NAS");
    expect(sansAdresse("192.0.2.10 NAS")).toBe("NAS");
    expect(sansAdresse("Imprimante aa:bb:cc:dd:ee:ff")).toBe("Imprimante");
    expect(sansAdresse("Imprimante AA-BB-CC-DD-EE-FF")).toBe("Imprimante");
    expect(sansAdresse("Box 2001:db8::1")).toBe("Box");
    expect(sansAdresse("Box (2001:db8:0:0:0:0:0:1)")).toBe("Box");
    expect(sansAdresse("Salon")).toBe("Salon");
  });

  it("un nom qui n'était qu'une adresse devient vide", () => {
    expect(sansAdresse("192.0.2.10")).toBe("");
    expect(sansAdresse("aa:bb:cc:dd:ee:ff")).toBe("");
  });
});

describe("nomPropre : le friendly_name, jamais l'identifiant ni l'adresse", () => {
  it("friendly_name nettoyé", () => {
    expect(nomPropre(E("device_tracker.nas", "home", { friendly_name: "NAS 192.0.2.10" }))).toBe("NAS");
  });

  it("friendly_name qui n'est qu'une adresse : on retombe sur l'identifiant nettoyé, sinon « Appareil »", () => {
    expect(nomPropre(E("device_tracker.imprimante_salon", "home", { friendly_name: "192.0.2.10" }))).toBe("imprimante salon");
    expect(nomPropre(E("device_tracker.aa_bb_cc_dd_ee_ff", "home", { friendly_name: "aa:bb:cc:dd:ee:ff" }))).toBe("Appareil");
    expect(nomPropre(E("device_tracker.192_0_2_10", "home"))).toBe("Appareil");
  });
});

describe("rien d'une adresse dans la mosaïque, le schéma et la fiche (M-1)", () => {
  const LAB: EtatHa[] = [
    E("device_tracker.nas", "home", { friendly_name: "NAS 192.0.2.10", source_type: "router", host_name: "nas-de-bob.lan", ip: "192.0.2.10" }),
    E("device_tracker.aa_bb_cc_dd_ee_ff", "home", { friendly_name: "aa:bb:cc:dd:ee:ff", source_type: "router" }),
  ];
  const ctx = (): ContexteResolution => ({ ecran: "mur", lisible: () => true, etats: async () => LAB, now: () => 0, jetonFiche: () => "J".repeat(22) });

  it("la mosaïque : noms nettoyés, aucune adresse ni nom d'hôte dans la sortie", async () => {
    const r = await resoudre("mosaique", lireRef("mosaique", { source: "homelab.machines" })!, ctx());
    expect(r.ok).toBe(true);
    const t = JSON.stringify(r);
    expect(t).not.toMatch(/192\.0\.2|aa:bb|aa_bb|aa-bb|nas-de-bob/i);
    expect(r.ok && (r.donnees.tuiles as { nom: string }[]).map((x) => x.nom).sort()).toEqual(["Appareil", "NAS"]);
  });

  it("le schéma : idem", async () => {
    const r = await resoudre("schema", lireRef("schema", { source: "homelab.schema" })!, ctx());
    expect(JSON.stringify(r)).not.toMatch(/192\.0\.2|aa:bb|aa_bb|aa-bb|nas-de-bob/i);
  });

  it("la liste du réseau (maison.ts) : le nom est propre", () => {
    const apps = appareilsReseau(LAB, () => true);
    expect(apps.map((a) => a.nom).sort()).toEqual(["Appareil", "NAS"]);
  });

  it("une machine rangée par le registre : le nom de l'appareil est nettoyé aussi", async () => {
    const registre = { appareils: new Map([["device_tracker.nas", { id: "dev1", nom: "NAS 192.0.2.10" }]]), caches: new Set<string>() } as never;
    const apps = appareilsReseau(LAB, () => true, registre).map((a) => ({ ...a, jetons: {} }));
    const { machinesReseau } = await import("./maison.js");
    const noms = machinesReseau(apps).map((m) => m.nom);
    expect(noms.join("|")).not.toMatch(/192\.0\.2/);
    expect(noms).toContain("NAS");
  });

  it("la fiche : le titre est propre, host_name n'est pas montré", () => {
    const f = ficheDe(LAB[0], [], () => true);
    expect(f.titre).toBe("NAS");
    expect(JSON.stringify(f)).not.toMatch(/192\.0\.2|nas-de-bob/);
  });
});
