/**
 * « Maison éteinte » : l'écran du mur et de la tablette.
 *
 * Quand toutes les lumières sont éteintes et tous les volets fermés depuis
 * `delai_s`, l'écran des rôles est éteint ; il se rallume dès qu'une lumière
 * s'allume, qu'un volet se rouvre, que le vidéoprojecteur (`eteints_aussi`)
 * s'allume ou que la clé revient (sur le front : une seule fois). Le tactile
 * du mur meurt avec son écran : ce réveil automatique est le seul possible.
 * Une entité indisponible ou inconnue ne réveille jamais rien.
 *
 * Deux cas seulement éteignent l'écran (décision du 18 décembre 2026) : volets fermés, lumières et
 * vidéoprojecteur éteints (les trois listes doivent être déclarées) ; ou la clé retirée (lue « off ») depuis
 * `cle_retiree_min`, pour l'économie d'énergie. Une clé illisible (« inconnu », Home Assistant injoignable)
 * n'éteint rien et arrête le compte à rebours. Un volet ouvert veut dire que quelqu'un est là.
 *
 * Les règles viennent d'un fichier JSON (par exemple `maison-eteinte.json`
 * dans le dossier de données) : absent ou invalide, la règle est désactivée,
 * sans jamais empêcher le site de démarrer. Les ordres partent par une
 * fonction `order` injectée (`DeviceMessages.order`).
 */

import { readFileSync } from "node:fs";
import { z } from "zod";
import { ENTITE_CLE, etatCle, type EtatCle, type LireEtat } from "../site/mur-types.js";

export const reglesSchema = z.object({
  lumieres: z.array(z.string().min(1)),
  volets: z.array(z.string().min(1)),
  eteints_aussi: z.array(z.string().min(1)).optional(),
  delai_s: z.number().positive().default(120),
  roles: z.array(z.string().min(1)).default(["mur", "tablette"]),
  /** Clé retirée (lue « off ») depuis tant de minutes : écrans éteints. Une clé illisible ne compte pas. */
  cle_retiree_min: z.number().positive().default(5),
  /** Tant que la maison reste éteinte, l'ordre « off » est renouvelé à cette cadence (une tablette hors ligne le rate). */
  /** Le rôle du mur : une lumière qui s'allume le rallume toujours, même éteint à la main (bouton ⏻, « éteins le mur »). */
  role_mur: z.string().min(1).default("mur"),
  relance_min: z.number().positive().default(10),
  /** Entités d'alarme, lues par le régisseur de la toile. */
  alarmes: z.array(z.string().min(1)).optional(),
});

export type ReglesMaison = z.infer<typeof reglesSchema>;
export type Ordre = { to: string; kind: "ecran"; value: "on" | "off" };
type Etats = (id: string) => { state: string } | undefined;

function lire(etats: Etats, id: string): string | undefined {
  try {
    return etats(id)?.state;
  } catch {
    return undefined;
  }
}

/** Le fichier de règles, ou undefined (absent ou invalide). Ne lève jamais. */
export function lireRegles(fichier: string, log: (m: string) => void = () => {}): ReglesMaison | undefined {
  let brut: string;
  try {
    brut = readFileSync(fichier, "utf8");
  } catch {
    log(`[maison-eteinte] ${fichier} absent : règle désactivée`);
    return undefined;
  }
  try {
    const r = reglesSchema.safeParse(JSON.parse(brut));
    if (r.success) return r.data;
    log(`[maison-eteinte] ${fichier} invalide : règle désactivée`);
  } catch {
    log(`[maison-eteinte] ${fichier} illisible : règle désactivée`);
  }
  return undefined;
}

/** Vrai seulement si tout est exactement éteint / fermé ; le reste (unknown, absent…) donne faux. */
export function eteinte(etats: Etats, regles: ReglesMaison): boolean {
  const eteints = regles.eteints_aussi ?? [];
  // Le seul scénario (18 décembre 2026) : volets fermés, lumières et vidéoprojecteur éteints. Il faut donc les trois
  // listes : sans l'une d'elles, la règle ne peut pas le vérifier et n'éteint jamais rien.
  if (regles.lumieres.length === 0 || regles.volets.length === 0 || eteints.length === 0) return false;
  return (
    regles.lumieres.every((id) => lire(etats, id) === "off") &&
    regles.volets.every((id) => lire(etats, id) === "closed") &&
    eteints.every((id) => lire(etats, id) === "off")
  );
}

/** Un signe réel que la maison est réveillée : une lumière allumée, un volet ouvert, un « éteint aussi » allumé. */
export function reveillee(etats: Etats, regles: ReglesMaison): boolean {
  const eteintOuMuet = new Set(["off", "standby", "unavailable", "unknown"]);
  return (
    regles.lumieres.some((id) => lire(etats, id) === "on") ||
    regles.volets.some((id) => ["open", "opening"].includes(lire(etats, id) ?? "")) ||
    (regles.eteints_aussi ?? []).some((id) => {
      const v = lire(etats, id);
      return v !== undefined && !eteintOuMuet.has(v);
    })
  );
}

export class MaisonEteinte {
  private depuis: number | undefined; // début de la période « éteinte »
  private episodeEnvoye = false;
  private derniereExtinction: number | undefined; // l'heure du dernier « off » de la règle (relancé tant que la maison dort)
  private cleDepuis: number | undefined; // début de la période « clé retirée » (off, lue comme telle)
  private clePrecedente: EtatCle | undefined;
  private lumieres = new Map<string, string | undefined>();
  private dernier = new Map<string, "on" | "off">();
  private premier = true;
  private reveilleePrec: boolean | undefined; // le relevé précédent de `reveillee` (le front)
  private demarreeEteinte = false; // la maison était éteinte (ou la clé absente) au premier passage

  constructor(
    private readonly regles: ReglesMaison,
    private readonly now: () => number = Date.now,
  ) {}

  /** Depuis quand la maison est éteinte (ms), ou undefined : lu par l'écran Nuit du mur (site/mur/nuit.ts). */
  get eteinteDepuis(): number | undefined {
    return this.depuis;
  }

  /** Vrai tant que la règle a éteint les écrans et que la maison ne s'est pas réveillée depuis (lu par jobs/ecran-nuit.ts). */
  get ecransEteints(): boolean {
    return this.depuis !== undefined && this.regles.roles.some((r) => this.dernier.get(r) === "off");
  }

  private envoyer(sorties: Ordre[], to: string, value: "on" | "off"): void {
    if (this.dernier.get(to) === value) return;
    this.dernier.set(to, value);
    sorties.push({ to, kind: "ecran", value });
  }

  tick(etats: Etats, cle: EtatCle): Ordre[] {
    const t = this.now();
    const sorties: Ordre[] = [];
    const roles = this.regles.roles;

    // Allumage : une lumière passe de off à on, ou la clé revient.
    let reveil = false;
    let lumiereAllumee = false;
    for (const id of this.regles.lumieres) {
      const avant = this.lumieres.get(id);
      const maintenant = lire(etats, id);
      if (avant === "off" && maintenant === "on") { reveil = true; lumiereAllumee = true; }
      this.lumieres.set(id, maintenant);
    }
    // Un volet rouvert, le vidéoprojecteur allumé (ou une lumière) : le front de « réveillée ».
    const eveil = reveillee(etats, this.regles);
    if (eveil && this.reveilleePrec === false) reveil = true;
    this.reveilleePrec = eveil;
    if (cle === "on" && this.clePrecedente !== undefined && this.clePrecedente !== "on") reveil = true;
    this.clePrecedente = cle;

    // Clé retirée : seulement un « off » lu (pas « inconnu »).
    if (cle === "off") this.cleDepuis ??= t;
    else this.cleDepuis = undefined;

    // Maison éteinte.
    const vide = eteinte(etats, this.regles);
    if (this.premier) {
      this.premier = false;
      this.demarreeEteinte = vide || cle !== "on";
    }
    if (!vide) {
      this.depuis = undefined;
      this.episodeEnvoye = false;
      this.derniereExtinction = undefined;
    } else this.depuis ??= t;

    if (reveil) {
      // Allumer une lumière = la maison est éveillée : le mur se rallume aussi quand il a été éteint à la main
      // (15 déc. 2026). Pas de règle d'horloge : « la nuit » veut dire ici maison éteinte, et une lumière allumée y met fin.
      if (lumiereAllumee) {
        const mur = this.regles.role_mur;
        if (roles.includes(mur)) this.dernier.set(mur, "off"); // la boucle ci-dessous envoie le « on »
        else { this.dernier.set(mur, "on"); sorties.push({ to: mur, kind: "ecran", value: "on" }); }
      }
      // On ne rallume que ce que nous avons éteint (pas de « on » à chaque redémarrage). Si le site a
      // démarré maison éteinte, les écrans ont pu être éteints avant lui : un rôle jamais commandé compte aussi.
      for (const r of roles) {
        const d = this.dernier.get(r);
        if (d === "off" || (d === undefined && this.demarreeEteinte)) this.envoyer(sorties, r, "on");
      }
      return sorties;
    }

    if (vide && !this.episodeEnvoye && this.depuis !== undefined && t - this.depuis >= this.regles.delai_s * 1000) {
      this.episodeEnvoye = true;
      this.derniereExtinction = t;
      for (const r of roles) this.envoyer(sorties, r, "off");
    } else if (vide && this.episodeEnvoye && this.derniereExtinction !== undefined && t - this.derniereExtinction >= this.regles.relance_min * 60_000) {
      // Un ordre ne vit que 2 minutes dans la file d'un appareil : une tablette dont le flux était fermé (veille
      // d'Android) ne l'a jamais reçu. Tant que la maison dort, on le redit, sans rien rallumer.
      this.derniereExtinction = t;
      for (const r of roles) {
        this.dernier.delete(r);
        this.envoyer(sorties, r, "off");
      }
    }
    if (this.cleDepuis !== undefined && t - this.cleDepuis >= this.regles.cle_retiree_min * 60_000) {
      for (const r of roles) this.envoyer(sorties, r, "off");
    }
    return sorties;
  }
}

export function demarrerMaisonEteinte(o: {
  fichier: string;
  readState: LireEtat;
  order: (to: string, o: { kind: "ecran"; value: "on" | "off" }) => unknown;
  abonner?: (f: () => void) => () => void;
  intervalleMs?: number;
  log?: (m: string) => void;
}): { arreter(): void; eteinteDepuis(): number | undefined; ecransEteints(): boolean } | undefined {
  const log = o.log ?? ((m: string) => console.log(m));
  let regles: ReglesMaison | undefined;
  try {
    regles = lireRegles(o.fichier, log);
  } catch {
    return undefined;
  }
  if (!regles) return undefined;
  const moteur = new MaisonEteinte(regles);

  const tick = (): void => {
    try {
      const cle = etatCle(o.readState, ENTITE_CLE);
      for (const ordre of moteur.tick(o.readState, cle)) {
        log(`[maison-eteinte] écran ${ordre.value} pour ${ordre.to}`);
        try {
          const r = o.order(ordre.to, { kind: ordre.kind, value: ordre.value });
          if (r && typeof (r as Promise<unknown>).catch === "function") (r as Promise<unknown>).catch(() => {});
        } catch (e) {
          log(`[maison-eteinte] ordre refusé : ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    } catch (e) {
      log(`[maison-eteinte] tick en échec : ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const timer = setInterval(tick, o.intervalleMs ?? 15_000);
  timer.unref?.();
  let desabonner: (() => void) | undefined;
  try {
    desabonner = o.abonner?.(tick);
  } catch {
    desabonner = undefined;
  }
  tick();
  log("[maison-eteinte] règle active");
  return {
    eteinteDepuis: () => moteur.eteinteDepuis,
    ecransEteints: () => moteur.ecransEteints,
    arreter() {
      clearInterval(timer);
      try {
        desabonner?.();
      } catch {
        /* rien */
      }
    },
  };
}
