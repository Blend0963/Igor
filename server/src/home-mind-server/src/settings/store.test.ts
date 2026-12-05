import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ReglagesStore } from "./store.js";
import { REGLAGES, SECRETS, schemaPublic, verifierValeur } from "./schema.js";

const SECRET = "SECRET-DU-BANC-0123456789abcdef";

describe("le schéma des réglages du cœur (K2)", () => {
  it("porte toutes les clés du contrat, une seule fois, avec leur variable", () => {
    const cles = REGLAGES.map((r) => r.cle);
    expect(new Set(cles).size).toBe(cles.length);
    for (const c of [
      "proprietaire", "ha_personnes", "prompt_voix", "prompt_fil", "prompt_code", "prompt", "memoire_apprentissage", "memoire_fil", "modele_extraction", "filtre_extraction",
      "fournisseur", "modele", "modele_rapide", "modele_voix", "effort", "effort_fil", "jetons_max", "assist", "sobre", "local_url", "local_reponse", "local_entraine", "local_journal",
      "stt", "tts", "voix",
      "veille", "veille_calme", "veille_max", "veille_vivante", "veille_entites", "veille_exclues", "modifs_config", "notifier", "contacts", "outils_exposes", "plan_expose", "plan_domaines", "maison_voix",
      "resume_heure", "resume_consigne", "couts_alerte", "tarifs", "prix_ocr",
      "sandbox_hote", "sandbox_port", "sandbox_utilisateur", "sandbox_delai", "journal",
    ]) expect(cles).toContain(c);
    expect(REGLAGES.find((r) => r.cle === "voix")!.env).toBe("TTS_VOICE");
    expect(REGLAGES.find((r) => r.cle === "memoire_apprentissage")!.defaut).toBe("explicit");
    expect(SECRETS.map((s) => [s.cle, s.env])).toEqual([["mistral", "MISTRAL_API_KEY"], ["cle_modele", "OPENAI_API_KEY"], ["local_cle", "LOCAL_LLM_KEY"]]);
  });

  it("donne le schéma public sans variable d'environnement, et aucune clé Tavily", () => {
    const s = schemaPublic();
    expect(s[0]).toEqual(expect.objectContaining({ cle: expect.any(String), famille: expect.any(String), titre: expect.any(String), aide: expect.any(String), type: expect.any(String), redemarrage: expect.any(Boolean) }));
    expect(JSON.stringify(s)).not.toMatch(/tavily/i);
    expect(JSON.stringify(s)).not.toContain("\"env\"");
  });

  it("refuse les valeurs qui empêcheraient Igor de démarrer", () => {
    expect(verifierValeur("local_url", "pas une adresse").ok).toBe(false);
    expect(verifierValeur("local_url", "javascript:alert(1)").ok).toBe(false);
    expect(verifierValeur("local_url", "http://192.0.2.10:8180/v1").ok).toBe(true);
    expect(verifierValeur("resume_heure", "25h").ok).toBe(false);
    expect(verifierValeur("resume_heure", "7:30").ok).toBe(true);
    expect(verifierValeur("veille_calme", "22:00-07:00").ok).toBe(true);
    expect(verifierValeur("veille_max", 0).ok).toBe(false);
    expect(verifierValeur("jetons_max", 100).ok).toBe(false);
    expect(verifierValeur("effort", "énorme").ok).toBe(false);
    expect(verifierValeur("sobre", "oui").ok).toBe(false);
    expect(verifierValeur("tarifs", "{pas du json").ok).toBe(false);
    expect(verifierValeur("tarifs", "{\"mistral-small\": [0.1, 0.3]}").ok).toBe(true);
    expect(verifierValeur("ha_personnes", ["abc123=corentin"]).ok).toBe(true);
    expect(verifierValeur("ha_personnes", ["sans signe égal"]).ok).toBe(false);
    expect(verifierValeur("inconnue", "x").ok).toBe(false);
    expect(verifierValeur("__proto__", "x").ok).toBe(false);
  });
});

describe("le magasin des réglages du cœur", () => {
  let dir = "";
  const lines: string[] = [];
  let t = 1_800_000_000_000;
  const open = () => new ReglagesStore({ dir, now: () => t, log: (l) => lines.push(l), env: {} });
  beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), "reglages-")); lines.length = 0; });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("démarre vide sans fichier, puis écrit reglages.json en mode 600", () => {
    const s = open();
    expect(s.valeurs()).toEqual({});
    const r = s.modifier({ voix: "Paul", veille: "on" }, "corentin");
    expect(r).toEqual({ ok: true, cles: ["veille", "voix"] });
    const file = path.join(dir, "reglages.json");
    expect(statSync(file).mode & 0o777).toBe(0o600);
    const saved = JSON.parse(readFileSync(file, "utf8"));
    expect(saved.version).toBe(1);
    expect(saved.valeurs).toEqual({ voix: "Paul", veille: "on" });
    expect(open().valeurs()).toEqual({ voix: "Paul", veille: "on" });
  });

  it("une valeur refusée : 400 sans rien écrire, même les valeurs justes de la même demande", () => {
    const s = open();
    s.modifier({ voix: "Paul" }, "corentin");
    const before = readFileSync(path.join(dir, "reglages.json"), "utf8");
    const r = s.modifier({ voix: "Marie", local_url: "pas une adresse", inconnue: 1 }, "corentin");
    expect(r.ok).toBe(false);
    expect(Object.keys((r as { erreurs: Record<string, string> }).erreurs).sort()).toEqual(["inconnue", "local_url"]);
    expect(readFileSync(path.join(dir, "reglages.json"), "utf8")).toBe(before);
    expect(s.valeurs()).toEqual({ voix: "Paul" });
  });

  it("un secret ne passe pas par les réglages ordinaires", () => {
    const r = open().modifier({ mistral: SECRET }, "corentin");
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain(SECRET);
  });

  it("null ou vide remet le défaut (le texte d'origine)", () => {
    const s = open();
    s.modifier({ prompt_voix: "Parle court.", veille_entites: ["sensor.*_batterie"] }, "corentin");
    expect(s.modifier({ prompt_voix: null, veille_entites: [] }, "corentin").ok).toBe(true);
    expect(s.valeurs()).toEqual({});
  });

  it("les secrets : un fichier 600 par clé, « reglee » ou « vide », jamais dans reglages.json ni l'historique ni le journal", () => {
    const s = open();
    expect(s.secrets()).toEqual({ mistral: "vide", cle_modele: "vide", local_cle: "vide" });
    expect(s.ecrireSecret("mistral", SECRET, "corentin")).toEqual({ ok: true });
    expect(s.secrets().mistral).toBe("reglee");
    const f = path.join(dir, "secrets", "mistral");
    expect(statSync(f).mode & 0o777).toBe(0o600);
    expect(statSync(path.join(dir, "secrets")).mode & 0o777).toBe(0o700);
    expect(s.lireSecret("mistral")).toBe(SECRET);
    s.modifier({ voix: "Paul" }, "corentin");
    const all = [readFileSync(path.join(dir, "reglages.json"), "utf8"), JSON.stringify(s.historique()), JSON.stringify(s.valeurs()), ...lines].join("\n");
    expect(all).not.toContain(SECRET);
    expect(s.effacerSecret("mistral", "corentin")).toEqual({ ok: true });
    expect(s.secrets().mistral).toBe("vide");
    expect(existsSync(f)).toBe(false);
    expect(s.ecrireSecret("inconnu", SECRET, "corentin").ok).toBe(false);
    expect(s.ecrireSecret("../reglages.json", SECRET, "corentin").ok).toBe(false);
    expect(s.ecrireSecret("mistral", "", "corentin").ok).toBe(false);
    expect(s.ecrireSecret("mistral", "a\nb", "corentin").ok).toBe(false);
  });

  it("un reglages.json illisible est mis de côté, et Igor part des défauts", () => {
    writeFileSync(path.join(dir, "reglages.json"), "{ ceci n'est pas du json");
    const s = open();
    expect(s.valeurs()).toEqual({});
    const aside = readdirSync(dir).filter((n) => n.startsWith("reglages.json.casse-"));
    expect(aside).toHaveLength(1);
    expect(readFileSync(path.join(dir, aside[0]), "utf8")).toBe("{ ceci n'est pas du json");
    expect(lines.join("\n")).toMatch(/illisible/);
  });

  it("une valeur fausse dans le fichier est laissée de côté, les autres gardées", () => {
    writeFileSync(path.join(dir, "reglages.json"), JSON.stringify({ version: 1, valeurs: { voix: "Paul", local_url: "pas une adresse", inconnue: 3 }, historique: [] }));
    const s = open();
    expect(s.valeurs()).toEqual({ voix: "Paul" });
  });

  it("garde les 10 derniers états, sans valeur ni secret dans ce qu'il montre", () => {
    const s = open();
    for (let i = 0; i < 13; i++) { t += 1000; s.modifier({ veille_max: i + 1 }, `p${i}`); }
    const h = s.historique();
    expect(h).toHaveLength(10);
    expect(h[0]).toEqual({ a: t, par: "p12", cles: ["veille_max"] });
    expect(Object.keys(h[0]).sort()).toEqual(["a", "cles", "par"]);
  });

  it("revenir : remet l'état d'avant le changement n° index, sans toucher aux secrets, et peut être annulé à son tour", () => {
    const s = open();
    s.ecrireSecret("mistral", SECRET, "corentin");
    s.modifier({ voix: "Paul" }, "a");
    s.modifier({ voix: "Marie", veille: "on" }, "b");
    s.modifier({ veille_max: 3 }, "c");
    // index 1 = le changement de « b » : on revient à ce qu'il y avait avant lui.
    expect(s.revenir(1, "corentin")).toEqual({ ok: true, cles: ["veille", "veille_max", "voix"] });
    expect(s.valeurs()).toEqual({ voix: "Paul" });
    expect(s.secrets().mistral).toBe("reglee");
    expect(s.historique()[0].par).toBe("corentin");
    expect(s.revenir(0, "corentin").ok).toBe(true);
    expect(s.valeurs()).toEqual({ voix: "Marie", veille: "on", veille_max: 3 });
    expect(s.revenir(42, "corentin").ok).toBe(false);
    expect(s.revenir(-1, "corentin").ok).toBe(false);
  });

  it("redemarrageAttendu : vrai après un réglage lu au démarrage, faux pour un réglage lu à chaud", () => {
    const s = open();
    s.modifier({ sobre: false, contacts: "script.contacts" }, "corentin");
    expect(s.redemarrageAttendu()).toBe(false);
    s.modifier({ voix: "Paul" }, "corentin");
    expect(s.redemarrageAttendu()).toBe(true);
    s.modifier({ voix: null }, "corentin");
    expect(s.redemarrageAttendu()).toBe(false);
    s.ecrireSecret("mistral", SECRET, "corentin");
    expect(s.redemarrageAttendu()).toBe(true);
  });

  it("refuse un fournisseur sans sa clé (Igor ne redémarrerait pas)", () => {
    const s = open();
    const r = s.modifier({ fournisseur: "anthropic" }, "corentin");
    expect(r.ok).toBe(false);
    expect((r as { erreurs: Record<string, string> }).erreurs.fournisseur).toMatch(/clé/);
    expect(s.modifier({ fournisseur: "openai" }, "corentin").ok).toBe(false);
    s.ecrireSecret("cle_modele", SECRET, "corentin");
    expect(s.modifier({ fournisseur: "openai" }, "corentin").ok).toBe(true);
    // La clé du modèle ne s'efface plus tant que le fournisseur en a besoin.
    expect(s.effacerSecret("cle_modele", "corentin").ok).toBe(false);
    expect(s.secrets().cle_modele).toBe("reglee");
  });

  it("mistral comme fournisseur : la clé Mistral suffit", () => {
    const s = open();
    s.ecrireSecret("mistral", SECRET, "corentin");
    expect(s.modifier({ fournisseur: "mistral" }, "corentin").ok).toBe(true);
  });
});
