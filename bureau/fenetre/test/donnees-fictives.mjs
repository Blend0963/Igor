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
  const machine = (n, nom, type, plus) => ({ id: "h_" + String(n).padStart(10, "0"), nom, type, etat: "on", zone: "20", hote: null, cpu: null, memoire: null, lxc: false, adresse: "", mac: "", fabricant: "", wifi: null, vpn: null, infos: [], actions: [], dormantes: 0, ...plus });
  const geste = (n, nom, coupe) => ({ ref: "c_" + String(n).padStart(12, "0"), nom, genre: "bouton", actif: null, coupe });
  D.homelab = { sources: { reseau: "ok", proxmox: "ok", docker: "ok" }, bloques: 214,
    aVoir: [{ id: "h_0000000002", titre: "vm-essai-un travaille beaucoup", detail: "processeur", valeur: "86 %" }, { id: null, titre: "stockage-essai est presque plein", detail: "stockage", valeur: "93 %" }],
    zones: [{ id: "10", nom: "Bureau", numero: "10", passerelle: "192.0.2.1", distant: false }, { id: "20", nom: "Services", numero: "20", passerelle: "192.0.2.65", distant: false }, { id: "30", nom: "Objets", numero: "30", passerelle: "198.51.100.1", distant: false }],
    elements: [
      machine(1, "noeud-essai", "hote", { cpu: 34, memoire: 71, actions: [geste(1, "Redémarrer", true), geste(5, "Éteindre", true), geste(6, "Démarrer tout", false)], infos: [{ nom: "Température", valeur: "52 °C" }] }),
      machine(2, "vm-essai-un", "vm", { etat: "alerte", hote: "h_0000000001", cpu: 86, memoire: 61, adresse: "192.0.2.70", mac: "02:00:00:00:00:46", dormantes: 2, actions: [geste(7, "Démarrer", false), geste(2, "Éteindre", true), geste(3, "Redémarrer", true)], infos: [{ nom: "Disque utilisé", valeur: "48 Go" }, { nom: "Dernier démarrage", valeur: new Date(MAINTENANT - 50 * H).toISOString() }] }),
      machine(3, "vm-essai-deux", "vm", { hote: "h_0000000001", cpu: 7, memoire: 42, adresse: "192.0.2.71" }), machine(8, "vm-arretee", "vm", { etat: "off", hote: "h_0000000001" }),
      machine(4, "conteneur-essai", "ct", { hote: "h_0000000002", cpu: 2, memoire: 11, actions: [{ ref: "c_000000000004", nom: "En marche", genre: "bascule", actif: true, coupe: false }, geste(9, "Redémarrer", true)] }),
      machine(5, "commutateur-essai", "reseau", { zone: "10", adresse: "192.0.2.2", fabricant: "Marque inventée" }),
      machine(6, "Ordinateur d'essai", "appareil", { zone: "10", adresse: "192.0.2.5" }), machine(7, "Lampe d'essai <b>x</b>", "appareil", { zone: "30", adresse: "198.51.100.9", wifi: { nom: "wifi-essai", signal: -54 } }),
      ...Array.from({ length: 14 }, (_, i) => machine(20 + i, "Objet connecté " + (i + 1), "appareil", { zone: "30", etat: i % 5 ? "on" : "absent" }))],
    tunnel: { ref: "c_00000000000a", nom: "Relancer le tunnel", encours: false, quand: MAINTENANT - 26 * H },
    parefeu: [["Autoriser le bureau vers les services", "Règles", true], ["Bloquer les objets vers Internet", "Règles", true], ["Redirection web", "Redirections", false], ["Unbound", "Services", true]].map(([nom, groupe, actif], i) => ({ ref: "c_" + String(100 + i).padStart(12, "0"), nom, groupe, actif })) };
  homelabComplet(D, geste);
  D.homelabReseau = { etat: "ok", notes: [], bavards: [["Ordinateur d'essai", 8.4e9], ["vm-essai-un", 3.1e9], ["Lampe d'essai", 42000]].map(([nom, octets]) => ({ nom, octets, vers: ["Opérateur inventé"] })),
    echanges: Array.from({ length: 24 }, (_, i) => ({ de: i % 3 ? "Ordinateur d'essai" : "vm-essai-un", vers: i % 2 ? "Opérateur inventé " + i : "vm-essai-deux", internet: !!(i % 2), octets: 6.2e9 / (i * i + 1), ports: i % 4 ? ["https"] : ["ssh", "https"] })),
    refuses: [{ de: "Lampe d'essai", vers: "Opérateur inventé", fois: 180, ports: ["https"], regles: ["Bloquer les objets"] }, { de: "Ordinateur d'essai", vers: "OPNsense", fois: 34, ports: ["telnet"], regles: [] }],
    regles: [{ nom: "Laisser passer le web", active: true, action: "pass", interface: "lan", de: "any", vers: "any", port: "443", protocole: "TCP" }, { nom: "Ancienne règle", active: false, action: "block", interface: "opt1", de: "any", vers: "any", port: "", protocole: "" }] };
  D.homelabDns = { etat: "ok", requetes: Array.from({ length: 40 }, (_, i) => ({ a: MAINTENANT - i * 20000, client: i % 3 ? "Ordinateur d'essai" : "vm-essai-un", domaine: (i % 4 ? "service" : "pub") + i + ".exemple.test", type: "A", etat: i % 4 ? "permise" : "bloquee", regle: i % 4 ? "" : "||pub^", reponse: i % 4 ? "192.0.2.80" : "", cache: i % 5 === 1, ms: 12.4 })),
    resume: { total: 400, bloquees: 100, cache: 80, depuis: MAINTENANT - 3 * H, clients: [{ nom: "Ordinateur d'essai", total: 260, bloquees: 70 }, { nom: "vm-essai-un", total: 140, bloquees: 30 }], domaines: [{ nom: "pub.exemple.test", total: 62, bloquees: 62 }, { nom: "mesure.exemple.test", total: 38, bloquees: 38 }] } };
  D.reglages = { familles: [{ nom: "Voix", valeurs: [{ cle: "voix_vitesse", libelle: "Vitesse de la voix", valeur: "1.1", redemarrage: false }, { cle: "voix_nom", libelle: "Nom de la voix", valeur: "voix-inventée", redemarrage: true }] },
    { nom: "Mémoire", valeurs: [{ cle: "apprentissage", libelle: "Igor apprend de lui-même", valeur: "non", redemarrage: false }, { cle: "jeton_interne", libelle: "Un réglage masqué", valeur: "(masqué)", redemarrage: false }] }],
    secrets: [{ cle: "fournisseur_ia", libelle: "Clé du fournisseur d'IA", present: true }, { cle: "meteo", libelle: "Clé de la météo", present: false }], redemarrageAttendu: false };
  D.cles = [{ nom: "Cartes", groupe: "Carte", present: true }, { nom: "Trafic", groupe: "Carte", present: false }];
  return D;
}

// Ce que le cœur d'Igor ajoute au Homelab à partir de la 0.129.0 : le réseau en schéma, les conteneurs, les stockages, les réglages du DNS, la matrice des règles.
function homelabComplet(D, geste) {
  const h = D.homelab, mac = (n) => "h_" + String(n).padStart(10, "0"), bascule = (n, nom, actif, coupe) => ({ ref: "c_" + String(n).padStart(12, "0"), nom, genre: "bascule", actif, coupe });
  h.elements.find((e) => e.id === mac(6)).actions = [bascule(200, "Accès au réseau", true, true)];
  const debit = (recu, envoye) => ({ recu, envoye }), nbDe = (z) => h.elements.filter((e) => e.zone === z && e.type !== "ct").length;
  h.schema = { internet: { fibre: { nom: "Fibre", etat: "on", active: true, debit: debit(42.4, 6.2), delai: 11, perte: 0 }, mobile: { nom: "4G", etat: "on", active: false, delai: 48, perte: 0.4 }, tunnel: { nom: "Tunnel", etat: "on", active: false, debit: debit(1.8, 0.9), delai: 23 } },
    routeur: { nom: "OPNsense", debit: debit(42.4, 6.2), refus: 214, cpu: 12, memoire: 38 }, equipements: [{ id: mac(5), nom: "commutateur-essai", etat: "on" }], wifi: { n: 12 }, serveur: { id: mac(1), nom: "noeud-essai", etat: "on", cpu: 34, machines: 4, aVoir: 1 },
    reseaux: [{ id: "10", nom: "Bureau", appareils: nbDe("10"), debit: debit(28.1, 3.4) }, { id: "20", nom: "Services", appareils: nbDe("20"), debit: debit(12, 2.1) }, { id: "30", nom: "Objets", appareils: nbDe("30"), debit: debit(0.3, 0.2) }],
    echanges: [{ de: "Ordinateur d'essai", vers: "Opérateur inventé", sous: "https", internet: true, debit: 26.4 }, { de: "vm-essai-un", vers: "Opérateur inventé", internet: true, debit: 9.7 }, { de: "vm-essai-un", vers: "vm-essai-deux", sous: "smb", internet: false, debit: 3.2 }] };
  const ct = (n, nom, hote, pile, etat, cpu, memoireMo, majDispo, redemarrages) => ({ id: "a_" + String(n).padStart(8, "0"), nom, hote: mac(hote), pile, etat, cpu, memoireMo, redemarrages: redemarrages || 0, image: "exemple/" + nom + ":1." + n, majDispo,
    actions: etat === "off" ? [geste(300 + n * 4, "Démarrer", false)] : etat === "pause" ? [geste(301 + n * 4, "Reprendre", false)] : [geste(301 + n * 4, "Redémarrer", true), geste(302 + n * 4, "Suspendre", true), geste(303 + n * 4, "Arrêter", true)] });
  h.conteneurs = [{ id: mac(4), nom: "conteneur-essai", hote: mac(2), pile: "exemple", etat: "on", cpu: 2, memoireMo: 180, redemarrages: 0, image: "exemple/conteneur:2.4", majDispo: true, actions: [geste(290, "Redémarrer", true), geste(291, "Suspendre", true), geste(292, "Arrêter", true)] },
    ct(1, "base-essai", 2, "exemple", "on", 4, 420, false), ct(2, "cache-essai", 2, "exemple", "on", 1, 64, true), ct(3, "taches-essai", 2, null, "alerte", 61, 1240, false, 14), ct(4, "ancien-essai", 2, null, "off", null, null, false),
    ct(5, "photos-essai", 3, "photos", "on", 12, 980, false), ct(6, "indexation-essai", 3, "photos", "pause", 0, 310, false), ct(7, "journal-essai", 3, null, "on", 0, 48, false), ct(8, "mesures-essai", 3, null, "on", 3, 256, true)];
  h.docker = [{ hote: mac(2), imagesOctets: 18.4e9, volumesOctets: 42.1e9, nettoyer: geste(400, "Supprimer les images inutilisées", true) }, { hote: mac(3), imagesOctets: 9.2e9, volumesOctets: 61e9, nettoyer: null }];
  h.piles = [{ nom: "exemple", hote: mac(2), actions: [bascule(700, "En marche", true, true), geste(701, "Mettre à jour la pile", true)] }];
  h.proxmox = [{ hote: mac(1), stockages: [{ nom: "stockage-essai", utilise: 1.86e12, total: 2e12 }, { nom: "local", utilise: 31e9, total: 94e9 }, { nom: "sauvegardes", utilise: 2.4e12, total: 4e12 }], sauvegarde: { quand: MAINTENANT - 18 * H, ok: true } }];
  h.dnsReglages = { protection: bascule(500, "Protection", true, true), reglages: [bascule(501, "Contrôle parental", false, false), bascule(502, "Navigation sécurisée", true, false), bascule(503, "Journal des requêtes", true, false)], pause: { possible: true, jusqua: null } };
  h.coupures = [{ zone: "30", action: bascule(600, "Couper les objets", false, true) }];
  h.elements.push({ ...h.elements.find((e) => e.id === mac(7)), id: mac(40), nom: "Appareil inconnu", adresse: "198.51.100.44", mac: "02:00:00:00:00:99", fabricant: "Marque inventée", wifi: { nom: "wifi-essai", signal: -71 } });
  h.elements.push({ ...h.elements.find((e) => e.id === mac(3)), id: mac(41), nom: "vm-ajoutee", hote: mac(1), cpu: 3, memoire: 12, dormantes: 3, infos: [], actions: [] });
  h.nouveaux = [mac(40), mac(41)];
  h.aVoir = [{ ...h.aVoir[0], genre: "machine", ids: [] }, { id: mac(40), titre: "Appareil inconnu", detail: "Objets, vu il y a 12 min", valeur: "", genre: "appareil", ids: [mac(40)] }, { id: mac(41), titre: "Machine ajoutée", detail: "vm-ajoutee, sur noeud-essai", valeur: "", genre: "machine", ids: [mac(41)] },
    { id: null, titre: "3 conteneurs à mettre à jour", detail: "conteneur-essai, cache-essai, mesures-essai", valeur: "", genre: "maj", ids: [mac(4), "a_00000002", "a_00000008"] }, { ...h.aVoir[1], genre: null, ids: [] }];
  D.homelabTrafic = { etat: "ok", points: Array.from({ length: 96 }, (_, i) => ({ t: MAINTENANT - (95 - i) * 900000, recu: 6 + 30 * Math.max(0, Math.sin(i / 9)) + (i * 7919 % 13), envoye: 2 + 5 * Math.max(0, Math.cos(i / 11)) + (i * 31 % 4) })).filter((_, i) => i < 30 || i > 37) };
  const zones = [["10", "Bureau"], ["20", "Services"], ["30", "Objets"], ["40", "Invités"], ["50", "Caméras"]].map(([id, nom]) => ({ id, nom })), etats = ["tout", "partie", "bloque", "bloque", "partie", "tout", "bloque", "inconnu"];
  D.homelabRegles = { etat: "ok", zones, cases: zones.flatMap((a, i) => [...zones, { id: "internet" }].filter((b) => b.id !== a.id && !(a.id === "50" && b.id === "40")).map((b, j) => { const etat = etats[(i * 3 + j) % 8]; return { de: a.id, vers: b.id, etat, detail: etat === "inconnu" ? ["Une règle utilise un alias illisible"] : etat === "partie" ? ["Autorisé : https, ssh", "Le reste est bloqué"] : [], refus: a.id === "30" && b.id === "internet" ? 180 : a.id === "10" && b.id === "20" ? 34 : 0 }; })) };
}
// Un second serveur, avec ses machines et son stockage.
export function secondServeur(D) {
  const h = D.homelab, m = (n, nom, type, plus) => ({ ...h.elements.find((e) => e.id === "h_0000000003"), id: "h_" + String(n).padStart(10, "0"), nom, type, ...plus });
  h.elements.push(m(50, "noeud-second", "hote", { hote: null, cpu: 8, memoire: 22 }), m(51, "vm-second-un", "vm", { hote: "h_0000000050" }), m(52, "vm-second-deux", "vm", { hote: "h_0000000050" }));
  h.schema.serveurs = [h.schema.serveur, { id: "h_0000000050", nom: "noeud-second", etat: "on", cpu: 8, machines: 2, aVoir: 0 }];
  h.proxmox.push({ hote: "h_0000000050", stockages: [{ nom: "second-stockage", utilise: 2e11, total: 1e12 }], sauvegarde: { quand: MAINTENANT - 90 * H, ok: false } });
}
