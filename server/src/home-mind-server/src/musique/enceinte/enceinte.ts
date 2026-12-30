/**
 * « Autoradio », une enceinte de Music Assistant (conception du 29 décembre 2026). Music Assistant commande un
 * Squeezelite ([Slim]) ; l'autoradio reçoit les ordres par le site et dit ce qu'il joue vraiment. Une seule voiture à
 * la fois. L'enceinte n'existe chez Music Assistant que tant qu'un autoradio écoute, plus [GRACE_MS] : un tunnel routier ne
 * vide pas la file.
 */
import { createHash } from "node:crypto";
import { NOM_ENCEINTE } from "../lecteur.js";
import { Morceau } from "./morceau.js";
import { cheminDe, PORT_SLIM, Slim, type Mesure, type OrdreSlim } from "./slim.js";

export const GRACE_MS = 180_000;
const RELANCE_MS = [2_000, 5_000, 15_000, 60_000];

export type OrdreEnceinte =
  | { t: "jouer"; id: string; auto: boolean; suite: boolean }
  | { t: "pause" } | { t: "lecture" } | { t: "stop" }
  | { t: "volume"; v: number }
  /** À l'ouverture du flux : ce qui doit être en main. L'autoradio garde ce qu'il a déjà. */
  | { t: "reprise"; ids: string[]; lecture: boolean; ms: number; volume: number; relie: boolean }
  | { t: "relie"; oui: boolean };

export const QUOI = ["pret", "joue", "charge", "pause", "reprise", "fin", "erreur", "position"] as const;
export type Quoi = (typeof QUOI)[number];

/** L'adresse de l'enceinte chez Music Assistant : inventée, stable pour un même appareil (elle porte ses réglages). */
export const macDe = (appareil: string): Buffer => {
  const h = createHash("sha256").update(`igor-enceinte:${appareil}`).digest().subarray(0, 6);
  h[0] = (h[0] & 0xfc) | 0x02;
  return h;
};
export const macTexte = (m: Buffer): string => [...m].map((o) => o.toString(16).padStart(2, "0")).join(":");

/** L'hôte de Music Assistant : le réglage, sinon la machine de Home Assistant (l'add-on partage son réseau). */
export function serveurSlim(reglage: string | undefined, haUrl: string | undefined): { hote: string; port: number } | undefined {
  const r = (reglage ?? "").trim();
  const m = /^([A-Za-z0-9.-]{1,120})(?::(\d{1,5}))?$/.exec(r);
  const port = m?.[2] ? Number(m[2]) : PORT_SLIM;
  if (m) return port >= 1 && port <= 65_535 ? { hote: m[1], port } : undefined;
  if (r) return undefined;
  try { return haUrl ? { hote: new URL(haUrl).hostname, port: PORT_SLIM } : undefined; } catch { return undefined; }
}

export interface EnceinteDeps {
  serveur: () => { hote: string; port: number } | undefined;
  log: (l: string) => void;
  now?: () => number;
  graceMs?: number;
}

export class Enceinte {
  private slim?: Slim;
  private appareil?: string;
  private ecoute?: (o: OrdreEnceinte) => void;
  /** Le morceau en cours, puis le suivant : jamais plus de deux. */
  private morceaux: Morceau[] = [];
  private numero = 0;
  private lecture = false;
  private volume = 1;
  private relie = false;
  private ms = 0;
  private msA = 0;
  private charges = new Set<string>();
  private grace?: ReturnType<typeof setTimeout>;
  private relance?: ReturnType<typeof setTimeout>;
  private chutes = 0;
  private readonly now: () => number;

  constructor(private readonly d: EnceinteDeps) { this.now = d.now ?? Date.now; }

  get mac(): string | undefined { return this.appareil ? macTexte(macDe(this.appareil)) : undefined; }

  /** Un autoradio écoute les ordres ; rend de quoi arrêter. Un nouveau flux du même appareil remplace l'ancien. */
  branche(appareil: string, ecoute: (o: OrdreEnceinte) => void): () => void {
    clearTimeout(this.grace);
    if (this.appareil !== appareil) { this.coupe(); this.appareil = appareil; }
    this.ecoute = ecoute;
    ecoute({ t: "reprise", ids: this.morceaux.map((m) => m.id), lecture: this.lecture, ms: Math.round(this.position()), volume: this.volume, relie: this.relie });
    if (!this.slim) { this.chutes = 0; this.ouvre(); }
    return () => {
      if (this.ecoute !== ecoute) return;
      this.ecoute = undefined;
      this.grace = setTimeout(() => this.coupe(), this.d.graceMs ?? GRACE_MS);
      this.grace.unref?.();
    };
  }

  morceau(appareil: string, id: string): Morceau | undefined {
    return appareil === this.appareil ? this.morceaux.find((m) => m.id === id) : undefined;
  }

  /** Ce que l'autoradio dit ; un morceau déjà remplacé ne compte plus. */
  dit(appareil: string, id: string, quoi: Quoi, ms?: number): boolean {
    if (appareil !== this.appareil || !this.slim) return false;
    const i = this.morceaux.findIndex((m) => m.id === id);
    if (i < 0) return false;
    if (quoi === "joue" && i > 0) this.oublie(i);
    if (ms !== undefined && (i === 0 || quoi === "joue")) { this.ms = ms; this.msA = this.now(); }
    switch (quoi) {
      case "pret": this.slim.dit("STMl"); break;
      case "joue": this.lecture = true; this.msA = this.now(); this.slim.dit("STMs"); break;
      // Le morceau est entier dans l'autoradio : Music Assistant peut donner le suivant.
      case "charge": if (!this.charges.has(id)) { this.charges.add(id); this.slim.dit("STMd"); } break;
      case "pause": this.fige(); this.slim.dit("STMp"); break;
      case "reprise": this.lecture = true; this.msA = this.now(); this.slim.dit("STMr"); break;
      case "fin": if (i === this.morceaux.length - 1) { this.fige(); this.vide(); this.slim.dit("STMu"); } break;
      case "erreur": this.slim.dit("STMn"); break;
      case "position": break;
    }
    return true;
  }

  coupe(): void {
    clearTimeout(this.grace);
    clearTimeout(this.relance);
    this.slim?.quitte();
    this.slim = undefined;
    this.relie = false;
    this.vide();
    this.lecture = false;
    this.appareil = undefined;
    this.ecoute = undefined;
  }

  private ouvre(): void {
    // Une seule liaison : l'autoradio qui revient pendant l'attente d'une relance la remplace.
    clearTimeout(this.relance);
    if (this.slim) return;
    const s = this.d.serveur();
    if (!s || !this.appareil) { this.d.log("[enceinte] Music Assistant n'est pas réglé"); return; }
    const slim: Slim = new Slim(s.hote, s.port, macDe(this.appareil), NOM_ENCEINTE, {
      ordre: (o) => { if (this.slim === slim) this.ordre(o, s.hote); },
      mesure: () => this.mesure(),
      tombe: (raison) => {
        if (this.slim !== slim) return;
        this.slim = undefined;
        if (this.relie) { this.relie = false; this.envoie({ t: "relie", oui: false }); }
        // Le journal ne dit pas l'adresse, et une seule fois par série de chutes.
        if (this.chutes === 0) this.d.log(`[enceinte] Music Assistant ne répond pas (${raison})`);
        this.relance = setTimeout(() => this.ouvre(), RELANCE_MS[Math.min(this.chutes++, RELANCE_MS.length - 1)]);
        this.relance.unref?.();
      },
    });
    this.slim = slim;
  }

  private ordre(o: OrdreSlim, hote: string): void {
    if (!this.relie) {
      this.relie = true;
      this.chutes = 0;
      this.d.log("[enceinte] reliée à Music Assistant");
      this.envoie({ t: "relie", oui: true });
    }
    switch (o.t) {
      // Dans la voiture, le son se règle au volant : une enceinte neuve de Music Assistant (20 %) jouerait à peine. Zéro reste le silence.
      case "volume": this.volume = o.v > 0 ? 1 : 0; return this.envoie({ t: "volume", v: this.volume });
      case "pause": this.fige(); return this.envoie({ t: "pause" });
      case "lecture": this.lecture = true; this.msA = this.now(); return this.envoie({ t: "lecture" });
      case "vide": case "stop":
        this.vide();
        this.lecture = false;
        this.envoie({ t: "stop" });
        this.slim?.dit("STMf");
        return;
      case "morceau": {
        const chemin = cheminDe(o.requete);
        this.slim?.dit("STMc");
        if (!chemin) { this.slim?.dit("STMn"); return; }
        // Toujours chez Music Assistant, à la machine à qui l'on parle : l'adresse écrite dans l'ordre n'est pas suivie.
        const slim = this.slim;
        const m = new Morceau(`${this.now().toString(36)}-${++this.numero}`, hote, o.port, chemin, o.auto, (texte) => { if (this.slim === slim) slim?.entete(texte); });
        while (this.morceaux.length > 1) this.morceaux.pop()!.libere();
        this.morceaux.push(m);
        this.lecture ||= o.auto;
        return this.envoie({ t: "jouer", id: m.id, auto: o.auto, suite: this.morceaux.length > 1 });
      }
    }
  }

  private envoie(o: OrdreEnceinte): void { this.ecoute?.(o); }

  private position(): number { return this.lecture && this.morceaux.length ? this.ms + (this.now() - this.msA) : this.ms; }
  private mesure(): Mesure { return { octets: this.morceaux[0]?.total ?? 0, ms: this.position() }; }
  private fige(): void { this.ms = this.position(); this.lecture = false; }

  private oublie(n: number): void {
    for (const m of this.morceaux.splice(0, n)) { m.libere(); this.charges.delete(m.id); }
    this.ms = 0;
    this.msA = this.now();
  }
  private vide(): void { this.oublie(this.morceaux.length); }
}
