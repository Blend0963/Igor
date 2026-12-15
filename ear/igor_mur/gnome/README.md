# Extension GNOME « Fenêtres d'Igor »

Pour le mur (ThinkPad Fedora, GNOME). Elle ne touche que les fenêtres de classe `igor-page` (la fenêtre web que l'agent
ouvre avec Chromium `--app --class=igor-page`) :

- coins arrondis de 32 px (shader GLSL de masque, comme les extensions « rounded window corners ») ;
- double toucher ou double clic sur le haut de la fenêtre : plein mur au-dessus de la barre d'Igor (170 px laissés en bas,
  constante `BARRE_BAS`), puis retour à la taille d'avant ;
- jet vers un coin (vitesse des 120 dernières ms au-dessus de `VITESSE_JET`) : la fenêtre rétrécit vers le coin et se ferme ;
  un déplacement lent ne fait rien de plus ;
- toujours entière à l'écran et au-dessus des autres.

Les autres fenêtres et le kiosque ne sont pas touchés. Réglages : les constantes en tête de `extension.js`.

## Installation (dans la session GNOME de l'utilisateur du mur)

```
cd ear/igor_mur/gnome
gnome-extensions pack igor-fenetres@igor --force   # ou copier le dossier dans ~/.local/share/gnome-shell/extensions/
gnome-extensions install --force igor-fenetres@igor.shell-extension.zip
gnome-extensions enable igor-fenetres@igor
```

Une session Wayland demande de se déconnecter puis de se reconnecter pour qu'une extension nouvelle soit vue.
Journal : `journalctl -f /usr/bin/gnome-shell`.

## Ce qui n'a pas été essayé

**Tout.** Il n'y a pas de GNOME dans l'environnement de travail. Seule la syntaxe a été vérifiée (`node --check extension.js`,
`metadata.json` lu en JSON). À regarder sur le mur : le shader d'arrondi (API `Clutter.ShaderEffect`, qui change selon la
version de GNOME), le double toucher, la détection d'un jet, et que la classe de fenêtre est bien `igor-page` sous Wayland
(à vérifier avec Looking Glass, `lg`, onglet Windows). Si l'arrondi ne tient pas, repli prévu à la conception : Chromium sans
cadre dans un cadre arrondi dessiné par l'extension.
