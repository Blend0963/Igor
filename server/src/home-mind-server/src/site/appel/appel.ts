/**
 * L'appel entrant dans la maison (0.90.6, conception « la maison en kit mains-libres » du 14 décembre 2026 dans
 * l'atelier, révisée : le son de l'appel reste sur le téléphone, en haut-parleur).
 *
 * Ne vaut que pour un téléphone `phone: "tout"` du PROPRIÉTAIRE d'Igor, et seulement clé posée
 * (`binary_sensor.igor_cle` à "on") ; clé retirée, rien de tout cela (et ce qui avait été coupé est remis).
 *
 *  - `sonne` : ce qui joue dans la maison est mis en pause (`pauser`, dont le retour remet le son), puis Igor dit
 *    dans les enceintes, par le chemin des annonces de la maison : « Appel de <nom>. Je décroche ? » (« d'un numéro
 *    inconnu » sans nom ; jamais le numéro). Pendant 30 s (`FENETRE_MS`), une phrase de l'oreille ou de la voix de la
 *    maison qui est dans la liste fermée est traitée SANS modèle : oui → `appel_repondre {hautParleur: true}`, non →
 *    `appel_raccrocher`, laisse sonner → rien. Toute autre phrase suit son chemin habituel.
 *  - `en_cours` : le verrou d'appel. Toute demande de l'oreille ou de la voix de la maison reçoit une réponse vide
 *    (Igor muet, il n'agit pas) ; les annonces de la maison sont retenues (site/annonces-maison.ts).
 *  - `aucun` (ou plus de nouvelles : site/phone-bridge.ts `appelDe`) : le son revient comme avant, les annonces
 *    retenues sont dites.
 *
 * Rien de l'appel n'est gardé ni écrit ; le journal dit « appel entrant », « appel en cours », « appel fini » et ce
 * qu'a fait la réponse à la voix, jamais le numéro ni le nom.
 */
import type { AppelTelephone } from "../phone-bridge.js";
import { texteNet } from "../phone-actions.js";

export const FENETRE_MS = 30_000;
/** Le filet : sans nouvelles du téléphone, la sonnerie et l'appel finissent (les mêmes durées que phone-bridge.ts). */
export const SONNE_MAX_MS = 2 * 60_000;
export const EN_COURS_MAX_MS = 4 * 3_600_000;

type Reponse = "oui" | "non" | "laisse";
/** La liste fermée, en mots pliés (sans casse, accents ni ponctuation). */
const PHRASES: Record<string, Reponse> = {
  "oui": "oui", "oui decroche": "oui", "decroche": "oui", "vas y": "oui",
  "non": "non", "refuse": "non", "raccroche": "non",
  "laisse sonner": "laisse", "laisse": "laisse",
};

/** Une phrase pliée : minuscules, sans accents ni ponctuation, « Igor » de tête ou de queue retiré. */
export function plier(texte: string): string {
  return texte.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z]+/g, " ").trim().replace(/^igor\s+/, "").replace(/\s+igor$/, "").trim();
}

export function reponseDite(texte: string): Reponse | undefined {
  return PHRASES[plier(texte)];
}

/** « Appel de Paul. Je décroche ? », « Appel d'Anne… », « Appel d'un numéro inconnu… ». Jamais le numéro. */
export function phraseAppel(nom: string | undefined): string {
  const n = nom ? texteNet(nom).slice(0, 60).trim() : "";
  // Un « nom » qui n'est qu'un numéro (le téléphone n'a pas de contact) : inconnu.
  const qui = !n || !/\p{L}/u.test(n) ? "d'un numéro inconnu" : /^[aeiouyhàâäéèêëîïôöùûü]/i.test(n) ? `d'${n}` : `de ${n}`;
  return `Appel ${qui}. Je décroche ?`;
}

export interface AppelMaisonDeps {
  /** Le propriétaire d'Igor (réglage `proprietaire`). */
  proprietaire: () => string | undefined;
  /** Vrai quand la clé est posée. */
  clePosee: () => boolean;
  /** Une action au téléphone (site/phone-bridge.ts `ask`). */
  demander: (deviceId: string, nom: "appel_repondre" | "appel_raccrocher", args: Record<string, unknown>) => Promise<{ ok: boolean; erreur?: string }>;
  /** Met en pause ce qui joue ; rend de quoi remettre le son (site/appel/maison.ts). */
  pauser?: () => Promise<(() => Promise<void>) | undefined>;
  /** Dit une phrase dans les enceintes, par le chemin des annonces de la maison. */
  annoncer?: (texte: string) => Promise<unknown>;
  /** Le verrou d'appel posé ou levé (les annonces de la maison retenues puis dites). */
  verrou?: (pose: boolean) => void;
  now?: () => number;
  log?: (ligne: string) => void;
}

interface Suivi {
  telephone: string;
  etat: "sonne" | "en_cours";
  /** Jusqu'à quand une réponse à la voix est attendue (0 : plus). */
  fenetre: number;
  /** La pause en cours ; son résultat remet le son. */
  pause: Promise<(() => Promise<void>) | undefined>;
  filet?: ReturnType<typeof setTimeout>;
}

export class AppelMaison {
  private suivi?: Suivi;
  private readonly now: () => number;
  private readonly log: (l: string) => void;

  constructor(private readonly d: AppelMaisonDeps) {
    this.now = d.now ?? Date.now;
    this.log = d.log ?? (() => {});
  }

  /** Un état d'appel reçu d'un téléphone d'Igor (site/phone-bridge.ts `surAppel`). */
  recevoir(device: { id: string; owner?: string }, appel: AppelTelephone): void {
    const proprio = this.d.proprietaire();
    if (!proprio || device.owner !== proprio) return;
    const s = this.suivi;
    if (s && s.telephone !== device.id) return; // un seul appel suivi à la fois
    if (!this.d.clePosee()) {
      if (s) this.finir("clé retirée");
      return;
    }
    if (appel.etat === "aucun") {
      if (s) this.finir("appel fini");
      return;
    }
    if (!s) {
      // Un appel déjà en cours quand on commence à le suivre (pris sur le téléphone) : pause et verrou, sans annonce.
      const pause = this.lancerPause();
      this.suivi = { telephone: device.id, etat: appel.etat, fenetre: appel.etat === "sonne" ? this.now() + FENETRE_MS : 0, pause };
      this.log(appel.etat === "sonne" ? "[appel] appel entrant" : "[appel] appel en cours");
      if (appel.etat === "sonne") {
        const phrase = phraseAppel(appel.nom);
        void pause.then(() => this.suivi?.etat === "sonne" ? this.d.annoncer?.(phrase) : undefined)
          .catch(() => this.log("[appel] l'annonce n'a pas pu être dite"));
      } else this.poserVerrou(true);
    } else if (s.etat === "sonne" && appel.etat === "en_cours") {
      s.etat = "en_cours";
      s.fenetre = 0;
      this.log("[appel] appel en cours");
      this.poserVerrou(true);
    }
    this.armerFilet();
  }

  /**
   * Une phrase entendue par l'oreille ou la voix de la maison. `undefined` : elle suit son chemin habituel ; une
   * chaîne (vide comprise) : c'est la réponse d'Igor, sans modèle.
   */
  entendre(texte: string): string | undefined {
    const s = this.suivi;
    if (!s || !this.d.clePosee()) return undefined;
    if (s.etat === "en_cours") return "";
    if (!s.fenetre || this.now() > s.fenetre) return undefined;
    const r = reponseDite(texte);
    if (!r) return undefined;
    s.fenetre = 0;
    if (r === "laisse") {
      this.log("[appel] réponse à la voix : laisser sonner");
      return "";
    }
    const nom = r === "oui" ? "appel_repondre" : "appel_raccrocher";
    const args = r === "oui" ? { hautParleur: true } : {};
    const tel = s.telephone;
    void this.d.demander(tel, nom, args)
      .then((a) => this.log(`[appel] réponse à la voix : ${r === "oui" ? "décrocher" : "refuser"} → ${a.ok ? "ok" : a.erreur ?? "échec"}`))
      .catch(() => this.log(`[appel] réponse à la voix : ${r === "oui" ? "décrocher" : "refuser"} → échec`));
    return r === "oui" ? "" : "D'accord.";
  }

  /** Vrai pendant un appel en cours suivi, clé posée : l'oreille n'a rien à montrer au mur. */
  muet(): boolean {
    return this.suivi?.etat === "en_cours" && this.d.clePosee();
  }

  /** Pour le bandeau du mur : Igor attend-il « oui / non » à la voix, est-il muet ? */
  pourMur(phoneId: string): { attend: boolean; muet: boolean } {
    const s = this.suivi;
    if (!s || s.telephone !== phoneId || !this.d.clePosee()) return { attend: false, muet: false };
    return { attend: s.etat === "sonne" && !!s.fenetre && this.now() <= s.fenetre, muet: s.etat === "en_cours" };
  }

  private lancerPause(): Promise<(() => Promise<void>) | undefined> {
    const p = (async () => {
      try { return await this.d.pauser?.(); } catch { return undefined; }
    })();
    return p;
  }

  private poserVerrou(pose: boolean): void {
    try { this.d.verrou?.(pose); } catch { /* le verrou ne gêne jamais l'appel */ }
  }

  private armerFilet(): void {
    const s = this.suivi;
    if (!s) return;
    if (s.filet) clearTimeout(s.filet);
    s.filet = setTimeout(() => { if (this.suivi === s) this.finir("plus de nouvelles du téléphone"); }, s.etat === "sonne" ? SONNE_MAX_MS : EN_COURS_MAX_MS);
    s.filet.unref?.();
  }

  private finir(pourquoi: string): void {
    const s = this.suivi;
    if (!s) return;
    this.suivi = undefined;
    if (s.filet) clearTimeout(s.filet);
    this.log(`[appel] ${pourquoi} : le son revient`);
    this.poserVerrou(false);
    void s.pause.then((remettre) => remettre?.()).catch(() => this.log("[appel] le son n'a pas pu être remis"));
  }
}
