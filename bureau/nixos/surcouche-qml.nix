# La surcouche copiée dans le magasin Nix, sans son banc d'essai ni ses notices (ou rien du tout).
{ lib, surcouche }:
if surcouche == null then null
else builtins.path {
  path = surcouche;
  name = "igor-surcouche-qml";
  filter = chemin: type:
    let nom = baseNameOf chemin; in !(type == "directory" && nom == "banc") && !(lib.hasSuffix ".md" nom);
}
