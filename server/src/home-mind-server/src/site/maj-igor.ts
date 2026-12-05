/**
 * La mise à jour d'Igor, vue du site (lot S2 du morceau 7).
 *
 * Le site ne lance ni Docker ni SSH. Il ne sait que deux choses :
 *  - DÉPOSER UNE DEMANDE dans `<dossier>/demande/demande` : deux champs, `id` (tiré au sort
 *    ici) et `vers` (la version lue sur `master`, validée par MAJ_VERSION). Aucun champ ne vient
 *    de l'appareil. Écriture dans un fichier voisin, puis renommage ;
 *  - RELIRE L'ÉTAT `<dossier>/etat/etat.json` (lecture seule), écrit par le service de la
 *    machine. Rien n'en est rendu tel quel : chaque champ passe par une liste fermée ou par
 *    MAJ_VERSION ; un fichier illisible, trop gros, piégé (champ en trop, lien symbolique)
 *    vaut `service: "absent"`.
 *
 * Entre les deux, la confirmation en deux temps : `preparer` rend un jeton à usage unique
 * (2 min, lié à l'appareil et à la version montrée), `lancer` le reprend.
 *
 * La version demandée n'est pas un ordre : le service de la machine relit `master` lui-même
 * et refuse si elle diffère.
 */
import { closeSync, constants, fstatSync, fsyncSync, lstatSync, openSync, readSync, renameSync, rmSync, writeSync } from "node:fs";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { join } from "node:path";
import { z } from "zod";

export const MAJ_PHASES = ["repos", "demandee", "telechargement", "redemarrage", "verification", "retour", "fait", "echec", "panne"] as const;
export const MAJ_CODES = ["ok", "deja-a-jour", "plus-ancienne", "version-changee", "version-illisible", "image-absente", "trop-tot", "disque", "intervention", "sante", "retour-fait", "retour-echoue", "interrompue"] as const;
export const MAJ_SERVICES = ["pret", "absent", "ancien"] as const;
export const MAJ_VERSION = /^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,4}$/;
export type MajPhase = (typeof MAJ_PHASES)[number];
export type MajCode = (typeof MAJ_CODES)[number];
export type MajService = (typeof MAJ_SERVICES)[number];
export type MajRetour = "aucun" | "fait" | "echoue";

/** Un refus : le statut HTTP et le mot du contrat. */
export interface Refus { ok: false; status: number; error: string }
export const refus = (status: number, error: string): Refus => ({ ok: false, status, error });

/** Le bloc `igor` de GET /maj. */
export interface IgorVue {
  installee: string | null;
  disponible: string | null;
  verifiee_a: number | null;
  a_jour: boolean;
  service: MajService;
  etat: { id: string; phase: MajPhase; code: MajCode; de: string; vers: string; depuis: number; retour: MajRetour } | null;
  journal: Array<{ at: number; code: MajCode; de: string; vers: string; par?: string }>;
}
export interface Pret { ok: true; jeton: string; de: string; vers: string; expire_dans_s: number }
/** `de` sert au journal et à l'annonce ; la réponse à l'appareil ne porte que `id` et `vers`. */
export interface Lance { ok: true; id: string; vers: string; de?: string }

export interface MajIgor {
  lire(): Promise<IgorVue>;
  preparer(deviceId: string): Promise<Pret | Refus>;
  lancer(deviceId: string, jeton: string, par: string): Promise<Lance | Refus>;
}

export const JETON = /^[0-9a-f]{32}$/;
export const JETON_MS = 120_000;
const HEURE = 3_600_000;
const JOUR = 86_400_000;

/** Un quota glissant, en mémoire : `max` par `fenetre` et par clé. */
export class Quota {
  private readonly vus = new Map<string, number[]>();
  constructor(private readonly max: number, private readonly fenetre: number) {}
  private frais(cle: string, now: number): number[] {
    const frais = (this.vus.get(cle) ?? []).filter((t) => now - t < this.fenetre);
    if (frais.length) this.vus.set(cle, frais);
    else this.vus.delete(cle);
    return frais;
  }
  /** Y a-t-il encore de la place ? Ne compte rien. */
  libre(cle: string, now: number): boolean {
    return this.frais(cle, now).length < this.max;
  }
  /** Compte un passage ; false quand le quota est atteint (rien n'est compté). */
  prend(cle: string, now: number): boolean {
    const frais = this.frais(cle, now);
    if (frais.length >= this.max) return false;
    frais.push(now);
    this.vus.set(cle, frais);
    return true;
  }
  /** Rend un passage compté à `now` (rien n'a été fait). */
  rend(cle: string, now: number): void {
    const vus = this.vus.get(cle);
    const i = vus ? vus.lastIndexOf(now) : -1;
    if (i >= 0) vus!.splice(i, 1);
  }
}

/**
 * Les jetons de confirmation : un seul par appareil (le dernier `preparer` chasse le précédent),
 * à usage unique, 2 min, liés à ce que l'écran a montré (`contenu`). Rangés par appareil :
 * le jeton d'un autre appareil n'est jamais trouvé. Comparaison à temps constant.
 */
export class Jetons<T> {
  private readonly parAppareil = new Map<string, { jeton: Buffer; expire: number; contenu: T }>();
  constructor(private readonly now: () => number) {}
  pose(deviceId: string, contenu: T): string {
    for (const [id, j] of this.parAppareil) if (j.expire <= this.now()) this.parAppareil.delete(id);
    const jeton = randomBytes(16);
    this.parAppareil.set(deviceId, { jeton, expire: this.now() + JETON_MS, contenu });
    return jeton.toString("hex");
  }
  /** Ce que le jeton confirmait, une seule fois ; undefined : faux, périmé, déjà servi, d'un autre appareil. */
  prend(deviceId: string, jeton: unknown): T | undefined {
    const garde = this.parAppareil.get(deviceId);
    const recu = typeof jeton === "string" && JETON.test(jeton) ? Buffer.from(jeton, "hex") : Buffer.alloc(16);
    const attendu = garde?.jeton ?? randomBytes(16);
    const pareil = timingSafeEqual(recu, attendu);
    if (!garde || !pareil || typeof jeton !== "string" || !JETON.test(jeton)) return undefined;
    this.parAppareil.delete(deviceId);
    return garde.expire > this.now() ? garde.contenu : undefined;
  }
}

/** a est-elle plus récente que b ? (deux versions déjà validées par MAJ_VERSION) */
export function plusRecente(a: string, b: string): boolean {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

const version = z.string().regex(MAJ_VERSION);
/** Ce que le service écrit quand il ne connaît pas la version installée. */
const INCONNUE = "0.0.0";
const commun = {
  v: z.literal(1),
  generation: z.number().int().min(0).max(9999),
  installee: version,
  id: z.string().regex(/^([0-9a-f]{16})?$/),
  code: z.enum(MAJ_CODES),
  de: version,
  vers: version,
  /** En secondes. */
  depuis: z.number().int().min(0).max(99_999_999_999),
  retour: z.enum(["aucun", "fait", "echoue"]),
};
const etatSchema = z.object({ ...commun, phase: z.enum(MAJ_PHASES) }).strict();
const ligneSchema = z.object(commun).strict();
export type EtatLu = z.infer<typeof etatSchema>;

const ETAT_MAX = 1024;
const JOURNAL_MAX = 64 * 1024;
const EN_COURS: readonly MajPhase[] = ["demandee", "telechargement", "redemarrage", "verification", "retour"];

/** Le contenu d'un fichier ordinaire (jamais un lien symbolique), de `max` octets au plus ; sinon undefined. */
function lisFichier(chemin: string, max: number): string | undefined {
  let fd: number | undefined;
  try {
    fd = openSync(chemin, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > max) return undefined;
    const tampon = Buffer.alloc(max + 1);
    const lus = readSync(fd, tampon, 0, max + 1, 0);
    return lus > max ? undefined : tampon.subarray(0, lus).toString("utf8");
  } catch {
    return undefined;
  } finally {
    if (fd !== undefined) try { closeSync(fd); } catch { /* déjà fermé */ }
  }
}

/** `etat.json` validé champ par champ, ou undefined (absent, illisible, piégé). */
export function lisEtat(dossier: string): EtatLu | undefined {
  const texte = lisFichier(join(dossier, "etat", "etat.json"), ETAT_MAX);
  if (texte === undefined) return undefined;
  try {
    const lu = etatSchema.safeParse(JSON.parse(texte));
    return lu.success ? lu.data : undefined;
  } catch {
    return undefined;
  }
}

/** Les dernières lignes valides de `journal.jsonl`, la plus récente d'abord. Une ligne piégée est ignorée. */
export function lisJournal(dossier: string, max = 10): Array<z.infer<typeof ligneSchema>> {
  const texte = lisFichier(join(dossier, "etat", "journal.jsonl"), JOURNAL_MAX);
  if (texte === undefined) return [];
  const lignes: Array<z.infer<typeof ligneSchema>> = [];
  for (const brut of texte.split("\n").reverse()) {
    if (lignes.length >= max) break;
    if (!brut.trim() || brut.length > ETAT_MAX) continue;
    try {
      const lu = ligneSchema.safeParse(JSON.parse(brut));
      if (lu.success) lignes.push(lu.data);
    } catch { /* ligne illisible : ignorée */ }
  }
  return lignes;
}

export interface MajIgorOptions {
  /** Le dossier partagé avec la machine : `demande/` (écriture) et `etat/` (lecture seule). */
  dossier: string;
  /** La version de l'image en service (IGOR_IMAGE_VERSION). */
  installee?: string;
  /** La génération du service que le site attend (IGOR_MAJ_GENERATION). */
  generation: number;
  versionDeMaster: () => Promise<string | undefined>;
  infraDeMaster: () => Promise<number | undefined>;
  /** Qui a lancé la mise à jour de cet identifiant (maj-journal.ts), pour le journal de l'écran. */
  quiALance?: (id: string) => string | undefined;
  now?: () => number;
}

export const MASTER_TOUTES_LES_MS = 15 * 60_000;
const MASTER_APRES_ECHEC_MS = 60_000;
const ETAT_TOUTES_LES_MS = 1000;

export function createMajIgor(o: MajIgorOptions): MajIgor {
  const now = o.now ?? (() => Date.now());
  const dossierDemande = join(o.dossier, "demande");
  const demande = join(dossierDemande, "demande");
  const voisin = join(dossierDemande, "demande.tmp");
  const installeeDite = o.installee && MAJ_VERSION.test(o.installee) ? o.installee : undefined;

  const jetons = new Jetons<{ de: string; vers: string }>(now);
  const preparations = new Quota(10, HEURE);
  const essais = new Quota(20, HEURE);
  const parHeure = new Quota(3, HEURE);
  const parJour = new Quota(10, JOUR);
  const entreDeux = new Quota(1, 10 * 60_000);

  let etatGarde: { at: number; etat: EtatLu | undefined } | undefined;
  const etat = (frais = false): EtatLu | undefined => {
    if (frais || !etatGarde || Math.abs(now() - etatGarde.at) >= ETAT_TOUTES_LES_MS) etatGarde = { at: now(), etat: lisEtat(o.dossier) };
    return etatGarde.etat;
  };

  let master: { disponible: string | null; verifiee_a: number | null; essayee_a: number; bonne: boolean } | undefined;
  /** La version de `master`, validée ; undefined quand elle est illisible. */
  const lisMaster = async (): Promise<string | undefined> => {
    let lue: string | undefined;
    try {
      const v = await o.versionDeMaster();
      if (typeof v === "string" && MAJ_VERSION.test(v)) lue = v;
    } catch { /* illisible */ }
    master = lue
      ? { disponible: lue, verifiee_a: now(), essayee_a: now(), bonne: true }
      : { disponible: master?.disponible ?? null, verifiee_a: master?.verifiee_a ?? null, essayee_a: now(), bonne: false };
    return lue;
  };

  const demandeEnAttente = (): boolean => {
    try {
      lstatSync(demande);
      return true;
    } catch {
      return false;
    }
  };
  const dossierPret = (): boolean => {
    try {
      // Un vrai dossier, pas un lien vers ailleurs.
      return lstatSync(dossierDemande).isDirectory();
    } catch {
      return false;
    }
  };
  const service = (e: EtatLu | undefined): MajService => (!e ? "absent" : e.generation < o.generation ? "ancien" : "pret");
  const enCours = (e: EtatLu | undefined): boolean => demandeEnAttente() || (!!e && EN_COURS.includes(e.phase));

  /** Écrit la demande : deux champs, rien d'autre ; fichier voisin, puis renommage. */
  const depose = (id: string, vers: string): boolean => {
    if (!/^[0-9a-f]{16}$/.test(id) || !MAJ_VERSION.test(vers)) return false;
    let fd: number | undefined;
    try {
      rmSync(voisin, { force: true });
      fd = openSync(voisin, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o644);
      writeSync(fd, `${JSON.stringify({ id, vers })}\n`);
      fsyncSync(fd);
      closeSync(fd);
      fd = undefined;
      renameSync(voisin, demande);
      return true;
    } catch {
      if (fd !== undefined) try { closeSync(fd); } catch { /* déjà fermé */ }
      try { rmSync(voisin, { force: true }); } catch { /* rien à retirer */ }
      return false;
    }
  };

  return {
    async lire() {
      const e = etat();
      const attente = master?.bonne ? MASTER_TOUTES_LES_MS : MASTER_APRES_ECHEC_MS;
      if (!master || now() - master.essayee_a >= attente) await lisMaster();
      const installee = installeeDite ?? (e && e.installee !== INCONNUE ? e.installee : null);
      const disponible = master?.disponible ?? null;
      const par = (id: string) => (id && o.quiALance ? o.quiALance(id) : undefined);
      return {
        installee,
        disponible,
        verifiee_a: master?.verifiee_a ?? null,
        a_jour: !!installee && !!disponible && !plusRecente(disponible, installee),
        service: service(e),
        etat: e ? { id: e.id, phase: e.phase, code: e.code, de: e.de, vers: e.vers, depuis: e.depuis * 1000, retour: e.retour } : null,
        journal: lisJournal(o.dossier).map((l) => {
          const qui = par(l.id);
          return { at: l.depuis * 1000, code: l.code, de: l.de, vers: l.vers, ...(qui ? { par: qui } : {}) };
        }),
      };
    },

    async preparer(deviceId) {
      if (!preparations.prend(deviceId, now())) return refus(429, "too soon");
      const e = etat(true);
      if (!e || !dossierPret()) return refus(503, "service absent");
      if (enCours(e)) return refus(409, "en cours");
      // Un service plus ancien que ce que le site attend : la machine doit d'abord être mise à niveau à la main.
      if (service(e) === "ancien") return refus(409, "intervention");
      const vers = await lisMaster();
      if (!vers) return refus(502, "version illisible");
      const de = installeeDite ?? e.installee;
      // Sans version installée connue, rien ne dit que celle de master est plus récente.
      if (de === INCONNUE) return refus(503, "service absent");
      // Jamais de retour en arrière commandé d'ici : une version égale ou plus ancienne n'est pas proposée.
      if (!plusRecente(vers, de)) return refus(409, "à jour");
      let infra: number | undefined;
      try {
        infra = await o.infraDeMaster();
      } catch { /* illisible */ }
      if (typeof infra !== "number" || !Number.isInteger(infra) || infra < 0 || infra > 9999) return refus(502, "version illisible");
      if (infra > e.generation) return refus(409, "intervention");
      return { ok: true, jeton: jetons.pose(deviceId, { de, vers }), de, vers, expire_dans_s: JETON_MS / 1000 };
    },

    async lancer(deviceId, jeton) {
      if (!essais.prend(deviceId, now())) return refus(429, "too soon");
      const confirme = jetons.prend(deviceId, jeton);
      if (!confirme) return refus(403, "jeton refusé");
      const e = etat(true);
      if (!e || !dossierPret()) return refus(503, "service absent");
      if (enCours(e)) return refus(409, "en cours");
      const t = now();
      if (!parHeure.libre("tous", t) || !parJour.libre("tous", t) || !entreDeux.libre("tous", t)) return refus(429, "too soon");
      const id = randomBytes(8).toString("hex");
      if (!depose(id, confirme.vers)) return refus(503, "service absent");
      parHeure.prend("tous", t);
      parJour.prend("tous", t);
      entreDeux.prend("tous", t);
      return { ok: true, id, vers: confirme.vers, de: confirme.de };
    },
  };
}
