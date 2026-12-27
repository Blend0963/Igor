"""Le clic droit de Fichiers : « Ouvrir dans une machine jetable », sur un seul fichier ordinaire et local.

La machine reçoit une COPIE, en lecture seule, sans réseau. Le chemin est un argument, jamais une ligne de commande."""
import subprocess

from gi.repository import GObject, Nautilus

COMMANDE = "@commande@"


class IgorJetable(GObject.GObject, Nautilus.MenuProvider):
    def get_file_items(self, *args):
        fichiers = args[-1]
        if len(fichiers) != 1 or fichiers[0].is_directory():
            return []
        lieu = fichiers[0].get_location()
        chemin = lieu.get_path() if lieu else None
        if not chemin:
            return []
        choix = Nautilus.MenuItem(name="IgorJetable::ouvrir", label="Ouvrir dans une machine jetable", tip="Une copie, dans une machine sans réseau où rien ne survit")
        choix.connect("activate", lambda _: subprocess.Popen([COMMANDE, "fichier", chemin], start_new_session=True, stdin=subprocess.DEVNULL))
        return [choix]
