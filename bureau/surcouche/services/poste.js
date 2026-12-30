// Les règles pures de la vue « Terminal » (essayées par bureau/tests avec node). Tout ce qui vient d'une machine est une
// donnée : rien d'ici ne fabrique une commande, igor-poste s'en charge et vérifie.

// La place des morceaux, en points (onglets et gestes : la ligne de boutons, et la place de leurs ombres). Le trou au milieu est celui du vrai terminal (foot), que Hyprland y pose : les mêmes
// nombres sont dans nixos/hyprland.nix (un essai compare).
function mesures() { return { marge: 14, ecart: 12, haut: 58, gauche: 214, droite: 308, onglets: 58, gestes: 58, fichiers: 196 }; }
function trou(largeur, hauteur) {
    var m = mesures();
    return { x: m.marge + m.gauche + m.ecart, y: m.haut + m.onglets, largeur: largeur - 2 * (m.marge + m.ecart) - m.gauche - m.droite, hauteur: hauteur - m.marge - m.fichiers - m.ecart - m.gestes - m.haut - m.onglets };
}

var PHRASES = {
    machine_inconnue: "Machine absente de la liste", pas_de_connexion: "Machine non connectée", occupe: "Commande en cours dans le terminal",
    invite_inconnue: "Terminal non suivi : commande à taper soi-même", ligne_occupee: "Ligne déjà commencée dans le terminal",
    commande_refusee: "Commande refusée : elle contient un caractère invisible", nom_refuse: "Nom de fichier impossible à écrire", aucune_sortie: "Aucune sortie à joindre",
    onglet_ferme: "Onglet fermé", illisible: "Contenu non lisible", introuvable: "Introuvable", acces_refuse: "Accès refusé", refuse: "Refusé par la machine", coupe: "Connexion coupée", sans_fichiers: "Fichiers non accessibles sur cette connexion",
    pas_un_fichier: "Contenu non lisible", existe: "Un fichier porte déjà ce nom", trop_lourd: "Fichier trop lourd", disque_plein: "Disque plein", annule: "Annulé",
    machine_muette: "Aucune réponse de la machine", expire: "Empreinte expirée, à relire", cle_changee: "Clé de la machine modifiée", connus_illisible: "Fichier known_hosts non modifiable",
    saisie_refusee: "Adresse ou utilisateur non valide", nom_pris: "Nom déjà utilisé", machine_fixe: "Machine de la configuration NixOS", liste_illisible: "Liste des machines illisible",
    trop_de_machines: "60 machines au plus", ecriture_impossible: "Enregistrement impossible", terminal_absent: "Terminal arrêté", poste_absent: "Service du terminal arrêté",
    trop_long: "Réponse trop longue de la machine", dossier_inaccessible: "Dossier de téléchargement non accessible",
    sans_instantane: "Aucun instantané possible pour cette VM", hors_ligne: "Igor est hors ligne", igor_indisponible: "Igor est hors ligne", pas_le_droit: "Action non autorisée"
};
function phrase(code) { return PHRASES[code] || "Échec de l'action"; }

// Où tombe ce qu'on écrit : la machine en vue, et celle d'à côté quand on écrit dans les deux. Une question posée pour une
// cible ne vaut que pour elle.
function cible(etat) { return etat && etat.actif ? [etat.actif, etat.ensemble && etat.deux ? etat.deux : ""].join("\n") : ""; }
function memeDemande(demande, enCours, laCible) { return !!demande && !!enCours && demande.jeton === enCours.jeton && demande.cible === laCible; }

// L'état d'un onglet : un mot et un ton ("vert", "ambre", "rouge", "").
function lien(o) {
    if (!o) return { mot: "", ton: "" };
    if (o.lien === "ouverte") return { mot: o.nom === "local" ? "" : "Connectée", ton: "vert" };
    if (o.lien === "connexion") return o.motDePasse ? { mot: "Mot de passe demandé", ton: "ambre" } : { mot: "Connexion", ton: "ambre" };
    return { perdue: { mot: "Connexion perdue", ton: "rouge" }, refusee: { mot: "Connexion impossible", ton: "rouge" }, terminee: { mot: "Session terminée", ton: "" },
             cle_inconnue: { mot: "Première connexion", ton: "ambre" }, cle_changee: { mot: "Clé de la machine modifiée", ton: "rouge" } }[o.lien] || { mot: "", ton: "" };
}

// Le chemin, morceau par morceau ; au-delà de `maxi`, le milieu devient « … ».
function miettes(chemin, maxi) {
    if (typeof chemin !== "string" || chemin.charAt(0) !== "/") return [];
    var r = [{ nom: "/", chemin: "/" }], c = "";
    chemin.split("/").filter(function (m) { return m !== ""; }).forEach(function (m) { c += "/" + m; r.push({ nom: m, chemin: c }); });
    if (r.length <= maxi) return r;
    return [r[0], { nom: "…", chemin: r[r.length - maxi + 1].chemin }].concat(r.slice(r.length - maxi + 2));
}
// Autant de morceaux qu'il en tient dans `place` points (7,5 points par lettre, au plus large).
function chemin(c, place) {
    var r = [];
    for (var n = 6; n >= 2; n--) {
        r = miettes(c, n);
        if (r.reduce(function (t, m, i) { return t + 22 + Math.min(i === r.length - 1 ? 170 : 90, m.nom.length * 7.5); }, 0) <= place) return r;
    }
    return r;
}
function parent(chemin) { var i = typeof chemin === "string" ? chemin.lastIndexOf("/") : -1; return i < 0 || chemin === "/" ? "" : i === 0 ? "/" : chemin.slice(0, i); }
function joindre(dossier, nom) { return dossier === "/" ? "/" + nom : dossier + "/" + nom; }

function taille(o) {
    if (typeof o !== "number" || !isFinite(o) || o < 0) return "";
    var u = ["o", "Ko", "Mo", "Go", "To"], i = 0;
    while (o >= 1000 && i < u.length - 1) { o /= 1000; i++; }
    return (i > 0 && o < 9.95 ? o.toFixed(1).replace(".", ",").replace(",0", "") : String(Math.round(o))) + " " + u[i];
}

var TRIS = ["Nom", "Date", "Taille"];
// La liste arrive rangée par nom, dossiers d'abord ; les autres ordres gardent les dossiers en tête.
function trier(entrees, tri) {
    var l = (Array.isArray(entrees) ? entrees : []).slice(), cle = tri === "Date" ? "date" : tri === "Taille" ? "taille" : "";
    if (cle === "") return l;
    return l.map(function (e, i) { return [e, i]; }).sort(function (a, b) { return (b[0].dossier ? 1 : 0) - (a[0].dossier ? 1 : 0) || (b[0][cle] || 0) - (a[0][cle] || 0) || a[1] - b[1]; }).map(function (x) { return x[0]; });
}
function picto(e) {
    if (e.dossier) return "dossier";
    var x = /\.([a-z0-9]+)$/i.exec(e.nom || "");
    x = x ? x[1].toLowerCase() : "";
    if (/^(tar|gz|tgz|zip|xz|zst|bz2|7z|iso|img|qcow2)$/.test(x)) return "archive";
    if (/^(sh|py|js|ts|yml|yaml|json|toml|nix|conf|ini|css|html|php|rb|go|rs|c|h)$/.test(x)) return "code";
    return "fichier";
}

// Les onglets qui tiennent : tous, ou ceux autour de l'onglet en vue. Les autres restent dans la liste des machines.
function onglets(liste, actif, place, mini) {
    var n = Math.max(1, Math.floor(place / mini));
    // « Local » est court : la place qu'il laisse va aux autres.
    if (liste.length <= n) return { vus: liste, reste: 0, large: Math.min(190, liste.length > 1 && liste[0].nom === "local" ? Math.floor((place - 64) / (liste.length - 1)) : Math.floor(place / Math.max(1, liste.length))) };
    n = Math.max(1, Math.floor((place - 44) / mini));
    var i = Math.max(0, liste.findIndex(function (o) { return o.nom === actif; })), d = Math.max(0, Math.min(liste.length - n, i - Math.floor(n / 2)));
    return { vus: liste.slice(d, d + n), reste: liste.length - n, large: Math.floor((place - 44) / n) };
}
// La machine à mettre à côté : la dernière quittée si elle est encore ouverte, sinon la première autre.
function acote(liste, actif, precedent) {
    var autres = liste.filter(function (o) { return o.nom !== actif; }), p = autres.filter(function (o) { return o.nom === precedent && o.lien === "ouverte"; });
    return p.length ? p[0].nom : autres.length ? (autres.filter(function (o) { return o.lien === "ouverte" && o.nom !== "local"; })[0] || autres[0]).nom : "";
}

// ----- « Ajouter une machine » : igor-poste vérifie de nouveau, avec les mêmes règles (igor_poste/machines.py) -----
function nomPropre(t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 40); }
function saisie(f) {
    var nom = nomPropre(f.nom).replace(/-+$/, ""), adresse = String(f.adresse || "").trim(), utilisateur = String(f.utilisateur || "").trim(), port = String(f.port || "").trim() || "22";
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(nom) || nom === "local") return { champ: "nom", erreur: "Nom non valide" };
    if (!/^([A-Za-z0-9]([A-Za-z0-9.-]{0,252}[A-Za-z0-9])?|[0-9A-Fa-f:]{2,45})$/.test(adresse)) return { champ: "adresse", erreur: "Adresse non valide" };
    if (!/^[A-Za-z_][A-Za-z0-9_.-]{0,31}$/.test(utilisateur)) return { champ: "utilisateur", erreur: "Utilisateur non valide" };
    if (!/^[0-9]{1,5}$/.test(port) || +port < 1 || +port > 65535) return { champ: "port", erreur: "Port non valide" };
    return { machine: { nom: nom, adresse: adresse, utilisateur: utilisateur, port: +port, genre: f.genre === "freebsd" ? "freebsd" : "linux" } };
}

// ----- Igor à côté -----
// Ce qui a été dit, tel que le site le prend : 12 tours au plus, le texte seul, sans les sorties déjà jointes.
function fil(tours) {
    return tours.filter(function (t) { return t.texte !== ""; }).slice(-12).map(function (t) { return { de: t.moi ? "moi" : "igor", texte: t.texte.slice(0, 2000) }; });
}
// Une sortie dont la commande n'est pas connue ne part pas sans un accord de plus.
function joignable(s) { return !!s && !s.confidentielle && (!s.inconnue || s.accord === true); }
function sortieDite(s) {
    if (!s) return "";
    if (s.confidentielle) return "Sortie confidentielle";
    return (s.lignes > 1 ? s.lignes + " lignes" : "1 ligne") + (s.masquees > 0 ? ", " + (s.masquees > 1 ? s.masquees + " valeurs masquées" : "1 valeur masquée") : "") + (s.tronquee ? ", fin seulement" : "");
}
// Une étape est « Exécutée » quand la dernière commande finie est la sienne, après qu'on l'a écrite.
function faite(etape, rangEcrit, derniere) { return !!derniere && rangEcrit >= 0 && derniere.rang > rangEcrit && derniere.commande === etape.commande; }

// Le lanceur propose le terminal pour le début de « terminal », « machines », « ssh » (3 lettres au moins).
function repond(texte) {
    var q = typeof texte === "string" ? texte.trim().toLowerCase() : "";
    return q.length >= 3 && ["terminal", "machines", "ssh"].some(function (m) { return m.indexOf(q) === 0; });
}
