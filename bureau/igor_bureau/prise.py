"""La prise locale : un socket Unix du seul utilisateur (600, dans `$XDG_RUNTIME_DIR/igor/`, dossier en 700).

Protocole : le client envoie UNE ligne JSON (`{"commande": "..."}`), le service répond par des lignes JSON ; la
dernière porte toujours `ok` (vrai ou faux, avec `erreur`), puis la connexion se ferme. Aucun port n'est ouvert.

    {"commande":"etat"}                                   -> {"ok":true,"etat":{…le fichier d'état…}}
    {"commande":"parler","texte":"…"[,"voix":true]}                     -> {"texte":"morceau"}… puis {"ok":true,"reponse":"…"[,"interrompu":true]}
    {"commande":"telephone"}                              -> {"ok":true,"telephone":{…l'état, et la position (rendue, jamais gardée par le service)…}}
    {"commande":"telephone","position":true}              -> {"ok":true,"position":{"etat":"fraiche|ancienne|hors_ligne","position":{…}|null}}
    {"commande":"sonner"}                                 -> {"ok":true,"etat":"sonne|injoignable"}
    {"commande":"silence"}                                -> {"ok":true}
    {"commande":"attente","active":true|false}            -> {"ok":true,"attente":bool}
    {"commande":"concentration"}                          -> {"ok":true,"concentration":{"active":bool,"jusqua":ms|null}}
    {"commande":"concentration","active":true,"duree":60} -> idem (`duree` : 60 ou 120, absente : jusqu'à l'arrêt, 12 h au plus)
    {"commande":"concentration","active":false}           -> idem
    {"commande":"piece"}                                  -> {"ok":true,"piece":"…"|null,"tuiles":[Tuile]}      (6 au plus)
    {"commande":"maison","q":"…"}                         -> {"ok":true,"resultats":[Tuile]}                    (8 au plus ; q : 1 à 60 caractères)
    {"commande":"maison_action","id":"…","action":"basculer"}            -> {"ok":true,"tuile":Tuile|null}
    {"commande":"maison_action","id":"…","action":"regler","valeur":40}  -> idem (0 à 100 ; lampes et volets)
    {"commande":"voix"}                                   -> {"ok":true,"texte":"…"}   le service lit le seul fichier voix.wav de ce
                                                             dossier, l'envoie au site et le supprime toujours ("" : rien compris)
    {"commande":"voix","annuler":true}                    -> {"ok":true,"texte":""}    le fichier est supprimé, rien ne part
    {"commande":"dire","texte":"…"}                       -> {"debut":true} quand le son part, puis {"ok":true,"issue":"dit|coupe|rien"} quand il s'est tu
    {"commande":"parler_arreter"}                         -> {"ok":true} (ou introuvable : aucune question en cours)
    {"commande":"taire"}                                  -> {"ok":true}
    {"commande":"session"}                                -> {"ok":true,"presence":"actif|verrouille|veille"|null}   relu à l'instant
    {"commande":"fils","q":"…"}                           -> {"ok":true,"fils":[Résumé]}   (50 au plus ; q absent : les plus récents)
    {"commande":"fil","id":"<uuid>"}                      -> {"ok":true,"fil":{"id","titre","code":bool,"enCours":bool,"partiel","avant":n,
                                                             "messages":[{"moi":bool,"texte","a":ms|null,"etapes":[{"outil","resume"}]}]}}   (30 derniers)
    {"commande":"fil_nouveau"}                            -> {"ok":true,"id":"<uuid>"}
    {"commande":"fil_message","id":"<uuid>","texte":"…"}  -> {"texte":"morceau"} | {"etape":{"outil","resume"}} | {"etat":"…"} | {"titre":"…"} …
                                                             puis {"ok":true,"reponse":"…","interrompu":bool,"composition"?:Composition}
                                                             ou {"ok":false,"erreur":"igor_a_refuse","message":"…"} (ce qu'Igor dit lui-même)
    {"commande":"fil_arreter","id":"<uuid>"}              -> {"ok":true}
    {"commande":"piece_agir","jeton":"…"}                 -> {"ok":true,"message":"…"} : un bouton d'une réponse composée (blocs.py), que le site
                                                             a préparé pour ce PC et revérifie ; `expire`, ou `a_confirmer` (jamais confirmé d'ici)
    {"commande":"conversation"}                           -> {"ok":true,"messages":[{"moi":bool,"texte","a":ms|null,"ou":"mur|maison"|null,"coupe":bool}]}
                                                             la conversation générale, 30 derniers (echanges.py ; PC administrateur, écran ouvert)
    {"commande":"heure","quoi":"agenda|rappels|meteo"}  -> le panneau de l'heure, en lecture (journee.py ; PC administrateur, écran ouvert)
    {"commande":"igor_maj","quoi":"etat|installer"}     -> la version du serveur d'Igor, et sa mise à jour (coeur_maj.py ; PC administrateur, écran
                                                             ouvert) : « installer » attend la réponse à la question que le service pose lui-même

La fenêtre « Maison » (igor-fenetre, PC administrateur ; écran verrouillé : `verrouille` pour toutes) :
    {"commande":"maison_vue"}                             -> {"ok":true,"fraiche":bool,"a":ms|null,"vue":Vue|null}   (pas fraîche : la dernière
                                                             vue, gardée en mémoire seulement ; `hors_tunnel` dit la pause du coupe-circuit)
    {"commande":"maison_plan"}                            -> {"ok":true,"fraiche":bool,"plan":Plan|null,"rev":"…"|null,"modifiable":bool}
    {"commande":"maison_action","id","action","quoi"?,"valeur"?,"confirme"?} -> {"ok":true,"tuile":Tuile|null}
                                                             (quoi : niveau 0 à 100, blanc en kelvins, couleur 0 à 6)
    {"commande":"maison_ambiance","id":"…","confirme"?}   -> {"ok":true}
    {"commande":"maison_eteindre"}                        -> {"ok":true,"eteintes":n}
    {"commande":"maison_alarme","action":"armer","mode":"…","confirme"?}  -> {"ok":true,"alarme":Alarme|null}
    {"commande":"maison_alarme","action":"desarmer","code":"…"}           -> {"ok":true} ; `code_faux` (avec `reste`), `bloque`
                                                             (4 à 12 chiffres ; jamais gardé, jamais journalisé)
    {"commande":"maison_appareils"}                       -> {"ok":true,"appareils":[{"id","nom","type"}]}
    {"commande":"maison_placer","rev":"…","emplacements":{id:{x,y,z}|null},"meubles":[{"m","b","boite":[x0,y0,x1,y1]}]} -> {"ok":true,"rev":"…"|null}
    {"commande":"maison_securite"}                        -> {"ok":true,"securite":{"alarme","depuis","camera","detecteurs","journal"}}   (salon.py)
    {"commande":"maison_camera"}                          -> {"ok":true,"type":"image/jpeg|png","image":"<base 64>"} ; `masquee`, `aucune_camera`
    {"commande":"maison_camera_regler","position":"…"} ou {…,"masquee":bool,"confirme"?} -> {"ok":true}
    {"commande":"maison_photo"}                           -> {"ok":true} ; `photo_impossible`   (le service lit l'image et la pose, photos.py)
    {"commande":"maison_musique","lecteur"?}              -> {"ok":true,"musique":{"etat","lecteurs"}} ; `non_regle`
    {"commande":"maison_musique_image","image":"…"} ou {…,"lecteur","v"} -> comme maison_camera
    {"commande":"maison_musique_liste","type":"playlist|album|radio"}    -> {"ok":true,"elements":[…]}
    {"commande":"maison_musique_liste","q":"…"}           -> {"ok":true,"trouve":{"titres","albums","artistes","playlists","radios"}}
    {"commande":"maison_musique_agir","geste","lecteur",…} -> {"ok":true}   (geste_musique : lecture, volume, jouer, joindre, favori…)
    {"commande":"maison_son"}                             -> {"ok":true,"son":{"muet","tele","igor","bluetooth"}}
    {"commande":"maison_son_agir","geste","…"}            -> idem   (geste_son : volume de la télé ou d'Igor, muet, Bluetooth)
    {"commande":"musique"}                                -> {"ok":true,"musique":{"enceintes","joue","proposer","suite","arret","paroles","ancien"},"son_ici":bool}
    {"commande":"musique_etat|musique_file","lecteur"}    -> aléatoire et répétition ; la file (pages/musique.py, en tête : les autres commandes de la musique)
    {"commande":"musique_image","image"} ou {…,"lecteur","v"} -> comme maison_camera
    {"commande":"musique_agir","geste","lecteur",…}       -> {"ok":true}   (geste_musique)
    {"commande":"musique_deplacer","vers":"pc|voiture|telephone|maison|media_player.…"[,"de","lecture"]} -> {"ok":true[,"encours":true]} ; `absente`, `vide`, `remplace`, `encours`
    {"commande":"musique_touche","geste":"basculer|suivant|precedent"} -> {"ok":true} ; `sans_musique` (les touches du clavier, admise écran verrouillé)
    {"commande":"ouvrir_page","vers":"<page>"}            -> {"ok":true}   (l'autre fenêtre : une page d'ici, « maison » depuis les pages ;
                                                             le service ne lance rien, la surcouche ouvre)
Vue, Alarme : maison.py (`vue_propre`) ; Plan : plan.py (`plan_propre`, la forme de site/mur/plan.ts).
`a_confirmer` porte `question` et `confirme` (le jeton du site, à renvoyer dans le second appel).

La fenêtre « Igor » (igor-fenetre pages, PC administrateur) a sa propre prise, `pages/prise`. Chaque requête y porte
`page` (posé par l'hôte de la fenêtre d'après le document affiché, jamais par la page) : une commande n'est admise que
pour la page qui la possède (`igor_bureau/pages/__init__.py`, table PAGES ; un module par page y décrit ses commandes
et leurs réponses). Écran verrouillé : `verrouille` ; PC borné : `pas_le_droit`. Seule `fil_message` répond au fil de l'eau.
`fil_supprimer` et `memoire_effacer_confirmer` ne prennent aucun accord de la prise : le service pose lui-même la
question, dans sa fenêtre native (question.py) ; `annule`, `occupe`, ou `sans_confirmation` s'il n'a pas ce programme.

Composition : {"blocs":[Bloc],"suite":[Bouton]} (blocs.py) ; « parler », « fil_message » et les messages d'un « fil » peuvent en porter une.
Résumé : {"id","titre","maj":ms|null,"enCours":bool,"extrait","epingle":bool,"code":bool,"messages":n}, et rien d'autre (fils.py).
Les fils sont ceux du téléphone du même propriétaire (mêmes routes du site). Le PC n'y envoie que du texte et n'exécute
jamais rien de ce qu'un fil contient.

Tuile : {"id","type":"lampe|volet|prise|son|thermo","nom","piece"|null,"actif":bool,"valeur":nombre|null,"texte","commandable":bool},
et rien d'autre (maison.py).

Erreurs : `{"ok":false,"erreur":code}`, code parmi commande_inconnue, requete_invalide, aucun_telephone, hors_ligne,
refuse, pas_le_droit, trop_de_demandes, igor_indisponible, occupe, aucun_enregistrement, son_illisible, voix_refusee, introuvable, igor_a_refuse, erreur,
a_confirmer, conflit, code_faux, bloque, verrouille, annule, expire, sans_confirmation.
"""
import json
import os
import socket
import stat
import struct
import threading
import time

from .config import preparer_dossier

LIGNE_MAX = 16 * 1024
LIGNE_HOMELAB_MAX = 192 * 1024       # la prise de la fenêtre « Homelab » seulement : une question à Igor peut porter trois sorties du terminal (terminal.py)
CLIENTS_MAX = 12
DELAI_LECTURE_S = 5


class Prise:
    def __init__(self, chemin: str, commander, log=None, ligne_max: int = LIGNE_MAX):
        self.chemin = chemin
        self._commander = commander
        self._ligne_max = ligne_max
        self._log = log or (lambda ligne: None)
        self._serveur = None
        self._ferme = False
        self._places = threading.BoundedSemaphore(CLIENTS_MAX)

    def ouvrir(self) -> None:
        preparer_dossier(os.path.dirname(self.chemin))
        try:
            st = os.lstat(self.chemin)
            if not stat.S_ISSOCK(st.st_mode):
                raise OSError(f"{self.chemin} existe et n'est pas une prise")
            os.unlink(self.chemin)      # la prise d'un service précédent
        except FileNotFoundError:
            pass
        ancien = os.umask(0o177)       # la prise naît en 600 : jamais ouverte aux autres, même un instant
        try:
            s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            s.bind(self.chemin)
        finally:
            os.umask(ancien)
        os.chmod(self.chemin, 0o600)
        s.listen(CLIENTS_MAX)
        self._serveur = s
        threading.Thread(target=self._accepter, daemon=True, name="igor-prise").start()

    def _accepter(self) -> None:
        while not self._ferme:
            try:
                c, _ = self._serveur.accept()
            except OSError:
                if self._ferme:
                    return
                time.sleep(0.2)         # plus un descripteur de libre, un client déjà reparti : la prise, elle, reste
                continue
            if not self._places.acquire(blocking=False):
                self._repondre(c, {"ok": False, "erreur": "occupe"})
                c.close()
                continue
            try:
                threading.Thread(target=self._servir, args=(c,), daemon=True).start()
            except RuntimeError:        # plus de fil disponible : ce client-là s'en va, la prise reste
                self._places.release()
                c.close()

    @staticmethod
    def _meme_utilisateur(c: socket.socket) -> bool:
        """Ceinture et bretelles : en plus des droits 600, le client doit être le même utilisateur."""
        try:
            _, uid, _ = struct.unpack("3i", c.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, struct.calcsize("3i")))
        except (OSError, AttributeError, struct.error):
            return False
        return uid == os.getuid()

    @staticmethod
    def _repondre(c: socket.socket, objet: dict) -> bool:
        try:
            c.sendall((json.dumps(objet, ensure_ascii=False, separators=(",", ":")) + "\n").encode())
            return True
        except OSError:
            return False

    def _servir(self, c: socket.socket) -> None:
        try:
            if not self._meme_utilisateur(c):
                return
            c.settimeout(DELAI_LECTURE_S)
            lecture = c.makefile("rb")
            brut = lecture.readline(self._ligne_max + 1)
            if len(brut) > self._ligne_max:
                # Trop long : le reste de la ligne est lu et jeté (borné), pour que le client reçoive le refus.
                reste, lu = brut, len(brut)
                while reste and not reste.endswith(b"\n") and lu < 1024 * 1024:
                    reste = lecture.readline(self._ligne_max)
                    lu += len(reste)
            c.settimeout(None)
            if not brut.strip():
                if brut:
                    self._repondre(c, {"ok": False, "erreur": "requete_invalide"})
                return
            requete = None
            if len(brut) <= self._ligne_max and brut.endswith(b"\n"):
                try:
                    requete = json.loads(brut.decode("utf-8"))
                except ValueError:
                    requete = None
            if not isinstance(requete, dict):
                self._repondre(c, {"ok": False, "erreur": "requete_invalide"})
                return
            self._repondre(c, self._commander(requete, lambda objet: self._repondre(c, objet)))
        except OSError:
            pass
        except Exception as e:  # noqa: BLE001 - un client ne fait jamais tomber la prise
            self._log(f"prise : erreur inattendue ({type(e).__name__})")
        finally:
            self._places.release()
            # Fermeture franche : le client doit voir la fin, même si un objet garde encore la connexion en mémoire.
            try:
                c.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
            try:
                c.close()
            except OSError:
                pass

    def fermer(self) -> None:
        self._ferme = True
        if self._serveur:
            try:
                self._serveur.shutdown(socket.SHUT_RDWR)        # réveille `accept`
            except OSError:
                pass
            try:
                self._serveur.close()
            except OSError:
                pass
        try:
            if stat.S_ISSOCK(os.lstat(self.chemin).st_mode):
                os.unlink(self.chemin)
        except OSError:
            pass
