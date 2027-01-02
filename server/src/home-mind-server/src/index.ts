import { prenomAffiche } from "./site/maison/phrases.js";
import { brancherAlarme } from "./llm/alarme-interrupteur.js";
import "dotenv/config";
import type { Composition } from "./pieces/schema.js";
import { extrasVoix } from "./site/mur/pieces-voix.js";
import express from "express";
import { journalDuCoeur } from "./journal/tampon.js";
import { etatCle } from "./site/mur-types.js";
import cors from "cors";
import { createRequire } from "module";
import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config.js";
import { appTokenHandler, createAuthMiddleware, isIngressRequest } from "./api/auth.js";
import { HaLink, mountHaLink, mountHaPair } from "./api/ha-link.js";
import { igorVersion } from "./api/igor-version.js";
import { openAndApplySettings } from "./settings/apply.js";
import { ecrireFavorisBourse } from "./site/bourse-routes.js";
import { Coeur } from "./coeur.js";
import { RunningTurns } from "./api/running-turns.js";
import { HouseLock } from "./api/house-lock.js";

// Read version from package.json
const require = createRequire(import.meta.url);
// La version de l'image qui tourne (IGOR_VERSION, posée par standalone.sh), sinon celle du paquet.
const version = igorVersion(process.env, require("../package.json").version);
import { ShodhMemoryStore } from "./memory/shodh-client.js";
import { createConversationStore } from "./memory/conversation-factory.js";
import { MERGE_MARKER_FILENAME } from "./memory/shared-memory.js";
import { HomeAssistantClient } from "./ha/client.js";
import { DeviceScanner } from "./ha/device-scanner.js";
import { DEFAULT_LAYOUT_DOMAINS, TopologyScanner } from "./ha/topology-scanner.js";
import { fetchExposedEntities } from "./ha/exposed-entities.js";
import { AssistExposure } from "./ha/exposure.js";
import { createChatEngine, createFactExtractor } from "./llm/factory.js";
import { createRouter } from "./api/routes.js";
import { buildDatasetZip } from "./train/export.js";
import { TurnLog } from "./train/turn-log.js";
import { VoiceJournal } from "./memory/voice-journal.js";
import { createSttDirect, createSttService, sttModelFor } from "./stt/stt-service.js";
import { SttLocale, whisperAdresse } from "./stt/whisper-locale.js";
import { createTtsService } from "./tts/tts-service.js";
import { TtsLocale, piperAdresse } from "./tts/piper-locale.js";
import { configureMediaStore } from "./llm/media-store.js";
import { creerTitreNoteEnLigne, creerTitreNoteLocal } from "./notes/titre-ia.js";
import { createTitleGenerator } from "./llm/thread-title.js";
import { WorkspaceStore } from "./memory/workspace-store.js";
import { AttachmentStore } from "./files/attachments.js";
import { configureVision, createVisionDescriber } from "./llm/vision.js";
import { Scheduler, setScheduler } from "./jobs/scheduler.js";
import { HouseWatch, houseContext } from "./jobs/house-watch.js";
import { keyPresence, type KeyPresence } from "./jobs/presence.js";
import { StandbyPhrase } from "./jobs/standby-phrase.js";
import { leanMode } from "./llm/lean.js";
import { createOneShot } from "./llm/one-shot.js";
import { setConfigDir } from "./llm/home-tools.js";
import { setConfigEdits } from "./llm/tool-policy.js";
import { createDiagnostics } from "./api/diagnostics.js";
import { createModelLister } from "./llm/model-list.js";
import { MemoryCleanupJob } from "./jobs/memory-cleanup.js";
import { ouvrirFonds } from "./sources/bourse-fonds.js";
import { BalanceWatchJob } from "./jobs/balance-watch.js";

// Les réglages du cœur (« Réglages d'Igor », /data/reglages.json) passent dans l'environnement
// AVANT la lecture de la configuration : le magasin l'emporte, igor.env ne sert qu'à l'amorçage.
const reglages = openAndApplySettings();

// Load configuration
// Les journaux du cœur, gardés aussi en mémoire pour la page « Journaux » (journal/tampon.ts).
journalDuCoeur.capturer();
const config = loadConfig();

// Initialize components
console.log("Initializing Home Mind API...");

// Initialize Shodh memory store (required)
console.log(`  Connecting to Shodh Memory: ${config.shodhUrl}`);
const memory = new ShodhMemoryStore({
  baseUrl: config.shodhUrl,
  apiKey: config.shodhApiKey,
});

// Verify Shodh is available
const healthy = await memory.isHealthy();
if (!healthy) {
  console.error("ERROR: Shodh Memory is not available at", config.shodhUrl);
  console.error("Please ensure Shodh is running before starting Home Mind.");
  process.exit(1);
}
console.log("  ✓ Memory store: Shodh Memory (cognitive, semantic search)");

// Initialize conversation store
const conversations = createConversationStore(config);
console.log(`  ✓ Conversation store: ${config.conversationStorage}`);

const extractor = createFactExtractor(config);
console.log(`  Fact extractor: ${config.llmProvider}/${config.llmModel}`);

// One reading of "what may the assistant see", shared by the room map and the
// tools. Home Assistant filters both from the same list; when only the layout
// followed it, search_entities still returned every entity in the house.
const exposure = new AssistExposure(() => fetchExposedEntities(config.haUrl, config.haToken));

const ha = new HomeAssistantClient(config, config.toolsFromExposed ? exposure : undefined);
console.log(`  Home Assistant: ${config.haUrl}`);
console.log(
  `  Tools: ${
    config.toolsFromExposed
      ? "limited to the entities exposed to Assist"
      : "the whole house (TOOLS_FROM_EXPOSED=false)"
  }`
);

let deviceOverrides = {};
if (config.deviceOverrides) {
  try {
    deviceOverrides = JSON.parse(config.deviceOverrides);
  } catch {
    console.warn("  ⚠ DEVICE_OVERRIDES is not valid JSON — ignored");
  }
}
const scanner = new DeviceScanner(ha, 30 * 60 * 1000, deviceOverrides);
// The layout is sent with every request, so on a large install its size is a
// standing cost. "all" opts out of filtering; otherwise a comma-separated list
// overrides the default domain set.
const layoutDomains =
  config.layoutDomains?.trim().toLowerCase() === "all"
    ? null
    : config.layoutDomains
      ? config.layoutDomains.split(",").map((d) => d.trim()).filter(Boolean)
      : DEFAULT_LAYOUT_DOMAINS;
// The entities the user exposed to Assist are Home Assistant's own answer to
// "what should the assistant see", so prefer them over the domain heuristic.
// Reading them needs the websocket API; when that fails the domains apply.
const exposureProvider = config.layoutFromExposed ? () => exposure.list() : null;
const topology = new TopologyScanner(ha, 30 * 60 * 1000, layoutDomains, exposureProvider);
await Promise.all([scanner.scan(), topology.scan()]);
console.log(`  ✓ Device scanner: ${scanner.getProfiles().length} light profiles loaded`);
console.log(`  ✓ Topology scanner: home layout ${topology.hasLayout() ? "loaded" : "unavailable"}`);

const llm = createChatEngine(config, memory, conversations, extractor, ha, scanner, topology);
console.log(`  LLM client: ${config.llmProvider}/${config.llmModel}`);
if (config.localLlmUrl) {
  console.log(
    config.llmProvider === "anthropic"
      ? "  ⚠ Local model: LOCAL_LLM_URL is ignored with the anthropic provider"
      : `  Local model for Assist: ${config.localLlmModel} at ${config.localLlmUrl}`
  );
}

// Initialize STT (optional — only when STT_PROVIDER is set)
// Le Whisper de la maison d'abord (réglage `whisper_url`, relu à chaud), le fournisseur réglé en secours (stt/whisper-locale.ts).
const sttSecours = createSttService(config);
const stt = sttSecours || whisperAdresse() ? new SttLocale(sttSecours) : null;
// La dictée en direct des applications (demande 13) : Mistral seulement ; sinon l'enregistrement entier.
const sttDirect = createSttDirect(config);
if (stt) {
  console.log(`  STT: ${config.sttProvider} / ${sttModelFor(config)}`);
} else {
  console.log("  STT: disabled");
}

// Initialize TTS (optional — only when TTS_PROVIDER is set)
// Le Piper de la maison d'abord (réglage `piper_url`), le fournisseur réglé en secours (tts/piper-locale.ts).
const ttsSecours = createTtsService(config);
const tts = ttsSecours || piperAdresse() ? new TtsLocale(ttsSecours) : null;
if (piperAdresse()) console.log(`  TTS: Piper de la maison d'abord (${piperAdresse()}), ${ttsSecours ? `${config.ttsProvider} en secours` : "sans secours"}`);
if (ttsSecours) {
  console.log(
    `  TTS: ${config.ttsProvider} / ${config.ttsProvider === "mistral" && config.ttsModel === "tts-1" ? "voxtral" : config.ttsModel} (voice: ${config.ttsVoice}` +
      `${config.ttsLanguage ? `, language: ${config.ttsLanguage}` : ""})`
  );
} else if (!piperAdresse()) {
  console.log("  TTS: disabled — aucune voix : ni « La synthèse vocale : adresse » (Piper) ni « Synthèse vocale en secours » ne sont réglées (Réglages d'Igor)");
}

// Create Express app
const app = express();
app.disable("x-powered-by");
// The panel is framed by Home Assistant's ingress, so no frame-ancestors ban;
// these two are free and close MIME sniffing and referrer leaks of the
// ingress token path.
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  // The panel page: everything from this origin only, nothing framed but by
  // Home Assistant itself (ingress is same-origin), no plugins, no <base>.
  // The inline script and styles are the page's own; no HTML is ever built
  // from replies, and this keeps a file opened from a reply from loading
  // anything foreign.
  if (!req.path.startsWith("/api/")) {
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +
        "img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; worker-src 'self'; " +
        "manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'"
    );
  }
  next();
});

// CORS middleware (only when CORS_ORIGINS is configured)
if (config.corsOrigins) {
  const origins = config.corsOrigins.split(",").map((o) => o.trim());
  app.use(cors({ origin: origins, credentials: true }));
  console.log(`  CORS: ${origins.join(", ")}`);
}

// API token auth, before any body is read: an unauthenticated caller cannot
// make the server parse anything. Home Assistant has a token of its own,
// obtained by pairing with a code (api/ha-link.ts) and bounded to its routes.
if (!config.apiToken) {
  console.warn("  WARNING: no API_TOKEN: the API is open to anything that can reach this port.");
}
const haLink = new HaLink({
  file: config.conversationStorage === "sqlite" ? path.join(path.dirname(config.conversationDbPath), "ha-link.json") : undefined,
});
const getSetting = (cle: string): unknown => reglages?.valeur(cle);
const authMiddleware = createAuthMiddleware(config.apiToken, { haLink });
app.use("/api", authMiddleware);
// Pairing has no token: it comes before the /api body parsers, with its own 1 KB parser, so a
// stranger cannot make the server read a 1 MB body (api/ha-link.ts).
mountHaPair(app, haLink);

// Room for what /api/chat may carry in base64: up to 10 images and 5 attached
// files of 10 MB each (CHAT_LIMITS in api/routes.ts); every other route gets
// small bodies only.
app.use("/api/chat", express.json({ limit: "80mb" }));
app.use("/api", express.json({ limit: "1mb" }));
// Home Assistant's door: pairing by code, /api/auth/check, and its requests stored with the
// right person (one memory: the owner's, or the one `ha_personnes` names).
// L'alarme qui n'est qu'un interrupteur : la règle de llm/alarme-interrupteur.ts vaut pour toutes les portes.
brancherAlarme(() => getSetting("alarme_armee"));
mountHaLink(app, { link: haLink, getSetting, sansAppairage: true });

// The installed app (the panel opened outside Home Assistant, through the
// user's own reverse proxy) has no HA login in front of it, so it needs the
// API token. Only a page that HA already authenticated, the panel inside
// ingress, may read it, to show it once for copying into the app.
// On Igor's own machine (standalone.sh, IGOR_AUTONOME=1) there is no ingress: 404 (api/auth.ts).
app.get("/api/app-token", appTokenHandler(config.apiToken));

// The house's key (api/house-lock.ts): the integration sends the key entity
// and the users still answered while it is away; a panel request (ingress)
// from anyone else is refused while the key is away, as Assist is, when the
// owner asked for the threads to lock too (lock_threads; off by default). The
// key is read past the Assist exposure list: it is rarely exposed.
let keyReader: HomeAssistantClient | undefined;
const readKeyState = async (entityId: string) => {
  keyReader ??= new HomeAssistantClient(config);
  return (await keyReader.getState(entityId)).state;
};
const houseLock = new HouseLock(
  config.conversationStorage === "sqlite" ? path.join(path.dirname(config.conversationDbPath), "house-lock.json") : undefined,
  readKeyState
);
// The same key is the owner's proof of presence (jobs/presence.ts): checked in,
// at home for certain; unreadable, nothing concluded. No key set: undefined.
const presenceKey = async (): Promise<KeyPresence | undefined> => {
  const entity = houseLock.settings().keyEntity;
  if (!entity) return undefined;
  return keyPresence(await readKeyState(entity).catch(() => undefined));
};
// Only the integration (with the token) sets it, never the panel.
app.post("/api/security", (req, res) => {
  if (isIngressRequest(req)) return res.status(403).json({ error: "Only from the integration." });
  const s = houseLock.set(req.body);
  res.json({ keyEntity: s.keyEntity ?? null, allowedUsers: s.allowedUsers.length });
});
app.use("/api/chat", async (req, res, next) => {
  if (req.method !== "POST") return next();
  const refused = await houseLock.refusal(req);
  if (!refused) return next();
  console.warn("[lock] A panel request was refused: the key is away.");
  res.status(423).json({ error: refused });
});

// The local model's training set, built from the house (train/export.ts)
// and downloaded by the browser: it describes the whole house, so only the
// panel inside Home Assistant gets it. scope=all (default) reads every
// entity, past the Assist exposure list: the model being trained is the
// house, and exposing 1,300 entities to the current one would flood its prompt.
// The local model's real requests, on the house's disk (train/turn-log.ts).
const turnLog = config.localLlmUrl && config.localTurnLog && config.conversationStorage === "sqlite"
  ? new TurnLog(path.join(path.dirname(config.conversationDbPath), "local-turns.jsonl"))
  : undefined;
if (turnLog && "setTurnLog" in llm) (llm as { setTurnLog(log: TurnLog): void }).setTurnLog(turnLog);
// Igor's spoken exchanges with their steps, for the wall tablet's history
// (memory/voice-journal.ts), on the house's disk next to the conversations.
const journal = config.localLlmUrl && config.conversationStorage === "sqlite"
  ? new VoiceJournal(path.join(path.dirname(config.conversationDbPath), "voice-journal.jsonl"))
  : undefined;
if (journal && "setJournal" in llm) (llm as { setJournal(j: VoiceJournal): void }).setJournal(journal);
// GET /api/journal: the whole house's spoken exchanges (the wall's journal);
// /api/journal/:userId: one user's.
app.get(["/api/journal", "/api/journal/:userId"], (req, res) => {
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  res.setHeader("Cache-Control", "no-store");
  res.json({ entries: journal ? journal.read(String(req.params.userId ?? ""), limit) : [] });
});
let wholeHouse: { ha: HomeAssistantClient; topology: TopologyScanner; scanner: DeviceScanner } | undefined;
app.get("/api/local-dataset", async (req, res) => {
  if (!isIngressRequest(req)) return res.status(403).json({ error: "Only from the Home Assistant panel." });
  try {
    const size = req.query.size ? Math.min(20000, Math.max(200, Number(req.query.size) || 4000)) : undefined;
    let source = { ha, topology, scanner };
    if (req.query.scope !== "exposed") {
      if (!wholeHouse) {
        const all = new HomeAssistantClient(config);
        wholeHouse = { ha: all, topology: new TopologyScanner(all, 30 * 60 * 1000, null, null), scanner: new DeviceScanner(all, 30 * 60 * 1000, deviceOverrides) };
      }
      source = wholeHouse;
    }
    const { zip, counts, train, test, devices, technical, unspeakable, used } = await buildDatasetZip(config, source, size, turnLog);
    console.log(
      `[dataset] ${devices} devices (${technical} technical, ${unspeakable} with a machine id left out, ${used} used lately), ` +
        `${train} training and ${test} test examples: ${JSON.stringify(counts)}`
    );
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", 'attachment; filename="igor-local-dataset.zip"');
    res.send(zip);
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
  }
});

// Add request logging
app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => {
    const duration = Date.now() - start;
    console.log(`${req.method} ${req.path} ${res.statusCode} ${duration}ms`);
  });
  next();
});

// The one-time memory merge records itself next to the conversation database.
// With in-memory conversations there is nowhere durable to put it, and the
// merge's own duplicate check keeps a repeat from copying anything.
// Projects and the cost counter, next to the conversation database.
const dataDir = config.conversationStorage === "sqlite" ? path.dirname(config.conversationDbPath) : undefined;
ouvrirFonds(dataDir ? path.join(dataDir, "fonds.json") : undefined);
// Original files attached to threads, kept for download next to the database.
const attachments = new AttachmentStore(dataDir ? path.join(dataDir, "attachments") : undefined);
const workspace = new WorkspaceStore(dataDir ? path.join(dataDir, "workspace.db") : ":memory:");

// Camera snapshots are described by the chat model (look_at_camera).
configureVision(createVisionDescriber(config));

// The paired devices' notifications (site/device-messages.ts), set below when the site has devices:
// Igor's notifications also go to the devices whose role has `notify`. Never in the way of the usual channel.
let deviceMessages: import("./site/device-messages.js").DeviceMessages | undefined;
/** The paired devices: their nonces waiting in memory are written at the shutdown. */
let deviceRegistry: import("./site/devices.js").DeviceRegistry | undefined;
/** Le mur (site/mur-branchement.ts) : la voix d'Assist y publie ses réponses, clé présente. */
let mur: import("./site/mur-branchement.js").BranchementMur | undefined;
// B2 (travail, pages, musique : site/b2-branchement.ts), branché avec le site.
let b2: import("./site/b2-branchement.js").B2 | undefined;
let b2LireEtat: import("./site/mur-types.js").LireEtat | undefined;
// Igor and the phone (site/phone-bridge.ts), set below with the devices' messages: the AI's phone tools use it.
export let phoneBridge: import("./site/phone-bridge.js").PhoneBridge | undefined;
/** Le PC, appareil d'Igor (site/app-bureau.ts) : retrouver le téléphone, l'état du bureau, la concentration. */
let bureau: import("./site/app-bureau.js").Bureau | undefined;
/** L'appel entrant dans la maison (site/appel/), branché avec le mur ; la voix de la maison le consulte. */
let appelMaison: import("./site/appel/appel.js").AppelMaison | undefined;
const toDevices = (title: string, message: string): void => {
  try {
    deviceMessages?.notifyRoles(title, message);
  } catch {
    console.warn("[devices] a notification could not be given to the devices");
  }
};

// Reminders, scheduled tasks and the morning briefing, in the house's time zone.
let houseTimeZone: string | undefined;
const scheduler = new Scheduler({
  llm,
  conversations,
  notify: (title, message) => ha.notify(config.notifyService, title, message),
  toDevices,
  timeZone: async () => {
    // Le réglage « Fuseau de la maison » (famille Agenda) d'abord, lu à chaud.
    const choisi = reglages?.valeur("fuseau");
    if (typeof choisi === "string" && choisi.trim()) return choisi.trim();
    if (!houseTimeZone) {
      houseTimeZone = await ha
        .getConfig()
        .then((c) => c.time_zone)
        .catch(() => undefined);
    }
    return houseTimeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
  },
  readState: async (entityId) => (await ha.getState(entityId)).state,
  storePath: dataDir ? path.join(dataDir, "scheduled-tasks.json") : undefined,
});
setScheduler(scheduler);
scheduler.start();
scheduler
  .configureBriefing({ userId: config.briefingUserId, time: config.dailyBriefingTime, prompt: config.dailyBriefingPrompt })
  .catch((err) => console.warn("[scheduler] briefing not configured:", err instanceof Error ? err.message : err));

// read_config_file reads Home Assistant's YAML here (the add-on's /config).
setConfigDir(config.haConfigDir);
// How far Igor may change the configuration (CONFIG_EDITS).
setConfigEdits(config.configEdits);
console.log(`  Configuration changes: ${config.configEdits}`);

// The house watch: plain checks every few minutes, the cheap model only when
// something new is flagged, notifications on the reminders' channel.
let houseLanguage: string | undefined;
const houseWatch = new HouseWatch(
  {
    readStates: (all) => ha.getStatesForWatch(all),
    readTraces: () => ha.getAutomationTraces(),
    presenceKey,
    context: async (states) =>
      houseContext(
        states,
        async (entityId) => {
          const res = await ha.callService("weather", "get_forecasts", entityId, { type: "daily" });
          return Array.isArray(res) ? undefined : res.service_response;
        },
        await presenceKey()
      ),
    judge: createOneShot(config, "watch"),
    notify: (title, message) => {
      toDevices(title, message);
      return ha.notify(config.notifyService, title, message);
    },
    conversations,
    userId: config.briefingUserId,
    timeZone: () => scheduler.timeZone(),
    language: async () => {
      if (!houseLanguage) houseLanguage = await ha.getConfig().then((c) => c.language).catch(() => undefined);
      return houseLanguage ?? "fr";
    },
    storePath: dataDir ? path.join(dataDir, "house-watch.json") : undefined,
  },
  {
    mode: config.houseWatch,
    quietHours: config.watchQuietHours,
    maxPerDay: config.watchMaxPerDay,
    livelyTime: config.watchLivelyTime,
    intervalMinutes: 5,
    include: config.watchEntities,
    exclude: config.watchExclude,
    plain: leanMode(),
  }
);
houseWatch.start();

// The wall's sentence at rest, written by the cheap model every few minutes
// (jobs/standby-phrase.ts). Off unless asked for, and in one Igor only.
const phraseMinutes = Number(process.env.STANDBY_PHRASE_MINUTES ?? 0);
if (phraseMinutes > 0) {
  const phraseEntity = (process.env.STANDBY_PHRASE_ENTITY ?? "").trim() || "sensor.igor_phrase";
  new StandbyPhrase({
    readStates: () => ha.getStatesForWatch(false),
    context: async (states) =>
      houseContext(
        states,
        async (entityId) => {
          const res = await ha.callService("weather", "get_forecasts", entityId, { type: "daily" });
          return Array.isArray(res) ? undefined : res.service_response;
        },
        await presenceKey()
      ),
    judge: createOneShot(config, "phrase"),
    publish: (text) => ha.setState(phraseEntity, text, { friendly_name: "Igor phrase", icon: "mdi:format-quote-close" }),
    when: async () => new Date().toLocaleString("fr-FR", { weekday: "long", hour: "2-digit", minute: "2-digit", timeZone: await scheduler.timeZone() }),
  }).start(phraseMinutes);
}

const diagnostics = createDiagnostics({ config, ha, memory, tts: tts ?? undefined, stt: stt ?? undefined });

// Charts and images the tools produce, next to the conversation database so a
// thread still shows them after a restart.
configureMediaStore(
  config.conversationStorage === "sqlite" ? path.join(path.dirname(config.conversationDbPath), "media") : undefined
);

const mergeMarkerPath =
  config.conversationStorage === "sqlite"
    ? path.join(path.dirname(config.conversationDbPath), MERGE_MARKER_FILENAME)
    : undefined;

// La phrase d'Igor (llm/phrase.ts) : quelques mots sur des données du web (la fiche
// d'un lieu…), un appel au modèle SANS OUTIL, sans conversation ni mémoire. Une seule
// instance et un seul quota pour les trois portes : Home Assistant (/api/phrase),
// le navigateur (/site/api/igor/phrase) et les appareils (/site/app/igor/phrase).
const { createPhrase, PhraseQuota } = await import("./llm/phrase.js");
const phraseSay = createPhrase(createOneShot(config, "phrase-web"));
const phraseQuota = new PhraseQuota();
app.use("/api", (await import("./api/phrase-route.js")).createPhraseRouter(phraseSay, phraseQuota));
// « C'est quoi cette chanson ? » (musique/) : une seule instance, ses quotas et sa demande en vol,
// pour les deux portes, Home Assistant (/api/musique) et les appareils (/site/app/igor/musique).
// Les clés d'ACRCloud sont relues dans process.env à chaque appel (réglages à chaud).
// Une musique trouvée est rangée dans les musiques reconnues de la personne (coeur.rangerReconnue, appelé
// seulement pendant une demande, donc après la création du cœur plus bas) ; EAR chez le propriétaire.
const musique = new (await import("./musique/service.js")).Musique({ ranger: (personne, morceau, appareil) => coeur.rangerReconnue(personne, morceau, appareil) });
app.use("/api", (await import("./api/musique-route.js")).createMusiqueRouter(musique, undefined, { proprietaire: () => coeur.proprietaire() }));

// The replies being written, shared by the panel's routes and the threads (site/fils.ts).
const running = new RunningTurns();
const generateTitle = createTitleGenerator(config);
// Le titre des notes sans titre choisi : en ligne pour une note ouverte, le modèle local pour une note « local ».
const titreNotes = { enLigne: creerTitreNoteEnLigne(config), local: creerTitreNoteLocal(config) };
const models = createModelLister(config, config.openaiApiKey);
// Le cœur (coeur.ts) : réglages, porte de Home Assistant, fils, mémoire, rappels, coûts.
const coeur = new Coeur({
  reglages, haLink, dataDir, llm, memory, conversations, workspace, running, generateTitle, titreNotes, models, scheduler,
  prompts: { commune: config.customPrompt, fil: config.customPromptThread, code: config.customPromptCode },
});
// L'agenda : la synchronisation avec Nextcloud, quand elle est réglée (Réglages d'Igor › Agenda).
coeur.demarrerAgenda();
// L7 : commander le mur d'ailleurs (site/mur/commande-distante.ts) : qui est le propriétaire, et la clé de présence.
(await import("./site/mur/commande-distante.js")).brancherCoteProprietaire({ proprietaire: () => coeur.proprietaire(), presenceCle: presenceKey });

// Mount API routes
app.use("/api", createRouter(llm, memory, "shodh", version, config.customPrompt, conversations, stt ?? undefined, tts ?? undefined, config.ttsLanguage, mergeMarkerPath, {
  voice: config.customPromptVoice,
  thread: config.customPromptThread,
  code: config.customPromptCode,
  assistMode: config.assistMode,
}, {
  generateTitle,
  workspace,
  scheduler,
  diagnostics,
  models,
  mur: (question: string, reponse: string, composition?: Composition) => mur?.voix(question, reponse, composition),
  // Les pièces et les passages de la voix (site/mur/pieces-voix.ts) : un modèle local réglé garde la voix sur son chemin d'avant.
  ...extrasVoix(config, () => mur),
  voix: (etape: "debut" | "fin", reponse?: string) => b2?.voix(etape, reponse),
  appelVoix: (question: string) => appelMaison?.entendre(question),
  // La clé de la maison retirée de son socle : Assist et l'oreille ne répondent plus (site/key-gate.ts).
  // Sans site (pas de lecteur d'états), il n'y a pas de clé : rien n'est verrouillé.
  cleRetiree: () => b2LireEtat !== undefined && etatCle(b2LireEtat) !== "on",
  running,
  attachments,
}));

// The built-in thread panel: plain static files next to the compiled server
// (the add-on image copies them in). Optional on purpose — when the
// directory is absent, e.g. a server built from dist alone, the root
// endpoint below stays the JSON descriptor it always was. In the add-on,
// Home Assistant ingress proxies this page behind the HA login, which is
// the whole authentication story for the panel; the raw port stays
// unexposed.
const publicDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "public"
);
// The site (the shop window behind the portal): its gateway to Home
// Assistant, there only when a roles file and the proxy's address are set.
// Its pages are plain files under public/site/, served below.
const siteRolesFile = (process.env.SITE_ROLES_FILE ?? "").trim();
const siteProxies = (process.env.SITE_TRUSTED_PROXIES ?? "").split(",").map((a) => a.trim()).filter(Boolean);
if (siteRolesFile && siteProxies.length) {
  try {
    const { readFileSync } = await import("node:fs");
    const { parseRoles } = await import("./site/roles.js");
    const { createSiteRouter } = await import("./site/router.js");
    const { createHaGate } = await import("./site/ha-gate.js");
    const roles = parseRoles(JSON.parse(readFileSync(siteRolesFile, "utf8")));
    const siteToken = (process.env.SITE_HA_TOKEN ?? "").trim() || config.haToken;
    // The dashboards (Home Assistant's own files) and the cards that draw them.
    const { loadDashboards, mdiIcon, themeCss } = await import("./site/dashboards.js");
    const dashboardsDir = (process.env.SITE_DASHBOARDS_DIR ?? "").trim();
    const { liveDashboards } = await import("./site/dashboards.js");
    const { createHaAsk } = await import("./site/ha-ws.js");
    const dashboardFiles = dashboardsDir && existsSync(dashboardsDir) ? loadDashboards(dashboardsDir) : new Map();
    const siteAsk = createHaAsk(config.haUrl, siteToken);
    // Igor on the site: the same engine as Assist, a conversation per visitor.
    const sceneJudge = createOneShot(config, "scene");
    const siteIgor = {
      ask: async (user: string, text: string, droits?: { son?: boolean; pieces?: import("./pieces/demande.js").DemandePieces }) => {
        const son = droits?.son === true || user === coeur.proprietaire();
        const r = await llm.chat({ message: text, userId: user, conversationId: `site-${user}`, isVoice: true, language: "fr", ...(son ? { son: true } : {}), ...(droits?.pieces ? { pieces: droits.pieces } : {}) });
        coeur.compterTour("site", user, r.usage);
        return { answer: r.response, actions: r.actions, ...(r.composition ? { composition: r.composition } : {}), ...(r.modele ? { modele: r.modele } : {}), ...(r.repli ? { repli: true } : {}), ...(r.aiguille ? { aiguille: true } : {}), ...(r.usage?.model ? { nomModele: r.usage.model } : {}) };
      },
      ...(sceneJudge ? { judge: (system: string, question: string) => sceneJudge(system, question, 120) } : {}),
      ...(stt ? { transcribe: (audio: Buffer, mime: string) => stt.transcribe(audio, mime, mime.includes("wav") ? "audio.wav" : mime.includes("mp4") ? "audio.mp4" : "audio.webm", "fr") } : {}),
      ...(tts ? { speak: (text: string) => tts.synthesize(text, "fr") } : {}),
    };
    // Sans les boutons « ↗ » vers les pages de Home Assistant (site/ha-pages-filter.ts) : le site et l'application n'y mènent pas.
    const { filterHaPages } = await import("./site/ha-pages-filter.js");
    // Les dispositions sont tenues par Igor (site/dispositions.ts) : reprises de Home Assistant une fois, puis plus jamais lues là-bas.
    const tableauxHa = liveDashboards(siteAsk, dashboardFiles);
    const dispositions = dataDir
      ? new (await import("./site/dispositions.js")).Dispositions({ fichier: path.join(dataDir, "dispositions.json"), ask: siteAsk, avant: tableauxHa, secours: dashboardFiles, log: (l) => console.log(l) })
      : undefined;
    const dashboards = filterHaPages(dispositions?.lire ?? tableauxHa);
    const themeFile = (process.env.SITE_THEME_FILE ?? "").trim() || "/opt/igor-themes/igor-journal.yaml";
    let siteTheme: (name?: string, dashboard?: string) => string = () => "";
    try {
      if (existsSync(themeFile)) {
        const themed = themeCss(themeFile, (process.env.SITE_THEME ?? "").trim() || "Igor Sobre");
        // The car's head unit keeps its own dress until its cards follow the
        // new one: its two screen sizes are tight, nothing may spill.
        const keep = (process.env.SITE_THEME_KEEP ?? "igor-voiture").split(",").map((d) => d.trim());
        siteTheme = (name, dashboard) => themed(name ?? (dashboard && keep.includes(dashboard) ? "Igor Journal" : undefined));
      }
    } catch (err) {
      console.error("Site: theme not read —", err instanceof Error ? err.message : err);
    }
    // Paired devices (a phone, a head unit): the owner's page on the people's side, and their own door below.
    const { DeviceRegistry } = await import("./site/devices.js");
    const devices = dataDir ? new DeviceRegistry({ file: path.join(dataDir, "devices.json"), isDeviceRole: (name) => roles.some((r) => r.device && r.name === name) }) : undefined;
    deviceRegistry = devices;
    // What the devices are sent (notifications, orders, positions) and report, kept next to them;
    // Igor's API sends it (behind API_TOKEN, mounted after the auth above).
    if (devices && dataDir) {
      const { DeviceMessages } = await import("./site/device-messages.js");
      const { createDevicesApiRouter } = await import("./api/devices-api.js");
      deviceMessages = new DeviceMessages({ roles, devices, file: path.join(dataDir, "device-messages.json") });
      // The phone's triggers become binary_sensor.igor_telephone_<nom> in Home Assistant: not waited for, never failing the phone.
      const { PhoneBridge } = await import("./site/phone-bridge.js");
      const { publishPhoneTrigger } = await import("./site/phone-presence.js");
      phoneBridge = new PhoneBridge({
        roles, devices, messages: deviceMessages,
        onTrigger: (_device, nom, actif) => void publishPhoneTrigger(ha, nom, actif).catch(() => console.warn(`[phone] trigger ${nom} not written in Home Assistant`)),
      });
      // Igor's phone_* tools reach the phone through the same bridge (llm/phone-tools.ts).
      (await import("./llm/phone-tools.js")).setPhoneAccess(phoneBridge);
      // Le PC (rôle `bureau`) : ses routes sur les deux portes, et les outils pc_etat / pc_verrouiller du propriétaire.
      const leBureau = new (await import("./site/app-bureau.js")).Bureau({ roles, devices, messages: deviceMessages, phone: phoneBridge, file: path.join(dataDir, "bureau.json") });
      leBureau.demarrer();
      bureau = leBureau;
      (await import("./llm/pc-outils.js")).setPcAccess({ aUnPc: (p) => leBureau.aUnPc(p), etats: (p) => leBureau.etatsDe(p), verrouiller: (p) => leBureau.verrouiller(p) });
      app.use("/api/devices", createDevicesApiRouter({ messages: deviceMessages }));
    }
    // The editor saves in Igor's own file (site/dispositions.ts); the writing account only reads the registry below.
    const writeToken = (process.env.SITE_HA_WRITE_TOKEN ?? "").trim();
    const { DashboardWriter } = await import("./site/dashboard-writer.js");
    const siteEditor = {
      read: async (name: string) => (dispositions ? dispositions.une(name) : undefined),
      writer: dispositions ? new DashboardWriter({ ask: dispositions.ecrire, dir: path.join(dataDir!, "tableaux-versions") }) : undefined,
      refresh: () => dashboards.invalidate(),
      inbox: new (await import("./site/inbox.js")).Inbox({ file: dataDir ? path.join(dataDir, "inbox.json") : undefined }),
      // The tray needs the registry (category, hidden): read with the writing account, an administrator; the
      // states give the names and the classes of sensors.
      registry: writeToken
        ? async () => {
            const [entries] = (await createHaAsk(config.haUrl, writeToken)([{ type: "config/entity_registry/list" }])) as [{ entity_id: string; name?: string | null; original_name?: string | null; entity_category?: string | null; hidden_by?: string | null; disabled_by?: string | null }[] | undefined];
            if (!Array.isArray(entries)) throw new Error("registry not read");
            const states = new Map((await siteHa.states()).map((st) => [st.entity_id, st]));
            return entries
              .filter((e) => !e.disabled_by)
              .map((e) => {
                const st = states.get(e.entity_id);
                const friendly = st?.attributes?.friendly_name;
                const cls = st?.attributes?.device_class;
                return {
                  entity_id: e.entity_id, entity_category: e.entity_category ?? null, hidden: !!e.hidden_by,
                  name: e.name ?? (typeof friendly === "string" ? friendly : e.original_name ?? null),
                  device_class: typeof cls === "string" ? cls : null,
                };
              });
          }
        : undefined,
    };
    console.log(dispositions ? "Site: the editor of dashboards is on" : "Site: the editor of dashboards is off (no data directory)");
    const siteHa = createHaGate(config.haUrl, siteToken);
    // The map (igor-geo): the site is its one door, for the browser here and for the devices below.
    // Without its address and secret, both doors answer « carte indisponible ».
    const { GeoRelay, createGeoSiteRouter, geoConfigFromEnv } = await import("./site/geo-relay.js");
    const geoSetup = geoConfigFromEnv(process.env);
    const geoRelay = new GeoRelay(geoSetup.config, { publicHost: (process.env.SITE_PUBLIC_HOST ?? "").trim().toLowerCase() || undefined });
    // L'adresse de la maison pour les deux modèles : le réglage, sinon la rue et la ville de l'épingle (llm/maison-adresse.ts).
    // Les outils `trajet` et `horaires` (sources/deplacements.ts) : depuis la maison, par igor-geo.
    (await import("./sources/deplacements.js")).brancherDeplacements({ geo: geoRelay, etats: () => siteHa.states() as never });
    (await import("./llm/maison-adresse.js")).brancherAdresseMaison({ geo: geoRelay, etats: () => siteHa.states() as never, log: (l) => console.log(l) });
    // Le morceau 7 (voiture, mises à jour, lieu touché) : chaque lot prépare ses dépendances lui-même,
    // dans son propre fichier, à partir de ce que le site a déjà (site/contexte.ts).
    const siteEvents = (await import("./site/ha-events.js")).createHaEvents(config.haUrl, siteToken);
    const contexte: import("./site/contexte.js").SiteContexte = {
      env: process.env, haUrl: config.haUrl, roles, ha: siteHa, ask: siteAsk, events: siteEvents, messages: deviceMessages, devices, geo: geoRelay,
      memory, oneShot: (label) => createOneShot(config, label), phraseQuota, dataDir, timeZone: () => scheduler.timeZone(), log: (line) => console.log(line),
    };
    const voiture = (await import("./site/app-voiture.js")).voitureDeps(contexte);
    const maj = (await import("./site/app-maj.js")).majDeps(contexte);
    const { createPhraseLieu, lieuDeps } = await import("./llm/phrase-lieu.js");
    const lieu = createPhraseLieu(lieuDeps(contexte));
    // La montre (lot G d'Igor Connect) : le carnet de santé et de sport de chaque personne, sous
    // <données du site>/sante/ ; lu par les deux portes et par les outils d'Igor (llm/sante-outils.ts).
    const montre = (await import("./site/app-montre.js")).montreDeps(contexte);
    (await import("./llm/sante-outils.js")).setSanteAccess(montre ? { carnets: montre.carnets, fuseau: montre.fuseau } : undefined);
    // Igor sur la route : une seule instance pour les notifications du téléphone et les rappels (site/igor-autoradio.ts).
    const igorAutoradio = deviceMessages && devices
      ? new (await import("./site/igor-autoradio.js")).IgorAutoradio({ roles, devices, messages: deviceMessages })
      : undefined;
    // Les rappels et l'alerte des coûts ont besoin des appareils ; puis les routes du cœur sur les deux portes.
    coeur.brancherSite({
      roles, devices, messages: deviceMessages, autoradio: igorAutoradio, ha: siteHa,
      repli: (titre, texte) => ha.notify(config.notifyService, titre, texte),
      ttsEntite: (process.env.IGOR_TTS_ENTITY ?? "").trim() || undefined,
      // La météo et le widget vivant : igor-geo, les changements d'état, les entités exposées à Assist, le modèle rapide.
      geo: geoRelay, events: siteEvents, haExpose: new HomeAssistantClient(config, exposure), oneShot: createOneShot(config, "moments"),
    });
    // « Redémarrer » des Réglages d'Igor : un arrêt propre ; le conteneur est relancé (restart unless-stopped).
    const arreter = () => void process.kill(process.pid, "SIGTERM");
    b2 = (await import("./site/b2-branchement.js")).brancherB2({
      ha: siteHa, readState: (id) => b2LireEtat?.(id), devices, roles, messages: deviceMessages, dataDir, oneShot: createOneShot(config, "toile"),
      // Music Assistant trouvé dans Home Assistant quand `musique_entree` est vide (musique/entree-auto.ts).
      demanderHa: async (commande) => (await siteAsk([commande]))[0],
      notes: coeur.notes, agenda: coeur.agenda, reconnues: coeur.reconnues, proprietaire: () => coeur.proprietaire(), fuseau: () => coeur.fuseau(),
      log: (line) => console.log(line),
    });
    app.use("/site/api", createSiteRouter({ coeur: (router) => { coeur.monter(router, "site", { ha: siteHa, arreter }); b2?.monterSite(router); }, roles, trustedProxies: siteProxies, ha: siteHa, editor: siteEditor, dashboards, icon: mdiIcon, themeCss: siteTheme, ask: siteAsk, igor: siteIgor, devices, messages: deviceMessages, ...(bureau ? { bureau } : {}), geo: geoRelay, reglagesMur: { memoire: () => mur?.memoire, proprietaire: () => coeur.proprietaire(), compteur: () => mur?.compteur() }, ...(phraseSay ? { phrase: { say: phraseSay, quota: phraseQuota } } : {}), ...(lieu ? { lieu } : {}), ...(montre ? { montre } : {}) }));
    app.use("/site/geo", createGeoSiteRouter({ roles, trustedProxies: siteProxies, relay: geoRelay }));
    console.log(geoSetup.config ? `Site: the map goes to igor-geo at ${geoSetup.config.url}` : `Site: the map is off (${geoSetup.problem})`);
    // The applications' own door: there only when the site's public name is set, since devices sign it.
    // It is the one path the reverse proxy lets through without the portal (site/app-router.ts).
    const sitePublicHost = (process.env.SITE_PUBLIC_HOST ?? "").trim().toLowerCase();
    if (devices && /^[a-z0-9.-]{3,253}$/.test(sitePublicHost)) {
      const { createAppRouter } = await import("./site/app-router.js");
      const { memoirePlan } = await import("./site/mur/plan.js");
      // What no device turn touches. A list half understood protects nothing: then no device talks to Igor.
      const { parseProtected } = await import("./llm/device-turn.js");
      const { deviceAskRequest, tourDuRole } = await import("./llm/device-ask.js");
      const guarded = parseProtected(process.env.DEVICE_PROTECTED_ENTITIES);
      if (guarded.rejected.length) console.error(`Site: DEVICE_PROTECTED_ENTITIES has entries that are not entity ids (${guarded.rejected.join(" | ")}): devices cannot talk to Igor until it is repaired`);
      else console.log(`Site: no device turn touches ${[...guarded.entities].join(", ") || "(nothing listed in DEVICE_PROTECTED_ENTITIES)"}`);
      const askFromDevice = guarded.rejected.length ? undefined : async (owner: string, deviceId: string, reach: import("./llm/device-turn.js").DeviceReach | undefined, text: string, images?: string[], spoken?: boolean, sante?: boolean, son?: boolean, pieces?: import("./pieces/demande.js").DemandePieces, auFil?: (texte: string) => void, extra?: import("./site/app-router.js").TourMaison) => {
        // La consigne de l'utilisateur, selon le style du tour (dit : commune + voix ; écrit : commune + fils).
        // L7 : la voix du téléphone personnel connaît ce qui vient d'être dit à la maison (llm/contexte-oral.ts).
        const roleDuTour = roles.find((x) => x.device && x.name === devices.list().find((d) => d.id === deviceId)?.role);
        // Ce que le rôle donne au tour (llm/device-ask.ts `tourDuRole`) : les outils de la voiture (un autoradio, ou l'appareil
        // personnel de la personne ; ils passent par son téléphone, llm/voiture-outils.ts), la porte, le nom des coûts.
        const duRole = tourDuRole(roleDuTour);
        const oral = spoken && sante ? await (await import("./llm/contexte-oral.js")).contexteOral(conversations, owner).catch(() => undefined) : undefined;
        const r = await llm.chat(deviceAskRequest({
          owner, deviceId, text, reach, images, spoken, sante, son, pieces, ...duRole.demande,
          // Le délai, et l'arrêt (Stop au mur, un mot d'arrêt : site/maison/arret.ts).
          signal: extra?.signal ? AbortSignal.any([AbortSignal.timeout(90_000), extra.signal]) : AbortSignal.timeout(90_000), ...(oral && !extra?.invite && !extra?.commune ? { contexteOral: oral } : {}),
          ...(extra?.invite ? { invite: true, ...(extra.conversationId ? { conversationId: extra.conversationId } : {}) } : {}),
          ...(extra?.commune ? { commune: true } : {}),
          // C7 : la porte du tour, pour l'origine des faits (memory/origine.ts).
          prompts: { commune: config.customPrompt, voix: config.customPromptVoice, fil: config.customPromptThread },
        }), auFil ? { onChunk: auFil } : undefined);
        coeur.compterTour(duRole.couts, owner, r.usage);
        return { answer: r.response, actions: r.actions, ...(r.composition ? { composition: r.composition } : {}), ...(r.modele ? { modele: r.modele } : {}), ...(r.repli ? { repli: true } : {}), ...(r.aiguille ? { aiguille: true } : {}) };
      };
      // Le mur (plan du 12 décembre 2026, site/mur-branchement.ts) : sa porte avant celle des applications.
      const { creerLecteurEtats } = await import("./site/etats-lecteur.js");
      const etats = creerLecteurEtats({ states: () => siteHa.states(), events: siteEvents });
      b2LireEtat = etats.lire;
      // L'appel entrant (site/appel/) : pause de ce qui joue, annonce, réponse à la voix, Igor muet pendant l'appel.
      if (phoneBridge) {
        const { clientDepuisEnv } = await import("./son/client.js");
        appelMaison = (await import("./site/appel/branchement.js")).brancherAppel({
          pont: phoneBridge, proprietaire: () => coeur.proprietaire(), readState: etats.lire, ha: siteHa,
          lecteur: () => { const v = coeur.getSetting("maison_voix"); return typeof v === "string" && v ? v : undefined; },
          tts: () => (process.env.IGOR_TTS_ENTITY ?? "").trim() || undefined,
          musique: () => b2?.musique, son: () => clientDepuisEnv(), log: (line) => console.log(line),
        });
      }
      const { brancherMur } = await import("./site/mur-branchement.js");
      const { monterMaisonApp } = await import("./site/maison/routes-app.js");
      // Le registre de Home Assistant pour l'écran Maison du mur (entités cachées, appareils) : lu en arrière-plan.
      const { RegistreMur } = await import("./site/mur/registre.js");
      const registreMur = new RegistreMur(async (commande) => (await siteAsk([commande]))[0]);
      const { siteApiRoutes } = await import("./site/router.js");
      const { deviceReach } = await import("./site/app-router.js");
      const { entitiesShown } = await import("./site/shown.js");
      const murCardsDir = (process.env.SITE_CARDS_DIR ?? "").trim() || "/opt/nives/frontend";
      // Les mises à jour au mur (croquis 136, site/mur/maj-mur.ts) et la fenêtre web fermée à la clé retirée (site/mur/page-cle.ts).
      const { JournalNotifications } = await import("./site/mur/notifications.js");
      const journalMur = new JournalNotifications();
      const { createMajMur, ANNONCE_TOUTES_LES_MS } = await import("./site/mur/maj-mur.js");
      const majMur = createMajMur({
        ...(maj ? { maison: maj.maison, ...(maj.igor ? { igor: maj.igor } : {}) } : {}),
        conteneurs: (await import("./site/maj-conteneurs.js")).createMajConteneurs({ log: (line) => console.log(line) }),
        devices, roles, readState: etats.lire, journal: journalMur, log: (line) => console.log(line),
      });
      setInterval(() => { void majMur.annoncer().catch(() => undefined); }, ANNONCE_TOUTES_LES_MS).unref();
      if (b2) {
        const murs = () => devices.list().filter((d) => d.state === "active" && roles.some((r) => r.name === d.role && (r as { wall?: boolean }).wall === true)).map((d) => d.id);
        const b2Fixe = b2;
        (await import("./site/mur/page-cle.js")).surveillerCle({ readState: etats.lire, murs, fermer: (id) => b2Fixe.fermerPage(id), oublier: (id) => { b2Fixe.pagesOuvertes.oublier(id); }, log: (line) => console.log(line) });
      }
      mur = brancherMur({
        journalNotifications: journalMur, routeursMur: [majMur.router],
        app, roles, devices, messages: deviceMessages, ...(phoneBridge ? { telephone: phoneBridge } : {}), readState: etats.lire,
        appel: { pourMur: (id: string) => appelMaison?.pourMur(id) ?? { attend: false, muet: false } }, host: sitePublicHost, trustedProxies: siteProxies,
        // Sans Igor, phrase, lieu, montre, éditeur ni cœur : le mur ne parle à Igor que par sa toile.
        siteApi: siteApiRoutes({ roles, trustedProxies: siteProxies, ha: siteHa, dashboards, icon: mdiIcon, themeCss: siteTheme, ask: siteAsk, devices }, "/site/app/mur/api"),
        // « Tout ce qu'a le téléphone » (L4) : clé présente, l'API du site pour le PROPRIÉTAIRE du mur, sous
        // /site/app/mur/api/moi (liste fermée et clé revérifiée dans site/mur/onglets.ts), et ses pages.
        proprietaire: () => coeur.proprietaire(),
        moi: siteApiRoutes({
          roles, trustedProxies: siteProxies, ha: siteHa, dashboards, icon: mdiIcon, themeCss: siteTheme, ask: siteAsk, igor: siteIgor, devices, messages: deviceMessages, geo: geoRelay,
          coeur: (router) => coeur.monter(router, "site", { ha: siteHa, arreter }),
          reglagesMur: { memoire: () => mur?.memoire, proprietaire: () => coeur.proprietaire(), compteur: () => mur?.compteur() },
          ...(montre ? { montre } : {}),
        }, "/site/app/mur/api/moi"),
        // Le son de la maison (son/routes.ts) : clé ouverte, pour un rôle `wall` qui a `son`.
        son: coeur.routeurSonDuMur(),
        // Les boutons ⚡ des pièces (pieces/agir-routes.ts), avant le verrou : la clé est revérifiée à chaque toucher.
        pieces: coeur.routeurPiecesDuMur({ ha: siteHa, readState: etats.lire, reachOf: async (role) => deviceReach(role, role.views ? await dashboards().then((d) => entitiesShown(d, role)).catch(() => undefined) : undefined, guarded.entities) }),
        publicDir, cardsFile: path.join(murCardsDir, "igor-wall.js"), dataDir, dashboards,
        oneShot: createOneShot(config, "toile"),
        ...(askFromDevice ? { askFromDevice: (owner: string, deviceId: string, reach: import("./llm/device-turn.js").DeviceReach | undefined, text: string, son?: boolean, pieces?: import("./pieces/demande.js").DemandePieces, extra?: { signal?: AbortSignal; invite?: boolean; conversationId?: string }) => askFromDevice(owner, deviceId, reach, text, undefined, undefined, undefined, son, pieces, undefined, extra) } : {}),
        reachOf: async (role) => deviceReach(role, role.views ? await dashboards().then((d) => entitiesShown(d, role)).catch(() => undefined) : undefined, guarded.entities),
        ...(b2 ? { b2 } : {}),
        // L'écran Homelab du mur : les lectures du réseau et les registres (site/mur/homelab.ts).
        homelab: { ha: siteHa, ask: siteAsk },
        log: (line) => console.log(line),
        // La maison qui écoute (site/maison/) : réglages du locuteur, fuseau, prénom montré au mur.
        maisonEcoute: { reglage: (cle: string) => coeur.getSetting(cle), fuseau: () => coeur.fuseau(), nomProprietaire: () => prenomAffiche(coeur.proprietaire()) },
        // Écrans du mur (B1, site/mur/) : états, pièces de Home Assistant, agenda du propriétaire du mur, igor-geo.
        ecrans: {
          etats: () => siteHa.states(),
          pieces: () => topology.getRooms().map((r) => ({ nom: r.name, entites: r.entities.map((e) => e.id) })),
          registre: () => registreMur.courant(),
          agenda: (personne, de, a) => {
            const couleurs = new Map(coeur.agenda.calendriers(personne).map((c) => [c.id, c.couleur]));
            return coeur.agenda.occurrences(personne, de, a).map((o) => ({ titre: o.titre, debut: o.debut, fin: o.fin, journee: o.journee, couleur: couleurs.get(o.calendrier) }));
          },
          fuseau: () => coeur.fuseau(),
          geo: geoRelay,
          phrase: (personne) => coeur.moments?.phraseMur(personne) ?? Promise.resolve(undefined),
          ha: siteHa,
          ...(lieu ? { lieu } : {}),
          // Les favoris de la bourse, choisis sur le mur (croquis 138) : le réglage `bourse_valeurs`.
          ...(reglages ? { ecrireFavoris: async (valeurs: string[], par: string) => ecrireFavorisBourse(reglages, valeurs, par) } : {}),
        },
      });
      // L'outil `mode_discussion` (llm/discussion-outil.ts) pose ses ordres dans le même état que le mur.
      (await import("./llm/discussion-outil.js")).brancherDiscussion(mur.discussion);
      // La maison qui écoute : la minuterie (sourdine à durée, clé, sessions d'invité effacées après 20 min).
      mur.maison.demarrer(() => conversations, () => coeur.proprietaire() || undefined);
      // La mémoire commune (memory/migration-commune.ts) : une fois, copier (jamais effacer) les faits isolés et les
      // derniers échanges du téléphone et de l'autoradio du propriétaire ; rien de l'oreille.
      {
        const proprietaireMigration = coeur.proprietaire();
        if (proprietaireMigration) {
          const appareilsCommuns = devices.list().flatMap((d): Array<{ id: string; porte: "telephone" | "autoradio" }> => {
            const r = roles.find((x) => x.device && x.name === d.role);
            if (d.owner !== proprietaireMigration || !r || r.oreille === true) return [];
            return r.vehicle === true ? [{ id: d.id, porte: "autoradio" as const }] : r.phone === "tout" ? [{ id: d.id, porte: "telephone" as const }] : [];
          });
          void (await import("./memory/migration-commune.js"))
            .migrerMemoireCommune({ proprietaire: proprietaireMigration, appareils: appareilsCommuns, memory, conversations, ...(mergeMarkerPath ? { marqueur: mergeMarkerPath } : {}) })
            .catch((e) => console.warn(`[memoire-commune] migration non faite (${e instanceof Error ? e.name : "?"}) : elle sera retentée au prochain démarrage`));
        }
      }
      // L'alarme (site/maison/alarme.ts) : notification urgente au téléphone et 3 clichés de la caméra réglée, servis par
      // adresse signée éphémère AVANT la porte signée (l'image d'une notification se charge sans signature d'appareil).
      const { AlarmeMaison, PhotosSignees, clicheHa } = await import("./site/maison/alarme.js");
      const photosAlarme = dataDir ? new PhotosSignees({ dossier: path.join(dataDir, "alarme-photos"), base: `https://${sitePublicHost}` }) : undefined;
      // « Nouveaux dans la maison » : notés toutes les heures, pour que la date soit celle de l'arrivée et non de la visite.
      const appareilsVus = new (await import("./site/appareils-vus.js")).AppareilsVus({ fichier: dataDir ? path.join(dataDir, "appareils-vus.json") : undefined });
      const noterVus = () => void (async () => {
        const { peutSAjouter } = await import("./site/disposition-ecran.js");
        const pieces = (await mur?.piecesMaison(() => true)) ?? [];
        appareilsVus.noter(pieces.flatMap((p) => p.appareils.map((a) => a.entite)).filter((id) => peutSAjouter(id, false) && !guarded.entities.has(id)));
      })().catch(() => undefined);
      setTimeout(noterVus, 120_000).unref();
      setInterval(noterVus, 3_600_000).unref();
      const alarmeMaison = photosAlarme
        ? new AlarmeMaison({
            reglage: (cle) => coeur.getSetting(cle), readState: etats.lire, cliche: clicheHa(config.haUrl, siteToken), photos: photosAlarme, fuseau: () => coeur.fuseau(),
            notifier: (type, titre, texte, extra) => { const p = coeur.proprietaire(); if (p) deviceMessages?.notifierMaison(p, type, titre, texte, extra); },
            log: (line) => console.log(line),
          })
        : undefined;
      alarmeMaison?.demarrer();
      if (photosAlarme) app.use("/site/app/alarme-photo", (await import("./site/maison/routes-photos.js")).createPhotosAlarmeRouter(photosAlarme));
      app.use("/site/app", createAppRouter({
        readState: etats.lire,
        conversations,
        ...(bureau ? { bureau } : {}),
        plan: memoirePlan(dataDir),
        proprietaire: () => coeur.proprietaire(),
        placables: async (lisible) => (await mur?.placables(lisible)) ?? [],
        persoMaison: () => mur?.perso() ?? {},
        piecesMaison: async (lisible) => (await mur?.piecesMaison(lisible)) ?? [],
        appareilsVus,
        machines: () => mur?.machines,
        homelab: { dataDir, cleLien: () => haLink.cleDeSignature(), aide: createOneShot(config, "homelab-aide", { principal: true, discret: true }) },
        coeur: (router, bodyOf, lecteurs, reachOf) => { coeur.monter(router, "app", { ha: siteHa, arreter, bodyOf, lecteurs, reachOf }); b2?.monterApp(router); },
        securite: { reglage: (cle) => getSetting(cle), fuseau: () => coeur.fuseau() },
        ...(igorAutoradio ? { autoradio: igorAutoradio } : {}),
        roles, trustedProxies: siteProxies, devices, ha: siteHa, ask: siteAsk, host: sitePublicHost, messages: deviceMessages, phone: phoneBridge,
        dashboards, icon: mdiIcon, protectedEntities: guarded.entities, editor: siteEditor, geo: geoRelay,
        ...(phraseSay ? { phrase: { say: phraseSay, quota: phraseQuota } } : {}),
        events: siteEvents, voiture, ...(maj ? { maj } : {}), ...(lieu ? { lieu } : {}), ...(montre ? { montre } : {}),
        musique,
        ...(siteIgor.transcribe ? { transcribe: siteIgor.transcribe } : {}),
        ...(sttDirect ? { sttDirect } : {}),
        ...(siteIgor.speak ? { speak: siteIgor.speak } : {}),
        ...(sceneJudge ? { judge: (system: string, question: string) => sceneJudge(system, question, 120) } : {}),
        ...(guarded.rejected.length ? {} : {
          // A thread of its own (its words never enter the owner's other conversations). An administrator's
          // turn is unbounded, like the owner's on the site; any other device's turn reaches only what the
          // device itself may (llm/device-turn.ts), and writes no memory.
          askFromDevice: askFromDevice!,
          // L'oreille d'Igor : son tour s'affiche au mur comme une demande écrite (site/mur/ecoute.ts).
          ...(mur ? { vocal: mur.vocal } : {}),
          // Le mode discussion de l'oreille (site/mur/discussion.ts) : ses rapports, et l'outil d'Igor qui y pose l'ordre.
          ...(mur ? { discussion: mur.discussion } : {}),
          // La maison qui écoute (site/maison/) : ordres à l'oreille en attente longue, routes, état, tours de l'oreille.
          ...(mur ? {
            ordresOreille: mur.maison.ordres,
            maisonEcoute: mur.maison,
            etatMaison: () => mur!.maison.etatTelephone(),
            maison: (router: import("express").Router, corps: (req: import("express").Request) => Record<string, unknown> | undefined) => monterMaisonApp(router, corps, { maison: mur!.maison, ...(alarmeMaison ? { alarme: alarmeMaison } : {}), log: (line) => console.log(line) }),
          } : {}),
        }),
        appel: { entendre: (texte: string) => appelMaison?.entendre(texte), muet: () => appelMaison?.muet() ?? false },
      }));
      console.log("Site: the applications' door is open (/site/app)");
    }
    // « Réglages d'Igor » : une page du site comme « Appareils » (public/site/reglages.html) ; ses données
    // passent par /site/api/reglages/*, qui vérifie le droit (site/settings-keys.ts).
    // Les pages du cœur (fils, mémoire, rappels, coûts) : même façon ; leurs données passent par /site/api/*.
    for (const page of ["reglages", "fils", "memoire", "rappels", "couts", "sante", "agenda", "notes", "pont", "journaux"]) {
      app.get(`/site/${page}`, (_req, res) => {
        res.setHeader("Cache-Control", "no-store");
        res.sendFile(path.join(publicDir, "site", `${page}.html`));
      });
    }
    const cardsDir = (process.env.SITE_CARDS_DIR ?? "").trim() || "/opt/nives/frontend";
    if (existsSync(cardsDir)) app.use("/site/nives_static", express.static(cardsDir, { setHeaders: (res) => res.setHeader("Cache-Control", "no-cache") }));
    // Every page of a dashboard is the same page: it reads its address.
    // Its scripts carry the version and the cards file's date in their address:
    // an update is a new address, which no cache can hide (site/page.ts).
    const { SITE_PAGE_CSP, stampPage } = await import("./site/page.js");
    const { statSync } = await import("node:fs");
    const cardsFile = path.join(cardsDir, "igor-wall.js");
    const stamp = `${version}-${existsSync(cardsFile) ? Math.round(statSync(cardsFile).mtimeMs / 1000) : 0}`;
    const sitePage = stampPage(readFileSync(path.join(publicDir, "site", "mur.html"), "utf8"), stamp);
    // La page Sport dessine les traces sur la carte (Mapbox) : la politique de la carte, comme les tableaux.
    app.get("/site/sport", (_req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Content-Security-Policy", SITE_PAGE_CSP);
      res.sendFile(path.join(publicDir, "site", "sport.html"));
    });
    app.get(/^\/site\/t\/igor-[a-z0-9-]+(\/[A-Za-z0-9_-]*)?$/, (_req, res) => {
      res.setHeader("Cache-Control", "no-store");
      // The map's own policy (Mapbox, OpenFreeMap, the free routers), in place of the panel's.
      res.setHeader("Content-Security-Policy", SITE_PAGE_CSP);
      res.type("html").send(sitePage);
    });
    console.log(`Site: ${roles.length} role(s), ${(await dashboards()).size} dashboard(s), portal headers believed from ${siteProxies.join(", ")}`);
  } catch (err) {
    // A wrong roles file must never open the door: no gateway at all.
    console.error("Site: not started —", err instanceof Error ? err.message : err);
  }
}

if (existsSync(publicDir)) {
  // The Android share menu posts here. The service worker answers it
  // (public/sw.js); this only covers the first share, before the worker is
  // installed, by opening the app instead of failing.
  app.post("/share", (_req, res) => res.redirect(303, "./"));
  // Static panel files are sent with no-store: express.static's default
  // ETag/Last-Modified caching let a browser keep serving an old index.html
  // (and its old service worker) after an add-on update, hiding new panel
  // features until a hard reload.
  app.use(express.static(publicDir, { etag: false, lastModified: false, setHeaders: (res) => res.setHeader("Cache-Control", "no-store") }));
}

// Root endpoint
app.get("/", (_req, res) => {
  res.json({
    name: "Home Mind Server",
    version,
    description: "Home Assistant AI with cognitive memory for voice integration",
    memoryBackend: "shodh",
    conversationStorage: config.conversationStorage,
    endpoints: {
      chat: "POST /api/chat",
      chatStream: "POST /api/chat/stream",
      memory: "GET /api/memory/:userId",
      health: "GET /api/health",
    },
  });
});

// Lightweight liveness probe, no auth, no dependencies: answers even when
// Shodh or Home Assistant are down, unlike /api/health.
app.get("/api/ping", (_req, res) => {
  res.json({ status: "ok", version, uptime: process.uptime(), timestamp: Date.now() });
});

// Errors that reach Express (a malformed or oversized body): a short JSON
// answer, never a stack trace.
app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) return next(err);
  const e = err as { status?: number; type?: string };
  const status = typeof e.status === "number" && e.status >= 400 && e.status < 600 ? e.status : 500;
  if (status >= 500) console.error("[http] unhandled error:", err instanceof Error ? err.message : err);
  res.status(status).json({ error: e.type === "entity.too.large" ? "Request too large" : status >= 500 ? "Internal error" : "Bad request" });
});

// Start server
app.listen(config.port, () => {
  console.log(`
┌─────────────────────────────────────────┐
│      Home Mind Server Started           │
├─────────────────────────────────────────┤
│  Port: ${config.port.toString().padEnd(33)}│
│  LLM: ${(config.llmProvider + "/" + config.llmModel).substring(0, 32).padEnd(32)}│
│  Memory: Shodh (cognitive)              │
│  Conversations: ${config.conversationStorage.padEnd(23)}│
│  HA URL: ${config.haUrl.substring(0, 30).padEnd(30)}│
│  Log Level: ${config.logLevel.padEnd(27)}│
└─────────────────────────────────────────┘

Ready to accept requests at http://localhost:${config.port}
`);
});

// Start periodic memory cleanup
const cleanupJob = new MemoryCleanupJob(memory, conversations, config.memoryCleanupIntervalHours);
cleanupJob.start();

// Watch the cloud balance (no-op in BYOK mode)
const balanceJob = new BalanceWatchJob({
  enabled: config.llmMode === "cloud" && config.llmProvider === "openai",
  apiKey: config.openaiApiKey,
  baseUrl: config.openaiBaseUrl,
  ha,
});
balanceJob.start();

// Graceful shutdown
process.on("SIGTERM", () => {
  console.log("Shutting down...");
  cleanupJob.stop();
  scheduler.stop();
  balanceJob.stop();
  conversations.close();
  memory.close();
  deviceMessages?.flush();
  deviceRegistry?.flushNoncesSync();
  process.exit(0);
});

process.on("SIGINT", () => {
  console.log("Shutting down...");
  cleanupJob.stop();
  scheduler.stop();
  balanceJob.stop();
  conversations.close();
  memory.close();
  deviceMessages?.flush();
  deviceRegistry?.flushNoncesSync();
  process.exit(0);
});