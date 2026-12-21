/**
 * Les échanges du mode dégradé (site/echanges-degrades.ts), par la vraie porte signée des applications :
 * qui peut les verser, où ils vont (la mémoire commune du propriétaire de l'appareil, `mado-user:<propriétaire>`, jamais
 * celle d'un autre), à quelle heure,
 * marqués comment, une seule fois, dans quelles limites, et ce que le journal en dit.
 * Textes inventés pour le banc.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { bench, type Bench, type Send } from "./app-test-kit.js";
import { parseRoles } from "./roles.js";
import { InMemoryConversationStore } from "../memory/conversation-memory.js";
import { SqliteConversationStore } from "../memory/conversation-sqlite.js";
import type { IConversationStore } from "../memory/types.js";
import {
  AGE_MAX_MS, AVANCE_MAX_MS, ECHANGES_MAX_BODY, ENVOIS_PAR_JOUR, ENVOIS_PAR_MINUTE, IdsRanges,
  mountEchangesDegrades, PUCE_DEGRADE, SANS_REPONSE,
} from "./echanges-degrades.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, phone: "tout", talk: true, read: ["*"] },
  { name: "autoradio", device: true, vehicle: true, phone: "telecommande", talk: true },
  { name: "tablette", device: true, talk: true, read: ["light.*"] },
  { name: "mur", device: true, admin: true, talk: true, read: ["*"] },
  { name: "telecommande", device: true, phone: "telecommande" },
  { name: "tablette-voiture", device: true, vehicle: true, views: ["maison"], read: ["light.*"] },
] });

const T0 = 2_000_000_000_000;
let dir = "";
let horloge = T0;
let store: IConversationStore;
let ids: IdsRanges;
let b: Bench;
const lines: string[] = [];
const appelsHa: unknown[] = [];

const monter = async (conversations: IConversationStore) => {
  store = conversations;
  ids = new IdsRanges(path.join(dir, "echanges-degrades.json"));
  b = await bench(ROLES, {
    log: (l) => lines.push(l),
    ha: { states: async () => [], call: async (...a: unknown[]) => { appelsHa.push(a); return undefined; } } as never,
    coeur: (router, bodyOf) => mountEchangesDegrades(router, { conversations: store, ids, log: (l) => lines.push(l), now: () => horloge, bodyOf }),
  });
};

beforeEach(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "echanges-degrades-"));
  horloge = T0;
  lines.length = 0;
  appelsHa.length = 0;
  await monter(new InMemoryConversationStore());
});
afterEach(() => {
  b.close();
  rmSync(dir, { recursive: true, force: true });
});

const echange = (o: Partial<{ id: string; a: number; question: string; reponse: string }> = {}) => ({
  id: o.id ?? randomUUID(), a: o.a ?? horloge - 60_000, question: o.question ?? "Quelle heure est-il à Tokyo ?", reponse: o.reponse ?? "Il est environ 3 h du matin.",
});
const verser = (send: Send, echanges: unknown[], extra: Record<string, unknown> = {}) => send("POST", "/degrade/echanges", { v: 1, echanges, ...extra });
// C7 (conception « mémoire commune ») : les échanges vont dans la conversation commune du propriétaire.
const fil = async (_send: Send, owner = "proprietaire") => (await store.getConversationHistory(`mado-user:${owner}`, 1000));

describe("POST /site/app/degrade/echanges : qui verse", () => {
  it("le téléphone verse deux échanges : rangés dans la mémoire commune de SON propriétaire, question puis réponse, à leur heure, marqués « mode dégradé »", async () => {
    const tel = await b.device("telephone", "Téléphone", "camille");
    const e1 = echange({ a: T0 - 120_000, question: "Q un", reponse: "R un" });
    const e2 = echange({ a: T0 - 60_000, question: "Q deux", reponse: "R deux" });
    // Envoyés dans le désordre : rangés dans l'ordre de leur heure.
    const r = await verser(tel, [e2, e1]);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, ranges: 2, deja: 0, refuses: 0 });
    expect(await store.getConversationHistory(`mado-thread:app-${tel.id}`, 1000)).toHaveLength(0);
    const m = await fil(tel, "camille");
    expect(m.map((x) => [x.role, x.content])).toEqual([["user", "Q un"], ["assistant", "(Mode dégradé, sans la maison) R un"], ["user", "Q deux"], ["assistant", "(Mode dégradé, sans la maison) R deux"]]);
    expect(m.map((x) => x.createdAt.getTime())).toEqual([e1.a, e1.a, e2.a, e2.a]);
    expect(m.every((x) => x.userId === "camille")).toBe(true);
    expect(m.filter((x) => x.role === "assistant").every((x) => JSON.stringify(x.actions) === JSON.stringify([PUCE_DEGRADE]))).toBe(true);
    expect(m.filter((x) => x.role === "user").every((x) => x.actions === undefined)).toBe(true);
    expect(PUCE_DEGRADE).toEqual({ kind: "degrade", label: "Mode dégradé" });
  });

  it("l'autoradio aussi ; jamais dans la mémoire d'une autre personne", async () => {
    const tel = await b.device("telephone");
    const auto = await b.device("autoradio", "Autoradio", "camille");
    expect((await verser(auto, [echange()])).status).toBe(200);
    expect(await fil(auto, "camille")).toHaveLength(2);
    expect(await fil(tel)).toHaveLength(0);
  });

  it("refusé (403) à la tablette, au mur, à la télécommande, à un rôle à vues même `vehicle`, et sans propriétaire", async () => {
    for (const role of ["tablette", "mur", "telecommande", "tablette-voiture"]) {
      const send = await b.device(role);
      const r = await verser(send, [echange()]);
      expect(r.status, role).toBe(403);
      expect(await r.json()).toEqual({ error: "not allowed" });
      expect(await fil(send)).toHaveLength(0);
    }
    const orphelin = await b.device("telephone", "Sans personne", null);
    expect((await verser(orphelin, [echange()])).status).toBe(403);
    expect(await fil(orphelin)).toHaveLength(0);
  });

  it("une demande non signée (401), un appareil révoqué (401)", async () => {
    expect((await fetch(`${b.origin}/site/app/degrade/echanges`, { method: "POST", body: "{}" })).status).toBe(401);
    const tel = await b.device("telephone");
    b.registry.revoke(tel.id);
    expect((await verser(tel, [echange()])).status).toBe(401);
    expect(await fil(tel)).toHaveLength(0);
  });
});

describe("une seule fois par identifiant", () => {
  it("deux envois simultanés du même échange : rangé une seule fois (magasin lent, comme un vrai disque)", async () => {
    const lent = new InMemoryConversationStore();
    const ranger = lent.storeMessage.bind(lent);
    lent.storeMessage = (async (...a: Parameters<typeof ranger>) => { await new Promise((r) => setTimeout(r, 5)); return ranger(...a); }) as unknown as typeof lent.storeMessage;
    b.close();
    await monter(lent);
    const tel = await b.device("telephone");
    const e = echange({ question: "Une seule fois ?" });
    const [r1, r2] = await Promise.all([verser(tel, [e, echange({ question: "Autre 1" }), echange({ question: "Autre 2" })]), verser(tel, [e])]);
    const corps = [await r1.json(), await r2.json()] as Array<{ ranges: number; deja: number }>;
    expect(corps.reduce((n, c) => n + c.deja, 0)).toBe(1);
    const m = await fil(tel);
    expect(m.filter((x) => x.content === e.question)).toHaveLength(1);
    expect(m).toHaveLength(6);
  });

  it("un renvoi est compté `deja` et n'ajoute rien ; un doublon dans le même envoi aussi", async () => {
    const tel = await b.device("telephone");
    const e = echange();
    expect(await (await verser(tel, [e, { ...e }])).json()).toEqual({ ok: true, ranges: 1, deja: 1, refuses: 0 });
    expect(await (await verser(tel, [e, echange()])).json()).toEqual({ ok: true, ranges: 1, deja: 1, refuses: 0 });
    expect(await fil(tel)).toHaveLength(4);
  });

  it("l'identifiant en majuscules est le même", async () => {
    const tel = await b.device("telephone");
    const e = echange();
    await verser(tel, [e]);
    expect(await (await verser(tel, [{ ...e, id: e.id.toUpperCase() }])).json()).toMatchObject({ ranges: 0, deja: 1 });
  });

  it("la mémoire des identifiants survit à un redémarrage (fichier 600) ; elle est propre à chaque appareil", async () => {
    const tel = await b.device("telephone");
    const auto = await b.device("autoradio");
    const e = echange();
    await verser(tel, [e]);
    expect(statSync(path.join(dir, "echanges-degrades.json")).mode & 0o777).toBe(0o600);
    expect(readFileSync(path.join(dir, "echanges-degrades.json"), "utf8")).not.toContain(e.question);
    const relu = new IdsRanges(path.join(dir, "echanges-degrades.json"));
    expect(relu.connu(tel.id, e.id)).toBe(true);
    expect(relu.connu(auto.id, e.id)).toBe(false);
    // Le même identifiant venu d'un autre appareil : son fil à lui.
    expect(await (await verser(auto, [e])).json()).toMatchObject({ ranges: 1, deja: 0 });
  });

  it("la mémoire est bornée", () => {
    const m = new IdsRanges(undefined, 3, 2);
    for (const id of ["a", "b", "c", "d"]) m.noter("x", id);
    expect(["a", "b", "c", "d"].map((id) => m.connu("x", id))).toEqual([false, true, true, true]);
    m.noter("y", "1");
    m.noter("z", "1");
    // Deux appareils au plus : le plus ancien est oublié.
    expect(m.connu("x", "d")).toBe(false);
    expect(m.connu("z", "1")).toBe(true);
  });
});

describe("la forme", () => {
  it("400 pour toute forme fausse ; rien n'est rangé", async () => {
    const tel = await b.device("telephone");
    const mauvais: unknown[] = [
      { v: 2, echanges: [echange()] },
      { v: 1, echanges: [] },
      { v: 1, echanges: Array.from({ length: 21 }, () => echange({ question: "q", reponse: "r" })) },
      { v: 1, echanges: [echange()], autre: true },
      { v: 1, echanges: [{ ...echange(), en_plus: 1 }] },
      { v: 1, echanges: [{ ...echange(), id: "pas-un-uuid" }] },
      { v: 1, echanges: [{ ...echange(), a: 1.5 }] },
      { v: 1, echanges: [{ ...echange(), a: "hier" }] },
      { v: 1, echanges: [{ ...echange(), question: "" }] },
      { v: 1, echanges: [{ ...echange(), question: " ​\t " }] },
      { v: 1, echanges: [{ ...echange(), question: "x".repeat(4001) }] },
      { v: 1, echanges: [{ ...echange(), reponse: "x".repeat(8001) }] },
      { v: 1, echanges: [{ id: randomUUID(), a: horloge, question: "q" }] },
      { echanges: [echange()] },
      [echange()],
    ];
    for (const corps of mauvais) {
      const r = await tel("POST", "/degrade/echanges", corps);
      expect(r.status, JSON.stringify(corps).slice(0, 80)).toBe(400);
    }
    expect((await tel("POST", "/degrade/echanges", Buffer.from("pas du json"), "application/json")).status).toBe(400);
    expect(await fil(tel)).toHaveLength(0);
    // Les bornes justes passent.
    const r = await verser(tel, [echange({ question: "x".repeat(4000), reponse: "y".repeat(8000) })]);
    expect(r.status).toBe(200);
  });

  it("les textes sont nettoyés (contrôles, invisibles, retournements) ; une réponse vide devient « (sans réponse) »", async () => {
    const tel = await b.device("telephone");
    await verser(tel, [echange({ question: "  Bon\u0007jour\r\n‮toi​  ", reponse: "" })]);
    const m = await fil(tel);
    expect(m[0].content).toBe("Bonjour\ntoi");
    expect(m[1].content).toBe(`(Mode dégradé, sans la maison) ${SANS_REPONSE}`);
    expect(SANS_REPONSE).toBe("(sans réponse)");
    expect(m[1].actions).toEqual([PUCE_DEGRADE]);
  });

  it("un corps de plus de 16 Ko passe (limite propre de 64 Ko) ; au-delà : 413, rien de rangé", async () => {
    const tel = await b.device("telephone");
    const gros = Array.from({ length: 5 }, () => echange({ question: "q".repeat(4000), reponse: "r".repeat(8000) }));
    expect(JSON.stringify({ v: 1, echanges: gros }).length).toBeGreaterThan(16 * 1024);
    expect((await verser(tel, gros)).status).toBe(200);
    const tropGros = Array.from({ length: 6 }, () => echange({ question: "q".repeat(4000), reponse: "r".repeat(8000) }));
    expect(JSON.stringify({ v: 1, echanges: tropGros }).length).toBeGreaterThan(ECHANGES_MAX_BODY);
    const r = await verser(tel, tropGros);
    expect(r.status).toBe(413);
    expect(await fil(tel)).toHaveLength(10);
  });
});

describe("l'heure de chaque échange", () => {
  it("pas plus de 5 min dans le futur, pas plus vieux que 30 jours : sinon l'élément est refusé, les autres rangés", async () => {
    const tel = await b.device("telephone");
    const ok1 = echange({ a: T0 + AVANCE_MAX_MS - 1000 });
    const ok2 = echange({ a: T0 - AGE_MAX_MS + 60_000 });
    const futur = echange({ a: T0 + AVANCE_MAX_MS + 1000 });
    const vieux = echange({ a: T0 - AGE_MAX_MS - 1000 });
    expect(AVANCE_MAX_MS).toBe(5 * 60_000);
    expect(AGE_MAX_MS).toBe(30 * 86_400_000);
    expect(await (await verser(tel, [ok1, futur, vieux, ok2])).json()).toEqual({ ok: true, ranges: 2, deja: 0, refuses: 2 });
    expect((await fil(tel)).map((m) => m.createdAt.getTime())).toEqual([ok2.a, ok2.a, ok1.a, ok1.a]);
    // Un refusé n'est pas retenu : rien à dédoublonner.
    expect(ids.connu(tel.id, futur.id)).toBe(false);
  });
});

describe("quotas", () => {
  it(`${ENVOIS_PAR_MINUTE} envois par minute et par appareil (429), l'autre appareil garde les siens`, async () => {
    const tel = await b.device("telephone");
    const auto = await b.device("autoradio");
    for (let i = 0; i < ENVOIS_PAR_MINUTE; i++) expect((await verser(tel, [echange()])).status).toBe(200);
    const r = await verser(tel, [echange()]);
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ error: "too many" });
    expect((await verser(auto, [echange()])).status).toBe(200);
    horloge += 61_000;
    expect((await verser(tel, [echange()])).status).toBe(200);
  });

  it(`${ENVOIS_PAR_JOUR} envois par jour (429)`, async () => {
    expect(ENVOIS_PAR_JOUR).toBe(30);
    const tel = await b.device("telephone");
    for (let i = 0; i < ENVOIS_PAR_JOUR; i++) {
      if (i % ENVOIS_PAR_MINUTE === 0) horloge += 61_000;
      expect((await verser(tel, [echange()])).status).toBe(200);
    }
    horloge += 61_000;
    expect((await verser(tel, [echange()])).status).toBe(429);
  });

  it("une forme fausse ne compte pas", async () => {
    const tel = await b.device("telephone");
    for (let i = 0; i < 2 * ENVOIS_PAR_MINUTE; i++) expect((await tel("POST", "/degrade/echanges", { v: 9 })).status).toBe(400);
    expect((await verser(tel, [echange()])).status).toBe(200);
  });
});

describe("ce qui n'arrive jamais", () => {
  it("le journal dit le nombre et le rôle, jamais un texte ; rien vers Home Assistant", async () => {
    const tel = await b.device("telephone");
    const tab = await b.device("tablette");
    await verser(tel, [echange({ question: "SECRET-QUESTION", reponse: "SECRET-REPONSE" }), echange({ question: "AUTRE-Q", reponse: "AUTRE-R" })]);
    await verser(tab, [echange({ question: "TAB-Q" })]);
    const journal = lines.join("\n");
    expect(journal).toContain("2 échanges du mode dégradé rangés (telephone)");
    expect(journal).toContain("REFUSED");
    for (const t of ["SECRET-QUESTION", "SECRET-REPONSE", "AUTRE-Q", "AUTRE-R", "TAB-Q"]) expect(journal).not.toContain(t);
    expect(appelsHa).toEqual([]);
  });
});

describe("avec le magasin SQLite", () => {
  it("l'heure et la puce sont gardées sur le disque", async () => {
    b.close();
    const chemin = path.join(dir, "conversations.db");
    await monter(new SqliteConversationStore(chemin));
    const tel = await b.device("telephone");
    const e = echange({ a: T0 - 3_600_000 });
    expect((await verser(tel, [e])).status).toBe(200);
    const relu = new SqliteConversationStore(chemin);
    const m = relu.getConversationHistory("mado-user:proprietaire", 10);
    expect(m.map((x) => [x.role, x.createdAt.getTime()])).toEqual([["user", e.a], ["assistant", e.a]]);
    expect(m[1].actions).toEqual([PUCE_DEGRADE]);
  });
});
