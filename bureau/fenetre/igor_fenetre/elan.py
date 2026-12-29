"""L'élan des fenêtres d'Igor : au pavé tactile, une page continue de défiler quand les doigts se lèvent, puis ralentit.

Sous Wayland, le système ne le fait pas, et le moteur web attend qu'on le lui donne. Le calcul (`Elan`) s'essaie seul ;
`Lancee` le branche sur une fenêtre de Qt : elle retient le « doigts levés », prolonge le mouvement de moins en moins
fort, puis le rend. Les mouvements ajoutés portent la touche « Meta » : une carte ou une maquette, où deux doigts
zooment, les reconnaît (`metaKey`) et les ignore. La molette d'une souris n'est pas concernée.
"""
import math
from collections import deque

FENETRE_S = 0.09        # on mesure la vitesse sur les derniers centièmes
REPOS_S = 0.06          # doigts immobiles avant d'être levés : aucun élan
SEUIL, MAXIMUM, FIN = 150.0, 6000.0, 25.0       # pixels par seconde
AMORTI_S = 0.32
IMAGE_MS = 8


class Elan:
    def __init__(self):
        self._pas = deque()
        self.vitesse = (0.0, 0.0)
        self._reste = [0.0, 0.0]

    def debut(self) -> None:
        self._pas.clear()
        self.vitesse = (0.0, 0.0)

    def ajouter(self, x: float, y: float, t: float) -> None:
        self._pas.append((t, x, y))
        while self._pas and t - self._pas[0][0] > FENETRE_S:
            self._pas.popleft()

    def lacher(self, t: float) -> bool:
        """Les doigts se lèvent : y a-t-il un élan ?"""
        pas, self._pas = list(self._pas), deque()
        self._reste = [0.0, 0.0]
        self.vitesse = (0.0, 0.0)
        if len(pas) < 2 or t - pas[-1][0] > REPOS_S:
            return False
        duree = max(0.008, pas[-1][0] - pas[0][0])
        v = [sum(p[i] for p in pas[1:]) / duree for i in (1, 2)]
        force = math.hypot(*v)
        if force < SEUIL:
            return False
        k = min(1.0, MAXIMUM / force)
        self.vitesse = (v[0] * k, v[1] * k)
        return True

    def avancer(self, dt: float):
        """Le déplacement entier de cette image, ou None : l'élan est fini."""
        if math.hypot(*self.vitesse) < FIN:
            return None
        perte = math.exp(-dt / AMORTI_S)
        sortie = []
        for i in (0, 1):
            self._reste[i] += self.vitesse[i] * AMORTI_S * (1 - perte)
            entier = int(self._reste[i])
            self._reste[i] -= entier
            sortie.append(entier)
        self.vitesse = (self.vitesse[0] * perte, self.vitesse[1] * perte)
        return tuple(sortie)


def poser(fenetre) -> None:
    """Branche l'élan sur une fenêtre déjà montrée (son objet Qt, `windowHandle()`, n'existe qu'alors)."""
    import time

    from PySide6.QtCore import QCoreApplication, QEvent, QObject, QPoint, Qt, QTimer
    from PySide6.QtGui import QWheelEvent

    phases = Qt.ScrollPhase
    ARRETS = (QEvent.Type.MouseButtonPress, QEvent.Type.KeyPress, QEvent.Type.Leave, QEvent.Type.FocusOut)

    class Lancee(QObject):
        def __init__(self, cible):
            super().__init__(fenetre)
            self.cible, self.elan, self.dernier, self.a, self.a_moi = cible, Elan(), None, 0.0, False
            self.minuterie = QTimer(self)
            self.minuterie.setInterval(IMAGE_MS)
            self.minuterie.setTimerType(Qt.TimerType.PreciseTimer)
            self.minuterie.timeout.connect(self.image)

        def envoyer(self, phase, delta):
            position, globale, boutons, touches, inverse, source, appareil = self.dernier
            e = QWheelEvent(position, globale, delta, delta * 2, boutons, touches | (Qt.KeyboardModifier.NoModifier if phase == phases.ScrollEnd else Qt.KeyboardModifier.MetaModifier),
                            phase, inverse, source, appareil)
            self.a_moi = True
            try:
                QCoreApplication.sendEvent(self.cible, e)
            finally:
                self.a_moi = False

        def finir(self):
            if self.minuterie.isActive():
                self.minuterie.stop()
                self.envoyer(phases.ScrollEnd, QPoint(0, 0))

        def image(self):
            maintenant = time.monotonic()
            pas = self.elan.avancer(min(0.05, maintenant - self.a))
            self.a = maintenant
            if pas is None:
                self.finir()
            elif pas != (0, 0):
                self.envoyer(phases.ScrollUpdate, QPoint(*pas))

        def eventFilter(self, objet, e):
            genre = e.type()
            if genre != QEvent.Type.Wheel:
                if genre in ARRETS:
                    self.finir()
                return False
            if self.a_moi:
                return False
            t, phase = time.monotonic(), e.phase()
            if phase == phases.ScrollEnd:
                if self.minuterie.isActive():
                    return True             # Qt annonce souvent deux fois les doigts levés : la seconde ne coupe pas l'élan
                if not e.modifiers() and self.dernier is not None and self.elan.lacher(t):
                    self.a = t
                    self.minuterie.start()
                    return True             # le moteur ne sait pas encore que les doigts sont levés
                return False
            self.finir()
            if phase in (phases.ScrollBegin, phases.ScrollUpdate):
                if phase == phases.ScrollBegin:
                    self.elan.debut()
                self.dernier = (e.position(), e.globalPosition(), e.buttons(), e.modifiers(), e.inverted(), e.source(), e.pointingDevice())
                self.elan.ajouter(e.pixelDelta().x(), e.pixelDelta().y(), t)
            return False

    cible = fenetre.windowHandle()
    if cible is not None and getattr(fenetre, "_lancee", None) is None:
        fenetre._lancee = Lancee(cible)
        cible.installEventFilter(fenetre._lancee)
