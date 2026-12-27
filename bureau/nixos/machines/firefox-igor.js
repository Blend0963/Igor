// Igor : le clic droit sur un lien, « Ouvrir le lien dans une machine jetable ». Une ligne de menu, rien d'autre : elle
// n'apparaît que sur un lien http ou https, et l'adresse part comme un argument (igor-jetable la revérifie).
// Lu par Firefox à son démarrage (AutoConfig, fourni par le portable). S'il change, la ligne disparaît, sans autre effet.
try {
  const { classes: igorCc, interfaces: igorCi } = Components;
  const igorVeille = {
    observe(fenetre) {
      fenetre.addEventListener("load", () => {
        try {
          const d = fenetre.document;
          if (d.documentElement.getAttribute("windowtype") !== "navigator:browser") return;
          const menu = d.getElementById("contentAreaContextMenu");
          const ligne = d.createXULElement("menuitem");
          ligne.id = "igor-jetable-lien";
          ligne.setAttribute("label", "Ouvrir le lien dans une machine jetable");
          ligne.hidden = true;
          const adresse = () => { const g = fenetre.gContextMenu; return g && g.onLink && /^https?:\/\//i.test(g.linkURL || "") ? g.linkURL : ""; };
          menu.addEventListener("popupshowing", e => { if (e.target === menu) ligne.hidden = adresse() === ""; });
          ligne.addEventListener("command", () => {
            const lien = adresse();
            if (lien === "") return;
            const programme = igorCc["@mozilla.org/file/local;1"].createInstance(igorCi.nsIFile);
            programme.initWithPath("@commande@");
            const p = igorCc["@mozilla.org/process/util;1"].createInstance(igorCi.nsIProcess);
            p.init(programme);
            p.runwAsync(["lien", lien], 2);
          });
          menu.insertBefore(ligne, d.getElementById("context-sep-open"));
        } catch (e) { Components.utils.reportError(e); }
      }, { once: true });
    },
  };
  igorCc["@mozilla.org/observer-service;1"].getService(igorCi.nsIObserverService).addObserver(igorVeille, "domwindowopened", false);
} catch (e) { Components.utils.reportError(e); }
