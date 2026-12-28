import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import { ATTENTE_MS, Bureau, CONCENTRATION_MAX_MS, ETAT_PERIME_MS, siteBureauRoutes } from "./app-bureau.js";
import type { Outgoing } from "./device-messages.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], phone: "tout", notify: true, sendPosition: true },
  { name: "bureau", device: true, bureau: true, talk: true, notify: true },
  { name: "tablette", device: true, read: ["light.*"], notify: true },
] });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const POS = { lat: 48.85, lon: 2.35, accuracy: 12, speed: null, bearing: null, altitude: null, at: 2_000_000_000_000 };
const json = async (r: Response) => ({ status: r.status, body: (await r.json()) as Record<string, unknown> });

/** Ouvre le flux d'un appareil sans HTTP : ce qu'il reçoit, et comment le fermer. */
function flux(b: Bench, id: string): { recus: Outgoing[]; fermer: () => void } {
  const recus: Outgoing[] = [];
  const fermer = b.messages.subscribe(id, (o) => recus.push(o));
  return { recus, fermer };
}
/** Un téléphone qui acquitte tout de suite les ordres reçus. */
function fluxQuiAcquitte(b: Bench, id: string): { recus: Outgoing[]; fermer: () => void } {
  const recus: Outgoing[] = [];
  const fermer = b.messages.subscribe(id, (o) => {
    recus.push(o);
    if (o.event === "ordre") setTimeout(() => b.messages.ack(id, [String(o.data.id)]), 1);
  });
  return { recus, fermer };
}
const ordres = (recus: Outgoing[]) => recus.filter((o) => o.event === "ordre").map((o) => o.data.kind);

describe("le PC, appareil d'Igor (rôle bureau)", () => {
  let b: Bench;
  beforeAll(async () => {
    b = await bench(ROLES, { events: { subscribe: () => () => {} } }, { waitMs: 60 }, { sonnerAttenteMs: 60, positionAttenteMs: 80 });
  });
  afterAll(() => b.close());

  it("un rôle sans « bureau » est refusé partout (403), même le téléphone administrateur", async () => {
    const tab = await b.device("tablette", "T", "alice");
    const tel = await b.device("telephone", "Tel", "alice");
    for (const send of [tab, tel]) {
      expect((await send("GET", "/bureau/telephone")).status).toBe(403);
      expect((await send("POST", "/bureau/telephone/position", {})).status).toBe(403);
      expect((await send("POST", "/bureau/telephone/sonner", {})).status).toBe(403);
      expect((await send("POST", "/bureau/telephone/silence", {})).status).toBe(403);
      expect((await send("POST", "/bureau/telephone/attente", { active: true })).status).toBe(403);
      expect((await send("POST", "/bureau/etat", { presence: "actif", maison: true, visio: false })).status).toBe(403);
      expect((await send("GET", "/bureau/concentration")).status).toBe(403);
      expect((await send("POST", "/bureau/concentration", { active: true })).status).toBe(403);
    }
    expect(b.messages.pending(tel.id)).toEqual([]);
  });

  it("sans propriétaire ou sans téléphone : 404 aucun_telephone", async () => {
    const orphelin = await b.device("bureau", "PC", null);
    const seul = await b.device("bureau", "PC", "sans-telephone");
    await b.device("telephone", "Tel d'un autre", "quelquun");
    for (const pc of [orphelin, seul]) {
      expect(await json(await pc("GET", "/bureau/telephone"))).toEqual({ status: 404, body: { error: "aucun_telephone" } });
      expect(await json(await pc("POST", "/bureau/telephone/sonner", {}))).toEqual({ status: 404, body: { error: "aucun_telephone" } });
      expect(await json(await pc("POST", "/bureau/telephone/position", {}))).toEqual({ status: 404, body: { error: "aucun_telephone" } });
      expect(await json(await pc("POST", "/bureau/telephone/silence", {}))).toEqual({ status: 404, body: { error: "aucun_telephone" } });
      expect(await json(await pc("POST", "/bureau/telephone/attente", { active: true }))).toEqual({ status: 404, body: { error: "aucun_telephone" } });
    }
  });

  it("le téléphone d'un autre propriétaire n'est jamais visé, même s'il est le dernier vu", async () => {
    const pc = await b.device("bureau", "PC", "bob");
    const sien = await b.device("telephone", "Tel de bob", "bob");
    const autre = await b.device("telephone", "Tel de carole", "carole");
    b.advance(10_000);
    // Le téléphone de carole est le dernier vu et le seul joignable.
    expect((await autre("POST", "/position", { ...POS, lat: 10, lon: 10 })).status).toBe(200);
    const fa = fluxQuiAcquitte(b, autre.id);
    const fs = flux(b, sien.id);
    const lu = await json(await pc("GET", "/bureau/telephone"));
    expect(lu.body).toMatchObject({ joignable: true, position: null });
    expect((await json(await pc("POST", "/bureau/telephone/sonner", {}))).body).toEqual({ etat: "injoignable" });
    await pc("POST", "/bureau/telephone/silence", {});
    await pc("POST", "/bureau/telephone/position", {});
    expect(fa.recus).toEqual([]);
    expect(b.messages.pending(autre.id).filter((o) => o.event === "ordre")).toEqual([]);
    expect(ordres(fs.recus)).toEqual(["sonner", "silence"]);
    fa.fermer(); fs.fermer();
  });

  it("lire le téléphone : position, batterie, sonnerie, joignable", async () => {
    const pc = await b.device("bureau", "PC", "dana");
    const tel = await b.device("telephone", "Tel", "dana");
    expect((await json(await pc("GET", "/bureau/telephone"))).body).toEqual({ joignable: false, position: null, batterie: null, enCharge: null, sonnerie: null, vuA: null, sonne: false, attente: false });
    expect((await tel("POST", "/position", POS)).status).toBe(200);
    expect((await tel("POST", "/etat", { battery: 64, charging: true, ringer: "vibreur" })).status).toBe(200);
    const f = flux(b, tel.id);
    const lu = await json(await pc("GET", "/bureau/telephone"));
    expect(lu.status).toBe(200);
    expect(lu.body).toEqual({ joignable: true, position: { lat: 48.85, lon: 2.35, accuracy: 12, at: POS.at }, batterie: 64, enCharge: true, sonnerie: "vibreur", vuA: expect.any(Number), sonne: false, attente: false });
    f.fermer();
  });

  it("l'état du téléphone accepte « ringer », et rien d'autre de neuf", async () => {
    const tel = await b.device("telephone", "Tel", "ringo");
    expect((await tel("POST", "/etat", { ringer: "silencieux" })).status).toBe(200);
    expect(b.messages.reported(tel.id).ringer).toBe("silencieux");
    b.advance(3000);
    expect((await tel("POST", "/etat", { ringer: "fort" })).status).toBe(400);
  });

  it("sonner : accusé → « sonne » ; silence → l'ordre « silence » et plus de sonnerie", async () => {
    const pc = await b.device("bureau", "PC", "eve");
    const tel = await b.device("telephone", "Tel", "eve");
    const f = fluxQuiAcquitte(b, tel.id);
    expect(await json(await pc("POST", "/bureau/telephone/sonner", {}))).toEqual({ status: 200, body: { etat: "sonne" } });
    expect(f.recus[0]).toMatchObject({ event: "ordre", data: { kind: "sonner", value: null } });
    expect((await json(await pc("GET", "/bureau/telephone"))).body.sonne).toBe(true);
    expect(await json(await pc("POST", "/bureau/telephone/silence", {}))).toEqual({ status: 200, body: { ok: true } });
    expect(f.recus[1]).toMatchObject({ event: "ordre", data: { kind: "silence", value: null } });
    expect((await json(await pc("GET", "/bureau/telephone"))).body.sonne).toBe(false);
    // Sans silence, « sonne » retombe seul au bout de 2 minutes.
    await pc("POST", "/bureau/telephone/sonner", {});
    b.advance(121_000);
    expect((await json(await pc("GET", "/bureau/telephone"))).body.sonne).toBe(false);
    f.fermer();
  });

  it("sonner sans accusé → « injoignable », et rien n'est rejoué à la reconnexion", async () => {
    const pc = await b.device("bureau", "PC", "fred");
    const tel = await b.device("telephone", "Tel", "fred");
    expect(await json(await pc("POST", "/bureau/telephone/sonner", {}))).toEqual({ status: 200, body: { etat: "injoignable" } });
    expect(b.messages.pending(tel.id)).toEqual([]);
    // Flux ouvert mais téléphone muet : pareil, l'ordre est retiré.
    const f = flux(b, tel.id);
    expect((await json(await pc("POST", "/bureau/telephone/sonner", {}))).body).toEqual({ etat: "injoignable" });
    expect(b.messages.pending(tel.id)).toEqual([]);
    expect((await json(await pc("GET", "/bureau/telephone"))).body.sonne).toBe(false);
    f.fermer();
  });

  it("« Je l'ai » sur le téléphone : le PC ne dit plus qu'il sonne", async () => {
    const pc = await b.device("bureau", "PC", "trouve");
    const tel = await b.device("telephone", "Tel", "trouve");
    const autre = await b.device("telephone", "Tel d'un autre", "trouve-autre");
    const f = fluxQuiAcquitte(b, tel.id);
    await pc("POST", "/bureau/telephone/sonner", {});
    // Un autre téléphone n'arrête que la sienne, une tablette et le PC sont refusés, un corps non vide aussi.
    expect((await autre("POST", "/sonnerie/finie", {})).status).toBe(200);
    expect((await (await b.device("tablette", "T", "trouve"))("POST", "/sonnerie/finie", {})).status).toBe(403);
    expect((await pc("POST", "/sonnerie/finie", {})).status).toBe(403);
    expect((await tel("POST", "/sonnerie/finie", { id: autre.id })).status).toBe(400);
    expect((await json(await pc("GET", "/bureau/telephone"))).body.sonne).toBe(true);
    expect(await json(await tel("POST", "/sonnerie/finie", {}))).toEqual({ status: 200, body: { ok: true } });
    expect((await json(await pc("GET", "/bureau/telephone"))).body.sonne).toBe(false);
    f.fermer();
  });

  it("« Je l'ai » arrivé avant l'accusé : la sonnerie n'est pas affichée ; la suivante l'est", async () => {
    const pc = await b.device("bureau", "PC", "fini");
    const tel = await b.device("telephone", "Tel", "fini");
    const enCours = pc("POST", "/bureau/telephone/sonner", {});
    await vi.waitFor(() => expect(b.messages.pending(tel.id)).toHaveLength(1));
    await tel("POST", "/sonnerie/finie", {});
    const f = fluxQuiAcquitte(b, tel.id);
    b.messages.ack(tel.id, b.messages.pending(tel.id).map((o) => String(o.data.id)));
    await enCours;
    expect((await json(await pc("GET", "/bureau/telephone"))).body.sonne).toBe(false);
    await pc("POST", "/bureau/telephone/sonner", {});
    expect((await json(await pc("GET", "/bureau/telephone"))).body.sonne).toBe(true);
    f.fermer();
  });

  it("le silence retire aussi une sonnerie encore en file", async () => {
    const pc = await b.device("bureau", "PC", "gus");
    const tel = await b.device("telephone", "Tel", "gus");
    const enCours = pc("POST", "/bureau/telephone/sonner", {});
    await wait(15);
    expect(b.messages.pending(tel.id).map((o) => o.data.kind)).toEqual(["sonner"]);
    await pc("POST", "/bureau/telephone/silence", {});
    expect(b.messages.pending(tel.id).map((o) => o.data.kind)).toEqual(["silence"]);
    await enCours;
  });

  it("position fraîche : demandée au téléphone ; ancienne s'il ne répond pas ; hors ligne sans flux", async () => {
    const pc = await b.device("bureau", "PC", "hugo");
    const tel = await b.device("telephone", "Tel", "hugo");
    expect((await tel("POST", "/position", POS)).status).toBe(200);
    const vieille = { lat: 48.85, lon: 2.35, accuracy: 12, at: POS.at };
    expect(await json(await pc("POST", "/bureau/telephone/position", {}))).toEqual({ status: 200, body: { etat: "hors_ligne", position: vieille } });
    // Flux ouvert, le téléphone répond avec une position fraîche.
    const repond = (resultat: Record<string, unknown>) => b.messages.subscribe(tel.id, (o) => {
      if (o.event === "action") { expect(o.data).toMatchObject({ nom: "position", arguments: {} }); setTimeout(() => b.phone.answer(tel.id, { id: o.data.id, ok: true, resultat }), 1); }
    });
    let fermer = repond({ lat: 43.6, lon: 1.44, accuracy: 8, at: POS.at + 60_000, fraiche: true });
    b.advance(6000);
    expect(await json(await pc("POST", "/bureau/telephone/position", {}))).toEqual({ status: 200, body: { etat: "fraiche", position: { lat: 43.6, lon: 1.44, accuracy: 8, at: POS.at + 60_000 } } });
    // La position fraîche est gardée pour la lecture.
    expect((await json(await pc("GET", "/bureau/telephone"))).body.position).toEqual({ lat: 43.6, lon: 1.44, accuracy: 8, at: POS.at + 60_000 });
    fermer();
    // Le téléphone rend sa dernière connue, dite comme telle.
    fermer = repond({ lat: 43.6, lon: 1.44, accuracy: 300, at: POS.at + 60_000, fraiche: false });
    b.advance(6000);
    expect((await json(await pc("POST", "/bureau/telephone/position", {}))).body).toMatchObject({ etat: "ancienne" });
    fermer();
    // Flux ouvert mais pas de réponse : ancienne, avec la dernière gardée.
    const f = flux(b, tel.id);
    b.advance(6000);
    expect((await json(await pc("POST", "/bureau/telephone/position", {}))).body).toEqual({ etat: "ancienne", position: { lat: 43.6, lon: 1.44, accuracy: 8, at: POS.at + 60_000 } });
    f.fermer();
  });

  it("deux demandes de position en moins de 5 s : le téléphone n'est interrogé qu'une fois", async () => {
    const pc = await b.device("bureau", "PC", "ines");
    const tel = await b.device("telephone", "Tel", "ines");
    let demandes = 0;
    const fermer = b.messages.subscribe(tel.id, (o) => {
      if (o.event === "action") { demandes++; b.phone.answer(tel.id, { id: o.data.id, ok: true, resultat: { lat: 1, lon: 2, accuracy: 3, at: POS.at, fraiche: true } }); }
    });
    const un = await json(await pc("POST", "/bureau/telephone/position", {}));
    b.advance(2000);
    const deux = await json(await pc("POST", "/bureau/telephone/position", {}));
    expect(deux).toEqual(un);
    expect(demandes).toBe(1);
    b.advance(5000);
    await pc("POST", "/bureau/telephone/position", {});
    expect(demandes).toBe(2);
    fermer();
  });

  it("« sonner dès qu'il revient » : exécutée une fois à l'ouverture du flux, puis effacée", async () => {
    const pc = await b.device("bureau", "PC", "jo");
    const tel = await b.device("telephone", "Tel", "jo");
    expect(await json(await pc("POST", "/bureau/telephone/attente", { active: true }))).toEqual({ status: 200, body: { attente: true } });
    expect((await json(await pc("GET", "/bureau/telephone"))).body.attente).toBe(true);
    const f = fluxQuiAcquitte(b, tel.id);
    expect(ordres(f.recus)).toEqual(["sonner"]);
    await wait(20);
    const lu = (await json(await pc("GET", "/bureau/telephone"))).body;
    expect(lu).toMatchObject({ attente: false, sonne: true });
    f.fermer();
    const g = fluxQuiAcquitte(b, tel.id);
    expect(ordres(g.recus)).toEqual([]);
    g.fermer();
  });

  it("l'attente est annulable, propre à son propriétaire, et périmée au bout de 24 h", async () => {
    const pc = await b.device("bureau", "PC", "kim");
    const tel = await b.device("telephone", "Tel", "kim");
    const telAutre = await b.device("telephone", "Tel", "leo");
    await pc("POST", "/bureau/telephone/attente", { active: true });
    // Le téléphone d'un autre qui revient ne sonne pas.
    const fa = flux(b, telAutre.id);
    expect(fa.recus).toEqual([]);
    fa.fermer();
    expect(await json(await pc("POST", "/bureau/telephone/attente", { active: false }))).toEqual({ status: 200, body: { attente: false } });
    let f = flux(b, tel.id);
    expect(f.recus).toEqual([]);
    f.fermer();
    await pc("POST", "/bureau/telephone/attente", { active: true });
    b.advance(ATTENTE_MS + 1000);
    expect((await json(await pc("GET", "/bureau/telephone"))).body.attente).toBe(false);
    f = flux(b, tel.id);
    expect(f.recus).toEqual([]);
    f.fermer();
    expect((await pc("POST", "/bureau/telephone/attente", {})).status).toBe(400);
    expect((await pc("POST", "/bureau/telephone/attente", { active: "oui" })).status).toBe(400);
    expect((await pc("POST", "/bureau/telephone/attente", { active: true, extra: 1 })).status).toBe(400);
  });

  it("une sonnerie réussie efface l'attente", async () => {
    const pc = await b.device("bureau", "PC", "max");
    const tel = await b.device("telephone", "Tel", "max");
    const f = fluxQuiAcquitte(b, tel.id);
    expect((await json(await pc("POST", "/bureau/telephone/attente", { active: true }))).body).toEqual({ attente: true });
    expect(ordres(f.recus)).toEqual([]);
    expect((await json(await pc("POST", "/bureau/telephone/sonner", {}))).body).toEqual({ etat: "sonne" });
    expect((await json(await pc("GET", "/bureau/telephone"))).body.attente).toBe(false);
    f.fermer();
  });

  it("l'état du bureau : schéma strict, 429 sous 2 s, périmé après 180 s", async () => {
    const pc = await b.device("bureau", "PC", "nina");
    const bon = { presence: "actif", maison: true, batterie: 71, enCharge: false, visio: false, piece: "bureau", machine: { disqueLibre: 5e10, disqueTotal: 2e11, majs: 3, instantane: 1_999_999_000_000 } };
    expect(await json(await pc("POST", "/bureau/etat", bon))).toEqual({ status: 200, body: { ok: true } });
    expect((await pc("POST", "/bureau/etat", bon)).status).toBe(429);
    b.advance(2000);
    expect((await pc("POST", "/bureau/etat", { presence: "verrouille", maison: false, visio: false })).status).toBe(200);
    for (const mauvais of [
      { presence: "parti", maison: true, visio: false }, { presence: "actif", visio: false }, { presence: "actif", maison: true },
      { presence: "actif", maison: true, visio: false, batterie: 101 }, { presence: "actif", maison: true, visio: false, piece: "x".repeat(41) },
      { presence: "actif", maison: true, visio: false, commande: "rm" }, { presence: "actif", maison: true, visio: false, machine: { disqueLibre: 1, disqueTotal: 2, majs: 0, instantane: null, noyau: "x" } },
      { presence: "actif", maison: "oui", visio: false },
    ]) {
      b.advance(2000);
      expect((await pc("POST", "/bureau/etat", mauvais)).status).toBe(400);
    }
    const [etat] = b.bureau.etatsDe("nina");
    expect(etat).toMatchObject({ nom: "PC", perime: false, presence: "verrouille", maison: false, visio: false });
    expect(etat.batterie).toBeUndefined();
    b.advance(ETAT_PERIME_MS - 20_000);
    expect(b.bureau.etatsDe("nina")[0].perime).toBe(false);
    b.advance(20_000);
    expect(b.bureau.etatsDe("nina")[0].perime).toBe(true);
    expect(b.bureau.etatsDe("quelquun-dautre")).toEqual([]);
  });

  it("concentration : durée, lecture, fin à l'heure, ordre aux PC du propriétaire seulement", async () => {
    const pc = await b.device("bureau", "PC", "olga");
    const pcAutre = await b.device("bureau", "PC", "paul");
    const f = flux(b, pc.id);
    const fa = flux(b, pcAutre.id);
    expect(await json(await pc("GET", "/bureau/concentration"))).toEqual({ status: 200, body: { active: false, jusqua: null } });
    const mise = await json(await pc("POST", "/bureau/concentration", { active: true, duree: 60 }));
    expect(mise.status).toBe(200);
    expect(mise.body.active).toBe(true);
    const jusqua = mise.body.jusqua as number;
    expect(f.recus.at(-1)).toMatchObject({ event: "ordre", data: { kind: "concentration", value: { active: true, jusqua } } });
    expect(fa.recus).toEqual([]);
    expect((await json(await pcAutre("GET", "/bureau/concentration"))).body).toEqual({ active: false, jusqua: null });
    b.advance(59 * 60_000);
    expect((await json(await pc("GET", "/bureau/concentration"))).body).toEqual({ active: true, jusqua });
    b.advance(60_000);
    expect((await json(await pc("GET", "/bureau/concentration"))).body).toEqual({ active: false, jusqua: null });
    // Sans durée : jusqu'à l'arrêt, 12 h au plus (`jusqua` dit ce plafond).
    const sansDuree = (await json(await pc("POST", "/bureau/concentration", { active: true }))).body;
    expect(sansDuree.active).toBe(true);
    const plafond = sansDuree.jusqua as number;
    b.advance(10 * 3_600_000);
    expect(plafond).toBeGreaterThanOrEqual(jusqua + CONCENTRATION_MAX_MS);
    expect((await json(await pc("GET", "/bureau/concentration"))).body).toEqual({ active: true, jusqua: plafond });
    expect((await json(await pc("POST", "/bureau/concentration", { active: false }))).body).toEqual({ active: false, jusqua: null });
    expect(f.recus.at(-1)).toMatchObject({ event: "ordre", data: { kind: "concentration", value: { active: false, jusqua: null } } });
    for (const mauvais of [{}, { active: true, duree: 90 }, { active: true, duree: "60" }, { active: true, extra: 1 }]) expect((await pc("POST", "/bureau/concentration", mauvais)).status).toBe(400);
    const orphelin = await b.device("bureau", "PC", null);
    expect((await orphelin("POST", "/bureau/concentration", { active: true })).status).toBe(403);
    f.fermer(); fa.fermer();
  });

  it("concentration : l'ordinaire est gardé et rendu à la fin ; l'alarme, la sécurité et l'incertain passent tout de suite", async () => {
    const pc = await b.device("bureau", "PC", "quentin");
    const tel = await b.device("telephone", "Tel", "quentin");
    const telAutre = await b.device("telephone", "Tel", "rose");
    const f = flux(b, pc.id), ft = flux(b, tel.id), fa = flux(b, telAutre.id);
    await pc("POST", "/bureau/concentration", { active: true, duree: 120 });
    // « Concentration activée depuis le PC », dit au téléphone à l'activation, n'est pas compté ici.
    const messages = (recus: Outgoing[]) => recus.filter((o) => o.event === "message" && o.data.text !== "Concentration activée depuis le PC").map((o) => o.data.title);
    b.messages.notify("all", "Colis", "Un colis est arrivé", { sorte: "colis" });
    b.messages.notify("all", "Conseil", "Pensez à aérer", { sorte: "conseil" });
    expect(messages(f.recus)).toEqual([]);
    expect(messages(ft.recus)).toEqual([]);
    expect(messages(fa.recus)).toEqual(["Colis", "Conseil"]);
    // Ce qui n'est pas sûrement ordinaire n'est jamais gardé.
    b.messages.notify("all", "Alarme", "Intrusion", { sorte: "alarme" });
    b.messages.notify("all", "Porte", "La porte est ouverte", { sorte: "ouverture" });
    b.messages.notify("all", "Sonnette", "On sonne", { sorte: "sonnette" });
    b.messages.notify("all", "Alerte", "Fuite d'eau", { sorte: "alerte" });
    b.messages.notify("all", "Sans sorte", "Venue de l'extérieur", {});
    b.messages.notify(tel.id, "Rappel", "Sortir le plat du four");
    b.messages.notifyRoles("Veille", "La fenêtre est restée ouverte");
    b.messages.notifierMaison("quentin", "alarme", "Alarme", "Mouvement au salon");
    expect(messages(ft.recus)).toEqual(["Alarme", "Porte", "Sonnette", "Alerte", "Sans sorte", "Rappel", "Veille", "Alarme"]);
    expect(messages(f.recus)).toEqual(["Alarme", "Porte", "Sonnette", "Alerte", "Sans sorte", "Veille"]);
    // Un flux rouvert pendant la concentration ne rend pas ce qui est gardé.
    expect(b.messages.pending(pc.id).filter((o) => o.event === "message").map((o) => o.data.title)).not.toContain("Colis");
    // La fin : tout est rendu, une fois.
    await pc("POST", "/bureau/concentration", { active: false });
    expect(messages(f.recus).slice(-2)).toEqual(["Colis", "Conseil"]);
    expect(messages(ft.recus).slice(-2)).toEqual(["Colis", "Conseil"]);
    expect(b.messages.pending(pc.id).filter((o) => o.event === "message").map((o) => o.data.title)).toContain("Colis");
    b.messages.notify("all", "Colis", "Un autre", { sorte: "colis" });
    expect(messages(f.recus).at(-1)).toBe("Colis");
    expect(messages(f.recus).filter((t) => t === "Conseil")).toHaveLength(1);
    f.fermer(); ft.fermer(); fa.fermer();
  });

  it("concentration : à l'heure dite, les messages gardés sont rendus sans attendre une lecture", async () => {
    const pc = await b.device("bureau", "PC", "sam");
    const f = flux(b, pc.id);
    await pc("POST", "/bureau/concentration", { active: true, duree: 60 });
    b.messages.notify(pc.id, "Colis", "Arrivé", { sorte: "colis" });
    b.advance(59 * 60_000);
    b.bureau.tic();
    expect(f.recus.filter((o) => o.event === "message")).toEqual([]);
    b.advance(60_000);
    b.bureau.tic();
    expect(f.recus.filter((o) => o.event === "message").map((o) => o.data.title)).toEqual(["Colis"]);
    expect(f.recus.at(-2)).toMatchObject({ event: "ordre", data: { kind: "concentration", value: { active: false, jusqua: null } } });
    f.fermer();
  });

  it("rien de privé dans les journaux : ni position, ni texte, ni pièce", async () => {
    const pc = await b.device("bureau", "PC-de-test", "tom");
    const tel = await b.device("telephone", "Tel", "tom");
    const debut = b.journal.length;
    await tel("POST", "/position", { ...POS, lat: 47.123456, lon: -1.654321 });
    const fermer = b.messages.subscribe(tel.id, (o) => {
      if (o.event === "action") b.phone.answer(tel.id, { id: o.data.id, ok: true, resultat: { lat: 47.987654, lon: -1.456789, accuracy: 7, at: POS.at, fraiche: true } });
      if (o.event === "ordre") b.messages.ack(tel.id, [String(o.data.id)]);
    });
    await pc("GET", "/bureau/telephone");
    await pc("POST", "/bureau/telephone/position", {});
    await pc("POST", "/bureau/telephone/sonner", {});
    await pc("POST", "/bureau/telephone/silence", {});
    await pc("POST", "/bureau/telephone/attente", { active: true });
    await pc("POST", "/bureau/etat", { presence: "actif", maison: true, visio: true, piece: "chambre-secrete" });
    await pc("POST", "/bureau/concentration", { active: true, duree: 60 });
    b.messages.notify("all", "Titre-secret", "Texte-secret", { sorte: "colis" });
    await pc("POST", "/bureau/concentration", { active: false });
    const tab = await b.device("tablette", "T", "tom");
    await tab("GET", "/bureau/telephone");
    fermer();
    const ecrit = b.journal.slice(debut).join("\n");
    expect(ecrit).not.toMatch(/47\.|1\.65|1\.45|chambre-secrete|Titre-secret|Texte-secret/);
    expect(ecrit).toMatch(/REFUS/);
    expect(ecrit).toMatch(/sonner/);
  });
});

describe("le bureau : l'attente gardée sur le disque", () => {
  it("écrite en 600, relue au démarrage, sans rien d'autre que le propriétaire et l'heure", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "bureau-"));
    const file = join(dossier, "bureau.json");
    const b = await bench(ROLES, {}, {}, { file, sonnerAttenteMs: 40 });
    const pc = await b.device("bureau", "PC", "ursule");
    const tel = await b.device("telephone", "Tel", "ursule");
    await pc("POST", "/bureau/telephone/attente", { active: true });
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(Object.keys(JSON.parse(readFileSync(file, "utf8")))).toEqual(["attentes"]);
    let t = 2_000_000_000_000;
    const relu = new Bureau({ roles: ROLES, devices: b.registry, messages: b.messages, phone: b.phone, file, now: () => t, log: () => {}, sonnerAttenteMs: 40 });
    expect(relu.telephone("ursule")).toMatchObject({ attente: true });
    t += ATTENTE_MS + 1;
    expect(relu.telephone("ursule")).toMatchObject({ attente: false });
    void tel;
    b.close();
  });
});

describe("les gestes « téléphone » sur la porte du navigateur", () => {
  let b: Bench;
  let origin: string;
  let fermerSite: () => void;
  let qui = "vera";
  const site = (method: string, path: string, body?: unknown, entetes: Record<string, string> = { "x-igor-site": "1" }) =>
    fetch(`${origin}/site/api${path}`, { method, headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...entetes }, body: body === undefined ? undefined : JSON.stringify(body) });
  beforeAll(async () => {
    b = await bench(ROLES, {}, { waitMs: 60 }, { sonnerAttenteMs: 60, positionAttenteMs: 80 });
    const app = express();
    const router = express.Router();
    router.use((req, _res, next) => { (req as unknown as { who: { user: string; groups: string[] } }).who = { user: qui, groups: [] }; next(); });
    siteBureauRoutes(router, { bureau: b.bureau, log: (l) => b.journal.push(l) });
    app.use("/site/api", router);
    const server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    fermerSite = () => server.close();
  });
  afterAll(() => { fermerSite(); b.close(); });

  it("la personne connectée ne lit et ne fait sonner que son téléphone", async () => {
    const tel = await b.device("telephone", "Tel", "vera");
    const telAutre = await b.device("telephone", "Tel", "walt");
    const f = fluxQuiAcquitte(b, tel.id), fa = fluxQuiAcquitte(b, telAutre.id);
    expect((await json(await site("GET", "/bureau/telephone", undefined, {}))).body).toMatchObject({ joignable: true, sonne: false });
    expect(await json(await site("POST", "/bureau/telephone/sonner", {}))).toEqual({ status: 200, body: { etat: "sonne" } });
    expect(await json(await site("POST", "/bureau/telephone/silence", {}))).toEqual({ status: 200, body: { ok: true } });
    expect(await json(await site("POST", "/bureau/telephone/attente", { active: true }))).toEqual({ status: 200, body: { attente: true } });
    expect((await json(await site("POST", "/bureau/telephone/position", {}))).body).toMatchObject({ etat: "ancienne", position: null });
    expect(ordres(f.recus)).toEqual(["sonner", "silence"]);
    expect(fa.recus).toEqual([]);
    f.fermer(); fa.fermer();
  });
  it("une écriture sans X-Igor-Site est refusée ; sans téléphone : 404", async () => {
    expect((await site("POST", "/bureau/telephone/sonner", {}, {})).status).toBe(400);
    expect((await site("POST", "/bureau/telephone/silence", {}, {})).status).toBe(400);
    expect((await site("POST", "/bureau/telephone/attente", { active: true }, {})).status).toBe(400);
    expect((await site("POST", "/bureau/telephone/position", {}, {})).status).toBe(400);
    qui = "personne-sans-telephone";
    expect(await json(await site("GET", "/bureau/telephone", undefined, {}))).toEqual({ status: 404, body: { error: "aucun_telephone" } });
    expect((await site("POST", "/bureau/telephone/sonner", {})).status).toBe(404);
    qui = "vera";
  });
});
