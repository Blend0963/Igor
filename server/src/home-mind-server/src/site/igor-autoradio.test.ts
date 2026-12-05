/**
 * L'événement `igor` vers l'autoradio (Igor sur la route, croquis 69) : les messages de la maison et
 * les notifications utiles, pour l'autoradio du même propriétaire seulement, en mémoire seulement.
 * Tout est inventé : ni lieu, ni appareil, ni personne de la maison.
 */
import { describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import type { Device } from "./devices.js";
import { DeviceMessages, type Outgoing } from "./device-messages.js";
import {
  IGOR_ALERTES_PAR_MINUTE, IGOR_EXPIRE_MAX, IGOR_GARDES, IGOR_PAR_MINUTE, IgorAutoradio, messageIgor, SORTES_IGOR, URGENCES_IGOR,
} from "./igor-autoradio.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, notify: true, read: ["*"], phone: "tout" },
  { name: "autoradio", device: true, read: ["sensor.*"], phone: "telecommande" },
  { name: "tablette", device: true, notify: true, read: ["light.*"] },
] });
const T0 = 2_000_000_000_000;
const id = (c: string) => c.repeat(24);
const dev = (i: string, role: string, owner?: string, state: Device["state"] = "active"): Device =>
  ({ id: id(i), name: `Appareil ${i}`, role, publicKey: "", fingerprint: "", state, createdAt: 0, ...(owner ? { owner } : {}) });

/** Un banc : des appareils, un faux flux par appareil (ouvert ou non), l'heure à la main. */
function banc(appareils: Device[], ouverts: string[] = appareils.map((d) => d.id)) {
  let now = T0;
  const recus = new Map<string, Outgoing[]>();
  const ouvertures: Array<(d: Device) => Outgoing[]> = [];
  const lignes: string[] = [];
  const messages = {
    push(deviceId: string, out: Outgoing): boolean {
      if (!ouverts.includes(deviceId)) return false;
      recus.set(deviceId, [...(recus.get(deviceId) ?? []), out]);
      return true;
    },
    onOpening(give: (d: Device) => Outgoing[]) { ouvertures.push(give); },
  };
  const igor = new IgorAutoradio({ roles: ROLES, devices: { list: () => appareils }, messages, now: () => now, log: (l) => lignes.push(l) });
  return {
    igor, lignes,
    avance: (ms: number) => { now += ms; },
    recus: (i: string) => (recus.get(id(i)) ?? []).filter((o) => o.event === "igor").map((o) => o.data),
    ouvre: (i: string) => ouvertures.flatMap((g) => g(appareils.find((d) => d.id === id(i))!)).filter((o) => o.event === "igor").map((o) => o.data),
  };
}

describe("le message `igor` : sa forme", () => {
  it("donne exactement { id, a, sorte, titre, texte, urgence, expire }, nettoyé et borné", () => {
    const m = messageIgor({ sorte: "colis", titre: "  Colis\u0007 livré\n", texte: `Devant la porte ${"x".repeat(300)}` }, T0)!;
    expect(Object.keys(m).sort()).toEqual(["a", "expire", "id", "sorte", "texte", "titre", "urgence"]);
    expect(m.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(m).toMatchObject({ a: T0, sorte: "colis", titre: "Colis livré", urgence: "info" });
    expect(Array.from(m.texte)).toHaveLength(240);
    expect(Array.from(messageIgor({ sorte: "maison", titre: "T".repeat(200) }, T0)!.titre)).toHaveLength(80);
    expect(m.expire).toBeGreaterThan(T0);
    expect(m.expire - T0).toBeLessThanOrEqual(IGOR_EXPIRE_MAX);
  });

  it("les sortes et les urgences sont des listes fermées ; l'urgence suit la sorte, sauf si on la donne", () => {
    expect([...SORTES_IGOR]).toEqual(["alarme", "ouverture", "colis", "sonnette", "message", "maison", "conseil", "alerte"]);
    expect([...URGENCES_IGOR]).toEqual(["info", "conseil", "alerte"]);
    expect(messageIgor({ sorte: "ailleurs" as never, titre: "x" }, T0)).toBeUndefined();
    expect(messageIgor({ sorte: "maison", titre: "x", urgence: "grave" as never }, T0)).toBeUndefined();
    expect(messageIgor({ sorte: "alarme", titre: "Alarme" }, T0)!.urgence).toBe("alerte");
    expect(messageIgor({ sorte: "alerte", titre: "x" }, T0)!.urgence).toBe("alerte");
    expect(messageIgor({ sorte: "conseil", titre: "x" }, T0)!.urgence).toBe("conseil");
    expect(messageIgor({ sorte: "ouverture", titre: "x" }, T0)!.urgence).toBe("conseil");
    expect(messageIgor({ sorte: "sonnette", titre: "x" }, T0)!.urgence).toBe("info");
    expect(messageIgor({ sorte: "maison", titre: "x", urgence: "alerte" }, T0)!.urgence).toBe("alerte");
  });

  it("un titre vide vaut « Igor » ; l'heure de péremption donnée est bornée à 24 h, une heure passée est refusée", () => {
    expect(messageIgor({ sorte: "maison", titre: " \n" }, T0)!.titre).toBe("Igor");
    expect(messageIgor({ sorte: "maison", titre: "x", expire: T0 + 60_000 }, T0)!.expire).toBe(T0 + 60_000);
    expect(messageIgor({ sorte: "maison", titre: "x", expire: T0 + 10 * IGOR_EXPIRE_MAX }, T0)!.expire).toBe(T0 + IGOR_EXPIRE_MAX);
    expect(messageIgor({ sorte: "maison", titre: "x", expire: T0 }, T0)).toBeUndefined();
    expect(messageIgor({ sorte: "maison", titre: "x", expire: Number.NaN }, T0)).toBeUndefined();
  });

  it("un message d'un tiers ne porte que « Message de <prénom> », jamais son texte ni son titre", () => {
    const m = messageIgor({ sorte: "message", titre: "Zoé : rentre vite", texte: "Le code est 1234", de: "Zoé" }, T0)!;
    expect(m.titre).toBe("Message de Zoé");
    expect(m.texte).toBe("");
    expect(JSON.stringify(m)).not.toMatch(/1234|rentre/);
    expect(messageIgor({ sorte: "message", titre: "x", texte: "y", de: "Jean-Pierre" }, T0)!.titre).toBe("Message de Jean-Pierre");
    // Ce qui n'est pas un prénom (un texte glissé dans `de`) ne passe pas.
    for (const de of [undefined, "", "Zoé : le code est 1234", "a".repeat(41), "<b>Zoé</b>", "12"]) {
      expect(messageIgor({ sorte: "message", titre: "x", texte: "y", de }, T0)!.titre, String(de)).toBe("Message d'un proche");
    }
  });
});

describe("IgorAutoradio : à qui, quand, combien", () => {
  const appareils = [
    dev("a", "telephone", "proprietaire"), dev("b", "autoradio", "proprietaire"), dev("c", "autoradio", "autre"),
    dev("d", "autoradio"), dev("e", "tablette", "proprietaire"), dev("f", "autoradio", "proprietaire", "revoked"),
  ];

  it("va aux seuls autoradios actifs du même propriétaire, renseigné", () => {
    const b = banc(appareils);
    expect(b.igor.pousser("proprietaire", { sorte: "colis", titre: "Colis livré" })).toBe(1);
    expect(b.recus("b")).toHaveLength(1);
    expect(b.recus("b")[0]).toMatchObject({ sorte: "colis", titre: "Colis livré", urgence: "info" });
    for (const autre of ["a", "c", "d", "e", "f"]) expect(b.recus(autre), autre).toEqual([]);
    expect(b.igor.pousser(undefined, { sorte: "colis", titre: "x" })).toBe(0);
    expect(b.igor.pousser("", { sorte: "colis", titre: "x" })).toBe(0);
    expect(b.recus("d")).toEqual([]);
    expect(b.igor.pousser("proprietaire", { sorte: "nimporte" as never, titre: "x" })).toBe(0);
  });

  it("gardé en mémoire jusqu'à sa péremption : donné à l'ouverture du flux de l'autoradio, pas après", () => {
    const b = banc(appareils, []);
    expect(b.igor.pousser("proprietaire", { sorte: "sonnette", titre: "On sonne" })).toBe(0);
    expect(b.igor.pousser("proprietaire", { sorte: "alarme", titre: "Alarme déclenchée" })).toBe(0);
    expect(b.ouvre("b").map((m) => m.sorte)).toEqual(["sonnette", "alarme"]);
    expect(b.ouvre("c")).toEqual([]);
    expect(b.ouvre("a")).toEqual([]);
    b.avance(6 * 60_000); // la sonnette (5 min) est périmée, l'alarme (30 min) ne l'est pas
    expect(b.ouvre("b").map((m) => m.sorte)).toEqual(["alarme"]);
    b.avance(30 * 60_000);
    expect(b.ouvre("b")).toEqual([]);
  });

  it("n'en garde que les derniers, et rien pour un propriétaire sans autoradio", () => {
    const b = banc(appareils, []);
    for (let i = 0; i < IGOR_GARDES + 5; i++) {
      b.igor.pousser("proprietaire", { sorte: "maison", titre: `n${i}` });
      b.avance(10_000);
    }
    const gardes = b.ouvre("b");
    expect(gardes).toHaveLength(IGOR_GARDES);
    expect(gardes.at(-1)!.titre).toBe(`n${IGOR_GARDES + 4}`);
    const seul = banc([dev("a", "telephone", "seul")], []);
    expect(seul.igor.pousser("seul", { sorte: "maison", titre: "x" })).toBe(0);
  });

  it("débit borné par propriétaire : au-delà, retenu, et le journal ne dit jamais ni titre ni texte", () => {
    const b = banc(appareils);
    for (let i = 0; i < IGOR_PAR_MINUTE + 3; i++) b.igor.pousser("proprietaire", { sorte: "maison", titre: `Secret ${i}`, texte: "texte privé" });
    expect(b.recus("b")).toHaveLength(IGOR_PAR_MINUTE);
    expect(b.igor.pousser("autre", { sorte: "maison", titre: "x" })).toBe(1); // l'autre propriétaire n'est pas gêné
    // Une alerte n'est jamais retenue par les messages ordinaires : elle a sa propre réserve (bornée).
    expect(b.igor.pousser("proprietaire", { sorte: "alarme", titre: "Alarme" })).toBe(1);
    expect(b.igor.pousser("proprietaire", { sorte: "maison", titre: "x", urgence: "alerte" })).toBe(1);
    for (let i = 2; i < IGOR_ALERTES_PAR_MINUTE; i++) expect(b.igor.pousser("proprietaire", { sorte: "alerte", titre: `a${i}` })).toBe(1);
    expect(b.igor.pousser("proprietaire", { sorte: "alerte", titre: "de trop" })).toBe(0);
    b.avance(61_000);
    expect(b.igor.pousser("proprietaire", { sorte: "maison", titre: "x" })).toBe(1);
    expect(b.lignes.length).toBeGreaterThan(0);
    expect(b.lignes.join("\n")).not.toMatch(/Secret|privé|proprietaire/);
  });

  it("une notification partie vers le téléphone d'un propriétaire part aussi vers son autoradio, une fois", () => {
    const deux = [...appareils, dev("g", "telephone", "proprietaire"), dev("h", "telephone", "autre"), dev("i", "telephone")];
    const b = banc(deux);
    const destinataires = deux.filter((d) => d.role === "telephone" || d.role === "tablette");
    expect(b.igor.depuisNotification(destinataires, { title: "Rappel", text: "Sortir les poubelles", sorte: "maison" })).toBe(2);
    expect(b.recus("b")).toHaveLength(1); // deux téléphones du même propriétaire : un seul message
    expect(b.recus("b")[0]).toMatchObject({ sorte: "maison", titre: "Rappel", texte: "Sortir les poubelles", urgence: "info" });
    expect(b.recus("c")).toHaveLength(1);
    expect(b.recus("d")).toEqual([]); // l'autoradio sans propriétaire
    // Une notification qui ne va qu'à une tablette ou à un autoradio ne fait rien de plus.
    expect(b.igor.depuisNotification([deux[4]], { title: "x", text: "y" })).toBe(0);
    expect(b.igor.depuisNotification([deux[1]], { title: "x", text: "y" })).toBe(0);
    // Sans sorte dite (l'API sans `sorte`) : on ne sait pas si c'est une personne qui écrit, le titre seul part.
    b.igor.depuisNotification([deux[0]], { title: "Zoé", text: "Le code est 1234" });
    expect(b.recus("b").at(-1)).toMatchObject({ sorte: "maison", titre: "Zoé", texte: "" });
    // La sorte et l'auteur donnés passent ; un message de tiers perd son texte.
    b.igor.depuisNotification([deux[0]], { title: "Zoé", text: "Le code est 1234", sorte: "message", de: "Zoé" });
    expect(b.recus("b").at(-1)).toMatchObject({ sorte: "message", titre: "Message de Zoé", texte: "" });
  });
});

describe("DeviceMessages : les notifications passent aussi par l'autoradio", () => {
  const appareils = [dev("a", "telephone", "proprietaire"), dev("b", "autoradio", "proprietaire")];

  it("notifyRoles, et notify quand on lui dit la sorte (l'API), préviennent l'écouteur ; il ne fait jamais échouer l'envoi", () => {
    const messages = new DeviceMessages({ roles: ROLES, devices: { list: () => appareils }, now: () => T0, log: () => {} });
    const vus: Array<[string[], unknown]> = [];
    messages.onNotification((devices, note) => { vus.push([devices.map((d) => d.id), note]); });
    messages.onNotification(() => { throw new Error("cassé"); });
    expect(messages.notify("telephone", "Colis", "Devant la porte", { sorte: "colis" })).toBe(1);
    expect(messages.notifyRoles("Rappel", "Sortir les poubelles")).toBe(1);
    expect(messages.notify("autoradio", "x", "y", {})).toBe(1);
    // Les notifications internes du site à un appareil (mises à jour, essai) ne disent rien de plus.
    expect(messages.notify(id("a"), "Mises à jour", "Igor 9.9.9 est prêt")).toBe(1);
    expect(vus).toEqual([
      [[id("a")], { title: "Colis", text: "Devant la porte", sorte: "colis" }],
      [[id("a")], { title: "Rappel", text: "Sortir les poubelles", sorte: "maison" }],
      [[id("b")], { title: "x", text: "y" }],
    ]);
  });

  it("branché pour de bon : le téléphone reçoit sa notification, l'autoradio son message `igor`", () => {
    const messages = new DeviceMessages({ roles: ROLES, devices: { list: () => appareils }, now: () => T0, log: () => {} });
    const igor = new IgorAutoradio({ roles: ROLES, devices: { list: () => appareils }, messages, now: () => T0, log: () => {} });
    messages.onNotification((devices, note) => igor.depuisNotification(devices, note));
    const flux: Outgoing[] = [];
    const ferme = messages.subscribe(id("b"), (o) => flux.push(o));
    messages.notify("telephone", "Porte du garage", "Restée ouverte", { sorte: "ouverture" });
    ferme();
    expect(flux.map((o) => o.event)).toEqual(["igor"]);
    expect(flux[0].data).toMatchObject({ sorte: "ouverture", titre: "Porte du garage", texte: "Restée ouverte", urgence: "conseil" });
    expect(messages.pending(id("a"))[0]).toMatchObject({ event: "message" });
    // Rien dans la file gardée (sur disque) de l'autoradio : à la réouverture de son flux, le même
    // message revient de la mémoire d'IgorAutoradio (même id), pas comme une notification.
    const rouvert = messages.pending(id("b"));
    expect(rouvert.map((o) => o.event)).toEqual(["igor"]);
    expect(rouvert[0].data.id).toBe(flux[0].data.id);
  });
});

describe("sur la porte entière : GET /site/app/evenements", () => {
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  async function listen(res: Response, ms: number): Promise<string> {
    const reader = res.body!.getReader();
    let text = "";
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const part = await Promise.race([reader.read(), wait(end - Date.now()).then(() => null)]);
      if (!part || part.done) break;
      text += new TextDecoder().decode(part.value);
    }
    reader.cancel().catch(() => {});
    return text;
  }
  const igors = (text: string) =>
    [...text.matchAll(/event: (\w+)\ndata: (.*)\n\n/g)].filter((m) => m[1] === "igor").map((m) => JSON.parse(m[2]) as Record<string, unknown>);

  it("une notification du téléphone arrive à l'autoradio du même propriétaire, pas à celui d'un autre", async () => {
    const { bench } = await import("./app-test-kit.js");
    const b = await bench(ROLES, { events: { subscribe: () => () => {} }, streamCheckMs: 1000, heartbeatMs: 1000 } as never);
    try {
      await b.device("telephone");
      const car = await b.device("autoradio");
      const autre = await b.device("autoradio", "Autre", "quelqu'un d'autre");
      const flux = car("GET", "/evenements");
      const fluxAutre = autre("GET", "/evenements");
      await wait(150);
      expect(b.messages.notify("telephone", "Porte du garage", "Restée ouverte", { sorte: "ouverture" })).toBe(1);
      const [vu, vuAutre] = await Promise.all([flux.then((r) => listen(r, 400)), fluxAutre.then((r) => listen(r, 400))]);
      expect(igors(vu)).toEqual([expect.objectContaining({ sorte: "ouverture", titre: "Porte du garage", texte: "Restée ouverte", urgence: "conseil" })]);
      expect(igors(vuAutre)).toEqual([]);
      // À la réouverture : le même message, tant qu'il n'est pas périmé.
      expect(igors(await listen(await car("GET", "/evenements"), 300))).toHaveLength(1);
    } finally { b.close(); }
  });
});
