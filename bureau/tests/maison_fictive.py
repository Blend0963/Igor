"""Une maison INVENTÉE pour les essais de la fenêtre « Maison » : jamais un vrai plan, jamais un vrai nom d'appareil."""
import copy

PLAN = {
    "v": 1, "cadre": [100, 100, 900, 1300], "hauteur": 118,
    "murs": [[100, 100, 146, 1300], [854, 100, 900, 1300], [146, 100, 300, 146], [700, 100, 854, 146], [146, 1254, 854, 1300], [146, 700, 500, 740], [640, 700, 854, 740]],
    "ombres": [[150, 744, 200, 800]],
    "fenetre": [300, 100, 700, 146], "plante": [780, 220],
    "meubles": [{"nom": "Canapé", "boites": [[330, 330, 390, 610, 0, 74, 1], [390, 340, 490, 600, 0, 42, 1.12]]},
                {"nom": "Évier", "fixe": True, "boites": [[150, 744, 300, 830, 0, 78, 0.8]]}],
    "pieces": [{"nom": "Atelier", "boite": [146, 740, 854, 1254]}, {"nom": "Salon", "boite": [146, 146, 854, 740]}],
    "emplacements": {"light.essai_un": {"x": 300, "y": 300, "z": 150}, "fan.essai": {"x": 600, "y": 1000, "z": 90}},
}

LAMPE = {"id": "light.essai_un", "type": "lampe", "nom": "Lampe d'essai", "piece": "Salon", "actif": True, "valeur": 60, "texte": "60 %",
         "commandable": True, "couleur": [255, 196, 130], "blanc": {"k": 2900, "min": 2200, "max": 6500}, "sait": ["niveau", "blanc", "couleur"], "depuis": 1_700_000_000_000}
VENTILO = {"id": "fan.essai", "type": "ventilateur", "nom": "Ventilateur d'essai", "piece": "Atelier", "actif": False, "valeur": None, "texte": "arrêté",
           "commandable": True, "couleur": None, "blanc": None, "sait": [], "depuis": None}
ALARME = {"etat": "desarmee", "mode": None, "modes": ["absence", "nuit"], "desarmable": True}
VUE = {
    "pieces": [{"nom": "Salon", "temperature": 21.5, "tuiles": [LAMPE]}, {"nom": "Atelier", "temperature": None, "tuiles": [VENTILO]}],
    "ailleurs": [],
    "securite": {"alarme": ALARME, "serrures": [{"id": "s_0123456789ab", "nom": "Porte d'essai", "etat": "verrouillee", "commandable": True}], "alertes": []},
    "ambiances": [{"id": "ambiance-1", "nom": "Lecture", "piece": None}],
    "dehors": 4, "jour": True,
}


def plan():
    return copy.deepcopy(PLAN)


def vue():
    return copy.deepcopy(VUE)
