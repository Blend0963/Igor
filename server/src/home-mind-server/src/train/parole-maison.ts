/**
 * La maison du jeu de la voix (décision de l'utilisateur du 16 décembre 2026) : les VRAIS appareils de la maison,
 * avec beaucoup de façons de les demander, pour que la voix entraînée envoie les vrais identifiants aux vrais
 * appareils sans chercher. Un appareil qu'elle ne connaît pas se cherche d'abord (familles « inventées » de
 * train/parole-dataset.ts) ; si elle bute, le cœur bascule en ligne (llm/parole-entrainee.ts, raisonDeBascule).
 *
 * Ce dépôt est public : la maison réelle n'y est jamais. Elle vit dans le dépôt privé de travail (un fichier JSON
 * de la forme `Maison`, passé à parole-dataset-cli.ts par `--maison`). Sans ce fichier, `MAISON_EXEMPLE`, inventée.
 *
 * Fin d'un ordre bien fait : rien n'est dit (MUET), l'encart de l'action suffit. Un appareil déjà dans l'état
 * demandé, indisponible, ou une lecture : une phrase courte.
 */
import { MUET, entre, majuscule, parfois, plusieurs, un } from "./parole-outillage.js";
import type { Famille, Hasard } from "./parole-outillage.js";

export interface Appareil {
  /** L'identifiant Home Assistant (light.…, scene.…). */
  id: string;
  /** Le nom que Home Assistant rend (friendly_name). */
  nom: string;
  /** Comment on le dit dans une phrase : « la lumière du salon », « les volets ». */
  dit: string;
  /** D'autres façons de le nommer : « salon », « le plafonnier ». */
  mots?: string[];
  /** Féminin ou pluriel, pour les accords (« allumée », « allumés »). */
  genre?: "m" | "f" | "mp" | "fp";
}
export interface Maison {
  lumieres: Appareil[];
  scenes: Appareil[];
  volets: Appareil[];
  ventilateurs: Appareil[];
  aspirateurs: Appareil[];
  lecteurs: Appareil[];
  /** Des prises ou interrupteurs du quotidien (pas les réglages techniques). */
  prises: Appareil[];
}

/** Une maison inventée, de la même forme, pour les essais et quand la maison réelle n'est pas donnée. */
export const MAISON_EXEMPLE: Maison = {
  lumieres: [
    { id: "light.sejour", nom: "Séjour", dit: "la lumière du séjour", mots: ["séjour", "le séjour"], genre: "f" },
    { id: "light.cuisine", nom: "Cuisine", dit: "la lumière de la cuisine", mots: ["cuisine", "la cuisine"], genre: "f" },
    { id: "light.entree", nom: "Entrée", dit: "la lumière de l'entrée", mots: ["entrée", "l'entrée"], genre: "f" },
  ],
  scenes: [
    { id: "scene.douce", nom: "Douce", dit: "la scène douce", mots: ["douce", "ambiance douce"], genre: "f" },
    { id: "scene.film", nom: "Film", dit: "la scène film", mots: ["film", "mode film"], genre: "f" },
  ],
  volets: [{ id: "cover.volets", nom: "Volets", dit: "les volets", mots: ["volets", "volet roulant"], genre: "mp" }],
  ventilateurs: [{ id: "fan.ventilateur", nom: "Ventilateur", dit: "le ventilateur", mots: ["ventilo"], genre: "m" }],
  aspirateurs: [{ id: "vacuum.robot", nom: "Robot", dit: "l'aspirateur", mots: ["robot", "aspirateur robot"], genre: "m" }],
  lecteurs: [{ id: "media_player.salon", nom: "Enceinte", dit: "l'enceinte", mots: ["enceinte"], genre: "f" }],
  prises: [{ id: "switch.bouilloire", nom: "Bouilloire", dit: "la bouilloire", genre: "f" }],
};

/** Lit et vérifie une maison (fichier du dépôt privé). Lève une erreur claire si la forme n'est pas la bonne. */
export function lireMaison(texte: string): Maison {
  const brut = JSON.parse(texte) as Record<string, unknown>;
  const cles: Array<keyof Maison> = ["lumieres", "scenes", "volets", "ventilateurs", "aspirateurs", "lecteurs", "prises"];
  const domaine: Record<keyof Maison, RegExp> = {
    lumieres: /^light\./, scenes: /^scene\./, volets: /^cover\./, ventilateurs: /^fan\./, aspirateurs: /^vacuum\./, lecteurs: /^media_player\./, prises: /^(switch|input_boolean)\./,
  };
  const m = {} as Maison;
  for (const k of cles) {
    const l = brut[k] ?? [];
    if (!Array.isArray(l)) throw new Error(`maison : « ${k} » doit être une liste`);
    m[k] = l.map((a, i) => {
      const x = a as Appareil;
      if (typeof x.id !== "string" || !domaine[k].test(x.id) || !/^[a-z_]+\.[a-z0-9_]+$/.test(x.id)) throw new Error(`maison : ${k}[${i}].id invalide`);
      if (typeof x.nom !== "string" || typeof x.dit !== "string" || !x.dit.trim()) throw new Error(`maison : ${k}[${i}] sans nom ni « dit »`);
      return { id: x.id, nom: x.nom, dit: x.dit, mots: Array.isArray(x.mots) ? x.mots.filter((s) => typeof s === "string") : [], genre: x.genre ?? "m" };
    });
  }
  if (!m.lumieres.length) throw new Error("maison : au moins une lumière");
  return m;
}

// ---------------------------------------------------------------- petites aides de langue

const accord = (a: Appareil, base: string): string => base + (a.genre === "f" ? "e" : a.genre === "fp" ? "es" : a.genre === "mp" ? "s" : "");
const estOuSont = (a: Appareil): string => (a.genre === "mp" || a.genre === "fp" ? "sont" : "est");
/** Une façon de nommer l'appareil dans une demande. */
function nomme(h: Hasard, a: Appareil): string {
  return un(h, [a.dit, a.dit, ...(a.mots ?? [])]);
}
const etat = (a: Appareil, state: string, attributes?: Record<string, unknown>) => ({ entity_id: a.id, state, name: a.nom, ...(attributes ? { attributes } : {}) });
const politesse = (h: Hasard): string => un(h, ["", "", "", " s'il te plaît", " s'il vous plaît", " stp", " merci"]);

// ---------------------------------------------------------------- les familles de la maison

/** Allumer ou éteindre une ou plusieurs vraies lumières : appel direct, puis rien à dire. */
export const lumiereReelle = (maison: Maison): Famille => (h, f, m) => {
  const n = Math.min(maison.lumieres.length, parfois(h, 0.75) ? 1 : entre(h, 2, maison.lumieres.length));
  const ls = plusieurs(h, maison.lumieres, n);
  const allumer = parfois(h, 0.55);
  const verbe = allumer ? un(h, ["Allume", "Allumez", "Tu peux allumer", "Vous pouvez allumer", "Allume-moi", "Mets", "Rallume", "Peux-tu allumer"]) : un(h, ["Éteins", "Éteignez", "Tu peux éteindre", "Coupe", "Éteins-moi", "Ferme", "Peux-tu éteindre"]);
  const quoi = n === 1 ? nomme(h, ls[0]) : `${ls.slice(0, -1).map((l) => nomme(h, l)).join(", ")} et ${nomme(h, ls[ls.length - 1])}`;
  const demande = verbe === "Mets" ? `Mets ${quoi.startsWith("la lumière") || quoi.startsWith("les") ? quoi : `la lumière ${quoi}`}` : `${verbe} ${quoi}${politesse(h)}`;
  const ids = ls.map((l) => l.id).join(",");
  // Déjà dans l'état demandé : Home Assistant ne change rien, Igor le dit.
  if (n === 1 && parfois(h, 0.15)) {
    return f.tour("maison_deja", m, majuscule(demande), [
      { appels: [{ nom: "call_service", args: { domain: "light", service: allumer ? "turn_on" : "turn_off", entity_id: ids }, resultat: [] }] },
    ], un(h, [`${majuscule(ls[0].dit)} ${estOuSont(ls[0])} déjà ${accord(ls[0], allumer ? "allumé" : "éteint")}.`, `C'était déjà ${allumer ? "allumé" : "éteint"}.`]));
  }
  // Indisponible : l'erreur se dit (et, en vrai, le cœur passe la main au modèle en ligne).
  if (parfois(h, 0.05)) {
    return f.tour("maison_indisponible", m, majuscule(demande), [
      { appels: [{ nom: "call_service", args: { domain: "light", service: allumer ? "turn_on" : "turn_off", entity_id: ids }, resultat: { error: `Entity ${ls[0].id} is unavailable.` } }] },
    ], `${majuscule(ls[0].dit)} ne répond pas, je n'ai pas pu ${allumer ? "l'allumer" : "l'éteindre"}.`);
  }
  return f.tour("maison_lumiere", m, majuscule(demande), [
    { appels: [{ nom: "call_service", args: { domain: "light", service: allumer ? "turn_on" : "turn_off", entity_id: ids }, resultat: ls.map((l) => etat(l, allumer ? "on" : "off")) }] },
  ], MUET);
};

/** Régler une vraie lumière : intensité, blanc chaud ou froid, couleur. */
export const reglageReel = (maison: Maison): Famille => (h, f, m) => {
  const l = un(h, maison.lumieres);
  const sorte = un(h, ["intensite", "intensite", "chaude", "froide", "couleur", "baisse"] as const);
  let demande: string, data: Record<string, unknown>;
  const q = nomme(h, l);
  if (sorte === "intensite") {
    const pct = un(h, [10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90, 100]);
    demande = un(h, [`Mets ${q} à ${pct} %`, `Règle ${q} à ${pct} pour cent`, `${majuscule(q)} à ${pct} %`, `Passe ${q} à ${pct} %`]);
    data = { brightness_pct: pct };
  } else if (sorte === "baisse") {
    const pct = un(h, [10, 20, 30]);
    demande = un(h, [`Baisse ${q}`, `Tamise ${q}`, `Moins fort ${q}`, `Un peu moins de lumière`]);
    data = { brightness_pct: pct };
  } else if (sorte === "chaude" || sorte === "froide") {
    const k = sorte === "chaude" ? un(h, [2200, 2700]) : un(h, [5000, 6500]);
    demande = sorte === "chaude" ? un(h, [`Mets ${q} en blanc chaud`, `Une lumière plus chaude`, `Passe ${q} en chaud`]) : un(h, [`Mets ${q} en blanc froid`, `Lumière du jour`, `Passe ${q} en lumière froide`]);
    data = { color_temp_kelvin: k };
  } else {
    const c = un(h, [["rouge", [255, 0, 0]], ["bleu", [0, 0, 255]], ["vert", [0, 255, 0]], ["violet", [148, 0, 211]], ["orange", [255, 140, 0]], ["rose", [255, 105, 180]], ["jaune", [255, 220, 0]]] as const);
    demande = un(h, [`Mets ${q} en ${c[0]}`, `${majuscule(q)} en ${c[0]}`, `Passe ${q} en ${c[0]}`]);
    data = { rgb_color: [...c[1]] };
  }
  return f.tour("maison_reglage", m, demande, [
    { appels: [{ nom: "call_service", args: { domain: "light", service: "turn_on", entity_id: l.id, data }, resultat: [etat(l, "on")] }] },
  ], MUET);
};

/** Toutes les lumières. */
export const toutesLumieres = (maison: Maison): Famille => (h, f, m) => {
  const allumer = parfois(h, 0.3);
  const demande = allumer ? un(h, ["Allume toutes les lumières", "Allume tout", "Toutes les lumières", "Allume partout"]) : un(h, ["Éteins toutes les lumières", "Éteins tout", "Coupe toutes les lumières", "On éteint tout, je pars", "Éteins partout", "Plus de lumière"]);
  return f.tour("maison_toutes", m, demande, [
    { appels: [{ nom: "call_service", args: { domain: "light", service: allumer ? "turn_on" : "turn_off", entity_id: maison.lumieres.map((l) => l.id).join(",") }, resultat: maison.lumieres.map((l) => etat(l, allumer ? "on" : "off")) }] },
  ], MUET);
};

/** Les vraies scènes, par leur nom et leurs façons de les dire. */
export const sceneReelle = (maison: Maison): Famille => (h, f, m) => {
  const s = un(h, maison.scenes);
  const mot = un(h, [s.nom.toLowerCase(), ...(s.mots ?? [])]);
  const demande = un(h, [`Mets la scène ${mot}`, `Lance la scène ${mot}`, `Active la scène ${mot}`, `Scène ${mot}`, `Mode ${mot}`, `Mets l'ambiance ${mot}`, `Passe en ${mot}`, `Ambiance ${mot}${politesse(h)}`]);
  return f.tour("maison_scene", m, demande, [
    { appels: [{ nom: "call_service", args: { domain: "scene", service: "turn_on", entity_id: s.id }, resultat: [etat(s, new Date(m.d).toISOString())] }] },
  ], MUET);
};

export const voletsReels = (maison: Maison): Famille => (h, f, m) => {
  const v = un(h, maison.volets);
  const sorte = un(h, ["ouvrir", "fermer", "fermer", "position", "stop"] as const);
  const q = nomme(h, v);
  const pos = un(h, [20, 30, 40, 50, 60, 70, 80]);
  const demande = sorte === "ouvrir" ? un(h, [`Ouvre ${q}`, `Remonte ${q}`, `Lève ${q}`, `Ouvre${politesse(h)}`.trim() === "Ouvre" ? `Ouvre ${q}` : `Ouvre ${q}${politesse(h)}`])
    : sorte === "fermer" ? un(h, [`Ferme ${q}`, `Baisse ${q}`, `Descends ${q}`, `Ferme ${q}${politesse(h)}`])
      : sorte === "stop" ? un(h, [`Arrête ${q}`, `Stop ${q}`, `Stoppe ${q}`]) : un(h, [`Mets ${q} à ${pos} %`, `Ouvre ${q} à moitié`.replace("à moitié", pos === 50 ? "à moitié" : `à ${pos} %`)]);
  const service = sorte === "ouvrir" ? "open_cover" : sorte === "fermer" ? "close_cover" : sorte === "stop" ? "stop_cover" : "set_cover_position";
  return f.tour("maison_volets", m, majuscule(demande), [
    { appels: [{ nom: "call_service", args: { domain: "cover", service, entity_id: v.id, ...(sorte === "position" ? { data: { position: pos } } : {}) }, resultat: [etat(v, sorte === "fermer" ? "closing" : sorte === "stop" ? "open" : "opening", { current_position: sorte === "fermer" ? 100 : 0 })] }] },
  ], MUET);
};

export const ventilateurReel = (maison: Maison): Famille => (h, f, m) => {
  const v = un(h, maison.ventilateurs);
  const sorte = un(h, ["on", "off", "vitesse"] as const);
  const q = nomme(h, v);
  const pct = un(h, [20, 33, 50, 66, 80, 100]);
  const demande = sorte === "on" ? un(h, [`Allume ${q}`, `Mets ${q} en marche`, `Lance ${q}`, `Mets un peu d'air`]) : sorte === "off" ? un(h, [`Éteins ${q}`, `Arrête ${q}`, `Coupe ${q}`]) : un(h, [`Mets ${q} à ${pct} %`, `${majuscule(q)} plus fort`, `${majuscule(q)} moins fort`]);
  const service = sorte === "on" ? "turn_on" : sorte === "off" ? "turn_off" : "set_percentage";
  return f.tour("maison_ventilateur", m, demande, [
    { appels: [{ nom: "call_service", args: { domain: "fan", service, entity_id: v.id, ...(sorte === "vitesse" ? { data: { percentage: demande.includes("moins") ? 33 : demande.includes("plus") ? 80 : pct } } : {}) }, resultat: [etat(v, sorte === "off" ? "off" : "on")] }] },
  ], MUET);
};

export const aspirateurReel = (maison: Maison): Famille => (h, f, m) => {
  const a = un(h, maison.aspirateurs);
  const sorte = un(h, ["start", "start", "base", "pause"] as const);
  const q = nomme(h, a);
  const demande = sorte === "start" ? un(h, [`Lance ${q}`, `Lance le ménage`, `Passe l'aspirateur`, `Démarre ${q}`, `Aspire la maison`]) : sorte === "base" ? un(h, [`Renvoie ${q} à sa base`, `${majuscule(q)} à la base`, `Range ${q}`]) : un(h, [`Mets ${q} en pause`, `Arrête ${q}`, `Pause ${q}`]);
  const service = sorte === "start" ? "start" : sorte === "base" ? "return_to_base" : "pause";
  return f.tour("maison_aspirateur", m, demande, [
    { appels: [{ nom: "call_service", args: { domain: "vacuum", service, entity_id: a.id }, resultat: [etat(a, sorte === "start" ? "cleaning" : sorte === "base" ? "returning" : "paused")] }] },
  ], MUET);
};

export const lecteurReel = (maison: Maison): Famille => (h, f, m) => {
  const l = un(h, maison.lecteurs);
  const sorte = un(h, ["on", "off", "pause", "lecture", "suivant"] as const);
  const q = nomme(h, l);
  const demande = sorte === "on" ? un(h, [`Allume ${q}`, `Démarre ${q}`]) : sorte === "off" ? un(h, [`Éteins ${q}`, `Coupe ${q}`]) : sorte === "pause" ? un(h, [`Mets ${q} en pause`, `Pause sur ${q}`]) : sorte === "lecture" ? un(h, [`Relance ${q}`, `Remets la lecture sur ${q}`]) : un(h, [`Morceau suivant sur ${q}`, `Passe au suivant sur ${q}`]);
  const service = { on: "turn_on", off: "turn_off", pause: "media_pause", lecture: "media_play", suivant: "media_next_track" }[sorte];
  return f.tour("maison_lecteur", m, demande, [
    { appels: [{ nom: "call_service", args: { domain: "media_player", service, entity_id: l.id }, resultat: [etat(l, sorte === "off" ? "off" : sorte === "pause" ? "paused" : "playing")] }] },
  ], MUET);
};

export const priseReelle = (maison: Maison): Famille => (h, f, m) => {
  const p = un(h, maison.prises);
  const on = parfois(h, 0.5);
  const domaine = p.id.split(".")[0];
  return f.tour("maison_prise", m, `${on ? un(h, ["Allume", "Mets en marche", "Lance", "Active"]) : un(h, ["Éteins", "Arrête", "Coupe", "Désactive"])} ${nomme(h, p)}`, [
    { appels: [{ nom: "call_service", args: { domain: domaine, service: on ? "turn_on" : "turn_off", entity_id: p.id }, resultat: [etat(p, on ? "on" : "off")] }] },
  ], MUET);
};

/** Lire l'état d'un vrai appareil : une phrase. */
export const etatReel = (maison: Maison): Famille => (h, f, m) => {
  const tous = [...maison.lumieres, ...maison.volets, ...maison.ventilateurs, ...maison.aspirateurs];
  const a = un(h, tous);
  const dom = a.id.split(".")[0];
  const q = nomme(h, a);
  if (dom === "light") {
    const on = parfois(h, 0.5);
    return f.tour("maison_etat", m, un(h, [`${majuscule(q)} est allumée ?`, `Est-ce que ${q} est allumée ?`, `J'ai laissé ${q} allumée ?`]), [
      { appels: [{ nom: "get_state", args: { entity_id: a.id }, resultat: etat(a, on ? "on" : "off", on ? { brightness: entre(h, 30, 255) } : undefined) }] },
    ], on ? `Oui, ${a.dit} ${estOuSont(a)} ${accord(a, "allumé")}.` : `Non, ${a.dit} ${estOuSont(a)} ${accord(a, "éteint")}.`);
  }
  if (dom === "cover") {
    const pos = un(h, [0, 0, 100, 100, 40]);
    return f.tour("maison_etat", m, un(h, [`${majuscule(q)} sont fermés ?`, `Les volets sont ouverts ?`, `Où en sont ${q} ?`]), [
      { appels: [{ nom: "get_state", args: { entity_id: a.id }, resultat: etat(a, pos === 0 ? "closed" : "open", { current_position: pos }) }] },
    ], pos === 0 ? `${majuscule(a.dit)} ${estOuSont(a)} ${accord(a, "fermé")}.` : pos === 100 ? `${majuscule(a.dit)} ${estOuSont(a)} ${accord(a, "ouvert")}.` : `${majuscule(a.dit)} ${estOuSont(a)} ${accord(a, "ouvert")} à ${pos} %.`);
  }
  if (dom === "vacuum") {
    const s = un(h, ["docked", "cleaning", "returning"]);
    return f.tour("maison_etat", m, un(h, [`Où en est ${q} ?`, `${majuscule(q)} a fini ?`]), [
      { appels: [{ nom: "get_state", args: { entity_id: a.id }, resultat: etat(a, s, { battery_level: entre(h, 20, 100) }) }] },
    ], s === "docked" ? `${majuscule(a.dit)} est sur sa base.` : s === "cleaning" ? `${majuscule(a.dit)} est en train de nettoyer.` : `${majuscule(a.dit)} rentre à sa base.`);
  }
  const on = parfois(h, 0.5);
  return f.tour("maison_etat", m, `${majuscule(q)} tourne ?`, [
    { appels: [{ nom: "get_state", args: { entity_id: a.id }, resultat: etat(a, on ? "on" : "off") } ] },
  ], on ? `Oui, ${a.dit} est en marche.` : `Non, ${a.dit} est arrêté.`);
};

/** Les familles de la maison et leur poids (sur 1 000 pour tout le jeu). */
export function famillesMaison(maison: Maison): Array<readonly [Famille, number]> {
  const l: Array<readonly [Famille, number]> = [[lumiereReelle(maison), 95], [reglageReel(maison), 30], [toutesLumieres(maison), 15], [etatReel(maison), 25]];
  if (maison.scenes.length) l.push([sceneReelle(maison), 35]);
  if (maison.volets.length) l.push([voletsReels(maison), 25]);
  if (maison.ventilateurs.length) l.push([ventilateurReel(maison), 10]);
  if (maison.aspirateurs.length) l.push([aspirateurReel(maison), 10]);
  if (maison.lecteurs.length) l.push([lecteurReel(maison), 12]);
  if (maison.prises.length) l.push([priseReelle(maison), 8]);
  return l;
}
