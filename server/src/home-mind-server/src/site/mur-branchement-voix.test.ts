/**
 * La voix et les passages, de bout en bout par `brancherMur` : une phrase dite au mur règle les passages de CE mur
 * (le fichier de mémoire du cœur), publie l'écran, et rend la phrase du réglage. Aucun vrai modèle, aucune vraie carte :
 * un faux igor-geo (arrêts et départs publics) et un faux Home Assistant.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { generateKeyPairSync } from "node:crypto";
import express, { Router } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { brancherMur, type BranchementMur } from "./mur-branchement.js";
import { DeviceRegistry } from "./devices.js";
import { parseRoles } from "./roles.js";
import { TableauToile } from "./regisseur.js";
import { FICHIER_PROPOSITIONS } from "./mur/memoire-mur.js";
import { extrasVoix } from "./mur/pieces-voix.js";
import { createRouter } from "../api/routes.js";
import { OpenAIChatEngine } from "../llm/openai-client.js";
import type { AddressInfo } from "node:net";
import type { Config } from "../config.js";

// Le modèle local est un faux client OpenAI : s'il est appelé, l'essai le voit.
const mockCreate = vi.hoisted(() => vi.fn());
vi.mock("openai", () => ({
  default: class MockOpenAI {
    chat = { completions: { create: mockCreate } };
  },
}));

const ROLES = parseRoles({
  roles: [
    { name: "proprietaire", groups: ["admins"], read: ["*"], call: [{ services: ["*"], entities: ["*"] }], pages: ["appareils"] },
    { name: "mur", device: true, wall: true, key_locked: "mur-verrouille", read: ["*"] },
    { name: "mur-verrouille", device: true },
  ],
});
const ZONE = { entity_id: "zone.home", state: "0", attributes: { latitude: 45.5, longitude: 4.8 } };
const Q = "je veux que tu me mettes tous les prochains arrêts de la ligne J";
const geo = {
  enabled: true,
  internal: async (_m: string, chemin: string) => {
    if (chemin.startsWith("/geo/places/near")) return { status: 200, body: { ok: true, library: "ready", places: [{ name: "Gare Saint-Lazare", lat: 45.5005, lon: 4.8, subclass: "station" }] } };
    if (chemin.startsWith("/geo/transit")) return { status: 200, body: { ok: true, departures: [{ mode: "train", line: "J", direction: "Mantes-la-Jolie", min: 6 }] } };
    return { status: 200, body: { ok: true, places: [] } };
  },
};

let dir: string;
let cle: string;
let journal: string[];
let branchement: BranchementMur;
let plans: Array<{ plan: any; source: string }>;
let registry: DeviceRegistry;
let murId: string;

function monter(opts: { sansMur?: boolean } = {}): BranchementMur {
  registry = new DeviceRegistry({ isDeviceRole: (r) => ROLES.some((x) => x.name === r && x.device) });
  if (!opts.sansMur) {
    const code = registry.createCode("mur", "Mur");
    const claimed = registry.claim(code.code, generateKeyPairSync("ec", { namedCurve: "P-256" }).publicKey.export({ format: "der", type: "spki" }).toString("base64"), "192.0.2.1");
    if (!claimed.ok) throw new Error("claim");
    registry.confirm(claimed.deviceId, "alice");
    murId = claimed.deviceId;
  }
  return brancherMur({
    app: express(), roles: ROLES, devices: registry,
    readState: (id) => (id === "binary_sensor.igor_cle" ? { state: cle } : undefined),
    host: "igor.example", trustedProxies: [], siteApi: Router(),
    publicDir: dir, cardsFile: path.join(dir, "igor-wall.js"), dataDir: dir,
    dashboards: async () => new Map(), oneShot: undefined,
    reachOf: async () => ({ mayRead: () => true, mayCall: () => true }) as never,
    log: (l) => journal.push(l),
    ecrans: { etats: async () => [ZONE], pieces: () => [], fuseau: () => "Europe/Paris", geo: geo as never },
  });
}

const reglage = (): any => JSON.parse(fs.readFileSync(path.join(dir, FICHIER_PROPOSITIONS), "utf8"));

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "mur-voix-"));
  cle = "on";
  journal = [];
  plans = [];
  vi.spyOn(TableauToile.prototype, "publier").mockImplementation(function (plan: unknown, source: string) { plans.push({ plan, source }); });
});
afterEach(() => {
  branchement?.arreter();
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("passagesVoix, branché : « la ligne J » dite au mur", () => {
  it("règle les passages de CE mur, publie l'écran passages et rend la phrase du réglage", async () => {
    branchement = monter();
    const phrase = await branchement.passagesVoix(Q);
    expect(phrase).toBe("Voici les prochains passages de la ligne J à l'arrêt Gare Saint-Lazare.");
    expect(reglage().passages[murId]).toMatchObject({ arret: "Gare Saint-Lazare", ligne: "J" });
    expect(plans).toHaveLength(1);
    expect(plans[0].source).toBe("voix");
    expect(plans[0].plan.pieces).toMatchObject([{ type: "passages" }]);
    expect(plans[0].plan.phrase).toBe(phrase);
    // Le plan dit entre aussi dans les Récents de ce mur : sa fenêtre peut être jetée.
    const recents = JSON.parse(fs.readFileSync(path.join(dir, "mur-recents.json"), "utf8"));
    expect(recents[murId]).toMatchObject([{ question: Q, pieces: [{ type: "passages" }] }]);
  });

  it("clé retirée, ou une phrase qui n'est pas un réglage : rien n'est réglé ni publié, la voix suit son chemin", async () => {
    branchement = monter();
    cle = "off";
    expect(await branchement.passagesVoix(Q)).toBeUndefined();
    cle = "on";
    expect(await branchement.passagesVoix("allume la lumière du salon")).toBeUndefined();
    expect(plans).toEqual([]);
    expect(fs.existsSync(path.join(dir, FICHIER_PROPOSITIONS))).toBe(false);
  });

  it("sans appareil de mur actif : undefined", async () => {
    branchement = monter({ sansMur: true });
    expect(await branchement.passagesVoix(Q)).toBeUndefined();
    expect(plans).toEqual([]);
  });

  it("un échec de la publication : la phrase est dite quand même, l'échec est journalisé sans donnée de la maison", async () => {
    branchement = monter();
    vi.mocked(TableauToile.prototype.publier).mockImplementation(() => { throw new Error("panne près de light.salon, Gare Saint-Lazare, ligne J"); });
    const phrase = await branchement.passagesVoix(Q);
    expect(phrase).toBe("Voici les prochains passages de la ligne J à l'arrêt Gare Saint-Lazare.");
    expect(reglage().passages[murId]).toMatchObject({ ligne: "J" });
    expect(journal.filter((l) => !l.startsWith("[maison-eteinte]") && !l.startsWith("Mur : pas de messages"))).toEqual(["[mur] publication des passages dits en échec"]);
    const lignes = journal.join("\n");
    for (const donnee of ["light.salon", "Gare", "Saint-Lazare", "ligne J", murId, "alice", "45.5", Q, "arrêts de la ligne"]) expect(lignes).not.toContain(donnee);
  });
});

describe("la voix avec un modèle local réglé (LOCAL_LLM_URL)", () => {
  const config = { llmProvider: "openai", llmModel: "gpt-4o-mini", openaiApiKey: "k", memoryTokenLimit: 1500, localLlmUrl: "http://modele.invalide:8180/", localLlmModel: "qwen3-8b" } as Config;
  let server: ReturnType<ReturnType<typeof express>["listen"]>;

  async function dire(chemin: string, message: string): Promise<{ status: number; texte: string }> {
    branchement = monter();
    const engine = new OpenAIChatEngine(
      config,
      { getFactsWithinTokenLimit: async () => [] } as never,
      { getConversationHistory: () => [], storeMessage: () => {}, getKnownUsers: () => [] } as never,
      {} as never,
      { getEntities: async () => [] } as never,
      { refreshIfStale: async () => {}, hasProfiles: () => false } as never,
      { refreshIfStale: async () => {}, hasLayout: () => false } as never,
    );
    // Les extras d'index.ts, par la même fonction : les pièces de la voix sont coupées avec un modèle local, les passages non.
    const extras = extrasVoix(config, () => branchement);
    expect(extras).not.toHaveProperty("piecesVoix");
    const router = createRouter(engine, {} as never, "shodh", "0", undefined, undefined, undefined, undefined, undefined, undefined, {}, { mur: () => {}, ...extras });
    const app = express();
    app.use((_req, res, next) => { res.locals.porte = "ha"; next(); });
    app.use(express.json());
    app.use("/api", router);
    server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
    const { port } = server.address() as AddressInfo;
    const r = await fetch(`http://127.0.0.1:${port}${chemin}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: "u", message, isVoice: true, conversationId: "ha:u:01" }) });
    return { status: r.status, texte: await r.text() };
  }
  afterEach(() => { server?.close(); mockCreate.mockReset(); });

  it("le réglage des passages marche quand même : phrase dite, mur réglé, le modèle local n'est pas appelé", async () => {
    const r = await dire("/api/chat", Q);
    expect(r.status).toBe(200);
    expect(JSON.parse(r.texte).response).toBe("Voici les prochains passages de la ligne J à l'arrêt Gare Saint-Lazare.");
    expect(mockCreate).not.toHaveBeenCalled();
    expect(reglage().passages[murId]).toMatchObject({ arret: "Gare Saint-Lazare", ligne: "J" });
    expect(plans[0].plan.pieces).toMatchObject([{ type: "passages" }]);
  });

  it("en flux aussi", async () => {
    const r = await dire("/api/chat/stream", Q);
    expect(r.texte).toContain("event: done");
    expect(r.texte).toContain("Voici les prochains passages de la ligne J");
    expect(mockCreate).not.toHaveBeenCalled();
    expect(reglage().passages[murId]).toMatchObject({ arret: "Gare Saint-Lazare", ligne: "J" });
    expect(plans).toHaveLength(1);
    expect(plans[0].plan.pieces).toMatchObject([{ type: "passages" }]);
  });

  it("une phrase libre : le modèle local est appelé, rien n'est réglé ni publié", async () => {
    mockCreate.mockImplementation(async () => ({
      [Symbol.asyncIterator]() {
        let fait = false;
        return { async next() { if (fait) return { value: undefined, done: true as const }; fait = true; return { value: { choices: [{ delta: { content: "Il fait beau." }, finish_reason: "stop" }] }, done: false as const }; } };
      },
    }));
    const r = await dire("/api/chat", "raconte-moi une histoire");
    expect(r.status).toBe(200);
    expect(mockCreate).toHaveBeenCalled();
    expect(plans).toEqual([]);
    expect(fs.existsSync(path.join(dir, FICHIER_PROPOSITIONS))).toBe(false);
  });
});
