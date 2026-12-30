/* eslint-disable @typescript-eslint/no-explicit-any */
// « Qui peut joindre qui » : une lecture prudente. Réseaux et règles inventés.
import { describe, expect, it } from "vitest";
import type { Modele } from "../mur/machines-modele.js";
import { DETAILS_MAX, matriceDesRegles } from "./regles.js";

const zone = (id: string, nom: string, n: number) => ({ id, nom, reseau: `10.9.${n}.0/24`, passerelle: `10.9.${n}.1` });
const M = { sources: { reseau: "ok" }, zones: [zone("a", "Bureau", 1), zone("b", "Objets", 2)], elements: [{ id: "x", zone: "b", noeuds: ["10.9.2.5"] }] } as unknown as Modele;
const regle = (x: object) => ({ enabled: true, action: "pass", iface: "opt1", dir: "in", proto: "any", src: "any", dst: "any", port: "", descr: "règle", quick: true, src_not: false, dst_not: false, iface_not: false, ...x });
const DEFAUT = regle({ action: "block", iface: "", quick: false, descr: "Refus par défaut" });
const lire = (rules: object[], plus: object = {}, m = M) => matriceDesRegles(m, { carte: {
  rules, rules_total: rules.length, rules_full: true, traffic: [{ key: "wan", name: "WAN" }, { key: "opt1", name: "Bureau" }, { key: "opt2", name: "Objets" }], vlans: [{ name: "Bureau", gateway: "10.9.1.1" }, { name: "Objets", gateway: "10.9.2.1" }],
  gateways: [{ key: "wan" }], nodes: [{ id: "net:X", kind: "remote" }], blocked: [{ a: "10.9.2.5", b: "net:X", count: 4 }], ...plus,
} } as any);
const case_ = (rules: object[], de: string, vers: string, plus: object = {}) => lire(rules, plus).cases.find((c) => c.de === de && c.vers === vers)!;
const etat = (rules: object[], de = "a", vers = "b", plus: object = {}) => case_(rules, de, vers, plus).etat;

describe("la matrice des règles", () => {
  it("tout, bloqué, une partie ; et vers Internet", () => {
    expect(etat([regle({}), DEFAUT])).toBe("tout");
    expect(etat([regle({}), DEFAUT], "a", "internet")).toBe("tout");
    expect(etat([regle({}), DEFAUT], "b", "a")).toBe("bloque");
    expect(case_([regle({ port: "443", proto: "TCP", descr: "Web" }), DEFAUT], "a", "b")).toMatchObject({ etat: "partie", detail: ["Autorise : Web (TCP, port 443)", "Bloque : Refus par défaut"] });
    expect(etat([regle({ dst: "opt2", action: "block" }), regle({})])).toBe("bloque");
    expect(etat([regle({ dst: "opt2", action: "block" }), regle({})], "a", "internet")).toBe("tout");
    expect(etat([regle({ dst: "opt2", dst_not: true }), DEFAUT])).toBe("bloque");
    expect(etat([regle({ dst: "10.9.2.7" }), DEFAUT])).toBe("partie");
    expect(etat([regle({ dst: "10.0.0.0/8", action: "block" }), regle({})])).toBe("bloque");
    expect(etat([regle({ dst: "10.0.0.0/8", action: "block" }), regle({})], "a", "internet")).toBe("tout");
    expect(case_([DEFAUT], "b", "internet").refus).toBe(4);
  });
  it("l'ordre compte : quick, la première ; sinon, la dernière", () => {
    const bloque = regle({ action: "block" }), passe = regle({});
    expect(etat([bloque, passe])).toBe("bloque");
    expect(etat([passe, bloque])).toBe("tout");
    expect(etat([{ ...bloque, quick: false }, { ...passe, quick: false }])).toBe("tout");
    expect(etat([{ ...passe, quick: false }, { ...bloque, quick: false }])).toBe("bloque");
    expect(etat([{ ...bloque, quick: false }, passe])).toBe("tout");
  });
  it("le moindre doute vaut « inconnu », jamais « bloqué » ni « tout »", () => {
    expect(etat([regle({ dst: "MES_SERVEURS" }), DEFAUT])).toBe("inconnu");
    expect(etat([regle({ dst: "MES_SERVEURS", action: "block" }), regle({})])).toBe("inconnu");
    expect(etat([regle({ iface: "GROUPE" }), DEFAUT])).toBe("inconnu");
    expect(etat([regle({ sched: "nuit" }), DEFAUT])).toBe("inconnu");
    expect(etat([regle({ gateway: "TUNNEL" }), DEFAUT])).toBe("inconnu");
    expect(etat([regle({ gateway: "TUNNEL" }), DEFAUT], "a", "internet")).toBe("tout");
    expect(etat([regle({ action: "autre" }), DEFAUT])).toBe("inconnu");
    expect(etat([regle({ dir: "out", iface: "opt2", action: "block" }), regle({})])).toBe("inconnu");
    // Une partie bloquée avant une partie permise : elles peuvent être la même.
    expect(etat([regle({ action: "block", port: "22" }), regle({ port: "SERVICES" }), DEFAUT])).toBe("inconnu");
    // Une intégration d'avant, sans l'ordre ni la portée ; une liste coupée ; rien qui tranche.
    expect(etat([{ enabled: true, action: "pass", iface: "opt1", src: "any", dst: "any", proto: "any", port: "" }])).toBe("inconnu");
    expect(case_([regle({})], "a", "b", { rules_total: 900 })).toMatchObject({ etat: "inconnu", detail: ["La liste des règles est incomplète", "Autorise : règle"] });
    expect(case_([regle({ iface: "opt2" })], "a", "b")).toMatchObject({ etat: "inconnu", detail: ["Aucune règle lue ne tranche"] });
    expect(etat([regle({ ipv: "inet6" }), DEFAUT])).toBe("inconnu");
    expect(etat([regle({}), DEFAUT], "a", "b", { traffic: [] })).toBe("inconnu");
  });
  it("OPNsense ne dit pas s'il donne tout : rien n'est affirmé", () => {
    for (const rules_full of [false, undefined]) expect(case_([regle({}), DEFAUT], "a", "b", { rules_full })).toMatchObject({ etat: "inconnu", detail: ["La liste des règles est incomplète", "Autorise : règle"] });
  });
  it("l'ordre est celui d'OPNsense, pas celui de la liste ; un ordre à trous vaut « inconnu »", () => {
    const bloque = regle({ action: "block", order: "400000.0000001" }), passe = regle({ iface: "", order: "200000.0000010" }), avant = regle({ action: "block", order: "200000.0000009" });
    expect(etat([bloque, passe])).toBe("tout");
    expect(etat([bloque, passe, avant])).toBe("bloque");
    expect(etat([bloque, regle({})])).toBe("inconnu");
  });
  it("un alias qui porte le nom d'un réseau n'est pas ce réseau", () => {
    expect(etat([regle({ dst: "Objets", action: "block" }), regle({})])).toBe("inconnu");
    expect(etat([regle({ dst: "Objets net", action: "block" }), regle({})])).toBe("bloque");
    expect(etat([regle({ dst: "__opt2_network", action: "block" }), regle({})])).toBe("bloque");
  });
  it("les règles internes d'OPNsense ne brouillent rien", () => {
    const internes = [regle({ action: "block", src: "<virusprot>", iface: "" }), regle({ action: "block", port: "0", iface: "" }), regle({ iface: "", dst: "(self)" }), regle({ iface: "lo0" }), regle({ iface: "", ipv: "inet6", proto: "ipv6-icmp" }), regle({ dir: "out", iface: "" })];
    expect(etat([...internes, regle({}), DEFAUT])).toBe("tout");
    expect(etat([...internes, DEFAUT])).toBe("bloque");
  });
  it("bornée ; sans règles ou sans pare-feu, elle le dit", () => {
    const m = lire([...Array.from({ length: 20 }, (_, i) => regle({ port: String(i + 1), descr: `r${i}` })), DEFAUT]);
    expect(m.cases).toHaveLength(4);
    expect(m.cases[0].detail).toHaveLength(DETAILS_MAX);
    expect(lire([])).toEqual({ etat: "absente", zones: [], cases: [] });
    expect(lire([], {}, { ...M, sources: { reseau: "injoignable" } } as any).etat).toBe("injoignable");
  });
});
