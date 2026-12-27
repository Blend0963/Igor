// Des données INVENTÉES pour l'essai des pages d'Igor en fenêtre : aucune ne vient d'une vraie maison, d'un vrai
// compte ni d'un vrai portefeuille. Le prénom est neutre (« Camille »), les valeurs de bourse sont imaginaires.
const H = 3600000, J = 24 * H;
export const MAINTENANT = Date.parse("2026-12-27T21:04:00+01:00");
const u = (n) => `${String(n).padStart(8, "0")}-1111-4111-8111-111111111111`;

export function donnees() {
  const D = {};
  D.fils = [
    { id: u(1), titre: "Week-end à la montagne", maj: MAINTENANT - 4 * 60000, enCours: false, extrait: "Voici une liste pour deux jours de randonnée.", epingle: true, code: false, messages: 6 },
    { id: u(2), titre: "Corriger l'essai du minuteur", maj: MAINTENANT - 2 * H, enCours: false, extrait: "Les essais passent : 14 sur 14.", epingle: false, code: true, messages: 4 },
    { id: u(3), titre: "Recette de soupe au potiron", maj: MAINTENANT - J, enCours: false, extrait: "Comptez quarante minutes de cuisson.", epingle: false, code: false, messages: 2 },
    { id: u(4), titre: "<img src=x onerror=alert(1)> Titre hostile", maj: MAINTENANT - 3 * J, enCours: false, extrait: "<script>alert(2)</script>", epingle: false, code: false, messages: 2 },
  ];
  D.messages = {
    [u(1)]: [
      { moi: true, texte: "Que faut-il emporter pour deux jours de randonnée en hiver ?", a: MAINTENANT - 20 * 60000, etapes: [] },
      { moi: false, texte: "## Pour deux jours\n\nVoici l'essentiel, **par ordre d'importance** :\n\n1. Trois couches de vêtements\n2. Une lampe frontale\n3. Une carte *papier*\n\n- [x] Gourde\n- [ ] Couverture de survie\n\nLa météo : [bulletin du massif](https://exemple.invalid/meteo). ![photo](https://exemple.invalid/x.png)\n\n```\nsac : 9 kg au plus\n```", a: MAINTENANT - 19 * 60000, etapes: [{ outil: "meteo", resume: "prévisions sur deux jours" }] },
      { moi: true, texte: "Merci Igor.\nEt pour Camille ?", a: MAINTENANT - 5 * 60000, etapes: [] },
      { moi: false, texte: "La même liste, avec des gants de rechange.", a: MAINTENANT - 4 * 60000, etapes: [] },
    ],
    [u(2)]: [
      { moi: true, texte: "L'essai du minuteur échoue une fois sur dix, peux-tu regarder ?", a: MAINTENANT - 3 * H, etapes: [] },
      { moi: false, texte: "L'essai dépendait de l'heure réelle. Je l'ai rendu déterministe :\n\n```\n- attendre(1000)\n+ horloge.avancer(1000)\n```\n\nLes essais passent : 14 sur 14.", a: MAINTENANT - 2 * H, etapes: [{ outil: "lire", resume: "essais/minuteur.test.ts" }, { outil: "modifier", resume: "essais/minuteur.test.ts (2 lignes)" }, { outil: "essais", resume: "14 réussis, 0 raté" }] },
    ],
    [u(3)]: [{ moi: true, texte: "Une soupe au potiron ?", a: MAINTENANT - J, etapes: [] }, { moi: false, texte: "Comptez quarante minutes de cuisson.", a: MAINTENANT - J + 60000, etapes: [] }],
    [u(4)]: [{ moi: true, texte: "<b>gras ?</b>", a: MAINTENANT - 3 * J, etapes: [] }, { moi: false, texte: "<script>alert(3)</script> <a href=\"javascript:alert(4)\">clic</a> [lien](javascript:alert(5))", a: MAINTENANT - 3 * J, etapes: [{ outil: "<i>outil</i>", resume: "<img src=x>" }] }],
  };
  D.faits = [
    { id: "f1", texte: "S'appelle Camille", categorie: "identity", a: MAINTENANT - 90 * J, porte: "site" },
    { id: "f2", texte: "Préfère le thé au café", categorie: "preference", a: MAINTENANT - 12 * J, porte: "telephone" },
    { id: "f3", texte: "Aime une lumière douce le soir", categorie: "preference", a: MAINTENANT - 30 * J, porte: "voix" },
    { id: "f4", texte: "Se lève vers 7 h en semaine", categorie: "baseline", a: MAINTENANT - 45 * J, porte: "" },
    { id: "f5", texte: "<img src=x onerror=alert(6)> souvenir hostile", categorie: "pattern", a: MAINTENANT - 2 * J, porte: "bureau" },
    { id: "f6", texte: "Dire « le séjour », pas « le salon »", categorie: "correction", a: MAINTENANT - 5 * J, porte: "telephone" },
  ];
  D.oublies = [{ id: "o1", texte: "N'aime pas la coriandre", a: MAINTENANT - J }];
  D.calendriers = [{ id: "cal-perso", nom: "Personnel", couleur: "#e2a94a", ecriture: true, montre: true, defaut: true }, { id: "cal-travail", nom: "Travail", couleur: "#7fc79a", ecriture: true, montre: true, defaut: false },
    { id: "cal-feries", nom: "Jours fériés", couleur: "#a29c92", ecriture: false, montre: true, defaut: false }];
  const j = (jour, h, m) => Date.parse(`2026-12-${String(jour).padStart(2, "0")}T${String(h).padStart(2, "0")}:${String(m || 0).padStart(2, "0")}:00+01:00`);
  const ev = (id, cal, titre, debut, fin, plus) => ({ id, evenement: id, calendrier: cal, titre, debut, fin, journee: false, lieu: "", notes: "", alerteMin: null, recurrent: false, enAttente: false, lectureSeule: false, ...plus });
  D.occurrences = [
    ev("e1", "cal-travail", "Point d'équipe", j(7, 9, 30), j(7, 10), { recurrent: true }), ev("e2", "cal-travail", "Point d'équipe", j(14, 9, 30), j(14, 10), { recurrent: true }),
    ev("e3", "cal-travail", "Point d'équipe", j(21, 9, 30), j(21, 10), { recurrent: true }), ev("e4", "cal-travail", "Point d'équipe", j(28, 9, 30), j(28, 10), { recurrent: true }),
    ev("e5", "cal-perso", "Dentiste", j(15, 14), j(15, 15), { lieu: "Cabinet du centre", alerteMin: 60 }), ev("e6", "cal-perso", "Dîner chez Camille", j(19, 19, 30), j(19, 23), { notes: "Apporter le dessert." }),
    ev("e7", "cal-feries", "Noël", j(25, 0), j(26, 0), { journee: true, lectureSeule: true }), ev("e8", "cal-perso", "Marché", j(27, 10), j(27, 11, 30)),
    ev("e9", "cal-perso", "Cinéma", j(27, 20, 30), j(27, 22, 45), { lieu: "Salle 2" }), ev("e10", "cal-perso", "Appeler le plombier", j(27, 14), j(27, 14, 15)), ev("e11", "cal-perso", "Courses", j(27, 17), j(27, 18)),
    ev("e12", "cal-perso", "<img src=x onerror=alert(7)>", j(30, 12), j(30, 13)),
  ];
  D.notes = [
    { id: "n1", titre: "Liste de courses", sorte: "liste", etiquettes: ["maison"], epinglee: true, commune: true, modifiee: MAINTENANT - H, corbeille: false, version: 4, conflit: false,
      corps: "# Liste de courses\n\n- [x] Pain\n- [ ] Potiron\n- [ ] Thé vert\n- [ ] Ampoules" },
    { id: "n2", titre: "Idées pour le jardin", sorte: "note", etiquettes: ["jardin", "printemps"], epinglee: false, commune: false, modifiee: MAINTENANT - 2 * J, corbeille: false, version: 2, conflit: false,
      corps: "# Idées pour le jardin\n\nPlanter **trois** rosiers près du mur.\n\n## À faire\n\n- tailler la haie\n- [un lien](https://exemple.invalid/jardin) qui ne s'ouvre pas\n\n<script>alert(8)</script>" },
    { id: "n3", titre: "Très longue note", sorte: "note", etiquettes: [], epinglee: false, commune: false, modifiee: MAINTENANT - 9 * J, corbeille: false, version: 7, conflit: false, corps: "# Très longue note\n\n" + "Une ligne de texte inventé. ".repeat(600) },
    { id: "n4", titre: "Vieille note", sorte: "note", etiquettes: [], epinglee: false, commune: false, modifiee: MAINTENANT - 20 * J, corbeille: true, version: 1, conflit: false, corps: "# Vieille note\n\nÀ jeter." },
  ];
  D.rappels = [
    { id: "r1", texte: "Sortir les poubelles", quand: MAINTENANT + 10 * H, repete: { tous: "semaine", jours: [1] }, ou: ["telephone", "maison"], etat: "actif", commun: true, sorte: "rappel", resume: false, suspenduJusqua: null, derniereFois: MAINTENANT - 6 * J, erreur: false, condition: false, aMoi: true },
    { id: "r2", texte: "Rappeler le garage", quand: MAINTENANT + 2 * J, repete: null, ou: ["telephone"], etat: "actif", commun: false, sorte: "rappel", resume: false, suspenduJusqua: null, derniereFois: null, erreur: false, condition: false, aMoi: true },
    { id: "r3", texte: "Résumé du matin", quand: MAINTENANT + 11 * H, repete: { tous: "jour" }, ou: ["telephone"], etat: "suspendu", commun: false, sorte: "tache", resume: true, suspenduJusqua: null, derniereFois: MAINTENANT - J, erreur: true, condition: false, aMoi: true },
    { id: "r4", texte: "Arroser les plantes", quand: MAINTENANT - 3 * J, repete: null, ou: ["maison"], etat: "passe", commun: false, sorte: "rappel", resume: false, suspenduJusqua: null, derniereFois: MAINTENANT - 3 * J, erreur: false, condition: false, aMoi: true },
  ];
  const mini = (b, n) => Array.from({ length: n }, (_, i) => +(b * (1 + 0.04 * Math.sin(i / 4) + 0.001 * i)).toFixed(2));
  D.valeurs = [
    { nom: "Fictive Énergie", symbole: "FIC.E", cours: 42.5, devise: "EUR", variation: 1.24, ouvert: false, mini: mini(42, 40) },
    { nom: "Imaginaire Santé", symbole: "IMA.S", cours: 118.02, devise: "EUR", variation: -0.61, ouvert: false, mini: mini(118, 40) },
    { nom: "Indice Inventé 40", symbole: "INV40", cours: 7421.3, devise: "PTS", variation: 0.08, ouvert: false, mini: mini(7400, 40) },
  ];
  D.points = (b) => Array.from({ length: 120 }, (_, i) => ({ t: MAINTENANT - (120 - i) * 6 * H, c: +(b * (1 + 0.05 * Math.sin(i / 9) + 0.0008 * i)).toFixed(2) }));
  D.actusBourse = [{ titre: "Fictive Énergie relève ses prévisions (titre inventé)", source: "Journal imaginaire", quand: "il y a 2 h" }, { titre: "<b>Titre hostile</b>", source: "Source inventée", quand: null }];
  D.portefeuille = { lignes: [{ valeur: "Fictive Énergie", devise: "EUR", parts: 10, prixUnitaire: 40, investi: 400, valeurActuelle: 425, plusValue: 25, plusValuePct: 6.25, jourPct: 1.24 },
    { valeur: "Imaginaire Santé", devise: "EUR", parts: 2, prixUnitaire: 120, investi: 240, valeurActuelle: 236.04, plusValue: -3.96, plusValuePct: -1.65, jourPct: -0.61 }], manquantes: 0, devise: "EUR",
    total: { investi: 640, valeur: 661.04, plusValue: 21.04, plusValuePct: 3.29, jourPct: 0.57 } };
  D.themes = [{ id: "une", nom: "À la une", titres: [{ titre: "Un pont inventé rouvre après des travaux imaginaires", source: "Quotidien fictif", quand: "il y a 1 h" }, { titre: "La météo de la semaine : doux, puis frais", source: "Bulletin inventé", quand: "il y a 3 h" },
    { titre: "<img src=x onerror=alert(9)> titre hostile", source: "<i>source</i>", quand: null }] }, { id: "sciences", nom: "Sciences", titres: [{ titre: "Une sonde imaginaire atteint une lune inventée", source: "Revue fictive", quand: "hier" }] }];
  D.telephone = { joignable: true, batterie: 64, enCharge: false, sonnerie: "vibrate", vuA: MAINTENANT - 2 * 60000, sonne: false, attente: false, position: { lat: 12.34567, lon: -23.45678, accuracy: 18, at: MAINTENANT - 9 * 60000 } };
  D.couts = { mois: "2026-12", total: 8.42, alerte: 15, enCours: true, projection: 9.67, precedent: 11.3, appels: 1284,
    parPorte: [{ porte: "telephone", eur: 4.1 }, { porte: "voix", eur: 2.2 }, { porte: "bureau", eur: 1.32 }, { porte: "mur", eur: 0.8 }],
    parModele: [{ modele: "modele-inventé-grand", eur: 6.9, appels: 310, sansTarif: false, local: false }, { modele: "modele-inventé-petit", eur: 1.52, appels: 540, sansTarif: false, local: false }, { modele: "modele-local", eur: 0, appels: 434, sansTarif: false, local: true }],
    parJour: [], douzeMois: [{ mois: "2026-12", eur: 8.42 }, { mois: "2026-11", eur: 11.3 }, { mois: "2026-10", eur: 9.05 }, { mois: "2026-09", eur: 7.7 }] };
  D.tarifs = [{ modele: "modele-inventé-grand", entree: 2, sortie: 6, vous: false }, { modele: "modele-inventé-petit", entree: 0.2, sortie: 0.6, vous: true }];
  D.reglages = { familles: [{ nom: "Voix", valeurs: [{ cle: "voix_vitesse", libelle: "Vitesse de la voix", valeur: "1.1", redemarrage: false }, { cle: "voix_nom", libelle: "Nom de la voix", valeur: "voix-inventée", redemarrage: true }] },
    { nom: "Mémoire", valeurs: [{ cle: "apprentissage", libelle: "Igor apprend de lui-même", valeur: "non", redemarrage: false }, { cle: "jeton_interne", libelle: "Un réglage masqué", valeur: "(masqué)", redemarrage: false }] }],
    secrets: [{ cle: "fournisseur_ia", libelle: "Clé du fournisseur d'IA", present: true }, { cle: "meteo", libelle: "Clé de la météo", present: false }], redemarrageAttendu: false };
  D.cles = [{ nom: "Cartes", groupe: "Carte", present: true }, { nom: "Trafic", groupe: "Carte", present: false }];
  return D;
}
