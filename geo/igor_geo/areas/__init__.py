"""Les parties d'igor-geo : chacune s'inscrit dans REGISTRY en étant importée."""
from . import base, trips  # noqa: F401
from . import fonds, fonds_hors_ligne  # noqa: F401 — G1 : les fonds de carte
from . import fiches, lieux, photos  # noqa: F401 — G2 : lieux, sentiers, transports, souvenirs
from . import lieux_boite  # noqa: F401 — les lieux d'un genre dans une boîte (places/box)
from . import routes, voiture  # noqa: F401 — G3 : itinéraires, trafic, HERE, voiture
from . import mes_lieux  # noqa: F401 — les lieux gardés (Garder, Mes lieux)
from . import cles  # noqa: F401 — les clés des services (Réglages d'Igor)
from . import essai_cles, trace_carte  # noqa: F401 — écran des API (croquis 146), carte du trajet (croquis 147)
from . import themes  # noqa: F401 — les thèmes de carte (croquis 75)
from . import meteo_passee  # noqa: F401 — la météo d'une sortie de la montre (Igor Connect)
from . import prevision  # noqa: F401 — la prévision pour la montre (Igor Connect M2)
from . import meteo_complete, lieux_meteo  # noqa: F401 — la météo complète et la recherche de lieux (météo et widgets)
from . import sorties  # noqa: F401 — les Sorties par lieu et par sport (croquis 145 D)
from . import boucles  # noqa: F401 — créer un parcours (croquis 212)
from . import sport  # noqa: F401 — Igor Sport : pistes, sommets, logos des marques (croquis 148)
from . import sport_tuiles  # noqa: F401 — les tuiles d'Igor Sport fabriquées chaque nuit (croquis 156)
from . import le_long  # noqa: F401 — le long du trajet et l'état d'Overpass (croquis 157)
from . import alertes  # noqa: F401 — les alertes et les aires le long du trajet (croquis 247)
from . import relief  # noqa: F401 — le relief de la page Sport du mur (croquis 193)
from . import dessin  # noqa: F401 — le dessin d'un quartier pour la fenêtre du PC
