import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createMajIgor, Jetons, lisEtat, lisJournal, plusRecente, Quota, type MajIgorOptions } from "./maj-igor.js";

const A = "a".repeat(24), B = "b".repeat(24);
const ETAT = { v: 1, generation: 1, installee: "0.66.1", id: "0123456789abcdef", phase: "repos", code: "ok", de: "0.66.0", vers: "0.66.1", depuis: 1_764_990_000, retour: "aucun" };

let dossier: string;
let t: number;
let master: string | undefined;
let infra: number | undefined;
let lectures: number;

const ecrisEtat = (etat: unknown) => writeFileSync(join(dossier, "etat", "etat.json"), typeof etat === "string" ? etat : JSON.stringify(etat));
const fabrique = (plus: Partial<MajIgorOptions> = {}) =>
  createMajIgor({
    dossier, installee: "0.66.1", generation: 1, now: () => t,
    versionDeMaster: async () => { lectures++; return master; },
    infraDeMaster: async () => infra,
    ...plus,
  });
const demande = () => join(dossier, "demande", "demande");

beforeEach(() => {
  dossier = mkdtempSync(join(tmpdir(), "maj-igor-"));
  mkdirSync(join(dossier, "demande"));
  mkdirSync(join(dossier, "etat"));
  ecrisEtat(ETAT);
  t = 2_000_000_000_000;
  master = "0.67.0";
  infra = 1;
  lectures = 0;
});
afterEach(() => rmSync(dossier, { recursive: true, force: true }));

describe("les versions", () => {
  it("se comparent nombre par nombre", () => {
    expect(plusRecente("0.67.0", "0.66.1")).toBe(true);
    expect(plusRecente("0.100.0", "0.99.9")).toBe(true);
    expect(plusRecente("0.66.1", "0.66.1")).toBe(false);
    expect(plusRecente("0.66.0", "0.66.1")).toBe(false);
  });
});

describe("l'état relu", () => {
  it("rend l'état validé, les heures en millisecondes", async () => {
    const vue = await fabrique().lire();
    expect(vue).toEqual({
      installee: "0.66.1", disponible: "0.67.0", verifiee_a: t, a_jour: false, service: "pret",
      etat: { id: "0123456789abcdef", phase: "repos", code: "ok", de: "0.66.0", vers: "0.66.1", depuis: 1_764_990_000_000, retour: "aucun" },
      journal: [],
    });
  });

  it("sans fichier : service absent", async () => {
    rmSync(join(dossier, "etat", "etat.json"));
    const vue = await fabrique({ installee: undefined }).lire();
    expect(vue.service).toBe("absent");
    expect(vue.etat).toBeNull();
    expect(vue.installee).toBeNull();
  });

  it.each([
    ["un champ en trop", { ...ETAT, commande: "rm -rf /" }],
    ["une phase hors liste", { ...ETAT, phase: "piratee" }],
    ["un code hors liste", { ...ETAT, code: "<script>alert(1)</script>" }],
    ["une version qui est un chemin", { ...ETAT, vers: "../../etc/passwd" }],
    ["une version avec une suite", { ...ETAT, vers: "0.67.0; reboot" }],
    ["une version installée invalide", { ...ETAT, installee: "v0.66.1" }],
    ["un identifiant invalide", { ...ETAT, id: "0123456789ABCDEF" }],
    ["un retour hors liste", { ...ETAT, retour: "peut-être" }],
    ["une heure qui est un texte", { ...ETAT, depuis: "hier" }],
    ["une autre version du format", { ...ETAT, v: 2 }],
    ["un champ qui manque", { ...ETAT, code: undefined }],
    ["un tableau", [ETAT]],
    ["du texte qui n'est pas du JSON", "phase=repos"],
    ["un texte long", { ...ETAT, code: "x".repeat(5000) }],
    ["un fichier trop gros", `${JSON.stringify(ETAT)}${" ".repeat(2000)}`],
  ])("piégé (%s) : service absent, rien n'est rendu tel quel", async (_nom, piege) => {
    ecrisEtat(piege);
    expect(lisEtat(dossier)).toBeUndefined();
    const vue = await fabrique({ installee: undefined }).lire();
    expect(vue.service).toBe("absent");
    expect(vue.etat).toBeNull();
    expect(vue.installee).toBeNull();
    expect(JSON.stringify(vue)).not.toMatch(/rm -rf|script|passwd|reboot|piratee/);
  });

  it("un lien symbolique à la place de l'état n'est pas suivi", async () => {
    const ailleurs = join(dossier, "ailleurs.json");
    writeFileSync(ailleurs, JSON.stringify(ETAT));
    rmSync(join(dossier, "etat", "etat.json"));
    symlinkSync(ailleurs, join(dossier, "etat", "etat.json"));
    expect(lisEtat(dossier)).toBeUndefined();
    expect((await fabrique().lire()).service).toBe("absent");
  });

  it("un dossier à la place de l'état : absent", async () => {
    rmSync(join(dossier, "etat", "etat.json"));
    mkdirSync(join(dossier, "etat", "etat.json"));
    expect((await fabrique().lire()).service).toBe("absent");
  });

  it("une génération du service inférieure à celle attendue : ancien", async () => {
    expect((await fabrique({ generation: 2 }).lire()).service).toBe("ancien");
  });

  it("un identifiant vide (mise à jour à la main) est accepté", async () => {
    ecrisEtat({ ...ETAT, id: "" });
    expect((await fabrique().lire()).etat?.id).toBe("");
  });

  it("des versions vides ne sont pas acceptées", async () => {
    ecrisEtat({ ...ETAT, de: "", vers: "" });
    expect((await fabrique().lire()).service).toBe("absent");
  });

  it("version installée inconnue du service (0.0.0) : rendue inconnue, et rien ne se prépare sans elle", async () => {
    ecrisEtat({ ...ETAT, installee: "0.0.0", de: "0.0.0", vers: "0.0.0" });
    const igor = fabrique({ installee: undefined });
    const vue = await igor.lire();
    expect(vue).toMatchObject({ service: "pret", installee: null, a_jour: false });
    expect(await igor.preparer(A)).toEqual({ ok: false, status: 503, error: "service absent" });
    expect((await fabrique().preparer(A)).ok).toBe(true);
  });

  it.each([
    ["fait", "ok", "aucun"], ["echec", "trop-tot", "aucun"], ["echec", "version-illisible", "aucun"], ["echec", "version-changee", "aucun"],
    ["echec", "deja-a-jour", "aucun"], ["echec", "plus-ancienne", "aucun"], ["echec", "intervention", "aucun"], ["echec", "disque", "aucun"],
    ["echec", "image-absente", "aucun"], ["retour", "sante", "aucun"], ["echec", "retour-fait", "fait"], ["panne", "retour-echoue", "echoue"],
    ["panne", "sante", "aucun"], ["echec", "interrompue", "aucun"], ["repos", "ok", "aucun"], ["demandee", "ok", "aucun"],
  ])("les couples que le service écrit sont lus (%s, %s, %s)", async (phase, code, retour) => {
    // La ligne exacte que le service écrit (printf, un retour à la ligne final).
    ecrisEtat(`{"v":1,"generation":1,"installee":"0.66.1","id":"0123456789abcdef","phase":"${phase}","code":"${code}","de":"0.66.1","vers":"0.67.0","depuis":1764990000,"retour":"${retour}"}\n`);
    expect((await fabrique().lire()).etat).toMatchObject({ phase, code, retour, depuis: 1_764_990_000_000 });
  });

  it("la version de l'image en service prime ; sans elle, celle de l'état", async () => {
    ecrisEtat({ ...ETAT, installee: "0.66.0" });
    expect((await fabrique().lire()).installee).toBe("0.66.1");
    expect((await fabrique({ installee: undefined }).lire()).installee).toBe("0.66.0");
    expect((await fabrique({ installee: "n'importe quoi" }).lire()).installee).toBe("0.66.0");
  });

  it("une phase en cours est rendue telle quelle, même ancienne", async () => {
    ecrisEtat({ ...ETAT, phase: "telechargement", depuis: 1_000_000 });
    expect((await fabrique().lire()).etat?.phase).toBe("telechargement");
  });

  it("le fichier est relu au plus une fois par seconde", async () => {
    const igor = fabrique();
    await igor.lire();
    ecrisEtat({ ...ETAT, phase: "fait" });
    expect((await igor.lire()).etat?.phase).toBe("repos");
    t += 1000;
    expect((await igor.lire()).etat?.phase).toBe("fait");
  });

  it("master est relu au plus toutes les 15 min", async () => {
    const igor = fabrique();
    await igor.lire();
    await igor.lire();
    t += 14 * 60_000;
    await igor.lire();
    expect(lectures).toBe(1);
    t += 60_000;
    master = "0.68.0";
    const vue = await igor.lire();
    expect(lectures).toBe(2);
    expect(vue.disponible).toBe("0.68.0");
    expect(vue.verifiee_a).toBe(t);
  });

  it("une version de master mal formée n'est jamais rendue", async () => {
    master = "0.67.0\n$(reboot)";
    const igor = fabrique();
    const vue = await igor.lire();
    expect(vue.disponible).toBeNull();
    expect(vue.verifiee_a).toBeNull();
    expect(vue.a_jour).toBe(false);
    // Réessayée après une minute, pas à chaque lecture.
    await igor.lire();
    expect(lectures).toBe(1);
    t += 60_000;
    master = "0.67.0";
    expect((await igor.lire()).disponible).toBe("0.67.0");
  });

  it("master qui ne répond pas : la dernière version connue reste", async () => {
    const igor = fabrique({ versionDeMaster: async () => { if (lectures++ > 0) throw new Error("réseau"); return "0.67.0"; } });
    await igor.lire();
    t += 15 * 60_000;
    const vue = await igor.lire();
    expect(vue.disponible).toBe("0.67.0");
    expect(vue.verifiee_a).toBe(t - 15 * 60_000);
  });

  it("à jour quand master n'est pas plus récent", async () => {
    master = "0.66.1";
    expect((await fabrique().lire()).a_jour).toBe(true);
  });
});

describe("le journal du service", () => {
  const ligne = (plus: Record<string, unknown> = {}) => {
    const { phase: _phase, ...reste } = ETAT;
    return JSON.stringify({ ...reste, ...plus });
  };
  const ecris = (lignes: string[]) => writeFileSync(join(dossier, "etat", "journal.jsonl"), `${lignes.join("\n")}\n`);

  it("rend dix lignes au plus, la plus récente d'abord, avec qui a lancé", async () => {
    ecris(Array.from({ length: 14 }, (_, i) => ligne({ depuis: 1000 + i, id: i === 13 ? "feedfeedfeedfeed" : "" })));
    const vue = await fabrique({ quiALance: (id) => (id === "feedfeedfeedfeed" ? "Téléphone du banc" : undefined) }).lire();
    expect(vue.journal).toHaveLength(10);
    expect(vue.journal[0]).toEqual({ at: 1_013_000, code: "ok", de: "0.66.0", vers: "0.66.1", par: "Téléphone du banc" });
    expect(vue.journal[1]).toEqual({ at: 1_012_000, code: "ok", de: "0.66.0", vers: "0.66.1" });
  });

  it("ignore les lignes piégées", () => {
    ecris([ligne(), "pas du json", ligne({ code: "$(reboot)" }), ligne({ sortie: "docker: error" }), ligne({ phase: "fait" }), ligne({ vers: "0.67.0" })]);
    const lues = lisJournal(dossier);
    expect(lues.map((l) => l.vers)).toEqual(["0.67.0", "0.66.1"]);
  });

  it("n'est pas suivi quand c'est un lien symbolique", () => {
    writeFileSync(join(dossier, "vrai.jsonl"), `${ligne()}\n`);
    symlinkSync(join(dossier, "vrai.jsonl"), join(dossier, "etat", "journal.jsonl"));
    expect(lisJournal(dossier)).toEqual([]);
  });
});

describe("préparer", () => {
  it("relit master maintenant et rend ce qui serait installé, avec un jeton", async () => {
    const igor = fabrique();
    await igor.lire();
    master = "0.67.1";
    const pret = await igor.preparer(A);
    expect(pret).toEqual({ ok: true, jeton: expect.stringMatching(/^[0-9a-f]{32}$/), de: "0.66.1", vers: "0.67.1", expire_dans_s: 120 });
    expect(lectures).toBe(2);
    expect(existsSync(demande())).toBe(false);
  });

  it("refuse : à jour, plus ancienne", async () => {
    master = "0.66.1";
    expect(await fabrique().preparer(A)).toEqual({ ok: false, status: 409, error: "à jour" });
    master = "0.65.9";
    expect(await fabrique().preparer(A)).toEqual({ ok: false, status: 409, error: "à jour" });
  });

  it.each(["demandee", "telechargement", "redemarrage", "verification", "retour"])("refuse pendant la phase %s", async (phase) => {
    ecrisEtat({ ...ETAT, phase });
    expect(await fabrique().preparer(A)).toEqual({ ok: false, status: 409, error: "en cours" });
  });

  it("refuse quand une demande attend déjà", async () => {
    writeFileSync(demande(), "{}");
    expect(await fabrique().preparer(A)).toEqual({ ok: false, status: 409, error: "en cours" });
  });

  it.each(["0.67", "v0.67.0", "0.67.0-beta", "0.67.0\n", "1234.0.0", "", "../0.67.0", "0.67.0 && reboot"])("version de master mal formée (%j) : 502", async (mauvaise) => {
    master = mauvaise;
    expect(await fabrique().preparer(A)).toEqual({ ok: false, status: 502, error: "version illisible" });
  });

  it("master injoignable : 502", async () => {
    master = undefined;
    expect(await fabrique().preparer(A)).toEqual({ ok: false, status: 502, error: "version illisible" });
    expect(await fabrique({ versionDeMaster: async () => { throw new Error("réseau"); } }).preparer(A)).toEqual({ ok: false, status: 502, error: "version illisible" });
  });

  it("la génération de master illisible : 502", async () => {
    infra = undefined;
    expect(await fabrique().preparer(A)).toEqual({ ok: false, status: 502, error: "version illisible" });
    expect(await fabrique({ infraDeMaster: async () => 1.5 }).preparer(A)).toEqual({ ok: false, status: 502, error: "version illisible" });
  });

  it("intervention quand l'infra de master dépasse la génération du service", async () => {
    infra = 2;
    expect(await fabrique().preparer(A)).toEqual({ ok: false, status: 409, error: "intervention" });
    ecrisEtat({ ...ETAT, generation: 2 });
    expect((await fabrique().preparer(A)).ok).toBe(true);
  });

  it("intervention quand le service est plus ancien que ce que le site attend", async () => {
    expect(await fabrique({ generation: 2 }).preparer(A)).toEqual({ ok: false, status: 409, error: "intervention" });
  });

  it("service absent : état illisible, ou dossier de demande manquant ou remplacé par un lien", async () => {
    ecrisEtat({ ...ETAT, piege: 1 });
    expect(await fabrique().preparer(A)).toEqual({ ok: false, status: 503, error: "service absent" });
    ecrisEtat(ETAT);
    rmSync(join(dossier, "demande"), { recursive: true });
    expect(await fabrique().preparer(A)).toEqual({ ok: false, status: 503, error: "service absent" });
    mkdirSync(join(dossier, "ailleurs"));
    symlinkSync(join(dossier, "ailleurs"), join(dossier, "demande"));
    expect(await fabrique().preparer(A)).toEqual({ ok: false, status: 503, error: "service absent" });
  });

  it("quota : 10 par heure et par appareil", async () => {
    const igor = fabrique();
    for (let i = 0; i < 10; i++) expect((await igor.preparer(A)).ok).toBe(true);
    expect(await igor.preparer(A)).toEqual({ ok: false, status: 429, error: "too soon" });
    expect((await igor.preparer(B)).ok).toBe(true);
    t += 3_600_000;
    expect((await igor.preparer(A)).ok).toBe(true);
  });
});

describe("lancer", () => {
  const pret = async (igor: ReturnType<typeof fabrique>, appareil = A) => {
    const p = await igor.preparer(appareil);
    if (!p.ok) throw new Error(p.error);
    return p.jeton;
  };
  const REFUSE = { ok: false, status: 403, error: "jeton refusé" };

  it("dépose la demande : deux champs, écrite par renommage, dans le seul dossier prévu", async () => {
    const igor = fabrique();
    const lance = await igor.lancer(A, await pret(igor), "Téléphone");
    expect(lance).toEqual({ ok: true, id: expect.stringMatching(/^[0-9a-f]{16}$/), vers: "0.67.0", de: "0.66.1" });
    const texte = readFileSync(demande(), "utf8");
    expect(texte).toBe(`{"id":"${(lance as { id: string }).id}","vers":"0.67.0"}\n`);
    expect(Buffer.byteLength(texte)).toBeLessThanOrEqual(256);
    expect(Object.keys(JSON.parse(texte))).toEqual(["id", "vers"]);
    expect(lstatSync(demande()).isFile()).toBe(true);
    // Rien d'autre dans le dossier (le fichier voisin est parti), rien dans le dossier d'état.
    expect(readdirSync(join(dossier, "demande"))).toEqual(["demande"]);
    expect(readdirSync(join(dossier, "etat"))).toEqual(["etat.json"]);
    expect(readdirSync(dossier).sort()).toEqual(["demande", "etat"]);
  });

  it("le nom de l'appareil n'entre jamais dans la demande", async () => {
    const igor = fabrique();
    await igor.lancer(A, await pret(igor), '","vers":"9.9.9"}\n$(reboot)');
    expect(readFileSync(demande(), "utf8")).toMatch(/^\{"id":"[0-9a-f]{16}","vers":"0\.67\.0"\}\n$/);
  });

  it("la version déposée est celle que l'écran a montrée, même si master a changé depuis", async () => {
    const igor = fabrique();
    const jeton = await pret(igor);
    master = "0.68.0";
    const lance = await igor.lancer(A, jeton, "Téléphone");
    expect(lance).toMatchObject({ ok: true, vers: "0.67.0" });
    expect(readFileSync(demande(), "utf8")).toContain('"vers":"0.67.0"');
  });

  it("jeton faux ou mal formé : 403, rien n'est déposé", async () => {
    const igor = fabrique();
    const bon = await pret(igor);
    for (const faux of ["0".repeat(32), bon.toUpperCase(), bon.slice(0, 31), `${bon}0`, "", "../demande", bon.replace(/.$/, (c) => (c === "0" ? "1" : "0"))]) {
      expect(await igor.lancer(A, faux, "Téléphone")).toEqual(REFUSE);
    }
    expect(await igor.lancer(A, 42 as unknown as string, "Téléphone")).toEqual(REFUSE);
    expect(existsSync(demande())).toBe(false);
    // Le bon jeton sert encore : un essai faux ne le brûle pas.
    expect((await igor.lancer(A, bon, "Téléphone")).ok).toBe(true);
  });

  it("jeton rejoué : 403", async () => {
    const igor = fabrique();
    const jeton = await pret(igor);
    expect((await igor.lancer(A, jeton, "Téléphone")).ok).toBe(true);
    rmSync(demande());
    t += 11 * 60_000;
    expect(await igor.lancer(A, jeton, "Téléphone")).toEqual(REFUSE);
    expect(existsSync(demande())).toBe(false);
  });

  it("jeton d'un autre appareil : 403, et il reste bon pour le sien", async () => {
    const igor = fabrique();
    const jeton = await pret(igor, A);
    expect(await igor.lancer(B, jeton, "Autre")).toEqual(REFUSE);
    await pret(igor, B);
    expect(await igor.lancer(B, jeton, "Autre")).toEqual(REFUSE);
    expect(existsSync(demande())).toBe(false);
    expect((await igor.lancer(A, jeton, "Téléphone")).ok).toBe(true);
  });

  it("jeton périmé après 2 min : 403", async () => {
    const igor = fabrique();
    const jeton = await pret(igor);
    t += 120_000;
    expect(await igor.lancer(A, jeton, "Téléphone")).toEqual(REFUSE);
    expect(existsSync(demande())).toBe(false);
  });

  it("un nouveau préparer chasse le jeton précédent", async () => {
    const igor = fabrique();
    const premier = await pret(igor);
    const second = await pret(igor);
    expect(await igor.lancer(A, premier, "Téléphone")).toEqual(REFUSE);
    expect((await igor.lancer(A, second, "Téléphone")).ok).toBe(true);
  });

  it("refuse si une mise à jour a commencé entre les deux temps, et le jeton est brûlé", async () => {
    const igor = fabrique();
    const jeton = await pret(igor);
    ecrisEtat({ ...ETAT, phase: "telechargement" });
    expect(await igor.lancer(A, jeton, "Téléphone")).toEqual({ ok: false, status: 409, error: "en cours" });
    ecrisEtat(ETAT);
    expect(await igor.lancer(A, jeton, "Téléphone")).toEqual(REFUSE);
  });

  it("n'écrase jamais une demande qui attend", async () => {
    const igor = fabrique();
    const jeton = await pret(igor);
    writeFileSync(demande(), "déjà là");
    expect(await igor.lancer(A, jeton, "Téléphone")).toEqual({ ok: false, status: 409, error: "en cours" });
    expect(readFileSync(demande(), "utf8")).toBe("déjà là");
  });

  it("service absent entre les deux temps : 503", async () => {
    const igor = fabrique();
    const jeton = await pret(igor);
    rmSync(join(dossier, "etat", "etat.json"));
    expect(await igor.lancer(A, jeton, "Téléphone")).toEqual({ ok: false, status: 503, error: "service absent" });
  });

  it("le dossier de demande remplacé par un lien entre les deux temps : rien n'est écrit ailleurs", async () => {
    const igor = fabrique();
    const jeton = await pret(igor);
    rmSync(join(dossier, "demande"), { recursive: true });
    mkdirSync(join(dossier, "ailleurs"));
    symlinkSync(join(dossier, "ailleurs"), join(dossier, "demande"));
    expect(await igor.lancer(A, jeton, "Téléphone")).toEqual({ ok: false, status: 503, error: "service absent" });
    expect(readdirSync(join(dossier, "ailleurs"))).toEqual([]);
  });

  it("un lien symbolique posé à la place du fichier voisin n'est pas suivi", async () => {
    const igor = fabrique();
    const jeton = await pret(igor);
    const cible = join(dossier, "cible");
    symlinkSync(cible, join(dossier, "demande", "demande.tmp"));
    expect((await igor.lancer(A, jeton, "Téléphone")).ok).toBe(true);
    expect(existsSync(cible)).toBe(false);
    expect(lstatSync(demande()).isFile()).toBe(true);
  });

  it("quota : 10 min entre deux lancements, tous appareils confondus", async () => {
    const igor = fabrique();
    expect((await igor.lancer(A, await pret(igor), "Téléphone")).ok).toBe(true);
    rmSync(demande());
    t += 9 * 60_000;
    expect(await igor.lancer(B, await pret(igor, B), "Autre")).toEqual({ ok: false, status: 429, error: "too soon" });
    expect(existsSync(demande())).toBe(false);
    t += 60_000;
    expect((await igor.lancer(B, await pret(igor, B), "Autre")).ok).toBe(true);
  });

  it("quota : 3 par heure, 10 par jour, tous appareils confondus", async () => {
    const igor = fabrique();
    const appareils = Array.from({ length: 12 }, (_, i) => i.toString(16).repeat(24));
    let n = 0;
    const essaie = async () => {
      const appareil = appareils[n++ % appareils.length];
      const r = await igor.lancer(appareil, await pret(igor, appareil), "Téléphone");
      rmSync(demande(), { force: true });
      return r;
    };
    for (let i = 0; i < 3; i++) {
      expect((await essaie()).ok).toBe(true);
      t += 10 * 60_000;
    }
    expect(await essaie()).toEqual({ ok: false, status: 429, error: "too soon" });
    t += 40 * 60_000;
    // 3 par heure, jusqu'à 10 dans la journée.
    let faits = 3;
    while (faits < 10) {
      const r = await essaie();
      if (r.ok) faits++;
      t += 20 * 60_000;
    }
    t += 3_600_000;
    expect(await essaie()).toEqual({ ok: false, status: 429, error: "too soon" });
    t += 86_400_000;
    expect((await essaie()).ok).toBe(true);
  });

  it("les essais de jeton sont comptés : 20 par heure et par appareil", async () => {
    const igor = fabrique();
    const bon = await pret(igor);
    for (let i = 0; i < 20; i++) expect(await igor.lancer(A, "f".repeat(32), "Téléphone")).toEqual(REFUSE);
    expect(await igor.lancer(A, bon, "Téléphone")).toEqual({ ok: false, status: 429, error: "too soon" });
  });
});

describe("les outils", () => {
  it("Quota : glissant, par clé", () => {
    const q = new Quota(2, 1000);
    expect(q.prend("a", 0)).toBe(true);
    expect(q.prend("a", 10)).toBe(true);
    expect(q.libre("a", 20)).toBe(false);
    expect(q.prend("a", 20)).toBe(false);
    expect(q.prend("b", 20)).toBe(true);
    expect(q.prend("a", 1000)).toBe(true);
  });

  it("Jetons : usage unique, liés à l'appareil, 2 min", () => {
    let now = 0;
    const jetons = new Jetons<string>(() => now);
    const j = jetons.pose(A, "contenu");
    expect(jetons.prend(B, j)).toBeUndefined();
    expect(jetons.prend(A, j)).toBe("contenu");
    expect(jetons.prend(A, j)).toBeUndefined();
    const k = jetons.pose(A, "autre");
    now = 120_000;
    expect(jetons.prend(A, k)).toBeUndefined();
    expect(jetons.prend(A, undefined)).toBeUndefined();
  });
});
