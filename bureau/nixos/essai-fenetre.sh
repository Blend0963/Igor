#!/usr/bin/env bash
# Essai du branchement de la fenêtre « Maison » dans le module, sans portable :
#   1. Hyprland : Super + M lance la commande fixe « igor-fenetre maison », la règle de fenêtre est là ;
#   2. la commande construite par le module : gabarit entièrement rempli, cloison complète, bac à sable jamais coupé ;
#   3. la page du paquet est celle du dépôt, et son moteur est à jour du moteur du mur ;
#   4. une sonde lancée dans LA cloison construite (chemins du magasin) n'y voit ni réseau ni dossier personnel.
# À lancer depuis bureau/ :   bash nixos/essai-fenetre.sh
# Ce que cet essai ne dit pas : la fenêtre elle-même (voir fenetre/banc/banc.sh, même gabarit, chemins du dépôt),
# la carte graphique à travers la cloison, Hyprland en vrai (le raccourci, le retour au premier plan).
set -u
cd "$(dirname "$0")/.."
machine="path:$PWD#nixosConfigurations.exemple.config"
code=0
rate() { echo "ÉCHEC : $1"; code=1; }

lua="$(nix eval --raw "$machine.environment.etc.\"igor/hyprland.lua\".text")" || exit 1
echo "$lua" | grep -qE '^ *hl\.bind\("SUPER \+ M", lancer\("/nix/store/[a-z0-9]+-igor-fenetre/bin/igor-fenetre maison"\)\)$' || rate "Super + M ne lance pas la commande fixe"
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

page="$(grep -o '/nix/store/[a-z0-9]*-igor-fenetre-page' "$commande" | head -n 1)"
diff -r "$page" fenetre/page > /dev/null || rate "la page du paquet n'est pas celle du dépôt"
if [ -f ../cards/build.mjs ] && command -v node > /dev/null; then node fenetre/assembler.mjs --check || rate "le moteur de la page n'est pas à jour"; fi
codepy="$(grep -o '/nix/store/[a-z0-9]*-igor-fenetre-code' "$commande" | head -n 1)"
[ "$(cd "$codepy" && find . -type f | sort | tr '\n' ' ')" = "./igor_fenetre/__init__.py ./igor_fenetre/__main__.py ./igor_fenetre/arguments.py ./igor_fenetre/hote.py ./igor_fenetre/pont.py " ] || rate "le paquet contient autre chose que le code de l'hôte : $(cd "$codepy" && find . -type f | tr '\n' ' ')"

# --- la sonde, dans la cloison construite ---
t="$(mktemp -d /tmp/igor-essai-fenetre.XXXXXX)"; trap 'rm -rf "$t"' EXIT
chmod 755 "$t"; mkdir -p "$t/run/igor" "$t/maison"; echo secret > "$t/maison/secret"; echo autre > "$t/run/autre-prise"
SONDE="$(cat fenetre/banc/sonde.py)"
{ head -n 1 "$commande"; echo 'SONDE="$(cat "$IGOR_SONDE")"'; tail -n +2 "$commande" | sed 's|-P -m igor_fenetre "\$@"|-P -c "$SONDE" 47999 "$IGOR_SECRETS_1" "$IGOR_SECRETS_2"|'; } > "$t/sonde"; chmod 755 "$t/sonde"
cp fenetre/banc/sonde.py "$t/sonde.py"; chmod 644 "$t/sonde.py"
python3 - "$t/run" <<'PYEOF' &
import os, socket, sys
os.makedirs(sys.argv[1] + "/igor", exist_ok=True)
for nom in ("wayland-9", "igor/prise"):
    s = socket.socket(socket.AF_UNIX); s.bind(sys.argv[1] + "/" + nom); s.listen(2); os.chmod(sys.argv[1] + "/" + nom, 0o666)
    if nom == "igor/prise": prise = s
ecoute = socket.socket(); ecoute.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1); ecoute.bind(("127.0.0.1", 47999)); ecoute.listen(2)
prise.settimeout(30)
c, _ = prise.accept(); c.recv(100); c.sendall(b'{"ok": true, "presence": "actif"}\n'); c.close()
PYEOF
faux=$!; sleep 1
lancer=(env XDG_RUNTIME_DIR="$t/run" WAYLAND_DISPLAY=wayland-9 HOME="$t/maison" IGOR_SONDE="$t/sonde.py" IGOR_SECRETS_1="$t/maison/secret" IGOR_SECRETS_2="$t/run/autre-prise" SECRET_DU_BANC=oui "$t/sonde" maison)
if [ "$(id -u)" -eq 0 ]; then chown -R nobody "$t/run" "$t/maison"; chmod 700 "$t/run"; setpriv --reuid=nobody --regid="$(id -g nobody)" --clear-groups "${lancer[@]}" > "$t/vu.json"; else chmod 700 "$t/run"; "${lancer[@]}" > "$t/vu.json"; fi
kill $faux 2>/dev/null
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
if v["igor"] != ["prise"]: faux.append("dossier du service : " + str(v["igor"]))
if not v["service"]: faux.append("la prise du service ne répond pas")
if v["ecrit_magasin"]: faux.append("le magasin est inscriptible")
if v["etc"] not in (None, [], ["localtime"]): faux.append("/etc : " + str(v["etc"]))
if "SECRET_DU_BANC" in v["environnement"] or "HOME" not in v["environnement"]: faux.append("l'environnement n'est pas remis à zéro")
print("ÉCHEC : " + " ; ".join(faux) if faux else "la cloison construite : ni réseau, ni dossier personnel, ni autre prise ; racine : " + " ".join(v["racine"]) + " ; /etc : " + str(v["etc"]))
sys.exit(1 if faux else 0)
PYEOF
[ $code -eq 0 ] && echo "Tout passe." || echo "Des essais ont échoué."
exit $code
