import { beforeEach, describe, expect, it } from "vitest";
import { createMajMaison, type MajMaisonOptions } from "./maj-maison.js";
import type { SiteState } from "./router.js";

const A = "a".repeat(24), B = "b".repeat(24);
const INSTALL = 1, PROGRESS = 4, BACKUP = 8, NOTES = 16;

const entite = (id: string, state: string, attributes: Record<string, unknown> = {}): SiteState => ({
  entity_id: id, state, last_changed: "", last_updated: "",
  attributes: { installed_version: "1.0.0", latest_version: "1.1.0", in_progress: false, supported_features: INSTALL, ...attributes },
});

let etats: SiteState[];
let appels: Array<{ domain: string; service: string; ids: string[]; data: Record<string, unknown> }>;
let pauses: number[];
let t: number;
let panne: boolean;

const fabrique = (plus: Partial<MajMaisonOptions> = {}) =>
  createMajMaison({
    ha: {
      states: async () => { if (panne) throw new Error("injoignable"); return etats; },
      call: async (domain, service, ids, data) => { appels.push({ domain, service, ids, data }); return undefined; },
    },
    now: () => t,
    pause: async (ms) => { pauses.push(ms); },
    ...plus,
  });
const calme = () => new Promise((r) => setTimeout(r, 5));

beforeEach(() => {
  t = 2_000_000_000_000;
  appels = [];
  pauses = [];
  panne = false;
  etats = [
    entite("update.home_assistant_core_update", "on", { title: "Home Assistant Core", supported_features: INSTALL | BACKUP | NOTES | PROGRESS, installed_version: "2026.11.3", latest_version: "2026.12.0", release_url: "https://example.org/notes" }),
    entite("update.home_assistant_operating_system_update", "on", { title: "Home Assistant Operating System", supported_features: INSTALL | BACKUP }),
    entite("update.home_assistant_supervisor_update", "on", { title: "Home Assistant Supervisor" }),
    entite("update.un_module_update", "on", { title: "Un module", entity_picture: "/api/hassio/addons/abc_module/icon", supported_features: INSTALL | BACKUP }),
    entite("update.une_integration_update", "on", { friendly_name: "Une intégration", entity_picture: "https://brands.home-assistant.io/_/x/icon.png" }),
    entite("update.un_appareil", "on", { friendly_name: "Un appareil", device_class: "firmware" }),
    entite("update.a_jour", "off", { latest_version: "1.0.0" }),
    entite("update.autre_a_jour", "off", { latest_version: "1.0.0" }),
    entite("update.lecture_seule", "on", { supported_features: 0 }),
    entite("light.salon", "on"),
  ];
});

describe("la liste", () => {
  it("ne garde que les update.* à installer ou en cours, triées, et compte les autres", async () => {
    const { lignes, a_jour } = await fabrique().vue();
    expect(a_jour).toBe(2);
    expect(lignes.map((l) => [l.id, l.genre])).toEqual([
      ["update.home_assistant_core_update", "coeur"],
      ["update.home_assistant_operating_system_update", "systeme"],
      ["update.home_assistant_supervisor_update", "superviseur"],
      ["update.un_module_update", "module"],
      ["update.une_integration_update", "integration"],
      ["update.un_appareil", "appareil"],
      ["update.lecture_seule", "autre"],
    ]);
    expect(lignes[0]).toEqual({
      id: "update.home_assistant_core_update", nom: "Home Assistant Core", genre: "coeur", installee: "2026.11.3", nouvelle: "2026.12.0",
      en_cours: false, progression: null, resume: null, lien: "https://example.org/notes",
      installable: true, sauvegarde: true, redemarre: true, notes: true, ignoree: false,
    });
    expect(lignes.find((l) => l.id === "update.lecture_seule")?.installable).toBe(false);
    expect(lignes.find((l) => l.id === "update.un_module_update")).toMatchObject({ redemarre: false, sauvegarde: true, notes: false });
  });

  it("une installation en cours passe devant, avec sa progression", async () => {
    etats.push(entite("update.en_route", "on", { in_progress: true, update_percentage: 41.6 }));
    etats.push(entite("update.en_route_sans_chiffre", "off", { in_progress: true, update_percentage: null }));
    const lignes = await fabrique().liste();
    expect(lignes.slice(0, 2).map((l) => [l.id, l.en_cours, l.progression, l.installable])).toEqual([
      ["update.en_route", true, 42, false],
      ["update.en_route_sans_chiffre", true, null, false],
    ]);
  });

  it("borne et nettoie ce qui vient d'Internet : lien non https, textes longs, caractères cachés", async () => {
    etats = [
      entite("update.piege", "on", {
        title: `Nom‮ piégé ${"x".repeat(300)}`, installed_version: "1".repeat(200), latest_version: 7,
        release_summary: `<b>gras</b>\nligne ${"y".repeat(900)}`, release_url: "javascript:alert(1)",
      }),
      entite("update.http", "on", { release_url: "http://example.org/notes" }),
      entite("update.identifiants", "on", { release_url: "https://moi:secret@example.org/" }),
      entite("update.espace", "on", { release_url: "https://example.org/a b" }),
      entite("update.objet", "on", { release_url: { href: "https://example.org" }, title: { a: 1 }, friendly_name: null }),
    ];
    const lignes = await fabrique().liste();
    const piege = lignes.find((l) => l.id === "update.piege")!;
    expect(Array.from(piege.nom).length).toBe(120);
    expect(piege.nom).not.toContain("‮");
    expect(Array.from(piege.installee!).length).toBe(60);
    expect(piege.nouvelle).toBe("7");
    expect(Array.from(piege.resume!).length).toBe(500);
    expect(piege.resume).not.toContain("\n");
    expect(lignes.map((l) => l.lien)).toEqual([null, null, null, null, null]);
    expect(lignes.find((l) => l.id === "update.objet")?.nom).toBe("update.objet");
  });

  it("ignore ce qui n'a pas la forme d'une entité update", async () => {
    etats = [entite("update.BAD", "on"), entite("update.a/b", "on"), entite("updates.x", "on"), entite("update.", "on"), { entity_id: "update.sans_attributs", state: "on" } as SiteState];
    const lignes = await fabrique().liste();
    expect(lignes.map((l) => l.id)).toEqual(["update.sans_attributs"]);
    expect(lignes[0].installable).toBe(false);
  });

  it("200 lignes au plus", async () => {
    etats = Array.from({ length: 250 }, (_, i) => entite(`update.e${i}`, "on"));
    expect(await fabrique().liste()).toHaveLength(200);
  });

  it("une version ignorée est dite", async () => {
    etats = [entite("update.x", "on", { in_progress: true, skipped_version: "1.1.0" })];
    expect((await fabrique().liste())[0].ignoree).toBe(true);
  });
});

describe("les notes", () => {
  const ask = (recu: unknown) => async (messages: readonly Record<string, unknown>[]) => { demandes.push(...messages); return [recu]; };
  let demandes: Record<string, unknown>[];
  beforeEach(() => { demandes = []; });

  it("demandées à Home Assistant pour une entité listée qui sait les donner, bornées", async () => {
    const notes = await fabrique({ ask: ask(`# Titre\n\n<script>x</script>\u0007${"z".repeat(30_000)}`) }).notes("update.home_assistant_core_update");
    expect(demandes).toEqual([{ type: "update/release_notes", entity_id: "update.home_assistant_core_update" }]);
    expect(Array.from(notes!).length).toBe(20_000);
    expect(notes).toContain("# Titre\n\n<script>");
    expect(notes).not.toContain("\u0007");
  });

  it("inconnue : undefined, sans rien demander", async () => {
    const maison = fabrique({ ask: ask("x") });
    expect(await maison.notes("update.inexistante")).toBeUndefined();
    expect(await maison.notes("light.salon")).toBeUndefined();
    expect(await maison.notes("update.x; drop")).toBeUndefined();
    expect(demandes).toEqual([]);
  });

  it("une entité sans notes : texte vide, sans rien demander", async () => {
    expect(await fabrique({ ask: ask("x") }).notes("update.un_module_update")).toBe("");
    expect(demandes).toEqual([]);
  });

  it("une réponse qui n'est pas un texte : vide", async () => {
    expect(await fabrique({ ask: ask({ html: "<b>" }) }).notes("update.home_assistant_core_update")).toBe("");
    expect(await fabrique({ ask: ask(undefined) }).notes("update.home_assistant_core_update")).toBe("");
  });

  it("Home Assistant ne répond pas : rejette", async () => {
    await expect(fabrique({ ask: async () => { throw new Error("coupé"); } }).notes("update.home_assistant_core_update")).rejects.toThrow();
    await expect(fabrique().notes("update.home_assistant_core_update")).rejects.toThrow();
    panne = true;
    await expect(fabrique({ ask: ask("x") }).notes("update.home_assistant_core_update")).rejects.toThrow();
  });
});

describe("préparer", () => {
  it("rend les lignes dans l'ordre d'installation, et ce qui est refusé", async () => {
    etats.push(entite("update.en_route", "on", { in_progress: true }));
    const pret = await fabrique().preparer(A, [
      "update.home_assistant_core_update", "update.inexistante", "update.home_assistant_operating_system_update", "update.a_jour",
      "update.home_assistant_supervisor_update", "update.un_module_update", "update.lecture_seule", "update.une_integration_update", "update.en_route",
    ]);
    expect(pret).toMatchObject({ ok: true, jeton: expect.stringMatching(/^[0-9a-f]{32}$/), expire_dans_s: 120 });
    if (!pret.ok) return;
    expect(pret.lignes.map((l) => l.id)).toEqual([
      "update.un_module_update", "update.une_integration_update",
      "update.home_assistant_supervisor_update", "update.home_assistant_operating_system_update", "update.home_assistant_core_update",
    ]);
    expect(pret.lignes[4]).toEqual({ id: "update.home_assistant_core_update", nom: "Home Assistant Core", installee: "2026.11.3", nouvelle: "2026.12.0", sauvegarde: true, redemarre: true });
    expect(pret.refusees).toEqual([
      { id: "update.inexistante", raison: "inconnue" },
      { id: "update.a_jour", raison: "à jour" },
      { id: "update.lecture_seule", raison: "non installable" },
      { id: "update.en_route", raison: "en cours" },
    ]);
    expect(appels).toEqual([]);
  });

  it.each([
    ["vide", []],
    ["plus de 30", Array.from({ length: 31 }, (_, i) => `update.e${i}`)],
    ["une entité qui n'est pas update.*", ["light.salon"]],
    ["un service à la place d'une entité", ["update.install"].concat("homeassistant.restart")],
    ["un chemin", ["update.../../x"]],
    ["une majuscule", ["update.Core"]],
    ["un doublon", ["update.un_module_update", "update.un_module_update"]],
    ["pas des textes", [1, null] as unknown as string[]],
    ["pas une liste", "update.un_module_update" as unknown as string[]],
  ])("liste mal formée (%s) : 400", async (_nom, ids) => {
    expect(await fabrique().preparer(A, ids as string[])).toEqual({ ok: false, status: 400, error: "requête refusée" });
  });

  it("rien à installer : 409", async () => {
    expect(await fabrique().preparer(A, ["update.a_jour", "update.inexistante"])).toEqual({ ok: false, status: 409, error: "rien à installer" });
  });

  it("Home Assistant ne répond pas : 502", async () => {
    panne = true;
    expect(await fabrique().preparer(A, ["update.un_module_update"])).toEqual({ ok: false, status: 502, error: "maison injoignable" });
  });

  it("quota : 20 par heure et par appareil", async () => {
    const maison = fabrique();
    for (let i = 0; i < 20; i++) expect((await maison.preparer(A, ["update.un_module_update"])).ok).toBe(true);
    expect(await maison.preparer(A, ["update.un_module_update"])).toEqual({ ok: false, status: 429, error: "too soon" });
    expect((await maison.preparer(B, ["update.un_module_update"])).ok).toBe(true);
  });
});

describe("installer", () => {
  const REFUSE = { ok: false, status: 403, error: "jeton refusé" };
  const pret = async (maison: ReturnType<typeof fabrique>, ids: string[], appareil = A) => {
    const p = await maison.preparer(appareil, ids);
    if (!p.ok) throw new Error(p.error);
    return p.jeton;
  };

  it("lance update.install, et rien d'autre, dans l'ordre, espacé de 2 s, backup seulement si proposé", async () => {
    const maison = fabrique();
    const jeton = await pret(maison, ["update.home_assistant_core_update", "update.une_integration_update", "update.un_module_update"]);
    const lance = await maison.installer(A, jeton, true);
    expect(lance).toEqual({ ok: true, lancees: ["update.une_integration_update", "update.un_module_update", "update.home_assistant_core_update"], refusees: [] });
    await calme();
    expect(appels).toEqual([
      { domain: "update", service: "install", ids: ["update.une_integration_update"], data: {} },
      { domain: "update", service: "install", ids: ["update.un_module_update"], data: { backup: true } },
      { domain: "update", service: "install", ids: ["update.home_assistant_core_update"], data: { backup: true } },
    ]);
    expect(pauses).toEqual([2000, 2000]);
  });

  it("sans sauvegarde demandée : jamais de backup", async () => {
    const maison = fabrique();
    await maison.installer(A, await pret(maison, ["update.un_module_update"]), false);
    await calme();
    expect(appels).toEqual([{ domain: "update", service: "install", ids: ["update.un_module_update"], data: {} }]);
  });

  it("une sauvegarde qui n'est pas exactement true ne compte pas", async () => {
    const maison = fabrique();
    await maison.installer(A, await pret(maison, ["update.un_module_update"]), "oui" as unknown as boolean);
    await calme();
    expect(appels[0].data).toEqual({});
  });

  it("n'attend pas la fin d'une installation", async () => {
    const maison = fabrique({ ha: { states: async () => etats, call: () => new Promise(() => {}) } });
    const lance = await maison.installer(A, await pret(maison, ["update.un_module_update"]), true);
    expect(lance).toMatchObject({ ok: true, lancees: ["update.un_module_update"] });
  });

  it("une installation refusée par Home Assistant ne fait rien tomber, et le journal ne dit que l'entité", async () => {
    const lignes: string[] = [];
    const maison = fabrique({ ha: { states: async () => etats, call: async () => { throw new Error("jeton-secret-de-ha"); } }, log: (l) => lignes.push(l) });
    await maison.installer(A, await pret(maison, ["update.un_module_update"]), true);
    await calme();
    expect(lignes).toHaveLength(1);
    expect(lignes[0]).not.toContain("jeton-secret-de-ha");
  });

  it("la version qui change entre les deux temps : la ligne est refusée, les autres partent", async () => {
    const maison = fabrique();
    const jeton = await pret(maison, ["update.un_module_update", "update.une_integration_update", "update.un_appareil", "update.home_assistant_supervisor_update", "update.home_assistant_core_update"]);
    etats = etats.map((e) =>
      e.entity_id === "update.un_module_update" ? entite(e.entity_id, "on", { ...e.attributes, latest_version: "6.6.6" })
        : e.entity_id === "update.une_integration_update" ? entite(e.entity_id, "off", { ...e.attributes, installed_version: "1.1.0" })
          : e.entity_id === "update.un_appareil" ? entite(e.entity_id, "on", { ...e.attributes, in_progress: true })
            : e.entity_id === "update.home_assistant_supervisor_update" ? entite(e.entity_id, "on", { ...e.attributes, supported_features: 0 })
              : e);
    const lance = await maison.installer(A, jeton, true);
    expect(lance).toEqual({
      ok: true, lancees: ["update.home_assistant_core_update"],
      refusees: [
        { id: "update.un_module_update", raison: "version changée" },
        { id: "update.une_integration_update", raison: "à jour" },
        { id: "update.un_appareil", raison: "en cours" },
        { id: "update.home_assistant_supervisor_update", raison: "version changée" },
      ],
    });
    await calme();
    expect(appels.map((a) => a.ids)).toEqual([["update.home_assistant_core_update"]]);
  });

  it("une entité disparue entre les deux temps n'est jamais appelée", async () => {
    const maison = fabrique();
    const jeton = await pret(maison, ["update.un_module_update"]);
    etats = etats.filter((e) => e.entity_id !== "update.un_module_update");
    expect(await maison.installer(A, jeton, true)).toEqual({ ok: true, lancees: [], refusees: [{ id: "update.un_module_update", raison: "version changée" }] });
    await calme();
    expect(appels).toEqual([]);
  });

  it("jeton faux, rejoué, périmé, d'un autre appareil : 403, rien n'est lancé", async () => {
    const maison = fabrique();
    const jeton = await pret(maison, ["update.un_module_update"]);
    expect(await maison.installer(A, "0".repeat(32), true)).toEqual(REFUSE);
    expect(await maison.installer(A, jeton.toUpperCase(), true)).toEqual(REFUSE);
    expect(await maison.installer(B, jeton, true)).toEqual(REFUSE);
    await calme();
    expect(appels).toEqual([]);
    expect((await maison.installer(A, jeton, true)).ok).toBe(true);
    expect(await maison.installer(A, jeton, true)).toEqual(REFUSE);
    const autre = await pret(maison, ["update.une_integration_update"]);
    t += 120_000;
    expect(await maison.installer(A, autre, true)).toEqual(REFUSE);
    await calme();
    expect(appels).toHaveLength(1);
  });

  it("le jeton d'Igor ne sert pas ici : chaque porte a les siens", async () => {
    const maison = fabrique(), autre = fabrique();
    const jeton = await pret(autre, ["update.un_module_update"]);
    expect(await maison.installer(A, jeton, true)).toEqual(REFUSE);
  });

  it("Home Assistant ne répond pas : 502", async () => {
    const maison = fabrique();
    const jeton = await pret(maison, ["update.un_module_update"]);
    panne = true;
    expect(await maison.installer(A, jeton, true)).toEqual({ ok: false, status: 502, error: "maison injoignable" });
  });

  it("le quota est compté avant d'attendre Home Assistant : sept demandes en même temps, six lancées", async () => {
    let ouvre!: () => void;
    const porte = new Promise<void>((r) => { ouvre = r; });
    let lent = false;
    const maison = fabrique({ ha: {
      states: async () => { if (lent) await porte; return etats; },
      call: async (domain, service, ids, data) => { appels.push({ domain, service, ids, data }); return undefined; },
    } });
    const appareils = Array.from({ length: 7 }, (_, i) => i.toString(16).repeat(24));
    const jetons: string[] = [];
    for (const a of appareils) jetons.push(await pret(maison, ["update.un_module_update"], a));
    lent = true;
    const ensemble = appareils.map((a, i) => maison.installer(a, jetons[i], false));
    ouvre();
    const rendus = await Promise.all(ensemble);
    expect(rendus.filter((r) => r.ok)).toHaveLength(6);
    expect(rendus.filter((r) => !r.ok)).toEqual([{ ok: false, status: 429, error: "too soon" }]);
    await calme();
    expect(appels).toHaveLength(6);
  });

  it("un passage qui ne lance rien (rien à installer, maison injoignable) est rendu au quota", async () => {
    const maison = fabrique();
    const appareils = Array.from({ length: 8 }, (_, i) => i.toString(16).repeat(24));
    const garde = etats;
    for (let i = 0; i < 8; i++) {
      const jeton = await pret(maison, ["update.un_module_update"], appareils[i]);
      if (i % 2) panne = true;
      else etats = etats.filter((e) => e.entity_id !== "update.un_module_update");
      const rendu = await maison.installer(appareils[i], jeton, true);
      expect(rendu).toMatchObject(i % 2 ? { ok: false, status: 502 } : { ok: true, lancees: [] });
      panne = false;
      etats = garde;
    }
    for (let i = 0; i < 6; i++) expect((await maison.installer(appareils[i], await pret(maison, ["update.un_module_update"], appareils[i]), true)).ok).toBe(true);
    expect(await maison.installer(appareils[6], await pret(maison, ["update.un_module_update"], appareils[6]), true)).toEqual({ ok: false, status: 429, error: "too soon" });
  });

  it("quota : 6 par heure, 20 par jour", async () => {
    const maison = fabrique();
    const appareils = Array.from({ length: 8 }, (_, i) => i.toString(16).repeat(24));
    let n = 0;
    const essaie = async () => {
      const appareil = appareils[n++ % appareils.length];
      return maison.installer(appareil, await pret(maison, ["update.un_module_update"], appareil), true);
    };
    for (let i = 0; i < 6; i++) expect((await essaie()).ok).toBe(true);
    expect(await essaie()).toEqual({ ok: false, status: 429, error: "too soon" });
    let faits = 6;
    while (faits < 20) {
      t += 10 * 60_000;
      if ((await essaie()).ok) faits++;
    }
    t += 3_600_000;
    expect(await essaie()).toEqual({ ok: false, status: 429, error: "too soon" });
    t += 86_400_000;
    expect((await essaie()).ok).toBe(true);
    await calme();
    expect(appels).toHaveLength(21);
  });
});
