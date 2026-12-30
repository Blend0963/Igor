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
  Object.assign(D, homelab());
  return D;
}

// ===== le Homelab : la maison inventée du croquis 237, dans la forme que rend le cœur d'Igor =====
// Le même tirage que le croquis : les courbes de la page et les siennes se superposent.
const alea = (g) => () => ((g = (g * 1664525 + 1013904223) >>> 0) / 4294967296);
const ident = (genre, n) => genre + "_" + String(n).padStart(10, "0"), GO = 1024 ** 3, MIN = 60000;
// La référence d'une commande : douze chiffres hexadécimaux, comme celles du cœur ; le même geste a toujours la même.
export const cid = (nom, geste) => "c_" + [7, 31].map((g) => [...(nom + "-" + geste)].reduce((h, c) => (Math.imul(h, 33) ^ c.codePointAt(0)) >>> 0, g).toString(16).padStart(8, "0")).join("").slice(4);
export function homelab() {
  const D = {};
  // clé : nom, VLAN, reçu, envoyé, appareils
  const Z = { gestion: ["Gestion", "", 0.2, 0.1, ["Commutateur", "Borne Wi-Fi"]], famille: ["Famille", 11, 11, 1.2, ["Bureau", "Portable", "Téléphone", "Télévision"]], visiteurs: ["Visiteurs", 22, 0, 0, []], capteurs: ["Capteurs", 33, 0.3, 0.1, ["Cadre photo", "Imprimante", "Lampe du hall", "Lampe de l'atelier", "Station météo", "Appareil inconnu"]], serveurs: ["Serveurs", 44, 24, 0.8, []], vitrine: ["Vitrine", 55, 1.9, 1.4, []], quai: ["Quai", 66, 0.4, 0.2, []], auto: ["Automatismes", 77, 0.6, 0.3, ["Domotique", "Répéteur", "vm-foyer"]], noms: ["Noms", 88, 0.1, 0.1, ["Serveur de noms"]], images: ["Images", 99, 0.1, 3.8, ["Caméra d'essai"]], essais: ["Essais", 110, 0, 0, []], nomades: ["Nomades", "WG", 0.3, 0.9, ["Téléphone distant"]] };
  const cles = Object.keys(Z), N = 96, forme = {}, geste = (nom, g, coupe) => ({ ref: cid(nom, g), nom: g, genre: "bouton", actif: null, coupe: !!coupe }), bascule = (nom, g, actif) => ({ ref: cid(nom, g), nom: g, genre: "bascule", actif, coupe: false });
  cles.forEach((k, n) => { const a = alea(n * 77 + 5); let v = 0.8; forme[k] = Array.from({ length: N }, (_, i) => { v += (a() - 0.5) * 0.35 + (0.9 - v) * 0.15; const h = (i / 4 + 20.5) % 24, nuit = h > 1 && h < 7 ? 0.2 : 1, pic = k === "famille" && h > 18 ? 2.6 : k === "serveurs" && h > 2.5 && h < 4 ? 6 : 1; return Math.max(0.05, v * (k === "images" ? 1 : nuit) * pic); }); const f = forme[k][N - 1]; forme[k] = forme[k].map((x) => x / f); });
  const fin = MAINTENANT - 19 * MIN, total = (i, q) => cles.reduce((s, k) => s + Z[k][q] * forme[k][i], 0);
  D.homelabTrafic = { etat: "ok", points: Array.from({ length: N }, (_, i) => ({ t: Math.round(fin - (N - 1 - i) * 24 * H / (N - 1)), recu: total(i, 2), envoye: total(i, 3) })) };

  const element = (id, nom, type, plus) => ({ id, nom, type, etat: "on", zone: null, hote: null, cpu: null, memoire: null, lxc: false, adresse: "", mac: "", fabricant: "", wifi: null, vpn: null, infos: [], actions: [], dormantes: 0, ...plus });
  const appareils = []; let r = 0;
  cles.forEach((k) => Z[k][4].forEach((nom) => { r++; appareils.push(element(ident("r", r), nom, k === "gestion" ? "reseau" : "appareil", { zone: k, adresse: "192.0.2." + (100 + r), mac: "02:00:00:00:00:" + (16 + r).toString(16), fabricant: nom === "Appareil inconnu" ? "Fabricant d'essai" : "", ...(/^(Bureau|Appareil inconnu)$/.test(nom) ? { actions: [bascule(nom.toLowerCase(), "Accès au réseau", true)] } : {}) })); }));
  const inconnu = appareils.find((e) => e.nom === "Appareil inconnu").id, pve = ident("h", 1);
  const VM = [["vm-atelier", "serveurs", 34, 61, 12, 24.2, 0.8, 1], ["vm-jardin", null, 8, 42, 4, 0.3, 0.1, 1], ["vm-archives", null, 3, 55, 16, 0.1, 0, 1], ["vm-verger", null, 6, 31, 2, 0.8, 0.1, 1], ["vm-accueil", "vitrine", 4, 28, 2, 1.9, 1.4, 1], ["vm-filet", "quai", 5, 47, 2, 0.4, 0.2, 1], ["vm-essai", "essais", null, null, 8, null, null, 0], ["ct-noms", null, 2, 38, 0.5, 0.1, 0.1, 1]];
  const vm = Object.fromEntries(VM.map(([nom], i) => [nom, ident("h", 10 + i)]));
  const machines = VM.map(([nom, zone, cpu, memoire, go, recu, envoye, on], i) => element(vm[nom], nom, "vm", { zone, hote: pve, cpu, memoire, memoireTotale: go * GO, adresse: "192.0.2." + (20 + i), systeme: nom === "vm-essai" ? "NixOS" : "Debian 13", ...(on ? { debit: { recu, envoye }, depuis: MAINTENANT - 41 * J } : { etat: "off" }), lxc: nom === "ct-noms",
    actions: on ? [geste(nom, "Redémarrer", true), geste(nom, "Éteindre", true), geste(nom, "Créer un instantané")] : [geste(nom, "Démarrer")] }));
  D.homelabCourbes = { courbes: {}, passerelles: {} };
  const courbe = (g, f, n = 40) => { const a = alea(g); return Array.from({ length: n }, (_, i) => ({ t: MAINTENANT - (n - 1 - i) * 1.5 * MIN, v: f(a()) })); };
  VM.forEach(([nom, , cpu, , , , , on], q) => { if (on) D.homelabCourbes.courbes[vm[nom]] = courbe(q * 91 + 3, (a) => cpu * (0.6 + a * 0.8)); });

  // machine, nom, pile, processeur, mémoire (Mo), redémarrages, état
  const CT = [["vm-atelier", "biblio", "biblio", 6, 812, 0, "maj"], ["vm-atelier", "biblio-db", "biblio", 2, 344, 0, ""], ["vm-atelier", "biblio-cache", "biblio", 1, 38, 0, ""], ["vm-atelier", "galerie", "galerie", 1, 102, 0, "maj"], ["vm-atelier", "recettes", "recettes", 1, 74, 0, "maj"], ["vm-atelier", "graines", "graines", 4, 260, 0, ""], ["vm-atelier", "journal-web", "journal-web", 1, 61, 0, ""], ["vm-atelier", "comptes", "comptes", 1, 118, 0, ""], ["vm-atelier", "comptes-db", "comptes", 1, 95, 7, "boucle"], ["vm-atelier", "portainer", "portainer", 1, 88, 0, ""],
    ["vm-jardin", "semis", "semis", 7, 640, 0, ""], ["vm-jardin", "arrosage", "semis", 1, 310, 0, ""], ["vm-archives", "rayonnages", "registres", 2, 6900, 0, ""], ["vm-archives", "numerisation", "registres", 1, 220, 0, "arret"], ["vm-verger", "pommes", "pommes", 5, 420, 0, ""]];
  const conteneurs = CT.map(([m, nom, pile, cpu, mo, n, e], i) => ({ id: ident("a", i + 1), nom, hote: vm[m], pile, etat: e === "boucle" ? "alerte" : e === "arret" ? "off" : "on", raison: e === "boucle" ? "relances" : null, cpu: e === "arret" ? null : cpu, memoireMo: e === "arret" ? null : mo, redemarrages: n, image: "exemple/" + nom + ":1.3", majDispo: e === "maj",
    actions: e === "arret" ? [geste(nom, "Démarrer")] : [geste(nom, "Redémarrer", true), geste(nom, "Suspendre", true), geste(nom, "Arrêter", true)] }));
  const ct = Object.fromEntries(conteneurs.map((c) => [c.nom, c.id])), dockers = conteneurs.map((c) => element(c.id, c.nom, "ct", { hote: c.hote, etat: c.etat === "pause" ? "off" : c.etat, cpu: c.cpu, ...(c.etat === "off" ? {} : { depuis: MAINTENANT - (c.etat === "alerte" ? 40000 : 12 * J) }) }));

  const zones = cles.map((k) => ({ id: k, nom: Z[k][0], ...(typeof Z[k][1] === "number" ? { numero: String(Z[k][1]) } : {}), ...(k === "nomades" ? { distant: true } : {}), appareils: Z[k][4].length + VM.filter((v) => v[1] === k).length, debit: { recu: Z[k][2], envoye: Z[k][3] }, ...(["gestion", "nomades"].includes(k) ? {} : { coupe: false, ref: cid(k, "internet") }) }));
  const recu = +total(N - 1, 2).toFixed(1), envoye = +total(N - 1, 3).toFixed(1);
  const sorties = [["fibre", "Fibre", 8, recu - 0.1, envoye - 3.8], ["mobile", "4G", 41, 0, 0], ["tunnel", "Tunnel", 19, 0.1, 3.8]].map(([genre, nom, delai, a, b], q) => { D.homelabCourbes.passerelles[ident("g", q + 1)] = { delai: courbe(q * 31 + 9, (x) => delai * (0.25 + x * (q === 1 ? 0.6 : 0.22)) / 0.36), debit: courbe(q * 17 + 5, (x) => (a + b) * (0.7 + x * 0.6)) }; return { id: ident("g", q + 1), nom, genre, etat: "on", delai, perte: 0, debit: { recu: +a.toFixed(1), envoye: +b.toFixed(1) }, ...(genre === "mobile" ? { secours: true } : {}) }; });
  const internet = Object.fromEntries(sorties.map((s) => [s.genre, { nom: s.nom, etat: "on", active: !s.secours, debit: s.debit, delai: s.delai, perte: 0 }])), bloc = { id: pve, nom: "pve", etat: "on", cpu: 34, machines: 8, aVoir: 0 };
  D.homelab = {
    sources: { reseau: "ok", proxmox: "ok", docker: "ok" }, bloques: 312,
    schema: { internet, routeur: { nom: "OPNsense", cpu: 18, memoire: 38, debit: { recu, envoye }, refus: 312 }, equipements: appareils.filter((e) => e.type === "reseau").map((e) => ({ id: e.id, nom: e.nom, etat: "on" })), wifi: { n: 1 }, serveurs: [bloc], serveur: bloc, reseaux: zones.filter((z) => !z.distant).map((z) => ({ id: z.id, nom: z.nom, appareils: z.appareils, debit: z.debit })), echanges: [{ de: "vm-atelier", vers: "cache.exemple.test", debit: 24, sous: "443" }] },
    aVoir: [{ id: inconnu, ids: [inconnu], titre: "Appareil inconnu", detail: "Arrivé dans Capteurs à 14 h 12. Fabricant : inventé.", genre: "appareil" }, { titre: "OPNsense à mettre à jour", detail: "30.1.1 vers 30.1.2. Redémarrage : Internet coupé quelques minutes.", genre: "routeur" },
      { id: ct["comptes-db"], titre: "comptes-db redémarre sans cesse", detail: "7 redémarrages en une heure sur vm-atelier.", genre: "conteneur" }, { ids: [ct.biblio, ct.galerie, ct.recettes], titre: "3 conteneurs à mettre à jour", detail: "biblio, galerie, recettes. Un instantané de vm-atelier est créé avant.", genre: "maj" }, { titre: "Certificat du site", detail: "Expire dans 12 jours.", genre: "machine" }],
    zones, elements: [element(pve, "pve", "hote", { zone: "gestion", cpu: 34, memoire: 61, adresse: "192.0.2.2", infos: [{ nom: "Température", valeur: "52 °C" }, { nom: "Mises à jour", valeur: "12" }], actions: [geste("pve", "Redémarrer", true)] })].concat(appareils, machines, dockers),
    serveurs: [{ id: pve, nom: "pve", cpu: 34, memoire: 61, memoireTotale: 64 * GO, disque: 22, depuis: MAINTENANT - 41 * J }],
    stockage: { utilise: 736e9, total: 1.8e12, parts: [["Machines", 412], ["Sauvegardes", 286], ["Images ISO", 38]].map(([nom, go]) => ({ genre: "autre", nom, octets: go * 1e9 })) },
    routeur: { nom: "OPNsense", version: "30.1.1", depuis: MAINTENANT - 23 * J, temperature: 52, cpu: 18, memoire: 38, connexions: 2155, avis: 0, debit: { recu, envoye }, mois: { recu: 1.2e12, envoye: 214e9 }, services: [["Unbound", true], ["Chrony", true], ["Collecteur", true], ["Serveur DHCP", false]].map(([nom, marche]) => ({ nom, marche, ...(marche ? { ref: cid(nom.toLowerCase(), "relance") } : {}) })) },
    passerelles: sorties, adguard: { requetes: 17650, bloquees: 4410, part: 25, protection: true }, tunnel: { ref: cid("tunnel", "relance"), nom: "Relancer le tunnel", encours: false, quand: null },
    conteneurs, docker: [{ hote: vm["vm-atelier"], imagesOctets: 14e9, volumesOctets: 38e9, nettoyer: geste("vm-atelier", "Supprimer les images inutilisées", true) }], piles: [{ nom: "comptes", hote: vm["vm-atelier"], actions: [geste("pile-comptes", "Redémarrer", true)] }],
    proxmox: [{ hote: pve, stockages: [{ nom: "local", utilise: 324e9, total: 8e11 }, { nom: "disque", utilise: 412e9, total: 1e12 }], sauvegarde: { quand: Date.parse("2026-12-27T03:12:00+01:00"), ok: null, duree: 18 * MIN } }],
    dnsReglages: { protection: bascule("adguard", "Protection", true), reglages: [["Filtrage", true], ["Navigation sûre", true], ["Contrôle parental", false], ["Journal des requêtes", true]].map(([nom, actif]) => bascule("adguard", nom, actif)), pause: { possible: true, jusqua: null } },
    coupures: zones.filter((z) => z.ref).map((z) => ({ zone: z.id, action: { ref: z.ref, nom: "Couper " + z.nom, genre: "bascule", actif: false } })), nouveaux: [inconnu],
    parefeu: [["Couper Visiteurs", "Règles", false], ["Redirection 443", "Redirections", true], ["Service Unbound", "Services", true]].map(([nom, groupe, actif]) => ({ ref: cid(nom.toLowerCase(), "pare-feu"), nom, groupe, actif })),
  };
  D.homelabReseau = { etat: "ok", notes: [], bavards: [{ nom: "vm-atelier", octets: 8.4e9, vers: ["cache.exemple.test"] }], echanges: [["vm-atelier", "cache.exemple.test", ["443"], 8.4e9], ["Télévision", "video.exemple.test", ["443"], 3.1e9], ["Caméra d'essai", "Tunnel", ["554"], 9e8]].map(([de, vers, ports, octets]) => ({ de, vers, ports, octets })),
    refuses: [["Appareil inconnu", "Bureau", ["445"], ["Capteurs vers Famille"], 212], ["Caméra d'essai", "serveur.exemple.test", ["443"], ["Images vers Internet"], 84]].map(([de, vers, ports, regles, fois]) => ({ de, vers, ports, regles, fois })), regles: [{ nom: "Bloquer la nuit", action: "block", active: true, interface: "Capteurs", de: "Capteurs", vers: "Internet", protocole: "TCP", port: "443" }] };
  const DJ = [["pub.exemple-regie.net", "Télévision", 0], ["mesures.exemple-tv.com", "Télévision", 0], ["api.exemple-ia.org", "vm-jardin", 1], ["nuage.exemple-imprimante.io", "Imprimante", 1], ["traceur.exemple-jeu.com", "Téléphone", 0], ["cache.exemple.org", "Bureau", 1], ["paquets.exemple.org", "vm-atelier", 1], ["pixel.exemple-social.net", "Portable", 0]];
  D.homelabDns = { etat: "ok", requetes: DJ.map(([domaine, client, ok], i) => ({ a: MAINTENANT - i * 20000, client, domaine, type: "A", etat: ok ? "permise" : "bloquee", regle: ok ? "" : "||" + domaine + "^", reponse: ok ? "192.0.2.200" : "", ms: ok ? 14 : null, cache: false })),
    resume: { total: 13650, bloquees: 4410, cache: 900, depuis: MAINTENANT - J, clients: [["Télévision", 4210, 61], ["Téléphone", 3120, 34], ["Bureau", 2840, 12], ["Imprimante", 1630, 48], ["vm-atelier", 1210, 2], ["Cadre photo", 640, 0]].map(([nom, n, p]) => ({ nom, total: n, bloquees: Math.round(n * p / 100) })), domaines: [{ nom: "pub.exemple-regie.net", total: 900, bloquees: 900 }] } };
  // Qui peut joindre qui : 1, tout ; un texte, l'exception ; sinon, non.
  const R = { visiteurs: { noms: "DNS seulement", net: 1 }, capteurs: { noms: "DNS seulement", auto: "Cadre photo : port 5010", net: "Deux lampes bloquées" }, serveurs: { net: 1 }, vitrine: { serveurs: "Ports 5001 à 5004", auto: "Port 5010", quai: "Port 5020", net: 1 }, quai: { serveurs: "Port 5030", net: 1 }, auto: { capteurs: 1, visiteurs: "Port 5040", serveurs: "vm-atelier", noms: 1, images: 1, net: 1 }, noms: { quai: "Port 5050", net: 1 }, images: { net: "Port 443" }, essais: { noms: "DNS seulement", net: 1 } }, refus = { "capteurs>famille": 212, "images>net": 84, "visiteurs>famille": 9, "essais>auto": 7 };
  D.homelabRegles = { etat: "ok", zones: zones.map((z) => ({ id: z.id, nom: z.nom })), cases: cles.flatMap((a) => [...cles, "net"].filter((b) => b !== a).map((b) => { const q = ["gestion", "famille", "nomades"].includes(a) ? 1 : (R[a] || {})[b]; return { de: a, vers: b === "net" ? "internet" : b, etat: q === 1 ? "tout" : q ? "partie" : "bloque", detail: typeof q === "string" ? [q] : [], refus: refus[a + ">" + b] || 0 }; })) };
  return D;
}
// Les requêtes heure par heure : le cœur d'Igor ne les rend pas encore, et la page montre alors le reste.
export function parHeure(D) {
  const a = alea(44);
  D.homelabDns.resume.parHeure = Array.from({ length: 24 }, (_, i) => { const h = (i + 21) % 24, v = (h > 0 && h < 7 ? 300 : 900) * (0.7 + a() * 0.6), ok = v * 0.75, non = v * (0.18 + a() * 0.14); return { t: Date.parse("2026-12-26T21:00:00+01:00") + i * H, requetes: ok + non, bloquees: non }; });
}
// Un second serveur Proxmox, avec ses machines, ses stockages, et une sauvegarde manquée.
export function secondServeur(D) {
  const h = D.homelab, m = (n, nom, type, plus) => ({ ...h.elements.find((e) => e.nom === "vm-jardin"), id: ident("h", n), nom, type, zone: null, actions: [], ...plus });
  h.elements.push(m(50, "noeud-second", "hote", { hote: null, cpu: 8, memoire: 22 }), m(51, "vm-second-un", "vm", { hote: ident("h", 50) }), m(52, "vm-second-deux", "vm", { hote: ident("h", 50), etat: "alerte" }));
  h.schema.serveurs = [h.schema.serveur, { id: ident("h", 50), nom: "noeud-second", etat: "on", cpu: 8, machines: 2, aVoir: 0 }];
  h.proxmox.push({ hote: ident("h", 50), stockages: Array.from({ length: 8 }, (_, i) => ({ nom: "stockage-" + (i + 1), utilise: (9 - i) * 1e11, total: 1e12 })), sauvegarde: { quand: MAINTENANT - 90 * H, ok: false } });
}
// Une grande maison : 40 machines, des noms longs ou hostiles, 20 réseaux, 30 choses à voir.
export function charge(D) {
  const h = D.homelab, modele = h.elements.find((e) => e.nom === "vm-jardin"), long = "machine-au-nom-vraiment-tres-long-pour-une-colonne-";
  for (let i = 0; i < 32; i++) h.elements.push({ ...modele, id: ident("h", 100 + i), nom: i ? long + i : "<img src=x onerror=alert(1)> vm <b>x</b>", etat: i % 5 ? "on" : "alerte", dormantes: 2 });
  for (let i = 0; i < 8; i++) { const z = { id: "z" + i, nom: "Réseau au nom beaucoup trop long " + i, numero: String(200 + i), appareils: 3, debit: { recu: 100 * i, envoye: 300 } }; h.zones.push(z); D.homelabRegles.zones.push({ id: z.id, nom: z.nom }); }
  for (let i = 0; i < 25; i++) h.aVoir.push({ id: ident("h", 100 + i), titre: long + i + " à surveiller", detail: "Processeur à 97 %", genre: "machine" });
  h.stockage.parts = Array.from({ length: 8 }, (_, i) => ({ genre: "autre", nom: "stockage-au-nom-long-" + i, octets: (9 - i) * 1e11 })); h.stockage.utilise = 4.4e12; h.stockage.total = 8e12;
}
// La réponse d'un cœur 0.128 : ni conteneurs détaillés, ni débits, ni serveurs, ni réglages du DNS.
export function coeur0128(D) {
  const h = D.homelab;
  for (const k of ["serveurs", "stockage", "routeur", "passerelles", "adguard", "docker", "piles"]) delete h[k];
  Object.assign(h, { conteneurs: null, proxmox: null, dnsReglages: null, coupures: [], nouveaux: [], tunnel: null });
  h.zones = h.zones.map(({ id, nom, numero, distant }) => ({ id, nom, numero, distant }));
  h.elements = h.elements.map(({ debit, systeme, memoireTotale, depuis, ...e }) => e);
}
// Domotique n'a ni Proxmox, ni Docker, ni OPNsense, ni AdGuard.
export function vide(D) {
  D.homelab = { sources: { reseau: "absente", proxmox: "absente", docker: "absente" }, bloques: 0, aVoir: [], zones: [], elements: [], conteneurs: [], docker: [], piles: [], proxmox: [], coupures: [], nouveaux: [], parefeu: [], tunnel: null, dnsReglages: null };
  D.homelabTrafic = { etat: "absent", points: [] }; D.homelabRegles = { etat: "absente", zones: [], cases: [] }; D.homelabReseau = { etat: "absente", notes: [], bavards: [], echanges: [], refuses: [], regles: [] };
  D.homelabDns = { etat: "injoignable", requetes: [], resume: null }; D.homelabCourbes = { courbes: {}, passerelles: {} };
}
