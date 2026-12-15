/**
 * Le jeu d'entraînement de la voix (la parole locale), sans aucune donnée personnelle.
 *
 * - Les outils sont les vrais (train/parole-outils.ts), raccourcis comme le cœur les envoie à la voix entraînée
 *   (llm/parole-entrainee.ts) ; chaque appel d'un exemple est vérifié contre leur schéma (`verifierAppel`).
 * - La maison est inventée à chaque exemple (pièces et appareils tirés au sort) : le modèle apprend à chercher un
 *   appareil avec search_entities, jamais à retenir des noms.
 * - Les messages ont exactement la forme du moteur : consigne fixe, historique (texte seul, comme les fils), contexte
 *   du moment juste avant la demande, puis les appels d'outils et la réponse dite.
 *
 * Sortie : des lignes `{"messages": [...]}` (format OpenAI : `tool_calls` avec `arguments` en texte JSON, messages
 * `tool`), plus la liste des outils à part (la même pour tous les exemples).
 */
import type OpenAI from "openai";
import { CONSIGNE_PAROLE_ENTRAINEE, contexteParole } from "../llm/parole-entrainee.js";

export interface MessageEntrainement {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  tool_calls?: Array<{ id: string; type: "function"; function: { name: string; arguments: string } }>;
  tool_call_id?: string;
}
export interface ExempleParole {
  famille: string;
  messages: MessageEntrainement[];
}

// ---------------------------------------------------------------- hasard reproductible

type Hasard = () => number;
export function hasard(graine: number): Hasard {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const un = <T,>(h: Hasard, l: readonly T[]): T => l[Math.floor(h() * l.length)];
const entre = (h: Hasard, a: number, b: number): number => a + Math.floor(h() * (b - a + 1));
const parfois = (h: Hasard, p: number): boolean => h() < p;
const majuscule = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
function plusieurs<T>(h: Hasard, l: readonly T[], n: number): T[] {
  const copie = [...l];
  const sortie: T[] = [];
  while (sortie.length < n && copie.length) sortie.push(copie.splice(Math.floor(h() * copie.length), 1)[0]);
  return sortie;
}

// ---------------------------------------------------------------- la maison inventée

interface Piece { nom: string; slug: string; le: string; du: string; dans: string }
const PIECES: Piece[] = [
  { nom: "salon", slug: "salon", le: "le salon", du: "du salon", dans: "dans le salon" },
  { nom: "cuisine", slug: "cuisine", le: "la cuisine", du: "de la cuisine", dans: "dans la cuisine" },
  { nom: "chambre", slug: "chambre", le: "la chambre", du: "de la chambre", dans: "dans la chambre" },
  { nom: "chambre d'amis", slug: "chambre_amis", le: "la chambre d'amis", du: "de la chambre d'amis", dans: "dans la chambre d'amis" },
  { nom: "chambre des enfants", slug: "chambre_enfants", le: "la chambre des enfants", du: "de la chambre des enfants", dans: "dans la chambre des enfants" },
  { nom: "bureau", slug: "bureau", le: "le bureau", du: "du bureau", dans: "dans le bureau" },
  { nom: "salle de bain", slug: "salle_de_bain", le: "la salle de bain", du: "de la salle de bain", dans: "dans la salle de bain" },
  { nom: "entrée", slug: "entree", le: "l'entrée", du: "de l'entrée", dans: "dans l'entrée" },
  { nom: "couloir", slug: "couloir", le: "le couloir", du: "du couloir", dans: "dans le couloir" },
  { nom: "salle à manger", slug: "salle_a_manger", le: "la salle à manger", du: "de la salle à manger", dans: "dans la salle à manger" },
  { nom: "garage", slug: "garage", le: "le garage", du: "du garage", dans: "dans le garage" },
  { nom: "jardin", slug: "jardin", le: "le jardin", du: "du jardin", dans: "dans le jardin" },
  { nom: "terrasse", slug: "terrasse", le: "la terrasse", du: "de la terrasse", dans: "sur la terrasse" },
  { nom: "cellier", slug: "cellier", le: "le cellier", du: "du cellier", dans: "dans le cellier" },
  { nom: "mezzanine", slug: "mezzanine", le: "la mezzanine", du: "de la mezzanine", dans: "dans la mezzanine" },
];
const SORTES_LUMIERE = [
  { id: "plafonnier", nom: "Plafonnier", le: "le plafonnier", f: false, pl: false }, { id: "lampe", nom: "Lampe", le: "la lampe", f: true, pl: false },
  { id: "lampadaire", nom: "Lampadaire", le: "le lampadaire", f: false, pl: false }, { id: "ruban", nom: "Ruban LED", le: "le ruban LED", f: false, pl: false },
  { id: "spots", nom: "Spots", le: "les spots", f: false, pl: true }, { id: "suspension", nom: "Suspension", le: "la suspension", f: true, pl: false },
  { id: "applique", nom: "Applique", le: "l'applique", f: true, pl: false },
];

interface Etat { entity_id: string; state: string; name: string; attributes?: Record<string, unknown> }
/** Une lumière, avec de quoi en parler : « le plafonnier du salon », « est allumé ». */
interface Lumiere extends Etat { dit: string; accord: string }
function lumieres(h: Hasard, p: Piece, n: number, etat: "on" | "off" | "mixte"): Lumiere[] {
  return plusieurs(h, SORTES_LUMIERE, n).map((s) => {
    const allumee = etat === "mixte" ? parfois(h, 0.5) : etat === "on";
    return {
      entity_id: `light.${p.slug}_${s.id}`,
      state: allumee ? "on" : "off",
      name: `${s.nom} ${p.du}`,
      dit: `${s.le} ${p.du}`,
      accord: s.pl ? "sont allumés" : s.f ? "est allumée" : "est allumé",
      attributes: allumee ? { brightness: entre(h, 60, 255), color_mode: un(h, ["color_temp", "rgbw", "brightness"]) } : { supported_color_modes: [un(h, ["color_temp", "rgbw", "brightness"])] },
    };
  });
}
const json = (v: unknown): string => JSON.stringify(v, (k, x) => (k === "dit" || k === "accord" ? undefined : x));

// ---------------------------------------------------------------- dates du moment

const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
interface Moment { d: Date; heure: number; minute: number }
function moment(h: Hasard): Moment {
  const d = new Date(Date.UTC(entre(h, 2026, 2027), entre(h, 0, 11), entre(h, 1, 28), entre(h, 6, 23), entre(h, 0, 59)));
  return { d, heure: d.getUTCHours(), minute: d.getUTCMinutes() };
}
const pad = (n: number): string => String(n).padStart(2, "0");
const jourIso = (d: Date): string => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const plusJours = (d: Date, n: number): Date => new Date(d.getTime() + n * 86_400_000);
const heureDite = (h: number, m: number): string => (m === 0 ? `${h} h` : `${h} h ${pad(m)}`);
const jourDit = (d: Date): string => `${JOURS[d.getUTCDay()]} ${d.getUTCDate() === 1 ? "1er" : d.getUTCDate()} ${MOIS[d.getUTCMonth()]}`;
/** Le prochain jour de la semaine `j` (0 = dimanche) strictement après `d`. */
function prochain(d: Date, j: number): Date {
  const n = ((j - d.getUTCDay() + 7) % 7) || 7;
  return plusJours(d, n);
}

// ---------------------------------------------------------------- fabrique d'un exemple

const SOUVENIRS = [
  "La personne préfère une lumière chaude le soir.", "Le chat de la maison s'appelle Moka.", "La personne fait du vélo le dimanche matin.",
  "La personne se lève vers 7 h en semaine.", "La personne n'aime pas les réponses longues.", "La personne travaille à domicile le mercredi.",
  "La personne aime le jazz.", "La personne est végétarienne.", "La voiture est une citadine électrique.", "La personne a un potager.",
];

/** Comme on parle vraiment : « Igor, … », « Dis-moi, … », parfois sans majuscule ni ponctuation (la transcription). */
function tournure(h: Hasard, demande: string): string {
  const debut = un(h, ["", "", "", "", "Igor, ", "Dis Igor, ", "Igor ", "Euh, ", "Dis-moi, ", "Est-ce que tu peux… ", "Hé Igor, "]);
  let d = debut && !debut.endsWith("… ") ? demande.charAt(0).toLowerCase() + demande.slice(1) : demande;
  if (debut.endsWith("… ")) d = demande;
  if (parfois(h, 0.25)) d = d.replace(/[ ?!.]+$/, "");
  if (parfois(h, 0.15)) d = d.toLowerCase();
  return `${debut}${d}`;
}

interface Etape { appels: Array<{ nom: string; args: Record<string, unknown>; resultat: unknown }> }
class Fabrique {
  private n = 0;
  constructor(private readonly h: Hasard) {}
  private id(): string {
    this.n++;
    let s = "";
    for (let i = 0; i < 9; i++) s += un(this.h, [..."abcdefghijklmnopqrstuvwxyz0123456789"]);
    return `call_${s}`;
  }
  /** Un tour complet : historique éventuel, demande, appels d'outils, réponse dite. */
  tour(famille: string, m: Moment, demande: string, etapes: Etape[], reponse: string, historique: Array<[string, string]> = []): ExempleParole {
    const h = this.h;
    const souvenirs = parfois(h, 0.35) ? plusieurs(h, SOUVENIRS, entre(h, 1, 3)) : [];
    const messages: MessageEntrainement[] = [{ role: "system", content: CONSIGNE_PAROLE_ENTRAINEE }];
    for (const [q, r] of historique) messages.push({ role: "user", content: q }, { role: "assistant", content: r });
    messages.push({ role: "system", content: contexteParole({ maintenant: m.d, fuseau: "UTC", souvenirs }) });
    messages.push({ role: "user", content: tournure(h, demande) });
    for (const e of etapes) {
      const appels = e.appels.map((a) => ({ ...a, id: this.id() }));
      messages.push({ role: "assistant", content: "", tool_calls: appels.map((a) => ({ id: a.id, type: "function" as const, function: { name: a.nom, arguments: json(a.args) } })) });
      for (const a of appels) messages.push({ role: "tool", tool_call_id: a.id, content: typeof a.resultat === "string" ? a.resultat : json(a.resultat) });
    }
    messages.push({ role: "assistant", content: reponse });
    return { famille, messages };
  }
}

// ---------------------------------------------------------------- les familles

type Famille = (h: Hasard, f: Fabrique, m: Moment) => ExempleParole;
const FAIT = ["C'est fait.", "Voilà, c'est fait.", "C'est fait !", "Entendu, c'est fait.", "Très bien."];

const lumiereAllumer: Famille = (h, f, m) => {
  const p = un(h, PIECES);
  const allumer = parfois(h, 0.55);
  const n = entre(h, 1, 3);
  const ls = lumieres(h, p, n, allumer ? "off" : "on");
  const pluriel = n > 1 || parfois(h, 0.3);
  const verbe = allumer ? un(h, ["Allume", "Allumez", "Tu peux allumer", "Vous pouvez allumer", "Mets", "Allume-moi"]) : un(h, ["Éteins", "Éteignez", "Tu peux éteindre", "Coupe", "Éteins-moi"]);
  const quoi = pluriel ? un(h, [`les lumières ${p.du}`, `la lumière ${p.du}`, `${p.le}`]) : un(h, [`la lumière ${p.du}`, `la lampe ${p.du}`, ls[0].dit]);
  const demande = verbe === "Mets" ? `Mets la lumière ${p.dans}` : `${verbe} ${quoi}${un(h, ["", "", " s'il te plaît", " stp", " s'il vous plaît"])}`;
  const query = un(h, [`lumière ${p.nom}`, `${p.nom} lumière`, p.nom, `lampe ${p.nom}`]);
  const ids = ls.map((l) => l.entity_id).join(",");
  const apres = ls.map((l) => ({ ...l, state: allumer ? "on" : "off" }));
  const reponse = un(h, [
    ...FAIT,
    allumer ? `C'est allumé ${p.dans}.` : `C'est éteint ${p.dans}.`,
    allumer ? `J'ai allumé ${n > 1 ? `les lumières ${p.du}` : `la lumière ${p.du}`}.` : `J'ai éteint ${n > 1 ? `les lumières ${p.du}` : `la lumière ${p.du}`}.`,
  ]);
  return f.tour("lumiere", m, majuscule(demande), [
    { appels: [{ nom: "search_entities", args: { query }, resultat: ls }] },
    { appels: [{ nom: "call_service", args: { domain: "light", service: allumer ? "turn_on" : "turn_off", entity_id: ids }, resultat: apres }] },
  ], reponse);
};

const lumiereReglage: Famille = (h, f, m) => {
  const p = un(h, PIECES);
  const ls = lumieres(h, p, 1, "on");
  const l = ls[0];
  const sorte = un(h, ["intensite", "chaude", "froide", "couleur"] as const);
  let demande: string, data: Record<string, unknown>, reponse: string;
  if (sorte === "intensite") {
    const pct = un(h, [10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 100]);
    demande = un(h, [`Mets la lumière ${p.du} à ${pct} %`, `Baisse la lumière ${p.du} à ${pct} pour cent`, `Règle ${p.le} à ${pct} %`]);
    data = { brightness_pct: pct };
    reponse = un(h, [`C'est à ${pct} %.`, `La lumière ${p.du} est à ${pct} %.`, "C'est fait."]);
  } else if (sorte === "chaude" || sorte === "froide") {
    const k = sorte === "chaude" ? un(h, [2200, 2700]) : un(h, [5000, 6500]);
    demande = sorte === "chaude" ? un(h, [`Mets une lumière plus chaude ${p.dans}`, `Lumière chaude ${p.dans}`, `Passe ${p.le} en blanc chaud`]) : un(h, [`Mets une lumière froide ${p.dans}`, `Passe ${p.le} en blanc froid`, `Lumière du jour ${p.dans}`]);
    data = { color_temp_kelvin: k };
    reponse = un(h, ["C'est fait.", sorte === "chaude" ? "Voilà, une lumière plus chaude." : "Voilà, une lumière plus froide."]);
  } else {
    const c = un(h, [["rouge", [255, 0, 0]], ["bleu", [0, 0, 255]], ["vert", [0, 255, 0]], ["violet", [148, 0, 211]], ["orange", [255, 140, 0]], ["rose", [255, 105, 180]]] as const);
    demande = un(h, [`Mets ${p.le} en ${c[0]}`, `Lumière ${c[0]} ${p.dans}`, `Passe la lumière ${p.du} en ${c[0]}`]);
    data = { rgb_color: [...c[1]] };
    reponse = un(h, [`C'est en ${c[0]}.`, "C'est fait.", `Voilà, ${p.le} est en ${c[0]}.`]);
  }
  return f.tour("lumiere_reglage", m, demande, [
    { appels: [{ nom: "search_entities", args: { query: `lumière ${p.nom}` }, resultat: ls }] },
    { appels: [{ nom: "call_service", args: { domain: "light", service: "turn_on", entity_id: l.entity_id, data }, resultat: [{ ...l, state: "on" }] }] },
  ], reponse);
};

const toutEteindre: Famille = (h, f, m) => {
  const ps = plusieurs(h, PIECES, entre(h, 2, 4));
  const toutes = ps.flatMap((p) => lumieres(h, p, entre(h, 1, 2), "mixte"));
  if (!toutes.some((l) => l.state === "on")) toutes[0].state = "on";
  const allumees = toutes.filter((l) => l.state === "on");
  return f.tour("tout_eteindre", m, un(h, ["Éteins toutes les lumières", "Éteins tout", "Coupe toutes les lumières de la maison", "On éteint tout, je pars"]), [
    { appels: [{ nom: "get_entities", args: { domain: "light" }, resultat: toutes }] },
    { appels: [{ nom: "call_service", args: { domain: "light", service: "turn_off", entity_id: allumees.map((l) => l.entity_id).join(",") }, resultat: allumees.map((l) => ({ ...l, state: "off" })) }] },
  ], un(h, [`J'ai éteint ${allumees.length > 1 ? `les ${allumees.length} lumières allumées` : "la seule lumière allumée"}.`, "Tout est éteint.", "C'est fait, tout est éteint."]));
};

const quellesAllumees: Famille = (h, f, m) => {
  const ps = plusieurs(h, PIECES, entre(h, 2, 4));
  const toutes = ps.flatMap((p) => lumieres(h, p, entre(h, 1, 2), "mixte"));
  const on = toutes.filter((l) => l.state === "on");
  const reponse = on.length === 0 ? "Aucune lumière n'est allumée." : on.length === 1 ? `Seul${on[0].accord.endsWith("ée") ? "e" : on[0].accord.startsWith("sont") ? "s" : ""} ${on[0].dit} ${on[0].accord}.` : `${on.length} lumières sont allumées : ${on.slice(0, 3).map((l) => l.dit).join(", ")}${on.length > 3 ? ", entre autres" : ""}.`;
  return f.tour("lecture_lumieres", m, un(h, ["Quelles lumières sont allumées ?", "Il y a des lumières allumées ?", "J'ai laissé de la lumière quelque part ?"]), [
    { appels: [{ nom: "get_entities", args: { domain: "light" }, resultat: toutes }] },
  ], reponse);
};

const volets: Famille = (h, f, m) => {
  const p = un(h, PIECES.filter((x) => !["couloir", "cellier", "entree"].includes(x.slug)));
  const garage = p.slug === "garage";
  const id = garage ? "cover.porte_garage" : `cover.volet_${p.slug}`;
  const nom = garage ? "Porte du garage" : `Volet ${p.du}`;
  const sorte = un(h, ["ouvrir", "fermer", "position"] as const);
  const pos = un(h, [20, 30, 50, 70]);
  const demande = sorte === "ouvrir" ? un(h, [`Ouvre ${garage ? "la porte du garage" : `le volet ${p.du}`}`, `Remonte le volet ${p.du}`, `Ouvre les volets ${p.du}`]) : sorte === "fermer" ? un(h, [`Ferme ${garage ? "la porte du garage" : `le volet ${p.du}`}`, `Baisse le volet ${p.du}`, `Descends les volets ${p.du}`]) : `Mets le volet ${p.du} à ${pos} %`;
  const service = sorte === "ouvrir" ? "open_cover" : sorte === "fermer" ? "close_cover" : "set_cover_position";
  const etat = { entity_id: id, state: sorte === "fermer" ? "open" : "closed", name: nom, attributes: { current_position: sorte === "fermer" ? 100 : 0, device_class: garage ? "garage" : "shutter" } };
  const apres = { ...etat, state: sorte === "fermer" ? "closing" : "opening" };
  return f.tour("volet", m, demande, [
    { appels: [{ nom: "search_entities", args: { query: garage ? "porte garage" : `volet ${p.nom}` }, resultat: [etat] }] },
    { appels: [{ nom: "call_service", args: { domain: "cover", service, entity_id: id, ...(sorte === "position" ? { data: { position: pos } } : {}) }, resultat: [apres] }] },
  ], sorte === "position" ? un(h, [`Le volet descend à ${pos} %.`, "C'est fait."]) : un(h, [sorte === "ouvrir" ? "Ça s'ouvre." : "Ça se ferme.", "C'est fait.", sorte === "ouvrir" ? `J'ouvre ${garage ? "la porte du garage" : `le volet ${p.du}`}.` : `Je ferme ${garage ? "la porte du garage" : `le volet ${p.du}`}.`]));
};

const PRISES = [
  { id: "cafetiere", nom: "Cafetière", dit: "la cafetière" }, { id: "bouilloire", nom: "Bouilloire", dit: "la bouilloire" }, { id: "ventilateur", nom: "Ventilateur", dit: "le ventilateur" },
  { id: "sapin", nom: "Guirlande du sapin", dit: "le sapin" }, { id: "arrosage", nom: "Arrosage", dit: "l'arrosage" }, { id: "imprimante", nom: "Imprimante", dit: "l'imprimante" },
  { id: "deshumidificateur", nom: "Déshumidificateur", dit: "le déshumidificateur" }, { id: "fontaine_chat", nom: "Fontaine du chat", dit: "la fontaine du chat" },
];
const prise: Famille = (h, f, m) => {
  const x = un(h, PRISES);
  const on = parfois(h, 0.5);
  const id = `switch.${x.id}`;
  return f.tour("prise", m, `${on ? un(h, ["Allume", "Mets en marche", "Lance"]) : un(h, ["Éteins", "Arrête", "Coupe"])} ${x.dit}`, [
    { appels: [{ nom: "search_entities", args: { query: x.dit.replace(/^(la |le |l')/, "") }, resultat: [{ entity_id: id, state: on ? "off" : "on", name: x.nom }] }] },
    { appels: [{ nom: "call_service", args: { domain: "switch", service: on ? "turn_on" : "turn_off", entity_id: id }, resultat: [{ entity_id: id, state: on ? "on" : "off", name: x.nom }] }] },
  ], un(h, [...FAIT, on ? `${majuscule(x.dit)} est en marche.` : `${majuscule(x.dit)} est arrêté${x.dit.startsWith("la ") ? "e" : ""}.`]));
};

const chauffage: Famille = (h, f, m) => {
  const p = un(h, PIECES.filter((x) => ["salon", "chambre", "bureau", "salle_de_bain", "chambre_enfants", "chambre_amis"].includes(x.slug)));
  const t = un(h, [17, 18, 18.5, 19, 19.5, 20, 20.5, 21, 22]);
  const id = `climate.${p.slug}`;
  const tDite = String(t).replace(".", ",");
  return f.tour("chauffage", m, un(h, [`Mets le chauffage ${p.du} à ${tDite} degrés`, `Règle ${p.le} sur ${tDite}`, `Je voudrais ${tDite} degrés ${p.dans}`]), [
    { appels: [{ nom: "search_entities", args: { query: `chauffage ${p.nom}` }, resultat: [{ entity_id: id, state: "heat", name: `Radiateur ${p.du}`, attributes: { current_temperature: t - 1.5, temperature: 19, hvac_modes: ["off", "heat"] } }] }] },
    { appels: [{ nom: "call_service", args: { domain: "climate", service: "set_temperature", entity_id: id, data: { temperature: t } }, resultat: [{ entity_id: id, state: "heat", name: `Radiateur ${p.du}`, attributes: { current_temperature: t - 1.5, temperature: t } }] }] },
  ], un(h, [`C'est réglé sur ${tDite} degrés.`, `Le chauffage ${p.du} est à ${tDite} degrés.`, "C'est fait."]));
};

const temperature: Famille = (h, f, m) => {
  const p = un(h, [...PIECES.filter((x) => !["garage", "jardin", "terrasse"].includes(x.slug)), { nom: "extérieur", slug: "exterieur", le: "dehors", du: "extérieure", dans: "dehors" }]);
  const v = p.slug === "exterieur" ? entre(h, -40, 320) / 10 : entre(h, 160, 245) / 10;
  const hum = entre(h, 35, 70);
  const vDite = String(v).replace(".", ",");
  const res = [{ entity_id: `sensor.${p.slug}_temperature`, state: String(v), name: `Température ${p.du}`, attributes: { unit_of_measurement: "°C", device_class: "temperature" } }];
  if (parfois(h, 0.5)) res.push({ entity_id: `sensor.${p.slug}_humidite`, state: String(hum), name: `Humidité ${p.du}`, attributes: { unit_of_measurement: "%", device_class: "humidity" } });
  return f.tour("temperature", m, un(h, [`Quelle température fait-il ${p.dans} ?`, `Il fait combien ${p.dans} ?`, `C'est quoi la température ${p.du} ?`]), [
    { appels: [{ nom: "search_entities", args: { query: `température ${p.nom}` }, resultat: res }] },
  ], un(h, [`Il fait ${vDite} degrés ${p.dans}.`, `${vDite} degrés ${p.dans}.`, `Il fait ${vDite} °C ${p.dans}${res.length > 1 ? `, avec ${hum} % d'humidité` : ""}.`]));
};

const ouvertures: Famille = (h, f, m) => {
  const x = un(h, [{ id: "porte_entree", nom: "Porte d'entrée", dit: "la porte d'entrée", q: "porte entrée", f: true }, { id: "fenetre_cuisine", nom: "Fenêtre de la cuisine", dit: "la fenêtre de la cuisine", q: "fenêtre cuisine", f: true }, { id: "portail", nom: "Portail", dit: "le portail", q: "portail", f: false }, { id: "baie_salon", nom: "Baie vitrée du salon", dit: "la baie vitrée", q: "baie vitrée", f: true }]);
  const ouvert = parfois(h, 0.4);
  const ferme = x.f ? "fermée" : "fermé", ouv = x.f ? "ouverte" : "ouvert";
  return f.tour("ouverture", m, un(h, [`${majuscule(x.dit)} est fermé${x.f ? "e" : ""} ?`, `Est-ce que ${x.dit} est ouvert${x.f ? "e" : ""} ?`, `J'ai bien fermé ${x.dit} ?`]), [
    { appels: [{ nom: "search_entities", args: { query: x.q }, resultat: [{ entity_id: `binary_sensor.${x.id}`, state: ouvert ? "on" : "off", name: x.nom, attributes: { device_class: x.id.startsWith("fenetre") || x.id.startsWith("baie") ? "window" : "door" } }] }] },
  ], ouvert ? `Non, ${x.dit} est ${ouv}.` : `Oui, ${x.dit} est ${ferme}.`);
};

const introuvable: Famille = (h, f, m) => {
  const x = un(h, ["le jacuzzi", "la piscine", "le robot tondeuse", "la hotte", "le sauna", "l'aquarium", "la lumière du grenier", "le climatiseur"]);
  return f.tour("introuvable", m, `${un(h, ["Allume", "Éteins", "Mets en marche"])} ${x}`, [
    { appels: [{ nom: "search_entities", args: { query: x.replace(/^(la |le |l')/, "") }, resultat: [] }] },
  ], un(h, [`Je ne trouve pas ${x} parmi les appareils de la maison.`, `Je n'ai pas d'appareil qui corresponde à ${x}.`]));
};

const echec: Famille = (h, f, m) => {
  const p = un(h, PIECES);
  const ls = lumieres(h, p, 1, "off");
  return f.tour("echec", m, `Allume la lumière ${p.du}`, [
    { appels: [{ nom: "search_entities", args: { query: `lumière ${p.nom}` }, resultat: ls.map((l) => ({ ...l, state: "unavailable" })) }] },
    { appels: [{ nom: "call_service", args: { domain: "light", service: "turn_on", entity_id: ls[0].entity_id }, resultat: { error: "Entity is unavailable." } }] },
  ], un(h, [`Je n'ai pas pu : la lumière ${p.du} ne répond pas.`, `La lumière ${p.du} est injoignable, je n'ai pas pu l'allumer.`]));
};

const ambigu: Famille = (h, f, m) => {
  const p = un(h, PIECES);
  const ls = lumieres(h, p, entre(h, 2, 3), "off");
  const noms = ls.map((l) => l.name.split(" ")[0].toLowerCase());
  return f.tour("ambigu", m, un(h, [`Allume la lampe ${p.du}`, `Allume une lumière ${p.dans}`]), [
    { appels: [{ nom: "search_entities", args: { query: `lampe ${p.nom}` }, resultat: ls }] },
  ], `Laquelle : ${noms.slice(0, -1).join(", ")} ou ${noms[noms.length - 1]} ?`);
};

// ------------------------------------------------ sources d'Igor

const TITRES = {
  general: ["Le Parlement adopte le budget après un long débat", "Une tempête attendue sur la façade atlantique", "Grève dans les transports régionaux jeudi", "Le prix de l'électricité baisse au 1er février", "Hausse du chômage au dernier trimestre", "Un nouveau plan pour la rénovation des logements", "Sommet européen sur l'énergie à Bruxelles", "Les ventes de voitures électriques progressent", "Neige précoce dans les Alpes", "Fermeture temporaire d'une autoroute dans le Sud-Est"],
  sport: ["Victoire de l'équipe de France de rugby face à l'Écosse", "Le club lyonnais s'impose en championnat", "Fin de saison pour un pilier de la sélection", "Le cyclisme dévoile le parcours de la grande boucle", "Le handball féminin qualifié pour la finale"],
};
const actualites: Famille = (h, f, m) => {
  const sport = parfois(h, 0.25);
  const theme = sport ? "sport" : un(h, ["general", "general", "afp"]);
  const t = plusieurs(h, sport ? TITRES.sport : TITRES.general, entre(h, 3, 5));
  const demande = sport ? un(h, ["Quoi de neuf dans le sport ?", "Les actus sport", "Les résultats sportifs du jour ?"]) : un(h, ["Quelles sont les actus du jour ?", "Les infos", "Donne-moi les actualités", "Quoi de neuf dans le monde ?", "C'est quoi les gros titres ?", "Les infos du jour s'il te plaît", "Qu'est-ce qui se passe aujourd'hui dans l'actualité ?"]);
  const args: Record<string, unknown> = { theme, ...(parfois(h, 0.5) ? { nombre: 5 } : {}) };
  const res = { theme, titres: t.map((x, i) => ({ titre: x, source: un(h, ["AFP", "France Info", "L'Équipe"]), il_y_a_min: 10 + i * entre(h, 5, 40) })) };
  const reponse = `${un(h, ["Voici les titres : ", "Au programme : ", "Les principaux titres : "])}${t.slice(0, 3).map((x) => x.charAt(0).toLowerCase() + x.slice(1)).join(" ; ")}.`;
  return f.tour("actualites", m, demande, [{ appels: [{ nom: "actualites", args, resultat: res }] }], reponse);
};
const actualitesVides: Famille = (h, f, m) =>
  f.tour("actualites_vides", m, un(h, ["Les actus du jour ?", "Les infos"]), [{ appels: [{ nom: "actualites", args: { theme: "general" }, resultat: { error: "Aucun flux n'a pu être lu." } }] }],
    un(h, ["Je n'ai pas pu lire les actualités pour le moment.", "Les actualités ne répondent pas pour l'instant, je ne peux pas vous les donner."]));

const BOURSE = [["CAC 40", 7000, 8200], ["Nasdaq", 15000, 21000], ["Dow Jones", 36000, 45000], ["DAX", 16000, 21000], ["Bitcoin", 50000, 110000], ["Or", 2000, 3000], ["Pétrole Brent", 60, 95]] as const;
const bourse: Famille = (h, f, m) => {
  const b = un(h, BOURSE);
  const v = Math.round((b[1] + h() * (b[2] - b[1])) * 100) / 100;
  const varPct = Math.round((h() * 4 - 2) * 100) / 100;
  const vDit = v.toLocaleString("fr-FR", { maximumFractionDigits: v > 1000 ? 0 : 2 });
  const pDit = Math.abs(varPct).toLocaleString("fr-FR");
  const demande = un(h, [`Comment va le ${b[0]} ?`, `Le ${b[0]} aujourd'hui ?`, `Combien vaut le ${b[0]} ?`, `La Bourse, le ${b[0]} ?`]);
  return f.tour("bourse", m, demande.replace("le Or", "l'or").replace("le Bitcoin", "le bitcoin"), [
    { appels: [{ nom: "bourse", args: { noms: [b[0]] }, resultat: { valeurs: [{ nom: b[0], valeur: v, variation_pct: varPct, devise: b[0] === "CAC 40" || b[0] === "DAX" ? "points" : "USD" }] } }] },
  ], `${majuscule(b[0] === "Or" ? "l'or" : `le ${b[0]}`)} est à ${vDit}, ${varPct >= 0 ? "en hausse" : "en baisse"} de ${pDit} % aujourd'hui.`);
};

const recherche: Famille = (h, f, m) => {
  const x = un(h, [
    ["la recette du far breton", "recette far breton", "Far breton : farine, sucre, œufs, lait et pruneaux ; cuisson 45 minutes à 200 °C.", "Pour un far breton : farine, sucre, œufs, lait et pruneaux, puis environ 45 minutes au four à 200 degrés."],
    ["les horaires de la piscine municipale", "horaires piscine municipale", "La piscine municipale est ouverte de 12 h à 14 h et de 17 h à 20 h en semaine.", "La piscine municipale est ouverte de midi à 14 heures et de 17 à 20 heures en semaine."],
    ["la hauteur du mont Blanc", "hauteur mont Blanc", "Le mont Blanc culmine à 4 805 mètres selon le dernier relevé.", "Le mont Blanc mesure environ 4 805 mètres."],
    ["comment détartrer une bouilloire", "détartrer bouilloire", "Faire bouillir un mélange d'eau et de vinaigre blanc, laisser reposer une heure puis rincer.", "Faites bouillir de l'eau avec du vinaigre blanc, laissez reposer une heure, puis rincez."],
  ] as const);
  return f.tour("recherche", m, un(h, [`Cherche sur internet ${x[0]}`, `Regarde sur internet ${x[0]}`, `Tu peux chercher ${x[0]} sur le web ?`]), [
    { appels: [{ nom: "web_search", args: { query: x[1] }, resultat: { resultats: [{ titre: majuscule(x[1]), extrait: x[2], url: "https://exemple.fr/article" }] } }] },
  ], x[3]);
};

// ------------------------------------------------ agenda, notes, rappels

const RDV = ["Dentiste", "Réunion d'équipe", "Garagiste", "Coiffeur", "Dîner chez des amis", "Rendez-vous chez le médecin", "Cours de yoga", "Contrôle technique", "Appel avec le comptable", "Anniversaire de Léa"];
const agendaLire: Famille = (h, f, m) => {
  const quand = un(h, ["aujourd'hui", "demain", "jour"] as const);
  const jour = quand === "aujourd'hui" ? m.d : quand === "demain" ? plusJours(m.d, 1) : prochain(m.d, entre(h, 1, 5));
  const dit = quand === "jour" ? JOURS[jour.getUTCDay()] : quand;
  const n = entre(h, 0, 3);
  const evs = plusieurs(h, RDV, n).map((t, i) => {
    const hh = 8 + i * 3 + entre(h, 0, 2);
    return { id: `ev-${entre(h, 1000, 9999)}`, titre: t, debut: `${jourIso(jour)}T${pad(hh)}:${un(h, ["00", "30"])}`, fin: `${jourIso(jour)}T${pad(hh + 1)}:00`, ...(parfois(h, 0.3) ? { lieu: un(h, ["Centre-ville", "Au bureau", "À la maison"]) } : {}) };
  });
  const demande = un(h, [`Qu'est-ce que j'ai ${dit} ?`, `J'ai quoi de prévu ${dit} ?`, `Mon agenda de ${dit} ?`, `J'ai des rendez-vous ${dit} ?`]).replace("de aujourd'hui", "d'aujourd'hui").replace("de demain", "de demain");
  const args = quand === "aujourd'hui" && parfois(h, 0.5) ? {} : { de: jourIso(jour) };
  const hd = (s: string) => { const [a, b] = s.slice(11).split(":").map(Number); return heureDite(a, b); };
  const reponse = n === 0 ? un(h, [`Rien de prévu ${dit}.`, `Votre agenda est libre ${dit}.`]) : n === 1 ? `Vous avez ${evs[0].titre.toLowerCase()} à ${hd(evs[0].debut)}.` : `Vous avez ${n} rendez-vous : ${evs.map((e) => `${e.titre.toLowerCase()} à ${hd(e.debut)}`).join(", ")}.`;
  return f.tour("agenda_lire", m, demande, [{ appels: [{ nom: "agenda_lire", args, resultat: { evenements: evs } }] }], reponse);
};
const agendaMontrer: Famille = (h, f, m) => {
  const demain = parfois(h, 0.4);
  return f.tour("agenda_montrer", m, un(h, demain ? ["Montre-moi mon agenda de demain", "Affiche demain"] : ["Montre-moi mon agenda", "Affiche mon agenda", "Montre-moi ma journée"]), [
    { appels: [{ nom: "montrer", args: { type: "agenda", ref: { jour: demain ? "demain" : "aujourdhui" } }, resultat: { ok: true, resume: `${entre(h, 0, 4)} rendez-vous ${demain ? "demain" : "aujourd'hui"}.` } }] },
  ], un(h, ["Voici votre agenda.", demain ? "Voici votre journée de demain." : "Voici votre journée."]));
};
const agendaAjouter: Famille = (h, f, m) => {
  const t = un(h, RDV);
  const j = entre(h, 1, 6);
  const jour = prochain(m.d, j);
  const hh = entre(h, 8, 19), mm = un(h, [0, 0, 30, 15]);
  const demande = un(h, [`Ajoute ${t.toLowerCase()} ${JOURS[j]} à ${heureDite(hh, mm)}`, `Note dans mon agenda : ${t.toLowerCase()}, ${JOURS[j]} ${heureDite(hh, mm)}`, `Mets ${t.toLowerCase()} ${JOURS[j]} à ${heureDite(hh, mm)} dans l'agenda`]);
  const debut = `${jourIso(jour)}T${pad(hh)}:${pad(mm)}`;
  return f.tour("agenda_ajouter", m, demande, [
    { appels: [{ nom: "agenda_ajouter", args: { titre: t, debut }, resultat: { ok: true, id: `ev-${entre(h, 1000, 9999)}`, titre: t, debut, fin: `${jourIso(jour)}T${pad(hh + 1)}:${pad(mm)}` } }] },
  ], `C'est noté : ${t.toLowerCase()} ${jourDit(jour)} à ${heureDite(hh, mm)}.`);
};
const agendaChercher: Famille = (h, f, m) => {
  const t = un(h, ["Dentiste", "Garagiste", "Coiffeur", "Contrôle technique"]);
  const jour = plusJours(m.d, entre(h, 2, 40));
  const hh = entre(h, 8, 18);
  return f.tour("agenda_chercher", m, un(h, [`C'est quand mon rendez-vous chez le ${t.toLowerCase()} ?`, `Quand est le ${t.toLowerCase()} ?`]).replace("chez le contrôle technique", "du contrôle technique").replace("le contrôle", "le contrôle"), [
    { appels: [{ nom: "agenda_chercher", args: { texte: t.toLowerCase() }, resultat: { evenements: [{ id: `ev-${entre(h, 1000, 9999)}`, titre: t, debut: `${jourIso(jour)}T${pad(hh)}:00` }] } }] },
  ], `C'est ${jourDit(jour)} à ${heureDite(hh, 0)}.`);
};

const COURSES = ["lait", "pain", "œufs", "beurre", "pommes", "café", "riz", "pâtes", "fromage", "yaourts", "tomates", "papier toilette", "lessive", "farine", "chocolat", "jambon", "salade", "bananes", "eau gazeuse", "liquide vaisselle"];
const listeAjouter: Famille = (h, f, m) => {
  const e = plusieurs(h, COURSES, entre(h, 1, 3));
  const dit = e.length === 1 ? e[0] : `${e.slice(0, -1).join(", ")} et ${e[e.length - 1]}`;
  return f.tour("liste_ajouter", m, un(h, [`Ajoute ${dit} à la liste de courses`, `Mets ${dit} sur la liste des courses`, `Il faut acheter ${dit}`, `Note ${dit} dans les courses`]), [
    { appels: [{ nom: "liste_ajouter", args: { elements: e, liste: "Courses" }, resultat: { ok: true, liste: "Courses", ajoutes: e.length, deja: 0 } }] },
  ], un(h, ["C'est ajouté à la liste de courses.", `J'ai ajouté ${dit} aux courses.`, "C'est noté."]));
};
const listeLire: Famille = (h, f, m) => {
  const e = plusieurs(h, COURSES, entre(h, 2, 6));
  const id = `n-${entre(h, 1000, 9999)}`;
  const texte = `# Courses\n${e.map((x) => `- [ ] ${x}`).join("\n")}`;
  return f.tour("liste_lire", m, un(h, ["Qu'est-ce qu'il y a sur la liste de courses ?", "Lis-moi la liste des courses", "Il reste quoi à acheter ?"]), [
    { appels: [{ nom: "notes_chercher", args: { texte: "courses" }, resultat: { notes: [{ id, titre: "Courses", sorte: "liste" }] } }] },
    { appels: [{ nom: "notes_lire", args: { note: id }, resultat: { id, titre: "Courses", texte } }] },
  ], `Sur la liste : ${e.slice(0, -1).join(", ")} et ${e[e.length - 1]}.`);
};
const listeCocher: Famille = (h, f, m) => {
  const e = plusieurs(h, COURSES, entre(h, 1, 2));
  const dit = e.join(" et ");
  return f.tour("liste_cocher", m, un(h, [`J'ai pris ${dit}`, `Coche ${dit} sur la liste`, `C'est bon pour ${dit}`]), [
    { appels: [{ nom: "liste_cocher", args: { elements: e, coche: true, liste: "Courses" }, resultat: { ok: true, coches: e.length } }] },
  ], un(h, ["C'est coché.", `J'ai coché ${dit}.`]));
};
const noteCreer: Famille = (h, f, m) => {
  const t = un(h, ["appeler le plombier", "racheter des ampoules", "rendre le livre à la médiathèque", "prendre rendez-vous chez l'ophtalmo", "vérifier la pression des pneus", "réserver le restaurant pour samedi"]);
  return f.tour("note_creer", m, un(h, [`Prends une note : ${t}`, `Note : ${t}`, `Fais-moi une note pour ${t}`]), [
    { appels: [{ nom: "notes_creer", args: { texte: majuscule(t) }, resultat: { ok: true, id: `n-${entre(h, 1000, 9999)}` } }] },
  ], un(h, ["C'est noté.", "Note prise.", "C'est dans vos notes."]));
};

const rappel: Famille = (h, f, m) => {
  const t = un(h, ["sortir les poubelles", "appeler ma sœur", "arroser les plantes", "prendre mes médicaments", "sortir le gâteau du four", "relancer la machine", "rentrer le linge"]);
  const sorte = un(h, ["minutes", "heures", "demain", "heure"] as const);
  let args: Record<string, unknown>, quand: string, demande: string;
  const texte = majuscule(t.replace("ma sœur", "votre sœur").replace("mes ", "vos "));
  if (sorte === "minutes") {
    const n = un(h, [5, 10, 15, 20, 30, 45]);
    const fin = new Date(m.d.getTime() + n * 60_000);
    args = { kind: "reminder", text: texte, in_minutes: n };
    quand = `à ${heureDite(fin.getUTCHours(), fin.getUTCMinutes())}`;
    demande = `Rappelle-moi de ${t} dans ${n} minutes`;
  } else if (sorte === "heures") {
    const n = un(h, [1, 2, 3]);
    const fin = new Date(m.d.getTime() + n * 3_600_000);
    args = { kind: "reminder", text: texte, in_hours: n };
    quand = `à ${heureDite(fin.getUTCHours(), fin.getUTCMinutes())}`;
    demande = `Rappelle-moi de ${t} dans ${n === 1 ? "une heure" : `${n} heures`}`;
  } else if (sorte === "demain") {
    const hh = un(h, [7, 8, 9, 18, 19]);
    args = { kind: "reminder", text: texte, in_days: 1, time: `${pad(hh)}:00` };
    quand = `demain à ${heureDite(hh, 0)}`;
    demande = `Rappelle-moi demain à ${hh} heures de ${t}`;
  } else {
    const hh = Math.min(23, m.heure + entre(h, 1, 3)), mm = un(h, [0, 30]);
    args = { kind: "reminder", text: texte, time: `${pad(hh)}:${pad(mm)}` };
    quand = `à ${heureDite(hh, mm)}`;
    demande = `Rappelle-moi à ${heureDite(hh, mm)} de ${t}`;
  }
  return f.tour("rappel", m, demande, [{ appels: [{ nom: "schedule_task", args, resultat: { ok: true, id: `t-${entre(h, 100, 999)}`, when: quand } }] }],
    un(h, [`Entendu, je vous le rappelle ${quand}.`, `C'est noté, rappel ${quand}.`]));
};
const rappelsLister: Famille = (h, f, m) => {
  const n = entre(h, 0, 3);
  const r = plusieurs(h, ["Sortir les poubelles", "Arroser les plantes", "Appeler votre sœur"], n).map((t, i) => ({ id: `t-${100 + i}`, kind: "reminder", text: t, when: `${un(h, ["aujourd'hui", "demain"])} à ${entre(h, 7, 21)} h` }));
  return f.tour("rappels_lister", m, un(h, ["Quels sont mes rappels ?", "J'ai des rappels en cours ?"]), [{ appels: [{ nom: "list_scheduled_tasks", args: {}, resultat: { taches: r } }] }],
    n === 0 ? "Vous n'avez aucun rappel en cours." : `Vous avez ${n === 1 ? "un rappel" : `${n} rappels`} : ${r.map((x) => `${x.text.toLowerCase()} ${x.when}`).join(", ")}.`);
};

// ------------------------------------------------ téléphone

const PRENOMS = ["Julien", "Camille", "Thomas", "Sarah", "Nicolas", "Léa", "Antoine", "Chloé", "Maxime", "Inès", "Hugo", "Manon"];
const numero = (h: Hasard): string => `06${Array.from({ length: 8 }, () => entre(h, 0, 9)).join("")}`;
const appeler: Famille = (h, f, m) => {
  const p = un(h, PRENOMS);
  const n = numero(h);
  return f.tour("appeler", m, un(h, [`Appelle ${p}`, `Tu peux appeler ${p} ?`, `Passe un coup de fil à ${p}`]), [
    { appels: [{ nom: "phone_contacts", args: { requete: p }, resultat: { contacts: [{ nom: `${p} ${un(h, ["Martin", "Bernard", "Petit", "Durand", "Moreau"])}`, numeros: [n] }] } }] },
    { appels: [{ nom: "phone_appeler", args: { numero: n, nom: p }, resultat: { ok: true } }] },
  ], un(h, [`J'appelle ${p}.`, `Appel de ${p} en cours.`]));
};
const smsLire: Famille = (h, f, m) => {
  const p = un(h, PRENOMS);
  const t = un(h, ["Je serai là vers 19 h.", "Tu peux prendre du pain ?", "Bien arrivé, bisous.", "On décale à demain ?"]);
  return f.tour("sms_lire", m, un(h, ["J'ai des messages ?", "Lis-moi mes derniers SMS", "Qui m'a écrit ?"]), [
    { appels: [{ nom: "phone_sms", args: { action: "lire", limite: 5 }, resultat: { messages: [{ de: p, texte: t, il_y_a_min: entre(h, 2, 90) }] } }] },
  ], `${p} vous a écrit : « ${t} »`);
};
const smsEnvoyer: Famille = (h, f, m) => {
  const p = un(h, PRENOMS);
  const n = numero(h);
  const t = un(h, ["J'arrive dans dix minutes", "Je suis en retard", "Bonne soirée", "Je te rappelle plus tard"]);
  return f.tour("sms_envoyer", m, `Envoie un SMS à ${p} : ${t.toLowerCase()}`, [
    { appels: [{ nom: "phone_contacts", args: { requete: p }, resultat: { contacts: [{ nom: p, numeros: [n] }] } }] },
    { appels: [{ nom: "phone_sms", args: { action: "envoyer", numero: n, nom: p, texte: t }, resultat: { ok: true } }] },
  ], un(h, [`Message envoyé à ${p}.`, `C'est envoyé à ${p}.`]));
};
const notifications: Famille = (h, f, m) => {
  const n = entre(h, 0, 3);
  const TITRE: Record<string, string> = { Messages: "Nouveau message", Mail: "Nouvel e-mail", Agenda: "Rendez-vous dans une heure", Banque: "Opération enregistrée", Livraison: "Colis en route" };
  const apps = plusieurs(h, Object.keys(TITRE), n).map((a) => ({ application: a, titre: TITRE[a], cle: `k${entre(h, 100, 999)}` }));
  return f.tour("notifications", m, un(h, ["J'ai des notifications ?", "Lis mes notifications", "Quoi de neuf sur mon téléphone ?"]), [
    { appels: [{ nom: "phone_notifications", args: { action: "lire" }, resultat: { notifications: apps } }] },
  ], n === 0 ? "Aucune notification." : `${n === 1 ? "Une notification" : `${n} notifications`} : ${apps.map((a) => `${a.application}, ${a.titre.toLowerCase()}`).join(" ; ")}.`);
};
const minuteur: Famille = (h, f, m) => {
  const min = un(h, [1, 3, 5, 10, 12, 15, 20, 25, 30, 45]);
  const nom = parfois(h, 0.3) ? un(h, ["pâtes", "œufs", "gâteau", "lessive"]) : undefined;
  const pour = nom ? ` pour ${nom === "gâteau" ? "le gâteau" : nom === "lessive" ? "la lessive" : `les ${nom}`}` : "";
  return f.tour("minuteur", m, un(h, [`Mets un minuteur de ${min} minutes${pour}`, `Minuteur ${min} minutes${pour}`, `Lance un minuteur de ${min} minutes${pour}`]), [
    { appels: [{ nom: "phone_minuteur", args: { action: "minuteur", secondes: min * 60, ...(nom ? { nom } : {}) }, resultat: { ok: true } }] },
  ], un(h, [`C'est parti pour ${min} minutes.`, `Minuteur de ${min} minutes lancé.`]));
};
const reveil: Famille = (h, f, m) => {
  const hh = entre(h, 5, 9), mm = un(h, [0, 0, 15, 30, 45]);
  return f.tour("reveil", m, un(h, [`Réveille-moi à ${heureDite(hh, mm)}`, `Mets un réveil à ${heureDite(hh, mm)}`, `Alarme demain ${heureDite(hh, mm)}`]), [
    { appels: [{ nom: "phone_minuteur", args: { action: "reveil", heure: hh, minute: mm }, resultat: { ok: true } }] },
  ], `Réveil réglé à ${heureDite(hh, mm)}.`);
};
const telephoneDivers: Famille = (h, f, m) => {
  const x = un(h, [
    ["Allume la lampe torche", "phone_lampe", { allumee: true }, "La lampe est allumée."],
    ["Éteins la lampe de poche", "phone_lampe", { allumee: false }, "La lampe est éteinte."],
    ["Mets mon téléphone en silencieux", "phone_son", { mode: "silencieux" }, "Votre téléphone est en silencieux."],
    ["Mode ne pas déranger", "phone_son", { mode: "ne_pas_deranger" }, "Ne pas déranger est activé."],
    ["Remets la sonnerie", "phone_son", { mode: "normal" }, "La sonnerie est remise."],
    ["Pause", "phone_medias", { commande: "pause" }, "C'est en pause."],
    ["Morceau suivant", "phone_medias", { commande: "suivant" }, "Morceau suivant."],
    ["Reprends la musique", "phone_medias", { commande: "lecture" }, "Ça reprend."],
    ["Ouvre Waze", "phone_application", { nom: "Waze" }, "J'ouvre Waze."],
    ["Ouvre l'appareil photo", "phone_application", { nom: "Appareil photo" }, "J'ouvre l'appareil photo."],
    ["Raccroche", "phone_appel", { action: "raccrocher" }, "C'est raccroché."],
    ["Décroche", "phone_appel", { action: "repondre" }, "Je décroche."],
  ] as const);
  return f.tour("telephone", m, x[0], [{ appels: [{ nom: x[1], args: { ...x[2] }, resultat: { ok: true } }] }], x[3]);
};
const batterie: Famille = (h, f, m) => {
  const b = entre(h, 5, 100);
  const charge = parfois(h, 0.3);
  return f.tour("batterie", m, un(h, ["Il me reste combien de batterie ?", "Ma batterie ?", "Mon téléphone est chargé ?"]), [
    { appels: [{ nom: "phone_etat", args: {}, resultat: { batterie: b, en_charge: charge, reseau: "wifi" } }] },
  ], `Il vous reste ${b} % de batterie${charge ? ", en charge" : ""}.`);
};

// ------------------------------------------------ météo, musique, son, santé, caméra

const meteo: Famille = (h, f, m) => {
  const demain = parfois(h, 0.35);
  const t = entre(h, -3, 28);
  const ciel = un(h, ["ciel clair", "nuageux", "pluie faible", "averses", "éclaircies", "brouillard"]);
  const pleut = /pluie|averses/.test(ciel);
  const pluie = pleut ? "pluie en cours" : parfois(h, 0.4) ? `pluie probable vers ${entre(h, 9, 20)} h` : "pas de pluie prévue";
  return f.tour("meteo", m, un(h, demain ? ["Quel temps fera-t-il demain ?", "La météo de demain ?", "Il va pleuvoir demain ?"] : ["Quel temps fait-il ?", "La météo ?", "Il fait quel temps dehors ?", "Je prends un parapluie ?"]), [
    { appels: [{ nom: "montrer", args: { type: "meteo", ref: { lieu: "maison", ...(demain ? { quand: "demain" } : {}) } }, resultat: { ok: true, resume: `${demain ? "Demain" : "Maintenant"} : ${t} °C, ${ciel} ; ${pluie}.` } }] },
  ], `${demain ? "Demain" : "En ce moment"}, ${t} degrés, ${ciel}${pleut ? "" : pluie.startsWith("pas") ? ", pas de pluie prévue" : `, avec de la ${pluie}`}.`);
};
const quelleChanson: Famille = (h, f, m) =>
  f.tour("ecouter_musique", m, un(h, ["C'est quoi cette chanson ?", "Tu connais ce morceau ?", "Qui chante ça ?"]), [
    { appels: [{ nom: "ecouter_musique", args: {}, resultat: { ok: true, consigne: "Réponds seulement « J'écoute. »" } }] },
  ], "J'écoute.");
const son: Famille = (h, f, m) => {
  // Comme le vrai outil (llm/son-outil.ts) : sans quantité, Igor lit le niveau, le dit et demande de combien (10 % proposé) ;
  // avec une quantité ou un niveau, il agit et dit d'où il part et où il arrive.
  const tele = parfois(h, 0.5);
  const cible = tele ? { cible: "tele" } : {};
  const nom = tele ? "Télé" : "Son de la maison";
  const sujet = tele ? "La télé" : "Le son";
  const avant = entre(h, 2, 8) * 10;
  const monte = parfois(h, 0.5);
  const lu = { success: true, message: tele ? `Son de la maison à ${entre(h, 2, 6) * 10} %. Télé à ${avant} %.` : `Son de la maison à ${avant} %.` };
  const fait = (de: number, a: number) => ({ success: true, message: `${nom} : de ${de} % à ${a} %.` });
  const borne = (v: number) => Math.min(100, Math.max(0, v));
  const genre = un(h, ["vague", "suite", "ecart", "niveau", "muet"] as const);
  if (genre === "vague") {
    const demande = tele ? un(h, monte ? ["Monte le son de la télé", "Augmente le son de la télé", "La télé plus fort"] : ["Baisse le son de la télé", "Moins fort la télé", "Baisse la télé"])
      : un(h, monte ? ["Monte le son", "Plus fort", "Augmente le volume"] : ["Baisse le son", "Moins fort", "Baisse le volume"]);
    return f.tour("son", m, demande, [{ appels: [{ nom: "regler_son", args: { ...cible }, resultat: lu }] }],
      `${sujet} est à ${avant} %. Je ${monte ? "monte" : "baisse"} de combien ? 10 % ?`);
  }
  if (genre === "suite") {
    const pas = un(h, [10, 10, 20, 5] as const);
    const reponse = pas === 10 ? un(h, ["Oui", "Oui, 10", "Vas-y"]) : `De ${pas}`;
    const apres = borne(monte ? avant + pas : avant - pas);
    return f.tour("son", m, reponse, [{ appels: [{ nom: "regler_son", args: { ...cible, ecart: monte ? pas : -pas }, resultat: fait(avant, apres) }] }],
      `${sujet} passe de ${avant} à ${apres} %.`,
      [[tele ? (monte ? "Monte le son de la télé" : "Baisse le son de la télé") : (monte ? "Monte le son" : "Baisse le son"),
        `${sujet} est à ${avant} %. Je ${monte ? "monte" : "baisse"} de combien ? 10 % ?`]]);
  }
  if (genre === "ecart") {
    const pas = un(h, [10, 20, 30] as const);
    const apres = borne(monte ? avant + pas : avant - pas);
    return f.tour("son", m, `${monte ? "Monte" : "Baisse"} ${tele ? "le son de la télé" : "le son"} de ${pas} %`,
      [{ appels: [{ nom: "regler_son", args: { ...cible, ecart: monte ? pas : -pas }, resultat: fait(avant, apres) }] }],
      `${sujet} passe de ${avant} à ${apres} %.`);
  }
  if (genre === "niveau") {
    const v = entre(h, 1, 9) * 10;
    return f.tour("son", m, tele ? `Mets la télé à ${v}` : `Mets le volume à ${v}`,
      [{ appels: [{ nom: "regler_son", args: { ...cible, volume: v }, resultat: fait(avant, v) }] }], `${sujet} passe de ${avant} à ${v} %.`);
  }
  const coupe = parfois(h, 0.5);
  return f.tour("son", m, coupe ? "Coupe le son" : "Remets le son", [{ appels: [{ nom: "regler_son", args: { muet: coupe }, resultat: { success: true, message: coupe ? `Son de la maison coupé (${avant} %).` : `Son de la maison à ${avant} %.` } }] }],
    coupe ? "Le son est coupé." : "Le son est remis.");
};
const sommeil: Famille = (h, f, m) => {
  const min = entre(h, 300, 540);
  const score = entre(h, 45, 95);
  return f.tour("sante", m, un(h, ["Comment j'ai dormi ?", "Ma nuit était comment ?", "J'ai dormi combien de temps ?"]), [
    { appels: [{ nom: "lire_sante", args: { quoi: "sommeil" }, resultat: { nuits: [{ date: jourIso(m.d), duree_min: min, profond_min: Math.round(min * 0.2), score }] } }] },
  ], `Vous avez dormi ${Math.floor(min / 60)} h ${pad(min % 60)}, avec un score de ${score} sur 100.`);
};
const camera: Famille = (h, f, m) => {
  const v = un(h, [["entrée", "camera.entree", "Personne devant la porte, un colis est posé sur le paillasson.", "Personne devant la porte, mais un colis est posé sur le paillasson."], ["jardin", "camera.jardin", "Le jardin est vide, il fait nuit.", "Le jardin est vide."], ["garage", "camera.garage", "Une voiture est garée, la porte est fermée.", "La voiture est là et la porte est fermée."]] as const);
  return f.tour("camera", m, un(h, [`Il y a quelqu'un ${v[0] === "entrée" ? "devant la porte" : `dans le ${v[0]}`} ?`, `Qu'est-ce qu'on voit sur la caméra ${v[0] === "entrée" ? "de l'entrée" : `du ${v[0]}`} ?`]), [
    { appels: [{ nom: "search_entities", args: { query: `caméra ${v[0]}` }, resultat: [{ entity_id: v[1], state: "idle", name: `Caméra ${v[0] === "entrée" ? "de l'entrée" : `du ${v[0]}`}` }] }] },
    { appels: [{ nom: "look_at_camera", args: { entity_id: v[1] }, resultat: { description: v[2] } }] },
  ], v[3]);
};

// ------------------------------------------------ sans outil

const conversation: Famille = (h, f, m) => {
  const x = un(h, [
    ["Bonjour Igor", "Bonjour ! Que puis-je faire pour vous ?"], ["Merci", "Avec plaisir."], ["Merci beaucoup Igor", "Je vous en prie."], ["Ça va ?", "Très bien, merci. Et vous ?"],
    ["Bonne nuit", "Bonne nuit, dormez bien."], ["Tu es qui ?", "Je suis Igor, l'assistant de la maison."], ["Raconte-moi une blague", "Pourquoi les plongeurs plongent-ils toujours en arrière ? Parce que sinon, ils tombent dans le bateau."],
    ["Quelle est la capitale du Portugal ?", "C'est Lisbonne."], ["Combien font 15 % de 80 ?", "Ça fait 12."], ["Combien de grammes dans une livre ?", "Une livre fait 500 grammes."],
    ["C'est quoi un mammifère ?", "Un animal qui allaite ses petits, comme le chat, la baleine ou l'humain."], ["Donne-moi un synonyme de rapide", "Vous pouvez dire vif, prompt ou véloce."],
    ["Laisse tomber", "D'accord."], ["Rien, c'est bon", "Très bien."], ["Combien de jours en février cette année ?", "__fevrier"],
  ] as const);
  let r: string = x[1];
  if (r === "__fevrier") {
    const a = m.d.getUTCFullYear();
    r = `${(a % 4 === 0 && a % 100 !== 0) || a % 400 === 0 ? 29 : 28} jours.`;
  }
  return f.tour("conversation", m, x[0], [], r);
};
const heureDate: Famille = (h, f, m) => {
  const x = un(h, ["heure", "jour", "date"] as const);
  return f.tour("heure", m, x === "heure" ? un(h, ["Quelle heure est-il ?", "Il est quelle heure ?"]) : x === "jour" ? un(h, ["On est quel jour ?", "Quel jour sommes-nous ?"]) : "On est le combien ?", [],
    x === "heure" ? `Il est ${heureDite(m.heure, m.minute)}.` : `Nous sommes ${jourDit(m.d)}.`);
};
const ailleurs: Famille = (h, f, m) => {
  const x = un(h, [
    ["Crée une automatisation qui allume le salon au coucher du soleil", "Les automatisations se font dans un fil écrit : demandez-la-moi là, je vous la prépare."],
    ["Fais une routine pour fermer les volets à 21 h", "Les routines se préparent dans un fil écrit : demandez-la-moi là."],
    ["Oublie que j'aime le jazz", "Pour oublier un souvenir, demandez-le-moi dans un fil écrit."],
    ["Combien j'ai consommé d'électricité cette semaine ?", "L'historique de consommation se consulte dans un fil écrit : demandez-le-moi là."],
  ] as const);
  return f.tour("ailleurs", m, x[0], [], x[1]);
};
const impossible: Famille = (h, f, m) => {
  const x = un(h, [["Commande une pizza", "Je ne sais pas commander de repas."], ["Achète des billets de train pour Lyon", "Je ne peux pas acheter de billets."], ["Fais le ménage", "Ça, je ne sais pas le faire."], ["Qui va gagner le match ce soir ?", "Je ne peux pas le savoir à l'avance."]] as const);
  return f.tour("impossible", m, x[0], [], x[1]);
};

// ------------------------------------------------ suites (avec historique)

const suiteLumiere: Famille = (h, f, m) => {
  const p1 = un(h, PIECES), p2 = un(h, PIECES.filter((x) => x !== p1));
  const ls = lumieres(h, p2, 1, "off");
  return f.tour("suite", m, un(h, [`Et ${p2.dans} ?`, `Pareil ${p2.dans}`, `Et ${p2.le} aussi`]), [
    { appels: [{ nom: "search_entities", args: { query: `lumière ${p2.nom}` }, resultat: ls }] },
    { appels: [{ nom: "call_service", args: { domain: "light", service: "turn_on", entity_id: ls[0].entity_id }, resultat: [{ ...ls[0], state: "on" }] }] },
  ], un(h, [`C'est allumé ${p2.dans} aussi.`, "C'est fait."]), [[`Allume la lumière ${p1.du}`, "C'est fait."]]);
};
const suiteMeteo: Famille = (h, f, m) => {
  const t = entre(h, -2, 25);
  return f.tour("suite", m, un(h, ["Et demain ?", "Et pour demain ?"]), [
    { appels: [{ nom: "montrer", args: { type: "meteo", ref: { lieu: "maison", quand: "demain" } }, resultat: { ok: true, resume: `Demain : ${t} °C, nuageux ; pas de pluie prévue.` } }] },
  ], `Demain, ${t} degrés, nuageux, sans pluie.`, [["Quel temps fait-il ?", `En ce moment, ${entre(h, -2, 25)} degrés, ciel clair.`]]);
};

/** Les familles et leur poids dans le jeu (les ordres de la maison d'abord : c'est là que la voix se trompait). */
export const FAMILLES: ReadonlyArray<readonly [Famille, number]> = [
  [lumiereAllumer, 18], [lumiereReglage, 7], [toutEteindre, 3], [quellesAllumees, 3], [volets, 6], [prise, 5], [chauffage, 4], [temperature, 5],
  [ouvertures, 4], [introuvable, 3], [echec, 2], [ambigu, 3],
  [actualites, 6], [actualitesVides, 1], [bourse, 4], [recherche, 3],
  [agendaLire, 6], [agendaMontrer, 3], [agendaAjouter, 4], [agendaChercher, 2],
  [listeAjouter, 5], [listeLire, 3], [listeCocher, 2], [noteCreer, 3], [rappel, 6], [rappelsLister, 2],
  [appeler, 3], [smsLire, 2], [smsEnvoyer, 2], [notifications, 3], [minuteur, 4], [reveil, 2], [telephoneDivers, 5], [batterie, 2],
  [meteo, 6], [quelleChanson, 2], [son, 3], [sommeil, 2], [camera, 2],
  [conversation, 8], [heureDate, 3], [ailleurs, 3], [impossible, 2],
  [suiteLumiere, 3], [suiteMeteo, 2],
];

/** `n` exemples, reproductibles pour une même graine. */
export function construireJeuParole(n: number, graine: number): ExempleParole[] {
  const h = hasard(graine);
  const f = new Fabrique(h);
  const total = FAMILLES.reduce((s, [, p]) => s + p, 0);
  const sortie: ExempleParole[] = [];
  for (let i = 0; i < n; i++) {
    let r = h() * total;
    const famille = FAMILLES.find(([, p]) => (r -= p) < 0)?.[0] ?? FAMILLES[0][0];
    sortie.push(famille(h, f, moment(h)));
  }
  return sortie;
}

// ---------------------------------------------------------------- vérification contre les vrais schémas

type Schema = { type?: string; properties?: Record<string, Schema>; required?: string[]; enum?: unknown[]; items?: Schema; minimum?: number; maximum?: number; additionalProperties?: boolean };
function erreursValeur(v: unknown, s: Schema, ou: string): string[] {
  const e: string[] = [];
  if (s.enum && !s.enum.includes(v)) e.push(`${ou} : ${JSON.stringify(v)} hors de la liste`);
  switch (s.type) {
    case "string": if (typeof v !== "string") e.push(`${ou} : texte attendu`); break;
    case "integer": if (!Number.isInteger(v)) e.push(`${ou} : entier attendu`); break;
    case "number": if (typeof v !== "number") e.push(`${ou} : nombre attendu`); break;
    case "boolean": if (typeof v !== "boolean") e.push(`${ou} : booléen attendu`); break;
    case "array": if (!Array.isArray(v)) e.push(`${ou} : liste attendue`); else if (s.items) v.forEach((x, i) => e.push(...erreursValeur(x, s.items!, `${ou}[${i}]`))); break;
    case "object":
      if (!v || typeof v !== "object" || Array.isArray(v)) { e.push(`${ou} : objet attendu`); break; }
      for (const r of s.required ?? []) if (!(r in (v as object))) e.push(`${ou}.${r} manquant`);
      if (s.properties) for (const [k, x] of Object.entries(v as object)) {
        if (s.properties[k]) e.push(...erreursValeur(x, s.properties[k], `${ou}.${k}`));
        else if (s.additionalProperties === false || Object.keys(s.properties).length) e.push(`${ou}.${k} inconnu`);
      }
      break;
  }
  if (typeof v === "number" && s.minimum !== undefined && v < s.minimum) e.push(`${ou} sous le minimum`);
  if (typeof v === "number" && s.maximum !== undefined && v > s.maximum) e.push(`${ou} au-dessus du maximum`);
  return e;
}

/** Les erreurs d'un appel contre la liste d'outils (outil inconnu, argument manquant, inconnu ou mal typé). */
export function verifierAppel(outils: readonly OpenAI.ChatCompletionTool[], nom: string, args: unknown): string[] {
  const t = outils.find((x) => x.type === "function" && x.function.name === nom);
  if (!t || t.type !== "function") return [`outil inconnu : ${nom}`];
  return erreursValeur(args, (t.function.parameters ?? { type: "object" }) as Schema, nom);
}
