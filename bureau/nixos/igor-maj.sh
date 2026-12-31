#!/usr/bin/env bash
# igor-maj : la mise à jour assistée du portable. Rien ne se met à jour tout seul.
#
#   igor-maj              dans un terminal : montre ce qui change, demande confirmation, puis met à jour
#   igor-maj --verifier   regarde seulement si des mises à jour existent (ne change rien)
#   igor-maj --verifier --maintenant   le même relevé, sans attendre le lendemain (l'unité lancée par « Vérifier »)
#   igor-maj --avis       la notification locale, si le dernier relevé en annonce (lancée par un minuteur)
#
# Ce fichier n'est pas lancé tel quel sur le portable : maj.nix l'enveloppe, avec un PATH fixe et les chemins
# ci-dessous fixés (les variables IGOR_MAJ_* venues de la session sont alors ignorées). Elles ne servent qu'aux
# essais (bureau/tests/test_maj.py : de fausses commandes nix, nixos-rebuild, sudo, git).
#
# LES GARDE-FOUS :
#   - la mise à jour exige un terminal (une confirmation tapée au clavier) puis « sudo », qui demande le mot de
#     passe : ni le site ni le service d'Igor ne lancent cette commande ;
#   - tout ce qui est montré est construit AVANT, dans une copie, sans droit d'administrateur : tant que vous
#     n'avez pas confirmé, ni /etc/nixos ni le système ne sont touchés ;
#   - ce qui s'installe est ce qui a été montré : si les branches ont encore avancé entre-temps, le verrou
#     est remis comme avant et tout est montré et confirmé de nouveau (trois fois au plus) ;
#   - les adresses lues dans flake.lock ne sont suivies que si elles ont une forme ordinaire (https, noms simples).
set -u

# Rien de la session ne règle git : ses variables (protocoles permis, réécriture d'adresses, configuration
# glissée par l'environnement) sont retirées avant toute chose.
for variable in $(compgen -v GIT_); do unset "$variable"; done
unset variable

DOSSIER="${IGOR_MAJ_DOSSIER:-/etc/nixos}"
MACHINE="${IGOR_MAJ_MACHINE:-portable}"
ETAT="${IGOR_MAJ_ETAT:-}"                                 # où le relevé s'écrit (l'unité du système seulement)
RELEVE="${IGOR_MAJ_RELEVE:-/var/lib/igor-maj/etat.json}"  # où il se lit (--avis)
PAUSE="${IGOR_MAJ_PAUSE:-/run/igor-tunnel/pause}"
PROFIL="${IGOR_MAJ_PROFIL:-/nix/var/nix/profiles/system}"
COURANT="${IGOR_MAJ_COURANT:-/run/current-system}"
DEMARRE="${IGOR_MAJ_DEMARRE:-/run/booted-system}"
VERROU="$DOSSIER/flake.lock"
JOUR=86400
PAS_AVANT=72000 # un relevé réussi de moins de 20 heures n'est pas refait (une fois par jour au plus)

dire() { printf '%s\n' "$*"; }
erreur() { printf '%s\n' "$*" >&2; }

# ----- le relevé : les entrées du verrou ont-elles avancé sur leurs branches ? -----

# Une ligne par entrée DIRECTE du verrou (celles de votre flake.nix : NixOS, Igor) : nom, genre, propriétaire,
# dépôt, adresse, branche, révision verrouillée. Celles qui en dépendent (les entrées d'Igor lui-même, par
# exemple) sont figées par le verrou de leur dépôt et n'avancent qu'avec lui : elles ne sont pas regardées.
# Genre « figee » : figée sur un commit (« ?rev= »), elle ne bouge jamais. Genre « autre » : igor-maj ne sait pas
# la suivre (archive, autre forge…) ; elle sera dite « non vérifiée », jamais « à jour ».
# Une valeur vide devient « - » ; une valeur qui contient un blanc devient « ! », que tous les contrôles refusent.
entrees() {
    jq -r '
        .nodes as $n | ($n[.root].inputs // {}) | to_entries[]
        | select((.value | type) == "string") | {key: .key, value: ($n[.value] // {})}
        | (.value.original // {}) as $o
        | [.key,
           (if ($o.rev // null) != null then "figee" elif $o.type == "github" or $o.type == "git" then $o.type else "autre" end),
           ($o.owner // "-"), ($o.repo // "-"), ($o.url // "-"), ($o.ref // "-"), (.value.locked.rev // "-")]
        | map(tostring | if . == "" then "-" elif test("[[:space:]]") then "!" else . end) | @tsv' "$VERROU"
}

# Un nom simple, de 40 caractères au plus : la même borne que le service d'Igor, qui relit le relevé (etat.py).
simple() { printf '%s' "$1" | grep -Eqx '[A-Za-z0-9_][A-Za-z0-9._-]{0,39}'; }

# La révision de la branche, demandée au dépôt (rien n'est téléchargé ni écrit). Rien sur la sortie : inconnue.
revision_distante() {
    local adresse="$1" branche="$2" motifs
    case "$branche" in
        -) motifs=(HEAD) ;;
        refs/*) motifs=("$branche" "$branche^{}") ;;
        *) motifs=("refs/heads/$branche" "refs/tags/$branche" "refs/tags/$branche^{}") ;;
    esac
    GIT_TERMINAL_PROMPT=0 GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 GIT_ASKPASS=true \
        timeout 40 git -c protocol.allow=never -c protocol.https.allow=always -c http.followRedirects=false ls-remote -- "$adresse" "${motifs[@]}" 2> /dev/null \
        | awk -F'\t' '$2 ~ /\^\{\}$/ { p = $1 } $2 ~ /^refs\/heads\// { h = $1 } { a = $1 }
                      END { print (h != "" ? h : (p != "" ? p : a)) }'
}

# Remplit AVANCEES (les noms des entrées qui ont bougé), SUIVIES (le nombre d'entrées vérifiées) et NON_SUIVIES
# (le nombre d'entrées directes qu'on n'a pas su vérifier : elles empêchent de dire « à jour »). Échec (hors ligne,
# verrou illisible, réponse étrange, pause du tunnel commencée en chemin) : code 3, et l'on ne dit rien.
AVANCEES=()
SUIVIES=0
NON_SUIVIES=0
relever() {
    local liste nom genre proprio depot adresse branche rev distante
    [ -r "$VERROU" ] || return 3
    liste="$(entrees)" || return 3
    AVANCEES=()
    SUIVIES=0
    NON_SUIVIES=0
    while IFS=$'\t' read -r nom genre proprio depot adresse branche rev; do
        [ -n "$nom" ] || continue
        [ "$genre" != figee ] || continue
        NON_SUIVIES=$((NON_SUIVIES + 1)) # jusqu'à preuve du contraire
        simple "$nom" || continue
        printf '%s' "$rev" | grep -Eqx '[0-9a-f]{40}' || continue
        if [ "$genre" = github ]; then
            simple "$proprio" && printf '%s' "$depot" | grep -Eqx '[A-Za-z0-9_][A-Za-z0-9._-]{0,99}' || continue
            adresse="https://github.com/$proprio/$depot"
        elif [ "$genre" = git ]; then
            printf '%s' "$adresse" | grep -Eqx 'https://[A-Za-z0-9][A-Za-z0-9._/~+-]{2,200}' || continue
        else
            continue
        fi
        [ "$branche" = - ] || printf '%s' "$branche" | grep -Eqx '[A-Za-z0-9_][A-Za-z0-9._/-]{0,199}' || continue
        [ "$SUIVIES" -lt 40 ] || continue
        # Jamais à découvert : si la pause du coupe-circuit commence pendant le relevé, on s'arrête là.
        [ ! -e "$PAUSE" ] || return 3
        distante="$(revision_distante "$adresse" "$branche")"
        printf '%s' "$distante" | grep -Eqx '[0-9a-f]{40}' || return 3
        NON_SUIVIES=$((NON_SUIVIES - 1))
        SUIVIES=$((SUIVIES + 1))
        [ "$distante" = "$rev" ] || AVANCEES+=("$nom")
    done <<< "$liste"
    [ "$SUIVIES" -gt 0 ] || return 3
    return 0
}

empreinte() { sha256sum "$VERROU" 2> /dev/null | cut -d' ' -f1; }

# Le fichier d'état : écrit entier puis renommé, lisible de tous, modifiable par le seul compte du relevé.
ecrire_etat() { # verifie depuis empreinte non-suivies noms…
    local verifie="$1" depuis="$2" marque="$3" non_suivies="$4"
    shift 4
    umask 022
    jq -cn --argjson verifie "$verifie" --argjson depuis "$depuis" --arg verrou "$marque" --argjson non "$non_suivies" \
        '{version: 1, verifie: $verifie, depuis: $depuis, entrees: $ARGS.positional, nonSuivies: $non, verrou: $verrou}' --args "$@" \
        > "$ETAT.nouveau.$$" && mv -f "$ETAT.nouveau.$$" "$ETAT" # $$ : le relevé du jour et celui demandé peuvent se croiser
}

# Du relevé précédent : « verifie depuis verrou nombre » ("-" : rien).
ancien_etat() {
    jq -r 'select(.version == 1) | [(.verifie // "-"), (.depuis // "-"), (.verrou // "-"), (.entrees | length)] | map(tostring) | join(" ")' "$1" 2> /dev/null
}

verifier() { # [oui] : même si le dernier relevé est récent
    local forcer="${1:-}" maintenant marque verifie="-" depuis="-" verrou="-" nombre=0 code
    maintenant="$(date +%s)"
    marque="$(empreinte)"
    if [ -n "$ETAT" ] && [ -f "$ETAT" ]; then
        read -r verifie depuis verrou nombre <<< "$(ancien_etat "$ETAT")"
        # Une fois par jour au plus : un relevé réussi, récent, du même verrou, n'est pas refait.
        if [ -z "$forcer" ] && [ "${verrou:-}" = "$marque" ] && printf '%s' "${verifie:-}" | grep -Eqx '[0-9]{1,12}' \
            && [ $((maintenant - verifie)) -ge 0 ] && [ $((maintenant - verifie)) -lt "$PAS_AVANT" ]; then
            return 0
        fi
    fi
    # Pendant la pause du coupe-circuit, rien n'est vérifié : la question sortirait hors tunnel.
    if [ -e "$PAUSE" ]; then
        [ -n "$ETAT" ] || erreur "Le coupe-circuit est en pause : rien n'est vérifié (la question sortirait hors tunnel). Après « igor-tunnel reprise » : igor-maj --verifier"
        return 3
    fi
    relever
    code=$?
    if [ $code -ne 0 ]; then
        # Hors ligne ou erreur : silence. L'état reste ce qu'il était… sauf si le verrou a changé depuis (une mise
        # à jour faite entre-temps) : ce qu'il annonçait ne vaut plus, on n'annonce plus rien.
        if [ -n "$ETAT" ] && [ -f "$ETAT" ] && [ -n "$marque" ] && [ "${verrou:-}" != "$marque" ]; then
            ecrire_etat null null "$marque" 0
        fi
        [ -n "$ETAT" ] || erreur "La vérification n'a pas pu se faire (pas de réseau, « $VERROU » illisible, ou aucune entrée qu'igor-maj sache suivre) : rien n'est dit."
        return 3
    fi
    if [ ${#AVANCEES[@]} -eq 0 ]; then
        [ -z "$ETAT" ] || ecrire_etat "$maintenant" null "$marque" "$NON_SUIVIES"
        if [ "$NON_SUIVIES" -gt 0 ]; then
            dire "Aucune des $SUIVIES entrées suivies n'a avancé, mais $NON_SUIVIES entrée(s) du verrou n'ont pas pu être vérifiées"
            dire "(igor-maj ne sait suivre que les dépôts git en https) : on ne peut pas dire « à jour »."
        else
            dire "À jour : aucune des $SUIVIES entrées suivies n'a avancé."
        fi
        return 0
    fi
    if [ -n "$ETAT" ]; then
        # La date de première détection se garde tant qu'il reste quelque chose à prendre.
        if ! printf '%s' "${depuis:-}" | grep -Eqx '[0-9]{1,12}' || [ "${nombre:-0}" = 0 ] || [ "${verrou:-}" != "$marque" ]; then depuis="$maintenant"; fi
        ecrire_etat "$maintenant" "$depuis" "$marque" "$NON_SUIVIES" "${AVANCEES[@]}"
    fi
    local noms
    noms="$(printf '%s, ' "${AVANCEES[@]}")"
    dire "Des mises à jour sont disponibles : ${noms%, }."
    [ "$NON_SUIVIES" -eq 0 ] || dire "($NON_SUIVIES autre(s) entrée(s) du verrou n'ont pas pu être vérifiées.)"
    dire "Pour voir ce qu'elles changent, puis les installer si vous le voulez : igor-maj"
    return 0
}

# ----- la notification locale -----

jours() { # depuis maintenant
    echo $((($2 - $1) / JOUR))
}

phrase_jours() {
    case "$1" in
        0) dire "Depuis aujourd'hui" ;;
        1) dire "Depuis 1 jour" ;;
        *) dire "Depuis $1 jours" ;;
    esac
}

avis() {
    local verifie depuis verrou nombre maintenant temoin
    [ -f "$RELEVE" ] && [ ! -L "$RELEVE" ] || return 0
    read -r verifie depuis verrou nombre <<< "$(ancien_etat "$RELEVE")"
    printf '%s' "${depuis:-}" | grep -Eqx '[0-9]{1,12}' || return 0
    [ "${nombre:-0}" -gt 0 ] 2> /dev/null || return 0
    # Le verrou a changé depuis le relevé (une mise à jour faite entre-temps) : pas de fausse alerte.
    [ "${verrou:-}" = "$(empreinte)" ] || return 0
    maintenant="$(date +%s)"
    [ "$maintenant" -ge "$depuis" ] || return 0
    # Une fois par jour au plus dans la session.
    temoin="${XDG_RUNTIME_DIR:-}/igor-maj-avis"
    if [ -n "${XDG_RUNTIME_DIR:-}" ]; then
        if [ -f "$temoin" ] && [ ! -L "$temoin" ] && [ $((maintenant - $(date -r "$temoin" +%s))) -lt "$PAS_AVANT" ]; then return 0; fi
        rm -f "$temoin"
        : > "$temoin"
    fi
    notify-send -a "Igor · système" "Mises à jour disponibles" "$(phrase_jours "$(jours "$depuis" "$maintenant")")" 2> /dev/null || true
    return 0
}

# ----- la mise à jour -----

confirmer() {
    local reponse=""
    printf '%s [o/N] ' "$1"
    read -r reponse || reponse=""
    case "$reponse" in o | O | oui | Oui | OUI) return 0 ;; esac
    return 1
}

# Les entrées dont le verrou avance, de l'ancien au nouveau : « nom : abc1234 (2026-12-01) → def5678 (2026-12-26) ».
avancees() {
    jq -rn --slurpfile a "$1" --slurpfile n "$2" '
        def jour: if type == "number" then strftime("%Y-%m-%d") else "date inconnue" end;
        def marque: (.locked.rev // .locked.narHash // "?") | tostring | sub("^sha256-"; "") | .[0:7];
        $n[0].nodes | to_entries[]
        | select((.value.locked | type) == "object")
        | . as $e | ($a[0].nodes[$e.key] // null) as $v
        | select($v == null or $v.locked != $e.value.locked)
        | "  \($e.key | gsub("[^A-Za-z0-9._-]"; "?")) : " + (if $v == null then "nouvelle entrée" else "\($v | marque) (\($v.locked.lastModified | jour))" end)
          + " → \($e.value | marque) (\($e.value.locked.lastModified | jour))"'
}

version() { readlink "$PROFIL" 2> /dev/null | sed -n 's/^.*system-\([0-9][0-9]*\)-link$/\1/p'; }

# Le noyau (et ce qui va avec) de deux systèmes est-il le même ? Sinon, un redémarrage est conseillé.
meme_noyau() {
    local f
    for f in kernel initrd kernel-modules; do
        [ "$(readlink -f "$1/$f")" = "$(readlink -f "$2/$f")" ] || return 1
    done
    return 0
}

# La révision de chaque dépôt GitHub du verrou, demandée au dépôt lui-même (git) et donnée à Nix. Sans cela, Nix la
# demande à api.github.com, limitée à soixante questions par heure et par adresse : derrière un VPN partagé, elle refuse
# souvent, et Nix garde alors l'ancien état comme si rien n'avait avancé. Le verrou écrit est le même.
# Remplit EPINGLES ; échec : une branche n'a pas pu être lue.
EPINGLES=()
epingler() {
    local liste nom proprio depot branche sous distante
    EPINGLES=()
    liste="$(jq -r '
        .nodes as $n | ($n[.root].inputs // {}) | to_entries[]
        | select((.value | type) == "string") | {key: .key, o: ($n[.value].original // {})}
        | select(.o.type == "github" and (.o.rev // null) == null and (.o.host // null) == null)
        | [.key, (.o.owner // "-"), (.o.repo // "-"), (.o.ref // "-"), (.o.dir // "-")]
        | map(tostring | if . == "" then "-" elif test("[[:space:]]") then "!" else . end) | @tsv' "$VERROU")" || return 1
    while IFS=$'\t' read -r nom proprio depot branche sous; do
        # Une forme inattendue est laissée à Nix, comme avant.
        simple "$nom" && simple "$proprio" && printf '%s' "$depot" | grep -Eqx '[A-Za-z0-9_][A-Za-z0-9._-]{0,99}' || continue
        [ "$branche" = - ] || printf '%s' "$branche" | grep -Eqx '[A-Za-z0-9_][A-Za-z0-9._/-]{0,199}' || continue
        [ "$sous" = - ] || printf '%s' "$sous" | grep -Eqx '[A-Za-z0-9_][A-Za-z0-9._/-]{0,99}' || continue
        distante="$(revision_distante "https://github.com/$proprio/$depot" "$branche")"
        printf '%s' "$distante" | grep -Eqx '[0-9a-f]{40}' || return 1
        [ "$sous" = - ] && sous="" || sous="?dir=$sous"
        EPINGLES+=(--override-input "$nom" "github:$proprio/$depot/$distante$sous")
    done <<< "$liste"
    return 0
}

SUDO_DEMANDE=""
TOUR=1 # les branches peuvent avancer pendant la préparation : on recommence, trois fois au plus
mettre_a_jour() {
    local travail copie liste nouveau avant apres ancien pause_dite=""
    if [ ! -t 0 ]; then
        erreur "igor-maj se lance dans un terminal : il montre ce qui change et attend votre confirmation au clavier."
        return 2
    fi
    if [ "$(id -u)" = 0 ]; then
        erreur "Lancez igor-maj avec votre compte, sans sudo : il demandera lui-même le mot de passe au moment d'installer."
        return 2
    fi
    [ -r "$VERROU" ] || { erreur "« $VERROU » est introuvable ou illisible : ce portable n'est pas installé comme le guide le décrit."; return 1; }

    dire "Mise à jour du portable (NixOS et le bureau d'Igor). Rien n'est installé avant votre confirmation."
    dire ""
    if [ -e "$PAUSE" ]; then
        dire "ATTENTION : le coupe-circuit est en pause (igor-tunnel etat). La mise à jour sortirait À DÉCOUVERT, sans"
        dire "le tunnel de la maison : le réseau où vous êtes verrait ce que ce portable télécharge."
        dire "Pour la faire par le tunnel : répondez non, puis « igor-tunnel reprise »."
        confirmer "Continuer quand même, hors tunnel ?" || { dire "Rien n'est changé."; return 1; }
        pause_dite=oui
        dire ""
    fi

    # La copie de travail : dans le dossier de la session (en mémoire, vidé à la fermeture) plutôt que dans /tmp.
    travail="$(mktemp -d -p "${XDG_RUNTIME_DIR:-${TMPDIR:-/tmp}}" igor-maj.XXXXXXXX)" || return 1
    # À la sortie, quelle qu'elle soit : la copie est effacée, et l'autorisation de sudo est rendue (sans cela, toute
    # commande « sudo » tapée ensuite dans ce terminal passerait sans mot de passe pendant quelques minutes).
    # shellcheck disable=SC2064
    trap "rm -rf '$travail'; [ -z \"\$SUDO_DEMANDE\" ] || sudo -k" EXIT
    copie="$travail/nixos"
    mkdir "$copie" && cp -R "$DOSSIER/." "$copie/" || { erreur "« $DOSSIER » n'a pas pu être copié pour la préparation. Rien n'est changé."; return 1; }

    dire "1. Ce qui avance (les branches suivies par $VERROU) :"
    epingler || { erreur "Le dernier état des branches n'a pas pu être lu chez GitHub (réseau ?). Rien n'est changé."; return 1; }
    nix flake update --flake "$copie" "${EPINGLES[@]}" || { erreur "Le dernier état des branches n'a pas pu être pris (réseau ?). Rien n'est changé."; return 1; }
    liste="$(avancees "$VERROU" "$copie/flake.lock")" || { erreur "Le nouveau verrou est illisible. Rien n'est changé."; return 1; }
    if [ -n "$liste" ]; then
        dire "$liste"
    else
        dire "  rien : le verrou est déjà au dernier état de ses branches."
    fi
    dire ""

    dire "2. Construction du nouveau système (dans une copie : rien n'est encore installé)…"
    nouveau="$(nix build --no-link --print-out-paths "$copie#nixosConfigurations.$MACHINE.config.system.build.toplevel")"
    # shellcheck disable=SC2181
    if [ $? -ne 0 ] || [ -z "$nouveau" ] || [ ! -e "$nouveau" ]; then
        erreur ""
        erreur "La construction a échoué (l'erreur est au-dessus, telle quelle). RIEN n'est changé : ni $DOSSIER, ni le"
        erreur "système en service (version $(version))."
        return 1
    fi
    if [ "$(readlink -f "$nouveau")" = "$(readlink -f "$COURANT")" ]; then
        dire ""
        dire "Le système est à jour : ce qui serait construit est déjà la version $(version) en service. Rien n'est changé."
        return 0
    fi
    [ -n "$liste" ] || dire "(Le verrou n'avance pas, mais le système construit diffère de celui en service : un changement dans vos fichiers, ou une mise à jour restée en chemin.)"
    dire ""

    dire "3. Ce qui change dans le système (de la version en service à la nouvelle) :"
    nvd diff "$COURANT" "$nouveau" || nix store diff-closures "$COURANT" "$nouveau" || dire "  (le détail n'a pas pu être calculé)"
    dire ""
    meme_noyau "$DEMARRE" "$nouveau" || dire "Le noyau change : un redémarrage sera conseillé après l'installation."
    dire "Cette mise à jour prend aussi la dernière version du bureau d'Igor sur la branche principale de son dépôt,"
    dire "et l'installe avec les droits d'administrateur. La version en service reste proposée au démarrage."
    confirmer "Installer cette mise à jour ?" || { dire "Rien n'est changé."; return 1; }
    dire ""

    # La pause du coupe-circuit a pu commencer pendant la préparation : la même question, avant d'installer.
    if [ -z "$pause_dite" ] && [ -e "$PAUSE" ]; then
        dire "ATTENTION : le coupe-circuit vient d'être mis en pause. L'installation sortirait À DÉCOUVERT, sans le tunnel."
        confirmer "Continuer quand même, hors tunnel ?" || { dire "Rien n'est changé."; return 1; }
        dire ""
    fi

    # « sudo -H » : root travaille avec son propre dossier personnel, pas avec les réglages (git, nix) de votre compte.
    dire "4. Installation. Le système demande votre mot de passe (sudo)."
    avant="$(version)"
    ancien="$(cat "$VERROU")" # à remettre si les branches ont encore avancé
    SUDO_DEMANDE=oui
    # Les révisions montrées, telles quelles : une fusion faite entre-temps attendra la prochaine mise à jour.
    dire "\$ cd $DOSSIER && sudo -H nix flake update ${EPINGLES[*]}"
    (cd "$DOSSIER" && sudo -H nix flake update "${EPINGLES[@]}") || {
        erreur ""
        erreur "Le verrou n'a pas pu être mis à jour (l'erreur est au-dessus). Le système n'est pas changé : version $(version) en service."
        return 1
    }
    if ! cmp -s "$VERROU" "$copie/flake.lock"; then
        # Une entrée que git n'a pas fixée (une archive, une autre forge) a avancé entre-temps. C'est root, et lui seul, qui demande l'état des
        # branches : on n'installe donc pas le verrou de la copie, qu'un programme de la session pourrait modifier.
        dire ""
        if ! printf '%s\n' "$ancien" | sudo -H tee "$VERROU" > /dev/null || [ "$(cat "$VERROU")" != "$ancien" ]; then
            erreur "Les branches ont encore avancé pendant la préparation, et l'ancien $VERROU n'a pas pu être remis."
            erreur "Le SYSTÈME n'est pas changé (version $(version) en service), MAIS ce fichier porte un état que vous n'avez"
            erreur "pas vu : toute reconstruction (« sudo nixos-rebuild switch… ») l'installerait. Relancez igor-maj pour le voir."
            return 1
        fi
        sudo -k # la préparation qui suit peut durer : pas d'autorisation ouverte pendant ce temps
        SUDO_DEMANDE=""
        rm -rf "$travail"
        if [ "$TOUR" -ge 3 ]; then
            erreur "Les branches avancent sans cesse (trois fois de suite pendant la préparation). Rien n'est changé : version"
            erreur "$(version) en service, et $VERROU est comme avant. Relancez igor-maj dans quelques minutes."
            return 1
        fi
        TOUR=$((TOUR + 1))
        dire "Les branches ont avancé pendant la préparation : ce qui s'installerait n'est plus ce qui vous a été montré."
        dire "Rien n'est changé. On recommence avec leur dernier état, et vous confirmerez de nouveau."
        dire ""
        mettre_a_jour
        return
    fi
    dire "\$ sudo -H nixos-rebuild switch --flake $DOSSIER#$MACHINE"
    if ! sudo -H nixos-rebuild switch --flake "$DOSSIER#$MACHINE"; then
        apres="$(version)"
        erreur ""
        erreur "nixos-rebuild a échoué : son message est au-dessus, tel quel."
        if [ "$apres" = "$avant" ]; then
            erreur "Le système n'est pas changé : version $apres en service. ($VERROU, lui, est à jour.)"
        else
            erreur "Attention : la version $apres a été créée mais sa mise en service a échoué en chemin. Voir « Revenir en"
            erreur "arrière » dans le guide (la version $avant reste proposée au démarrage)."
        fi
        return 1
    fi
    dire ""
    # Le système mis en service est-il bien celui qui a été construit et montré ?
    if [ "$(readlink -f "$COURANT")" != "$(readlink -f "$nouveau")" ]; then
        erreur "ATTENTION : la version $(version) est en service, mais ce n'est PAS le système qui vous a été montré :"
        erreur "  montré  : $(readlink -f "$nouveau")"
        erreur "  installé : $(readlink -f "$COURANT")"
        erreur "Quelque chose a changé entre la préparation et l'installation (un fichier de $DOSSIER, par exemple)."
        erreur "Pour comparer : nvd diff $(readlink -f "$nouveau") $COURANT ; pour revenir à la version $avant : voir"
        erreur "« Revenir en arrière » dans le guide."
        return 1
    fi
    dire "Version $(version) en service : c'est bien le système qui vous a été montré."
    if meme_noyau "$DEMARRE" "$COURANT"; then
        dire "Pas besoin de redémarrer."
    else
        dire "Un redémarrage est conseillé : le noyau a changé, et l'ancien tourne jusqu'au prochain démarrage."
    fi
    return 0
}

case "${1:-}" in
    "") [ $# -eq 0 ] || { erreur "Usage : igor-maj [--verifier]"; exit 2; }
        mettre_a_jour ;;
    --verifier)
        if [ $# -eq 2 ] && [ "$2" = --maintenant ]; then verifier oui
        elif [ $# -eq 1 ]; then verifier
        else erreur "Usage : igor-maj [--verifier]"; exit 2; fi ;;
    --avis) [ $# -eq 1 ] || exit 2
        avis ;;
    *) erreur "Usage : igor-maj              montre ce qui change, demande confirmation, met à jour"
        erreur "        igor-maj --verifier   regarde seulement si des mises à jour existent"
        exit 2 ;;
esac
