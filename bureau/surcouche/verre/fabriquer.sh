#!/usr/bin/env bash
# Compile le nuanceur du verre : verre.frag → verre.frag.qsb (le seul format que Qt sache lire).
#   nix shell nixpkgs#qt6.qtshadertools -c bash fabriquer.sh            compile
#   … fabriquer.sh --verifier                                          dit si le fichier livré est à jour
set -eu
cd "$(dirname "$0")"
compiler() { qsb --glsl "100 es,120,150" -o "$1" verre.frag; }
if [ "${1:-}" = "--verifier" ]; then
    t="$(mktemp)"; trap 'rm -f "$t"' EXIT
    compiler "$t"; cmp -s "$t" verre.frag.qsb && echo "verre.frag.qsb est à jour" || { echo "verre.frag.qsb n'est pas à jour : bash fabriquer.sh" >&2; exit 1; }
else compiler verre.frag.qsb; fi
