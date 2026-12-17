import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ReglagesStore } from "./store.js";
import { REGLAGES, SECRETS, schemaPublic, secretsPublics, verifierValeur } from "./schema.js";

const SECRET = "SECRET-DU-BANC-0123456789abcdef";

describe("le schéma des réglages du cœur (K2)", () => {
  it("porte toutes les clés du contrat, une seule fois, avec leur variable", () => {
    const cles = REGLAGES.map((r) => r.cle);
    expect(new Set(cles).size).toBe(cles.length);
    for (const c of [
      "proprietaire", "ha_personnes", "prompt_voix", "prompt_fil", "prompt_code", "prompt", "memoire_apprentissage", "memoire_fil", "modele_extraction", "filtre_extraction",
      "fournisseur", "modele", "modele_rapide", "effort", "effort_fil", "jetons_max", "assist", "sobre", "local_url", "parole_entrainee", "whisper_url", "piper_url", "piper_voix",
      "stt", "tts", "voix", "couper_parole",
      "veille", "veille_calme", "veille_max", "veille_vivante", "veille_entites", "veille_exclues", "modifs_config", "notifier", "contacts", "outils_exposes", "plan_expose", "plan_domaines", "maison_voix",
      "resume_heure", "resume_consigne", "couts_alerte", "tarifs", "prix_ocr",
      "sandbox_hote", "sandbox_port", "sandbox_utilisateur", "sandbox_delai", "journal",
      "musique_hote", "musique_par_jour",
      "fuseau", "agenda_nextcloud_url", "agenda_nextcloud_utilisateur", "agenda_personne", "agenda_sync_minutes",
    ]) expect(cles).toContain(c);
    expect(REGLAGES.find((r) => r.cle === "voix")!.env).toBe("TTS_VOICE");
    // 0.96.0 : couper la parole à Igor, lu à chaud par la route de l'oreille, éteint par défaut.
    expect(REGLAGES.find((r) => r.cle === "couper_parole")).toMatchObject({ env: "IGOR_COUPER_PAROLE", type: "interrupteur", defaut: false, redemarrage: false });
    expect(REGLAGES.find((r) => r.cle === "memoire_apprentissage")!.defaut).toBe("explicit");
    expect(SECRETS.map((s) => [s.cle, s.env])).toEqual([["mistral", "MISTRAL_API_KEY"], ["cle_modele", "OPENAI_API_KEY"], ["local_cle", "LOCAL_LLM_KEY"], ["acrcloud_cle", "ACRCLOUD_ACCESS_KEY"], ["acrcloud_secret", "ACRCLOUD_ACCESS_SECRET"], ["agenda_nextcloud_mdp", "AGENDA_NEXTCLOUD_PASSWORD"], ["mistral_appareils", undefined], ["portainer_cle", "PORTAINER_API_KEY"], ["son_jeton", "SON_API_TOKEN"]]);
  });

  it("le son de la maison : l'adresse en http seulement vers une adresse privée, le jeton en secret à motif", () => {
    const url = REGLAGES.find((r) => r.cle === "son_url")!;
    expect([url.famille, url.env, url.redemarrage]).toEqual(["Son de la maison", "SON_URL", false]);
    for (const bon of ["http://10.0.0.5:8790", "http://192.168.1.30:8790", "http://172.20.1.2:8790/", "https://son.lan", "https://10.0.0.5:8443", ""]) expect(verifierValeur("son_url", bon).ok, bon).toBe(true);
    for (const mauvais of ["http://son.example.org", "https://son.example.org", "http://203.0.113.5:8790", "http://127.0.0.1:8790", "https://a:b@son.example.org", "http://10.0.0.5/?x", "ftp://10.0.0.5"]) expect(verifierValeur("son_url", mauvais).ok, mauvais).toBe(false);
    const jeton = SECRETS.find((s) => s.cle === "son_jeton")!;
    expect(jeton.env).toBe("SON_API_TOKEN");
    expect(jeton.motif!.re.test("x".repeat(31))).toBe(false);
    expect(jeton.motif!.re.test("x".repeat(32))).toBe(true);
    expect(verifierValeur("son_jeton", "x".repeat(40)).ok).toBe(false);
    expect(JSON.stringify(secretsPublics())).not.toMatch(/SON_API_TOKEN/);
  });

  it("Portainer : l'adresse en réseau privé seulement, la clé d'API en secret à motif, lus à chaud", () => {
    const url = REGLAGES.find((r) => r.cle === "portainer_url")!;
    expect([url.famille, url.env, url.redemarrage, url.defaut]).toEqual(["Mises à jour des conteneurs", "PORTAINER_URL", false, ""]);
    for (const bon of ["http://192.168.1.40:9000", "https://portainer.lan:9443", "http://10.0.0.5:9000/", ""]) expect(verifierValeur("portainer_url", bon).ok, bon).toBe(true);
    for (const mauvais of ["http://portainer.example.org", "https://203.0.113.5:9443", "http://127.0.0.1:9000", "http://192.168.1.40:9000/?x", "https://u:p@portainer.lan"]) expect(verifierValeur("portainer_url", mauvais).ok, mauvais).toBe(false);
    const cle = SECRETS.find((s) => s.cle === "portainer_cle")!;
    expect(cle.env).toBe("PORTAINER_API_KEY");
    expect(cle.motif!.re.test("x".repeat(15))).toBe(false);
    expect(cle.motif!.re.test("ptr_" + "x".repeat(20))).toBe(true);
    expect(verifierValeur("portainer_cle", "x".repeat(40)).ok).toBe(false);
    expect(JSON.stringify(secretsPublics())).not.toMatch(/PORTAINER_API_KEY/);
  });

  it("les sources : la recherche locale en adresse privée, les flux d'actualité en https public, 10 au plus", () => {
    const url = REGLAGES.find((r) => r.cle === "recherche_url")!;
    expect([url.famille, url.env, url.redemarrage, url.defaut]).toEqual(["Sources", "SEARXNG_URL", false, ""]);
    for (const bon of ["http://10.0.0.5:8888", "http://192.168.1.30:8888/", "https://recherche.lan", ""]) expect(verifierValeur("recherche_url", bon).ok, bon).toBe(true);
    for (const mauvais of ["http://searx.example.org", "https://searx.example.org", "http://127.0.0.1:8888", "http://10.0.0.5/?q=x", "https://u:p@recherche.lan"]) expect(verifierValeur("recherche_url", mauvais).ok, mauvais).toBe(false);
    const flux = REGLAGES.find((r) => r.cle === "actualites_flux")!;
    expect([flux.famille, flux.env, flux.type, flux.redemarrage]).toEqual(["Sources", "ACTUALITES_FLUX", "long", false]);
    expect(String(flux.defaut).split("\n")).toHaveLength(3);
    expect(verifierValeur("actualites_flux", flux.defaut).ok).toBe(true);
    expect(verifierValeur("actualites_flux", "").ok).toBe(true);
    expect(verifierValeur("actualites_flux", "# commentaire\nlocal|https://exemple.org/rss\n").ok).toBe(true);
    for (const mauvais of ["sans-barre", "x|http://exemple.org/rss", "x|https://10.0.0.5/rss", "x|https://nas.lan/rss", "X|https://exemple.org/rss", Array.from({ length: 11 }, (_, i) => `t${i}|https://exemple.org/${i}`).join("\n")]) {
      expect(verifierValeur("actualites_flux", mauvais).ok, mauvais).toBe(false);
    }
  });

  it("l'agenda : le fuseau connu, Nextcloud en https seulement, le mot de passe en secret", () => {
    expect(verifierValeur("fuseau", "Europe/Paris").ok).toBe(true);
    expect(verifierValeur("fuseau", "").ok).toBe(true);
    for (const mauvais of ["Mars/Olympus", "Europe/Paris\nX", "../etc"]) expect(verifierValeur("fuseau", mauvais).ok, mauvais).toBe(false);
    expect(verifierValeur("agenda_nextcloud_url", "https://cloud.example.org").ok).toBe(true);
    expect(verifierValeur("agenda_nextcloud_url", "https://cloud.example.org/nextcloud").ok).toBe(true);
    for (const mauvais of ["http://cloud.example.org", "https://a@cloud.example.org", "https://cloud.example.org/?x=1", "ftp://x"]) expect(verifierValeur("agenda_nextcloud_url", mauvais).ok, mauvais).toBe(false);
    expect(verifierValeur("agenda_nextcloud_mdp", "x").ok).toBe(false);
    expect(JSON.stringify(secretsPublics())).not.toMatch(/AGENDA_NEXTCLOUD/);
  });

  it("la reconnaissance musicale : l'hôte validé, le plafond borné, les secrets listés sans valeur", () => {
    const hote = REGLAGES.find((r) => r.cle === "musique_hote")!;
    expect([hote.famille, hote.env, hote.redemarrage]).toEqual(["Reconnaissance musicale", "ACRCLOUD_HOST", false]);
    const plafond = REGLAGES.find((r) => r.cle === "musique_par_jour")!;
    expect([plafond.famille, plafond.env, plafond.defaut, plafond.redemarrage]).toEqual(["Reconnaissance musicale", "ACRCLOUD_DAILY_MAX", 50, false]);
    for (const bon of ["identify-banc-ouest-1.acrcloud.com", "identify-banc-nord-1.acrcloud.cn", " identify-banc-ouest-1.acrcloud.com "]) expect(verifierValeur("musique_hote", bon).ok, bon).toBe(true);
    for (const mauvais of ["evil.com", "identify-x.acrcloud.com.evil.com", "192.0.2.1", "https://identify-banc-ouest-1.acrcloud.com", "identify-banc-ouest-1.acrcloud.com/v1", "identify-banc-ouest-1.acrcloud.com:443"]) {
      expect(verifierValeur("musique_hote", mauvais).ok, mauvais).toBe(false);
    }
    expect(verifierValeur("musique_par_jour", 0).ok).toBe(false);
    expect(verifierValeur("musique_par_jour", 1001).ok).toBe(false);
    expect(verifierValeur("musique_par_jour", 50).ok).toBe(true);
    // Un secret ne se règle pas comme une valeur ordinaire.
    expect(verifierValeur("acrcloud_secret", "x").ok).toBe(false);
    const publics = secretsPublics();
    expect(publics.map((s) => s.cle)).toEqual(expect.arrayContaining(["acrcloud_cle", "acrcloud_secret"]));
    expect(JSON.stringify(publics)).not.toMatch(/ACRCLOUD_|"env"|valeur/);
  });

  it("le mode dégradé des appareils : l'interrupteur éteint par défaut, l'aide sur le vol, la clé dédiée sans variable", () => {
    const r = REGLAGES.find((x) => x.cle === "appareils_cle_site")!;
    expect([r.famille, r.type, r.defaut, r.redemarrage, r.env]).toEqual(["Mode dégradé des appareils", "interrupteur", false, false, undefined]);
    expect(r.aide).toContain("En cas de vol d'un appareil, il faudra révoquer la clé principale du site. Une clé dédiée aux appareils évite cela.");
    expect(verifierValeur("appareils_cle_site", "oui").ok).toBe(false);
    const s = SECRETS.find((x) => x.cle === "mistral_appareils")!;
    expect(s.env).toBeUndefined();
    expect(verifierValeur("mistral_appareils", "x").ok).toBe(false);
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
    expect(verifierValeur("ha_personnes", ["abc123=camille"]).ok).toBe(true);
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
    const r = s.modifier({ voix: "Paul", veille: "on" }, "camille");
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
    s.modifier({ voix: "Paul" }, "camille");
    const before = readFileSync(path.join(dir, "reglages.json"), "utf8");
    const r = s.modifier({ voix: "Marie", local_url: "pas une adresse", inconnue: 1 }, "camille");
    expect(r.ok).toBe(false);
    expect(Object.keys((r as { erreurs: Record<string, string> }).erreurs).sort()).toEqual(["inconnue", "local_url"]);
    expect(readFileSync(path.join(dir, "reglages.json"), "utf8")).toBe(before);
    expect(s.valeurs()).toEqual({ voix: "Paul" });
  });

  it("un secret ne passe pas par les réglages ordinaires", () => {
    const r = open().modifier({ mistral: SECRET }, "camille");
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain(SECRET);
  });

  it("null ou vide remet le défaut (le texte d'origine)", () => {
    const s = open();
    s.modifier({ prompt_voix: "Parle court.", veille_entites: ["sensor.*_batterie"] }, "camille");
    expect(s.modifier({ prompt_voix: null, veille_entites: [] }, "camille").ok).toBe(true);
    expect(s.valeurs()).toEqual({});
  });

  it("les secrets : un fichier 600 par clé, « reglee » ou « vide », jamais dans reglages.json ni l'historique ni le journal", () => {
    const s = open();
    expect(s.secrets()).toEqual({ mistral: "vide", cle_modele: "vide", local_cle: "vide", acrcloud_cle: "vide", acrcloud_secret: "vide", agenda_nextcloud_mdp: "vide", mistral_appareils: "vide", portainer_cle: "vide", son_jeton: "vide" });
    expect(s.ecrireSecret("mistral", SECRET, "camille")).toEqual({ ok: true });
    expect(s.secrets().mistral).toBe("reglee");
    const f = path.join(dir, "secrets", "mistral");
    expect(statSync(f).mode & 0o777).toBe(0o600);
    expect(statSync(path.join(dir, "secrets")).mode & 0o777).toBe(0o700);
    expect(s.lireSecret("mistral")).toBe(SECRET);
    s.modifier({ voix: "Paul" }, "camille");
    const all = [readFileSync(path.join(dir, "reglages.json"), "utf8"), JSON.stringify(s.historique()), JSON.stringify(s.valeurs()), ...lines].join("\n");
    expect(all).not.toContain(SECRET);
    expect(s.effacerSecret("mistral", "camille")).toEqual({ ok: true });
    expect(s.secrets().mistral).toBe("vide");
    expect(existsSync(f)).toBe(false);
    expect(s.ecrireSecret("inconnu", SECRET, "camille").ok).toBe(false);
    expect(s.ecrireSecret("../reglages.json", SECRET, "camille").ok).toBe(false);
    expect(s.ecrireSecret("mistral", "", "camille").ok).toBe(false);
    expect(s.ecrireSecret("mistral", "a\nb", "camille").ok).toBe(false);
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

  it("l'ancien réglage `widget_sources` (retiré en 0.81.0) est oublié sans erreur ni ligne de journal ; il n'est plus proposé", () => {
    writeFileSync(path.join(dir, "reglages.json"), JSON.stringify({ version: 1, valeurs: { voix: "Paul", widget_sources: "sensor.a > 3 : alerte" }, historique: [] }));
    const s = open();
    expect(s.valeurs()).toEqual({ voix: "Paul" });
    expect(lines.join("\n")).not.toMatch(/widget_sources/);
    expect(REGLAGES.some((r) => r.cle === "widget_sources" || r.famille === "Widget d'Igor")).toBe(false);
    expect(verifierValeur("widget_sources", "x").ok).toBe(false);
  });

  it("0.97.0 : les réglages des « mains » (modèle local des ordres) sont oubliés sans erreur ; la voix de Piper est réglable", () => {
    writeFileSync(path.join(dir, "reglages.json"), JSON.stringify({ version: 1, valeurs: { voix: "Paul", modele_voix: "x", local_reponse: "online", local_entraine: true, local_journal: false }, historique: [] }));
    const s = open();
    expect(s.valeurs()).toEqual({ voix: "Paul" });
    for (const c of ["modele_voix", "local_reponse", "local_entraine", "local_journal"]) expect(REGLAGES.some((r) => r.cle === c)).toBe(false);
    expect(verifierValeur("piper_url", "http://192.0.2.2:8185").ok).toBe(true);
    expect(verifierValeur("piper_url", "").ok).toBe(true);
    expect(verifierValeur("piper_voix", "fr_FR-igor-medium").ok).toBe(true);
    expect(verifierValeur("piper_voix", "").ok).toBe(true);
    expect(verifierValeur("piper_voix", "a b;c").ok).toBe(false);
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
    s.ecrireSecret("mistral", SECRET, "camille");
    s.modifier({ voix: "Paul" }, "a");
    s.modifier({ voix: "Marie", veille: "on" }, "b");
    s.modifier({ veille_max: 3 }, "c");
    // index 1 = le changement de « b » : on revient à ce qu'il y avait avant lui.
    expect(s.revenir(1, "camille")).toEqual({ ok: true, cles: ["veille", "veille_max", "voix"] });
    expect(s.valeurs()).toEqual({ voix: "Paul" });
    expect(s.secrets().mistral).toBe("reglee");
    expect(s.historique()[0].par).toBe("camille");
    expect(s.revenir(0, "camille").ok).toBe(true);
    expect(s.valeurs()).toEqual({ voix: "Marie", veille: "on", veille_max: 3 });
    expect(s.revenir(42, "camille").ok).toBe(false);
    expect(s.revenir(-1, "camille").ok).toBe(false);
  });

  it("redemarrageAttendu : vrai après un réglage lu au démarrage, faux pour un réglage lu à chaud", () => {
    const s = open();
    s.modifier({ sobre: false, contacts: "script.contacts" }, "camille");
    expect(s.redemarrageAttendu()).toBe(false);
    s.modifier({ voix: "Paul" }, "camille");
    expect(s.redemarrageAttendu()).toBe(true);
    s.modifier({ voix: null }, "camille");
    expect(s.redemarrageAttendu()).toBe(false);
    s.ecrireSecret("mistral", SECRET, "camille");
    expect(s.redemarrageAttendu()).toBe(true);
  });

  it("refuse un fournisseur sans sa clé (Igor ne redémarrerait pas)", () => {
    const s = open();
    const r = s.modifier({ fournisseur: "anthropic" }, "camille");
    expect(r.ok).toBe(false);
    expect((r as { erreurs: Record<string, string> }).erreurs.fournisseur).toMatch(/clé/);
    expect(s.modifier({ fournisseur: "openai" }, "camille").ok).toBe(false);
    s.ecrireSecret("cle_modele", SECRET, "camille");
    expect(s.modifier({ fournisseur: "openai" }, "camille").ok).toBe(true);
    // La clé du modèle ne s'efface plus tant que le fournisseur en a besoin.
    expect(s.effacerSecret("cle_modele", "camille").ok).toBe(false);
    expect(s.secrets().cle_modele).toBe("reglee");
  });

  it("mistral comme fournisseur : la clé Mistral suffit", () => {
    const s = open();
    s.ecrireSecret("mistral", SECRET, "camille");
    expect(s.modifier({ fournisseur: "mistral" }, "camille").ok).toBe(true);
  });
});

describe("la page des réglages", () => {
  it("chaque famille est rangée dans l'ordre de la page, et la famille retirée « Widget d'Igor » n'y est plus", () => {
    const ici = path.dirname(new URL(import.meta.url).pathname);
    const page = readFileSync(path.join(ici, "../../public/site/reglages-coeur.js"), "utf8");
    const familles = JSON.parse(/var FAMILLES = (\[[^\]]+\])/.exec(page)![1]) as string[];
    for (const f of new Set(REGLAGES.map((x) => x.famille))) expect(familles, f).toContain(f);
    expect(familles).not.toContain("Widget d'Igor");
  });
});
