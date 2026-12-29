#!/usr/bin/env bash
# Compile les nuanceurs du verre, du relief et des bords : *.frag → *.frag.qsb (le seul format que Qt sache lire).
#   nix shell nixpkgs#qt6.qtshadertools -c bash fabriquer.sh            compile
#   … fabriquer.sh --verifier                                          dit si les fichiers livrés sont à jour
set -eu
cd "$(dirname "$0")/.."
compiler() { qsb --glsl "100 es,120,150" -o "$2" "$1"; }
for f in verre/verre.frag relief/relief.frag bords/bords.frag; do
    if [ "${1:-}" = "--verifier" ]; then
        t="$(mktemp)"
        compiler "$f" "$t"
        if cmp -s "$t" "$f.qsb"; then rm -f "$t"; echo "$f.qsb est à jour"
        else rm -f "$t"; echo "$f.qsb n'est pas à jour : bash fabriquer.sh" >&2; exit 1; fi
    else compiler "$f" "$f.qsb"; fi
done
