/**
 * Ce qui vient d'apparaître : une machine, un conteneur ou un appareil que le propriétaire n'a pas encore enregistré.
 *
 * Le fichier privé `homelab_connus.json` retient ce qui est connu. Au premier relevé d'une source (réseau, Proxmox,
 * Docker), tout ce qu'elle montre est réputé enregistré : pas d'avalanche. Ensuite :
 *  - un élément connu le reste, même absent des mois : le fichier ne s'oublie pas avec la dernière vue ;
 *  - une machine ou un conteneur recréé sous le même nom (et, pour un conteneur, sur le même hôte) n'est pas neuf ; si
 *    l'ancien est toujours là, c'est un second du même nom : il est neuf ;
 *  - un appareil du réseau ne se reconnaît qu'à sa MAC ou à sa clé WireGuard, jamais à son nom, qu'il choisit lui-même ;
 *    connu par sa seule adresse, il n'est pas signalé : l'adresse change ;
 *  - ce que le propriétaire a nommé, rangé ou ajouté sur la page est enregistré.
 */
import { z } from "zod";
import { empreinteId, nomNu, type Corrections, type ElementModele, type Modele, type Sources } from "../mur/machines-modele.js";
import { fichier } from "./fichier.js";

/** Une vraie correction : une entrée vide ne range rien. */
const corrige = (c: Corrections, id: string): boolean => Object.hasOwn(c.elements, id) && Object.keys(c.elements[id]).length > 0;
export const CONNUS_MAX = 5000;
export type Source = "reseau" | "proxmox" | "docker";
const schema = z.object({ v: z.literal(1), sources: z.array(z.enum(["reseau", "proxmox", "docker"])), cles: z.array(z.string().max(200)).max(CONNUS_MAX) });

/** La source qui montre un élément, d'après l'intégration de son appareil. */
export function sourceDe(l: { s: Pick<Sources, "registres"> }): (e: ElementModele) => Source {
  const docker = new Set((l.s.registres?.entites ?? []).filter((x) => x.plateforme === "portainer").map((x) => empreinteId("h", `ha:${x.appareil}`)));
  return (e) => (e.id.startsWith("r_") ? "reseau" : docker.has(e.id) || (e.origine?.type ?? e.type) === "ct" ? "docker" : "proxmox");
}

/** Une seule instance par cœur, tenue par `creerMachines` (mur/machines.ts) : le mur, le PC et le téléphone la partagent. */
export interface Nouveaux {
  /** Les identifiants de ce qui est nouveau, dans l'ordre du modèle. */
  lire(m: Modele, corrections: Corrections, sourceDe: (e: ElementModele) => Source): string[];
  /** Enregistre ces éléments ; rend combien existaient. Lève une erreur si le disque refuse. */
  enregistrer(ids: readonly string[], m: Modele): number;
}

export function creerNouveaux(dataDir: string | undefined, log: (l: string) => void): Nouveaux {
  const f = fichier(dataDir, "homelab_connus.json", schema);
  let memoire: { sources: Set<Source>; cles: Set<string> } | undefined;
  const charger = () => {
    if (memoire) return memoire;
    const lu = f.lire();
    if (lu === "abime") log("[homelab] homelab_connus.json est illisible : ce qui est là maintenant est réputé enregistré");
    memoire = lu && lu !== "abime" ? { sources: new Set(lu.sources), cles: new Set(lu.cles) } : { sources: new Set(), cles: new Set() };
    return memoire;
  };
  const garder = (x: { sources: Set<Source>; cles: Set<string> }): void => {
    // Trop de clés : les plus anciennes d'abord. En pratique, jamais atteint par une maison.
    const cles = [...x.cles].slice(-CONNUS_MAX);
    f.ecrire({ v: 1, sources: [...x.sources], cles });
    memoire = { sources: x.sources, cles: new Set(cles) };
  };
  const clesDe = (e: ElementModele, m: Modele): string[] => {
    const vrai = nomNu(e.origine?.nom ?? e.nom).slice(0, 80), machine = e.id.startsWith("h_");
    const hote = e.hote ? m.elements.find((x) => x.id === e.hote) : undefined, ct = (e.origine?.type ?? e.type) === "ct";
    return [e.id, ...(e.alias ?? []), ...(machine && vrai ? [ct ? `ct:${hote ? nomNu(hote.origine?.nom ?? hote.nom).slice(0, 80) : ""}:${vrai}` : `m:${vrai}`] : [])];
  };
  return {
    lire: (m, corrections, sourceDe) => {
      const avant = charger(), x = { sources: new Set(avant.sources), cles: new Set(avant.cles) }, neufs: string[] = [];
      // Les noms déjà pris par un élément présent et connu par lui-même.
      const parNom = (k: string): boolean => /^(m|ct):/.test(k), pris = new Map<string, string>();
      for (const e of m.elements) { const cles = clesDe(e, m); if (cles.some((k) => !parNom(k) && avant.cles.has(k))) for (const k of cles) if (parNom(k)) pris.set(k, e.id); }
      for (const e of m.elements) {
        if (e.id.startsWith("a_")) continue;
        const cles = clesDe(e, m), source = sourceDe(e);
        const connu = cles.some((k) => x.cles.has(k) && !(parNom(k) && (pris.get(k) ?? e.id) !== e.id)) || cles.some((k) => corrige(corrections, k)) || !avant.sources.has(source);
        // La source n'a pas encore répondu une première fois : on ne sait pas, donc rien n'est neuf ni retenu.
        if (!avant.sources.has(source) && m.sources[source] !== "ok") continue;
        if (connu) for (const k of cles) x.cles.add(k);
        else if (e.id.startsWith("h_") || e.mac || e.vpn) neufs.push(e.id);
      }
      for (const s of ["reseau", "proxmox", "docker"] as const) if (m.sources[s] === "ok") x.sources.add(s);
      if (x.sources.size !== avant.sources.size || x.cles.size !== avant.cles.size) {
        try { garder(x); } catch { memoire = x; }
      }
      return neufs;
    },
    enregistrer: (ids, m) => {
      const avant = charger(), x = { sources: new Set(avant.sources), cles: new Set(avant.cles) }, la = m.elements.filter((e) => ids.includes(e.id));
      for (const e of la) for (const k of clesDe(e, m)) x.cles.add(k);
      if (la.length) garder(x);
      return la.length;
    },
  };
}
