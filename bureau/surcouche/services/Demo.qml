pragma Singleton
import QtQuick
import Quickshell

// Les données fictives du mode démonstration (IGOR_DEMO=1) : celles du croquis, rien de réel.
Singleton {
    readonly property var etat: ({
        version: 1, maj: 0, site: "relie", presence: "actif", maison: true, batterie: 72, enCharge: false, visio: false,
        concentration: { active: false, jusqua: null },
        telephone: { joignable: true, batterie: 64, enCharge: false, sonnerie: "silencieux", vuA: -120000, sonne: false, attente: false },
        machine: { disqueLibre: 195000000000, disqueTotal: 500000000000, generation: { numero: 43, date: null }, generations: 3 },
        ligne: ""
    })
    // La pièce, en tuiles comme le site les rend (contrat « fichiers, maison, voix »).
    readonly property var piece: ({ nom: "Bureau", tuiles: [
        { id: "demo-lampe", type: "lampe", nom: "Lampe", piece: "Bureau", actif: true, valeur: 40, texte: "40 %", commandable: true },
        { id: "demo-son", type: "son", nom: "Son", piece: "Bureau", actif: false, valeur: null, texte: "En pause", commandable: true },
        { id: "demo-volet", type: "volet", nom: "Volet", piece: "Bureau", actif: false, valeur: 0, texte: "Fermé", commandable: true },
        { id: "demo-thermo", type: "thermo", nom: "Dehors", piece: "", actif: false, valeur: 4, texte: "4°", commandable: false }
    ] })
    // Ce que le lanceur trouve dans la maison et dans les fichiers.
    readonly property var maison: [
        { id: "demo-lampe", type: "lampe", nom: "Lampe du bureau", piece: "Bureau", actif: true, valeur: 40, texte: "40 %", commandable: true }
    ]
    readonly property var vue: ({ pieces: [
        { nom: "Salon", tuiles: [
            { id: "d1", type: "lampe", nom: "Plafonnier", actif: true, valeur: 70, texte: "70 %", commandable: true },
            { id: "d2", type: "lampe", nom: "Lampadaire", actif: true, valeur: 40, texte: "40 %", commandable: true },
            { id: "d3", type: "volet", nom: "Volet", actif: true, valeur: 100, texte: "Ouvert", commandable: true } ] },
        { nom: "Séjour", tuiles: [
            { id: "d4", type: "lampe", nom: "Suspension", actif: false, valeur: 0, texte: "Éteinte", commandable: true },
            { id: "d5", type: "prise", nom: "Prise", actif: false, valeur: null, texte: "Éteinte", commandable: true } ] },
        { nom: "Chambre", tuiles: [
            { id: "d6", type: "lampe", nom: "Chevet", actif: true, valeur: 25, texte: "25 %", commandable: true },
            { id: "d7", type: "thermo", nom: "Radiateur", actif: true, valeur: 19, texte: "19°", commandable: false } ] }
    ], ailleurs: [], ambiances: [{ id: "a1", nom: "Soirée", piece: "Salon" }, { id: "a2", nom: "Départ", piece: null }] })
    readonly property var fichiers: [
        { chemin: "", nom: "plan-bureau.pdf", dossier: "Documents", estDossier: false },
        { chemin: "", nom: "facture-decembre.pdf", dossier: "Téléchargements", estDossier: false }
    ]
    readonly property string titreFenetre: Quickshell.env("IGOR_DEMO_TITRE") || "igor.nix"
    // Le panneau de l'heure : des rendez-vous, des rappels et un temps inventés.
    function _a(jour, h, m) { return new Date(2026, 11, jour, h, m || 0).getTime(); }
    readonly property var occurrences: [
        { titre: "Point d'équipe", debut: _a(26, 14), fin: _a(26, 15), journee: false, lieu: "Visioconférence", couleur: "#a29c92" },
        { titre: "Dîner chez Camille", debut: _a(26, 19, 30), fin: null, journee: false, lieu: "", couleur: null },
        { titre: "Dentiste", debut: _a(29, 9, 30), fin: _a(29, 10, 15), journee: false, lieu: "12 rue des Lilas", couleur: null },
        { titre: "Marché", debut: _a(8, 9), fin: _a(8, 10), journee: false, lieu: "", couleur: null },
        { titre: "Atelier", debut: _a(17, 18), fin: _a(17, 20), journee: false, lieu: "", couleur: null },
        { titre: "Courses", debut: _a(17, 12), fin: _a(17, 13), journee: false, lieu: "", couleur: null },
        { titre: "Congés", debut: _a(31, 0), fin: _a(33, 0), journee: true, lieu: "", couleur: null }
    ]
    readonly property var rappels: [{ texte: "Sortir les poubelles", quand: _a(26, 22) }, { texte: "Rappeler le garage", quand: _a(29, 9) }]
    readonly property var meteo: [
        { date: "2026-12-26", min: 2, max: 6, code: 3 }, { date: "2026-12-27", min: 4, max: 8, code: 61 },
        { date: "2026-12-28", min: -1, max: 5, code: 0 }, { date: "2026-12-29", min: -2, max: 4, code: 73 }
    ]
    readonly property var espaces: [false, true, false, false]
    // Un fil de discussion (le même que sur le téléphone), une question en cours, et la liste des fils.
    readonly property var fil: ({ id: "00000000-0000-4000-8000-000000000001", titre: "La lampe du bureau", code: false, enCours: false, partiel: "", avant: 0, messages: [
        { moi: true, texte: "Baisse la lampe du bureau.", etapes: [] },
        { moi: false, texte: "C'est fait : la lampe du bureau est à 40 %.", etapes: [{ outil: "Maison", resume: "lampe du bureau à 40 %" }] }
    ] })
    // Des réponses mises en page : un tableau et un graphe écrits dans le texte, puis une composition.
    readonly property var filCompose: ({ id: "00000000-0000-4000-8000-000000000001", titre: "La maison en chiffres", code: false, enCours: false, partiel: "", avant: 0, messages: [
        { moi: true, texte: "Compare l'électricité des deux semaines", etapes: [] },
        { moi: false, etapes: [], texte: "Vous avez consommé **un peu plus** que la semaine d'avant :\n\n| Semaine | Total | Coût |\n|---|--:|--:|\n| Celle-ci | 100 kWh | 21,50 € |\n| Avant | 92 kWh | 19,80 € |\n\n```chart\n"
            + JSON.stringify({ type: "bar", title: "Par jour", unit: "kWh", labels: ["Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam.", "Dim."], series: [{ name: "Celle-ci", data: [12, 14, 9, 11, 15, 21, 18] }, { name: "Avant", data: [10, 12, 13, 12, 12, 17, 16] }] }) + "\n```" },
        { moi: true, texte: "Et maintenant ?", etapes: [] },
        { moi: false, etapes: [], texte: "- [x] Chauffage baissé\n- [ ] Volets à fermer", composition: { suite: [{ libelle: "Par pièce", texte: "Montre-moi par pièce" }], blocs: [
            { t: "graphe", titre: "Par usage", genre: "pie", unite: "kWh", reperes: ["Chauffage", "Eau", "Cuisine"], series: [{ nom: "", valeurs: [60, 25, 15] }], boutons: [] },
            { t: "lignes", titre: "Encore allumé", grand: "", sous: "", lignes: [{ nom: "Lampe du bureau", detail: "40 %", etat: "Allumé", actif: true, jeton: "abcdefghijklmnopqrstuv" }], boutons: [] }] } }
    ] })
    readonly property var echanges: [          // la conversation générale : au téléphone, puis au mur
        { moi: true, texte: "Ajoute du café à la liste de courses.", ou: null, il: 8000000 },
        { moi: false, texte: "C'est noté, le café est dans la liste de courses.", ou: null, il: 7990000 },
        { moi: true, texte: "Éteins la lumière du salon.", ou: "mur", il: 5400000 },
        { moi: false, texte: "La lumière du salon est éteinte.", ou: "mur", il: 5390000 }
    ]
    readonly property string question: "Quel temps fera-t-il demain matin ?"
    readonly property string reponse: "Demain matin, du soleil et 4° au lever du jour. Le vent se lève vers midi, puis la pluie arrive en fin d'après-midi."
    readonly property string etape: "Météo · prévisions de demain"
    readonly property string etatIgor: "Réponse en cours"
    readonly property var fils: [
        { id: "00000000-0000-4000-8000-000000000001", titre: "La lampe du bureau", extrait: "C'est fait : la lampe du bureau est à 40 %.", maj: -120000, enCours: false, epingle: false, code: false },
        { id: "00000000-0000-4000-8000-000000000002", titre: "Ranger le bureau", extrait: "Voici la liste, par ordre d'urgence.", maj: -5400000, enCours: false, epingle: true, code: false },
        { id: "00000000-0000-4000-8000-000000000003", titre: "Les vacances d'été", extrait: "Trois semaines en août, donc.", maj: -90000000, enCours: false, epingle: false, code: false },
        { id: "00000000-0000-4000-8000-000000000004", titre: "Le plan du jardin", extrait: "Les tomates au sud, les fraises le long du mur.", maj: -260000000, enCours: false, epingle: false, code: false }
    ]
    // Le relevé des mises à jour (les heures sont des écarts par rapport à « maintenant ») : à jour, ou du nouveau depuis 3 jours.
    readonly property var miseAJour: ({ verifie: -7200000, depuis: null, entrees: [], nonSuivies: 0 })
    readonly property var miseAJourDisponible: ({ verifie: -7200000, depuis: -273600000, entrees: ["igor", "nixpkgs"], nonSuivies: 0 })
    readonly property string nixos: "26.05"
    readonly property string noyau: "6.18.3"
    readonly property string versionQuand: "aujourd'hui 21:10"
    readonly property var applis: [
        { id: "essai-0", name: "Bureau à distance", genericName: "application", picto: "ecran" },
        { id: "essai-1", name: "Fichiers", genericName: "application", picto: "pages" },
        { id: "essai-2", name: "Navigateur", genericName: "application", picto: "web" },
        { id: "essai-3", name: "Terminal", genericName: "application", picto: "terminal" },
        { id: "essai-4", name: "Notes", genericName: "application", picto: "notes" },
        { id: "essai-5", name: "Calculatrice", genericName: "application", picto: "grille" },
        { id: "essai-6", name: "Musique", genericName: "application", picto: "enceinte" },
        { id: "essai-7", name: "Images", genericName: "application", picto: "capture" },
        { id: "essai-8", name: "Calendrier", genericName: "application", picto: "horloge" },
        { id: "essai-9", name: "Messagerie", genericName: "application", picto: "bulle" },
        { id: "essai-10", name: "Éditeur de texte", genericName: "application", picto: "notes" },
        { id: "essai-11", name: "Moniteur système", genericName: "application", picto: "courbe" },
        { id: "essai-12", name: "Météo", genericName: "application", picto: "nuage" },
        { id: "essai-13", name: "Visionneuse de documents", genericName: "application", picto: "voir" }
    ]
    readonly property var usages: ({ "essai-2": 9, "essai-1": 7, "essai-3": 4, "essai-6": 2 })
    readonly property var machines: [
        { id: "00000000-0000-4000-8000-00000000000a", nom: "Linux", detail: "Allumée", genre: "gardee", marche: true },
        { id: "00000000-0000-4000-8000-00000000000b", nom: "Windows 11", detail: "Éteinte", genre: "gardee", marche: false },
        { id: "jetable-fichier", nom: "Ouvrir un fichier", detail: "Machine jetable", genre: "jetable", marche: false },
        { id: "jetable", nom: "Machine jetable", detail: "Sans Internet", genre: "jetable", marche: false },
        { id: "jetable-reseau", nom: "Machine jetable avec Internet", detail: "Effacée à la fermeture", genre: "jetable", marche: false },
        { id: "lien", nom: "Ouvrir le lien copié", detail: "Machine jetable", genre: "lien", marche: false },
        { id: "tor", nom: "Navigateur Tor", detail: "Jetable", genre: "tor", marche: false },
        { id: "banque", nom: "Navigateur isolé", detail: "Banque, impôts", genre: "banque", marche: true },
        { id: "creer", nom: "Nouvelle machine", detail: "", genre: "creer", marche: false },
        { id: "creer-iso", nom: "Installer une image ISO", detail: "Nouvelle machine", genre: "creer", marche: false }
    ]
    readonly property var troisieme: ({ nom: "DP-2", titre: "Téléviseur", interne: false, mode: "3840x2160@60.00", modeAuto: true, modes: ["3840x2160@60.00", "1920x1080@60.00"], echelle: "2.00", echelles: ["1", "1.5", "2"], place: "droite", recopie: false })
    readonly property var ecrans: [
        { nom: "eDP-1", titre: "Portable", interne: true, mode: "2880x1920@120.00", modeAuto: true, modes: ["2880x1920@120.00", "2880x1920@60.00"], echelle: "2.00", echelles: ["1", "1.5", "2"], place: "droite", recopie: false },
        { nom: "HDMI-A-1", titre: "Écran du bureau", interne: false, mode: "2560x1440@59.95", modeAuto: true, modes: ["2560x1440@143.97", "2560x1440@59.95", "1920x1080@60.00", "1680x1050@59.95", "1280x720@60.00"], echelle: "1.00", echelles: ["1", "1.25", "1.333333", "1.6"], place: "gauche", recopie: false }
    ]

    // La vue « Terminal » (croquis 237) : terminal, terminal-igor, -procedures, -fichier, -formulaire, -empreinte, -cle, -confirmer, -inconnue, -proposition, -deux, -vide.
    function poste(ouvrir) {
        var quoi = ouvrir.replace(/^terminal-?/, "");
        function o(nom, titre, champs) { return Object.assign({ nom: nom, titre: titre, genre: "linux", lien: "ouverte", motDePasse: false, cleAbsente: false, etat: "invite", dossier: "/opt/exemple", derniere: null, systeme: "", releve: null, conteneurs: [] }, champs || {}); }
        var serveur = o("serveur-1", "Serveur 1", { dossier: "/opt/docker/exemple", derniere: { rang: 4, commande: "docker compose ps", code: 0 }, systeme: "Debian GNU/Linux 13", releve: { cpu: 12, memoire: 58, disque: 91 }, conteneurs: [{ nom: "site", marche: true }, { nom: "base", marche: true }, { nom: "file-d-attente", marche: false }] });
        var etat = {
            machines: [{ nom: "pare-feu", titre: "Pare-feu", genre: "freebsd", adresse: "pare-feu.exemple", utilisateur: "admin", port: 22, fixe: true }, { nom: "serveur-1", titre: "Serveur 1", genre: "linux", adresse: "serveur-1.exemple", utilisateur: "admin", port: 22, fixe: true },
                       { nom: "vm-exemple", titre: "vm-exemple", genre: "linux", adresse: "vm.exemple", utilisateur: "admin", port: 22, fixe: false }, { nom: "vm-sauvegarde", titre: "Sauvegarde", genre: "linux", adresse: "sauvegarde.exemple", utilisateur: "admin", port: 22, fixe: true }],
            erreurs: [], onglets: [o("local", "Local", { dossier: "/tmp" }), serveur, o("vm-exemple", "vm-exemple", { lien: "perdue", releve: null })], actif: "serveur-1", deux: null, ensemble: false, fenetre: true
        };
        var sortie = { ok: true, commande: "docker compose logs --tail 20 site", texte: "site-1  | connexion à la base refusée\nsite-1  | MOT_DE_PASSE=[masqué]\nsite-1  | nouvel essai dans 5 s", lignes: 20, masquees: 1, tronquee: false, confidentielle: false };
        var r = { etat: etat, droite: "machine", fichiers: { nom: "serveur-1", chemin: "/opt/docker/exemple", chez: "/home/user", tronque: false,
            gestes: [{ nom: "Conteneurs", commande: "docker compose ps" }, { nom: "Journal", commande: "docker compose logs --tail 50" }, { nom: "Redémarrer les conteneurs", commande: "docker compose restart" }, { nom: "État du dépôt", commande: "git status" }],
            entrees: [["config", 1], ["donnees", 1], ["sauvegardes", 1], [".env", 0, 212], ["docker-compose.yml", 0, 1840], ["export-2026.tar.gz", 0, 1240000000], ["journal.log", 0, 48200], ["LISEZMOI.md", 0, 3100], ["mise-a-jour.sh", 0, 960], ["notes de version, avec un nom plutôt long.txt", 0, 5200], ["page.html", 0, 8800], ["reglages.json", 0, 700], ["test.py", 0, 420]].map(e => ({ nom: e[0], dossier: e[1] === 1, lien: false, taille: e[1] ? null : e[2], date: 1766000000, utilisable: true })) } };
        if (quoi === "igor" || quoi === "joint") { r.droite = "igor"; r.conversations = { "serveur-1": [{ moi: true, texte: "Pourquoi le conteneur « site » redémarre ?", sortie: sortie, etapes: [] },
            { moi: false, texte: "La base refuse la connexion. Le mot de passe du site ne correspond sans doute plus au sien.", etapes: [{ commande: "docker compose logs --tail 30 base", modifie: false }, { commande: "docker compose restart site", modifie: true }] }] }; if (quoi === "joint") r.sortie = sortie; }
        if (quoi === "inconnue") { r.droite = "igor"; r.sortie = Object.assign({}, sortie, { commande: null, inconnue: true }); }
        if (quoi === "proposition") r.proposition = "vm-exemple";
        if (quoi === "procedures") { r.droite = quoi; r.procedures = [{ id: "a", nom: "Mettre à jour les conteneurs", etapes: [{ commande: "docker compose pull", modifie: true }, { commande: "docker compose up -d", modifie: true }, { commande: "docker compose ps", modifie: false }] }, { id: "b", nom: "Libérer de la place", etapes: [] }]; }
        if (quoi === "fichier") { r.droite = quoi; r.choisi = { nom: "docker-compose.yml", machine: "serveur-1", chemin: "/opt/docker/exemple/docker-compose.yml", taille: 1840, date: 1766000000 }; r.apercu = { texte: "services:\n  site:\n    image: exemple/site:3\n    restart: unless-stopped\n    depends_on:\n      - base\n  base:\n    image: postgres:18\n", tronque: false }; r.transfert = { sens: "recevoir", nom: "export-2026.tar.gz", part: 0.42 }; }
        if (quoi === "formulaire") { r.droite = quoi; r.formulaire = { nom: "vm-exemple-2", port: "22", genre: "linux" }; }
        if (quoi === "confirmer") { r.droite = quoi; r.aConfirmer = { jeton: 1, cible: "serveur-1\n", nom: "serveur-1", texte: "docker compose down --volumes", retour: "igor" }; }
        if (quoi === "empreinte") { serveur.lien = "cle_inconnue"; serveur.releve = null; serveur.conteneurs = []; r.fichiers = null; r.empreinte = { genre: "ED25519", empreinte: "SHA256:exemple0exemple1exemple2exemple3exemple4exe" }; }
        if (quoi === "cle") { serveur.cleAbsente = true; r.avis = "Terminal non suivi : commande à taper soi-même"; r.aCopier = "ls"; }
        if (quoi === "deux") { etat.deux = "local"; etat.ensemble = true; }
        if (quoi === "vide") r = { etat: null };
        return r;
    }
}
