/**
 * Les dispositions (croquis 249) : ce que montrent la page Maison du téléphone, la tablette et les autres écrans,
 * tenu par Igor dans UN fichier (`dispositions.json`, 600, écriture atomique), et plus par les tableaux de Home Assistant.
 *
 * Au premier démarrage, les tableaux « igor-… » de Home Assistant sont repris tels quels, une fois. La reprise est
 * toute ou rien : un seul tableau illisible et rien n'est écrit, on continue de lire Home Assistant et on réessaie plus
 * tard (sinon la tablette, dont les droits SONT ce que montre sa vue, en perdrait sans que personne ne l'ait voulu).
 * Ensuite Home Assistant n'est plus jamais lu ici : y changer ou y supprimer un tableau ne change plus rien.
 *
 * Rend la même chose que `liveDashboards` (site/dashboards.ts) : les droits (shown.ts), l'éditeur, les sources des
 * lecteurs et l'application continuent sans le savoir. `ecrire` a la forme d'une question à Home Assistant
 * (`lovelace/config/save`) pour que DashboardWriter garde ses versions et son annulation comme avant.
 */
import { chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import type { LiveDashboards } from "./dashboards.js";
import type { HaAsk } from "./ha-ws.js";
import type { Dashboard } from "./router.js";

const NOM = /^igor-[a-z0-9-]{1,40}$/;
export const REPRISE_TOUTES_LES_MS = 60_000;

interface Fichier { v: 1; repris: number; dispositions: Record<string, Dashboard> }

export interface DispositionsOptions {
  fichier: string;
  /** Home Assistant, pour la reprise seulement. */
  ask: HaAsk;
  /** Les fichiers de secours : ils complètent ce que Home Assistant n'a pas. */
  secours?: ReadonlyMap<string, Dashboard>;
  /** Tant que la reprise n'est pas faite : les tableaux de Home Assistant, comme avant. */
  avant: LiveDashboards;
  now?: () => number;
  log?: (ligne: string) => void;
}

const lisible = (d: unknown): d is Dashboard => !!d && typeof d === "object" && Array.isArray((d as Dashboard).views) && (d as Dashboard).views.length > 0;

export class Dispositions {
  private garde: ReadonlyMap<string, Dashboard> | undefined;
  private essaiA = -Infinity;
  private reprise: Promise<void> | undefined;
  /** Le fichier existe mais ne se lit pas : ne jamais l'écraser par une reprise. */
  private abime = false;
  private readonly now: () => number;
  private readonly log: (l: string) => void;

  constructor(private readonly o: DispositionsOptions) {
    this.now = o.now ?? Date.now;
    this.log = o.log ?? (() => {});
    if (!existsSync(o.fichier)) return;
    try {
      const f = JSON.parse(readFileSync(o.fichier, "utf8")) as Partial<Fichier>;
      const tous = Object.entries(f.dispositions ?? {});
      if (f.v !== 1 || !tous.length || !tous.every(([n, d]) => NOM.test(n) && lisible(d))) throw new Error("forme inattendue");
      this.garde = new Map(tous);
    } catch (e) {
      this.abime = true;
      this.log(`[dispositions] fichier illisible, gardé tel quel : lecture dans Home Assistant (${e instanceof Error ? e.message : "?"})`);
    }
  }

  /** La reprise est faite : Igor tient ses dispositions. */
  get tenues(): boolean { return !!this.garde; }

  /** Toutes les dispositions, comme `liveDashboards`. */
  readonly lire: LiveDashboards = Object.assign(
    async (): Promise<ReadonlyMap<string, Dashboard>> => {
      if (!this.garde) await this.reprendre();
      return this.garde ?? this.o.avant();
    },
    { invalidate: () => { if (!this.garde) this.o.avant.invalidate(); } },
  );

  /** Une disposition entière, pour l'éditer ; aucune tant que la reprise n'est pas faite (on n'édite plus Home Assistant). */
  async une(nom: string): Promise<Dashboard | undefined> {
    await this.lire();
    return this.garde?.get(nom);
  }

  /** L'écriture de DashboardWriter : une disposition connue, remplacée. Un refus rend undefined, comme Home Assistant. */
  readonly ecrire: HaAsk = async (messages) => messages.map((m) => {
    const nom = m.url_path;
    if (m.type !== "lovelace/config/save" || typeof nom !== "string" || !this.garde?.has(nom) || !lisible(m.config)) return undefined;
    const suite = new Map(this.garde).set(nom, structuredClone(m.config));
    try { this.poser(suite); } catch { return undefined; }
    return null;
  });

  private async reprendre(): Promise<void> {
    if (this.abime || (!this.reprise && this.now() - this.essaiA < REPRISE_TOUTES_LES_MS)) return;
    this.essaiA = this.now();
    await (this.reprise ??= this.copier().finally(() => { this.reprise = undefined; }));
  }

  private async copier(): Promise<void> {
    try {
      const [liste] = (await this.o.ask([{ type: "lovelace/dashboards/list" }])) as [{ url_path?: string; title?: string }[] | undefined];
      if (!Array.isArray(liste)) throw new Error("liste non lue");
      const miens = liste.filter((d) => typeof d.url_path === "string" && NOM.test(d.url_path));
      if (!miens.length) throw new Error("aucun tableau d'Igor");
      const lus = await this.o.ask(miens.map((d) => ({ type: "lovelace/config", url_path: d.url_path })));
      const suite = new Map<string, Dashboard>(this.o.secours ?? []);
      miens.forEach((d, i) => {
        const c = lus[i];
        if (!lisible(c)) throw new Error(`${d.url_path} non lu`);
        suite.set(d.url_path!, c.title === undefined && d.title ? { title: d.title, ...c } : c);
      });
      this.poser(suite);
      this.log(`[dispositions] reprises de Home Assistant, une fois : ${[...suite.keys()].join(", ")}`);
    } catch (e) {
      this.log(`[dispositions] reprise remise à plus tard (${e instanceof Error ? e.message : "?"})`);
    }
  }

  private poser(suite: ReadonlyMap<string, Dashboard>): void {
    const neuf = `${this.o.fichier}.neuf`;
    const f: Fichier = { v: 1, repris: this.now(), dispositions: Object.fromEntries(suite) };
    writeFileSync(neuf, JSON.stringify(f), { mode: 0o600 });
    chmodSync(neuf, 0o600);
    renameSync(neuf, this.o.fichier);
    this.garde = suite;
  }
}
