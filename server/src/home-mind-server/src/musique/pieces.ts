/**
 * Les pièces de la musique (croquis 132) : `musique` (ce qui joue, la file), `bibliotheque` (playlists, favoris,
 * albums, radios, reconnues), `enceintes` (les lecteurs et leurs groupes), `morceau` (un morceau reconnu ou
 * nommé, avec « Jouer à la maison », « Mettre dans la file », « Ajouter à mes favoris »).
 *
 * Le serveur remplit ; les images sont des identifiants du relais (jamais une adresse) ; l'écran les demande à
 * sa porte de la musique (`ctx.musique` côté cartes : `…/toile/musique` au mur, `/site/api/musique/lecteur` dans
 * les fils). Les boutons ⚡ (`musique_jouer`, `musique_commande`) n'existent que là où l'écran a des jetons et le
 * droit du son (`droits.son`).
 * NON ESSAYÉ contre un vrai Music Assistant ni Deezer.
 */
import { enregistrerResolveur, type ContexteResolution, type Resolution } from "../pieces/resolveurs.js";
import { enregistrerActionPiece } from "../pieces/agir.js";
import { LECTEUR, TYPES_MEDIA, uriMusique, type MusicAssistant, type TypeMedia } from "./ma.js";
import { COMMANDES, etatDuLecteur, type Commande, type Lecteur } from "./lecteur.js";
import type { RelaisImages } from "../site/lecture/images.js";
import type { ReconnuesStore } from "./reconnues.js";
import { pourEcran, rechercheMusique } from "./routes.js";

export interface AccesMusique {
  ma: MusicAssistant;
  lecteur: Lecteur;
  images: RelaisImages;
  reconnues?: ReconnuesStore;
  proprietaire: () => string | undefined;
  /** « Ajouter à mes favoris » : presse le bouton favori du lecteur (le morceau qui joue) ; faux s'il n'y en a pas. */
  favori?: (lecteur: string) => Promise<boolean>;
}

let acces: AccesMusique | undefined;

export function setMusiqueAcces(a: AccesMusique | undefined): void {
  acces = a;
}

const PAS_REGLEE = "La musique n'est pas réglée : vérifiez Music Assistant dans Home Assistant, ou les réglages de la musique dans les Réglages d'Igor.";
const personneDe = (ctx: ContexteResolution): string | undefined => (ctx.personne && ctx.personne !== "maison" ? ctx.personne : undefined) ?? acces?.proprietaire();

export async function resoudreMusique(ref: Record<string, unknown>, ctx: ContexteResolution): Promise<Resolution> {
  if (!acces) return { ok: false, erreur: PAS_REGLEE };
  const lecteur = typeof ref.lecteur === "string" ? ref.lecteur : await acces.lecteur.parDefaut();
  if (!lecteur) return { ok: false, erreur: PAS_REGLEE };
  const [lecture, tous] = await Promise.all([acces.lecteur.lire(lecteur), acces.ma.lecteurs().catch(() => [])]);
  const e = lecture.etat;
  const suivants = (lecture.file?.suivants ?? []).slice(0, 6).map((x) => pourEcran(x, acces!.images));
  const boutons = ctx.jeton
    ? [
        { libelle: e.etat === "lecture" ? "Pause" : "Lecture", genre: "action" as const, jeton: ctx.jeton({ libelle: "Lecture ou pause", outil: "musique_commande", arguments: { lecteur, commande: "basculer" }, usage: "repetable" }) },
        { libelle: "Suivant", genre: "action" as const, jeton: ctx.jeton({ libelle: "Suivant", outil: "musique_commande", arguments: { lecteur, commande: "suivant" }, usage: "repetable" }) },
      ].filter((b) => !!b.jeton)
    : [];
  return {
    ok: true,
    donnees: {
      // Les champs à plat que l'application Android lit déjà (titre, artiste, album, lecteur, etat
      // « lecture » | « pause » | « arret » | « indisponible ») ; `detail` garde tout l'état pour les cartes.
      lecteur, titre: e.titre ?? null, artiste: e.artiste ?? null, album: e.album ?? null, etat: e.etat, detail: e, suivants, ...(lecture.file ? { total: lecture.file.total } : {}),
      lecteurs: tous.map((x) => { const s = etatDuLecteur(x, x.entity_id, ctx.now()); return { lecteur: s.lecteur, nom: s.nom, etat: s.etat }; }),
    },
    resume: e.etat === "lecture" ? `musique sur ${e.nom} : ${e.titre ?? "?"}${e.artiste ? `, de ${e.artiste}` : ""}` : `musique sur ${e.nom} : ${e.etat}`,
    titre: "Musique",
    ...(boutons.length ? { boutons } : {}),
  };
}

const ONGLETS: Record<string, { type: TypeMedia; favori?: boolean }> = {
  "pour-vous": { type: "playlist" }, playlists: { type: "playlist" }, favoris: { type: "track", favori: true },
  recents: { type: "track" }, albums: { type: "album" }, radios: { type: "radio" },
};

export async function resoudreBibliotheque(ref: Record<string, unknown>, ctx: ContexteResolution): Promise<Resolution> {
  if (!acces) return { ok: false, erreur: PAS_REGLEE };
  const onglet = typeof ref.onglet === "string" ? ref.onglet : "pour-vous";
  if (onglet === "reconnues") {
    const p = personneDe(ctx);
    const r = p && acces.reconnues ? acces.reconnues.lister(p, { n: 20 }).reconnues : [];
    return { ok: true, donnees: { onglet, reconnues: r }, resume: `bibliothèque : ${r.length} musique(s) reconnue(s)`, titre: "Bibliothèque" };
  }
  const o = ONGLETS[onglet] ?? ONGLETS["pour-vous"];
  const recherche = typeof ref.recherche === "string" ? ref.recherche : undefined;
  const elements = recherche
    ? (await acces.ma.chercher(recherche, { types: [o.type], limite: 20 })).titres.concat()
    : await acces.ma.bibliotheque(o.type, { ...(o.favori ? { favori: true } : {}), limite: 24, ...(onglet === "recents" ? { ordre: "last_played_desc" } : {}) });
  return {
    ok: true,
    donnees: { onglet, elements: elements.slice(0, 24).map((e) => pourEcran(e, acces!.images)) },
    resume: `bibliothèque (${onglet}) : ${elements.length} élément(s)`,
    titre: "Bibliothèque",
  };
}

export async function resoudreEnceintes(_ref: Record<string, unknown>, ctx: ContexteResolution): Promise<Resolution> {
  if (!acces) return { ok: false, erreur: PAS_REGLEE };
  const tous = await acces.ma.lecteurs();
  const lecteurs = tous.map((x) => { const s = etatDuLecteur(x, x.entity_id, ctx.now()); return { lecteur: s.lecteur, nom: s.nom, etat: s.etat, volume: s.volume ?? null, groupe: s.groupe ?? [], titre: s.titre ?? null }; });
  return { ok: true, donnees: { lecteurs }, resume: `${lecteurs.length} enceinte(s), ${lecteurs.filter((l) => l.etat === "lecture").length} joue(nt)`, titre: "Enceintes" };
}

export async function resoudreMorceau(ref: Record<string, unknown>, ctx: ContexteResolution): Promise<Resolution> {
  if (!acces) return { ok: false, erreur: PAS_REGLEE };
  let m: { titre: string; artiste?: string; album?: string | null; dureeS?: number | null; deezer?: string | null; a?: number } | undefined;
  if (typeof ref.reconnue === "string") {
    const p = personneDe(ctx);
    const r = p && acces.reconnues ? acces.reconnues.lire(p, ref.reconnue) : undefined;
    if (!r) return { ok: false, erreur: "Ce morceau n'est plus dans vos musiques reconnues." };
    m = { titre: r.titre, artiste: r.artiste, album: r.album, dureeS: r.dureeS, deezer: r.deezer, a: r.a };
  } else if (typeof ref.deezer === "string") {
    m = { titre: "Morceau de Deezer", deezer: ref.deezer };
  } else return { ok: false, erreur: "Aucun morceau nommé." };
  const media = m.deezer ? `deezer://track/${m.deezer}` : m.artiste ? `${m.artiste} - ${m.titre}` : m.titre;
  const boutons = ctx.jeton
    ? [
        { libelle: "Jouer à la maison", genre: "action" as const, jeton: ctx.jeton({ libelle: "Jouer à la maison", outil: "musique_jouer", arguments: { media, type: "track", mode: "play" } }) },
        { libelle: "Ajouter à mes favoris", genre: "action" as const, jeton: ctx.jeton({ libelle: "Ajouter à mes favoris", outil: "musique_favori", arguments: { media } }) },
        { libelle: "Mettre dans la file", genre: "action" as const, jeton: ctx.jeton({ libelle: "Mettre dans la file", outil: "musique_jouer", arguments: { media, type: "track", mode: "add" } }) },
      ].filter((b) => !!b.jeton)
    : [];
  return {
    ok: true,
    donnees: { ...m, media, source: m.deezer ? "Deezer" : null },
    resume: `morceau « ${m.titre.slice(0, 60)} »`,
    titre: "Morceau",
    ...(boutons.length ? { boutons } : {}),
  };
}

const MODES = ["play", "next", "add", "replace"] as const;

const plier = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
/** Le média d'une pièce `morceau` (`deezer://track/<n>` ou « artiste - titre ») est-il celui qui joue ? */
export function memeMorceau(media: string, e: { etat: string; titre?: string; artiste?: string; deezer?: string }): boolean {
  if (e.etat !== "lecture" && e.etat !== "pause") return false;
  const dz = /^deezer:\/\/track\/(\d{1,20})$/.exec(media);
  if (dz) return e.deezer === dz[1];
  if (!e.titre) return false;
  const attendu = plier(media);
  return attendu === plier(e.titre) || (!!e.artiste && attendu === plier(`${e.artiste} - ${e.titre}`));
}

export function enregistrerPiecesMusique(): void {
  enregistrerResolveur("musique", resoudreMusique);
  enregistrerResolveur("bibliotheque", resoudreBibliotheque);
  enregistrerResolveur("enceintes", resoudreEnceintes);
  enregistrerResolveur("morceau", resoudreMorceau);
  enregistrerActionPiece("musique_jouer", {
    // Seulement une adresse de Music Assistant ou des mots à chercher, comme la route du lecteur : jamais http://, file://…
    permis: (a, d) => d.son && typeof a.media === "string" && a.media.length > 0 && a.media.length <= 300 && (uriMusique(a.media) || rechercheMusique(a.media))
      && (a.lecteur === undefined || (typeof a.lecteur === "string" && LECTEUR.test(a.lecteur)))
      && (a.type === undefined || (TYPES_MEDIA as readonly unknown[]).includes(a.type)) && (a.mode === undefined || (MODES as readonly unknown[]).includes(a.mode)),
    executer: async (a) => {
      if (!acces) return { ok: false, message: PAS_REGLEE };
      const lecteur = typeof a.lecteur === "string" ? a.lecteur : await acces.lecteur.parDefaut();
      if (!lecteur) return { ok: false, message: PAS_REGLEE };
      await acces.ma.lancer(lecteur, { media: String(a.media), ...(a.type ? { type: a.type as TypeMedia } : {}), enqueue: (a.mode as (typeof MODES)[number]) ?? "play" });
      return { ok: true, message: a.mode === "add" ? "Ajouté à la file." : "C'est parti." };
    },
  });
  // « Ajouter à mes favoris » : Home Assistant ne sait mettre en favori que le morceau qui joue (le bouton
  // favori du lecteur) ; on vérifie donc que c'est bien lui, sinon on le dit au lieu de mettre autre chose.
  enregistrerActionPiece("musique_favori", {
    permis: (a, d) => d.son && typeof a.media === "string" && a.media.length > 0 && a.media.length <= 300
      && (a.lecteur === undefined || (typeof a.lecteur === "string" && LECTEUR.test(a.lecteur))),
    executer: async (a) => {
      if (!acces?.favori) return { ok: false, message: PAS_REGLEE };
      const lecteur = typeof a.lecteur === "string" ? a.lecteur : await acces.lecteur.parDefaut();
      if (!lecteur) return { ok: false, message: PAS_REGLEE };
      const e = (await acces.lecteur.lire(lecteur)).etat;
      if (!memeMorceau(String(a.media), e)) return { ok: false, message: "Jouez-le d'abord : seul le morceau qui joue peut entrer dans les favoris." };
      if (!(await acces.favori(lecteur))) return { ok: false, message: "Ce lecteur ne sait pas ajouter aux favoris." };
      return { ok: true, message: "Ajouté à vos favoris." };
    },
  });
  enregistrerActionPiece("musique_commande", {
    permis: (a, d) => d.son && (COMMANDES as readonly unknown[]).includes(a.commande) && (a.lecteur === undefined || (typeof a.lecteur === "string" && LECTEUR.test(a.lecteur))),
    executer: async (a) => {
      if (!acces) return { ok: false, message: PAS_REGLEE };
      const lecteur = typeof a.lecteur === "string" ? a.lecteur : await acces.lecteur.parDefaut();
      if (!lecteur) return { ok: false, message: PAS_REGLEE };
      await acces.lecteur.commande(lecteur, a.commande as Commande, a.valeur);
      return { ok: true, entites: [lecteur] };
    },
  });
}

enregistrerPiecesMusique();
