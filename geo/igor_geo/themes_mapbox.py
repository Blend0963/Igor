"""Thèmes de carte « Lagune » et « Ardoise » : des styles Mapbox GL à nous, sur les
données Mapbox Streets v8, avec les polices libres servies par igor-geo.

- `style(theme, variante, police, b3, base)` rend un style complet (version 8),
  valable pour Mapbox GL JS v3 et le SDK Mapbox Maps Android v11.
- Aucun jeton dans le style : la source est `mapbox://…`, que le moteur résout avec
  le jeton qu'il a déjà. Pas de `sprite` : les pictogrammes sont les épingles d'Igor.
- Les couleurs sont celles des planches 102 (Lagune, thème lagon) et 103 (Ardoise,
  aux couleurs d'Igor), recopiées à l'identique ; les étiquettes, celles de leur rendu.
- Les calques et repères d'Igor s'insèrent sous la couche vide `igor-repere-calques`.
"""
from __future__ import annotations

from typing import Any

# --- Palettes (recopiées des planches : outils/styles.mjs) ---------------------------
PALETTES: dict[str, dict[str, dict[str, str | None]]] = {
    "lagune": {
        "jour": {"large": "#47AAC1", "hautfond": "#6DC7DD", "terre": "#CCCDD8", "bat": "#99ABD0",
                 "route": "#F2F2F1", "lisere": "#C0C6D6", "axe": "#EEEDDF", "axeLisere": "#D9D6C6",
                 "plage": "#F3E6BA", "veget": "#91C9AC", "rail": "#B8BDCC", "zone": None},
        "nuit": {"large": "#292B60", "hautfond": "#45477C", "terre": "#141631", "bat": "#50547A",
                 "route": "#878696", "lisere": "#141631", "axe": "#9393A3", "axeLisere": "#141631",
                 "plage": "#312C29", "veget": "#00453E", "rail": "#3A3C5E", "zone": "#3F1B2C"},
    },
    "ardoise": {
        "jour": {"large": "#3FB3C6", "hautfond": "#7FD9E6", "terre": "#D8D3C9", "bat": "#ADA597",
                 "route": "#F8F5EF", "lisere": "#BDB6AA", "axe": "#F3D9A4", "axeLisere": "#D2A85A",
                 "plage": "#EFDDB2", "veget": "#9FD3B3", "rail": "#A8A195", "zone": None},
        "nuit": {"large": "#1C4650", "hautfond": "#2A6672", "terre": "#181715", "bat": "#3B3834",
                 "route": "#857E74", "lisere": "#181715", "axe": "#B8935A", "axeLisere": "#181715",
                 "plage": "#383027", "veget": "#183D2E", "rail": "#35322E", "zone": "#3D1E1C"},
    },
}

# --- Couleurs des étiquettes (recopiées des planches : outils/rendu.html, COUL) -----
ETIQUETTES: dict[str, dict[str, dict[str, dict[str, str]]]] = {
    "lagune": {
        "jour": {"loin": {"c": "#FFFFFF", "h": "rgba(40,52,80,.75)"},
                 "pres": {"c": "#2E3550", "h": "rgba(242,242,241,.95)"},
                 "eau": {"c": "#FFFFFF", "h": "rgba(30,95,115,.55)"}},
        "nuit": {"loin": {"c": "#FFFFFF", "h": "rgba(8,9,30,.85)"},
                 "pres": {"c": "#E4E3F2", "h": "rgba(20,22,49,.95)"},
                 "eau": {"c": "#B9BBE8", "h": "rgba(20,22,49,.7)"}},
    },
    "ardoise": {
        "jour": {"loin": {"c": "#FFFFFF", "h": "rgba(44,42,39,.72)"},
                 "pres": {"c": "#2C2A27", "h": "rgba(248,245,239,.95)"},
                 "eau": {"c": "#FFFFFF", "h": "rgba(20,90,104,.55)"}},
        "nuit": {"loin": {"c": "#FFFFFF", "h": "rgba(10,9,8,.88)"},
                 "pres": {"c": "#ECE7DE", "h": "rgba(24,23,21,.95)"},
                 "eau": {"c": "#9FE3EC", "h": "rgba(16,40,46,.75)"}},
    },
}

# --- Polices : les faces des glyphes d'igor-geo (glyphes/<face>/) ---------------------
POLICES: dict[str, dict[str, str]] = {
    "oswald": {"loin": "Oswald SemiBold", "quartier": "Oswald Medium", "rue": "Oswald Regular",
               "eau": "Crimson Pro Medium Italic"},
    "barlow": {"loin": "Barlow Condensed Bold", "quartier": "Barlow Condensed SemiBold",
               "rue": "Barlow Condensed Medium", "eau": "Crimson Pro Medium Italic"},
}
# Interlettrage (em) : capitales de loin aérées, casse normale de près presque serrée.
_INTERLETTRE = {"oswald": {"loin": 0.05, "pres": 0.01}, "barlow": {"loin": 0.04, "pres": 0.01}}

DESCRIPTIONS = {"lagune": "thème lagon, jour et nuit", "ardoise": "aux couleurs d'Igor, jour et nuit"}
NOMS = {"lagune": "Lagune", "ardoise": "Ardoise"}

SOURCE = "mapbox"
NOM = ["coalesce", ["get", "name_fr"], ["get", "name"]]

# Bande des hauts-fonds : un trait décalé vers l'eau le long des rives. Son trait le plus
# intérieur reste dans la marge des tuiles (64 unités sur 4096, soit 8 px à zoom entier),
# sinon le contour coupé au bord de la tuile dessinerait une ligne droite dans l'eau.
# Au-delà du zoom maximal des tuiles, la marge grandit de ×2 par zoom : la bande aussi.
_BANDE = [10, 2.0, 12, 3.5, 13, 4.5, 14, 6.0, 15, 7.0, 16, 7.5]


def _ex(*stops: float, base: float = 1.6) -> list:
    """Interpolation exponentielle sur le zoom (base 1,6 comme les planches)."""
    return ["interpolate", ["exponential", base], ["zoom"], *stops]


def _lin(*stops: Any) -> list:
    return ["interpolate", ["linear"], ["zoom"], *stops]


# Largeurs des routes (planches : W_ et ex()) : [z0, w0, z1, w1].
_W = {"min": (12, 0.4, 17, 9.0), "maj": (10, 0.6, 17, 13.0), "axe": (8, 0.8, 17, 18.0)}


def _largeur(k: str, f: float = 1.0, classe: dict[str, float] | None = None) -> list:
    z0, w0, z1, w1 = _W[k]
    if not classe:
        return _ex(z0, round(w0 * f, 3), z1, round(w1 * f, 3))
    # Un facteur par classe (secondaire plus fine que principale, bretelles plus fines…).
    fac: list = ["match", ["get", "class"]]
    for c, v in classe.items():
        fac += [c, v]
    fac.append(1)
    return _ex(z0, ["*", round(w0 * f, 3), fac], z1, ["*", round(w1 * f, 3), fac])


_MINEURES = ["street", "street_limited", "service"]
# Comme sur les planches, les routes principales (primary) sont dessinées avec les grands
# axes : leur couleur « grands axes » donne l'ossature de la carte de loin.
_MAJEURES = ["secondary", "secondary_link", "tertiary", "tertiary_link"]
_AXES = ["motorway", "motorway_link", "trunk", "trunk_link", "primary", "primary_link"]
_F_MIN = {"street": 1, "street_limited": 0.9, "service": 0.6}
_F_MAJ = {"secondary": 1, "tertiary": 0.86, "secondary_link": 0.7, "tertiary_link": 0.62}
_F_AXE = {"motorway": 1, "trunk": 0.9, "primary": 0.72, "motorway_link": 0.6, "trunk_link": 0.56,
          "primary_link": 0.5}


def _classes(liste: list[str]) -> list:
    return ["match", ["get", "class"], liste, True, False]


_LIGNE = ["==", ["geometry-type"], "LineString"]
_EAUX = ["water", "sea", "ocean", "bay", "reservoir"]
_POLY = ["==", ["geometry-type"], "Polygon"]
_ARRONDI = {"line-cap": "round", "line-join": "round"}
# Les tunnels restent visibles, effacés.
_TUNNEL = ["case", ["==", ["get", "structure"], "tunnel"], 0.45, 1]


def _couche(id_: str, type_: str, couche: str, **k: Any) -> dict:
    d = {"id": id_, "type": type_, "source": SOURCE, "source-layer": couche}
    d.update({c.replace("_", "-"): v for c, v in k.items()})
    return d


def _routes(P: dict) -> list[dict]:
    L: list[dict] = []
    route = lambda cl: ["all", _LIGNE, _classes(cl)]
    L.append(_couche("igor-rail", "line", "road", minzoom=12,
                     filter=["all", _LIGNE, _classes(["major_rail", "minor_rail"])],
                     layout={"line-join": "round"},
                     paint={"line-color": P["rail"], "line-opacity": _TUNNEL,
                            "line-width": _ex(12, ["match", ["get", "class"], "major_rail", 0.7, 0.45],
                                              17, ["match", ["get", "class"], "major_rail", 2.6, 1.6])}))
    L.append(_couche("igor-chemins", "line", "road", minzoom=15,
                     filter=route(["path", "pedestrian", "track"]), layout=_ARRONDI,
                     paint={"line-color": P["route"], "line-width": _ex(15, 0.6, 17, 2.0),
                            "line-opacity": _lin(15, 0, 15.4, 0.7)}))
    # Liserés puis routes : les liserés de toutes les classes sous toutes les routes,
    # pour que les carrefours restent propres.
    L.append(_couche("igor-mineures-lisere", "line", "road", minzoom=13, filter=route(_MINEURES), layout=_ARRONDI,
                     paint={"line-color": P["lisere"], "line-width": _largeur("min", 1.35, _F_MIN),
                            "line-opacity": _TUNNEL}))
    L.append(_couche("igor-majeures-lisere", "line", "road", minzoom=12, filter=route(_MAJEURES), layout=_ARRONDI,
                     paint={"line-color": P["lisere"], "line-width": _largeur("maj", 1.3, _F_MAJ),
                            "line-opacity": _TUNNEL}))
    L.append(_couche("igor-axes-lisere", "line", "road", minzoom=8, filter=route(_AXES), layout=_ARRONDI,
                     paint={"line-color": P["axeLisere"], "line-width": _largeur("axe", 1.25, _F_AXE),
                            "line-opacity": _TUNNEL}))
    L.append(_couche("igor-mineures", "line", "road", minzoom=12, filter=route(_MINEURES), layout=_ARRONDI,
                     paint={"line-color": P["route"], "line-width": _largeur("min", 1, _F_MIN),
                            "line-opacity": ["interpolate", ["linear"], ["zoom"], 12, ["*", 0.55, _TUNNEL],
                                             13.5, _TUNNEL]}))
    L.append(_couche("igor-majeures", "line", "road", minzoom=10, filter=route(_MAJEURES), layout=_ARRONDI,
                     paint={"line-color": P["route"], "line-width": _largeur("maj", 1, _F_MAJ),
                            "line-opacity": _TUNNEL}))
    L.append(_couche("igor-axes", "line", "road", minzoom=8, filter=route(_AXES), layout=_ARRONDI,
                     paint={"line-color": P["axe"], "line-width": _largeur("axe", 1, _F_AXE),
                            "line-opacity": _TUNNEL}))
    return L


def _batiments_3d(P: dict) -> dict:
    return _couche("igor-batiments-3d", "fill-extrusion", "building", minzoom=15.5,
                   filter=["all", ["==", ["get", "extrude"], "true"], ["!=", ["get", "underground"], "true"]],
                   paint={"fill-extrusion-color": P["bat"],
                          "fill-extrusion-height": ["to-number", ["get", "height"], 6],
                          "fill-extrusion-base": ["to-number", ["get", "min_height"], 0],
                          # Le relief n'apparaît qu'en s'approchant : au zoom des planches, la carte
                          # reste plate. Murs dégradés vers le pied, pour lire les volumes.
                          "fill-extrusion-opacity": _lin(15.5, 0, 16.2, 0.9),
                          "fill-extrusion-vertical-gradient": True})


def _etiquettes(theme: str, variante: str, police: str) -> list[dict]:
    E, F, ls = ETIQUETTES[theme][variante], POLICES[police], _INTERLETTRE[police]
    halo = lambda c, w=1.2: {"text-color": c["c"], "text-halo-color": c["h"], "text-halo-width": w,
                             "text-halo-blur": 0.4}
    L: list[dict] = []
    # Rues, le long des voies (de près).
    rang_rue = ["match", ["get", "class"], _AXES, 0, ["secondary", "tertiary"], 1, 2]
    L.append(_couche("igor-nom-rues", "symbol", "road", minzoom=13.5,
                     filter=["all", _LIGNE, ["has", "name"],
                             _classes(_AXES + _MAJEURES + ["street", "street_limited", "pedestrian"])],
                     layout={"text-field": NOM, "text-font": [F["rue"]], "symbol-placement": "line",
                             "text-size": _lin(14, ["match", rang_rue, 0, 12, 1, 11.5, 10.5],
                                               17, ["match", rang_rue, 0, 16.5, 1, 15.5, 14.5]),
                             "text-letter-spacing": ls["pres"], "text-max-angle": 28, "text-padding": 4,
                             "symbol-spacing": _lin(14, 220, 17, 380), "symbol-sort-key": rang_rue,
                             "text-rotation-alignment": "map", "text-pitch-alignment": "viewport"},
                     paint=halo(E["pres"], 1.3)))
    # Cours d'eau nommés (lignes) et étendues d'eau (points ou lignes) : serif italique.
    eau_lay = {"text-field": NOM, "text-font": [F["eau"]], "text-letter-spacing": 0.06}
    # Noms posés le long d'une ligne : cours d'eau, et étendues que Streets v8 nomme en ligne.
    L.append(_couche("igor-nom-cours-eau", "symbol", "natural_label", minzoom=11,
                     filter=["all", _LIGNE, _classes(["river", "canal", "stream"] + _EAUX)],
                     layout={**eau_lay, "symbol-placement": "line", "text-size": _lin(11, 13, 14, 15.5, 17, 19),
                             "text-max-angle": 22, "symbol-spacing": 420, "text-padding": 8},
                     paint=halo(E["eau"], 1.1)))
    L.append(_couche("igor-nom-eau", "symbol", "natural_label", minzoom=9,
                     filter=["all", ["==", ["geometry-type"], "Point"], _classes(_EAUX)],
                     layout={**eau_lay, "text-size": _lin(9, 13, 14, 17, 17, 22), "text-max-width": 7,
                             "text-padding": 8},
                     paint=halo(E["eau"], 1.1)))
    # Quartiers (casse normale, police « quartier »).
    L.append(_couche("igor-nom-quartiers", "symbol", "place_label", minzoom=13,
                     filter=["==", ["get", "class"], "settlement_subdivision"],
                     layout={"text-field": NOM, "text-font": [F["quartier"]], "text-max-width": 7,
                             "text-size": _lin(13, 13, 16, 17), "text-letter-spacing": ls["pres"] + 0.01,
                             "text-padding": 10, "symbol-sort-key": ["get", "symbolrank"]},
                     paint=halo(E["pres"], 1.4)))
    # De loin : capitales condensées grasses, texte blanc, halo sombre fin.
    rang = ["to-number", ["get", "symbolrank"], 14]
    loin = {"text-font": [F["loin"]], "text-field": NOM, "text-transform": "uppercase",
            "text-letter-spacing": ls["loin"], "text-max-width": 14, "symbol-sort-key": rang}
    taille_ville = lambda a, b, c, d: ["step", rang, a, 9, b, 11, c, 13, d]
    L.append(_couche("igor-nom-villes", "symbol", "place_label", minzoom=7,
                     filter=["all", ["==", ["get", "class"], "settlement"],
                             ["<=", rang, ["step", ["zoom"], 9, 10, 11, 12, 13, 13, 18]]],
                     layout={**loin, "text-padding": 8,
                             "text-size": _lin(8, taille_ville(15, 13, 11, 10), 12, taille_ville(22, 18, 15, 13),
                                               16, taille_ville(28, 24, 20, 17))},
                     paint=halo(E["loin"], 1.4)))
    L.append(_couche("igor-nom-regions", "symbol", "place_label", minzoom=4, maxzoom=10,
                     filter=["==", ["get", "class"], "state"],
                     layout={**loin, "text-letter-spacing": ls["loin"] + 0.1, "text-size": _lin(4, 11, 9, 16),
                             "text-padding": 8},
                     paint=halo(E["loin"], 1.3)))
    L.append(_couche("igor-nom-pays", "symbol", "place_label", maxzoom=9,
                     filter=["==", ["get", "class"], "country"],
                     layout={**loin, "text-letter-spacing": ls["loin"] + 0.12, "text-size": _lin(1, 11, 6, 20),
                             "text-padding": 10},
                     paint=halo(E["loin"], 1.5)))
    return L


def style(theme: str, variante: str, police: str, b3: bool, base: str) -> dict:
    """Le style Mapbox GL d'un thème. `base` : l'adresse publique jusqu'à `…/styles`."""
    if theme not in PALETTES:
        raise ValueError(f"thème inconnu : {theme}")
    if variante not in PALETTES[theme]:
        raise ValueError(f"variante inconnue : {variante}")
    if police not in POLICES:
        raise ValueError(f"police inconnue : {police}")
    P = PALETTES[theme][variante]
    nuit = variante == "nuit"
    L: list[dict] = [{"id": "igor-fond", "type": "background", "paint": {"background-color": P["terre"]}}]
    veget = ["park", "grass", "wood", "scrub", "cemetery", "pitch", "agriculture"]
    # Opacité par classe : les bois et parcs pleins, les terrains et l'agriculture plus légers.
    op_veget = ["match", ["get", "class"], ["wood", "park", "scrub"], 1, "grass", 0.85,
                ["cemetery"], 0.8, "pitch", 0.7, 0.5]
    L.append(_couche("igor-vegetation-basse", "fill", "landcover", maxzoom=13,
                     filter=["match", ["get", "class"], ["wood", "scrub", "grass"], True, False],
                     paint={"fill-color": P["veget"], "fill-opacity": _lin(8, 0.8, 12, 0.6, 13, 0),
                            "fill-antialias": False}))
    L.append(_couche("igor-vegetation", "fill", "landuse", filter=_classes(veget),
                     paint={"fill-color": P["veget"], "fill-opacity": op_veget}))
    L.append(_couche("igor-plage", "fill", "landuse", filter=["==", ["get", "class"], "sand"],
                     paint={"fill-color": P["plage"]}))
    if P["zone"]:
        L.append(_couche("igor-zone", "fill", "landuse", minzoom=11,
                         filter=["==", ["get", "class"], "commercial_area"],
                         paint={"fill-color": P["zone"], "fill-opacity": _lin(11, 0, 12, 0.9)}))
    L.append(_couche("igor-eau", "fill", "water", paint={"fill-color": P["large"]}))
    L.append(_couche("igor-hauts-fonds", "line", "water", minzoom=10, filter=_POLY,
                     layout={"line-join": "round"},
                     paint={"line-color": P["hautfond"],
                            "line-width": _bande(1.0),
                            "line-offset": _bande(0.5)}))
    L.append(_couche("igor-cours-eau", "line", "waterway", minzoom=8, filter=_LIGNE, layout=_ARRONDI,
                     paint={"line-color": P["large"],
                            "line-width": _ex(10, ["match", ["get", "class"], ["river", "canal"], 0.8, 0.3],
                                              17, ["match", ["get", "class"], ["river", "canal"], 6, 2.5])}))
    L.append(_couche("igor-batiments", "fill", "building", minzoom=13,
                     filter=["!=", ["get", "underground"], "true"],
                     paint={"fill-color": P["bat"], "fill-opacity": _ex(13, 0.45, 15, 1)}))
    L += _routes(P)
    if b3:
        L.append(_batiments_3d(P))
    # Point d'insertion des calques et repères d'Igor (trafic, relief, trajets, épingles).
    L.append({"id": "igor-repere-calques", "type": "background", "paint": {"background-opacity": 0}})
    L += _etiquettes(theme, variante, police)
    return {
        "version": 8,
        "name": f"{NOMS[theme]} {variante}",
        "metadata": {"igor:theme": theme, "igor:variante": variante, "igor:description": DESCRIPTIONS[theme]},
        # Lumière douce pour les bâtiments en relief (seul effet de la lumière ici).
        "light": {"anchor": "viewport", "color": "#FFFFFF", "intensity": 0.3, "position": [1.15, 210, 30]},
        "sources": {SOURCE: {"type": "vector", "url": "mapbox://mapbox.mapbox-streets-v8"}},
        "glyphs": f"{base}/fonts/{police}/{{fontstack}}/{{range}}.pbf",
        "layers": L,
    }


def _bande(f: float) -> list:
    """Largeur (f=1) ou décalage (f=0,5) de la bande des hauts-fonds, en px, par zoom."""
    stops: list = []
    for i in range(0, len(_BANDE), 2):
        stops += [_BANDE[i], round(_BANDE[i + 1] * f, 3)]
    # Au-delà du zoom 16 (tuiles agrandies), la marge double à chaque zoom : base 2.
    return ["interpolate", ["linear"], ["zoom"], *stops, 17, round(15 * f, 3), 18, round(30 * f, 3)]
