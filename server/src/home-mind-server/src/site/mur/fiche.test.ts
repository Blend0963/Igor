import { describe, expect, it } from "vitest";
import { ficheDe, voisinesDe } from "./fiche.js";
import type { EtatHa } from "../../pieces/resolveurs.js";

const E = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): EtatHa => ({ entity_id, state, attributes });
const tout = () => true;

describe("la fiche d'une entité ou d'une machine", () => {
  it("une entité de 20 attributs donne 12 lignes au plus", () => {
    const attrs: Record<string, unknown> = { friendly_name: "Capteur" };
    for (let i = 0; i < 20; i++) attrs[`attribut_${i}`] = `valeur ${i}`;
    const f = ficheDe(E("sensor.capteur", "12", attrs), [], tout);
    expect(f.lignes).toHaveLength(12);
    expect(f.titre).toBe("Capteur");
  });

  it("un interrupteur de VM porte un bouton marqué lourd", () => {
    const f = ficheDe(E("switch.vm_101", "on", { friendly_name: "VM 101" }), [], tout);
    expect(f.boutons).toHaveLength(1);
    expect(f.boutons[0]).toMatchObject({ service: "switch.turn_off", entites: ["switch.vm_101"], lourd: true });
    expect(f.boutons[0].libelle).toBe("Arrêter");
  });

  it("une lampe porte un bouton ordinaire, qui bascule selon l'état", () => {
    const allumee = ficheDe(E("light.salon", "on", { friendly_name: "Salon" }), [], tout);
    expect(allumee.boutons[0]).toMatchObject({ libelle: "Éteindre", service: "light.turn_off", lourd: false });
    const eteinte = ficheDe(E("light.salon", "off", { friendly_name: "Salon" }), [], tout);
    expect(eteinte.boutons[0]).toMatchObject({ libelle: "Allumer", service: "light.turn_on", lourd: false });
  });

  it("un portail ou un bouton de redémarrage est lourd", () => {
    expect(ficheDe(E("cover.portail", "closed", { friendly_name: "Portail", supported_features: 3 }), [], tout).boutons[0]).toMatchObject({ service: "cover.open_cover", lourd: true });
    expect(ficheDe(E("button.vm_101_reboot", "unknown", { friendly_name: "VM 101 Redémarrer" }), [], tout).boutons[0]).toMatchObject({ service: "button.press", lourd: true });
  });

  it("3 boutons au plus, ceux de la machine après celui de l'entité, sans entité illisible", () => {
    const voisines = [
      E("switch.docker_a", "on", { friendly_name: "Docker A" }),
      E("button.docker_a_restart", "unknown", { friendly_name: "Docker A Redémarrer" }),
      E("button.docker_a_stop", "unknown", { friendly_name: "Docker A Arrêter" }),
      E("button.docker_a_pause", "unknown", { friendly_name: "Docker A Pause" }),
    ];
    const f = ficheDe(E("binary_sensor.docker_a", "on", { friendly_name: "Docker A", device_class: "running" }), voisines, (id) => id !== "button.docker_a_stop");
    expect(f.boutons.length).toBeLessThanOrEqual(3);
    expect(f.boutons.map((b) => b.entites[0])).not.toContain("button.docker_a_stop");
    expect(f.boutons.length).toBe(3);
  });

  it("les voisines donnent des lignes lisibles ; une voisine illisible n'apparaît pas", () => {
    const voisines = [
      E("sensor.docker_a_cpu", "42.456", { friendly_name: "Docker A CPU", unit_of_measurement: "%" }),
      E("sensor.docker_a_secret", "x", { friendly_name: "Docker A Cachée" }),
    ];
    const f = ficheDe(E("binary_sensor.docker_a", "on", { friendly_name: "Docker A" }), voisines, (id) => !id.includes("secret"));
    expect(f.lignes).toContainEqual({ libelle: "CPU", valeur: "42 %" });
    expect(JSON.stringify(f)).not.toContain("Cachée");
  });

  it("ne montre ni jeton, ni mot de passe, ni structure imbriquée", () => {
    const f = ficheDe(E("sensor.x", "1", { friendly_name: "X", api_token: "abc", mot_de_passe: "pw", password: "pw", liste: [1, 2], objet: { a: 1 }, vide: "", ok: "oui", nb: 3, vrai: true }), [], tout);
    const texte = JSON.stringify(f);
    expect(texte).not.toContain("abc");
    expect(texte).not.toContain("pw");
    expect(f.lignes.map((l) => l.libelle)).toEqual(expect.arrayContaining(["Ok", "Nb", "Vrai"]));
    expect(f.lignes).toHaveLength(3);
  });

  it("ne montre ni adresse IP, ni adresse MAC, ni nom d'hôte", () => {
    const f = ficheDe(E("sensor.x", "1", {
      friendly_name: "X", ip_address: "192.0.2.5", ip: "192.0.2.6", host: "192.0.2.7", hostname: "198.51.100.1", mac: "00:00:5e:00:53:01", mac_address: "00-00-5E-00-53-02",
      reseau: "203.0.113.9", v6: "2001:db8::1", autre_mac: "00:00:5e:00:53:03", ok: "visible",
    }), [E("sensor.x_ip", "192.0.2.50", { friendly_name: "X Adresse" })], tout);
    const texte = JSON.stringify(f);
    for (const a of ["192.0.2", "198.51.100", "203.0.113", "00:00:5e", "00-00-5E", "2001:db8"]) expect(texte).not.toContain(a);
    expect(f.lignes).toEqual([{ libelle: "Ok", valeur: "visible" }]);
  });

  it("démarrer une machine est lourd aussi, pas allumer une lampe", () => {
    expect(ficheDe(E("switch.vm_101", "off", { friendly_name: "VM 101" }), [], tout).boutons[0]).toMatchObject({ libelle: "Démarrer", service: "switch.turn_on", lourd: true });
    expect(ficheDe(E("switch.docker_a", "off", { friendly_name: "Docker A" }), [], tout).boutons[0].lourd).toBe(true);
    expect(ficheDe(E("light.salon", "off", { friendly_name: "Salon" }), [], tout).boutons[0].lourd).toBe(false);
  });

  it("dit l'état en français", () => {
    expect(ficheDe(E("switch.x", "on"), [], tout).etat).toBe("Allumé");
    expect(ficheDe(E("sensor.x", "unavailable"), [], tout).etat).toBe("Indisponible");
    expect(ficheDe(E("sensor.x", "3.5", { unit_of_measurement: "°C" }), [], tout).etat).toBe("3,5 °C");
  });

  it("voisinesDe : les autres entités de la même machine, lisibles seulement", () => {
    const etats = [
      E("binary_sensor.docker_a", "on", { friendly_name: "Docker A", device_class: "running" }),
      E("sensor.docker_a_cpu", "4", { friendly_name: "Docker A CPU", unit_of_measurement: "%" }),
      E("sensor.docker_b_cpu", "9", { friendly_name: "Docker B CPU", unit_of_measurement: "%" }),
      E("binary_sensor.docker_b", "on", { friendly_name: "Docker B", device_class: "running" }),
    ];
    expect(voisinesDe("binary_sensor.docker_a", etats, tout).map((e) => e.entity_id)).toEqual(["sensor.docker_a_cpu"]);
    expect(voisinesDe("binary_sensor.docker_a", etats, (id) => id !== "sensor.docker_a_cpu")).toEqual([]);
    expect(voisinesDe("light.salon", etats, tout)).toEqual([]);
  });
});

describe("la fiche suit ce que sait l'appareil", () => {
  const E2 = (entity_id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id, state, attributes });
  it("un volet sans « ouvrir » ni « fermer », un ventilateur qui ne s'éteint pas : aucun bouton inventé", () => {
    expect(ficheDe(E2("cover.store", "closed", { friendly_name: "Store", supported_features: 4 }), [], () => true).boutons).toEqual([]);
    expect(ficheDe(E2("fan.extracteur", "on", { friendly_name: "Extracteur", supported_features: 32 }), [], () => true).boutons).toEqual([]);
    expect(ficheDe(E2("fan.extracteur", "off", { friendly_name: "Extracteur", supported_features: 32 }), [], () => true).boutons.map((b) => b.service)).toEqual(["fan.turn_on"]);
  });
});
