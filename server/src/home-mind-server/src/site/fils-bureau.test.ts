/**
 * Les fils de discussion et le PC borné (rôle `bureau` sans `admin`), par la vraie porte des applications (requêtes
 * signées). Relecture de sécurité du 26 décembre 2026 : les fils sont FERMÉS au PC borné (liste, lecture, export,
 * média, suppression, message, projets : 403), comme le dit le guide d'installation ; seul le PC administrateur les
 * ouvre (site/pc-administrateur.test.ts). Une clé de PC borné volée ne lit ni n'efface aucun fil.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench, type Send } from "./app-test-kit.js";
import { mountFils } from "./fils-routes.js";
import { Fils, FilsRegistre } from "./fils.js";
import { InMemoryConversationStore } from "../memory/conversation-memory.js";
import { RunningTurns } from "../api/running-turns.js";
import type { ChatRequest, ChatStreamEvents, IChatEngine } from "../llm/interface.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, talk: true, read: ["*"], phone: "tout" },
  {
    name: "bureau", device: true, bureau: true, talk: true,
    read: ["light.*"],
    call: [{ services: ["light.toggle", "light.turn_on", "light.turn_off"], entities: ["light.bureau"] }],
  },
  { name: "bureau_muet", device: true, bureau: true, read: ["light.*"] },
  { name: "tablette", device: true, talk: true, read: ["light.*"] },
] });

class FauxModele implements IChatEngine {
  demandes: ChatRequest[] = [];
  constructor(private readonly magasin: InMemoryConversationStore) {}
  async chat(request: ChatRequest, events?: ChatStreamEvents | ((c: string) => void)) {
    this.demandes.push(request);
    const ev = typeof events === "function" ? { onChunk: events } : events ?? {};
    this.magasin.storeMessage(request.conversationId!, request.userId, "user", request.message);
    ev.onChunk?.("Bien reçu.");
    this.magasin.storeMessage(request.conversationId!, request.userId, "assistant", "Bien reçu.");
    return { response: "Bien reçu.", toolsUsed: [], factsLearned: 0 };
  }
}

interface Fil { id: string; titre: string; messages: Array<{ role: string; texte: string }> }
const json = async <T = Record<string, any>>(r: Response) => (await r.json()) as T;
const evenements = async (r: Response) => (await r.text()).split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)) as Record<string, unknown>);
const idsDe = async (envoyer: Send) => (await json<{ fils: Array<{ id: string }> }>(await envoyer("GET", "/fils"))).fils.map((f) => f.id).sort();

describe("les fils de discussion sont fermés au PC borné", () => {
  let b: Bench;
  let modele: FauxModele;
  let effaces: string[];
  let tel: Send, pc: Send;

  beforeEach(async () => {
    const magasin = new InMemoryConversationStore();
    modele = new FauxModele(magasin);
    effaces = [];
    const fils = new Fils({
      conversations: magasin, llm: modele, running: new RunningTurns(), registre: new FilsRegistre({}),
      memory: { clearUserFacts: async (seau: string) => { effaces.push(seau); return 1; } },
      proprietaire: () => "alex", log: () => {},
    });
    b = await bench(ROLES, { coeur: (router) => mountFils(router, fils, "app", () => {}, () => "alex"), protectedEntities: new Set(["light.protegee"]) });
    tel = await b.device("telephone", "Téléphone", "alex");
    pc = await b.device("bureau", "PC", "alex");
  });
  afterEach(() => b.close());

  it("le PC borné ne liste, ne lit, n'exporte, ne renomme, ne tronque ni ne supprime aucun fil de son propriétaire", async () => {
    const id = (await json(await tel("POST", "/fils", { titre: "Du téléphone" }))).id as string;
    expect((await evenements(await tel("POST", `/fils/${id}/message`, { texte: "Un secret" }))).at(-1)).toMatchObject({ type: "fin" });
    const demandes = modele.demandes.length;
    const gestes: Array<[string, string, unknown?]> = [
      ["GET", "/fils"], ["GET", "/fils?q=secret"], ["POST", "/fils", {}], ["GET", `/fils/${id}`], ["GET", `/fils/${id}/export`],
      ["GET", `/fils/${id}/media/0`], ["PATCH", `/fils/${id}`, { titre: "Pris", epingle: true }], ["POST", `/fils/${id}/message`, { texte: "Du PC" }],
      ["POST", `/fils/${id}/arreter`], ["POST", `/fils/${id}/tronquer`, { n: 0 }], ["DELETE", `/fils/${id}`],
      ["GET", "/fils/projets"], ["POST", "/fils/projets", { nom: "Pris" }],
    ];
    for (const [methode, chemin, corps] of gestes) {
      const r = await pc(methode, chemin, corps);
      expect(r.status, `${methode} ${chemin}`).toBe(403);
      expect(JSON.stringify(await r.json()), `${methode} ${chemin}`).not.toContain("secret");
    }
    // Rien n'a bougé : le fil est entier, rien n'est parti au modèle, rien n'est effacé.
    const fil = await json<Fil>(await tel("GET", `/fils/${id}`));
    expect(fil.titre).toBe("Du téléphone");
    expect(fil.messages).toHaveLength(2);
    expect(modele.demandes).toHaveLength(demandes);
    expect(effaces).toHaveLength(0);
  });

  it("ni un PC borné qui ne parle pas, ni un PC sans propriétaire, ni le PC d'un autre", async () => {
    const id = (await json(await tel("POST", "/fils", {}))).id as string;
    for (const appareil of [await b.device("bureau_muet", "PC muet", "alex"), await b.device("bureau", "PC seul", null), await b.device("bureau", "PC d'un autre", "sam")]) {
      expect((await appareil("GET", "/fils")).status).toBe(403);
      expect((await appareil("GET", `/fils/${id}`)).status).toBe(403);
      expect((await appareil("DELETE", `/fils/${id}`)).status).toBe(403);
    }
    expect((await tel("GET", `/fils/${id}`)).status).toBe(200);
  });

  it("un autre appareil qui n'est ni administrateur ni PC reste dehors", async () => {
    const tablette = await b.device("tablette", "Tablette", "alex");
    expect((await tablette("GET", "/fils")).status).toBe(403);
  });

  it("le téléphone administrateur garde ses fils et son tour entier", async () => {
    const id = (await json(await tel("POST", "/fils", { memoire: "partagee" }))).id as string;
    await evenements(await tel("POST", `/fils/${id}/message`, { texte: "Du téléphone" }));
    const [duTel] = modele.demandes;
    expect(duTel.fromDevice).toBeUndefined();
    expect(duTel.notesPour).toBe("alex");
    expect(duTel.son).toBe(true);
    expect(await idsDe(tel)).toEqual([id]);
  });

  it("les notes restent fermées au PC", async () => {
    expect([403, 404]).toContain((await pc("GET", "/notes")).status);
  });
});
