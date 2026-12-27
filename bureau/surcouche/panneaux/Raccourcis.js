.pragma library
// Les touches montrées par la page « Touches et raccourcis ». Ce n'est qu'un affichage : les raccourcis
// eux-mêmes sont posés dans la configuration de Hyprland (module NixOS), qui doit dire la même chose.
var colonnes = [
    { titre: "Igor", lignes: [
        ["Écrire à Igor", ["Super", "I"]],
        ["Lui parler", ["tenir", "Super", "I"]],
        ["Le volet d'Igor", ["Super", "V"]],
        ["La fenêtre Maison", ["Super", "M"]],
        ["La fenêtre Igor (les pages)", ["Super", "G"]],
        ["Applications et réglages", ["Super"]],
        ["Les machines", ["Super", "O"]],
        ["Navigateur Tor jetable", ["Super", "Maj", "T"]],
        ["Concentration", ["Super", "C"]],
        ["Retrouver le téléphone", ["Super", "T"]],
        ["Réglages rapides", ["Super", "R"]]
    ] },
    { titre: "Fenêtres", lignes: [
        ["Aller à côté", ["Super", "flèches"]],
        ["Déplacer la fenêtre", ["Super", "Maj", "flèches"]],
        ["Bureau 1 à 9", ["Super", "1…9"]],
        ["Plein écran", ["Super", "F"]],
        ["Flottante ou en grille", ["Super", "Maj", "F"]],
        ["Déplacer, à la souris", ["Super", "clic gauche"]],
        ["Redimensionner", ["Super", "clic droit"]],
        ["Fermer", ["Super", "Q"]],
        ["Trois doigts", ["glisser"]]
    ] },
    { titre: "Système", lignes: [
        ["Terminal", ["Super", "Entrée"]],
        ["Fichiers", ["Super", "E"]],
        ["Capture d'une zone", ["Impr"]],
        ["Capture de l'écran", ["Maj", "Impr"]],
        ["Presse-papiers", ["Super", "Maj", "V"]],
        ["Écrans", ["Super", "P"]],
        ["Verrouiller", ["Super", "L"]]
    ] }
];
var rangee = [
    ["F1", "muet"], ["F2", "son −"], ["F3", "son +"], ["F4", "précédent"], ["F5", "lecture"], ["F6", "suivant"],
    ["F7", "écran −"], ["F8", "écran +"], ["F9", "écran externe"], ["F10", "mode avion"], ["F11", "capture"],
    ["F12", "Igor (tenir : parler)"], ["Fn + Esp", "clavier éclairé"]
];
