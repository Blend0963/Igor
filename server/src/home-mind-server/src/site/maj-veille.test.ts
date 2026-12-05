import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseRoles } from "./roles.js";
import { DeviceMessages } from "./device-messages.js";
import type { Device } from "./devices.js";
import { annonceAdmins, APK_LIEN, apkSure, derniereApk, garde, infraDeMaster, lisTexte, veilleMaj, versionDeMaster, type ApkAnnonce } from "./maj-veille.js";
import { createMajJournal, ligneSure } from "./maj-journal.js";
import type { IgorVue, MajIgor } from "./maj-igor.js";
import type { Ligne, MajMaison } from "./maj-maison.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, notify: true, read: ["*"] },
  { name: "admin-muet", device: true, admin: true, read: ["*"] },
  { name: "tablette", device: true, notify: true, views: ["commandes"] },
] });
const appareil = (id: string, role: string, state: Device["state"] = "active", owner: string | null = "proprietaire"): Device => ({ id: id.repeat(24), name: role, role, publicKey: "", fingerprint: "", state, createdAt: 0, ...(owner ? { owner } : {}) });
const A = appareil("a", "telephone"), B = appareil("b", "telephone"), MUET = appareil("c", "admin-muet"), TAB = appareil("d", "tablette"), PARTI = appareil("e", "telephone", "revoked"), ORPHELIN = appareil("f", "telephone", "active", null);

let dossier: string;
let messages: DeviceMessages;
const textes = (d: Device) => messages.pending(d.id).map((m) => m.data.text);

beforeEach(() => {
  dossier = mkdtempSync(join(tmpdir(), "maj-veille-"));
  messages = new DeviceMessages({ roles: ROLES, devices: { list: () => [A, B, MUET, TAB, PARTI, ORPHELIN] }, log: () => {} });
});
afterEach(() => rmSync(dossier, { recursive: true, force: true }));

const reponse = (texte: string, init: ResponseInit = {}) => (async () => new Response(texte, init)) as unknown as typeof fetch;

describe("les sources", () => {
  it("la version de master : la ligne `version:` de nives/config.yaml, validée", async () => {
    let demandee = "";
    const f = (async (url: string, init: RequestInit) => { demandee = url; expect(init.redirect).toBe("error"); return new Response('name: "Igor"\nversion: "0.67.0"\nslug: nives\n'); }) as unknown as typeof fetch;
    expect(await versionDeMaster(f)).toBe("0.67.0");
    expect(demandee).toMatch(/^https:\/\/raw\.githubusercontent\.com\/.+\/master\/nives\/config\.yaml$/);
    expect(await versionDeMaster(reponse("version: 0.67.1\r\n"))).toBe("0.67.1");
  });

  it.each([
    'version: "0.67.0; reboot"', "version: v0.67.0", "version: 0.67", "  version: 0.67.0", 'version: "0.67.0" # $(x)', "sous:\n  version: 1.2.3x", "", "version: 1234.0.0",
  ])("une version mal formée (%j) n'est pas rendue", async (texte) => {
    expect(await versionDeMaster(reponse(texte))).toBeUndefined();
  });

  it("une erreur, une réponse trop grosse, une panne : undefined", async () => {
    expect(await versionDeMaster(reponse("version: 0.67.0", { status: 404 }))).toBeUndefined();
    expect(await versionDeMaster(reponse(`version: 0.67.0\n${"x".repeat(70_000)}`))).toBeUndefined();
    expect(await versionDeMaster((async () => { throw new Error("réseau"); }) as unknown as typeof fetch)).toBeUndefined();
  });

  it("jamais autre chose que https", async () => {
    let appele = false;
    const f = (async () => { appele = true; return new Response("x"); }) as unknown as typeof fetch;
    expect(await lisTexte("http://example.org/x", 100, f)).toBeUndefined();
    expect(await lisTexte("file:///etc/passwd", 100, f)).toBeUndefined();
    expect(appele).toBe(false);
  });

  it("la génération de la machine : la forme exacte, rien d'autre", async () => {
    expect(await infraDeMaster(reponse('{"infra":1}\n'))).toBe(1);
    expect(await infraDeMaster(reponse('{"infra":12}'))).toBe(12);
    for (const texte of ['{"infra": 1}', '{"infra":"1"}', '{"infra":1,"x":2}', '{"infra":12345}', '{"infra":-1}', "1", ""]) expect(await infraDeMaster(reponse(texte))).toBeUndefined();
  });

  it("la dernière publication de l'application : version validée, lien construit ici", async () => {
    const publie = (plus: Record<string, unknown>) => reponse(JSON.stringify({ tag_name: "v1.0.8", published_at: "2026-12-01T10:00:00Z", html_url: "https://example.org/pirate", ...plus }));
    expect(await derniereApk(publie({}))).toEqual({ disponible: "1.0.8", publiee_a: Date.parse("2026-12-01T10:00:00Z"), lien: `${APK_LIEN}1.0.8` });
    for (const plus of [{ tag_name: "v1.0.8/../../x" }, { tag_name: "1.0.8" }, { tag_name: 8 }, { published_at: "hier" }, { draft: true }, { prerelease: true }]) expect(await derniereApk(publie(plus))).toBeNull();
    expect(await derniereApk(reponse("pas du json"))).toBeNull();
    expect(await derniereApk(reponse("{}", { status: 403 }))).toBeNull();
  });

  it("une annonce d'APK n'est rendue que sous sa forme exacte", () => {
    const bonne = { disponible: "1.0.8", publiee_a: 5, lien: `${APK_LIEN}1.0.8` };
    expect(apkSure({ ...bonne, autre: "x" })).toEqual(bonne);
    expect(apkSure({ ...bonne, lien: "https://example.org/x" })).toBeNull();
    expect(apkSure({ ...bonne, lien: `${APK_LIEN}1.0.9` })).toBeNull();
    expect(apkSure({ ...bonne, disponible: "1.0" })).toBeNull();
    expect(apkSure(null)).toBeNull();
  });

  it("garde : relit au plus toutes les 6 h, un échec après 10 min, sans oublier ce qu'on savait", async () => {
    let t = 0, n = 0, valeur: string | null = "a";
    const lue = garde(async () => { n++; return valeur; }, 6 * 3_600_000, () => t);
    expect(await lue()).toBe("a");
    t = 5 * 3_600_000;
    expect(await lue()).toBe("a");
    expect(n).toBe(1);
    t = 6 * 3_600_000;
    valeur = null;
    expect(await lue()).toBe("a");
    expect(n).toBe(2);
    t += 9 * 60_000;
    await lue();
    expect(n).toBe(2);
    t += 60_000;
    valeur = "b";
    expect(await lue()).toBe("b");
  });
});

describe("annonceAdmins", () => {
  it("va aux appareils actifs dont le rôle a admin et notify et dont quelqu'un répond, sauf celui qui a fait le geste", () => {
    expect(annonceAdmins(messages, ROLES, "Texte", A.id)).toBe(1);
    expect(textes(B)).toEqual(["Texte"]);
    for (const d of [A, MUET, TAB, PARTI, ORPHELIN]) expect(textes(d)).toEqual([]);
    expect(messages.pending(B.id)[0].data).toMatchObject({ kind: "notification", title: "Mises à jour" });
    expect(annonceAdmins(undefined, ROLES, "Texte")).toBe(0);
  });
});

describe("la veille", () => {
  let igorVue: IgorVue;
  let apk: ApkAnnonce | null;
  let lignes: Ligne[];
  let maisonEnPanne: boolean;
  const ligne = (id: string, nouvelle: string, plus: Partial<Ligne> = {}): Ligne => ({
    id, nom: `Nom de ${id}`, genre: "autre", installee: "1.0.0", nouvelle, en_cours: false, progression: null, resume: null, lien: null,
    installable: true, sauvegarde: false, redemarre: false, notes: false, ignoree: false, ...plus,
  });
  const fabrique = (file?: string) => veilleMaj({
    igor: { lire: async () => igorVue } as MajIgor,
    maison: { liste: async () => { if (maisonEnPanne) throw new Error("x"); return lignes; } } as MajMaison,
    application: async () => apk, messages, roles: ROLES, ...(file ? { file } : {}),
  });

  beforeEach(() => {
    igorVue = { installee: "0.66.1", disponible: "0.67.0", verifiee_a: 1, a_jour: false, service: "pret", etat: null, journal: [] };
    apk = { disponible: "1.0.8", publiee_a: 1, lien: `${APK_LIEN}1.0.8` };
    lignes = [ligne("update.a", "1.1.0"), ligne("update.b", "2.0.0")];
    maisonEnPanne = false;
  });

  it("n'annonce rien au premier passage", async () => {
    const veille = fabrique();
    await veille.passe();
    expect(textes(A)).toEqual([]);
    await veille.passe();
    expect(textes(A)).toEqual([]);
  });

  it("une annonce par version d'Igor et de l'application, aux seuls administrateurs notifiés", async () => {
    const veille = fabrique();
    await veille.passe();
    igorVue = { ...igorVue, disponible: "0.68.0" };
    apk = { disponible: "1.0.9", publiee_a: 2, lien: `${APK_LIEN}1.0.9` };
    await veille.passe();
    await veille.passe();
    await veille.passe();
    expect(textes(A)).toEqual(["Igor 0.68.0 est disponible.", "L'application Igor 1.0.9 est disponible."]);
    expect(textes(B)).toEqual(textes(A));
    for (const d of [MUET, TAB, PARTI]) expect(textes(d)).toEqual([]);
  });

  it("n'annonce pas une version d'Igor déjà installée, ni un retour à une version plus ancienne", async () => {
    const veille = fabrique();
    await veille.passe();
    igorVue = { ...igorVue, installee: "0.68.0", disponible: "0.68.0" };
    await veille.passe();
    igorVue = { ...igorVue, disponible: "0.67.0" };
    apk = { disponible: "1.0.7", publiee_a: 2, lien: `${APK_LIEN}1.0.7` };
    await veille.passe();
    expect(textes(A)).toEqual([]);
  });

  it("regroupe les mises à jour de la maison : une notification par passage", async () => {
    const veille = fabrique();
    await veille.passe();
    lignes = [...lignes, ligne("update.c", "3.0.0"), ligne("update.d", "4.0.0"), ligne("update.e", "5.0.0")];
    await veille.passe();
    expect(textes(A)).toEqual(["Home Assistant : 3 mises à jour disponibles."]);
    lignes = [...lignes, ligne("update.f", "6.0.0")];
    await veille.passe();
    await veille.passe();
    expect(textes(A)).toEqual(["Home Assistant : 3 mises à jour disponibles.", "Home Assistant : Nom de update.f 6.0.0 est disponible."]);
  });

  it("une nouvelle version d'une entité déjà annoncée est annoncée ; une ignorée ou en cours ne l'est pas", async () => {
    const veille = fabrique();
    await veille.passe();
    lignes = [ligne("update.a", "1.2.0"), ligne("update.b", "2.0.0"), ligne("update.g", "1.0.0", { ignoree: true }), ligne("update.h", "1.0.0", { en_cours: true })];
    await veille.passe();
    expect(textes(A)).toEqual(["Home Assistant : Nom de update.a 1.2.0 est disponible."]);
  });

  it("la maison en panne au premier passage : sa première lecture n'annonce toujours rien", async () => {
    maisonEnPanne = true;
    const veille = fabrique();
    await veille.passe();
    maisonEnPanne = false;
    await veille.passe();
    expect(textes(A)).toEqual([]);
    lignes = [...lignes, ligne("update.c", "3.0.0")];
    await veille.passe();
    expect(textes(A)).toEqual(["Home Assistant : Nom de update.c 3.0.0 est disponible."]);
  });

  it("garde ce qui a été annoncé (mode 600) : rien n'est redit après un redémarrage", async () => {
    const file = join(dossier, "maj-vues.json");
    await fabrique(file).passe();
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ v: 1, igor: "0.67.0", application: "1.0.8", maisonLue: true, maison: { "update.a": "1.1.0", "update.b": "2.0.0" } });
    const apres = fabrique(file);
    await apres.passe();
    expect(textes(A)).toEqual([]);
    igorVue = { ...igorVue, disponible: "0.68.0" };
    await fabrique(file).passe();
    expect(textes(A)).toEqual(["Igor 0.68.0 est disponible."]);
  });

  it("un fichier piégé repart de zéro, sans rien annoncer ni reprendre", async () => {
    const file = join(dossier, "maj-vues.json");
    writeFileSync(file, JSON.stringify({ v: 1, igor: "$(reboot)", application: 12, maisonLue: true, maison: { "light.x": "1", "update.a": "1.1.0", "update.b": { x: 1 } } }));
    await fabrique(file).passe();
    const ecrit = readFileSync(file, "utf8");
    expect(ecrit).not.toMatch(/reboot|light\.x/);
    // Seule update.b était inconnue du fichier : elle seule est annoncée.
    expect(textes(A)).toEqual(["Igor 0.67.0 est disponible.", "L'application Igor 1.0.8 est disponible.", "Home Assistant : Nom de update.b 2.0.0 est disponible."]);
    writeFileSync(file, "pas du json");
    const messagesAvant = textes(A).length;
    await fabrique(file).passe();
    expect(textes(A)).toHaveLength(messagesAvant);
  });

  it("démarre et s'arrête sans rien laisser tourner", () => {
    const veille = fabrique();
    veille.demarre();
    veille.demarre();
    veille.arrete();
    veille.arrete();
  });
});

describe("le journal du site", () => {
  it("écrit une ligne par geste, mode 600, et la relit", () => {
    const file = join(dossier, "maj-journal.jsonl");
    const journal = createMajJournal({ file });
    journal.note({ at: 1, quoi: "igor", par: "Téléphone", id: "0123456789abcdef", de: "0.66.1", vers: "0.67.0" });
    journal.note({ at: 2, quoi: "maison", par: "Téléphone", ids: ["update.a"] });
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l))).toEqual([
      { at: 1, quoi: "igor", par: "Téléphone", id: "0123456789abcdef", de: "0.66.1", vers: "0.67.0" },
      { at: 2, quoi: "maison", par: "Téléphone", ids: ["update.a"] },
    ]);
    const relu = createMajJournal({ file });
    expect(relu.parDe("0123456789abcdef")).toBe("Téléphone");
    expect(relu.parDe("ffffffffffffffff")).toBeUndefined();
    expect(relu.parDe("../x")).toBeUndefined();
  });

  it("ne garde aucun champ en trop, aucun secret, aucune valeur hors forme", () => {
    const file = join(dossier, "maj-journal.jsonl");
    const journal = createMajJournal({ file });
    journal.note({ at: 1, quoi: "igor", par: `Nom\n‮long ${"x".repeat(200)}`, id: "PAS-UN-ID", de: "$(reboot)", vers: "0.67.0", jeton: "a".repeat(32), signature: "secret" } as never);
    journal.note({ at: 2, quoi: "maison", par: "T", ids: ["update.a", "light.salon", "update.../x", 4] } as never);
    journal.note({ at: "hier", quoi: "igor", par: "T" } as never);
    journal.note({ at: 3, quoi: "autre", par: "T" } as never);
    const lues = readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(lues).toHaveLength(2);
    expect(Object.keys(lues[0]).sort()).toEqual(["at", "par", "quoi", "vers"]);
    expect(Array.from(lues[0].par as string).length).toBe(80);
    expect(lues[1].ids).toEqual(["update.a"]);
    expect(readFileSync(file, "utf8")).not.toMatch(/secret|reboot|a{32}|light\.salon/);
    expect(ligneSure(null)).toBeUndefined();
  });

  it("garde 200 lignes, ignore les lignes illisibles, et marche sans fichier", () => {
    const file = join(dossier, "maj-journal.jsonl");
    writeFileSync(file, 'pas du json\n{"at":1,"quoi":"igor","par":"Ancien","id":"0123456789abcdef"}\n{"quoi":"x"}\n');
    const journal = createMajJournal({ file });
    expect(journal.lignes()).toHaveLength(1);
    for (let i = 0; i < 205; i++) journal.note({ at: 10 + i, quoi: "maison", par: "T", ids: ["update.a"] });
    expect(journal.lignes()).toHaveLength(200);
    expect(readFileSync(file, "utf8").trim().split("\n")).toHaveLength(200);
    expect(journal.parDe("0123456789abcdef")).toBeUndefined();
    const memoire = createMajJournal({});
    memoire.note({ at: 1, quoi: "igor", par: "T", id: "0123456789abcdef" });
    expect(memoire.parDe("0123456789abcdef")).toBe("T");
    expect(existsSync(join(dossier, "undefined"))).toBe(false);
  });
});
