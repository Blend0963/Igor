"""Le poste, assemblé : les onglets (un par machine, et « Local »), ce qu'ils montrent, et les commandes de la fenêtre Homelab.

    {"commande":"suivre"}                                  -> {"etat":Etat} à chaque changement, tant que la connexion dure
    {"commande":"ouvrir","nom":"serveur-1"}                -> {"ok":true}     ouvre l'onglet, ou y va ; rien n'y est tapé
    {"commande":"reconnecter"|"fermer","nom","confirme"?}  -> {"ok":true}     (fermer : `a_confirmer` si un programme tourne)
    {"commande":"machine_ecrire","machine":Machine,"ancien"?} -> {"ok":true,"nom"}   ajouter, ou modifier `ancien`
    {"commande":"machine_retirer","nom"}                   -> {"ok":true}     ferme la connexion ; rien n'est effacé sur la machine
    {"commande":"cle","nom"}                               -> {"ok":true,"genre","empreinte"}   la clé que la machine présente
    {"commande":"cle_accepter","nom"|"machine","empreinte"} -> {"ok":true}    … (ou celle de l'essai) acceptée, puis nouvelle connexion
    {"commande":"cle_installer","nom"}                     -> {"ok":true}     pose `ssh-copy-id …` dans « Local », sans l'envoyer
    {"commande":"cles_ici"}                                -> {"ok":true,"cles":[{nom,chemin,genre,agent}],"agent"}   (cles.py)
    {"commande":"essayer","nom"|"machine"}                 -> {"etape","etat","code"?,…}… puis {"ok":true,"reussi"}   (essai.py)
    {"commande":"web","nom","port"?}                       -> {"ok":true}     ouvre son interface web dans le navigateur
    {"commande":"attacher"} + un terminal (SCM_RIGHTS)     -> {"attache":true}, puis {"ok":true} quand il se détache
    {"commande":"diviser","nom":"serveur-2"|null}          -> {"ok":true}     à côté de l'onglet en vue ; null : un seul
    {"commande":"ensemble","actif":bool}                   -> {"ok":true}     écrire dans les deux
    {"commande":"ecrire","nom","texte","confirme"?}        -> {"ok":true}     pose la ligne à l'invite, sans l'envoyer
    {"commande":"editer"|"supprimer","nom","chemin"}       -> {"ok":true}     … la même chose, la ligne étant faite ici
    {"commande":"cd","nom","chemin"}                       -> {"ok":true}     … et envoyée : la seule ligne qui part sans Entrée
    {"commande":"fichiers","nom","chemin"?}                -> {"ok":true,"chemin","chez","entrees":[…],"tronque","gestes":[…]}
    {"commande":"apercu","nom","chemin"}                   -> {"ok":true,"texte"|null,"tronque"}
    {"commande":"recevoir","nom","chemin"}                 -> {"fait","total"}… puis {"ok":true,"nom","dossier"} ; fermer la connexion annule
    {"commande":"envoyer","nom","chemin"}                  -> idem ; le fichier se choisit dans une fenêtre du système, ouverte d'ici
    {"commande":"sortie","nom"}                            -> {"ok":true,"commande"|null,"texte","lignes","masquees","tronquee","confidentielle"}

Machine : {nom, titre, adresse, utilisateur, port, genre, "cle"?, "web"?:{port,https}, "igor"?} (annuaire.py)
Etat : {"machines":[Machine + "fixe"],"erreurs":["nixos"|"fichier"],"onglets":[Onglet],"actif","deux","ensemble","fenetre":bool,"verrouille":bool (l'écran)}
Onglet : {"nom","titre","genre","lien","motDePasse":bool,"cleAbsente":bool,"etat":"invite|occupe|inconnu","dossier"|null,
"derniere":{rang,commande,code}|null,"systeme","releve":{cpu,memoire,disque}|null,"conteneurs":[{nom,marche}],
"collageEncadre":bool (un collage y arrive en un bloc : ses lignes ne partent pas une à une),
"ports":[{nom,port}] (publiés par Docker),"depuis" (durée de marche, en secondes)|null}
lien : "connexion", "ouverte", "perdue", "refusee" (jamais ouverte), "terminee" (la session a été quittée), "cle_inconnue", "cle_changee".
cleAbsente : la machine a demandé un mot de passe, ou refusé nos clés : celle de ce portable n'y est pas admise.

`nom` est toujours cherché dans la liste fermée (annuaire.py) ; un nom inconnu n'ouvre rien (`machine_inconnue` : la
page montre alors le formulaire). `essayer` et `cle_accepter` prennent aussi une machine pas encore enregistrée, vérifiée
par les mêmes règles. `chemin` ne va qu'à SFTP, ou, cité (commandes.cite), dans la ligne que la personne relit avant d'appuyer
sur Entrée. Une seule exception : `cd`, dont la ligne est faite ici, et qui ne part que sur une invite vide."""
import glob
import json
import os
import posixpath
import pwd
import re
import subprocess
import threading
import time
from dataclasses import replace

from . import annuaire as annuaires
from . import commandes, essai, fichiers, machines, masque, releves, suivi
from .cles import CHANGEE, NON_VERIFIEE, Cles, cles_ici
from .journal import journal
from .machines import LOCAL, ListeFausse, prise_ssh, ssh_ordre, ssh_partage, ssh_terminal
from .sftp import Limite, Sftp, SftpErreur
from .tmux import Ecoute, Tmux, TmuxErreur

RELEVE_S = 5
CONTENEURS_S = 30
BATTEMENT_S = 10
JOINT_MAX = 8000
CHOIX = ["zenity", "--file-selection", "--title=Envoyer un fichier"]
CHOIX_S = 300
ATTEND_S = 20
ECRAN_S = 2
VERROUS = ("hyprlock", ".hyprlock-wrapp")   # le verrou de l'écran (nixos/service.nix, `processus_verrou`)
TMUX_MUET_MAX = 3
NAVIGATEUR = ["xdg-open"]
ATTENTE = ["tail", "-f", "/dev/null"]
MOT_DE_PASSE = re.compile(r"(password|passcode|mot de passe)[^\n]{0,80}:\s*\Z", re.I)
HTTPS_COURANTS = (443, 8443, 9443, 8006, 8007)      # sans précision, le chiffré pour ceux-là


class Refus(Exception):
    def __init__(self, code: str, texte: str | None = None):
        super().__init__(code)
        self.code, self.texte = code, texte


class Onglet:
    def __init__(self, nom: str, machine, case: str, jeton: str):
        self.nom, self.machine, self.case, self.suivi = nom, machine, case, suivi.Suivi(jeton)
        self.lien = "ouverte" if machine is None else "connexion"
        self.vue_ouverte, self.collage = machine is None, False
        self.debut, self.mot_de_passe, self.cle_absente = b"", False, False
        self.releve, self.conteneurs, self.conteneurs_a, self.moniteur = None, [], None, None
        self.verrou, self.fichiers = threading.Lock(), fichiers.Ici() if machine is None else None

    @property
    def genre(self) -> str:
        return self.machine.genre if self.machine else "linux"

    def dit(self) -> dict:
        s = self.suivi
        d = s.derniere
        return {"nom": self.nom, "titre": (self.machine.titre or self.nom) if self.machine else "Local", "genre": self.genre, "lien": self.lien,
                "motDePasse": self.mot_de_passe and self.lien == "connexion", "cleAbsente": self.cle_absente,
                "collageEncadre": self.collage, "etat": s.etat if self.lien == "ouverte" else "inconnu", "dossier": s.dossier,
                "derniere": {"rang": s.rang, "commande": d["commande"], "code": d["code"]} if d else None,
                "systeme": (self.moniteur.systeme if self.moniteur else None) or "", "releve": self.releve, "conteneurs": [{"nom": c["nom"], "marche": c["marche"]} for c in self.conteneurs],
                "ports": [{"nom": c["nom"], "port": p} for c in self.conteneurs if c["marche"] for p in c["ports"]][:releves.PORTS_MAX],
                "depuis": self.moniteur.depuis if self.moniteur and self.releve else None}


class Poste:
    def __init__(self, annuaire, dossier: str, tmux: Tmux | None = None, cles: Cles | None = None, choisir=None, telechargements=fichiers.telechargements):
        self.annuaire, self.machines, self.dossier = annuaire, annuaire.toutes(), dossier
        self.tmux, self.cles = tmux or Tmux(dossier), cles or Cles()
        self._choisir, self._telechargements = choisir or _choisir, telechargements
        self._verrou = threading.RLock()
        self._change = threading.Condition()
        self._version, self._suiveurs = 0, 0
        self._onglets, self._actif, self._deux, self._ensemble, self._fenetre = {}, LOCAL, None, False, False
        self._verrouille = ecran_verrouille()
        self._attache, self._attacher = None, threading.Lock()       # le client tmux de la fenêtre : un seul
        self._arret = threading.Event()
        self._a_ranger = threading.Event()
        self._ecoute = Ecoute(self.tmux, self._sortie, self._perdue, self._a_ranger.set, self._tout_perdu)

    # --- la vie du service ---------------------------------------------------------------------------

    def demarrer(self) -> None:
        neuve = self._reprendre()
        for faire in (lambda: self._ecoute.tourner(self._arret), self._veiller, self._relever):
            threading.Thread(target=faire, daemon=True).start()
        if neuve:
            self._allumer_ici()

    def _allumer_ici(self) -> None:
        self._ecoute.prete.wait(5)                       # la première invite compte : elle ne vient qu'écoutée
        with self._verrou:
            self._relancer(self._onglets[LOCAL])

    def _reprendre(self) -> bool:
        """Met les onglets sur ce que tmux tient (le service redémarre : ils sont encore là), ou ouvre une session neuve ; vrai
        si elle l'est. Rien ne change ici tant que tmux ne répond pas."""
        with self._verrou:
            case = self.tmux.demarrer(ATTENTE, os.path.expanduser("~"))
            if case:
                self.tmux.marquer(case, LOCAL, suivi.jeton())
            lues, en_trop = self.tmux.cases(), []
            for o in self._onglets.values():
                self._couper(o)
            self._onglets, self._actif, self._deux, self._ensemble = {}, LOCAL, None, False
            for c in lues:
                if c["nom"] in self._onglets or (c["nom"] != LOCAL and c["nom"] not in self.machines):
                    en_trop.append(c["case"])
                    continue
                self._onglets[c["nom"]] = Onglet(c["nom"], self.machines.get(c["nom"]), c["case"], c["jeton"])
                if c["devant"] == "1" and c["active"] == "1":
                    self._actif = c["nom"]
            devant = {c["case"] for c in lues if c["devant"] == "1"}
            ensemble = [n for n, o in self._onglets.items() if o.case in devant]
            if len(ensemble) == 2 and self._actif in ensemble:
                self._deux = next(n for n in ensemble if n != self._actif)
            for o in self._onglets.values():
                self.tmux.ensemble(o.case, False)
            if LOCAL not in self._onglets:
                self._neuf(LOCAL)
            if not self.annuaire.erreurs:                # retirée de la liste : son terminal se ferme (une liste illisible, elle, ne ferme rien)
                for x in en_trop:
                    self.tmux.fermer(x)
            self.tmux.montrer(self._onglets[self._actif].case)      # ce qu'on voit, et où l'on tape, est l'onglet que la page nomme
            return bool(case)

    def arreter(self) -> None:
        """Les onglets restent dans tmux, connexions comprises ; seuls nos propres canaux se ferment."""
        self._arret.set()
        self._a_ranger.set()
        self._ecoute.arreter()
        if self._attache is not None:
            self._attache.terminate()
        self._dire()
        for o in list(self._onglets.values()):
            if o.machine is not None and o.fichiers is not None:
                o.fichiers.sftp.fermer()

    def _dire(self) -> None:
        with self._change:
            self._version += 1
            self._change.notify_all()

    @staticmethod
    def _args_local(jeton: str) -> list:
        """Le shell de la personne, celui de son compte. Pour bash, le suivi est lu d'un tuyau (suivi.py)."""
        shell = pwd.getpwuid(os.getuid()).pw_shell or "/bin/sh"
        if os.path.basename(shell) == "bash":
            return ["env", "IGOR_RC=" + suivi.reglage_bash(jeton, connexion=False), shell, "-c", 'exec "$0" --rcfile <(printf %s "$IGOR_RC") -i', shell]
        return ["env", "IGOR_SUIVI=" + jeton, shell]

    def _commande_de(self, nom: str) -> tuple:
        """`(arguments, jeton)` du terminal d'un onglet."""
        jeton = suivi.jeton()
        if nom == LOCAL:
            return self._args_local(jeton), jeton
        m = self.machines[nom]
        if not m.suivi:
            jeton = suivi.JETON_LIBRE
        args = ssh_terminal(m, self.dossier, suivi.amorce(jeton) if m.suivi else None)
        return (["env", "TERM=screen-256color", *args] if m.genre == "freebsd" else args), jeton

    def _neuf(self, nom: str) -> Onglet:
        case = self.tmux.ouvrir(ATTENTE, os.path.expanduser("~"))
        self._relancer(Onglet(nom, self.machines.get(nom), case, ""))
        return self._onglets[nom]

    def _relancer(self, o: Onglet) -> None:
        """Dans la même case. L'onglet neuf est en place AVANT que le programme parte : rien de sa sortie ne lui échappe."""
        args, jeton = self._commande_de(o.nom)
        with self._verrou:
            self._onglets[o.nom] = Onglet(o.nom, self.machines.get(o.nom), o.case, jeton)
            self.tmux.marquer(o.case, o.nom, jeton)
            self.tmux.relancer(o.case, args, os.path.expanduser("~"))

    # --- ce que tmux nous dit --------------------------------------------------------------------------

    def _par_case(self, case: str):
        return next((o for o in list(self._onglets.values()) if o.case == case), None)

    def _sortie(self, case: str, brut: bytes) -> None:
        o = self._par_case(case)
        if o is None:
            return
        if o.lien == "connexion":
            o.debut = (o.debut + brut)[-4096:]
            demande = MOT_DE_PASSE.search(suivi.texte_de_sortie(o.debut)) is not None
            if demande != o.mot_de_passe:
                o.mot_de_passe = demande
                o.cle_absente |= demande
                self._dire()
            self._a_ranger.set()
        try:
            neuf = o.suivi.recevoir(brut)
        except Exception as e:  # noqa: BLE001 - la sortie d'une machine ne fait jamais tomber l'écoute des autres
            journal("suivi d'un onglet", e)
            o.suivi.perdre()
            neuf = True
        if neuf:
            self._dire()

    def _perdue(self, case: str) -> None:
        o = self._par_case(case)
        if o is not None:
            o.suivi.perdre()
            self._dire()

    def _tout_perdu(self) -> None:
        """L'écoute est tombée : l'invite d'un onglet a pu partir entre-temps, plus aucun n'est tenu pour libre."""
        for o in list(self._onglets.values()):
            o.suivi.perdre()
        self._dire()
        self._a_ranger.set()

    def _veiller(self) -> None:
        muet = 0                                             # combien de fois de suite tmux n'a pas répondu
        while not self._arret.is_set():
            en_route = muet or any(o.lien == "connexion" for o in list(self._onglets.values()))
            self._a_ranger.wait(1 if en_route else 5)
            self._a_ranger.clear()
            try:
                if muet >= TMUX_MUET_MAX:
                    if self._reprendre():
                        self._allumer_ici()
                    self._dire()
                self._ranger()
                muet = 0
            except TmuxErreur:
                muet += 1
            except Exception as e:  # noqa: BLE001 - ce fil tient tous les onglets à jour
                journal("onglets", e)
            self._arret.wait(0.5 if muet else 0.05)

    def _ranger(self) -> None:
        """Met les onglets d'accord avec tmux et avec les connexions ouvertes."""
        with self._verrou:
            if self._arret.is_set():
                return
            avant = self._dit()
            cases = {c["case"]: c for c in self.tmux.cases()}
            for nom, o in list(self._onglets.items()):
                c = cases.get(o.case)
                o.collage = c is not None and c.get("collage") == "1"
                if c is None:
                    self._couper(o)
                    del self._onglets[nom]
                    if self._deux is not None and nom in (self._deux, self._actif):
                        reste = self._onglets.get(self._actif if nom == self._deux else self._deux)
                        self._deux, self._ensemble = None, False
                        if reste is not None and reste.case in cases:
                            self.tmux.ensemble(reste.case, False)      # sinon la prochaine case à côté recevrait ce qu'on tape
                elif c["mort"] == "1":
                    if o.lien in ("connexion", "ouverte"):
                        try:
                            self._morte(o, c["code"])
                        except TmuxErreur:
                            raise
                        except Exception as e:  # noqa: BLE001 - les autres onglets n'y sont pour rien
                            journal("fin d'une connexion", e)
                            o.lien = "perdue"
                elif o.machine is not None and o.lien == "connexion" and os.path.exists(prise_ssh(self.dossier, o.machine)):
                    o.lien, o.vue_ouverte, o.debut = "ouverte", True, b""
            if LOCAL not in self._onglets:
                self._neuf(LOCAL)
            devant = next((o.nom for o in self._onglets.values() if (c := cases.get(o.case)) and c["devant"] == "1" and c["active"] == "1"), None)
            if devant and devant != self._actif:
                if self._deux == devant:
                    self._deux = self._actif
                self._actif = devant
            if self._actif not in self._onglets:
                self._actif = LOCAL
            self._fenetre = self.tmux.fenetres() > 0
            if self._dit() != avant:
                self._dire()

    def _morte(self, o: Onglet, code: str) -> None:
        o.suivi.perdre()
        dit = suivi.texte_de_sortie(o.debut)
        o.debut = b""
        if o.machine is not None and not o.vue_ouverte:
            # ssh dit sa raison et meurt : la case peut être vue morte avant que ses derniers mots n'arrivent par l'écoute.
            dit += self.tmux.ecran(o.case)
        if o.machine is None or code != "255":
            o.lien = "terminee"
        elif o.vue_ouverte:
            o.lien = "perdue"
        elif CHANGEE.search(dit):
            o.lien = "cle_changee"
        elif NON_VERIFIEE in dit:
            o.lien = "cle_inconnue"
        else:
            o.lien = "refusee"
            o.cle_absente |= "Permission denied" in dit
        self._couper(o)

    def _couper(self, o: Onglet) -> None:
        """Ferme nos canaux et la connexion partagée. (Sans effet sur « Local ».)"""
        if o.machine is None:
            return
        f, o.fichiers, o.moniteur, o.releve, o.conteneurs, o.conteneurs_a = o.fichiers, None, None, None, [], None
        if f is not None:
            f.sftp.fermer()
        if os.path.exists(prise_ssh(self.dossier, o.machine)):
            releves.lancer(ssh_ordre(o.machine, self.dossier, "exit"), 3)

    # --- les relevés ------------------------------------------------------------------------------------

    def _relever(self) -> None:
        dernier = 0.0
        while not self._arret.wait(0.5):
            if not self._suiveurs or time.monotonic() - dernier < RELEVE_S:
                continue                                    # personne ne regarde : aucune machine n'est interrogée
            dernier = time.monotonic()
            for nom in {self._actif, self._deux} - {None}:
                o = self._onglets.get(nom)
                if o is not None and o.lien == "ouverte":
                    try:
                        self._relever_un(o)
                    except (Refus, SftpErreur, EOFError, OSError):
                        o.releve = None
                    except Exception as e:  # noqa: BLE001 - ce que dit une machine n'arrête pas les relevés des autres
                        journal("relevé", e)
                        o.releve = None
            self._dire()

    def _relever_un(self, o: Onglet) -> None:
        f, m = self._acces(o), o.machine
        moniteur = o.moniteur
        if moniteur is None:
            if m is None:
                moniteur = releves.Moniteur("linux", _lire_ici, _place_ici)
            else:
                moniteur = releves.Moniteur(m.genre, lambda c, n: f.sftp.lire(c, n, Limite(10)), lambda: f.sftp.place("/"),
                                            lambda *mots: releves.lancer(ssh_partage(m, self.dossier, *mots)))
            o.moniteur = moniteur
        o.releve = moniteur.relever()
        maintenant = time.monotonic()
        if m is not None and (o.conteneurs_a is None or maintenant - o.conteneurs_a >= CONTENEURS_S):
            o.conteneurs_a = maintenant
            o.conteneurs = moniteur.conteneurs()

    def _acces(self, o: Onglet):
        """Les fichiers de l'onglet, par la connexion ouverte."""
        if o.lien != "ouverte":
            raise Refus("pas_de_connexion")
        with o.verrou:
            if o.machine is not None and (o.fichiers is None or not o.fichiers.sftp.vivant):
                o.moniteur = None
                o.fichiers = fichiers.Labas(Sftp(ssh_partage(o.machine, self.dossier, sftp=True)))
            return o.fichiers

    # --- les commandes de la fenêtre -------------------------------------------------------------------

    def _dit(self) -> dict:
        with self._verrou:
            ordre = [LOCAL] + [n for n in self._onglets if n != LOCAL]
            return {"machines": [{**annuaires.dite(m), "titre": m.titre or m.nom, "fixe": m.fixe} for m in self.machines.values()],
                    "erreurs": list(self.annuaire.erreurs), "onglets": [self._onglets[n].dit() for n in ordre if n in self._onglets],
                    "actif": self._actif, "deux": self._deux, "ensemble": self._ensemble, "fenetre": self._fenetre, "verrouille": self._verrouille}

    def commander(self, requete: dict, ecrire) -> dict:
        faire = COMMANDES.get(requete.get("commande")) if isinstance(requete.get("commande"), str) else None
        if faire is None:
            return {"ok": False, "erreur": "commande_inconnue"}
        try:
            champs = {k: v for k, v in requete.items() if k != "commande"}
            if set(champs) - set(faire.champs):
                raise ValueError("argument inconnu")
            return {"ok": True, **(faire(self, ecrire, **champs) or {})}
        except Refus as e:
            return {"ok": False, "erreur": e.code, **({"texte": e.texte} if e.texte else {})}
        except SftpErreur as e:
            return {"ok": False, "erreur": e.code}
        except ListeFausse as e:
            return {"ok": False, "erreur": str(e)}
        except EOFError:
            return {"ok": False, "erreur": "introuvable"}
        except (ValueError, TypeError):
            return {"ok": False, "erreur": "requete_invalide"}
        except TmuxErreur:
            return {"ok": False, "erreur": "terminal_absent"}
        except OSError:
            return {"ok": False, "erreur": "erreur"}
        except Exception as e:  # noqa: BLE001 - la fenêtre reçoit toujours une réponse
            journal("commande " + requete["commande"], e)
            return {"ok": False, "erreur": "erreur"}

    def _onglet(self, nom) -> Onglet:
        o = self._onglets.get(nom) if isinstance(nom, str) else None
        if o is None:
            raise Refus("onglet_ferme")
        return o

    def c_suivre(self, ecrire) -> None:
        with self._verrou:
            self._suiveurs += 1
        try:
            dernier, vue, dite, regarde = None, -1, 0.0, 0.0
            while not self._arret.is_set() and not ecrire.parti():
                with self._change:
                    if self._version == vue and not self._change.wait(1) and time.monotonic() - dite < BATTEMENT_S and time.monotonic() - regarde < ECRAN_S:
                        continue
                    vue = self._version
                if time.monotonic() - regarde >= ECRAN_S:
                    self._verrouille, regarde = ecran_verrouille(), time.monotonic()
                etat = json.dumps(self._dit(), ensure_ascii=False, sort_keys=True)
                if etat != dernier or time.monotonic() - dite >= BATTEMENT_S:
                    ecrire({"etat": json.loads(etat)})
                    dernier, dite = etat, time.monotonic()
                self._arret.wait(0.05)                      # une rafale de changements : un seul envoi
        finally:
            with self._verrou:
                self._suiveurs -= 1

    def c_attacher(self, ecrire) -> None:
        """Le terminal que la fenêtre dessine (l'esclave de son pty) est branché sur la session tmux. Réservé à l'hôte de la fenêtre :
        la page ne peut pas le demander (fenetre/igor_fenetre/pont_poste.py), et n'aurait pas de terminal à donner. Un nouveau
        rattachement prend la place du précédent. La réponse finale arrive quand il se détache ; raccrocher détache."""
        fd = ecrire.fd
        if fd is None or not os.isatty(fd):
            raise Refus("requete_invalide")
        with self._attacher:
            ancien, self._attache = self._attache, None
            if ancien is not None:
                ancien.terminate()
            self.tmux.detacher()                             # y compris celui d'un service d'avant, qui tiendrait encore la place
            fin = time.monotonic() + 2
            while self.tmux.fenetres() and time.monotonic() < fin:
                time.sleep(0.05)
            p = self._attache = self.tmux.attacher(fd)
        self._a_ranger.set()
        try:
            ecrire({"attache": True})
            while p.poll() is None and not self._arret.is_set() and not ecrire.parti():
                time.sleep(0.1)
        finally:
            if p.poll() is None:
                p.terminate()
            try:
                p.wait(3)
            except subprocess.TimeoutExpired:
                p.kill()
                p.wait()
            self._a_ranger.set()

    def c_ouvrir(self, ecrire, nom=None) -> None:
        if not isinstance(nom, str) or (nom != LOCAL and nom not in self.machines):
            raise Refus("machine_inconnue")
        with self._verrou:
            o = self._onglets.get(nom) or self._neuf(nom)
            if self._deux is not None and nom not in (self._actif, self._deux):
                self._un_seul()
            self.tmux.montrer(o.case)
            if nom == self._deux:
                self._deux = self._actif
            self._actif = nom
        self._a_ranger.set()
        self._dire()

    def c_reconnecter(self, ecrire, nom=None) -> None:
        with self._verrou:
            o = self._onglet(nom)
            if o.lien in ("ouverte", "connexion"):
                return
            self._couper(o)
            self._relancer(o)
        self._a_ranger.set()
        self._dire()

    def c_fermer(self, ecrire, nom=None, confirme=False) -> None:
        with self._verrou:
            o = self._onglet(nom)
            if nom == LOCAL:
                raise Refus("requete_invalide")
            if o.lien == "ouverte" and o.suivi.etat == "occupe" and confirme is not True:
                raise Refus("a_confirmer")
            self._fermer(o)
        self._dire()

    def _fermer(self, o: Onglet) -> None:
        nom = o.nom
        if self._deux is not None and nom in (self._actif, self._deux):
            autre = self._deux if nom == self._actif else self._actif
            self._un_seul()
        else:
            autre = self._actif if self._actif != nom else ([n for n in self._onglets if n != nom] or [LOCAL])[-1]
        self.tmux.montrer(self._onglets[autre].case)
        self._actif = autre
        self.tmux.fermer(o.case)
        del self._onglets[nom]
        self._couper(o)

    # --- la liste des machines -----------------------------------------------------------------------------

    def c_machine_ecrire(self, ecrire, machine=None, ancien=None) -> dict:
        """Ajoute ou modifie. L'onglet d'une machine dont l'accès change se ferme : il montrait l'ancien. Un titre ou une
        interface web qui change ne coupe rien."""
        with self._verrou:
            m = self.annuaire.ecrire(machine, ancien)
            avant = self._onglets.get(ancien) if ancien is not None else None
            if avant is not None and replace(avant.machine, titre=m.titre, web=m.web, igor=m.igor) == m:
                avant.machine = m
            elif avant is not None:
                self._fermer(avant)
            self.machines = self.annuaire.toutes()
        self._dire()
        return {"nom": m.nom}

    def c_machine_retirer(self, ecrire, nom=None) -> None:
        with self._verrou:
            self.annuaire.retirer(nom)
            if nom in self._onglets:
                self._fermer(self._onglets[nom])
            self.machines = self.annuaire.toutes()
        self._dire()

    # --- deux machines côte à côte -------------------------------------------------------------------------

    def _un_seul(self) -> None:
        if self._deux is None:
            return
        a, d = self._onglets.get(self._actif), self._onglets.get(self._deux)
        if self._ensemble and a is not None:
            self.tmux.ensemble(a.case, False)
        self._deux, self._ensemble = None, False
        if d is not None:
            self.tmux.separer(d.case)

    def c_diviser(self, ecrire, nom=None) -> None:
        with self._verrou:
            if nom is not None and (not isinstance(nom, str) or nom == self._actif):
                raise Refus("requete_invalide")
            if nom is not None and nom != LOCAL and nom not in self.machines:
                raise Refus("machine_inconnue")
            self._un_seul()
            if nom is not None:
                d = self._onglets.get(nom) or self._neuf(nom)
                a = self._onglets[self._actif]
                self.tmux.cote_a_cote(a.case, d.case)
                self.tmux.ensemble(a.case, False)
                self.tmux.montrer(a.case)
                self._deux = nom
        self._a_ranger.set()
        self._dire()

    def c_ensemble(self, ecrire, actif=None) -> None:
        if not isinstance(actif, bool):
            raise ValueError("actif")
        with self._verrou:
            if self._deux is None:
                raise Refus("requete_invalide")
            self.tmux.ensemble(self._onglets[self._actif].case, actif)
            self._ensemble = actif
        self._dire()

    # --- les clés -------------------------------------------------------------------------------------------

    def _a_reconnaitre(self, nom):
        o = self._onglet(nom)
        if o.machine is None or o.lien != "cle_inconnue":
            raise Refus("requete_invalide")
        return o.machine

    def c_cle(self, ecrire, nom=None) -> dict:
        vue = self.cles.relever(self._a_reconnaitre(nom))
        if vue is None:
            raise Refus("machine_muette")
        return vue

    def _visee(self, nom, machine):
        """Une machine de la liste, ou celle du formulaire, pas encore enregistrée."""
        if (nom is None) == (machine is None):
            raise ValueError("nom ou machine")
        if machine is not None:
            try:
                return machines.une({**machine, "nom": "essai"}, annuaires.CHAMPS, fixe=False)
            except (ListeFausse, TypeError):
                raise Refus("saisie_refusee") from None
        if not isinstance(nom, str) or nom not in self.machines:
            raise Refus("machine_inconnue")
        return self.machines[nom]

    def c_cle_accepter(self, ecrire, nom=None, empreinte=None, machine=None) -> None:
        m = self._visee(nom, machine)
        erreur = self.cles.accepter(m, empreinte)
        if erreur:
            raise Refus(erreur)
        for o in list(self._onglets.values()):               # ceux qui n'attendaient que cela
            if o.machine is not None and o.lien == "cle_inconnue" and o.machine.hote_connu == m.hote_connu:
                self.c_reconnecter(ecrire, o.nom)

    def c_cles_ici(self, ecrire) -> dict:
        return cles_ici()

    def c_essayer(self, ecrire, nom=None, machine=None) -> dict:
        try:
            return {"reussi": essai.essayer(self._visee(nom, machine), self.cles, ecrire, lambda: self._arret.is_set() or ecrire.parti())}
        except essai.Raccroche:
            raise Refus("annule") from None

    def c_web(self, ecrire, nom=None, port=None) -> None:
        """L'adresse vient de la liste ; la page ne donne qu'un nom et, au plus, un numéro de port."""
        m = self._visee(nom, None)
        if port is None and m.web is None:
            raise Refus("sans_web")
        if port is not None and (isinstance(port, bool) or not isinstance(port, int) or not 1 <= port <= 65535):
            raise ValueError("port")
        port, https = m.web if m.web and port in (None, m.web[0]) else (port, port in HTTPS_COURANTS)
        hote = f"[{m.adresse}]" if ":" in m.adresse else m.adresse
        try:
            p = subprocess.Popen([*NAVIGATEUR, f"http{'s' if https else ''}://{hote}:{port}/"], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        except OSError:
            raise Refus("navigateur_absent") from None
        try:
            if p.wait(2):
                raise Refus("navigateur_absent")
        except subprocess.TimeoutExpired:                    # le navigateur est resté au premier plan : il est ouvert
            threading.Thread(target=p.wait, daemon=True).start()

    def c_cle_installer(self, ecrire, nom=None) -> None:
        """Le NOM d'une clé publique (`~/.ssh/*.pub`) suffit : ni elle ni la clé privée n'est lue ici."""
        m = self.machines.get(nom) if isinstance(nom, str) else None
        if m is None:
            raise Refus("machine_inconnue")
        publiques = [m.cle + ".pub"] if m.cle else sorted(glob.glob(os.path.expanduser("~/.ssh/id_*.pub")), key=lambda c: "ed25519" not in c)
        publique = "~/.ssh/" + os.path.basename(publiques[0]) if publiques and not m.cle else publiques[0] if publiques else None
        if publique and machines.CLE.match(publique) is None:
            publique = None
        with self._verrou:                                   # chaque mot vient de la liste vérifiée, sans signe pour le shell ; « ~ » lui est laissé
            self.c_ouvrir(ecrire, LOCAL)
            self._poser(LOCAL, " ".join(machines.installer_cle(m, publique)), False)

    # --- écrire à l'invite --------------------------------------------------------------------------------

    def _poser(self, nom, texte, confirme, envoyer=False, seule=False) -> None:
        """La seule porte vers un terminal. Refuse dès qu'un doute existe : ce qu'on pose doit tomber sur une invite vide.
        `confirme` : la personne l'a relue, ou elle ne peut rien abîmer (« cd », l'éditeur : seul le nom du fichier ferait croire le contraire).
        `seule` : même avec « Écrire dans les deux », rien que dans cette machine (la ligne porte un chemin de CETTE machine).
        `envoyer` (« cd » seulement) : l'invite doit alors être VIDE ; une proposition qui attend d'être relue ne se remplace pas."""
        if not commandes.ecrivable(texte):
            raise Refus("commande_refusee")
        with self._verrou:
            o = self._onglet(nom)
            liee = self._ensemble and nom in (self._actif, self._deux)
            vises = [o] + ([self._onglets[n] for n in (self._actif, self._deux) if n != nom] if liee and not seule else [])
            for v in vises:
                if v.lien != "ouverte":
                    raise Refus("pas_de_connexion")
                if v.suivi.etat != "invite":
                    raise Refus("occupe" if v.suivi.etat == "occupe" else "invite_inconnue")
                if v.suivi.ligne == "saisie" or envoyer and v.suivi.ligne != "vide":
                    raise Refus("ligne_occupee")
            if commandes.risquee(texte) and confirme is not True:
                raise Refus("a_confirmer", texte)
            for v in vises:
                v.suivi.ecrit()
            self.tmux.ecrire(o.case, texte, [v.case for v in vises], envoyer, seule and liee)      # « Écrire dans les deux » : tmux recopie lui-même

    def c_ecrire(self, ecrire, nom=None, texte=None, confirme=False) -> None:
        self._poser(nom, texte, confirme)

    def _ligne(self, nom, chemin, avant: list, confirme, envoyer=False) -> None:
        o = self._onglet(nom)
        chemin = fichiers.chemin_propre(chemin)
        ici = o.suivi.dossier
        parent, base = posixpath.split(chemin)
        court = ".." if avant == ["cd"] and ici not in (None, "/") and chemin == posixpath.dirname(ici) else base if ici == parent and base else chemin
        try:
            mot = commandes.cite(court, o.genre)
        except ValueError:
            raise Refus("nom_refuse") from None
        self._poser(nom, " ".join([*avant, mot]), confirme, envoyer, seule=True)

    def c_cd(self, ecrire, nom=None, chemin=None) -> None:
        self._ligne(nom, chemin, ["cd"], True, envoyer=True)

    def c_editer(self, ecrire, nom=None, chemin=None) -> None:
        o = self._onglet(nom)
        self._ligne(nom, chemin, [o.machine.editeur if o.machine else "nano"], True)

    def c_supprimer(self, ecrire, nom=None, chemin=None, confirme=False) -> None:
        self._ligne(nom, chemin, ["rm"], confirme)

    # --- les fichiers ---------------------------------------------------------------------------------------

    def c_fichiers(self, ecrire, nom=None, chemin=None) -> dict:
        o = self._onglet(nom)
        f = self._acces(o)
        chez = f.personnel()
        ici = o.suivi.dossier or chez
        vise = fichiers.chemin_propre(chemin) if chemin is not None else ici
        entrees, tronque = f.lister(vise, Limite(parti=ecrire.parti))
        gestes = commandes.gestes([e["nom"] for e in entrees if e["utilisable"]], o.genre, o.machine is None) if vise == ici else []
        return {"chemin": vise, "chez": chez, "entrees": fichiers.ranger(entrees), "tronque": tronque, "gestes": gestes}

    def c_apercu(self, ecrire, nom=None, chemin=None) -> dict:
        return fichiers.apercu(self._acces(self._onglet(nom)), fichiers.chemin_propre(chemin), Limite(parti=ecrire.parti))

    def _transfert(self, nom, ecrire, faire) -> dict:
        o = self._onglet(nom)
        if o.machine is None:
            raise Refus("requete_invalide")
        if o.lien != "ouverte":
            raise Refus("pas_de_connexion")
        dernier = 0.0

        def avance(fait, total):
            nonlocal dernier
            if self._arret.is_set():
                raise fichiers.Annule
            maintenant = time.monotonic()
            if maintenant - dernier >= 0.2 or fait >= total:
                dernier = maintenant
                try:
                    ecrire({"fait": fait, "total": total})
                except OSError:
                    raise fichiers.Annule from None         # la fenêtre a fermé la connexion : « Annuler »
        sftp = Sftp(ssh_partage(o.machine, self.dossier, sftp=True))        # un canal à part : la liste reste vive
        try:
            return faire(sftp, avance)
        except fichiers.Annule:
            raise Refus("annule") from None
        except OSError as e:
            raise Refus("disque_plein" if e.errno == 28 else "erreur") from None
        finally:
            sftp.fermer()

    def c_recevoir(self, ecrire, nom=None, chemin=None) -> dict:
        chemin = fichiers.chemin_propre(chemin)
        try:
            dossier = self._telechargements()
        except OSError:                                     # disque plein, ou un fichier à sa place, ou pas le droit
            raise Refus("dossier_inaccessible") from None
        return self._transfert(nom, ecrire, lambda s, a: {"nom": fichiers.recevoir(s, chemin, dossier, a), "dossier": os.path.basename(dossier)})

    def c_envoyer(self, ecrire, nom=None, chemin=None) -> dict:
        chemin = fichiers.chemin_propre(chemin)
        if self._onglet(nom).machine is None:
            raise Refus("requete_invalide")
        def attendre() -> bool:                              # la fenêtre raccroche une demande trop longtemps muette
            nonlocal dernier
            if time.monotonic() - dernier >= ATTEND_S:
                dernier = time.monotonic()
                try:
                    ecrire({"attend": True})
                except OSError:
                    return True
            return ecrire.parti()
        dernier = time.monotonic()
        source = self._choisir(attendre)
        if not source:
            raise Refus("annule")
        return self._transfert(nom, ecrire, lambda s, a: {"nom": fichiers.envoyer(s, source, chemin, a), "dossier": posixpath.basename(chemin) or "/"})

    # --- la sortie, pour Igor : montrée d'abord, masquée ici --------------------------------------------------

    def c_sortie(self, ecrire, nom=None) -> dict:
        o = self._onglet(nom)
        d, rang = o.suivi.derniere, o.suivi.rang
        if d is None or d["plein"]:
            raise Refus("aucune_sortie")
        # Le shell n'a pas dit la commande : on lit la ligne à l'écran. Trop peu sûr pour la nommer, assez pour refuser ; le reste
        # attend l'accord de la personne (« inconnue »).
        inconnue = not d["commande"]
        commande = None if inconnue else masque.masquer(d["commande"])[0]
        if masque.confidentielle(d["vue"] if inconnue else d["commande"]):
            return {"commande": commande, "texte": "", "lignes": 0, "masquees": 0, "tronquee": False, "confidentielle": True, "inconnue": inconnue, "rang": rang}
        texte, n = masque.masquer(suivi.texte_de_sortie(d["brut"]))
        coupe = d["tronquee"] or len(texte) > JOINT_MAX
        if len(texte) > JOINT_MAX:
            texte = texte[-JOINT_MAX:]
            texte = texte[texte.find("\n") + 1:] if 0 <= texte.find("\n") < 1000 else texte      # à partir d'une ligne entière
        if not texte.strip():
            raise Refus("aucune_sortie")
        return {"commande": commande, "texte": texte, "lignes": texte.count("\n") + 1, "masquees": n, "tronquee": coupe, "confidentielle": False, "inconnue": inconnue, "rang": rang}


def ecran_verrouille(proc: str = "/proc") -> bool:
    """Le verrou de l'écran tourne-t-il sous ce compte ? Un second témoin, pour que les terminaux ne s'effacent pas quand le
    service d'Igor redémarre ; quand il parle, c'est lui qui fait foi."""
    try:
        for n in os.listdir(proc):
            if n.isdigit():
                try:
                    with open(f"{proc}/{n}/comm", encoding="utf-8", errors="replace") as f:
                        if f.read(64).strip() in VERROUS and os.stat(f"{proc}/{n}").st_uid == os.getuid():
                            return True
                except OSError:
                    continue
    except OSError:
        return True
    return False


def _lire_ici(chemin: str, maxi: int) -> bytes:
    with open(chemin, "rb") as f:
        return f.read(maxi)


def _place_ici() -> tuple:
    s = os.statvfs("/")
    utilise = s.f_blocks - s.f_bfree
    return utilise * s.f_frsize, (utilise + s.f_bavail) * s.f_frsize


def _choisir(parti) -> str | None:
    """Le choix d'un fichier par la fenêtre du système : un programme et des arguments constants. « Annuler » dans la page
    (`parti()`) la ferme aussi. Rend None pour un choix annulé. Pas d'écran, pas de programme, une fenêtre qui n'a pas pu
    s'ouvrir (zenity rend alors le même code qu'une annulation, mais tout de suite, ou en nommant l'écran) : `choix_impossible`."""
    if not (os.environ.get("WAYLAND_DISPLAY") or os.environ.get("DISPLAY")):
        raise Refus("choix_impossible")
    try:
        p = subprocess.Popen(CHOIX, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    except OSError:
        raise Refus("choix_impossible") from None
    debut = time.monotonic()
    fin = debut + CHOIX_S
    try:
        while not parti() and time.monotonic() < fin:
            try:
                sortie, erreurs = p.communicate(timeout=0.2)
                chemin = os.fsdecode(sortie).removesuffix("\n")
                if p.returncode not in (0, 1) or p.returncode and (time.monotonic() - debut < 0.5 or b"display" in erreurs.lower()):
                    raise Refus("choix_impossible")
                return chemin if p.returncode == 0 and os.path.isabs(chemin) else None
            except subprocess.TimeoutExpired:
                continue
        return None
    finally:
        if p.poll() is None:
            p.kill()
            p.wait()
        p.stdout.close()
        p.stderr.close()


def _table() -> dict:
    import inspect
    table = {}
    for nom, f in vars(Poste).items():
        if nom.startswith("c_"):
            f.champs = tuple(p for p in inspect.signature(f).parameters if p not in ("self", "ecrire"))
            table[nom[2:]] = f
    return table


COMMANDES = _table()
