"""L'hôte de la fenêtre « Homelab » (`igor-fenetre homelab [--terminal]`) : une seule page, et de vrais terminaux.

Le moteur, le barrage, le tri par document, la mise au noir écran verrouillé : ceux de la fenêtre des pages
(hote_pages.py). Sa cloison à elle reçoit DEUX prises, et rien d'autre de neuf :
  - $XDG_RUNTIME_DIR/igor/homelab/ : la prise que le service d'Igor lui réserve (les commandes de la page « homelab », et
    ouvrir une autre fenêtre) ;
  - $XDG_RUNTIME_DIR/igor-poste/fenetre/ : celle d'igor-poste, qui vérifie que c'est bien cette fenêtre qui appelle.
Les deux services ne se parlent pas, et rien ici ne passe de l'un à l'autre : seule la page porte à Igor la sortie qu'on lui
joint d'un clic. Le terminal est un composant de Qt, au-dessus de la page (terminal_natif.py).
"""
import os
import sys
import threading
import time

from PySide6.QtCore import QEvent, Qt, Signal, Slot
from PySide6.QtGui import QGuiApplication
from PySide6.QtWidgets import QApplication

from . import elan, hote, terminal_natif
from .hote_pages import FenetrePages, PasserellePages
from .pont_poste import ABSENT, REFUS, PontPoste, Suivi, cadre_terminal, sens_propre, terminal_a_retrouver

EN_COURS_MAX = 10
INSTANCE, PRISE = "igor-fenetre-homelab", "homelab.sock"
SIMPLE, AU_TERMINAL = b"homelab\n", b"homelab t\n"
NON_ACTIF = '{"absent":"desactive"}'


class PasserelleHomelab(PasserellePages):
    """Le pont des pages, et en plus : `poste(n, json)` répond par `posteRepondu` (et `posteFlux`), `posteArreter(n)` raccroche ;
    `posteEtat` dit l'état des terminaux ; `placerTerminal`, `terminalFocus`, `terminalTaille` parlent du composant, et
    `terminalRaccourci` rend à la page une touche tapée dedans. Ni `attacher`, ni `suivre` : ils sont à l'hôte."""
    posteRepondu = Signal(int, str)
    posteFlux = Signal(int, str)
    posteEtat = Signal(str)
    terminalRaccourci = Signal(str)

    def __init__(self, fenetre, poste: PontPoste, *a):
        super().__init__(*a)
        self._fenetre, self._poste = fenetre, poste
        self._places_poste = threading.BoundedSemaphore(EN_COURS_MAX)
        self._relais_poste, self._relais_lignes = hote.Relais(), hote.Relais()
        self._relais_poste.fini.connect(self.posteRepondu, Qt.ConnectionType.QueuedConnection)
        self._relais_lignes.fini.connect(self.posteFlux, Qt.ConnectionType.QueuedConnection)

    @Slot(int, str)
    def poste(self, n, texte):
        if self._document() != FenetreHomelab.ACCUEIL:
            self.posteRepondu.emit(n, REFUS)
            return
        if not self._fenetre.a_un_terminal():
            self.posteRepondu.emit(n, ABSENT)
            return
        if not self._places_poste.acquire(blocking=False):
            self.posteRepondu.emit(n, '{"ok":false,"erreur":"occupe"}')
            return
        relais, lignes = self._relais_poste, self._relais_lignes

        def faire():
            reponse = REFUS
            try:
                reponse = self._poste.demander(n, texte, lambda ligne: lignes.fini.emit(n, ligne))
            except Exception:  # noqa: BLE001 - rien de la demande ne remonte
                pass
            finally:
                self._places_poste.release()
            relais.fini.emit(n, reponse)

        threading.Thread(target=faire, daemon=True).start()

    @Slot(int)
    def posteArreter(self, n):
        self._poste.arreter(n)

    @Slot(str)
    def placerTerminal(self, texte):
        self._fenetre.placer_terminal(cadre_terminal(texte))

    @Slot()
    def terminalFocus(self):
        self._fenetre.clavier_au_terminal()

    @Slot(str)
    def terminalTaille(self, texte):
        self._fenetre.taille_du_terminal(sens_propre(texte))

    @Slot()
    def pret(self):
        super().pret()
        self._fenetre.redire_l_etat()


class FenetreHomelab(FenetrePages):
    TITRE, FENETRE, ACCUEIL = "Homelab", "homelab", "homelab.html"
    _etat_lu = Signal(str)

    def __init__(self, dossier: str, prise: str, prise_poste: str, dossier_terminal: str = "", au_terminal: bool = False):
        self._prise_poste, self._terminal, self._au_terminal, self._poste = prise_poste, None, au_terminal, None
        self._retire_a = None           # quand la page a retiré le terminal
        super().__init__(dossier, prise)
        biblio = terminal_natif.charger(dossier_terminal)
        if biblio is None:
            print("igor-fenetre : le terminal n'est pas installé avec cette fenêtre", file=sys.stderr)
        else:
            self._terminal = terminal_natif.Terminal(biblio, dossier_terminal, self.vue, prise_poste, lambda: self._suivi.collage_sur())
            self._terminal.raccourci.connect(self._raccourci)
        self._suivi = Suivi(prise_poste, self._etat_lu.emit)
        self._etat_lu.connect(self._dire_l_etat, Qt.ConnectionType.QueuedConnection)
        self.page.loadStarted.connect(self._page_s_en_va)
        if au_terminal:
            self.gestes.noter()         # la fenêtre vient d'être demandée, d'un raccourci ou d'un clic
        self._reprendre()

    def _faire_passerelle(self) -> PasserelleHomelab:
        self._poste = PontPoste(self._prise_poste, self.gestes.age, self.gestes.numero, self._retenir_entree)
        return PasserelleHomelab(self, self._poste, self._pont, self._affiche, self._a_montrer, self._placer_carte, self)

    # ----- les gestes : ceux faits DANS la page -----
    def _geste_compte(self, e) -> bool:
        """Taper dans le terminal, ou y cliquer, n'autorise rien à la page."""
        t = self._terminal
        if t is None:
            return True
        if e.type() == QEvent.Type.KeyPress:
            return not t.a_le_clavier()
        points = e.points()
        return not (points and t.dessous(points[0].position().toPoint()))

    @Slot(str)
    def _raccourci(self, nom):
        self.gestes.noter()             # une vraie touche, et elle est pour la page
        self._emettre(self.passerelle.terminalRaccourci, nom)

    # ----- le terminal, à la place que la page lui laisse -----
    def a_un_terminal(self) -> bool:
        return self._terminal is not None

    def placer_terminal(self, cadre) -> None:
        if self._terminal is not None:
            avant = self._terminal.place()
            self._terminal.placer(cadre if self._affiche() == self.ACCUEIL else None)
            if avant and not self._terminal.place():
                self._retire_a = time.monotonic()

    def clavier_au_terminal(self) -> None:
        if self._terminal is not None and self._affiche() == self.ACCUEIL:
            self._terminal.prendre_le_clavier()

    def _retenir_entree(self, secondes: float) -> None:
        """D'un autre fil que celui de Qt : une seule valeur, posée d'un coup."""
        if self._terminal is not None:
            self._terminal.retenir_entree(secondes)

    def taille_du_terminal(self, sens) -> None:
        if self._terminal is not None and sens is not None:
            self._terminal.regler_taille(sens)

    # ----- l'état -----
    @Slot(str)
    def _dire_l_etat(self, texte):
        if not self._verrouillee:
            self._emettre(self.passerelle.posteEtat, texte)

    def redire_l_etat(self) -> None:
        if self._verrouillee:
            return
        if self._terminal is None:
            return self._emettre(self.passerelle.posteEtat, NON_ACTIF)
        if self._suivi.dernier is not None:
            self._emettre(self.passerelle.posteEtat, self._suivi.dernier)
        if self._suivi.dernier is None or self._suivi.dernier.startswith('{"absent"'):
            self._suivi.retenter()
            self._terminal.attache.retenter()

    def _emettre(self, signal, *valeurs) -> None:
        try:
            signal.emit(*valeurs)
        except RuntimeError:
            self._pont_detruit()

    # ----- la page change, l'écran se verrouille -----
    @Slot()
    def _page_s_en_va(self):
        self._poste.arreter()
        self.placer_terminal(None)

    def _reprendre(self) -> None:
        if self._terminal is not None:
            self._suivi.lancer()
            self._terminal.lancer()

    @Slot(object)
    def _appliquer_session(self, verrouillee):
        # Le service d'Igor se tait : ce n'est pas un écran verrouillé. igor-poste regarde aussi l'écran ; tant qu'il le dit
        # ouvert, les terminaux restent (la page dit elle-même ce qui manque d'Igor). Verrouillé, seul le service d'Igor rouvre.
        if verrouillee is None and not self._verrouillee:
            ouvert = self._suivi.ouvert()
            verrouillee = None if ouvert is None else not ouvert
        avant, montre = self._verrouillee, self._terminal is not None and terminal_a_retrouver(self._terminal.place(), self._retire_a, time.monotonic())
        super()._appliquer_session(verrouillee)
        if self._verrouillee == avant:
            return
        if not self._verrouillee:
            return self._reprendre()
        self._au_terminal = self._au_terminal or montre         # déverrouillé, on le retrouve
        self._poste.arreter()
        self._suivi.arreter()
        if self._terminal is not None:
            self._terminal.arreter()

    def _a_montrer(self):
        voulu, self._au_terminal = self._au_terminal, False
        return ("homelab", "terminal") if voulu and self._affiche() == self.ACCUEIL else None

    def montrer(self, au_terminal) -> None:
        if au_terminal is True:
            self.gestes.noter()
            if self._affiche() == self.ACCUEIL:
                self._emettre(self.passerelle.montrer, "homelab", "terminal")
            else:
                self._au_terminal = True        # écran verrouillé : dès que la page revient
        super().montrer(None, None)


def _prise_instance() -> str:
    return os.path.join(hote.dossier_instance(INSTANCE), PRISE)


def deja_ouverte(au_terminal: bool) -> bool:
    return hote.appeler(_prise_instance(), AU_TERMINAL if au_terminal else SIMPLE)


def lancer(au_terminal: bool, dossier: str, prise: str, prise_poste: str, dossier_terminal: str) -> int:
    hote.declarer_schema()
    QGuiApplication.setDesktopFileName("igor-homelab")      # l'identifiant de la fenêtre pour Hyprland
    app = QApplication([sys.argv[0]])                       # aucune option de la ligne de commande ne va à Qt
    app.setApplicationName("igor-homelab")
    fenetre = FenetreHomelab(dossier, prise, prise_poste, dossier_terminal, au_terminal)
    fenetre._instance = hote.ecouter(fenetre, INSTANCE, PRISE, lambda octets: fenetre.montrer(octets == AU_TERMINAL) if octets in (SIMPLE, AU_TERMINAL) else None)
    fenetre.show()
    fenetre.windowHandle().installEventFilter(fenetre.gestes)
    elan.poser(fenetre)
    return app.exec()
