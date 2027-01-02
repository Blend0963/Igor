import { mkdtempSync, readFileSync, statSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { liveDashboards } from "./dashboards.js";
import { DashboardWriter } from "./dashboard-writer.js";
import { Dispositions, REPRISE_TOUTES_LES_MS } from "./dispositions.js";
import { parseRoles } from "./roles.js";
import { entitiesShown, favoritesShown } from "./shown.js";
import type { Dashboard } from "./router.js";

const TABLETTE: Dashboard = { views: [
  { path: "accueil", cards: [{ type: "custom:igor-wall", columns: [{ cards: [
    { type: "custom:igor-tiles-card", tiles: [{ entity: "light.salon" }, { entity: "vacuum.robot" }, { entity: "cover.volet", service: "cover.open_cover" }] },
    { type: "custom:igor-music-card", players: ["media_player.salon"], favorites: [{ media_id: "x://1", media_type: "music" }] },
  ] }] }] },
  { path: "cachee", cards: [{ type: "custom:igor-tiles-card", tiles: [{ entity: "lock.entree" }] }] },
] };
const ROLE = parseRoles({ roles: [{ name: "tablette", device: true, views: ["accueil"], dashboards: ["igor-tablette"] }] })[0];

function banc(o: { tableaux?: Record<string, Dashboard | undefined>; panne?: () => boolean; dossier?: string } = {}) {
  const dossier = o.dossier ?? mkdtempSync(join(tmpdir(), "dispo-"));
  const fichier = join(dossier, "dispositions.json");
  const ha: Record<string, Dashboard | undefined> = o.tableaux ?? { "igor-tablette": TABLETTE, "igor-admin": { views: [{ path: "a" }] } };
  let lectures = 0, t = 1_000_000;
  const journal: string[] = [];
  const ask = async (m: readonly Record<string, unknown>[]) => {
    lectures++;
    if (o.panne?.()) throw new Error("absent");
    return m.map((q) => (q.type === "lovelace/dashboards/list" ? [...Object.keys(ha), "lovelace"].map((url_path) => ({ url_path, title: url_path })) : ha[String(q.url_path)]));
  };
  const avant = liveDashboards(ask, new Map(), 0, () => {});
  const d = new Dispositions({ fichier, ask, avant, now: () => t, log: (l) => journal.push(l) });
  return { d, ha, dossier, fichier, journal, avant, avance: (ms: number) => { t += ms; }, lectures: () => lectures };
}

describe("les dispositions tenues par Igor", () => {
  it("la tablette a exactement les mêmes droits avant et après la reprise", async () => {
    const b = banc();
    const avant = await b.avant(), apres = await b.d.lire();
    expect(b.d.tenues).toBe(true);
    expect([...entitiesShown(apres, ROLE)].sort()).toEqual([...entitiesShown(avant, ROLE)].sort());
    expect([...favoritesShown(apres, ROLE)]).toEqual([...favoritesShown(avant, ROLE)]);
    expect(entitiesShown(apres, ROLE).has("lock.entree")).toBe(false);
    expect(apres.has("lovelace")).toBe(false);
    expect(statSync(b.fichier).mode & 0o777).toBe(0o600);
  });

  it("une fois reprises, Home Assistant n'est plus lu : y supprimer un tableau ne change rien, même après un redémarrage", async () => {
    const b = banc();
    await b.d.lire();
    const n = b.lectures();
    delete b.ha["igor-tablette"];
    b.avance(10 * REPRISE_TOUTES_LES_MS);
    expect((await b.d.lire()).get("igor-tablette")).toEqual({ title: "igor-tablette", ...TABLETTE });
    expect(b.lectures()).toBe(n);
    const encore = banc({ dossier: b.dossier, tableaux: {} });
    expect(entitiesShown(await encore.d.lire(), ROLE).has("light.salon")).toBe(true);
    expect(encore.lectures()).toBe(0);
  });

  it("toute ou rien : un tableau illisible, rien n'est écrit, et l'essai suivant attend sa minute", async () => {
    const b = banc({ tableaux: { "igor-tablette": TABLETTE, "igor-admin": undefined } });
    expect((await b.d.lire()).get("igor-tablette")?.views).toHaveLength(2); // lu dans Home Assistant, comme avant
    expect(b.d.tenues).toBe(false);
    expect(existsSync(b.fichier)).toBe(false);
    expect(await b.d.une("igor-tablette")).toBeUndefined();
    b.ha["igor-admin"] = { views: [{ path: "a" }] };
    await b.d.lire();
    expect(b.d.tenues).toBe(false);
    b.avance(REPRISE_TOUTES_LES_MS);
    await b.d.lire();
    expect(b.d.tenues).toBe(true);
  });

  it("Home Assistant absent au premier démarrage, ou sans aucun tableau : rien n'est écrit", async () => {
    let panne = true;
    const b = banc({ panne: () => panne });
    expect((await b.d.lire()).size).toBe(0);
    expect(existsSync(b.fichier)).toBe(false);
    panne = false; b.avance(REPRISE_TOUTES_LES_MS);
    expect((await b.d.lire()).size).toBe(2);
    const vide = banc({ tableaux: {} });
    await vide.d.lire();
    expect(vide.d.tenues).toBe(false);
  });

  it("un fichier abîmé est gardé tel quel, jamais écrasé", async () => {
    const b = banc();
    writeFileSync(b.fichier, "{cassé");
    const c = banc({ dossier: b.dossier });
    expect((await c.d.lire()).has("igor-tablette")).toBe(true);
    expect(c.d.tenues).toBe(false);
    expect(readFileSync(b.fichier, "utf8")).toBe("{cassé");
  });

  it("l'éditeur écrit ici, garde ses versions et les remet", async () => {
    const b = banc();
    const w = new DashboardWriter({ ask: b.d.ecrire, dir: join(b.dossier, "versions") });
    const depart = (await b.d.une("igor-admin"))!;
    const suite = { ...depart, views: [{ path: "b" }] };
    expect(await w.save("igor-admin", depart, suite)).toEqual({ ok: true });
    expect((await b.d.lire()).get("igor-admin")).toEqual(suite);
    expect(JSON.parse(readFileSync(b.fichier, "utf8")).dispositions["igor-admin"]).toEqual(suite);
    expect((await w.undo("igor-admin", suite)).ok).toBe(true);
    expect((await b.d.une("igor-admin"))!.views).toEqual([{ path: "a" }]);
    expect(await w.save("igor-inconnu", depart, suite)).toEqual({ ok: false, error: "refused" });
    expect(await w.save("igor-admin", depart, { views: [] })).toEqual({ ok: false, error: "refused" });
  });
});
