#!/usr/bin/env bash
# Essai du branchement de la fenêtre « Maison » dans le module, sans portable :
#   1. Hyprland : Super + M lance la commande fixe « igor-fenetre maison », Super + G « igor-fenetre pages » (la
#      fenêtre « Igor »), Super + X « igor-fenetre explorer », Super + Maj + Entrée
#      « igor-fenetre homelab --terminal », les règles de fenêtre sont là ;
#   2. la commande construite par le module : gabarit entièrement rempli, cloison complète, bac à sable jamais coupé ;
#   3. la page du paquet est celle du dépôt, et son moteur est à jour du moteur du mur ;
#   4. une sonde lancée dans LA cloison construite (chemins du magasin) n'y voit ni réseau ni dossier personnel.
# À lancer depuis bureau/ :   bash nixos/essai-fenetre.sh
# Ce que cet essai ne dit pas : les fenêtres elles-mêmes (voir fenetre/banc/banc.sh et banc-pages.sh, même gabarit,
# chemins du dépôt ; la cloison de la fenêtre « Igor » n'est sondée que là),
# la carte graphique à travers la cloison, Hyprland en vrai (le raccourci, le retour au premier plan).
set -u
cd "$(dirname "$0")/.."
machine="path:$PWD#nixosConfigurations.exemple.config"
code=0
rate() { echo "ÉCHEC : $1"; code=1; }

lua="$(nix eval --raw "$machine.environment.etc.\"igor/hyprland.lua\".text")" || exit 1
echo "$lua" | grep -qE '^ *local maison = "/nix/store/[a-z0-9]+-igor-fenetre/bin/igor-fenetre maison"$' || rate "Super + M ne lance pas la commande fixe"
# Super + M est lié deux fois plutôt qu'une : d'abord en ramenant la fenêtre déjà ouverte (Hyprland la cherche lui-même),
# et, si cette écriture était refusée, par le simple lancement. Dans les deux cas, la même commande fixe part.
echo "$lua" | grep -q 'hl.get_window("class:^igor-maison\$")' || rate "Super + M ne cherche pas la fenêtre déjà ouverte"
[ "$(echo "$lua" | grep -c 'hl.exec_cmd(maison)')" = 1 ] || rate "Super + M, fenêtre retrouvée ou non, doit lancer la commande fixe"
echo "$lua" | grep -qE '^ *if not ramene then hl\.bind\("SUPER \+ M", lancer\(maison\)\) end$' || rate "Super + M n'a pas de liaison de secours"
# Les permissions de Hyprland : la fenêtre (son interprète Python, son moteur web) ne capture ni l'écran ni la position
# du pointeur ; ces refus sont écrits AVANT les lignes « tout le reste comme avant », et la mise en vigueur vient en dernier.
ligne() { echo "$lua" | grep -n -m1 -- "$1" | cut -d: -f1; }
refus="$(ligne 'type = sorte, mode = "deny"')"; reste="$(ligne 'binary = ".\*", type = sorte, mode = "allow"')"; vigueur="$(ligne 'enforce_permissions = true')"
[ -n "$refus" ] && [ -n "$reste" ] && [ -n "$vigueur" ] && [ "$refus" -lt "$reste" ] && [ "$reste" -lt "$vigueur" ] || rate "les permissions de Hyprland manquent ou sont dans le mauvais ordre ($refus, $reste, $vigueur)"
interprete="$(echo "$lua" | grep -m1 -oE '"/nix/store/[a-z0-9]+-python3-[^"]*"')"
[ -n "$interprete" ] || rate "le refus de capture ne vise pas l'interprète de la fenêtre"
echo "$lua" | grep -q 'libexec/QtWebEngineProcess' || rate "le refus de capture ne vise pas le moteur web"
# Sans la fenêtre, ou sans ses permissions : rien de tout cela (Hyprland reste comme il était).
for sans in 'maison.enable = false' 'maison.permissions = false'; do
    autre="$(nix eval --raw --impure --expr "((builtins.getFlake \"path:$PWD\").nixosConfigurations.exemple.extendModules { modules = [ { igor.bureau.$sans; } ]; }).config.environment.etc.\"igor/hyprland.lua\".text")" || rate "la machine d'exemple ne s'évalue plus avec « $sans »"
    echo "$autre" | grep -q 'enforce_permissions\|hl.permission' && rate "avec « $sans », des permissions restent posées"
done
[ "$(echo "$lua" | grep -c 'igor-fenetre')" = 4 ] || rate "« igor-fenetre » est écrit ailleurs que dans les quatre commandes fixes"
# La fenêtre « Igor » : Super + G, une commande fixe elle aussi, sa règle de fenêtre ; rien sans elle.
echo "$lua" | grep -qE '^ *local pages = "/nix/store/[a-z0-9]+-igor-fenetre/bin/igor-fenetre pages"$' || rate "Super + G ne lance pas la commande fixe"
echo "$lua" | grep -q 'hl.get_window("class:^igor-pages\$")' || rate "Super + G ne cherche pas la fenêtre déjà ouverte"
[ "$(echo "$lua" | grep -c 'hl.exec_cmd(pages)')" = 1 ] || rate "Super + G, fenêtre retrouvée ou non, doit lancer la commande fixe"
echo "$lua" | grep -qE '^ *if not ramenee then hl\.bind\("SUPER \+ G", lancer\(pages\)\) end$' || rate "Super + G n'a pas de liaison de secours"
echo "$lua" | grep -q 'match = { class = "^igor-pages\$" }' || rate "la règle de la fenêtre Igor manque"
[ "$(echo "$lua" | grep -c '"SUPER + G"')" = 2 ] || rate "Super + G est lié ailleurs"
for sans in 'pages.enable = false' 'maison.enable = false'; do
    autre="$(nix eval --raw --impure --expr "((builtins.getFlake \"path:$PWD\").nixosConfigurations.exemple.extendModules { modules = [ { igor.bureau.$sans; } ]; }).config.environment.etc.\"igor/hyprland.lua\".text")" || rate "la machine d'exemple ne s'évalue plus avec « $sans »"
    echo "$autre" | grep -q 'igor-pages\|SUPER + G' && rate "avec « $sans », la fenêtre Igor reste branchée"
done
# La fenêtre « Explorer » : Super + X, de même ; sans elle, ni raccourci ni commande.
echo "$lua" | grep -qE '^ *local explorer = "/nix/store/[a-z0-9]+-igor-fenetre/bin/igor-fenetre explorer"$' || rate "Super + X ne lance pas la commande fixe"
echo "$lua" | grep -q 'hl.get_window("class:^igor-explorer\$")' || rate "Super + X ne cherche pas la fenêtre déjà ouverte"
echo "$lua" | grep -qE '^ *if not rappelee then hl\.bind\("SUPER \+ X", lancer\(explorer\)\) end$' || rate "Super + X n'a pas de liaison de secours"
echo "$lua" | grep -q 'match = { class = "^igor-explorer\$" }' || rate "la règle de la fenêtre Explorer manque"
[ "$(echo "$lua" | grep -c '"SUPER + X"')" = 2 ] || rate "Super + X est lié ailleurs"
for sans in 'explorer.enable = false' 'maison.enable = false'; do
    autre="$(nix eval --raw --impure --expr "((builtins.getFlake \"path:$PWD\").nixosConfigurations.exemple.extendModules { modules = [ { igor.bureau.$sans; } ]; }).config.environment.etc.\"igor/hyprland.lua\".text")" || rate "la machine d'exemple ne s'évalue pas avec « $sans »"
    echo "$autre" | grep -q 'igor-explorer\|SUPER + X' && rate "avec « $sans », la fenêtre Explorer reste branchée"
done
# La fenêtre « Homelab » : Super + Maj + Entrée, sur son terminal ; elle s'ouvre agrandie ; sans le programme des fenêtres, rien.
echo "$lua" | grep -qE '^ *local homelab = "/nix/store/[a-z0-9]+-igor-fenetre/bin/igor-fenetre homelab --terminal"$' || rate "Super + Maj + Entrée ne lance pas la commande fixe"
echo "$lua" | grep -q 'hl.get_window("class:^igor-homelab\$")' || rate "Super + Maj + Entrée ne cherche pas la fenêtre déjà ouverte"
echo "$lua" | grep -q 'match = { class = "^igor-homelab\$" }, maximize = true' || rate "la règle de la fenêtre Homelab manque"
[ "$(echo "$lua" | grep -c '"SUPER + SHIFT + Return"')" = 2 ] || rate "Super + Maj + Entrée est lié ailleurs"
avec() { nix eval --json --impure --expr "((builtins.getFlake \"path:$PWD\").nixosConfigurations.exemple.extendModules { modules = [ { $1 } ]; }).config.$2" "${@:3}"; }
avec 'igor.bureau.maison.enable = false;' 'environment.etc."igor/hyprland.lua".text' | grep -q 'igor-homelab\|SHIFT + Return' && rate "sans fenêtres, Homelab reste branchée"
# Les terminaux : allumés d'office avec le bureau, éteints d'une ligne ; la prise n'écoute que l'interprète de la fenêtre.
[ "$(nix eval "$machine.igor.poste.enable")" = true ] && [ "$(avec 'igor.poste.enable = false;' igor.poste.enable)" = false ] || rate "igor.poste.enable ne suit pas le bureau, ou ne s'éteint pas"
avec 'igor.poste.enable = false;' 'systemd.user.services' --apply builtins.attrNames 2>/dev/null | grep -q '"igor-poste"' && rate "éteint, le service des terminaux reste"
reel="$(nix eval --json "$machine.systemd.user.services.igor-poste.serviceConfig.Environment" | grep -oE 'IGOR_POSTE_FENETRE=/nix/store/[^"]+' | cut -d= -f2)"
# « Prendre une photo » : l'unité guette le dossier d'attente du service, et sa commande construite range la photo.
[ "$(nix eval --raw "$machine.systemd.user.paths.igor-photo.pathConfig.DirectoryNotEmpty")" = "%t/igor/photos" ] || rate "les photos de la caméra ne sont rangées par personne"
photo="$(nix eval --raw "$machine.systemd.user.services.igor-photo.serviceConfig.ExecStart")"
nix build --no-link "path:$PWD#nixosConfigurations.exemple.config.systemd.user.services.igor-photo.serviceConfig.ExecStart" 2>/dev/null || nix-store -r "$(dirname "$(dirname "$photo")")" >/dev/null 2>&1 || nix eval --raw "$machine.systemd.user.services.igor-photo.serviceConfig.ExecStart" --apply 'x: builtins.seq (builtins.readDir (dirOf x)) x' >/dev/null || rate "la commande des photos ne se construit pas"
essai="$(mktemp -d)"; mkdir -p "$essai/run/igor/photos" "$essai/moi/Images/Caméra"
printf neuve > "$essai/run/igor/photos/2026-12-29-101500.jpg"; printf autre > "$essai/run/igor/photos/2026-12-29-101600.jpg"; printf ancienne > "$essai/moi/Images/Caméra/2026-12-29-101600.jpg"
ln -s /etc/passwd "$essai/run/igor/photos/2026-12-29-101700.jpg"; printf x > "$essai/run/igor/photos/note.txt"
env -i HOME="$essai/moi" XDG_RUNTIME_DIR="$essai/run" "$photo" 2>/dev/null
[ "$(cat "$essai/moi/Images/Caméra/2026-12-29-101500.jpg" 2>/dev/null)" = neuve ] || rate "la photo n'est pas rangée"
[ "$(cat "$essai/moi/Images/Caméra/2026-12-29-101600.jpg")" = ancienne ] || rate "une photo déjà là a été écrasée"
[ "$(ls -A "$essai/moi/Images/Caméra" | wc -l)" = 2 ] || rate "un lien ou un autre fichier a été rangé avec les photos"
[ -z "$(ls -A "$essai/run/igor/photos")" ] || rate "le dossier d'attente des photos n'est pas vidé"
rm -rf "$essai"
# La question native du service (supprimer un fil, tout effacer) : le service la trouve par IGOR_QUESTION, un chemin
# du magasin ; elle n'est ni dans un raccourci, ni dans la cloison de la fenêtre ; sans la fenêtre « Igor », rien.
unite="$machine.systemd.user.services.igor-bureau.serviceConfig.Environment"
question="$(nix eval --json "$unite" | grep -oE 'IGOR_QUESTION=/nix/store/[a-z0-9]+-igor-question' | cut -d= -f2)"
[ -n "$question" ] || rate "le service ne reçoit pas IGOR_QUESTION"
echo "$lua" | grep 'igor-question' | grep -qv 'window_rule' && rate "la question du service est lancée par Hyprland (elle ne l'est que par le service)"
echo "$lua" | grep -q 'match = { class = "^igor-question\$" }' || rate "la règle de la fenêtre de question manque"
for sans in 'pages.enable = false' 'maison.enable = false'; do
    autre="$(nix eval --json --impure --expr "((builtins.getFlake \"path:$PWD\").nixosConfigurations.exemple.extendModules { modules = [ { igor.bureau.$sans; } ]; }).config.systemd.user.services.igor-bureau.serviceConfig.Environment")" || rate "l'unité du service ne s'évalue plus avec « $sans »"
    echo "$autre" | grep -q 'IGOR_QUESTION' && rate "avec « $sans », le service garde IGOR_QUESTION"
done
echo "$lua" | grep -q 'match = { class = "^igor-maison\$" }' || rate "la règle de fenêtre manque"
echo "$lua" | grep 'igor-fenetre' | grep -q 'locked' && rate "la fenêtre Maison s'ouvrirait écran verrouillé"
[ "$(nix eval "$machine.igor.bureau.maison.enable")" = true ] || rate "la fenêtre devrait être allumée dans l'exemple"

sortie="$(nix build --no-link --print-out-paths "$machine.igor.bureau.maison.commande")" || { rate "la commande ne se construit pas"; exit 1; }
commande="$sortie/bin/igor-fenetre"
grep -q '@[a-z]*@' "$commande" && rate "un mot du gabarit n'est pas rempli"
grep -q -- 'no-sandbox\|DISABLE_SANDBOX\|--share-net' "$commande" && rate "la commande coupe un bac à sable ou rend le réseau"
for mot in '--unshare-all' '--clearenv' '--die-with-parent' '--new-session' '--cap-drop ALL' '--ro-bind /nix/store /nix/store'; do
    grep -q -- "$mot" "$commande" || rate "la cloison n'a pas « $mot »"
done
grep -q -- '--bind /home\|--bind "\$HOME\|--ro-bind /home\|--ro-bind / \|--bind / \|--dev-bind / ' "$commande" && rate "la cloison monte le dossier personnel ou la racine"
"$commande" maison --piece 12 2>/dev/null; [ $? -eq 2 ] || rate "un argument hors forme n'est pas refusé"
"$commande" maison --no-sandbox 2>/dev/null; [ $? -eq 2 ] || rate "« --no-sandbox » n'est pas refusé"
for mauvais in "--page maison" "--page ../x" "--fil pas-un-fil" "--no-sandbox" "--page notes --page notes" "--page NOTES"; do
    # shellcheck disable=SC2086
    "$commande" pages $mauvais 2>/dev/null; [ $? -eq 2 ] || rate "« pages $mauvais » n'est pas refusé"
done
for mauvais in "--no-sandbox" "Paris" "--piece 1" "explorer"; do
    # shellcheck disable=SC2086
    "$commande" explorer $mauvais 2>/dev/null; [ $? -eq 2 ] || rate "« explorer $mauvais » n'est pas refusé"
done
for mauvais in "--no-sandbox" "--terminal --terminal" "--page notes" "serveur-1"; do
    # shellcheck disable=SC2086
    "$commande" homelab $mauvais 2>/dev/null; [ $? -eq 2 ] || rate "« homelab $mauvais » n'est pas refusé"
done
terminal="$(grep -oE '/nix/store/[a-z0-9]+-igor-terminal-1' "$commande" | head -n 1)"
[ -f "$terminal/lib/libigor-terminal.so" ] && [ -f "$terminal/couleurs/Igor.colorscheme" ] || rate "le composant du terminal manque"
mapbox="$(grep -oE '/nix/store/[a-z0-9]+-igor-mapbox-gl-[0-9.]+' "$commande" | head -n 1)"
[ -n "$mapbox" ] && [ "$(ls "$mapbox" | tr '\n' ' ')" = "mapbox-gl.css mapbox-gl.js " ] || rate "le programme de la carte manque"
# La question construite : le programme du paquet, lancé sans cloison ni argument libre ; il refuse tout autre mot.
if [ -n "$question" ]; then
    nix build --no-link "$machine.igor.bureau.pages.question" || rate "la question ne se construit pas"
    grep -q -- '-P -m igor_fenetre.question "\$@"' "$question" || rate "la question ne lance pas le programme du paquet"
    grep -q 'bwrap\|no-sandbox' "$question" && rate "la question ne devrait pas toucher à la cloison"
    for mauvais in "" "autre" "fil Week-end" "fil --titre=x"; do
        # shellcheck disable=SC2086
        "$question" $mauvais < /dev/null 2>/dev/null; [ $? -eq 2 ] || rate "la question accepte « $mauvais »"
    done
    echo 'pas du json' | "$question" fil 2>/dev/null; [ $? -eq 2 ] || rate "la question accepte une entrée qui n'est pas la sienne"
fi
grep -q -- '--ro-bind-try "\$execution/igor/\$prise"' "$commande" && [ "$(grep -c -- 'execution/igor' "$commande")" -le 4 ] || rate "la cloison ne monte pas la seule prise de sa fenêtre"

page="$(grep -o '/nix/store/[a-z0-9]*-igor-fenetre-page' "$commande" | head -n 1)"
diff -r "$page" fenetre/page > /dev/null || rate "la page du paquet n'est pas celle du dépôt"
if [ -f ../cards/build.mjs ] && command -v node > /dev/null; then node fenetre/assembler.mjs --check || rate "le moteur de la page n'est pas à jour"; fi
codepy="$(grep -o '/nix/store/[a-z0-9]*-igor-fenetre-code' "$commande" | head -n 1)"
[ "$(cd "$codepy" && find . -type f | sort | tr '\n' ' ')" = "./igor_fenetre/__init__.py ./igor_fenetre/__main__.py ./igor_fenetre/arguments.py ./igor_fenetre/carte_lieu.py ./igor_fenetre/elan.py ./igor_fenetre/hote.py ./igor_fenetre/hote_explorer.py ./igor_fenetre/hote_homelab.py ./igor_fenetre/hote_pages.py ./igor_fenetre/pont.py ./igor_fenetre/pont_explorer.py ./igor_fenetre/pont_pages.py ./igor_fenetre/pont_poste.py ./igor_fenetre/question.py ./igor_fenetre/table.py ./igor_fenetre/terminal_natif.py " ] || rate "le paquet contient autre chose que le code de l'hôte : $(cd "$codepy" && find . -type f | tr '\n' ' ')"

# L'expression du refus doit désigner le programme tel que le noyau le nomme (c'est ce que Hyprland compare) : on lance
# l'interprète du paquet et on compare son chemin réel.
python_du_paquet="$(grep -o '/nix/store/[a-z0-9]*-python3-[0-9.]*-env/bin/python3' "$commande" | head -n 1)"
"$python_du_paquet" -c 'import json, os, re, sys; sys.exit(0 if re.fullmatch(json.loads(sys.argv[1]), os.readlink("/proc/self/exe")) else 1)' "$interprete" || rate "le refus de capture ne désigne pas l'interprète réel de la fenêtre ($interprete)"
[ "$("$python_du_paquet" -c 'import os; print(os.readlink("/proc/self/exe"))')" = "$reel" ] || rate "igor-poste n'écoute pas l'interprète réel de la fenêtre ($reel)"

# --- la sonde, dans la cloison construite ---
t="$(mktemp -d /tmp/igor-essai-fenetre.XXXXXX)"; trap 'rm -rf "$t"' EXIT
chmod 755 "$t"; mkdir -p "$t/run" "$t/maison"; echo secret > "$t/maison/secret"; echo autre > "$t/run/autre-prise"
SONDE="$(cat fenetre/banc/sonde.py)"
{ head -n 1 "$commande"; echo 'SONDE="$(cat "$IGOR_SONDE")"'; tail -n +2 "$commande" | sed 's|-P -m igor_fenetre "\$@"|-P -c "$SONDE" 47999 "$IGOR_SECRETS_1" "$IGOR_SECRETS_2"|'; } > "$t/sonde"; chmod 755 "$t/sonde"
cp fenetre/banc/sonde.py "$t/sonde.py"; chmod 644 "$t/sonde.py"
# Le VRAI service (ses deux prises, un faux site derrière) : la sonde, dans la cloison, ne doit joindre que la prise de la
# fenêtre, et y voir refuser « parler », les fils, la position du téléphone. Chaque commande reçue par la prise ENTIÈRE est notée.
# (Lancés en administrateur dans un conteneur d'essai, le service et la sonde tournent sous le compte « nobody ».)
sous=(); if [ "$(id -u)" -eq 0 ]; then chown -R nobody "$t/run" "$t/maison"; sous=(setpriv --reuid=nobody --regid="$(id -g nobody)" --clear-groups); fi
chmod 700 "$t/run"
"${sous[@]}" env PYTHONPATH="$PWD:$PWD/tests" PYTHONDONTWRITEBYTECODE=1 python3 - "$t/run" "$t/run/entiere.log" <<'PYEOF' &
import os, socket, sys, time
from pathlib import Path
from faux import FaussesActions, FauxCapteurs, FauxSite, Journal
from igor_bureau.__main__ import prises
from igor_bureau.capteurs import Releveur
from igor_bureau.config import Reglages
from igor_bureau.etat import FichierEtat
from igor_bureau.service import Bureau
execution = Path(sys.argv[1]) / "igor"
bureau = Bureau(FauxSite(), Releveur(FauxCapteurs(), horloge=lambda: 0.0), Reglages(), FichierEtat(execution / "etat.json"), FaussesActions(), log=Journal(), horloge=lambda: 1000.0, session=lambda: "actif")
entiere = bureau.commander
def notee(requete, ecrire):
    open(sys.argv[2], "a").write(str(requete.get("commande")) + "\n")
    return entiere(requete, ecrire)
bureau.commander = notee
bureau.tic()
for p in prises(execution, bureau):
    p.ouvrir()
s = socket.socket(socket.AF_UNIX); s.bind(sys.argv[1] + "/wayland-9"); s.listen(2)
ecoute = socket.socket(); ecoute.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1); ecoute.bind(("127.0.0.1", 47999)); ecoute.listen(2)
os.chmod(sys.argv[1] + "/wayland-9", 0o666)
time.sleep(60)
PYEOF
faux=$!; sleep 2
lancer=(env XDG_RUNTIME_DIR="$t/run" WAYLAND_DISPLAY=wayland-9 HOME="$t/maison" IGOR_SONDE="$t/sonde.py" IGOR_SECRETS_1="$t/maison/secret" IGOR_SECRETS_2="$t/run/autre-prise" SECRET_DU_BANC=oui "$t/sonde" maison)
"${sous[@]}" "${lancer[@]}" > "$t/vu.json"
kill $faux 2>/dev/null
# Rien de ce que la sonde a tenté n'a atteint le service au-delà de la prise de la fenêtre.
if grep -qvx 'session' "$t/run/entiere.log" 2>/dev/null; then rate "des commandes ont traversé la prise de la fenêtre : $(grep -vx session "$t/run/entiere.log" | sort -u | tr '\n' ' ')"; fi
grep -qx 'session' "$t/run/entiere.log" 2>/dev/null || rate "la sonde n'a pas joint le service par la prise de la fenêtre"
python3 - "$t/vu.json" <<'PYEOF' || code=1
import json, sys
try:
    v = json.load(open(sys.argv[1]))
except ValueError:
    print("ÉCHEC : la sonde n'a rien rendu (la cloison construite ne démarre pas ici)"); sys.exit(1)
faux = []
if v["interfaces"] not in ([], ["lo"]): faux.append("interfaces " + str(v["interfaces"]))
if v["boucle_locale"]: faux.append("la boucle locale de la machine est joignable")
if v["home"] is not None or v["root"] is not None or v["secrets"]: faux.append("un dossier personnel ou une autre prise est visible")
if sorted(v["execution"]) != ["igor", "igor-fenetre", "wayland-9"]: faux.append("dossier d'exécution : " + str(v["execution"]))
if v["igor"] != ["fenetre"] or v["fenetre"] != ["prise"]: faux.append("dossier du service : " + str(v["igor"]) + " " + str(v["fenetre"]))
if v["prise_entiere"] is not None: faux.append("la prise entière du service est joignable depuis la cloison")
if v["passes"]: faux.append("par la prise de la fenêtre, le vrai service laisse passer : " + " ".join(v["passes"]))
if not v["service"]: faux.append("la prise du service ne répond pas")
if v["ecrit_magasin"]: faux.append("le magasin est inscriptible")
if v["etc"] not in (None, [], ["localtime"]): faux.append("/etc : " + str(v["etc"]))
if "SECRET_DU_BANC" in v["environnement"] or "HOME" not in v["environnement"]: faux.append("l'environnement n'est pas remis à zéro")
print("ÉCHEC : " + " ; ".join(faux) if faux else "la cloison construite : ni réseau, ni dossier personnel, ni autre prise ; racine : " + " ".join(v["racine"]) + " ; /etc : " + str(v["etc"]))
sys.exit(1 if faux else 0)
PYEOF
[ $code -eq 0 ] && echo "Tout passe." || echo "Des essais ont échoué."
exit $code
