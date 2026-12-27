#!/usr/bin/env bash
# L'état du tunnel de la maison, visible en permanence : le cadenas de la barre et deux notifications.
#
#   igor-tunnel-etat --releve   (unité du système) regarde le tunnel toutes les 5 s et écrit un petit fichier d'état
#   igor-tunnel-etat --avis     (unité de votre session) lit ce fichier et envoie les notifications
#
# Ce fichier n'est pas lancé tel quel : tunnel-etat.nix l'enveloppe, avec un PATH fixe et les chemins fixés (les
# variables IGOR_TUNNEL_* ne servent qu'aux essais, bureau/tests/test_tunnel_etat.py, avec de faux « wg »,
# « notify-send » et « date »).
#
# LE RELEVÉ ne fait que LIRE (« wg show maison latest-handshakes », qui demande un droit du système : d'où l'unité)
# et n'écrit qu'un fichier, lisible de tous : ni clé, ni adresse, seulement « monte » ou « essai » et deux heures.
#   monte : l'interface existe et la maison a répondu il y a moins de 200 secondes (WireGuard refait sa poignée de
#           main toutes les deux minutes tant que du trafic passe) ;
#   essai : l'interface manque, ou la maison n'a pas répondu depuis plus longtemps.
# LIMITE : sur un tunnel sans aucun trafic et sans « PersistentKeepalive », la poignée de main vieillit alors que
# tout va bien : le cadenas dirait « Connexion… ». Écrivez « PersistentKeepalive = 25 » dans votre fichier wg-quick.
# La pause (« igor-tunnel pause ») n'est pas son affaire : elle a son propre fichier, que la barre lit aussi.
set -u

NOM="${IGOR_TUNNEL_NOM:-maison}"
ETAT="${IGOR_TUNNEL_ETAT:-/run/igor-tunnel-etat/etat}"
PAUSE="${IGOR_TUNNEL_PAUSE:-/run/igor-tunnel/pause}"
PAS="${IGOR_TUNNEL_PAS:-5}"          # secondes entre deux regards
TOURS="${IGOR_TUNNEL_TOURS:-0}"      # 0 : sans fin (les essais en demandent quelques-uns)
FRAIS=200                            # une poignée de main plus vieille : le tunnel ne répond plus
PATIENCE=30                          # secondes d'essai avant de dire « n'arrive pas à se connecter »
PERIME=30                            # un relevé plus vieux n'est plus cru

maintenant() { date +%s; }

# ----- le relevé (système) -----

# « monte » si une poignée de main récente existe, sinon « essai ».
regarder() {
    local m recente
    m="$(maintenant)"
    # Une ligne par pair : « clé, heure de la dernière poignée de main » (0 : jamais).
    recente="$(wg show "$NOM" latest-handshakes 2> /dev/null | awk '$2 ~ /^[0-9]+$/ && $2 > max { max = $2 } END { print max + 0 }')"
    if printf '%s' "$recente" | grep -Eqx '[0-9]{1,12}' && [ "$recente" -gt 0 ] && [ $((m - recente)) -lt "$FRAIS" ] && [ $((m - recente)) -gt -60 ]; then
        echo monte
    else
        echo essai
    fi
}

releve() {
    local etat ancien="" depuis m tour=0
    depuis="$(maintenant)"
    umask 022
    while :; do
        etat="$(regarder)"
        m="$(maintenant)"
        if [ "$etat" != "$ancien" ]; then depuis="$m"; ancien="$etat"; fi
        # Écrit entier puis renommé : la barre ne lit jamais un fichier à moitié écrit.
        printf 'etat=%s\ndepuis=%s\nreleve=%s\n' "$etat" "$depuis" "$m" > "$ETAT.nouveau" && mv -f "$ETAT.nouveau" "$ETAT" \
            || { echo "igor-tunnel-etat : « $ETAT » ne peut pas être écrit." >&2; exit 1; }
        tour=$((tour + 1))
        [ "$TOURS" -eq 0 ] || [ "$tour" -lt "$TOURS" ] || break
        sleep "$PAS"
    done
}

# ----- l'avis (session) -----

champ() { sed -n "s/^$1=\\([a-z0-9]\\{1,12\\}\\)\$/\\1/p" "$ETAT" 2> /dev/null | head -n 1; }

dire() { notify-send -a "Igor · système" "$@" 2> /dev/null || true; }

# Un épisode = une suite ininterrompue du même état. Une notification par épisode au plus :
#   « connecté » à la première connexion vue dans la session, et à chaque retour après une coupure ou une pause ;
#   « n'arrive pas à se connecter » si l'essai dure plus de 30 secondes, une seule fois, puis silence.
avis() {
    local etat depuis releve m dernier="" prevenu="" tour=0
    while :; do
        m="$(maintenant)"
        etat="$(champ etat)"
        depuis="$(champ depuis)"
        releve="$(champ releve)"
        if [ -e "$PAUSE" ]; then
            # La pause a sa propre notification (igor-tunnel pause) ; au retour, « connecté » sera redit.
            dernier=pause
            prevenu=""
        elif printf '%s' "$releve" | grep -Eqx '[0-9]{1,12}' && [ $((m - releve)) -lt "$PERIME" ] && [ $((m - releve)) -gt -"$PERIME" ]; then
            case "$etat" in
                monte)
                    if [ "$dernier" != monte ]; then
                        dire "Tunnel de la maison connecté" "Tout ce qui sort du portable passe par la maison."
                    fi
                    dernier=monte
                    prevenu="" ;;
                essai)
                    if [ -z "$prevenu" ] && printf '%s' "$depuis" | grep -Eqx '[0-9]{1,12}' && [ $((m - depuis)) -ge "$PATIENCE" ]; then
                        dire -u critical "Le tunnel n'arrive pas à se connecter" "Sans lui, rien ne sort du portable (c'est voulu). Portail d'un Wi-Fi : igor-portail. Panne de la maison : igor-tunnel pause."
                        prevenu=oui
                    fi
                    dernier=essai ;;
            esac
        fi
        # (Relevé absent ou périmé : on ne dit rien, on attend.)
        tour=$((tour + 1))
        [ "$TOURS" -eq 0 ] || [ "$tour" -lt "$TOURS" ] || break
        sleep "$PAS"
    done
}

case "${1:-}" in
    --releve) [ $# -eq 1 ] || exit 2
        releve ;;
    --avis) [ $# -eq 1 ] || exit 2
        avis ;;
    *) echo "Usage : igor-tunnel-etat --releve | --avis" >&2
        exit 2 ;;
esac
