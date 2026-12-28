"""La version de NixOS et du noyau, et le nom de ce qui a du nouveau (surcouche/services/systeme.js)."""
import pytest

from test_surcouche_js import js

NIXOS = 'BUG_REPORT_URL="https://github.com/NixOS/nixpkgs/issues"\nID=nixos\nNAME=NixOS\nPRETTY_NAME="NixOS 26.05 (Yarara)"\nVERSION_ID="26.05"\n'


@pytest.mark.parametrize("texte, attendu", [
    (NIXOS, "26.05"), (NIXOS.replace('"26.05"', "26.05"), "26.05"),
    (NIXOS.replace("ID=nixos", "ID=ubuntu"), ""), (NIXOS.replace('"26.05"', '"<b>26</b>"'), ""), ("", ""), (None, ""), ("x" * 99999, ""),
])
def test_nixos(texte, attendu):
    assert js("systeme.js", "nixos", texte) == attendu


@pytest.mark.parametrize("texte, attendu", [("6.18.3\n", "6.18.3"), ("6.12.58-hardened1\n", "6.12.58-hardened1"), ("<i>6</i>", ""), ("", ""), (None, ""), ("6" * 60, "")])
def test_noyau(texte, attendu):
    assert js("systeme.js", "noyau", texte) == attendu


@pytest.mark.parametrize("liste, attendu", [
    (["igor", "nixpkgs"], "NixOS et Igor"), (["nixpkgs"], "NixOS"), (["igor"], "Igor"), (["home-manager"], "home-manager"),
    (["igor", "nixpkgs", "home-manager"], "NixOS et 2 autres"), (["constructor"], "constructor"), ([], ""), (None, ""), ([3, None], ""),
])
def test_entrees(liste, attendu):
    assert js("systeme.js", "entrees", liste) == attendu
