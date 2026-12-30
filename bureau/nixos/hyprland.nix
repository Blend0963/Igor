# La configuration de Hyprland, fournie par le module (pas de home-manager).
#
# Depuis Hyprland 0.5x la configuration s'écrit en Lua. Le fichier produit ici est posé dans
# /etc/igor/hyprland.lua et passé à Hyprland par « --config » (voir bureau.nix). À la fin, il charge
# ~/.config/hypr/perso.lua s'il existe : c'est là que l'utilisateur ajoute ses propres réglages.
#
# Chaque réglage dont l'écriture exacte n'a pas pu être essayée sur une vraie machine est enveloppé
# (« sur ») : s'il est refusé, les autres restent, et une notification le dit à l'ouverture du bureau.
{ config, lib, pkgs, ... }:

let
  cfg = config.igor.bureau;
  o = cfg.outils;

  # Une chaîne Nix écrite comme une chaîne Lua.
  q = builtins.toJSON;

  # Les gestes que la surcouche sait faire : les fonctions de son « Commandes.qml », lues ici pour qu'un
  # raccourci ne puisse pas demander un geste qui n'existe pas (l'évaluation s'arrête avec un message clair).
  commandes = if cfg.surcouche == null then null else cfg.surcouche + "/Commandes.qml";
  gestesConnus =
    if commandes == null || !builtins.pathExists commandes then null
    else map (m: builtins.elemAt m 0)
      (builtins.filter builtins.isList (builtins.split "function ([A-Za-z]+)\\(\\)" (builtins.readFile commandes)));
  # Ceux que la commande « igor-surcouche » laisse passer (voir outils.nix) ; « lancer » démarre la surcouche.
  gestesPermis = [ "parler" "volet" "lanceur" "concentration" "telephone" "reglages" "aide" "ecran" "machines" "fermer"
                   "sonPlus" "sonMoins" "muet" "lumierePlus" "lumiereMoins" "voixDebut" "voixFin" "microAppui" "microRelache" "gesteHaut" "gesteBas" ];
  surcouche = geste:
    assert lib.assertMsg (geste == "lancer" || lib.elem geste gestesPermis)
      "Hyprland : le geste « ${geste} » n'est pas dans la liste de igor-surcouche (nixos/outils.nix).";
    assert lib.assertMsg (geste == "lancer" || gestesConnus == null || lib.elem geste gestesConnus)
      "Hyprland : un raccourci demande le geste « ${geste} », que la surcouche ne connaît pas (voir Commandes.qml).";
    q "${o.surcouche}/bin/igor-surcouche ${geste}";
  wpctl = "${pkgs.wireplumber}/bin/wpctl";
  # Les touches multimédia : le logiciel de ce PC qui joue, sinon la musique de la maison, là où elle joue (nixos/musique/).
  lecteur = "${cfg.outils.toucheMusique}/bin/igor-musique-touche";
  systemctl = "${config.systemd.package}/bin/systemctl";
  loginctl = "${config.systemd.package}/bin/loginctl";

  texte = ''
    -- Fichier fabriqué par le module NixOS d'Igor : ne pas le modifier ici (il serait écrasé).
    -- Vos réglages personnels vont dans ~/.config/hypr/perso.lua.

    local rates = {}
    -- Essaie un réglage ; s'il est refusé, on le note et on continue.
    local function sur(nom, reglage)
      local ok, erreur = pcall(reglage)
      if not ok then rates[#rates + 1] = nom .. " : " .. tostring(erreur) end
    end
    local function lancer(commande) return hl.dsp.exec_cmd(commande) end

    ---------------------------------------------------------------- écran
    hl.monitor({ output = "", mode = "preferred", position = "auto", scale = "auto" })

    ---------------------------------------------------------------- clavier, pavé tactile
    hl.config({
      input = {
        kb_layout  = ${q cfg.clavier.disposition},
        kb_variant = ${q cfg.clavier.variante},
        follow_mouse = 1,
        touchpad = {
          natural_scroll = true,
          tap_to_click = true,
          clickfinger_behavior = true,
          disable_while_typing = true,
        },
      },
    })

    -- Trois doigts glissés de côté : changer de bureau.
    sur("geste à trois doigts", function()
      hl.gesture({ fingers = 3, direction = "horizontal", action = "workspace" })
    end)
    -- Vers le haut : les applications (ou referme les réglages, repoussés). Vers le bas : referme ce qui est ouvert,
    -- sinon tire les réglages rapides. Le tri se fait dans la surcouche (Commandes.qml), qui sait ce qui est ouvert.
    sur("trois doigts vers le haut", function()
      hl.gesture({ fingers = 3, direction = "up", action = function() hl.dispatch(lancer(${surcouche "gesteHaut"})) end })
    end)
    sur("trois doigts vers le bas", function()
      hl.gesture({ fingers = 3, direction = "down", action = function() hl.dispatch(lancer(${surcouche "gesteBas"})) end })
    end)

    ---------------------------------------------------------------- apparence (mate et sobre ; la matière d'Igor est dans la surcouche)
    sur("apparence", function()
      hl.config({
        general = {
          gaps_in = 6,
          gaps_out = 12,
          -- Aucun contour : une fenêtre se détache par son arrondi, son ombre, et les autres un peu plus sombres.
          -- (On la redimensionne quand même par le bord : voir « redimensionner par le bord », plus bas.)
          border_size = 0,
          layout = "dwindle",
        },
        decoration = {
          rounding = 16,
          -- Le verre vivant des notifications et de l'indicateur (règles de calque, plus bas) : un flou large, un grain
          -- très fin contre les paliers des dégradés, presque pas de couleur ajoutée. Les menus des logiciels sont pleins.
          blur = { enabled = true, size = 10, passes = 4, noise = 0.012, contrast = 1.0, brightness = 0.60,
                   vibrancy = 0.1, vibrancy_darkness = 0.0, popups = false },
          -- L'ombre : large, douce, portée vers le bas ; plus forte sous la fenêtre qui a la main.
          shadow = { enabled = true, range = 60, render_power = 3, color = "rgba(000000b0)",
                     color_inactive = "rgba(00000059)", offset = "0 20", scale = 0.96 },
          -- Les fenêtres qui n'ont pas la main sont un peu assombries (sauf les vidéos et les images : plus bas).
          dim_inactive = true,
          dim_strength = 0.07,
        },
        misc = {
          disable_hyprland_logo = true,
          disable_splash_rendering = true,
          force_default_wallpaper = 0,
        },
        ecosystem = { no_update_news = true, no_donation_nag = true },
      })
    end)

    -- XWayland (les logiciels X11) n'ouvre pas de prise « abstraite » : une telle prise se joint de tout programme
    -- qui partage le réseau du portable, navigateur isolé compris (cloisons.nix). C'est déjà le défaut ; on le fixe.
    sur("XWayland sans prise abstraite", function()
      hl.config({ xwayland = { create_abstract_socket = false } })
    end)

    -- Le flou de Hyprland derrière la surcouche, calque par calque (les noms sont ceux qu'elle donne aux siens).
    -- « ignore_alpha » : pas de flou sous ce qui est plus transparent que cela (les ombres, le vide autour).
    --   notifications et indicateur : le verre vivant ; leur matière est opaque à 62 % au moins.
    --   autorisation : l'encart « empreinte ou mot de passe » ; le voile autour reste sous le seuil, il n'est pas flouté.
    --   panneaux : la surcouche dessine elle-même leur verre (une copie de l'écran, un nuanceur). Ce flou n'est que le
    --   secours, si la copie échoue.
    -- La barre n'a plus de matière (texte et pictogrammes posés sur le fond) : aucun flou derrière elle.
    for calque, seuil in pairs({ ["igor-notifications"] = 0.5, ["igor-indicateur"] = 0.5, ["igor-autorisation"] = 0.5, ["igor-panneaux"] = 0.6 }) do
      sur("flou de la surcouche (" .. calque .. ")", function()
        hl.layer_rule({ name = calque .. "-flou", match = { namespace = "^" .. calque .. "$" }, blur = true, ignore_alpha = seuil })
      end)
    end
    -- Toutes les fenêtres sont pleines, flottantes comprises : rien ne se lit au travers. Ce qu'on regarde sans y avoir
    -- la main (la vidéo incrustée, les lecteurs de vidéo et d'images) garde ses vraies couleurs : pas d'assombrissement.
    sur("vidéos et images jamais assombries", function()
      hl.window_rule({ name = "igor-clair-incrustation", match = { title = "^(Picture-in-Picture|Incrustation vidéo|Image dans l.image)$" }, no_dim = true })
      hl.window_rule({ name = "igor-clair-lecteurs", match = { class = "^(mpv|vlc|imv|org.gnome.Loupe)$" }, no_dim = true })
    end)
    -- Les panneaux, l'indicateur et les notifications s'animent eux-mêmes (glissement et fondu de la surcouche) :
    -- Hyprland n'y ajoute pas son propre glissement. La barre, elle, garde l'animation de Hyprland.
    for _, calque in ipairs({ "igor-panneaux", "igor-notifications", "igor-indicateur", "igor-autorisation" }) do
      sur("animation de la surcouche (" .. calque .. ")", function()
        hl.layer_rule({ name = calque .. "-anim", match = { namespace = "^" .. calque .. "$" }, no_anim = true })
      end)
    end

    ---------------------------------------------------------------- ce qui démarre avec le bureau
    hl.on("hyprland.start", function()
      -- Donne l'écran à la session systemd, puis ouvre « graphical-session » : hypridle (verrouillage et
      -- veille) et l'agent polkit (mot de passe administrateur) en dépendent.
      hl.exec_cmd(${q "${pkgs.dbus}/bin/dbus-update-activation-environment --systemd WAYLAND_DISPLAY XDG_CURRENT_DESKTOP HYPRLAND_INSTANCE_SIGNATURE && ${systemctl} --user start hyprland-session.target hypridle.service ${cfg.agent}"})
      -- L'historique du presse-papiers.
      hl.exec_cmd(${q "${pkgs.wl-clipboard}/bin/wl-paste --watch ${lib.getExe pkgs.cliphist} store"})
      -- La surcouche d'Igor (ou, sans elle, les notifications de secours).
      hl.exec_cmd(${surcouche "lancer"})
      -- Le service d'Igor : il démarre déjà avec la session ; ceci ne fait que s'en assurer.
      hl.exec_cmd(${q "${systemctl} --user start igor-bureau.service"})
      if #rates > 0 then
        local dossier = os.getenv("XDG_RUNTIME_DIR") or "/tmp"
        local f = io.open(dossier .. "/igor-hyprland-erreurs.txt", "w")
        if f then f:write(table.concat(rates, "\n") .. "\n"); f:close() end
        hl.exec_cmd(${q "${pkgs.libnotify}/bin/notify-send --app-name=Igor 'Hyprland' 'Des réglages ont été refusés : voir igor-hyprland-erreurs.txt dans '\"$XDG_RUNTIME_DIR\""})
      end
    end)

    ---------------------------------------------------------------- animations
    -- Douces et courtes (150 à 300 ms), rien de clinquant. Les vitesses sont en dixièmes de seconde.
    -- « igor.bureau.animations = false » coupe tout.
    hl.config({ animations = { enabled = ${if cfg.animations then "true" else "false"} } })
    ${lib.optionalString cfg.animations ''
    sur("animations", function()
      hl.curve("igorDoux",   { type = "bezier", points = { {0.22, 1},   {0.36, 1} } })   -- arrive vite, se pose doucement
      hl.curve("igorSortie", { type = "bezier", points = { {0.4, 0},    {1, 1}    } })   -- part sans traîner
      hl.curve("igorEgal",   { type = "bezier", points = { {0.4, 0.1},  {0.3, 1}  } })   -- déplacements
      -- Le ressort : ce qui arrive dépasse à peine sa place puis s'y pose (amorti à 0,7 : un seul dépassement, léger).
      hl.curve("igorRessort", { type = "spring", mass = 1, stiffness = 260, damping = 22 })

      -- Ouverture et fermeture d'une fenêtre : un léger zoom et un fondu.
      hl.animation({ leaf = "windowsIn",   enabled = true, speed = 2.6, spring = "igorRessort", style = "popin 88%" })
      hl.animation({ leaf = "windowsOut",  enabled = true, speed = 1.6, bezier = "igorSortie", style = "popin 90%" })
      hl.animation({ leaf = "windowsMove", enabled = true, speed = 2.6, spring = "igorRessort" })
      hl.animation({ leaf = "fadeIn",      enabled = true, speed = 2,   bezier = "igorDoux" })
      hl.animation({ leaf = "fadeOut",     enabled = true, speed = 1.5, bezier = "igorSortie" })
      -- D'une fenêtre à l'autre : l'assombrissement et l'ombre passent en fondu.
      hl.animation({ leaf = "fadeDim",     enabled = true, speed = 2.5, bezier = "igorDoux" })
      hl.animation({ leaf = "fadeSwitch",  enabled = true, speed = 2,   bezier = "igorDoux" })
      -- D'un bureau à l'autre : un glissement de côté (le geste à trois doigts suit le doigt).
      hl.animation({ leaf = "workspaces",  enabled = true, speed = 3.2, spring = "igorRessort", style = "slidefade 12%" })
      -- La barre, les volets, le lanceur : glissement à l'arrivée, fondu au départ.
      hl.animation({ leaf = "layersIn",      enabled = true, speed = 2.2, bezier = "igorDoux",   style = "slide" })
      hl.animation({ leaf = "layersOut",     enabled = true, speed = 1.5, bezier = "igorSortie", style = "fade" })
      hl.animation({ leaf = "fadeLayersIn",  enabled = true, speed = 1.8, bezier = "igorDoux" })
      hl.animation({ leaf = "fadeLayersOut", enabled = true, speed = 1.5, bezier = "igorSortie" })
    end)
    ''}
    -- À la fermeture du bureau, on referme la session graphique de systemd.
    sur("fermeture", function()
      hl.on("hyprland.shutdown", function()
        os.execute(${q "${systemctl} --user stop hyprland-session.target"})
      end)
    end)

    ---------------------------------------------------------------- raccourcis : Igor
    -- Parler à Igor : touche tenue, il écoute (30 s au plus, témoin de micro dans la barre) ; relâchée, la question
    -- part. Un simple appui ouvre le volet pour écrire. Ces raccourcis n'ont PAS « locked » : écran verrouillé,
    -- Hyprland ne les passe pas, le micro ne peut pas s'ouvrir. Si la touche est relâchée après Super, Hyprland
    -- peut ne pas voir le relâchement : l'écoute s'arrête alors seule (30 s) ou d'un appui sur le témoin.
    local parle = false
    sur("Super + I tenu (parler à Igor)", function()
      -- Le relâchement d'abord : s'il était refusé, l'appui ne serait pas lié non plus (jamais d'écoute sans fin).
      hl.bind("SUPER + I", lancer(${surcouche "voixFin"}), { release = true })
      hl.bind("SUPER + I", lancer(${surcouche "voixDebut"}))
      parle = true
    end)
    if not parle then hl.bind("SUPER + I", lancer(${surcouche "parler"})) end
    hl.bind("SUPER + V", lancer(${surcouche "volet"}))
    hl.bind("SUPER + C", lancer(${surcouche "concentration"}))
    hl.bind("SUPER + T", lancer(${surcouche "telephone"}))
    hl.bind("SUPER + R", lancer(${surcouche "reglages"}))
    hl.bind("SUPER + O", lancer(${surcouche "machines"}))
    ${lib.optionalString (config.igor.portable.whonix.enable && config.igor.portable.machines.commande != null) ''
    -- Le navigateur Tor jetable, d'un geste ; la passerelle s'allume avec lui s'il le faut.
    hl.bind("SUPER + SHIFT + T", lancer(${q "${config.igor.portable.machines.commande}/bin/igor-machines ouvrir tor"}))
    ''}
    hl.bind("SUPER + F1", lancer(${surcouche "aide"}))
    ${lib.optionalString (cfg.maison.commande != null) ''
    -- La fenêtre « Maison » : une commande fixe, sans argument libre. Déjà ouverte, elle revient devant : Hyprland
    -- la cherche et y va (bureau compris), puis la commande est lancée quand même ; elle ne fait alors que
    -- redemander la même fenêtre (une seule à la fois), jamais une seconde.
    local maison = ${q "${cfg.maison.commande}/bin/igor-fenetre maison"}
    local ramene = false
    sur("Super + M ramène la fenêtre Maison", function()
      hl.bind("SUPER + M", function()
        pcall(function()
          local deja = hl.get_window("class:^igor-maison$")
          if deja then hl.dispatch(hl.dsp.focus({ window = deja })) end
        end)
        hl.exec_cmd(maison)
      end)
      ramene = true
    end)
    if not ramene then hl.bind("SUPER + M", lancer(maison)) end
    ${lib.optionalString cfg.maison.permissions ''
    -- Les permissions de Hyprland. La fenêtre Maison tient la prise Wayland de la session : sans ces lignes, son
    -- programme, s'il était pris, pourrait demander une capture de l'écran. On le lui refuse, ainsi que la position
    -- du pointeur. Les refus d'abord ; puis « tout le reste comme avant » (sans quoi Hyprland demanderait une
    -- confirmation à chaque capture) ; la mise en vigueur en dernier, pour ne jamais rester à mi-chemin.
    -- Ce que Hyprland n'offre pas par programme : le clavier virtuel (sa permission porte sur le nom du clavier).
    sur("la fenêtre Maison ne capture pas l'écran", function()
      for _, binaire in ipairs({
        ${lib.concatMapStringsSep "\n        " (b: "${q b},") cfg.maison.binaires}
      }) do
        for _, sorte in ipairs({ "screencopy", "cursorpos" }) do
          hl.permission({ binary = binaire, type = sorte, mode = "deny" })
        end
      end
      for _, sorte in ipairs({ "screencopy", "cursorpos", "plugin", "keyboard" }) do
        hl.permission({ binary = ".*", type = sorte, mode = "allow" })
      end
      hl.config({ ecosystem = { enforce_permissions = true } })
    end)
    ''}
    sur("la fenêtre Maison revient devant", function()
      hl.window_rule({ name = "igor-maison", match = { class = "^igor-maison$" }, focus_on_activate = true })
    end)
    ''}
    ${lib.optionalString (cfg.maison.commande != null && cfg.pages.enable) ''
    -- La fenêtre « Igor » (les pages d'Igor) : comme Maison, une commande fixe, sans argument libre, une seule fenêtre.
    -- Son programme est le même que celui de Maison : les permissions ci-dessus (ni capture d'écran, ni position du
    -- pointeur) valent pour elle.
    local pages = ${q "${cfg.maison.commande}/bin/igor-fenetre pages"}
    local ramenee = false
    sur("Super + G ramène la fenêtre Igor", function()
      hl.bind("SUPER + G", function()
        pcall(function()
          local deja = hl.get_window("class:^igor-pages$")
          if deja then hl.dispatch(hl.dsp.focus({ window = deja })) end
        end)
        hl.exec_cmd(pages)
      end)
      ramenee = true
    end)
    if not ramenee then hl.bind("SUPER + G", lancer(pages)) end
    sur("la fenêtre Igor revient devant", function()
      hl.window_rule({ name = "igor-pages", match = { class = "^igor-pages$" }, focus_on_activate = true })
    end)
    -- La question du service d'Igor (« Supprimer ce fil ? ») : une petite fenêtre à part, qui prend le clavier.
    sur("la question d'Igor vient devant", function()
      hl.window_rule({ name = "igor-question", match = { class = "^igor-question$" }, focus_on_activate = true })
    end)
    ''}
    ${lib.optionalString (cfg.maison.commande != null && cfg.explorer.enable) ''
    -- La fenêtre « Explorer » (la carte) : comme les deux autres, une commande fixe, sans argument, une seule fenêtre.
    local explorer = ${q "${cfg.maison.commande}/bin/igor-fenetre explorer"}
    local rappelee = false
    sur("Super + X ramène la fenêtre Explorer", function()
      hl.bind("SUPER + X", function()
        pcall(function()
          local deja = hl.get_window("class:^igor-explorer$")
          if deja then hl.dispatch(hl.dsp.focus({ window = deja })) end
        end)
        hl.exec_cmd(explorer)
      end)
      rappelee = true
    end)
    if not rappelee then hl.bind("SUPER + X", lancer(explorer)) end
    sur("la fenêtre Explorer revient devant", function()
      hl.window_rule({ name = "igor-explorer", match = { class = "^igor-explorer$" }, focus_on_activate = true })
    end)
    ''}
    ${lib.optionalString (cfg.maison.commande != null) ''
    -- La fenêtre « Homelab », sur son terminal (nixos/poste.nix) : une commande fixe, sans nom de machine, une seule
    -- fenêtre. Un terminal prend toute la place : elle s'ouvre agrandie.
    local homelab = ${q "${cfg.maison.commande}/bin/igor-fenetre homelab --terminal"}
    local rouverte = false
    sur("Super + Maj + Entrée ramène la fenêtre Homelab", function()
      hl.bind("SUPER + SHIFT + Return", function()
        pcall(function()
          local deja = hl.get_window("class:^igor-homelab$")
          if deja then hl.dispatch(hl.dsp.focus({ window = deja })) end
        end)
        hl.exec_cmd(homelab)
      end)
      rouverte = true
    end)
    if not rouverte then hl.bind("SUPER + SHIFT + Return", lancer(homelab)) end
    sur("la fenêtre Homelab", function()
      hl.window_rule({ name = "igor-homelab", match = { class = "^igor-homelab$" }, maximize = true, focus_on_activate = true })
    end)
    ''}
    sur("Super + ? (aide)", function()
      hl.bind("SUPER + SHIFT + question", lancer(${surcouche "aide"}))
    end)
    -- Super seul, au relâchement : le lanceur.
    sur("Super seul (lanceur)", function()
      hl.bind("SUPER + Super_L", lancer(${surcouche "lanceur"}), { release = true })
    end)

    ---------------------------------------------------------------- raccourcis : fenêtres
    for _, cote in ipairs({ "left", "right", "up", "down" }) do
      hl.bind("SUPER + " .. cote, hl.dsp.focus({ direction = cote }))
      sur("déplacer la fenêtre (" .. cote .. ")", function()
        hl.bind("SUPER + SHIFT + " .. cote, hl.dsp.window.move({ direction = cote }))
      end)
    end
    -- Bureaux 1 à 9. Par numéro de touche (code:10 à code:18) : la rangée du haut marche alors sans Maj,
    -- quelle que soit la disposition (sur un clavier français, ces touches donnent & é " ' …).
    for i = 1, 9 do
      local ok = pcall(function()
        hl.bind("SUPER + code:" .. (9 + i), hl.dsp.focus({ workspace = i }))
        hl.bind("SUPER + SHIFT + code:" .. (9 + i), hl.dsp.window.move({ workspace = i }))
      end)
      if not ok then
        sur("bureau " .. i, function()
          hl.bind("SUPER + " .. i, hl.dsp.focus({ workspace = i }))
          hl.bind("SUPER + SHIFT + " .. i, hl.dsp.window.move({ workspace = i }))
        end)
      end
    end
    sur("plein écran", function() hl.bind("SUPER + F", hl.dsp.window.fullscreen()) end)
    hl.bind("SUPER + Q", hl.dsp.window.close())
    -- Fenêtres flottantes. Super + Maj + F sort la fenêtre de la grille, ou l'y remet (Super + F est le plein écran).
    -- Une fenêtre flottante garde l'arrondi et l'ombre de toutes les fenêtres, et reste au-dessus de la grille.
    sur("fenêtre flottante (Super + Maj + F)", function()
      hl.bind("SUPER + SHIFT + F", hl.dsp.window.float({ action = "toggle" }))
    end)
    -- À la souris : Super + clic gauche glissé déplace, Super + clic droit glissé redimensionne…
    hl.bind("SUPER + mouse:272", hl.dsp.window.drag(),   { mouse = true })
    hl.bind("SUPER + mouse:273", hl.dsp.window.resize(), { mouse = true })
    -- … et, sans aucune touche, on tire le bord d'une fenêtre : la prise est une bande de 12 points tout
    -- autour (le bord lui-même n'est pas dessiné ; entre deux fenêtres, c'est l'espace qui les sépare), et le pointeur change de forme quand il y est.
    sur("redimensionner par le bord", function()
      hl.config({ general = { resize_on_border = true, extend_border_grab_area = 12, hover_icon_on_border = true } })
    end)

    ${import ./fenetres.nix { inherit config lib pkgs; }}
    ---------------------------------------------------------------- raccourcis : système
    hl.bind("SUPER + Return", lancer(${q (lib.getExe cfg.terminal)}))
    hl.bind("SUPER + E", lancer(${q (lib.getExe cfg.fichiers)}))
    hl.bind("Print", lancer(${q "${o.capture}/bin/igor-capture zone"}))
    hl.bind("SHIFT + Print", lancer(${q "${o.capture}/bin/igor-capture ecran"}))
    hl.bind("SUPER + SHIFT + V", lancer(${q "${o.pressePapiers}/bin/igor-presse-papiers"}))
    -- Verrouiller : on le demande à logind ; c'est hypridle qui lance hyprlock (voir verrou.nix).
    hl.bind("SUPER + L", lancer(${q "${loginctl} lock-session"}))

    ---------------------------------------------------------------- la rangée du haut du Framework 13
    -- Ces touches marchent aussi écran verrouillé (« locked »), sauf celle du micro : écran verrouillé, personne
    -- ne doit pouvoir rouvrir un micro que vous aviez coupé. Elles pilotent la machine ; le son de la pièce se
    -- règle dans le volet d'Igor.
    -- Le son et la luminosité passent par la surcouche, pour que son indicateur apparaisse ; si elle manque ou
    -- ne répond pas, « igor-surcouche » fait le réglage lui-même (wpctl, brightnessctl).
    local tenue = { locked = true, repeating = true }
    hl.bind("XF86AudioMute",         lancer(${surcouche "muet"}), { locked = true })
    hl.bind("XF86AudioLowerVolume",  lancer(${surcouche "sonMoins"}), tenue)
    hl.bind("XF86AudioRaiseVolume",  lancer(${surcouche "sonPlus"}), tenue)
    hl.bind("XF86AudioMicMute",      lancer(${q "${wpctl} set-mute @DEFAULT_AUDIO_SOURCE@ toggle"}))
    hl.bind("XF86AudioPrev",         lancer(${q "${lecteur} precedent"}), { locked = true })
    hl.bind("XF86AudioPlay",         lancer(${q "${lecteur} basculer"}), { locked = true })
    hl.bind("XF86AudioPause",        lancer(${q "${lecteur} basculer"}), { locked = true })
    hl.bind("XF86AudioNext",         lancer(${q "${lecteur} suivant"}), { locked = true })
    hl.bind("XF86MonBrightnessDown", lancer(${surcouche "lumiereMoins"}), tenue)
    hl.bind("XF86MonBrightnessUp",   lancer(${surcouche "lumierePlus"}), tenue)
    -- F9 (écran externe) envoie Super + P ; F12 (la touche du Framework) envoie XF86AudioMedia : parler à Igor.
    hl.bind("SUPER + P", lancer(${surcouche "ecran"}))
    -- Un appui : il écoute, un second : la question part ; tenue : elle part au relâchement. Pas de « locked ».
    sur("F12 (parler à Igor)", function()
      -- Le relâchement d'abord : s'il était refusé, l'appui ne serait pas lié non plus (jamais d'écoute sans fin).
      hl.bind("XF86AudioMedia", lancer(${surcouche "microRelache"}), { release = true })
      hl.bind("XF86AudioMedia", lancer(${surcouche "microAppui"}))
    end)
    -- F10 (mode avion) est traité par le noyau ; F11 envoie « Impr » (capture, plus haut) ;
    -- Fn + Espace (clavier éclairé) est traité par le portable lui-même.

    ---------------------------------------------------------------- les écrans choisis dans les réglages rapides
    -- Fabriqué par « igor-ecrans » (place, résolution, taille, recopie de chaque écran) ; vos réglages, eux, passent après.
    local ecrans = (os.getenv("HOME") or "") .. "/.config/hypr/igor-ecrans.lua"
    local e = io.open(ecrans, "r")
    if e then
      e:close()
      sur("les écrans choisis", function() dofile(ecrans) end)
    end

    ---------------------------------------------------------------- vos réglages
    local perso = (os.getenv("HOME") or "") .. "/.config/hypr/perso.lua"
    local f = io.open(perso, "r")
    if f then
      f:close()
      sur("perso.lua", function() dofile(perso) end)
    end
  '';
in
{
  config = lib.mkIf cfg.enable {
    environment.etc."igor/hyprland.lua".text = texte;
    # « hyprland-session.target » (fourni par Hyprland) : la porte de la session graphique de systemd.
    systemd.packages = [ config.programs.hyprland.package ];
  };
}
