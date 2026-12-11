/**
 * La synchronisation de l'agenda avec Nextcloud (CalDAV), dans les deux sens.
 *
 * Un tour, pour la personne réglée (`agenda_personne`, sinon le propriétaire) :
 *  1. la liste des calendriers d'événements de Nextcloud : un nouveau devient un calendrier
 *     « nextcloud » d'Igor (modifiable d'office seulement « Personnel », et jamais s'il est en
 *     lecture seule chez Nextcloud) ; un calendrier disparu de Nextcloud part d'ici ;
 *  2. ce qu'Igor a changé part d'abord : PUT avec If-Match (ou If-None-Match pour un nouveau),
 *     DELETE avec If-Match. Un conflit (412) : Nextcloud gagne, la version d'Igor est gardée
 *     30 jours (`Agenda.garderConflit`). Un refus (403) : pareil, et le calendrier passe en lecture ;
 *  3. puis, si l'étiquette du calendrier a changé (ou si Igor vient d'y écrire), les étiquettes de
 *     ses événements : ce qui est nouveau ou changé est relu par lots, ce qui a disparu est effacé.
 *
 * Hors ligne, rien n'est perdu : les changements d'Igor restent « à envoyer » et partent au tour
 * suivant. Le journal dit le nombre d'événements et les erreurs, jamais un titre ni un mot de passe.
 */
import { randomUUID } from "node:crypto";
import { AgendaErreur, type Agenda, type Calendrier, type Evenement } from "./agenda.js";
import { CalDavErreur, type CalDav, type CalendrierDistant } from "./caldav.js";
import { lireIcs } from "./ical.js";

export interface ReglageSynchro {
  dav: CalDav;
  personne: string;
}

export interface SynchroOptions {
  agenda: Agenda;
  /** Le client et la personne, ou undefined tant que Nextcloud n'est pas réglé. */
  reglage: () => ReglageSynchro | undefined;
  log: (line: string) => void;
  now?: () => number;
}

export interface EtatSynchro {
  etat: "non_reglee" | "ok" | "erreur";
  /** La fin du dernier tour (ms). */
  a?: number;
  erreur?: string;
}

/** Un calendrier « Personnel » de Nextcloud est modifiable d'office ; les autres se cochent. */
const PERSONNEL = /\/personal\/$/;
/** Une étiquette inconnue : jamais égale à celle de Nextcloud (toujours entre guillemets), donc relue. */
const INCONNUE = "?";

export class Synchro {
  private enCours?: Promise<void>;
  private dernier: EtatSynchro = { etat: "non_reglee" };
  private minuteur?: NodeJS.Timeout;
  private bientotT?: NodeJS.Timeout;
  private arrete = false;
  private readonly now: () => number;

  constructor(private readonly o: SynchroOptions) {
    this.now = o.now ?? Date.now;
  }

  etat(): EtatSynchro {
    return { ...this.dernier };
  }

  /** Un tour ; deux demandes en même temps n'en font qu'un. */
  tourner(): Promise<void> {
    if (!this.enCours) this.enCours = this.tour().finally(() => { this.enCours = undefined; });
    return this.enCours;
  }

  /** Un tour dans quelques secondes (après un changement d'Igor), un seul pour plusieurs changements. */
  bientot(ms = 3000): void {
    if (this.arrete) return;
    clearTimeout(this.bientotT);
    this.bientotT = setTimeout(() => void this.tourner(), ms);
    this.bientotT.unref?.();
  }

  /** Un tour toutes les `minutes()` minutes (relu à chaque tour), le premier tout de suite. */
  demarrer(minutes: () => number): void {
    this.arrete = false;
    const suivant = () => {
      if (this.arrete) return;
      const m = Math.max(1, Math.min(60, Math.round(minutes()) || 5));
      this.minuteur = setTimeout(() => void this.tourner().finally(suivant), m * 60_000);
      this.minuteur.unref?.();
    };
    void this.tourner().finally(suivant);
  }

  arreter(): void {
    this.arrete = true;
    clearTimeout(this.minuteur);
    clearTimeout(this.bientotT);
  }

  private async tour(): Promise<void> {
    const r = this.o.reglage();
    if (!r) {
      this.dernier = { etat: "non_reglee" };
      return;
    }
    const bilan = { recus: 0, envoyes: 0, effaces: 0, conflits: 0 };
    try {
      const distants = await r.dav.calendriers();
      const locaux = this.calendriersAJour(r.personne, distants);
      for (const { local, distant } of locaux) {
        const ecrit = await this.envoyer(r.dav, local, bilan);
        await this.recevoir(r.dav, r.personne, local, distant, ecrit, bilan);
      }
      this.dernier = { etat: "ok", a: this.now() };
      if (bilan.recus || bilan.envoyes || bilan.effaces || bilan.conflits) {
        this.o.log(`[agenda] Nextcloud : ${bilan.recus} reçu(s), ${bilan.envoyes} envoyé(s), ${bilan.effaces} effacé(s), ${bilan.conflits} conflit(s)`);
      }
    } catch (e) {
      const erreur = e instanceof CalDavErreur ? e.message : "erreur inattendue";
      if (this.dernier.etat !== "erreur" || this.dernier.erreur !== erreur) this.o.log(`[agenda] Nextcloud : ${erreur}`);
      this.dernier = { etat: "erreur", a: this.now(), erreur };
    }
  }

  /** Les calendriers d'Igor pour ceux de Nextcloud (créés, mis en lecture seule, retirés). */
  private calendriersAJour(personne: string, distants: CalendrierDistant[]): Array<{ local: Calendrier; distant: CalendrierDistant }> {
    const a = this.o.agenda;
    const parHref = new Map(a.calendriers(personne).filter((c) => c.sorte === "nextcloud" && c.href).map((c) => [c.href!, c]));
    const out: Array<{ local: Calendrier; distant: CalendrierDistant }> = [];
    for (const d of distants) {
      let local = parHref.get(d.href);
      parHref.delete(d.href);
      if (!local) {
        try {
          local = a.creerCalendrier(personne, { nom: d.nom, couleur: d.couleur, sorte: "nextcloud", href: d.href, ecriture: d.ecriture && PERSONNEL.test(d.href) });
        } catch (e) {
          if (e instanceof AgendaErreur) {
            this.o.log(`[agenda] Nextcloud : un calendrier de plus ignoré (${e.message})`);
            continue;
          }
          throw e;
        }
      } else if (local.ecriture && !d.ecriture) {
        local = a.reglerCalendrier(personne, local.id, { ecriture: false });
      }
      out.push({ local, distant: d });
    }
    // Disparus de Nextcloud : retirés d'ici, avec leurs événements.
    for (const c of parHref.values()) a.retirerCalendrier(personne, c.id);
    return out;
  }

  /** Pousse les changements d'Igor ; rend vrai si Nextcloud a changé de ce fait. */
  private async envoyer(dav: CalDav, cal: Calendrier, bilan: { envoyes: number; effaces: number; conflits: number }): Promise<boolean> {
    const a = this.o.agenda;
    let ecrit = false;
    for (const e of a.aEnvoyer(cal.id)) {
      const href = e.href ?? `${cal.href}${encodeURIComponent(e.uid)}.ics`;
      if (e.etat === "a_supprimer") {
        const r = await dav.effacer(href, e.etag);
        if (r === "ok") {
          a.effacer(e.id);
          bilan.effaces++;
          ecrit = true;
        } else this.ecarter(e, bilan, r);
        continue;
      }
      const r = await dav.envoyer(href, e.ics, e.etag);
      if (r === "conflit" || r === "refuse") {
        this.ecarter(e, bilan, r);
        if (r === "refuse") a.reglerCalendrier(e.personne, cal.id, { ecriture: false });
        continue;
      }
      // Sans étiquette rendue : « ? », l'événement sera relu au passage suivant (Nextcloud la donne).
      a.ecrire({ ...e, href, etat: "ok", etag: r.etag ?? INCONNUE, modifieLe: e.modifieLe });
      bilan.envoyes++;
      ecrit = true;
    }
    return ecrit;
  }

  /** Nextcloud a refusé ou changé l'événement entre-temps : il gagne, la version d'Igor est gardée. */
  private ecarter(e: Evenement, bilan: { conflits: number }, _pourquoi: "conflit" | "refuse"): void {
    const a = this.o.agenda;
    a.garderConflit(e);
    bilan.conflits++;
    if (e.etag) a.ecrire({ ...e, etat: "ok", etag: INCONNUE, modifieLe: e.modifieLe });
    else a.effacer(e.id);
  }

  private async recevoir(dav: CalDav, personne: string, cal: Calendrier, d: CalendrierDistant, ecrit: boolean, bilan: { recus: number; effaces: number; conflits: number }): Promise<void> {
    const a = this.o.agenda;
    if (!ecrit && d.ctag && cal.ctag === d.ctag) return;
    const distants = await dav.etiquettes(d.href);
    const tous = a.evenementsDe(cal.id);
    const parHref = new Map(tous.filter((e) => e.href).map((e) => [e.href!, e]));
    const restants = new Map(parHref);
    const changes: string[] = [];
    const nouveaux: string[] = [];
    for (const o of distants) {
      const l = restants.get(o.href);
      restants.delete(o.href);
      if (!l) nouveaux.push(o.href);
      else if (l.etag !== o.etag) changes.push(o.href);
    }
    // Disparus de Nextcloud (et déjà envoyés une fois) : effacés.
    let n = tous.length;
    for (const l of restants.values()) {
      if (l.etag && l.etat === "ok") {
        a.effacer(l.id);
        bilan.effaces++;
        n--;
      }
    }
    const place = Math.max(0, a.max - n);
    if (nouveaux.length > place) this.o.log(`[agenda] Nextcloud : ${nouveaux.length - place} événement(s) au-delà de ${a.max} ignoré(s)`);
    const lus = await dav.lire(d.href, [...changes, ...nouveaux.slice(0, place)]);
    for (const o of lus) {
      const lu = lireIcs(o.ics ?? "", a.fuseau());
      if (!lu) continue;
      const avant = parHref.get(o.href);
      // Changé ici et là-bas à la fois : Nextcloud gagne, la version d'Igor est gardée.
      if (avant && avant.etat !== "ok") {
        a.garderConflit(avant);
        bilan.conflits++;
      }
      try {
        a.ecrire({ id: avant?.id ?? randomUUID(), personne, calendrier: cal.id, uid: lu.uid, href: o.href, etag: o.etag, ics: o.ics!, etat: "ok" });
        bilan.recus++;
      } catch (e) {
        if (!(e instanceof AgendaErreur)) throw e;
      }
    }
    a.reglerCalendrier(personne, cal.id, { ctag: d.ctag ?? null, synctoken: d.synctoken ?? null });
  }
}
