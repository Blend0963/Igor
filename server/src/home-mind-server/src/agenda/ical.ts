/**
 * Lire et écrire iCalendar (RFC 5545), juste ce qu'il faut pour l'agenda d'Igor, sans bibliothèque.
 *
 *  - `lireIcs` : l'événement maître d'une ressource (un VCALENDAR = un UID), ses exceptions
 *    (RECURRENCE-ID), sa règle, ses dates exclues, sa première alerte relative.
 *  - `ecrireIcs` : un événement neuf d'Igor, heures écrites avec leur fuseau (TZID + VTIMEZONE),
 *    pour qu'une série hebdomadaire ne glisse pas au changement d'heure.
 *  - `modifierIcs` : change quelques champs du maître et GARDE tout le reste tel quel (participants,
 *    champs inconnus de Nextcloud, exceptions) : on ne réécrit que ce qu'on change.
 *
 * Les valeurs écrites sont nettoyées : aucun retour à la ligne ni caractère de contrôle ne peut
 * fabriquer une ligne iCalendar (`\n` d'un texte devient la séquence d'échappement `\n`).
 */
import { fuseauValide, versLocal, versUtc } from "./temps.js";

/** Une exception d'une série : l'occurrence d'origine (`recurrenceId`) remplacée, ou annulée. */
export interface Exception {
  recurrenceId: number;
  titre: string;
  debut: number;
  fin: number;
  journee: boolean;
  lieu?: string;
  notes?: string;
  annulee?: boolean;
}

/** Ce qu'Igor comprend d'un événement (instants en ms). */
export interface DonneesEvenement {
  uid: string;
  titre: string;
  debut: number;
  /** Exclusive (une journée entière du 12 : du 12 à 00:00 au 13 à 00:00). */
  fin: number;
  journee: boolean;
  /** Le fuseau des heures murales (TZID), ou celui de la maison. */
  tz: string;
  lieu?: string;
  notes?: string;
  /** La règle brute, sans « RRULE: » (FREQ=WEEKLY;BYDAY=TH). */
  rrule?: string;
  exdates: number[];
  /** Minutes avant le début (première alerte relative au début). */
  alerteMin?: number;
}

export interface EvenementLu extends DonneesEvenement {
  exceptions: Exception[];
}

// ---------- les lignes ----------

/** Déplie les lignes (une ligne qui commence par une espace ou une tabulation continue la précédente). */
function deplier(texte: string): string[] {
  return texte.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n[ \t]/g, "").split("\n").filter((l) => l.length > 0);
}

interface Propriete {
  nom: string;
  params: Record<string, string>;
  valeur: string;
  brute: string;
}

function lirePropriete(ligne: string): Propriete | undefined {
  let i = 0, guillemets = false, finNom = -1;
  for (; i < ligne.length; i++) {
    const c = ligne[i];
    if (c === '"') guillemets = !guillemets;
    else if (!guillemets && (c === ";" || c === ":") && finNom < 0) finNom = i;
    if (!guillemets && c === ":") break;
  }
  if (i >= ligne.length || finNom < 0) return undefined;
  const nom = ligne.slice(0, finNom).toUpperCase();
  const params: Record<string, string> = {};
  const brutsParams = ligne.slice(finNom, i);
  for (const m of brutsParams.matchAll(/;([A-Za-z0-9-]+)=("[^"]*"|[^;:]*)/g)) params[m[1].toUpperCase()] = m[2].replace(/^"|"$/g, "");
  return { nom, params, valeur: ligne.slice(i + 1), brute: ligne };
}

const desechapper = (v: string) => v.replace(/\\([\\;,nN])/g, (_m, c: string) => (c === "n" || c === "N" ? "\n" : c));

/** Retire les contrôles (sauf le saut de ligne, échappé ensuite) et échappe pour une valeur TEXT. */
export function echapper(v: string): string {
  return v
    .replace(/\r\n?/g, "\n")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F\u2028\u2029]/g, "")
    .replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

/** Plie à 75 octets UTF-8 sans couper un caractère. */
function plier(ligne: string): string {
  if (Buffer.byteLength(ligne) <= 75) return ligne;
  const morceaux: string[] = [];
  let cur = "", octets = 0, max = 75;
  for (const ch of ligne) {
    const n = Buffer.byteLength(ch);
    if (octets + n > max) {
      morceaux.push(cur);
      cur = "";
      octets = 0;
      max = 74; // l'espace de continuation compte
    }
    cur += ch;
    octets += n;
  }
  morceaux.push(cur);
  return morceaux.join("\r\n ");
}

// ---------- les dates ----------

const RE_DATE = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/;

/** Une date iCalendar en instant ; `journee` quand c'est une date sans heure. */
function lireDate(p: Propriete, tzMaison: string): { ms: number; journee: boolean; tz: string } | undefined {
  const v = p.valeur.split(",")[0].trim();
  const r = RE_DATE.exec(v);
  if (!r) return undefined;
  const tzParam = p.params.TZID && fuseauValide(p.params.TZID) ? p.params.TZID : undefined;
  const tz = tzParam ?? tzMaison;
  const l = { a: +r[1], m: +r[2], j: +r[3], h: r[4] ? +r[4] : 0, mi: r[5] ? +r[5] : 0 };
  if (!r[4] || p.params.VALUE === "DATE") return { ms: versUtc({ ...l, h: 0, mi: 0 }, tzMaison), journee: true, tz: tzMaison };
  if (r[7]) return { ms: Date.UTC(l.a, l.m - 1, l.j, l.h, l.mi, +r[6]), journee: false, tz };
  return { ms: versUtc(l, tz), journee: false, tz };
}

/** Toutes les dates d'une ligne EXDATE (plusieurs, séparées par des virgules). */
function lireDates(p: Propriete, tzMaison: string): number[] {
  return p.valeur.split(",").map((v) => lireDate({ ...p, valeur: v }, tzMaison)?.ms).filter((x): x is number => x !== undefined);
}

/** Une durée iCalendar (P1DT2H, -PT30M) en ms, ou undefined. */
export function lireDuree(v: string): number | undefined {
  const r = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v.trim());
  if (!r || v.trim() === "P" || /T$/.test(v.trim())) return undefined;
  const ms = ((+(r[2] ?? 0) * 7 + +(r[3] ?? 0)) * 86_400 + +(r[4] ?? 0) * 3600 + +(r[5] ?? 0) * 60 + +(r[6] ?? 0)) * 1000;
  return r[1] === "-" ? -ms : ms;
}

const deux = (n: number) => String(n).padStart(2, "0");
const jourIcs = (ms: number, tz: string) => { const l = versLocal(ms, tz); return `${l.a}${deux(l.m)}${deux(l.j)}`; };
const heureIcs = (ms: number, tz: string) => { const l = versLocal(ms, tz); return `${l.a}${deux(l.m)}${deux(l.j)}T${deux(l.h)}${deux(l.mi)}${deux(l.s)}`; };
export const utcIcs = (ms: number): string => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

function ligneDate(nom: string, ms: number, journee: boolean, tz: string): string {
  return journee ? `${nom};VALUE=DATE:${jourIcs(ms, tz)}` : `${nom};TZID=${tz}:${heureIcs(ms, tz)}`;
}

// ---------- le fuseau (VTIMEZONE) ----------

const offsetTexte = (min: number) => `${min < 0 ? "-" : "+"}${deux(Math.floor(Math.abs(min) / 60))}${deux(Math.abs(min) % 60)}`;
function ecartMin(ms: number, tz: string): number {
  const l = versLocal(ms, tz);
  return Math.round((Date.UTC(l.a, l.m - 1, l.j, l.h, l.mi, l.s) - Math.floor(ms / 1000) * 1000) / 60_000);
}
const JOURS_ICS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

/**
 * Un VTIMEZONE pour ce fuseau, d'après ses changements d'heure de l'année donnée (règle annuelle
 * « tel dimanche du mois »). Nextcloud reconnaît aussi le nom du fuseau lui-même.
 */
export function vtimezone(tz: string, annee: number): string[] {
  const debut = Date.UTC(annee, 0, 1);
  const passages: number[] = [];
  let avant = ecartMin(debut, tz);
  for (let j = 1; j <= 366; j++) {
    const t = debut + j * 86_400_000;
    const e = ecartMin(t, tz);
    if (e !== avant) {
      let lo = t - 86_400_000, hi = t;
      while (hi - lo > 60_000) {
        const mid = Math.floor((lo + hi) / 2 / 60_000) * 60_000;
        if (ecartMin(mid, tz) === avant) lo = mid; else hi = mid;
      }
      passages.push(hi);
      avant = e;
    }
  }
  const lignes = ["BEGIN:VTIMEZONE", `TZID:${tz}`];
  if (passages.length === 0) {
    const e = offsetTexte(ecartMin(debut, tz));
    lignes.push("BEGIN:STANDARD", "DTSTART:19700101T000000", `TZOFFSETFROM:${e}`, `TZOFFSETTO:${e}`, "END:STANDARD");
  }
  for (const p of passages.slice(0, 2)) {
    const de = ecartMin(p - 60_000, tz), vers = ecartMin(p, tz);
    const local = new Date(p + de * 60_000); // l'heure murale juste avant le passage
    const jour = local.getUTCDate(), mois = local.getUTCMonth() + 1;
    const dernier = jour + 7 > new Date(Date.UTC(local.getUTCFullYear(), mois, 0)).getUTCDate();
    const rang = dernier ? -1 : Math.ceil(jour / 7);
    const sorte = vers > de ? "DAYLIGHT" : "STANDARD";
    lignes.push(`BEGIN:${sorte}`, `DTSTART:${local.getUTCFullYear()}${deux(mois)}${deux(jour)}T${deux(local.getUTCHours())}${deux(local.getUTCMinutes())}00`,
      `RRULE:FREQ=YEARLY;BYMONTH=${mois};BYDAY=${rang}${JOURS_ICS[local.getUTCDay()]}`, `TZOFFSETFROM:${offsetTexte(de)}`, `TZOFFSETTO:${offsetTexte(vers)}`, `END:${sorte}`);
  }
  lignes.push("END:VTIMEZONE");
  return lignes;
}

// ---------- lire ----------

interface Bloc { nom: string; lignes: string[]; enfants: Bloc[] }

function blocs(lignes: string[]): Bloc[] {
  const racine: Bloc = { nom: "", lignes: [], enfants: [] };
  const pile = [racine];
  for (const l of lignes) {
    const haut = pile[pile.length - 1];
    if (/^BEGIN:/i.test(l)) {
      const b: Bloc = { nom: l.slice(6).trim().toUpperCase(), lignes: [], enfants: [] };
      haut.enfants.push(b);
      pile.push(b);
    } else if (/^END:/i.test(l)) {
      if (pile.length > 1) pile.pop();
    } else haut.lignes.push(l);
  }
  return racine.enfants;
}

function evenements(texte: string): Bloc[] {
  const tous = blocs(deplier(texte));
  const cal = tous.find((b) => b.nom === "VCALENDAR");
  return (cal ? cal.enfants : tous).filter((b) => b.nom === "VEVENT");
}

function lireBloc(b: Bloc, tzMaison: string) {
  const props = b.lignes.map(lirePropriete).filter((p): p is Propriete => !!p);
  const une = (nom: string) => props.find((p) => p.nom === nom);
  const debut = une("DTSTART") && lireDate(une("DTSTART")!, tzMaison);
  if (!debut) return undefined;
  let fin = une("DTEND") && lireDate(une("DTEND")!, tzMaison)?.ms;
  if (fin === undefined && une("DURATION")) {
    const d = lireDuree(une("DURATION")!.valeur);
    if (d !== undefined) fin = debut.ms + d;
  }
  if (fin === undefined || fin <= debut.ms) fin = debut.ms + (debut.journee ? 86_400_000 : 0);
  const texte = (nom: string) => (une(nom) ? desechapper(une(nom)!.valeur) : undefined);
  return { props, une, debut, fin, texte };
}

/** L'événement d'une ressource iCalendar, ou undefined si elle n'en a pas de lisible. */
export function lireIcs(texte: string, tzMaison: string): EvenementLu | undefined {
  if (typeof texte !== "string" || texte.length > 512 * 1024) return undefined;
  const evs = evenements(texte);
  const maitre = evs.find((b) => !b.lignes.some((l) => /^RECURRENCE-ID[;:]/i.test(l))) ?? evs[0];
  if (!maitre) return undefined;
  const m = lireBloc(maitre, tzMaison);
  if (!m) return undefined;
  const uid = m.une("UID")?.valeur.trim();
  if (!uid) return undefined;
  let alerteMin: number | undefined;
  for (const a of maitre.enfants.filter((e) => e.nom === "VALARM")) {
    const t = a.lignes.map(lirePropriete).find((p) => p?.nom === "TRIGGER");
    if (!t || t.params.VALUE === "DATE-TIME" || (t.params.RELATED ?? "START") !== "START") continue;
    const d = lireDuree(t.valeur);
    if (d !== undefined && d <= 0) {
      alerteMin = Math.round(-d / 60_000);
      break;
    }
  }
  const exceptions: Exception[] = [];
  for (const b of evs) {
    if (b === maitre) continue;
    const e = lireBloc(b, tzMaison);
    const rid = e?.une("RECURRENCE-ID") && lireDate(e.une("RECURRENCE-ID")!, tzMaison);
    if (!e || !rid) continue;
    exceptions.push({
      recurrenceId: rid.ms, titre: e.texte("SUMMARY") ?? m.texte("SUMMARY") ?? "", debut: e.debut.ms, fin: e.fin, journee: e.debut.journee,
      ...(e.texte("LOCATION") ? { lieu: e.texte("LOCATION") } : {}), ...(e.texte("DESCRIPTION") ? { notes: e.texte("DESCRIPTION") } : {}),
      ...(e.une("STATUS")?.valeur.trim().toUpperCase() === "CANCELLED" ? { annulee: true } : {}),
    });
  }
  return {
    uid, titre: m.texte("SUMMARY") ?? "", debut: m.debut.ms, fin: m.fin, journee: m.debut.journee, tz: m.debut.tz,
    ...(m.texte("LOCATION") ? { lieu: m.texte("LOCATION") } : {}),
    ...(m.texte("DESCRIPTION") ? { notes: m.texte("DESCRIPTION") } : {}),
    ...(m.une("RRULE") ? { rrule: m.une("RRULE")!.valeur.trim() } : {}),
    exdates: m.props.filter((p) => p.nom === "EXDATE").flatMap((p) => lireDates(p, tzMaison)),
    ...(alerteMin !== undefined ? { alerteMin } : {}),
    exceptions,
  };
}

// ---------- écrire ----------

/** Une règle : seulement les caractères d'une RRULE (aucun saut de ligne, aucun « : »). */
const RRULE_SURE = /^[A-Z0-9=;,+-]{1,300}$/;

function proprietes(d: Partial<DonneesEvenement> & { tz: string }, journee: boolean): string[] {
  const out: string[] = [];
  if (d.debut !== undefined) out.push(ligneDate("DTSTART", d.debut, journee, d.tz));
  if (d.fin !== undefined) out.push(ligneDate("DTEND", d.fin, journee, d.tz));
  if (d.titre !== undefined) out.push(`SUMMARY:${echapper(d.titre)}`);
  if (d.lieu) out.push(`LOCATION:${echapper(d.lieu)}`);
  if (d.notes) out.push(`DESCRIPTION:${echapper(d.notes)}`);
  if (d.rrule && RRULE_SURE.test(d.rrule)) out.push(`RRULE:${d.rrule}`);
  if (d.exdates?.length) out.push(journee ? `EXDATE;VALUE=DATE:${d.exdates.map((x) => jourIcs(x, d.tz)).join(",")}` : `EXDATE;TZID=${d.tz}:${d.exdates.map((x) => heureIcs(x, d.tz)).join(",")}`);
  return out;
}

function alarme(min: number): string[] {
  return ["BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Rappel", `TRIGGER:-PT${Math.max(0, Math.round(min))}M`, "END:VALARM"];
}

const finir = (lignes: string[]) => lignes.map(plier).join("\r\n") + "\r\n";

/** Une ressource iCalendar neuve pour un événement d'Igor. */
export function ecrireIcs(d: DonneesEvenement, maintenant: number): string {
  const uid = d.uid.replace(/[^A-Za-z0-9@._-]/g, "").slice(0, 200) || "igor";
  const lignes = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Igor//Agenda//FR", "CALSCALE:GREGORIAN"];
  if (!d.journee) lignes.push(...vtimezone(d.tz, versLocal(d.debut, d.tz).a));
  lignes.push("BEGIN:VEVENT", `UID:${uid}`, `DTSTAMP:${utcIcs(maintenant)}`, `CREATED:${utcIcs(maintenant)}`, `LAST-MODIFIED:${utcIcs(maintenant)}`, ...proprietes(d, d.journee));
  if (d.alerteMin !== undefined) lignes.push(...alarme(d.alerteMin));
  lignes.push("END:VEVENT", "END:VCALENDAR");
  return finir(lignes);
}

export type ChangementIcs = Partial<Pick<DonneesEvenement, "titre" | "debut" | "fin" | "journee" | "lieu" | "notes" | "rrule" | "exdates" | "alerteMin">>;

/**
 * Change des champs du maître d'une ressource ; tout le reste (autres propriétés, exceptions,
 * fuseaux, participants) est gardé. Une valeur `""` (lieu, notes) ou `null` d'alerte retire le champ.
 */
export function modifierIcs(texte: string, c: Omit<ChangementIcs, "alerteMin" | "rrule"> & { alerteMin?: number | null; rrule?: string | null }, tzMaison: string, maintenant: number): string {
  const lu = lireIcs(texte, tzMaison);
  if (!lu) throw new Error("ressource illisible");
  const lignes = deplier(texte);
  const journee = c.journee ?? lu.journee;
  const tz = journee ? tzMaison : lu.tz;
  // Les bornes du maître : le premier VEVENT sans RECURRENCE-ID.
  let debutM = -1, finM = -1;
  for (let i = 0, prof = 0, courant = -1; i < lignes.length; i++) {
    if (/^BEGIN:VEVENT$/i.test(lignes[i])) courant = i;
    if (/^BEGIN:/i.test(lignes[i])) prof++;
    if (/^END:/i.test(lignes[i])) prof--;
    if (/^END:VEVENT$/i.test(lignes[i]) && courant >= 0) {
      const dedans = lignes.slice(courant, i);
      if (!dedans.some((l) => /^RECURRENCE-ID[;:]/i.test(l))) {
        debutM = courant;
        finM = i;
        break;
      }
      courant = -1;
    }
    void prof;
  }
  if (debutM < 0) throw new Error("ressource illisible");
  const retirer = new Set<string>(["DTSTAMP", "LAST-MODIFIED", "SEQUENCE"]);
  const temps = c.debut !== undefined || c.fin !== undefined || c.journee !== undefined;
  if (temps) ["DTSTART", "DTEND", "DURATION"].forEach((n) => retirer.add(n));
  if (c.titre !== undefined) retirer.add("SUMMARY");
  if (c.lieu !== undefined) retirer.add("LOCATION");
  if (c.notes !== undefined) retirer.add("DESCRIPTION");
  if (c.rrule !== undefined) retirer.add("RRULE");
  if (c.exdates !== undefined || temps) retirer.add("EXDATE");
  const sequence = Number(lignes.slice(debutM, finM).map(lirePropriete).find((p) => p?.nom === "SEQUENCE")?.valeur ?? 0) || 0;
  const garde: string[] = [];
  let dansAlarme = false;
  for (let i = debutM + 1; i < finM; i++) {
    const l = lignes[i];
    if (/^BEGIN:VALARM$/i.test(l) && c.alerteMin !== undefined) { dansAlarme = true; continue; }
    if (dansAlarme) { if (/^END:VALARM$/i.test(l)) dansAlarme = false; continue; }
    const p = lirePropriete(l);
    if (p && retirer.has(p.nom)) continue;
    garde.push(l);
  }
  const debut = c.debut ?? lu.debut;
  const fin = c.fin ?? (c.debut !== undefined ? c.debut + (lu.fin - lu.debut) : lu.fin);
  const exdates = c.exdates ?? (temps ? lu.exdates : undefined);
  const neuves = proprietes({
    tz, ...(temps ? { debut, fin } : {}), ...(c.titre !== undefined ? { titre: c.titre } : {}),
    ...(c.lieu !== undefined ? { lieu: c.lieu } : {}), ...(c.notes !== undefined ? { notes: c.notes } : {}),
    ...(c.rrule ? { rrule: c.rrule } : {}), ...(exdates !== undefined ? { exdates } : {}),
  }, journee);
  neuves.push(`DTSTAMP:${utcIcs(maintenant)}`, `LAST-MODIFIED:${utcIcs(maintenant)}`, `SEQUENCE:${sequence + 1}`);
  if (typeof c.alerteMin === "number") neuves.push(...alarme(c.alerteMin));
  let sortie = [...lignes.slice(0, debutM + 1), ...garde, ...neuves, ...lignes.slice(finM)];
  // Un TZID écrit doit avoir son VTIMEZONE dans la ressource.
  if (!journee && (temps || exdates) && !sortie.some((l) => l.toUpperCase() === `TZID:${tz.toUpperCase()}`)) {
    const ou = sortie.findIndex((l) => /^BEGIN:VEVENT$/i.test(l));
    sortie = [...sortie.slice(0, ou), ...vtimezone(tz, versLocal(debut, tz).a), ...sortie.slice(ou)];
  }
  return finir(sortie);
}

/** Retire l'exception (le VEVENT à RECURRENCE-ID) d'une occurrence : elle est supprimée ou sortie de la série. */
export function retirerException(texte: string, recurrenceId: number, tzMaison: string): string {
  const lignes = deplier(texte);
  const out: string[] = [];
  for (let i = 0; i < lignes.length; i++) {
    if (/^BEGIN:VEVENT$/i.test(lignes[i])) {
      let j = i;
      while (j < lignes.length && !/^END:VEVENT$/i.test(lignes[j])) j++;
      const bloc = lignes.slice(i, j + 1);
      const rid = bloc.map(lirePropriete).find((p) => p?.nom === "RECURRENCE-ID");
      if (rid && lireDate(rid, tzMaison)?.ms === recurrenceId) {
        i = j;
        continue;
      }
      out.push(...bloc);
      i = j;
      continue;
    }
    out.push(lignes[i]);
  }
  return finir(out);
}
