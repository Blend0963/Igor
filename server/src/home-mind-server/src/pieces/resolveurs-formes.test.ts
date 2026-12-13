import { describe, expect, it } from "vitest";
import { Agenda } from "../agenda/agenda.js";
import { setVieAcces } from "./resolveurs-vie.js";
import { resoudre, type ContexteResolution, type EtatHa } from "./resolveurs.js";
import "./resolveurs-formes.js";
import { lireRef } from "./schema.js";
import type { Reseau } from "../site/mur/reseau.js";

const T = Date.parse("2026-12-14T09:00:00Z");
const E = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): EtatHa => ({ entity_id, state, attributes });

// Des adresses de documentation seulement.
const RESEAU: Reseau = {
  vlans: [{ id: "serveurs", nom: "Serveurs", reseau: "192.0.2.0/24" }, { id: "invites", nom: "Invités", reseau: "198.51.100.0/24" }],
};

const LAB: EtatHa[] = [
  E("binary_sensor.docker_portainer", "on", { friendly_name: "Docker Portainer", device_class: "running", ip_address: "192.0.2.10" }),
  E("sensor.docker_portainer_cpu", "42", { friendly_name: "Docker Portainer CPU", unit_of_measurement: "%" }),
  E("binary_sensor.docker_grafana", "off", { friendly_name: "Docker Grafana", device_class: "running", ip_address: "198.51.100.7" }),
  E("sensor.docker_grafana_cpu", "0", { friendly_name: "Docker Grafana CPU", unit_of_measurement: "%" }),
  E("binary_sensor.docker_loki", "unavailable", { friendly_name: "Docker Loki", device_class: "running" }),
  E("sensor.docker_loki_cpu", "unavailable", { friendly_name: "Docker Loki CPU", unit_of_measurement: "%" }),
  E("sensor.proxmox_vm_101_status", "running", { friendly_name: "Proxmox VM 101 Statut" }),
  E("update.proxmox_vm_101", "off", { friendly_name: "Proxmox VM 101 Mise à jour" }),
  E("light.salon", "on", { friendly_name: "Salon" }),
];

const ctx = (o: Partial<ContexteResolution> = {}): ContexteResolution => ({
  ecran: "mur", lisible: () => true, etats: async () => LAB, now: () => T,
  jetonFiche: (id) => `J${id}`.replace(/[^A-Za-z0-9_-]/g, "_").padEnd(22, "x").slice(0, 22), ...o,
});
const ref = (type: "mosaique" | "schema", filtre?: Record<string, string>) => lireRef(type, { source: type === "schema" ? "homelab.schema" : "homelab.machines", ...(filtre ? { filtre } : {}) })!;

type Tuile = { id: string; nom: string; etat: string; jeton?: string; mesure?: { libelle: string; valeur: number } };
const tuiles = (r: Awaited<ReturnType<typeof resoudre>>): Tuile[] => (r.ok ? (r.donnees.tuiles as Tuile[]) : []);

describe("la mosaïque des machines", () => {
  it("une tuile par machine, son état, sa mesure et un jeton de fiche", async () => {
    const r = await resoudre("mosaique", ref("mosaique"), ctx());
    expect(r.ok).toBe(true);
    const t = tuiles(r);
    expect(t.map((x) => [x.nom, x.etat]).sort()).toEqual([
      ["Docker Grafana", "eteint"], ["Docker Loki", "muet"], ["Docker Portainer", "allume"], ["Proxmox VM 101", "allume"],
    ].sort());
    const p = t.find((x) => x.nom === "Docker Portainer")!;
    expect(p.mesure).toEqual({ libelle: "CPU", valeur: 0.42 });
    expect(p.jeton).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  it("filtre.etat = eteint ne garde que les machines éteintes", async () => {
    const t = tuiles(await resoudre("mosaique", ref("mosaique", { etat: "eteint" }), ctx()));
    expect(t.map((x) => x.nom)).toEqual(["Docker Grafana"]);
    expect(tuiles(await resoudre("mosaique", ref("mosaique", { etat: "muet" }), ctx())).map((x) => x.nom)).toEqual(["Docker Loki"]);
  });

  it("filtre.vlan ne garde que les machines de ce VLAN", async () => {
    const t = tuiles(await resoudre("mosaique", ref("mosaique", { vlan: "invites" }), ctx({ reseau: () => RESEAU })));
    expect(t.map((x) => x.nom)).toEqual(["Docker Grafana"]);
  });

  it("une entité que le rôle ne lit pas n'apparaît pas", async () => {
    const lisible = (id: string) => !id.includes("grafana");
    const t = tuiles(await resoudre("mosaique", ref("mosaique"), ctx({ lisible })));
    expect(t.map((x) => x.nom)).not.toContain("Docker Grafana");
    expect(JSON.stringify(t)).not.toContain("grafana");
  });

  it("sans jeton de fiche possible, la tuile n'en porte pas", async () => {
    const t = tuiles(await resoudre("mosaique", ref("mosaique"), ctx({ jetonFiche: undefined })));
    expect(t.length).toBeGreaterThan(0);
    expect(t.every((x) => !("jeton" in x))).toBe(true);
  });

  it("aucune machine : pas de carte vide, une erreur dite en clair", async () => {
    const r = await resoudre("mosaique", ref("mosaique"), ctx({ etats: async () => [E("light.salon", "on")] }));
    expect(r.ok).toBe(false);
  });

  it("coupe à 40 tuiles", async () => {
    const etats = Array.from({ length: 60 }, (_, i) => E(`binary_sensor.docker_svc${i}`, "on", { friendly_name: `Docker Svc${i}`, device_class: "running" }));
    const r = await resoudre("mosaique", ref("mosaique"), ctx({ etats: async () => etats }));
    expect(tuiles(r).length).toBeLessThanOrEqual(40);
  });

  it("l'ancien type homelab rend la même mosaïque", async () => {
    const r = await resoudre("homelab", {}, ctx());
    expect(r.ok && Array.isArray(r.donnees.tuiles)).toBe(true);
  });
});

type Schema = { groupes: { id: string; nom: string }[]; boites: { id: string; nom: string; groupe: string; etat: string }[]; liens: unknown[] };
const schema = async (c: ContexteResolution, filtre?: Record<string, string>): Promise<Schema | undefined> => {
  const r = await resoudre("schema", ref("schema", filtre), c);
  return r.ok ? (r.donnees as unknown as Schema) : undefined;
};

describe("le schéma réseau par VLAN", () => {
  it("sans fichier de réseau : toutes les boîtes dans « Non classé »", async () => {
    const s = (await schema(ctx()))!;
    expect(s.groupes).toEqual([{ id: "non_classe", nom: "Non classé" }]);
    expect(s.boites.length).toBe(4);
    expect(s.boites.every((b) => b.groupe === "non_classe")).toBe(true);
  });

  it("un fichier de réseau illisible (la lecture lève) : la même chose, sans erreur", async () => {
    const s = (await schema(ctx({ reseau: () => { throw new Error("illisible"); } })))!;
    expect(s.groupes).toEqual([{ id: "non_classe", nom: "Non classé" }]);
    expect(s.boites.length).toBe(4);
  });

  it("range les boîtes par VLAN d'après leur adresse ; le reste va en « Non classé »", async () => {
    const s = (await schema(ctx({ reseau: () => RESEAU })))!;
    expect(s.groupes.map((g) => g.id).sort()).toEqual(["invites", "non_classe", "serveurs"]);
    const groupe = (nom: string) => s.boites.find((b) => b.nom === nom)?.groupe;
    expect(groupe("Docker Portainer")).toBe("serveurs");
    expect(groupe("Docker Grafana")).toBe("invites");
    expect(groupe("Proxmox VM 101")).toBe("non_classe");
  });

  it("n'affiche pas un groupe sans boîte", async () => {
    const s = (await schema(ctx({ reseau: () => RESEAU, etats: async () => LAB.filter((e) => e.entity_id.includes("portainer")) })))!;
    expect(s.groupes.map((g) => g.id)).toEqual(["serveurs"]);
  });

  it("une entité que le rôle ne lit pas n'apparaît pas", async () => {
    const s = (await schema(ctx({ lisible: (id) => !id.includes("proxmox") })))!;
    expect(s.boites.map((b) => b.nom)).not.toContain("Proxmox VM 101");
    expect(JSON.stringify(s)).not.toContain("proxmox");
  });

  it("filtre.vlan et filtre.etat", async () => {
    const c = ctx({ reseau: () => RESEAU });
    expect((await schema(c, { vlan: "serveurs" }))!.boites.map((b) => b.nom)).toEqual(["Docker Portainer"]);
    expect((await schema(c, { etat: "eteint" }))!.boites.map((b) => b.nom)).toEqual(["Docker Grafana"]);
  });

  it("aucune machine : une erreur, pas un schéma vide", async () => {
    expect(await schema(ctx({ etats: async () => [E("light.salon", "on")] }))).toBeUndefined();
  });
});

describe("la chronologie", () => {
  const chrono = (r: Record<string, unknown>, c: ContexteResolution) => resoudre("chronologie", lireRef("chronologie", r)!, c);

  it("agenda : les rendez-vous des prochains jours (7 par défaut), dans l'ordre", async () => {
    const agenda = new Agenda({ chemin: ":memory:", fuseau: () => "Europe/Paris" });
    setVieAcces({ agenda, proprietaire: () => "camille", fuseau: () => "Europe/Paris" });
    const c = ctx({ personne: "camille" });
    const vide = await chrono({ source: "agenda" }, c);
    expect(vide.ok).toBe(false);
    agenda.ajouter("camille", { titre: "Dentiste", debut: "2026-12-14T11:00", fin: "2026-12-14T12:00" });
    agenda.ajouter("camille", { titre: "Loin", debut: "2027-01-03T11:00", fin: "2027-01-03T12:00" });
    const r = await chrono({ source: "agenda" }, c);
    expect(r.ok && (r.donnees.evenements as { titre: string }[]).map((e) => e.titre)).toEqual(["Dentiste"]);
    const long = await chrono({ source: "agenda", jours: 31 }, c);
    expect(long.ok && (long.donnees.evenements as { titre: string }[]).map((e) => e.titre)).toEqual(["Dentiste", "Loin"]);
  });

  it("entité : les changements d'état de l'historique", async () => {
    const historique = async () => [{ a: T - 7_200_000, etat: "off" }, { a: T - 3_600_000, etat: "on" }];
    const r = await chrono({ source: "entite", entite: "light.salon", jours: 2 }, ctx({ historique }));
    expect(r.ok && (r.donnees.evenements as { a: number; titre: string }[]).map((e) => [e.a, e.titre])).toEqual([
      [T - 7_200_000, "Salon : éteint"], [T - 3_600_000, "Salon : allumé"],
    ]);
  });

  it("entité : refusée si le rôle ne la lit pas, ou sans historique", async () => {
    const historique = async () => [{ a: T, etat: "on" }];
    expect((await chrono({ source: "entite", entite: "light.salon" }, ctx({ historique, lisible: () => false }))).ok).toBe(false);
    expect((await chrono({ source: "entite", entite: "light.salon" }, ctx())).ok).toBe(false);
  });

  it("entité : un historique vide ou qui échoue n'est pas une frise vide", async () => {
    expect((await chrono({ source: "entite", entite: "light.salon" }, ctx({ historique: async () => [] }))).ok).toBe(false);
    expect((await chrono({ source: "entite", entite: "light.salon" }, ctx({ historique: async () => { throw new Error("x"); } }))).ok).toBe(false);
  });

  it("l'historique lu est plafonné : 7 jours au plus, 500 points au plus, les plus récents gardés (M-4)", async () => {
    const demande: number[] = [];
    const historique = async (_id: string, de: number, a: number) => {
      demande.push(a - de);
      return Array.from({ length: 2000 }, (_, i) => ({ a: T - (2000 - i) * 1000, etat: i % 2 ? "on" : "off" }));
    };
    const r = await chrono({ source: "entite", entite: "light.salon", jours: 31 }, ctx({ historique }));
    expect(demande).toEqual([7 * 86_400_000]);
    const ev = r.ok ? (r.donnees.evenements as { a: number }[]) : [];
    // 500 points gardés d'une alternance on/off : 500 changements, dont on ne montre que les 30 derniers.
    expect(ev.length).toBe(30);
    expect(ev[29].a).toBe(T - 1000);
    expect(r.ok && r.resume).toMatch(/sur 7 jours/);
  });

  it("l'historique d'une entité ne garde que 500 points, même rendus par une source trop bavarde (M-4)", async () => {
    // 100 points différents puis 500 points égaux : seuls les 500 derniers sont lus, il n'y a donc qu'un changement.
    const historique = async () => Array.from({ length: 600 }, (_, i) => ({ a: T - (600 - i) * 1000, etat: i < 100 ? `s${i}` : "x" }));
    const r = await chrono({ source: "entite", entite: "sensor.puissance" }, ctx({ historique }));
    const ev = r.ok ? (r.donnees.evenements as { a: number }[]) : [];
    expect(ev.length).toBe(1);
    expect(ev[0].a).toBe(T - 500 * 1000);
    const { POINTS_HISTORIQUE_MAX, JOURS_HISTORIQUE_MAX } = await import("./resolveurs-formes.js");
    expect([POINTS_HISTORIQUE_MAX, JOURS_HISTORIQUE_MAX]).toEqual([500, 7]);
  });

  it("coupe à 30 événements, les plus récents", async () => {
    const historique = async () => Array.from({ length: 50 }, (_, i) => ({ a: T - (50 - i) * 60_000, etat: i % 2 ? "on" : "off" }));
    const r = await chrono({ source: "entite", entite: "light.salon" }, ctx({ historique }));
    const ev = r.ok ? (r.donnees.evenements as { a: number }[]) : [];
    expect(ev.length).toBe(30);
    expect(ev[29].a).toBe(T - 60_000);
  });
});

describe("la limite s'applique après les filtres", () => {
  const beaucoup = (n: number): EtatHa[] => Array.from({ length: n }, (_, i) =>
    E(`binary_sensor.docker_svc${i}`, "on", { friendly_name: `Docker Svc${String(i).padStart(2, "0")}`, device_class: "running", ...(i === 49 ? { ip_address: "198.51.100.9" } : {}) }));

  it("une machine au-delà de la 40e est trouvée par le filtre vlan", async () => {
    const r = await resoudre("mosaique", ref("mosaique", { vlan: "invites" }), ctx({ etats: async () => beaucoup(55), reseau: () => RESEAU }));
    expect(tuiles(r).map((x) => x.nom)).toEqual(["Docker Svc49"]);
  });

  it("un schéma de 55 machines a 55 boîtes ; une mosaïque est coupée à 40", async () => {
    const s = await schema(ctx({ etats: async () => beaucoup(55) }));
    expect(s!.boites.length).toBe(55);
    expect(tuiles(await resoudre("mosaique", ref("mosaique"), ctx({ etats: async () => beaucoup(55) }))).length).toBe(40);
  });
});

describe("le contexte d'un tour de mur", () => {
  it("les tuiles portent un jeton de fiche lié à ce mur, seulement pour un mur", async () => {
    const { contexteDuTour } = await import("./demande.js");
    const { FICHES } = await import("../site/mur/jetons-mur.js");
    const demande = (porte: "mur" | "site") => ({
      ecran: "mur" as const, types: ["mosaique" as const], acteur: { porte, personne: "maison", role: "mur", ...(porte === "mur" ? { appareil: "mur-test" } : {}) },
      droits: { peutAppeler: () => true, son: false }, lisible: () => true,
    });
    const c = contexteDuTour(demande("mur"), { etatsDeSecours: async () => LAB, now: () => T });
    const t = tuiles(await resoudre("mosaique", ref("mosaique"), c));
    expect(t.length).toBeGreaterThan(0);
    expect(FICHES.lire(t[0].jeton, "mur-test")).toBeTruthy();
    expect(FICHES.lire(t[0].jeton, "autre-mur")).toBeUndefined();
    const s = contexteDuTour(demande("site"), { etatsDeSecours: async () => LAB, now: () => T });
    expect(tuiles(await resoudre("mosaique", ref("mosaique"), s)).every((x) => !x.jeton)).toBe(true);
  });
});

describe("le schéma complet de nives.net_map", () => {
  const NET = {
    nodes: [
      { id: "router", kind: "router", name: "OPNsense" },
      { id: "192.0.2.10", kind: "device", name: "Serveur A", vlan: "Serveurs" },
      { id: "192.0.2.11", kind: "device", name: "Serveur B", vlan: "Serveurs" },
      { id: "198.51.100.7", kind: "device", name: "Téléphone", vlan: "Invités" },
      { id: "net:Un Opérateur (FR)", kind: "remote", name: "Un Opérateur", cc: "FR" },
    ],
    edges: [
      { a: "192.0.2.10", b: "router", count: 3, bytes: 10, ports: [] },
      { a: "router", b: "192.0.2.10", count: 1, bytes: 1, ports: [] },
      { a: "198.51.100.7", b: "net:Un Opérateur (FR)", count: 2, bytes: 5, ports: [] },
      { a: "inconnu", b: "router", count: 1, bytes: 1, ports: [] },
    ],
  };
  const complet = async (filtre?: Record<string, string>, net: unknown = NET) => {
    const r = await resoudre("schema", ref("schema", filtre), ctx({ reseauComplet: async () => net }));
    return r.ok ? { d: r.donnees as unknown as Schema, resume: r.resume } : undefined;
  };

  it("reprend les VLAN, les nœuds et les liaisons, sans adresse ni nom d'opérateur dans les identifiants", async () => {
    const { d, resume } = (await complet())!;
    expect(d.groupes.map((g) => g.nom).sort()).toEqual(["Internet", "Invités", "Routeur", "Serveurs"]);
    expect(d.boites.map((b) => b.nom)).toEqual(["OPNsense", "Serveur A", "Serveur B", "Téléphone", "Un Opérateur"]);
    expect(d.liens).toEqual([["n1", "n0"], ["n3", "n4"]]);
    expect(JSON.stringify(d)).not.toMatch(/192\.0|198\.51|net:/);
    expect(resume).toBe("schéma complet : 5 nœuds en 4 groupes, 2 liaisons");
  });

  it("filtre.vlan garde ce réseau et le routeur", async () => {
    const { d } = (await complet({ vlan: "serveurs" }))!;
    expect(d.boites.map((b) => b.nom)).toEqual(["OPNsense", "Serveur A", "Serveur B"]);
  });

  it("net_map vide, en erreur ou qui échoue : l'ancien repli, deviné", async () => {
    for (const net of [{ nodes: [], edges: [] }, { nodes: [], edges: [], error: "no opnsense" }, undefined]) {
      const r = await resoudre("schema", ref("schema"), ctx({ reseauComplet: async () => net }));
      expect(r.ok && (r.donnees as unknown as Schema).boites.map((b) => b.nom).sort()).toContain("Docker Portainer");
    }
    const r = await resoudre("schema", ref("schema"), ctx({ reseauComplet: async () => { throw new Error("x"); } }));
    expect(r.ok && (r.donnees as unknown as Schema).liens).toEqual([]);
  });

  it("coupe à 60 boîtes et 120 liens, tout reste relu par le schéma des pièces", async () => {
    const nodes = [{ id: "router", kind: "router", name: "R" }, ...Array.from({ length: 80 }, (_, i) => ({ id: `d${i}`, kind: "device", name: `D${i}`, vlan: "V" }))];
    const edges = nodes.slice(1).map((n) => ({ a: n.id, b: "router" }));
    const { d } = (await complet(undefined, { nodes, edges }))!;
    expect(d.boites.length).toBe(60);
    expect(d.liens.length).toBe(59);
  });

  it("sans lecture du réseau (pas un mur) : l'ancien repli", async () => {
    expect((await schema(ctx()))!.boites.length).toBe(4);
  });
});
