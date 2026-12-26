/**
 * Les fils de discussion depuis le PC (rôle `bureau`), par la vraie porte des applications (requêtes signées) :
 * « du téléphone, sur le PC et sur le mur, ce doit être pareil » (décision du 26 décembre 2026). Le PC voit, rouvre,
 * continue et commence les mêmes fils que le téléphone du même propriétaire ; son tour reste celui d'un appareil.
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

describe("les fils de discussion depuis le PC", () => {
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
    b = await bench(ROLES, { coeur: (router, _corps, _lecteurs, reachOf) => mountFils(router, fils, "app", () => {}, () => "alex", reachOf), protectedEntities: new Set(["light.protegee"]) });
    tel = await b.device("telephone", "Téléphone", "alex");
    pc = await b.device("bureau", "PC", "alex");
  });
  afterEach(() => b.close());

  it("un PC et un téléphone du même propriétaire voient les mêmes fils", async () => {
    const duTel = (await json(await tel("POST", "/fils", { titre: "Du téléphone" }))).id as string;
    const cree = await pc("POST", "/fils", { titre: "Du PC" });
    expect(cree.status).toBe(200);
    const duPc = (await json(cree)).id as string;
    expect(await idsDe(pc)).toEqual([duTel, duPc].sort());
    expect(await idsDe(tel)).toEqual([duTel, duPc].sort());
  });

  it("une question posée du PC continue un fil commencé au téléphone, et inversement", async () => {
    const id = (await json(await tel("POST", "/fils", {}))).id as string;
    expect((await evenements(await tel("POST", `/fils/${id}/message`, { texte: "Premier, du téléphone" }))).at(-1)).toMatchObject({ type: "fin" });
    const duPc = await pc("POST", `/fils/${id}/message`, { texte: "Deuxième, du PC" });
    expect(duPc.status).toBe(200);
    expect((await evenements(duPc)).at(-1)).toMatchObject({ type: "fin" });
    expect((await evenements(await tel("POST", `/fils/${id}/message`, { texte: "Troisième, du téléphone" }))).at(-1)).toMatchObject({ type: "fin" });
    // La même conversation, pour la même personne, des deux côtés.
    expect(new Set(modele.demandes.map((d) => d.conversationId))).toEqual(new Set([`mado-thread:${id}`]));
    expect(new Set(modele.demandes.map((d) => d.userId))).toEqual(new Set(["alex"]));
    const questions = ["Premier, du téléphone", "Deuxième, du PC", "Troisième, du téléphone"];
    for (const lire of [pc, tel]) {
      const fil = await json<Fil>(await lire("GET", `/fils/${id}`));
      expect(fil.messages.filter((m) => m.role === "user").map((m) => m.texte)).toEqual(questions);
      expect(fil.messages).toHaveLength(6);
    }
  });

  it("le PC rouvre, renomme, épingle, arrête et supprime par les routes du téléphone", async () => {
    const id = (await json(await tel("POST", "/fils", { titre: "Avant" }))).id as string;
    expect((await pc("PATCH", `/fils/${id}`, { titre: "Après", epingle: true })).status).toBe(200);
    expect((await json<Fil>(await tel("GET", `/fils/${id}`))).titre).toBe("Après");
    expect((await pc("POST", `/fils/${id}/arreter`)).status).toBe(204);
    expect((await pc("DELETE", `/fils/${id}`)).status).toBe(204);
    expect((await tel("GET", `/fils/${id}`)).status).toBe(404);
    expect(effaces).toHaveLength(1);
  });

  it("le PC ne voit jamais les fils d'un autre propriétaire", async () => {
    const id = (await json(await tel("POST", "/fils", { titre: "Privé" }))).id as string;
    const autre = await b.device("bureau", "PC d'un autre", "sam");
    expect(await idsDe(autre)).toEqual([]);
    expect((await autre("GET", `/fils/${id}`)).status).toBe(404);
    expect((await autre("PATCH", `/fils/${id}`, { titre: "Pris" })).status).toBe(404);
    expect((await autre("DELETE", `/fils/${id}`)).status).toBe(404);
    expect((await autre("POST", `/fils/${id}/message`, { texte: "Bonjour" })).status).toBe(404);
    expect(modele.demandes).toHaveLength(0);
    expect((await json<Fil>(await tel("GET", `/fils/${id}`))).titre).toBe("Privé");
  });

  it("un PC sans propriétaire ne voit rien", async () => {
    await tel("POST", "/fils", {});
    const seul = await b.device("bureau", "PC seul", null);
    expect((await seul("GET", "/fils")).status).toBe(403);
    expect((await seul("POST", "/fils", {})).status).toBe(403);
  });

  it("un autre appareil qui n'est ni administrateur ni PC reste dehors", async () => {
    const tablette = await b.device("tablette", "Tablette", "alex");
    expect((await tablette("GET", "/fils")).status).toBe(403);
  });

  it("un PC dont le rôle ne parle pas lit les fils mais n'écrit pas", async () => {
    const id = (await json(await tel("POST", "/fils", {}))).id as string;
    const muet = await b.device("bureau_muet", "PC muet", "alex");
    expect(await idsDe(muet)).toEqual([id]);
    expect((await muet("POST", "/fils", {})).status).toBe(403);
    expect((await muet("POST", `/fils/${id}/message`, { texte: "Bonjour" })).status).toBe(403);
    expect(modele.demandes).toHaveLength(0);
  });

  it("le tour du PC dans un fil reste un tour d'appareil : la portée de son rôle, ni notes, ni santé, ni son", async () => {
    const id = (await json(await tel("POST", "/fils", { memoire: "partagee" }))).id as string;
    await evenements(await pc("POST", `/fils/${id}/message`, { texte: "Du PC" }));
    await evenements(await tel("POST", `/fils/${id}/message`, { texte: "Du téléphone" }));
    const [duPc, duTel] = modele.demandes;
    // La mémoire du fil est la même des deux côtés : rien n'est coupé pour le PC.
    expect(duPc.threadMemory).toBe("shared");
    expect(duTel.threadMemory).toBe("shared");
    const portee = duPc.fromDevice!;
    expect(portee).toBeDefined();
    expect(portee.mayRead("light.salon")).toBe(true);
    expect(portee.mayRead("lock.entree")).toBe(false);
    expect(portee.mayCall("light.toggle", ["light.bureau"])).toBe(true);
    expect(portee.mayCall("light.toggle", ["light.salon"])).toBe(false);
    expect(portee.mayCall("lock.unlock", ["lock.entree"])).toBe(false);
    expect(duPc.notesPour).toBeUndefined();
    expect(duPc.santePour).toBeUndefined();
    expect(duPc.son).toBeUndefined();
    expect(duPc.codeMode).toBe(false);
    // Le téléphone du propriétaire garde son tour entier.
    expect(duTel.fromDevice).toBeUndefined();
    expect(duTel.notesPour).toBe("alex");
    expect(duTel.son).toBe(true);
  });

  it("Igor Code ne s'ouvre ni ne se continue depuis le PC ; le fil reste lisible", async () => {
    expect((await pc("POST", "/fils", { mode: "code" })).status).toBe(403);
    const id = (await json(await tel("POST", "/fils", { mode: "code" }))).id as string;
    expect((await pc("GET", `/fils/${id}`)).status).toBe(200);
    expect((await pc("POST", `/fils/${id}/message`, { texte: "ls" })).status).toBe(403);
    expect(modele.demandes).toHaveLength(0);
  });

  it("les notes restent fermées au PC", async () => {
    expect([403, 404]).toContain((await pc("GET", "/notes")).status);
  });
});
