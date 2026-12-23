// Les données d'essai des pages à lire du mur (toile-lecture.mjs) : celles du croquis 193, dans la forme exacte des
// routes du site (site/agenda-routes.ts, notes, rappels, fils, memoire, montre, couts…). Rien de la maison.
export const T0 = +new Date("2026-12-23T19:32:00");
const H = (j, h, m = 0) => +new Date(2026, 11, 23 + j, h, m), J = 86400000;
const id = (n) => `${String(n).repeat(8)}-1111-4111-8111-111111111111`;
const ev = (i, titre, debut, h, calendrier, plus = {}) => ({ id: "e" + i, titre, debut, fin: debut + h * 3600000, journee: false, lieu: "", calendrier, alerteMin: null, recurrent: false, lectureSeule: false, enAttente: false, notes: "", ...plus });
export const NOTES = [
  { id: id(1), commune: true, sorte: "liste", titre: "Courses", corps: "# Courses\n- [x] Pain\n- [x] Lait\n- [ ] Piles\n- [ ] Terreau\n- [ ] Citrons\n- [ ] Café", etiquettes: [], epinglee: true, version: 3, cree: H(-3, 9), modifiee: H(0, 9, 20) },
  { id: id(2), commune: false, sorte: "note", titre: "Idées pour le balcon", corps: "# Idées pour le balcon\nTailler avant l'hiver", etiquettes: [], epinglee: false, version: 1, cree: H(-1, 9), modifiee: H(-1, 9) },
  { id: id(3), commune: false, sorte: "note", titre: "Livres à lire", corps: "# Livres à lire\nDeux romans prêtés", etiquettes: [], epinglee: false, version: 1, cree: H(-2, 9), modifiee: H(-2, 9) },
  { id: id(4), commune: false, sorte: "liste", titre: "Valise de ski", corps: "# Valise de ski\n" + Array.from({ length: 14 }, (_, i) => `- [${i < 9 ? "x" : " "}] chose ${i + 1}`).join("\n"), etiquettes: [], epinglee: false, version: 1, cree: H(-3, 9), modifiee: H(-4, 9) },
  { id: id(5), commune: false, sorte: "note", titre: "Mesures du placard", corps: "88 par 210", etiquettes: [], epinglee: false, version: 1, cree: H(-11, 9), modifiee: H(-11, 9) },
  { id: id(6), commune: false, sorte: "note", titre: "Jetée", corps: "x", etiquettes: [], epinglee: false, version: 2, cree: H(-1, 9), modifiee: H(0, 9), supprimee: H(0, 9) },
];
const ra = (i, texte, quand, plus = {}) => ({ id: "r" + i, texte, etat: "actif", sorte: "rappel", quand, ou: ["telephone"], commun: false, aMoi: true, ...plus });
export const RAPPELS = [
  ra(1, "Sortir les poubelles", H(0, 21), { ou: ["maison", "telephone"] }), ra(2, "Appeler le garage", H(1, 10)),
  ra(3, "Arroser", H(3, 9), { repete: { tous: "semaine", jours: [6] } }), ra(4, "Contrôle technique", H(22, 9)),
  ra(5, "Lancer la lessive", H(0, 23), { sorte: "tache", condition: { entite: "porte d'entrée", op: "equals", valeur: "ouverte" } }),
  ra(6, "Déjà sonné", H(-1, 9), { etat: "passe", passeA: H(-1, 9) }),
];
export const FILS = [
  { id: id(7), titre: "Mes abonnements", maj: H(0, 19, 5), messages: 2, extrait: "56 € par mois" },
  { id: id(8), titre: "Recette du soir", maj: H(0, 18, 40), messages: 4, extrait: "Risotto aux champignons" },
  { id: id(9), titre: "Trajet de demain", maj: H(0, 12, 5), messages: 2, extrait: "Partir à 08:55" },
  { id: "aaaaaaaa-1111-4111-8111-111111111111", titre: "Idées de sorties", maj: H(-2, 12), messages: 2, extrait: "Trois randonnées" },
  { id: "bbbbbbbb-1111-4111-8111-111111111111", titre: "Réglage du projecteur", maj: H(-3, 12), messages: 2, extrait: "Moins de contraste" },
];
const fa = (n, categorie, plus) => Array.from({ length: n }, (_, i) => ({ id: categorie + i, texte: `Un fait ${i}`, categorie, confiance: 1, cree: H(-60 - i, 9), vu: 0, utilise: 0, ...plus }));
export const FAITS = [
  { id: "f-neuf", texte: "Vous préférez une lumière chaude après 21 h.", categorie: "preference", confiance: .8, cree: H(-2, 21), vu: 0, utilise: 1, origine: { porte: "voix", a: H(-2, 21), phrase: "mets la lumière plus chaude" } },
  ...fa(23, "preference"), ...fa(11, "pattern"), ...fa(32, "device"), ...fa(6, "identity"),
];
const PH = [[3, 1], [1, 3], [0, 5], [1, 2], [2, 3], [1, 3], [0, 4], [1, 3], [3, 1], [2, 4], [1, 3], [0, 2], [1, 4], [2, 5], [3, 1], [1, 2], [2, 3], [3, 1]], NUIT = [H(-1, 23, 41), H(0, 7, 5)];
const pas = (NUIT[1] - NUIT[0]) / PH.reduce((a, b) => a + b[1], 0); let x = NUIT[0];
const phases = PH.map(([n, d]) => { const p = { type: ["Profond", "Leger", "Paradoxal", "Eveil"][n], debut: Math.round(x), fin: Math.round(x + d * pas) }; x += d * pas; return p; });
const iso = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const RESUME = {
  jours: [{ date: "2026-12-23", repos: 58, bpmMin: 51, bpmMax: 128, bpmMoy: 71, pas: 6240, energieFin: 72, energieMax: 95, energieMin: 40, stressMoy: 24, points: [] }],
  nuits: [{ id: "n1", debut: NUIT[0], fin: NUIT[1], dureeMin: 444, score: 84, profondMin: 90, legerMin: 220, paradoxalMin: 100, eveilMin: 34, phases }],
  semaine: [372, 420, 330, 486, 444, 540, 444].map((sommeilMin, i) => ({ date: iso(H(i - 6, 12)), pas: 5000, repos: 58, sommeilMin })), charge: null, objectifs: {},
};
export const COUTS = {
  mois: "2026-12", enCours: true, total: 1.3, appels: 252, precedent: 4.2, projection: 1.9, alerte: null, sansTarif: { appels: 0, modeles: [] },
  parJour: [3, 6, 2, 4, 8, 5, 3, 2, 9, 12, 4, 3, 6, 5, 7, 4, 2, 5, 8, 6, 3, 4, 9].map((v, i) => ({ jour: `2026-12-${String(i + 1).padStart(2, "0")}`, eur: v * 1.3 / 120 })),
  parPorte: [{ porte: "voix", eur: .8 }, { porte: "site", eur: .5 }], parSorte: [],
  parModele: [{ modele: "un-modele", appels: 252, eur: 1.3 }, { modele: "igor-maison", appels: 1120, eur: 0, local: true }],
  douzeMois: [{ mois: "2026-10", eur: 3.9 }, { mois: "2026-11", eur: 4.2 }, { mois: "2026-12", eur: 1.3 }],
};
export const PAGES = {
  epinglees: [{ id: "p1", titre: "Recettes", url: "https://recettes.exemple/", a: H(-9, 9) }], favoris: [{ id: "p2", titre: "Un article", url: "https://journal.exemple/a", a: H(-9, 9) }], admin: [{ id: "a1", nom: "Supervision" }],
  recentes: [{ id: "p3", titre: "Tailler un olivier", url: "https://jardin.exemple/olivier", a: H(-1, 9) }, { id: "p4", titre: "Horaires de la piscine", url: "https://piscine.exemple/", a: H(-2, 9) }, { id: "p5", titre: "Notice du ventilateur", url: "https://notice.exemple/", a: H(-3, 9) }],
};
const ligneJ = (h, m, niveau = "info", texte = "une ligne d'essai") => ({ a: H(0, h, m), niveau, texte });
export const JOURNAUX = { site: Array.from({ length: 60 }, (_, i) => ligneJ(Math.floor(i * 19 / 60), i % 60)), voix: Array.from({ length: 24 }, (_, i) => ligneJ(7 + i % 12, (i * 17) % 60)), securite: [ligneJ(16, 30, "warn", "Connexion refusée")] };
export const RECENTS = [
  { id: "c1", a: T0 - 3600000, question: "La météo de la semaine", phrase: "Pluie jeudi et vendredi, soleil samedi.", epingle: false, pieces: [{ type: "meteo", titre: "Météo" }] },
  { id: "c2", a: H(0, 17, 48), question: "Les passages du bus", phrase: "", epingle: false, pieces: [{ type: "passages", titre: "Gare centrale" }] },
  { id: "c3", a: H(0, 9, 20), question: "Courses", phrase: "", epingle: true, pieces: [{ type: "texte", titre: "deux choses prises" }] },
  { id: "c4", a: H(-1, 18, 2), question: "Itinéraire vers le garage", phrase: "", epingle: false, pieces: [{ type: "explorer", titre: "12 min" }] },
];
// Les réponses du site ; `ecrits` reçoit chaque geste, `pannes` les chemins qui échouent (un code).
export function routes(ecrits = [], pannes = {}) {
  const notes = NOTES.map((n) => ({ ...n }));
  return (p, m, b, url) => {
    const q = p.replace(/\?.*$/, "");
    if (pannes[q]) return [pannes[q], { error: "essai" }];
    if (m !== "GET" && q.startsWith("/moi/")) {
      ecrits.push([m, q, b]);
      const n = notes.find((x) => q === "/moi/notes/" + x.id);
      if (n && m === "PUT") { if (b.base !== n.version) return [409, { error: "conflit" }]; n.corps = b.corps; n.version++; n.modifiee = T0; return [200, { note: { ...n } }]; }
      return m === "DELETE" ? [204, ""] : [200, { ok: true }];
    }
    if (q === "/moi/agenda/calendriers") return [200, { calendriers: [["c1", "Travail", "#6CB6E6"], ["c2", "Maison", "#4FC8BD"], ["c3", "Voiture", "#E2A94A"], ["c4", "Amis", "#D66EAA"]].map(([id, nom, couleur]) => ({ id, nom, couleur, montre: true })), synchro: { etat: "ok", a: T0 }, alertes: true, fuseau: "Europe/Paris" }];
    if (q === "/moi/agenda/evenements") return [200, { fuseau: "Europe/Paris", occurrences: [
      ev(1, "Point d'équipe", H(0, 9), 1.6, "c1"), ev(2, "Revue de conception", H(0, 14), 2.4, "c2"), ev(3, "Garage", H(0, 17, 12), 2, "c3"), ev(4, "Dîner entre amis", H(0, 20, 30), 2.4, "c4"),
      ev(5, "Dentiste", H(1, 9, 15), .75, "c1", { lieu: "12 rue des Essais" }), ev(6, "Anniversaire", H(1, 0), 24, "c4", { journee: true }),
    ] }];
    if (q === "/moi/notes") return [200, { notes }];
    if (q === "/moi/rappels") return [200, { rappels: RAPPELS }];
    if (q === "/moi/fils") return [200, { fils: FILS }];
    if (/^\/moi\/fils\/[0-9a-f-]{36}$/.test(q)) return [200, { id: q.slice(10), titre: "Mes abonnements", messages: [{ id: 1, role: "user", texte: "Compare mes abonnements", a: T0 }, { id: 2, role: "assistant", texte: "Internet, musique et nom de domaine : **56 € par mois**. Le nom de domaine n'a pas servi depuis un an. Je peux vous rappeler de l'arrêter avant le 3 janvier.", a: T0 }] }];
    if (q === "/moi/memoire") return [200, { faits: FAITS, oublies: [], apprentissage: "auto", filsSeuls: 0 }];
    if (q === "/moi/montre/resume") return [200, RESUME];
    if (q === "/moi/montre/etat") return [200, { etat: { batterie: 80, derniereSynchro: H(0, 19, 20) }, bruts: 0 }];
    if (q === "/moi/couts") return [200, COUTS];
    if (q === "/moi/reglages/cles") return [200, { ok: true, keys: Array.from({ length: 14 }, (_, i) => ({ name: "CLE_" + i, label: "Clé", group: "Carte", set: i < 11 })) }];
    if (q === "/moi/modeles-ia") return [200, { mode: "auto", roles: {}, effectifs: { voix: "local", fils: "en_ligne" }, briques: [], pilote: true }];
    if (q === "/moi/journaux") return [200, { categories: Object.entries(JOURNAUX).map(([nom, l]) => ({ nom, n: l.length, derniere: l.at(-1).a, alertes: l.filter((x) => x.niveau !== "info").length })) }];
    if (q.startsWith("/moi/journaux/")) return [200, { lignes: JOURNAUX[decodeURIComponent(q.slice(14))] || [] }];
    if (q === "/toile/pages") return [200, PAGES];
    if (q === "/toile/recents") return [200, { recents: RECENTS }];
    return undefined;
  };
}
