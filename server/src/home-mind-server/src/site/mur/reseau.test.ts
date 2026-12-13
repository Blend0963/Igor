import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chargerReseau, lireReseau, vlanDe, type Reseau } from "./reseau.js";

// Uniquement des adresses de documentation (RFC 5737) : jamais celles de la maison.
const R: Reseau = {
  vlans: [
    { id: "serveurs", nom: "Serveurs", reseau: "192.0.2.0/24" },
    { id: "invites", nom: "Invités", reseau: "198.51.100.0/24" },
    { id: "labo", nom: "Labo", reseau: "192.0.2.64/26" },
  ],
  machines: [{ motif: "nas*", vlan: "serveurs" }, { motif: "cam-?", vlan: "invites" }],
};

describe("le réseau par VLAN", () => {
  it("trouve le VLAN d'une machine par son adresse", () => {
    expect(vlanDe({ nom: "pve", adresse: "192.0.2.5" }, R)).toBe("serveurs");
    expect(vlanDe({ nom: "tel", adresse: "198.51.100.200" }, R)).toBe("invites");
  });

  it("le réseau le plus précis l'emporte", () => {
    expect(vlanDe({ nom: "x", adresse: "192.0.2.70" }, R)).toBe("labo");
  });

  it("sans adresse, le motif du nom donne le VLAN prévu (casse ignorée)", () => {
    expect(vlanDe({ nom: "NAS-sauvegarde" }, R)).toBe("serveurs");
    expect(vlanDe({ nom: "cam-1" }, R)).toBe("invites");
    expect(vlanDe({ nom: "cam-12" }, R)).toBeUndefined();
  });

  it("l'adresse passe avant le motif", () => {
    expect(vlanDe({ nom: "nas1", adresse: "198.51.100.9" }, R)).toBe("invites");
  });

  it("une adresse hors de tout VLAN retombe sur le motif, sinon undefined", () => {
    expect(vlanDe({ nom: "nas2", adresse: "203.0.113.4" }, R)).toBe("serveurs");
    expect(vlanDe({ nom: "inconnu", adresse: "203.0.113.4" }, R)).toBeUndefined();
    expect(vlanDe({ nom: "inconnu" }, R)).toBeUndefined();
    expect(vlanDe({ nom: "x", adresse: "pas une adresse" }, R)).toBeUndefined();
  });

  it("lit un fichier illisible comme un réseau vide", () => {
    expect(lireReseau("pas du json")).toEqual({ vlans: [] });
    expect(lireReseau(null)).toEqual({ vlans: [] });
    expect(lireReseau(42)).toEqual({ vlans: [] });
    expect(lireReseau({ vlans: "non" })).toEqual({ vlans: [] });
  });

  it("ignore un CIDR invalide sans perdre le reste du fichier", () => {
    const r = lireReseau({
      vlans: [
        { id: "ok", nom: "Bon", reseau: "192.0.2.0/24" },
        { id: "faux1", nom: "Faux", reseau: "192.0.2.0/33" },
        { id: "faux2", nom: "Faux", reseau: ["300", "0", "2", "0"].join(".") + "/24" },
        { id: "faux3", nom: "Faux", reseau: "192.0.2/24" },
        { id: "faux4", nom: "Faux", reseau: "pas-un-cidr" },
        { id: "bon2", nom: "Autre", reseau: "198.51.100.0/24" },
      ],
    });
    expect(r.vlans.map((v) => v.id)).toEqual(["ok", "bon2"]);
  });

  it("relit un texte JSON, ignore les motifs et identifiants malformés, et le VLAN réservé", () => {
    const r = lireReseau(JSON.stringify({
      vlans: [{ id: "non_classe", nom: "Réservé", reseau: "192.0.2.0/24" }, { id: "a b", nom: "Espace", reseau: "192.0.2.0/24" }, { id: "s", nom: "S", reseau: "192.0.2.0/24" }],
      machines: [{ motif: "nas*", vlan: "s" }, { motif: "", vlan: "s" }, { motif: "x", vlan: 3 }],
    }));
    expect(r.vlans.map((v) => v.id)).toEqual(["s"]);
    expect(r.machines).toEqual([{ motif: "nas*", vlan: "s" }]);
  });
});

describe("les CIDR limites", () => {
  const un = (reseau: string): Reseau => ({ vlans: [{ id: "v", nom: "V", reseau }] });
  it("/0 couvre toute adresse", () => {
    expect(vlanDe({ nom: "x", adresse: "203.0.113.4" }, un("0.0.0.0/0"))).toBe("v");
  });
  it("/32 ne couvre qu'une adresse", () => {
    expect(vlanDe({ nom: "x", adresse: "192.0.2.7" }, un("192.0.2.7/32"))).toBe("v");
    expect(vlanDe({ nom: "x", adresse: "192.0.2.8" }, un("192.0.2.7/32"))).toBeUndefined();
  });
  it("des bits d'hôte dans la base : 192.0.2.7/24 couvre 192.0.2.0/24", () => {
    const r = un("192.0.2.7/24");
    expect(vlanDe({ nom: "x", adresse: "192.0.2.200" }, r)).toBe("v");
    expect(vlanDe({ nom: "x", adresse: "203.0.113.1" }, r)).toBeUndefined();
  });
  it("un motif pathologique est ignoré, vite", () => {
    const r: Reseau = { vlans: [{ id: "v", nom: "V", reseau: "192.0.2.0/24" }], machines: [{ motif: "*a".repeat(16) + "*b", vlan: "v" }] };
    const t = Date.now();
    expect(vlanDe({ nom: "a".repeat(40) }, r)).toBeUndefined();
    expect(Date.now() - t).toBeLessThan(2000);
  });
  it("les * consécutifs sont fusionnés", () => {
    const r: Reseau = { vlans: [{ id: "v", nom: "V", reseau: "192.0.2.0/24" }], machines: [{ motif: "a****b", vlan: "v" }] };
    expect(vlanDe({ nom: "axxb" }, r)).toBe("v");
  });
});

describe("chargerReseau", () => {
  const dossiers: string[] = [];
  afterEach(() => { for (const d of dossiers.splice(0)) rmSync(d, { recursive: true, force: true }); });
  const dossier = () => { const d = mkdtempSync(join(tmpdir(), "reseau-")); dossiers.push(d); return d; };

  it("un fichier absent donne un réseau vide", () => {
    expect(chargerReseau(dossier())).toEqual({ vlans: [] });
  });

  it("lit reseau.json, le garde 60 s, puis le relit", () => {
    const d = dossier();
    let t = 1_000_000;
    writeFileSync(join(d, "reseau.json"), JSON.stringify({ vlans: [{ id: "a", nom: "A", reseau: "192.0.2.0/24" }] }));
    expect(chargerReseau(d, () => t).vlans.map((v) => v.id)).toEqual(["a"]);
    writeFileSync(join(d, "reseau.json"), JSON.stringify({ vlans: [{ id: "b", nom: "B", reseau: "192.0.2.0/24" }] }));
    t += 59_000;
    expect(chargerReseau(d, () => t).vlans.map((v) => v.id)).toEqual(["a"]);
    t += 2_000;
    expect(chargerReseau(d, () => t).vlans.map((v) => v.id)).toEqual(["b"]);
  });

  it("un fichier qui n'est pas du JSON donne un réseau vide, sans lever", () => {
    const d = dossier();
    writeFileSync(join(d, "reseau.json"), "{ pas du json");
    expect(chargerReseau(d)).toEqual({ vlans: [] });
  });
});
