"""Une réponse composée d'Igor (contrat v1 des pièces, docs/pieces-igor.md), réduite à ce que le portable dessine.

Le site rend `{v, phrase, pieces, suite, question?}`. Le portable n'en montre pas chaque forme : le service ramène les
pièces qu'il a annoncées (`PIECES`, dans l'en-tête `X-Igor-Pieces`) à six blocs simples, les mêmes pour le volet et pour
la fenêtre des conversations :

    {"t":"tableau","titre","colonnes":[…],"lignes":[[…]]}
    {"t":"graphe","titre","genre":"line|area|bar|stacked|pie","unite","reperes":[…],"series":[{"nom","valeurs":[n|null]}]}
    {"t":"texte","titre","corps"}
    {"t":"lignes","titre","grand","sous","lignes":[{"nom","detail","etat","actif":bool|null,"jeton":"…"|""}]}
    {"t":"etapes","titre","etapes":[…]}
    {"t":"question","question","multiple":bool,"choix":[{"texte","detail"}]}

plus, sur un bloc et sous la réponse, des boutons `{"libelle","texte"}` (une phrase renvoyée à Igor, celle qui est
montrée au survol) ou `{"libelle","jeton","texte"}` (une action que le SITE a préparée et revérifie au toucher ; `texte` :
ce qu'elle fera, écrit par le site ; le libellé, lui, est du modèle).

Le site n'est pas cru sur parole : formes fermées, textes nettoyés (texte.py), listes et taille totale bornées. Ni
adresse, ni image, ni HTML, ni configuration de carte ne passent la prise ; une pièce d'un autre type est jetée.
"""
import datetime
import json
import math
import re

from .maison import une_ligne
from .texte import texte_net

PIECES = ("tableau", "graphique-valeurs", "texte", "question", "recette", "meteo", "agenda", "taches", "courses", "passages",
          "appareils", "commandes", "chronologie", "mosaique", "suivi")
ENTETE = ",".join(PIECES)
JETON = re.compile(r"\A[A-Za-z0-9_-]{22}\Z")
BLOCS_MAX = 6
SUITE_MAX = 4
COLONNES_MAX, LIGNES_MAX = 8, 50
POINTS_MAX, SERIES_MAX = 200, 6
RANGS_MAX = 24
ETAPES_MAX = 30
CHOIX_MAX = 6
CORPS_MAX = 1500
TAILLE_MAX = 24 * 1024          # une composition entière, telle qu'elle passe la prise
GRAPHES = ("line", "area", "bar", "stacked", "pie")
JOURS = ("Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam.", "Dim.")
MODES = {"bus": "Bus", "train": "Train", "metro": "Métro", "tram": "Tram", "rer": "RER"}
ETATS = {"on": ("Allumé", True), "off": ("Éteint", False), "open": ("Ouvert", True), "closed": ("Fermé", False), "playing": ("En lecture", True),
         "paused": ("En pause", False), "idle": ("Éteint", False), "standby": ("Éteint", False), "locked": ("Verrouillé", False), "unlocked": ("Déverrouillé", True),
         "heat": ("Chauffage", True), "cool": ("Rafraîchit", True), "auto": ("Automatique", True), "unavailable": ("Hors ligne", None), "unknown": ("–", None)}
MACHINES = {"allume": ("En marche", True), "eteint": ("Éteinte", False), "muet": ("Sans réponse", None), "inconnu": ("–", None)}


def nombre(v, mini: float = -1e15, maxi: float = 1e15):
    """Un nombre fini dans les bornes, ou None."""
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) and mini <= v <= maxi and math.isfinite(v) else None


def objet(v) -> dict:
    return v if isinstance(v, dict) else {}


def _liste(v, maxi: int) -> list:
    return v[:maxi] if isinstance(v, list) else []


def _objets(v, maxi: int) -> list:
    return [x for x in _liste(v, maxi) if isinstance(x, dict)]


def _chiffre(v) -> str:
    """Un nombre comme on l'écrit : « 1 234,5 »."""
    n = nombre(v)
    if n is None:
        return ""
    t = f"{round(n, 2):,.2f}".rstrip("0").rstrip(".")
    return t.replace(",", " ").replace(".", ",")


def _case(v) -> str:
    return une_ligne(v, 200) if isinstance(v, str) else _chiffre(v)


def _jeton(v) -> str:
    return v if isinstance(v, str) and JETON.match(v) else ""


def _rang(nom, detail="", etat="", actif=None, jeton="") -> dict:
    return {"nom": une_ligne(nom, 120), "detail": une_ligne(detail, 160), "etat": une_ligne(etat, 60), "actif": actif, "jeton": _jeton(jeton)}


def _lignes(titre, lignes, grand="", sous="") -> dict | None:
    lignes = [x for x in lignes if x["nom"]][:RANGS_MAX]
    return {"t": "lignes", "titre": une_ligne(titre, 60), "grand": une_ligne(grand, 20), "sous": une_ligne(sous, 120), "lignes": lignes} if lignes or grand else None


def ciel(code) -> str:
    """Le temps qu'il fait, d'après le code de la météo (WMO)."""
    c = nombre(code, 0, 99)
    if c is None:
        return ""
    for borne, mot in ((0, "Ciel dégagé"), (2, "Peu nuageux"), (3, "Couvert"), (48, "Brouillard"), (57, "Bruine"), (67, "Pluie"), (77, "Neige"), (82, "Averses"), (86, "Averses de neige"), (99, "Orage")):
        if c <= borne:
            return mot
    return ""


def _degres(v) -> str:
    n = nombre(v, -90, 70)
    return "" if n is None else f"{round(n)}°"


def _tableau(p, ref, _d):
    colonnes = [_case(c) for c in _liste(ref.get("colonnes"), COLONNES_MAX)]
    lignes = [[_case(c) for c in ligne[:len(colonnes)]] + [""] * (len(colonnes) - len(ligne)) for ligne in _liste(ref.get("lignes"), LIGNES_MAX) if isinstance(ligne, list)]
    return {"t": "tableau", "titre": une_ligne(ref.get("titre"), 120), "colonnes": colonnes, "lignes": lignes} if colonnes and lignes else None


def _graphe(p, ref, _d):
    reperes = [_case(x) for x in _liste(ref.get("labels"), POINTS_MAX)]
    series = [{"nom": une_ligne(s.get("name"), 40), "valeurs": [nombre(v) for v in _liste(s.get("data"), len(reperes))]} for s in _objets(ref.get("series"), SERIES_MAX)]
    series = [s for s in series if any(v is not None for v in s["valeurs"])]
    genre = ref.get("type") if ref.get("type") in GRAPHES else "bar"
    return {"t": "graphe", "titre": une_ligne(ref.get("title"), 80), "genre": genre, "unite": une_ligne(ref.get("unit"), 12), "reperes": reperes, "series": series} if reperes and series else None


def _texte(p, ref, _d):
    corps = texte_net(ref.get("corps"), CORPS_MAX).strip()
    return {"t": "texte", "titre": une_ligne(ref.get("titre"), 120), "corps": corps} if corps else None


def _question(p, ref, _d):
    choix = [{"texte": une_ligne(c.get("texte"), 60), "detail": une_ligne(c.get("detail"), 80)} for c in _objets(ref.get("choix"), CHOIX_MAX)]
    choix = [c for c in choix if c["texte"]]
    question = une_ligne(ref.get("question"), 200)
    return {"t": "question", "question": question, "multiple": ref.get("multiple") is True, "choix": choix} if question and len(choix) >= 2 else None


def _recette(p, ref, _d):
    etapes = [e for e in (une_ligne(x, 300) for x in _liste(ref.get("etapes"), ETAPES_MAX)) if e]
    return {"t": "etapes", "titre": une_ligne(ref.get("titre"), 60) or "Étapes", "etapes": etapes} if etapes else None


def _meteo(p, _ref, d):
    m = objet(d.get("meteo"))
    la, rangs = objet(m.get("maintenant")), []
    for j in _objets(m.get("jours"), 5):
        try:
            jour = datetime.date.fromisoformat(j.get("date") if isinstance(j.get("date"), str) else "")
        except ValueError:
            continue
        rangs.append(_rang(f"{JOURS[jour.weekday()]} {jour.day}", ciel(j.get("code")), " / ".join(x for x in (_degres(j.get("min")), _degres(j.get("max"))) if x)))
    if not rangs and not la:
        return None
    ressentie = _degres(la.get("ressentie"))
    return _lignes(p.get("titre") or "Météo", rangs, _degres(la.get("temp")), " · ".join(x for x in (ciel(la.get("code")), ressentie and "ressentie " + ressentie) if x))


def _agenda(p, _ref, d):
    rangs = [_rang(e.get("titre"), e.get("lieu"), "Journée" if e.get("journee") is True else "–".join(x for x in (une_ligne(e.get("debut"), 5), une_ligne(e.get("fin"), 5)) if x), e.get("enCours") is True or None)
             for e in _objets(d.get("evenements"), RANGS_MAX)]
    return _lignes(p.get("titre") or "Agenda", rangs) or _vide(p.get("titre") or "Agenda", "Aucun rendez-vous")


def _taches(p, _ref, d):
    rangs = [_rang(e.get("texte"), "", "Fait" if e.get("coche") is True else "") for e in _objets(d.get("elements"), 60)]
    nom = d.get("nom") or p.get("titre") or "Liste"
    return _lignes(nom, sorted(rangs, key=lambda r: r["etat"] != "")) or _vide(nom, "Liste vide")


def _passages(p, _ref, d):
    rangs = []
    for x in _objets(d.get("departs"), RANGS_MAX):
        minutes, retard = nombre(x.get("min"), 0, 1440), nombre(x.get("retard"), 1, 600)
        mode = MODES.get(x.get("mode") if isinstance(x.get("mode"), str) else "", "")
        rangs.append(_rang(" ".join(m for m in (mode, une_ligne(x.get("ligne"), 20)) if m), x.get("direction"),
                           "" if minutes is None else ("À l'approche" if minutes < 1 else f"{round(minutes)} min") + (f" (+{round(retard)})" if retard else "")))
    return _lignes(objet(d.get("arret")).get("nom") or p.get("titre") or "Passages", rangs)


def _appareils(p, _ref, d):
    rangs = []
    for a in _objets(d.get("appareils"), RANGS_MAX):
        brut = a.get("etat") if isinstance(a.get("etat"), str) else ""
        mot, actif = ETATS.get(brut, (brut, None))
        rangs.append(_rang(a.get("nom"), "", mot, actif, "" if brut == "unavailable" else a.get("jeton")))
    return _lignes(p.get("titre") or "Appareils", rangs)


def _commandes(p, _ref, d):
    rangs = [_rang(x.get("nom"), "", ETATS.get(x.get("apres") if isinstance(x.get("apres"), str) else "", ("Fait", None))[0] if x.get("ok") is True else "Échec") for x in _objets(d.get("lignes"), RANGS_MAX)]
    return _lignes(p.get("titre") or "Commandes", rangs)


def _chronologie(p, _ref, d):
    rangs = []
    for e in _objets(d.get("evenements"), RANGS_MAX):
        a = nombre(e.get("a"), 0, 1e13)
        quand = datetime.datetime.fromtimestamp(a / 1000) if a is not None else None
        rangs.append(_rang(e.get("titre"), e.get("detail"), f"{JOURS[quand.weekday()]} {quand.day}, {quand:%H:%M}" if quand else ""))
    return _lignes(p.get("titre") or "Chronologie", rangs)


def _mosaique(p, _ref, d):
    rangs = []
    for t in _objets(d.get("tuiles"), RANGS_MAX):
        mot, actif = MACHINES.get(t.get("etat") if isinstance(t.get("etat"), str) else "", ("–", None))
        mesure = objet(t.get("mesure"))
        part = nombre(mesure.get("valeur"), 0, 1)
        rangs.append(_rang(t.get("nom"), "" if part is None else f"{une_ligne(mesure.get('libelle'), 40)} {round(100 * part)} %", mot, actif))
    return _lignes(p.get("titre") or "Machines", rangs)


def _suivi(p, _ref, d):
    return _lignes(p.get("titre") or "Suivi", [_rang(x.get("libelle"), "", x.get("valeur")) for x in _objets(d.get("lignes"), RANGS_MAX)])


def _vide(titre, mot) -> dict:
    return {"t": "lignes", "titre": une_ligne(titre, 60), "grand": "", "sous": mot, "lignes": []}


REDUIRE = {"tableau": _tableau, "graphique-valeurs": _graphe, "texte": _texte, "question": _question, "recette": _recette, "meteo": _meteo, "agenda": _agenda,
           "taches": _taches, "courses": _taches, "passages": _passages, "appareils": _appareils, "commandes": _commandes, "chronologie": _chronologie,
           "mosaique": _mosaique, "suivi": _suivi}


def boutons(brut) -> list:
    """Les boutons connus : une phrase à renvoyer (✦) ou une action préparée par le site (⚡). « local » et « ouvrir »
    (la carte, un onglet du mur) n'existent pas ici."""
    propres = []
    for b in _objets(brut, SUITE_MAX):
        libelle = une_ligne(b.get("libelle"), 40)
        if libelle and b.get("genre") == "demande" and une_ligne(b.get("texte"), 200):
            propres.append({"libelle": libelle, "texte": une_ligne(b["texte"], 200)})
        elif libelle and b.get("genre") == "action" and _jeton(b.get("jeton")):
            propres.append({"libelle": libelle, "jeton": b["jeton"], "texte": une_ligne(b.get("texte"), 200)})
    return propres


def composition_propre(brute, texte: str = "") -> dict | None:
    """`{"blocs":[…],"suite":[…]}`, ou None s'il n'y a rien à dessiner. `texte` : la réponse écrite ; un graphe ou une
    question que le site a tirés d'elle (```chart, ```sondage) n'est pas montré deux fois : le texte le dessine déjà."""
    if not isinstance(brute, dict) or brute.get("v") != 1:
        return None
    texte = texte if isinstance(texte, str) else ""
    deja = {"graphique-valeurs"} if "```chart" in texte else set()
    if "```sondage" in texte:
        deja.add("question")
    blocs, suite, taille = [], boutons(brute.get("suite")), 0
    for p in _objets(brute.get("pieces"), BLOCS_MAX):
        genre = p.get("type") if isinstance(p.get("type"), str) else ""
        reduire = REDUIRE.get(genre)
        bloc = reduire(p, objet(p.get("ref")), objet(p.get("donnees"))) if reduire and genre not in deja else None
        if bloc is None:
            continue
        bloc["boutons"] = boutons(p.get("boutons"))
        poids = len(json.dumps(bloc, ensure_ascii=False).encode("utf-8", "replace"))
        if taille + poids > TAILLE_MAX:
            break
        taille += poids
        blocs.append(bloc)
    return {"blocs": blocs, "suite": suite} if blocs or suite else None
