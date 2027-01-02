/**
 * « Nouveaux dans la maison » (croquis 249) : quand chaque appareil a été vu pour la première fois. À la première
 * lecture, tout ce qui existe déjà est connu sans date (rien n'inonde la liste) ; ensuite, ce qui apparaît est nouveau
 * pendant 30 jours.
 */
import { chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

export const NOUVEAU_MS = 30 * 86_400_000;

export class AppareilsVus {
  /** entité → quand (0 : là depuis le début). undefined : rien lu encore. */
  private vus: Map<string, number> | undefined;

  constructor(private readonly o: { fichier?: string; now?: () => number } = {}) {
    if (!o.fichier || !existsSync(o.fichier)) return;
    try {
      const f = JSON.parse(readFileSync(o.fichier, "utf8")) as Record<string, unknown>;
      this.vus = new Map(Object.entries(f).filter((e): e is [string, number] => typeof e[1] === "number"));
    } catch { this.vus = undefined; }
  }

  /** Note ce qui est là maintenant ; rend les nouveaux et leur date. Une lecture vide (Home Assistant qui démarre) ne compte pas. */
  noter(entites: readonly string[]): Map<string, number> {
    const t = (this.o.now ?? Date.now)();
    if (entites.length) {
      const premiere = !this.vus;
      const vus = (this.vus ??= new Map());
      const neuves = entites.filter((e) => !vus.has(e));
      neuves.forEach((e) => vus.set(e, premiere ? 0 : t));
      if (neuves.length) this.enregistrer();
    }
    return new Map(entites.flatMap((e) => { const a = this.vus?.get(e) ?? 0; return a > 0 && t - a < NOUVEAU_MS ? [[e, a] as const] : []; }));
  }

  private enregistrer(): void {
    if (!this.o.fichier || !this.vus) return;
    try {
      const neuf = `${this.o.fichier}.neuf`;
      writeFileSync(neuf, JSON.stringify(Object.fromEntries(this.vus)), { mode: 0o600 });
      chmodSync(neuf, 0o600);
      renameSync(neuf, this.o.fichier);
    } catch { /* la liste des nouveaux repartira au prochain démarrage */ }
  }
}
