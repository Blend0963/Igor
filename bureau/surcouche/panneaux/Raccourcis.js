.pragma library
// Les touches montrées par la page « Raccourcis ». Ce n'est qu'un affichage : les raccourcis
// eux-mêmes sont posés dans la configuration de Hyprland (module NixOS), qui doit dire la même chose.
var colonnes = [
    { titre: "Igor", lignes: [
        ["Écrire", ["Super", "I"]],
        ["Parler", ["Maintenir", "Super", "I"]],
        ["Volet", ["Super", "V"]],
        ["Maison", ["Super", "M"]],
        ["Pages", ["Super", "G"]],
        ["Explorer", ["Super", "X"]],
        ["Lanceur", ["Super"]],
        ["Machines virtuelles", ["Super", "O"]],
        ["Navigateur Tor", ["Super", "Maj", "T"]],
        ["Concentration", ["Super", "C"]],
        ["Téléphone", ["Super", "T"]],
        ["Réglages rapides", ["Super", "R"]]
    ] },
    { titre: "Fenêtres", lignes: [
        ["Changer de fenêtre", ["Super", "Flèches"]],
        ["Déplacer", ["Super", "Maj", "Flèches"]],
        ["Espace 1 à 9", ["Super", "1–9"]],
        ["Plein écran", ["Super", "F"]],
        ["Fenêtre flottante", ["Super", "Maj", "F"]],
        ["Déplacer à la souris", ["Super", "Clic"]],
        ["Redimensionner", ["Super", "Clic droit"]],
        ["Fermer", ["Super", "Q"]],
        ["Changer d'espace", ["Trois doigts", "Côté"]],
        ["Lanceur", ["Trois doigts", "Haut"]],
        ["Fermer, ou réglages rapides", ["Trois doigts", "Bas"]]
    ] },
    { titre: "Système", lignes: [
        ["Terminal", ["Super", "Entrée"]],
        ["Machines du réseau", ["Super", "Maj", "Entrée"]],
        ["Fichiers", ["Super", "E"]],
        ["Capture d'une zone", ["Impr"]],
        ["Capture de l'écran", ["Maj", "Impr"]],
        ["Presse-papiers", ["Super", "Maj", "V"]],
        ["Copier-coller isolé", ["Super", "Maj", "C"]],
        ["Écrans", ["Super", "P"]],
        ["Verrouiller", ["Super", "L"]]
    ] }
];
var rangee = [
    ["F1", "Muet"], ["F2", "Son −"], ["F3", "Son +"], ["F4", "Précédent"], ["F5", "Lecture"], ["F6", "Suivant"],
    ["F7", "Écran −"], ["F8", "Écran +"], ["F9", "Écran externe"], ["F10", "Avion"], ["F11", "Capture"],
    ["F12", "Parler"], ["Fn + Esp", "Rétroéclairage"]
];
