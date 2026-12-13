/**
 * L'écran « Pages » du mur (croquis 130, planche 7) : les pages épinglées sur l'accueil, les favoris et les pages
 * récentes (effacées après 7 jours), gardés par le site (`mur-pages.json`, mode 600), pas par le navigateur.
 *
 * Plus les **pages d'administration de la maison** (pare-feu, home lab…) : réglées côté serveur seulement
 * (`mur_pages_admin` → `MUR_PAGES_ADMIN`, une ligne « Nom|https://adresse »), jamais écrites dans ce dépôt. Elles
 * s'ouvrent dans le VRAI navigateur de l'ordinateur du mur (l'ordre `lien` à l'agent du mur), jamais par le relais de lecture,
 * qui refuse les adresses privées. Leur adresse ne va pas à la page : seulement leur nom et un identifiant.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { adresseAcceptable } from "./fetch-sur.js";

export const RECENTES_MS = 7 * 86_400_000;
export const EPINGLEES_MAX = 12;
export const FAVORIS_MAX = 50;
export const RECENTES_MAX = 50;

export interface PageGardee { id: string; titre: string; url: string; a: number }
export interface PageAdmin { id: string; nom: string; url: string }

export const idPage = (url: string): string => createHash("sha256").update(url).digest("base64url").slice(0, 12);
const titreNet = (t: string, url: string) => t.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) || new URL(url).hostname;

/** Les pages d'administration réglées (adresse https sans identifiant ; nom ≤ 40), 12 au plus. */
export function pagesAdmin(env: NodeJS.ProcessEnv = process.env): PageAdmin[] {
  const out: PageAdmin[] = [];
  for (const ligne of String(env.MUR_PAGES_ADMIN ?? "").split(/[,\n]/)) {
    const i = ligne.indexOf("|");
    if (i < 1) continue;
    const nom = ligne.slice(0, i).replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 40);
    const brut = ligne.slice(i + 1).trim();
    let u: URL;
    try { u = new URL(brut); } catch { continue; }
    if (!nom || u.protocol !== "https:" || u.username || u.password || /\s/.test(brut)) continue;
    out.push({ id: `a${idPage(u.toString())}`, nom, url: u.toString() });
    if (out.length >= 12) break;
  }
  return out;
}

interface Fichier { epinglees: PageGardee[]; favoris: PageGardee[]; recentes: PageGardee[] }

export class PagesMur {
  private d: Fichier = { epinglees: [], favoris: [], recentes: [] };
  constructor(private readonly chemin?: string, private readonly now: () => number = Date.now) {
    if (chemin && existsSync(chemin)) {
      try {
        const o = JSON.parse(readFileSync(chemin, "utf8")) as Partial<Fichier>;
        const lire = (l: unknown) => (Array.isArray(l) ? l : []).filter((p): p is PageGardee => !!p && typeof p.url === "string" && !!adresseAcceptable(p.url) && typeof p.titre === "string" && typeof p.a === "number").map((p) => ({ id: idPage(p.url), titre: titreNet(p.titre, p.url), url: p.url, a: p.a }));
        this.d = { epinglees: lire(o.epinglees).slice(0, EPINGLEES_MAX), favoris: lire(o.favoris).slice(0, FAVORIS_MAX), recentes: lire(o.recentes).slice(0, RECENTES_MAX) };
      } catch { /* illisible : on repart de rien */ }
    }
  }

  private ecrire(): void {
    if (!this.chemin) return;
    const tmp = `${this.chemin}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.d), { mode: 0o600 });
    renameSync(tmp, this.chemin);
  }

  liste(): Fichier {
    const t = this.now();
    this.d.recentes = this.d.recentes.filter((p) => t - p.a < RECENTES_MS);
    return { epinglees: [...this.d.epinglees], favoris: [...this.d.favoris], recentes: [...this.d.recentes] };
  }

  /** Une page vue en mode lecture : en tête des récentes. */
  vue(url: string, titre: string): void {
    if (!adresseAcceptable(url)) return;
    const p = { id: idPage(url), titre: titreNet(titre, url), url, a: this.now() };
    this.d.recentes = [p, ...this.d.recentes.filter((x) => x.id !== p.id)].filter((x) => p.a - x.a < RECENTES_MS).slice(0, RECENTES_MAX);
    try { this.ecrire(); } catch { /* gardé en mémoire */ }
  }

  /** Épingler ou garder en favori (vrai), ou retirer (faux) ; rend faux quand c'est refusé (adresse, trop). */
  regler(ou: "epinglees" | "favoris", url: string, titre: string, garder: boolean): boolean {
    const u = adresseAcceptable(url);
    if (!u) return false;
    const id = idPage(u.toString());
    const liste = this.d[ou].filter((x) => x.id !== id);
    if (garder) {
      if (liste.length >= (ou === "epinglees" ? EPINGLEES_MAX : FAVORIS_MAX)) return false;
      liste.unshift({ id, titre: titreNet(titre, u.toString()), url: u.toString(), a: this.now() });
    }
    this.d[ou] = liste;
    try { this.ecrire(); } catch { /* gardé en mémoire */ }
    return true;
  }

  trouver(id: string): PageGardee | undefined {
    const l = this.liste();
    return [...l.epinglees, ...l.favoris, ...l.recentes].find((p) => p.id === id);
  }
}
