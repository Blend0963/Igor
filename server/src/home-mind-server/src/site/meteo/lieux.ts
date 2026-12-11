/**
 * Les lieux enregistrés de la météo (contrat § 4.2) : par personne, 12 au plus, un nom nettoyé
 * (contrôles, invisibles et marques bidi retirés, `texteNet`, 60 caractères) et une position au
 * centième (≈ 1 km). Gardés dans `meteo-lieux.json` (mode 600) à côté des données du site, écrit
 * dans un voisin `.tmp` puis renommé, AVANT de changer la mémoire (une écriture ratée ne change rien) ;
 * sans fichier, en mémoire. Les coordonnées ne sortent jamais
 * par `lister` : seules la recherche de la météo et le moteur des moments les lisent (`trouver`).
 */
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync, chmodSync } from "node:fs";
import { texteNet } from "../phone-actions.js";

export const LIEUX_MAX = 12;
export const NOM_LIEU_MAX = 60;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export interface LieuEnregistre { id: string; nom: string; lat: number; lon: number }

const centieme = (x: number) => Math.round(x * 100) / 100;

/** Le nom d'un lieu, nettoyé et coupé ; vide s'il ne reste rien. */
export function nomDeLieu(v: string): string {
  return Array.from(texteNet(v.slice(0, NOM_LIEU_MAX * 8)).replace(/\s+/g, " ").trim()).slice(0, NOM_LIEU_MAX).join("").trim();
}

const sain = (x: unknown): LieuEnregistre | undefined => {
  if (!x || typeof x !== "object") return undefined;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== "string" || !UUID.test(o.id) || typeof o.nom !== "string") return undefined;
  const lat = o.lat, lon = o.lon;
  if (typeof lat !== "number" || typeof lon !== "number" || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return undefined;
  const nom = nomDeLieu(o.nom);
  return nom ? { id: o.id, nom, lat: centieme(lat), lon: centieme(lon) } : undefined;
};

export class LieuxMeteo {
  private readonly parPersonne = new Map<string, LieuEnregistre[]>();
  private readonly fichier?: string;

  constructor(o: { fichier?: string; log?: (l: string) => void }) {
    this.fichier = o.fichier;
    if (!o.fichier || !existsSync(o.fichier)) return;
    try {
      const brut = JSON.parse(readFileSync(o.fichier, "utf8")) as { personnes?: unknown };
      const personnes = brut.personnes && typeof brut.personnes === "object" ? (brut.personnes as Record<string, unknown>) : {};
      for (const personne of Object.keys(personnes)) {
        const l = personnes[personne];
        if (!Array.isArray(l) || personne.length > 64) continue;
        const bons = l.map(sain).filter((x): x is LieuEnregistre => !!x).slice(0, LIEUX_MAX);
        if (bons.length) this.parPersonne.set(personne, bons);
      }
    } catch {
      (o.log ?? console.log)("[meteo] meteo-lieux.json illisible : on repart sans lieux");
    }
  }

  lister(personne: string): Array<{ id: string; nom: string }> {
    return (this.parPersonne.get(personne) ?? []).map((l) => ({ id: l.id, nom: l.nom }));
  }

  trouver(personne: string, id: string): LieuEnregistre | undefined {
    const l = (this.parPersonne.get(personne) ?? []).find((x) => x.id === id);
    return l ? { ...l } : undefined;
  }

  ajouter(personne: string, nom: string, lat: number, lon: number): { ok: true; id: string } | { ok: false; erreur: "trop" | "nom" } {
    const net = nomDeLieu(nom);
    if (!net) return { ok: false, erreur: "nom" };
    const l = this.parPersonne.get(personne) ?? [];
    if (l.length >= LIEUX_MAX) return { ok: false, erreur: "trop" };
    const id = randomUUID();
    // Le fichier d'abord : s'il ne s'écrit pas, rien ne change en mémoire (l'erreur remonte).
    this.ecrire(personne, [...l, { id, nom: net, lat: centieme(lat), lon: centieme(lon) }]);
    return { ok: true, id };
  }

  retirer(personne: string, id: string): boolean {
    const l = this.parPersonne.get(personne) ?? [];
    const reste = l.filter((x) => x.id !== id);
    if (reste.length === l.length) return false;
    this.ecrire(personne, reste);
    return true;
  }

  /** Écrit l'état avec la nouvelle liste de `personne`, puis seulement la pose en mémoire. */
  private ecrire(personne: string, liste: LieuEnregistre[]): void {
    if (this.fichier) {
      const personnes: Record<string, LieuEnregistre[]> = {};
      for (const [p, l] of this.parPersonne) if (p !== personne) personnes[p] = l;
      if (liste.length) personnes[personne] = liste;
      const tmp = `${this.fichier}.tmp`;
      writeFileSync(tmp, JSON.stringify({ v: 1, personnes }), { mode: 0o600 });
      chmodSync(tmp, 0o600);
      renameSync(tmp, this.fichier);
    }
    if (liste.length) this.parPersonne.set(personne, liste);
    else this.parPersonne.delete(personne);
  }
}
