import { describe, expect, it } from "vitest";
import { detailPiece, valeurLisible, vueMaison, type RegistreHa } from "./maison.js";
import { fabriqueJetons } from "./jetons-mur.js";
import { JetonsAction } from "../../pieces/actions.js";
import { RegistreMur } from "./registre.js";

const E = (entity_id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id, state, attributes });
const tout = () => true;
const f = () => fabriqueJetons({ porte: "mur", personne: "maison", role: "mur", appareil: "m1" }, { peutAppeler: () => true, son: false }, new JetonsAction());

// Un home lab tel que Home Assistant le montre : des dizaines d'entités par machine.
const LAB = [
  E("binary_sensor.docker_portainer", "on", { friendly_name: "Docker Portainer", device_class: "running" }),
  E("sensor.docker_portainer_cpu", "0.4321", { friendly_name: "Docker Portainer CPU", unit_of_measurement: "%" }),
  E("sensor.docker_portainer_memory", "35.4", { friendly_name: "Docker Portainer Mémoire", unit_of_measurement: "MB" }),
  E("sensor.docker_portainer_started", "2026-12-01T08:00:00+00:00", { friendly_name: "Docker Portainer Démarré", device_class: "timestamp" }),
  E("event.docker_portainer_evenement", "2026-12-01T08:00:00.000+00:00", { friendly_name: "Docker Portainer Événement" }),
  E("button.docker_portainer_restart", "unknown", { friendly_name: "Docker Portainer Redémarrer" }),
  E("binary_sensor.docker_grafana", "off", { friendly_name: "Docker Grafana", device_class: "running" }),
  E("sensor.docker_grafana_cpu", "0", { friendly_name: "Docker Grafana CPU", unit_of_measurement: "%" }),
  E("sensor.proxmox_vm_101_status", "running", { friendly_name: "Proxmox VM 101 Statut" }),
  E("update.proxmox_vm_101", "on", { friendly_name: "Proxmox VM 101 Mise à jour" }),
  E("sensor.opnsense_wan_debit", "184.26", { friendly_name: "Débit WAN", unit_of_measurement: "Mbit/s" }),
];

describe("Maison › Réseau et home lab : une tuile par machine", () => {
  it("regroupe par préfixe de nom, sans registre : une tuile par conteneur, son état résumé, le détail dedans", () => {
    const d = detailPiece(vueMaison(LAB, [], tout), "reseau", f())!;
    expect(d.machines!.map((m) => [m.nom, m.etat, m.maj])).toEqual([
      ["Docker Grafana", "arret", false],
      ["Proxmox VM 101", "marche", true],
      ["Débit WAN", "inconnu", false],
      ["Docker Portainer", "marche", false],
    ]);
    const portainer = d.machines!.find((m) => m.nom === "Docker Portainer")!;
    expect(portainer.resume).toBe("En marche");
    // Ni l'événement ni l'horodatage ; les nombres arrondis, l'unité lisible.
    expect(portainer.details.map((x) => [x.libelle, x.valeur ?? x.etat])).toEqual([["État", "on"], ["CPU", "0,43 %"], ["Mémoire", "35 Mo"], ["Redémarrer", "unknown"]]);
    expect(portainer.details.find((x) => x.libelle === "Redémarrer")!.jetons.appuyer).toBeTruthy();
    expect(d.machines!.find((m) => m.nom === "Proxmox VM 101")!.resume).toBe("En marche · mise à jour disponible");
    expect(d.machines!.find((m) => m.nom === "Débit WAN")!.resume).toBe("184 Mbit/s");
    expect(d.synthese).toBe("1 conteneur en marche · 1 machine en marche · 1 arrêté · 1 mise à jour");
    expect(JSON.stringify(d)).not.toContain("event.");
    expect(JSON.stringify(d)).not.toContain("2026-12-01");
  });

  it("avec le registre de Home Assistant : par appareil, sans les entités de diagnostic, de configuration ou cachées", () => {
    const registre: RegistreHa = {
      caches: new Set(["sensor.docker_portainer_cpu"]),
      appareils: new Map([
        ["binary_sensor.docker_portainer", { id: "d1", nom: "Hôte des conteneurs" }],
        ["sensor.docker_portainer_memory", { id: "d1", nom: "Hôte des conteneurs" }],
        ["binary_sensor.docker_grafana", { id: "d1", nom: "Hôte des conteneurs" }],
      ]),
    };
    const d = detailPiece(vueMaison(LAB.slice(0, 7), [], tout, registre), "reseau", f())!;
    const hote = d.machines!.find((m) => m.nom === "Hôte des conteneurs")!;
    expect(hote.details.map((x) => x.entite)).toEqual(["binary_sensor.docker_portainer", "sensor.docker_portainer_memory", "binary_sensor.docker_grafana"]);
    expect(JSON.stringify(d)).not.toContain("docker_portainer_cpu");
  });

  it("« Ailleurs » : sans les entités techniques ni cachées, rangées par appareil", () => {
    const etats = [
      E("switch.prise_bureau", "on", { friendly_name: "Prise du bureau" }),
      E("switch.prise_bureau_voyant", "on", { friendly_name: "Prise du bureau Voyant" }),
      E("button.prise_bureau_reboot", "unknown", { friendly_name: "Prise du bureau Reboot" }),
      E("switch.cachee", "on", { friendly_name: "Cachée" }),
      E("light.couloir", "off", { friendly_name: "Couloir" }),
    ];
    const registre: RegistreHa = { caches: new Set(["switch.cachee"]), appareils: new Map([["switch.prise_bureau", { id: "p", nom: "Prise connectée" }]]) };
    const v = vueMaison(etats, [], tout, registre, { modifier: true });
    expect(v.pieces.map((p) => p.nom)).toEqual(["Lumières", "Prises"]);
    expect(v.pieces[1].appareils.map((a) => a.entite)).toEqual(["switch.prise_bureau"]);
    expect(v.pieces[1].appareils[0].appareil).toBe("Prise connectée");
  });

  it("écrit les nombres pour quelqu'un : arrondis, virgule, unités françaises", () => {
    expect(valeurLisible("35.4", "MB")).toBe("35 Mo");
    expect(valeurLisible("0.4321", "%")).toBe("0,43 %");
    expect(valeurLisible("0.4", "%")).toBe("0,4 %");
    expect(valeurLisible("1536.2", "GiB")).toBe("1 536 Gio");
    expect(valeurLisible("12.345", "°C")).toBe("12,3 °C");
    expect(valeurLisible("running", undefined)).toBeUndefined();
  });
});

describe("le registre de Home Assistant, pour le mur", () => {
  it("lit en arrière-plan, garde 10 min, et une panne laisse le dernier connu (ou rien)", async () => {
    let t = 0, n = 0, panne = true;
    const r = new RegistreMur(async (cmd) => {
      n++;
      if (panne) throw new Error("hors ligne");
      return cmd.type === "config/entity_registry/list"
        ? [{ entity_id: "sensor.a", device_id: "d1", entity_category: "diagnostic" }, { entity_id: "switch.b", device_id: "d1", hidden_by: null }, { entity_id: "switch.c", hidden_by: "user" }]
        : [{ id: "d1", name: "Boîte", name_by_user: "Ma boîte" }];
    }, () => t);
    expect(r.courant()).toBeUndefined();
    await r.enCours;
    expect(r.courant()).toBeUndefined();
    panne = false;
    t += 61_000;
    r.courant();
    await r.enCours;
    const c = r.courant()!;
    expect([...c.caches].sort()).toEqual(["sensor.a", "switch.c"]);
    expect(c.appareils.get("switch.b")).toEqual({ id: "d1", nom: "Ma boîte" });
    const avant = n;
    r.courant();
    expect(n).toBe(avant);
    t += 601_000;
    panne = true;
    r.courant();
    await r.enCours;
    expect(r.courant()).toBe(c);
  });
});
