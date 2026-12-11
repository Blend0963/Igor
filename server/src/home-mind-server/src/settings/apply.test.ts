import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ReglagesStore } from "./store.js";
import { applySettingsToEnv, openAndApplySettings, settingsDir } from "./apply.js";

const SECRET = "SECRET-DU-BANC-0123456789abcdef";

describe("applySettingsToEnv : le magasin passe avant config.ts", () => {
  let dir = "";
  beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), "reglages-apply-")); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const open = (env: NodeJS.ProcessEnv) => new ReglagesStore({ dir, log: () => {}, env });

  it("pose TTS_VOICE, les prompts, la veille, les listes et les interrupteurs", () => {
    const env: NodeJS.ProcessEnv = {};
    const s = open(env);
    expect(s.modifier({
      voix: "Paul", prompt_voix: "Parle court.", prompt: "Tu es Igor.", prompt_code: "Essaie avant de dire.", veille: "on", veille_calme: "22:30-07:00", veille_max: 3,
      veille_entites: ["sensor.*_batterie", "binary_sensor.fuite_*"], plan_domaines: ["light", "switch"], sobre: false, outils_exposes: true, filtre_extraction: false,
      jetons_max: 2048, resume_heure: "7:30", journal: "debug", sandbox_port: 2222, tarifs: "{\"mistral-small\": [0.1, 0.3]}", prix_ocr: 3,
    }, "camille").ok).toBe(true);
    applySettingsToEnv(s, env);
    expect(env).toMatchObject({
      TTS_VOICE: "Paul", CUSTOM_PROMPT_VOICE: "Parle court.", CUSTOM_PROMPT: "Tu es Igor.", CUSTOM_PROMPT_CODE: "Essaie avant de dire.", HOUSE_WATCH: "on", WATCH_QUIET_HOURS: "22:30-07:00", WATCH_MAX_PER_DAY: "3",
      WATCH_ENTITIES: "sensor.*_batterie,binary_sensor.fuite_*", LAYOUT_DOMAINS: "light,switch", LEAN_MODE: "false", TOOLS_FROM_EXPOSED: "true", EXTRACTION_GATE: "off",
      MAX_OUTPUT_TOKENS: "2048", DAILY_BRIEFING_TIME: "7:30", LOG_LEVEL: "debug", VM_SSH_PORT: "2222", MODEL_PRICES: "{\"mistral-small\": [0.1, 0.3]}", OCR_PRICE_PER_1000_PAGES: "3",
    });
  });

  it("le magasin l'emporte sur igor.env ; un réglage absent laisse igor.env (l'amorçage) tel quel", () => {
    const env: NodeJS.ProcessEnv = { TTS_VOICE: "alloy", STT_PROVIDER: "mistral", HA_URL: "http://192.0.2.5:8123" };
    const s = open(env);
    s.modifier({ voix: "Marie" }, "camille");
    applySettingsToEnv(s, env);
    expect(env.TTS_VOICE).toBe("Marie");
    expect(env.STT_PROVIDER).toBe("mistral");
    expect(env.HA_URL).toBe("http://192.0.2.5:8123");
  });

  it("rejoué après une écriture : un réglage retiré rend la valeur d'igor.env (ou rien)", () => {
    const env: NodeJS.ProcessEnv = { CONTACTS_SCRIPT: "script.amorce" };
    const s = open(env);
    s.modifier({ contacts: "script.contacts", sobre: false }, "camille");
    applySettingsToEnv(s, env);
    expect(env).toMatchObject({ CONTACTS_SCRIPT: "script.contacts", LEAN_MODE: "false" });
    s.modifier({ contacts: null, sobre: null }, "camille");
    applySettingsToEnv(s, env);
    expect(env.CONTACTS_SCRIPT).toBe("script.amorce");
    expect("LEAN_MODE" in env).toBe(false);
  });

  it("les secrets sont lus de leur fichier ; la clé de la Sandbox a son chemin par défaut", () => {
    const env: NodeJS.ProcessEnv = { MISTRAL_API_KEY: "ancienne" };
    const s = open(env);
    s.ecrireSecret("mistral", SECRET, "camille");
    s.ecrireSecret("local_cle", "cle-locale-du-banc", "camille");
    applySettingsToEnv(s, env);
    expect(env.MISTRAL_API_KEY).toBe(SECRET);
    expect(env.LOCAL_LLM_KEY).toBe("cle-locale-du-banc");
    expect(env.OPENAI_API_KEY).toBeUndefined();
    expect(env.VM_SSH_KEY_PATH).toBe(path.join(dir, "secrets", "sandbox_ed25519"));
    const env2: NodeJS.ProcessEnv = { VM_SSH_KEY_PATH: "/ailleurs/cle" };
    applySettingsToEnv(open(env2), env2);
    expect(env2.VM_SSH_KEY_PATH).toBe("/ailleurs/cle");
  });

  it("la clé Mistral des appareils ne va jamais dans l'environnement, et ne demande aucun redémarrage", () => {
    const env: NodeJS.ProcessEnv = {};
    const s = open(env);
    const cle = "BANC-cle-des-appareils-0123456789";
    expect(s.ecrireSecret("mistral_appareils", cle, "camille")).toEqual({ ok: true });
    applySettingsToEnv(s, env);
    expect(Object.values(env)).not.toContain(cle);
    expect(s.redemarrageAttendu()).toBe(false);
    s.modifier({ appareils_cle_site: true }, "camille");
    expect(s.redemarrageAttendu()).toBe(false);
  });

  it("fournisseur mistral : un moteur compatible OpenAI vers l'API de Mistral, la clé Mistral à défaut de clé du modèle", () => {
    const env: NodeJS.ProcessEnv = {};
    const s = open(env);
    s.ecrireSecret("mistral", SECRET, "camille");
    s.modifier({ fournisseur: "mistral", modele: "mistral-small-latest" }, "camille");
    applySettingsToEnv(s, env);
    expect(env.LLM_PROVIDER).toBe("openai");
    expect(env.OPENAI_BASE_URL).toBe("https://api.mistral.ai/v1");
    expect(env.OPENAI_API_KEY).toBe(SECRET);
    expect(env.LLM_MODEL).toBe("mistral-small-latest");
  });

  it("garde l'amorçage pour juger un fournisseur après coup", () => {
    const env: NodeJS.ProcessEnv = { OPENAI_API_KEY: "de-igor-env" };
    const s = open(env);
    applySettingsToEnv(s, env);
    expect(s.modifier({ fournisseur: "openai" }, "camille").ok).toBe(true);
  });

  it("openAndApplySettings : un fichier illisible n'empêche jamais le démarrage", () => {
    writeFileSync(path.join(dir, "reglages.json"), "{{{");
    const env: NodeJS.ProcessEnv = { CONVERSATION_DB_PATH: path.join(dir, "conversations.db"), TTS_VOICE: "alloy" };
    const s = openAndApplySettings(env, () => {});
    expect(s).toBeDefined();
    expect(env.TTS_VOICE).toBe("alloy");
  });

  it("settingsDir : IGOR_SETTINGS_DIR, sinon le dossier de la base des conversations, sinon /data", () => {
    expect(settingsDir({ IGOR_SETTINGS_DIR: "/srv/x" })).toBe("/srv/x");
    expect(settingsDir({ CONVERSATION_DB_PATH: "/data/igor/conversations.db" })).toBe("/data/igor");
    expect(settingsDir({})).toBe("/data");
  });
});
