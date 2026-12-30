/* eslint-disable @typescript-eslint/no-explicit-any */
// Le schéma du réseau en blocs : noms et adresses neutres, et rien qui ne soit mesuré.
import { describe, expect, it } from "vitest";
import { ECHANGES_MAX, schemaReseau } from "./schema-reseau.js";

const el = (id: string, o: object = {}) => ({ id, nom: id, type: "appareil", zone: null, etat: "on", entites: [], ...o });
const modele = (o: object = {}): any => ({
  sources: { reseau: "ok", proxmox: "ok", docker: "ok" }, aVoir: [], resume: { bloques: 12 },
  zones: [{ id: "10", nom: "Chez nous", passerelle: "192.0.2.1" }, { id: "20", nom: "Services", passerelle: "192.0.2.65" }, { id: "d", nom: "VPN · loin", distant: true }],
  elements: [el("pc", { zone: "10", noeuds: ["192.0.2.5"], wifi: { signal: -50 } }), el("vieux", { zone: "10", etat: "absent", wifi: { signal: -50 } }), el("hote", { type: "hote", cpu: 33.6 }),
    el("vm-a", { type: "vm", hote: "hote", zone: "20", etat: "alerte", noeuds: ["192.0.2.70"] }), el("vm-b", { type: "vm", hote: "hote", zone: "20", etat: "off" }), el("ct", { type: "ct", hote: "vm-a", zone: "20" }), el("sw", { type: "reseau", nom: "Commutateur" })],
  ...o,
});
const CARTE = {
  vlans: [{ name: "BUREAU", gateway: "192.0.2.1" }, { name: "SERVICES", gateway: "192.0.2.65" }],
  traffic: [{ key: "wan", name: "WAN", in: 40, out: 2 }, { key: "opt9", name: "DEHORS", in: 3, out: 0.5 }, { key: "opt1", name: "BUREAU", in: 1, out: 30.004 }],
  gateways: [{ name: "SECOURS", key: "opt5", genre: "mobile", etat: "coupee", active: false }, { name: "WAN", key: "wan", genre: "internet", etat: "ok", active: true, delai: 8, perte: 0 }, { name: "SORTIE", key: "opt9", genre: "tunnel", etat: "lente", active: false }],
  nodes: [{ id: "router", kind: "router" }, { id: "192.0.2.5", kind: "device", name: "brut" }, { id: "192.0.2.70", kind: "device" }, { id: "net:Op", kind: "remote", name: "Op" }],
  edges: [{ a: "net:Op", b: "192.0.2.5", mbps: 2 }, { a: "192.0.2.5", b: "net:Op", mbps: 5 }, { a: "192.0.2.70", b: "192.0.2.5", mbps: 1 }, { a: "router", b: "192.0.2.5", mbps: 0.001 }, { a: "192.0.2.70", b: "net:Op", bytes: 9e9 }],
};
const sources = (carte: unknown = CARTE, etats: Record<string, string> = {}): any => ({
  carte, etat: (id: string) => (id in etats ? { state: etats[id] } : undefined),
  registres: { appareils: [], eteintes: [], entites: Object.keys(etats).map((id) => ({ id, plateforme: "opnsense", appareil: "x", discrete: false })) },
});

describe("le schéma du réseau", () => {
  it("les sorties vers Internet, avec leur état et leur débit", () => {
    const { internet, routeur } = schemaReseau(modele(), sources(), () => true)!;
    expect(internet.fibre).toEqual({ nom: "Internet", etat: "on", active: true, debit: { recu: 40, envoye: 2 }, delai: 8, perte: 0 });
    expect(internet.mobile).toEqual({ nom: "4G", etat: "off", active: false });
    expect(internet.tunnel).toEqual({ nom: "Tunnel VPN", etat: "lent", active: false, debit: { recu: 3, envoye: 0.5 } });
    // Le tunnel passe par la fibre : il n'est pas compté deux fois.
    expect(routeur).toEqual({ nom: "OPNsense", debit: { recu: 40, envoye: 2 }, refus: 12 });
  });
  it("un réseau renommé garde son débit, lu du côté de ses appareils ; un réseau sans mesure n'en a pas", () => {
    expect(schemaReseau(modele(), sources(), () => true)!.reseaux).toEqual([{ id: "10", nom: "Chez nous", appareils: 1, debit: { recu: 30, envoye: 1 } }, { id: "20", nom: "Services", appareils: 1 }]);
  });
  it("les équipements, le Wi-Fi et le serveur", () => {
    const x = schemaReseau(modele(), sources(), () => true)!;
    expect(x.equipements).toEqual([{ id: "sw", nom: "Commutateur", etat: "on" }]);
    expect(x.wifi).toEqual({ n: 1 });
    expect(x.serveur).toEqual({ id: "hote", nom: "hote", etat: "on", cpu: 34, machines: 2, aVoir: 1 });
  });
  it("les échanges : les deux sens réunis, les vrais noms, rien sans débit mesuré", () => {
    expect(schemaReseau(modele(), sources(), () => true)!.echanges).toEqual([{ de: "pc", vers: "Op", sous: "Chez nous", internet: true, debit: 7 }, { de: "vm-a", vers: "pc", sous: "Services", internet: false, debit: 1 }]);
    const edges = Array.from({ length: 50 }, (_, i) => ({ a: "192.0.2.5", b: `n${i}`, mbps: i + 1 }));
    const nodes = [...CARTE.nodes, ...edges.map((e) => ({ id: e.b, kind: "device", name: e.b }))];
    expect(schemaReseau(modele(), sources({ ...CARTE, nodes, edges }), () => true)!.echanges).toHaveLength(ECHANGES_MAX);
  });
  it("la charge du routeur, seulement si elle est lisible et sensée", () => {
    const e = { "sensor.routeur_cpu_usage": "12.4", "sensor.routeur_memory_used_percentage": "unavailable" };
    expect(schemaReseau(modele(), sources(CARTE, e), () => true)!.routeur).toMatchObject({ cpu: 12 });
    expect(schemaReseau(modele(), sources(CARTE, e), () => true)!.routeur).not.toHaveProperty("memoire");
    expect(schemaReseau(modele(), sources(CARTE, e), () => false)!.routeur).not.toHaveProperty("cpu");
  });
  it("sans le droit sur les passerelles : le débit du WAN, état inconnu", () => {
    const { internet } = schemaReseau(modele(), sources({ ...CARTE, gateways: undefined }), () => true)!;
    expect(internet).toEqual({ fibre: { nom: "Internet", etat: "inconnu", active: true, debit: { recu: 40, envoye: 2 } } });
  });
  it("une intégration plus ancienne, une carte muette ou bancale", () => {
    const vieille = schemaReseau(modele(), sources({ nodes: [], edges: [] }), () => true)!;
    expect([vieille.internet, vieille.echanges, vieille.routeur]).toEqual([{}, [], { nom: "OPNsense", refus: 12 }]);
    const muet = modele({ sources: { reseau: "injoignable", proxmox: "ok", docker: "ok" }, resume: {} });
    expect(schemaReseau(muet, sources(), () => true)).toMatchObject({ internet: {}, serveur: { machines: 2 }, echanges: [] });
    expect(schemaReseau(muet, sources(), () => true)).not.toHaveProperty("routeur");
    expect(schemaReseau({ ...muet, elements: [] }, sources(), () => true)).toBeUndefined();
    expect(() => schemaReseau(modele(), sources({ traffic: 3, gateways: [null, 4], edges: "x", nodes: [{}], vlans: {} }), () => true)).not.toThrow();
  });
});
