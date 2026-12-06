/**
 * La page « Mémoire » (contrat K4) : ce qu'Igor sait du propriétaire, d'où chaque fait vient,
 * le corriger, l'effacer (avec son message d'origine), rendre un fait oublié, tout effacer en deux
 * temps, exporter. Les routes sont dans site/memoire-routes.ts ; ici, le travail.
 *
 * - Les faits sont ceux de Shodh (IMemoryStore), seau du propriétaire ; l'origine vient de
 *   memory/origine.ts. Shodh ne sait pas modifier un fait : corriger crée le nouveau fait, efface
 *   l'ancien et déplace l'origine (marquée « corrigé par vous ») ; l'identifiant change.
 * - Le journal ne porte jamais le texte d'un fait ni une phrase : qui, quoi, combien.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";
import type { IMemoryStore } from "../memory/interface.js";
import type { Fact, FactCategory } from "../memory/types.js";
import type { Origine, OrigineFaits, Porte } from "../memory/origine.js";
import { THREAD_PREFIX, threadFactBucket } from "../memory/memory-scope.js";
import { plie } from "./coeur-acces.js";

export const CATEGORIES: readonly FactCategory[] = ["identity", "preference", "baseline", "device", "pattern", "correction"];
export const TEXTE_MAX = 500;
/** Le jeton de « tout effacer » vit 60 s. */
export const EFFACEMENT_MS = 60_000;
export const MOT_EFFACER = "EFFACER";
/** Tous les faits d'un seau (Shodh en rend 100 par défaut). */
const LECTURE_MAX = 2000;
/** Les fils seuls comptés au plus (un appel à Shodh par fil). */
const FILS_COMPTES_MAX = 200;

export interface ConversationsMemoire {
  listConversations(userId: string): Array<{ conversationId: string }> | Promise<Array<{ conversationId: string }>>;
  deleteMessage?(conversationId: string, userId: string, messageId: string): number | Promise<number>;
}

export interface MemoireDeps {
  memoire: IMemoryStore;
  origines: OrigineFaits;
  conversations?: ConversationsMemoire;
  /** Le réglage `proprietaire` (K2, lot R). */
  proprietaire: () => string | undefined;
  /** Le réglage `memoire_apprentissage` : seulement montré sur la page. */
  apprentissage?: () => "explicit" | "auto";
  /** Le nombre de souvenirs dans des fils seuls ; par défaut, compté seau par seau. */
  filsSeuls?: (personne: string) => Promise<number>;
  log: (line: string) => void;
  now?: () => number;
}

export interface OrigineVue {
  porte: Porte;
  filId?: string;
  a: number;
  phrase?: string;
  demande?: boolean;
  corrige?: boolean;
  main?: boolean;
}

export interface FaitVu {
  id: string;
  texte: string;
  categorie: FactCategory;
  confiance: number;
  cree: number;
  vu: number;
  utilise: number;
  origine?: OrigineVue;
}

export type Resultat<T> = { ok: true; valeur: T } | { ok: false; status: number; error: string };
const refus = (status: number, error: string): { ok: false; status: number; error: string } => ({ ok: false, status, error });

/** Ce que la page montre d'une origine : ni l'identifiant du message, ni la conversation. */
function vueOrigine(o: Origine | undefined): OrigineVue | undefined {
  if (!o) return undefined;
  return {
    porte: o.porte,
    ...(o.filId ? { filId: o.filId } : {}),
    a: o.a,
    ...(o.phrase ? { phrase: o.phrase } : {}),
    ...(o.demande ? { demande: true } : {}),
    ...(o.corrige ? { corrige: true } : {}),
    ...(o.main ? { main: true } : {}),
  };
}

const temps = (d: Date | undefined, repli: number) => {
  const t = d instanceof Date ? d.getTime() : NaN;
  return Number.isFinite(t) ? t : repli;
};

function vueFait(f: Fact, o: Origine | undefined): FaitVu {
  const cree = o?.a ?? temps(f.createdAt, 0);
  const origine = vueOrigine(o);
  return {
    id: f.id,
    texte: f.content,
    categorie: f.category,
    confiance: f.confidence,
    cree,
    vu: temps(f.lastUsed, cree),
    utilise: f.useCount ?? 0,
    ...(origine ? { origine } : {}),
  };
}

export const texteFait = (v: unknown): string | undefined => {
  if (typeof v !== "string") return undefined;
  const t = v.replace(/[\u0000-\u001F\u007F]+/g, " ").replace(/\s{2,}/g, " ").trim();
  return t.length >= 2 && t.length <= TEXTE_MAX ? t : undefined;
};
export const categorieFait = (v: unknown): FactCategory | undefined =>
  typeof v === "string" && (CATEGORIES as readonly string[]).includes(v) ? (v as FactCategory) : undefined;

export class Memoire {
  private readonly now: () => number;
  /** Les jetons de « tout effacer », un par personne. */
  private jetons = new Map<string, { jeton: string; expire: number; essais: number }>();

  constructor(private readonly deps: MemoireDeps) {
    this.now = deps.now ?? Date.now;
  }

  private async faits(personne: string): Promise<Fact[]> {
    return this.deps.memoire.getFacts(personne, LECTURE_MAX);
  }

  private async filsSeuls(personne: string): Promise<number> {
    if (this.deps.filsSeuls) return this.deps.filsSeuls(personne).catch(() => 0);
    const conv = this.deps.conversations;
    if (!conv) return 0;
    try {
      const fils = (await conv.listConversations(personne)).filter((c) => c.conversationId.startsWith(THREAD_PREFIX)).slice(0, FILS_COMPTES_MAX);
      const n = await Promise.all(fils.map((c) => this.deps.memoire.getFactCount(threadFactBucket(personne, c.conversationId)).catch(() => 0)));
      return n.reduce((a, b) => a + b, 0);
    } catch {
      return 0;
    }
  }

  async lister(personne: string, q?: string, categorie?: string) {
    const origines = this.deps.origines.toutes(personne);
    const cherche = q ? plie(q.trim()) : "";
    const cat = categorieFait(categorie);
    const faits = (await this.faits(personne))
      .filter((f) => !cat || f.category === cat)
      .filter((f) => !cherche || plie(f.content).includes(cherche))
      .map((f) => vueFait(f, origines.get(f.id)))
      .sort((a, b) => CATEGORIES.indexOf(a.categorie) - CATEGORIES.indexOf(b.categorie) || b.cree - a.cree);
    return {
      faits,
      filsSeuls: await this.filsSeuls(personne),
      oublies: this.deps.origines.oublies(personne),
      apprentissage: this.deps.apprentissage?.() ?? "explicit",
    };
  }

  async ajouter(personne: string, porte: Porte, body: Record<string, unknown>, qui: string): Promise<Resultat<{ id: string }>> {
    const texte = texteFait(body.texte);
    const categorie = categorieFait(body.categorie ?? "preference");
    if (!texte || !categorie) return refus(400, "texte (2 à 500 caractères) et catégorie attendus");
    const id = await this.deps.memoire.addFactIfNew(personne, texte, categorie, 1);
    if (!id) return refus(409, "Igor le sait déjà");
    this.deps.origines.noter(personne, id, { porte, a: this.now(), main: true });
    this.deps.log(`[memoire] un fait ajouté à la main par ${qui}`);
    return { ok: true, valeur: { id } };
  }

  async corriger(personne: string, id: string, body: Record<string, unknown>, qui: string): Promise<Resultat<{ id: string }>> {
    const fait = (await this.faits(personne)).find((f) => f.id === id);
    if (!fait) return refus(404, "fait inconnu");
    const texte = body.texte === undefined ? fait.content : texteFait(body.texte);
    const categorie = body.categorie === undefined ? fait.category : categorieFait(body.categorie);
    if (!texte || !categorie) return refus(400, "texte (2 à 500 caractères) ou catégorie refusés");
    if (texte === fait.content && categorie === fait.category) return { ok: true, valeur: { id } };
    const nouvel = await this.deps.memoire.addFact(personne, texte, categorie, fait.confidence);
    await this.deps.memoire.deleteFact(personne, id);
    if (this.deps.origines.lire(id)) this.deps.origines.deplacer(id, nouvel);
    else this.deps.origines.noter(personne, nouvel, { porte: "site", a: temps(fait.createdAt, this.now()), corrige: true });
    this.deps.log(`[memoire] un fait corrigé par ${qui}`);
    return { ok: true, valeur: { id: nouvel } };
  }

  /** Efface un fait (et, avec `message`, le message d'origine) ; il reste rendable 30 jours. */
  async effacer(personne: string, id: string, message: boolean, qui: string): Promise<Resultat<{ ok: true; messageEfface: boolean }>> {
    const fait = (await this.faits(personne)).find((f) => f.id === id);
    if (!fait) return refus(404, "fait inconnu");
    if (!(await this.deps.memoire.deleteFact(personne, id))) return refus(502, "la mémoire n'a pas effacé le fait");
    let messageEfface = false;
    const o = this.deps.origines.lire(id);
    if (message && o?.messageId && o.conversationId && this.deps.conversations?.deleteMessage) {
      try {
        messageEfface = (await this.deps.conversations.deleteMessage(o.conversationId, personne, o.messageId)) > 0;
      } catch {
        this.deps.log("[memoire] le message d'origine n'a pas pu être effacé");
      }
    }
    this.deps.origines.oublier(personne, fait, "vous", { sansPhrase: message });
    this.deps.log(`[memoire] un fait effacé par ${qui}${messageEfface ? ", avec son message d'origine" : ""}`);
    return { ok: true, valeur: { ok: true, messageEfface } };
  }

  async rendre(personne: string, id: string, qui: string): Promise<Resultat<{ id: string }>> {
    const oublie = this.deps.origines.rendre(personne, id);
    if (!oublie) return refus(404, "rien à rendre");
    const categorie = categorieFait(oublie.categorie) ?? "preference";
    const nouvel = await this.deps.memoire.addFact(personne, oublie.texte, categorie, oublie.confiance);
    if (oublie.origine) this.deps.origines.noter(personne, nouvel, oublie.origine);
    this.deps.log(`[memoire] un fait oublié rendu par ${qui}`);
    return { ok: true, valeur: { id: nouvel } };
  }

  /** Étape 1 de « tout effacer » : un jeton de 60 s et le nombre de faits. */
  async demanderEffacement(personne: string): Promise<{ jeton: string; nombre: number; expire: number }> {
    const jeton = randomBytes(24).toString("hex");
    const expire = this.now() + EFFACEMENT_MS;
    this.jetons.set(personne, { jeton, expire, essais: 0 });
    return { jeton, nombre: await this.deps.memoire.getFactCount(personne), expire };
  }

  /** Étape 2 : le jeton encore valable et le mot tapé ; sinon rien n'est effacé. */
  async confirmerEffacement(personne: string, body: Record<string, unknown>, qui: string): Promise<Resultat<{ efface: number }>> {
    const attendu = this.jetons.get(personne);
    const jeton = typeof body.jeton === "string" ? body.jeton : "";
    const juste =
      !!attendu && attendu.expire > this.now() && jeton.length === attendu.jeton.length && timingSafeEqual(Buffer.from(jeton), Buffer.from(attendu.jeton));
    if (!juste) {
      if (attendu && attendu.expire <= this.now()) this.jetons.delete(personne);
      return refus(400, "demande expirée : recommencez");
    }
    if (body.mot !== MOT_EFFACER) {
      // Trois mots faux : la demande tombe.
      if (++attendu!.essais >= 3) this.jetons.delete(personne);
      return refus(400, `tapez ${MOT_EFFACER}`);
    }
    this.jetons.delete(personne);
    const efface = await this.deps.memoire.clearUserFacts(personne);
    this.deps.origines.effacerTout(personne);
    this.deps.log(`[memoire] TOUT EFFACÉ par ${qui} : ${efface} faits`);
    return { ok: true, valeur: { efface } };
  }

  /** L'export : les faits et leur origine lisible (la phrase est celle de la personne). */
  async exporter(personne: string) {
    const origines = this.deps.origines.toutes(personne);
    return {
      exporteA: this.now(),
      faits: (await this.faits(personne)).map((f) => {
        const v = vueFait(f, origines.get(f.id));
        return { texte: v.texte, categorie: v.categorie, confiance: v.confiance, cree: v.cree, ...(v.origine ? { origine: v.origine } : {}) };
      }),
    };
  }
}
