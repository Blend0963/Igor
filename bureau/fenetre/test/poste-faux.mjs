// Pour essayer le terminal de la page « Homelab » : un FAUX igor-poste complet, derrière un faux pont, et un FAUX terminal, dessiné
// au-dessus de la page là où `placerTerminal` le demande (comme le vrai composant natif). Tout est inventé (192.0.2.x).
// `window.__poste` donne à l'essai les commandes : l'état, les commandes reçues, ce qui est écrit à l'invite, « Entrée ».

export const machine = (nom, titre, plus) => ({ nom, titre, adresse: "192.0.2." + (10 + nom.length), utilisateur: "admin", port: 22, genre: "linux", fixe: false, ...plus });
export const MACHINES = [
  machine("vm-services", "vm-services", { adresse: "192.0.2.21", web: { port: 9443, https: true } }), machine("noeud-un", "Serveur un", { adresse: "192.0.2.2", utilisateur: "root", web: { port: 8006, https: true }, fixe: true }),
  machine("opnsense", "OPNsense", { adresse: "192.0.2.1", utilisateur: "root", genre: "freebsd", web: { port: 443, https: true }, igor: "opn" }),
  machine("vm-cartes", "vm-cartes", { adresse: "192.0.2.22" }), machine("vm-musique", "vm-musique", { adresse: "192.0.2.23", cle: "~/.ssh/id_essai" }), machine("vm-web", "vm-web", { adresse: "192.0.2.24" }),
  machine("ct-dns", "ct-dns", { adresse: "192.0.2.25", utilisateur: "root" }), machine("vm-filtre", "vm-filtre", { adresse: "192.0.2.26" }), machine("vm-atelier", "vm-atelier", { adresse: "192.0.2.27" }),
];
// Les mêmes machines vues par Igor, et trois qu'il connaît sans qu'elles aient un terminal.
export function elements() {
  const e = (n, nom, type, plus) => ({ id: "h_" + String(n).padStart(10, "0"), nom, type, etat: "on", zone: "20", hote: type === "hote" ? null : "h_0000000001", cpu: null, memoire: null, lxc: type === "ct", adresse: "", mac: "", fabricant: "", systeme: "Debian 13", wifi: null, vpn: null, infos: [], actions: [], dormantes: 0, ...plus });
  return [e(1, "Serveur un", "hote", { adresse: "192.0.2.2", cpu: 34, memoire: 61, systeme: "Proxmox VE 9" }), e(2, "vm-services", "vm", { adresse: "192.0.2.21", cpu: 34, memoire: 61 }), e(3, "vm-cartes", "vm", { adresse: "192.0.2.22", cpu: 3, memoire: 55 }),
    e(4, "vm-musique", "vm", { adresse: "192.0.2.23", cpu: 6, memoire: 31 }), e(5, "vm-web", "vm", { adresse: "192.0.2.24", cpu: 4, memoire: 28 }), e(6, "ct-dns", "ct", { adresse: "192.0.2.25", cpu: 2, memoire: 38, systeme: "Debian 13, LXC" }),
    e(7, "vm-filtre", "vm", { adresse: "192.0.2.26", cpu: 5, memoire: 40 }), e(8, "vm-atelier", "vm", { adresse: "192.0.2.27", etat: "off" }),
    e(9, "vm-sauvegarde", "vm", { adresse: "192.0.2.28", cpu: 1, memoire: 22 }), e(10, "Serveur deux", "hote", { adresse: "192.0.2.3", cpu: 12, memoire: 44, systeme: "Proxmox VE 9" }), e(11, "vm-essais", "vm", { hote: "h_0000000010", etat: "on", cpu: 2, memoire: 9 }),
    e(12, "Lampe d'essai <b>x</b>", "appareil", { adresse: "198.51.100.9" })];
}

// ----- dans la page -----
function dansLaPage(DEPART) {
  const signal = () => { const l = []; const s = (...a) => l.forEach((f) => f(...a)); s.connect = (f) => l.push(f); return s; };
  const COMPOSE = "services:\n  taches:\n    image: exemple/taches\n    restart: unless-stopped\n    volumes:\n      - ./donnees:/data\n    ports:\n      - 4533:4533", J = "20:12:04 démarrage\n20:12:05 base ouverte\n20:14:31 lecture des fichiers\n20:14:52 412 morceaux ajoutés";
  const f = (nom, taille, plus) => ({ nom, utilisable: true, dossier: false, lien: false, taille, date: 1766000000 + nom.length, ...plus }), d = (nom) => f(nom, null, { dossier: true });
  const DOSSIERS = { "/": [d("etc"), d("home"), d("root"), d("var")], "/home": [d("user")], "/home/user": [d("nuage"), d("taches"), f("sauve.sh", 214), f("sauvegarde.tar.gz", 2.1e9)], "/home/user/taches": [d("donnees"), f(".env", 120), f("compose.yaml", 164), f("journal.log", 14e6)],
    "/home/user/taches/donnees": [f("taches.db", 86e6)], "/home/user/nuage": Array.from({ length: 40 }, (_, i) => f("photo-" + String(i + 1).padStart(2, "0") + ".jpg", 3e6 + i * 1e5)), "/root": [d("scripts"), f("notes.txt", 800)], "/etc": [d("ssh"), f("hostname", 9)], "/var": [d("log")],
    "/hostile": [f("<img src=x onerror=alert(1)>.txt", 3), f("‮gpj.exe", 3), f("ligne\ufffdfausse", 3, { utilisable: false }), f("$(reboot);&.sh", 9), f("a".repeat(180) + ".txt", 4)] };
  const GESTES = { "/home/user/taches": [["Démarrer", "docker compose up -d", true], ["Voir le journal", "docker compose logs --tail 50", false], ["Télécharger les images", "docker compose pull", true], ["Arrêter", "docker compose down", true], ["Suivre journal.log", "tail -f journal.log", false]] };
  const SYS = { "noeud-un": "Proxmox VE 9", opnsense: "FreeBSD 14", local: "NixOS 26.05", "ct-dns": "Debian 13, LXC" };
  const onglet = (nom, plus) => {
    const m = F.etat.machines.find((x) => x.nom === nom) || { titre: "Local", genre: "linux", utilisateur: "igor" }, racine = m.utilisateur === "root";
    return { nom, titre: m.titre, genre: m.genre, lien: "ouverte", motDePasse: false, cleAbsente: false, etat: "invite", dossier: nom === "local" ? "/home/igor" : racine ? "/root" : "/home/user", derniere: null, systeme: SYS[nom] || "Debian 13", releve: nom === "local" ? null : { cpu: 12, memoire: 38, disque: 22 }, conteneurs: null, ports: [], depuis: 3.6e6, ...plus };
  };
  const F = window.__poste = { etat: { machines: DEPART.machines, erreurs: [], onglets: [], actif: "local", deux: null, ensemble: false, fenetre: true }, recus: [], cadres: [], textes: {}, saisie: {}, focus: 0, tailles: [], arrets: [], absent: DEPART.absent || null, essai: null, lent: false, refus: {}, onglet, DOSSIERS };
  F.etat.onglets = DEPART.vide ? [onglet("local")] : [onglet("local"), onglet("vm-services", { dossier: "/home/user/taches", derniere: { rang: 2, commande: "docker compose up -d", code: 0 }, releve: { cpu: 34, memoire: 61, disque: 63 }, conteneurs: ["taches", "nuage", "coffre", "photos", "itineraires", "authentification", "portail"].map((nom, i) => ({ nom, marche: i !== 4 })), ports: [{ nom: "Nuage", port: 9001 }, { nom: "Coffre", port: 9002 }] }), onglet("noeud-un")];
  F.etat.actif = DEPART.vide ? "local" : "vm-services";
  F.textes = { "vm-services": [["i", "~", "cd taches"], ["i", "~/taches", "docker compose up -d"], ["v", "✔ Conteneur démarré  0,8 s"]] };

  const pont = window.__pont = { repondu: signal(), session: signal(), montrer: signal(), posteRepondu: signal(), posteFlux: signal(), posteEtat: signal(), terminalRaccourci: signal(),
    demander: (n, t) => window.__service(t).then((r) => pont.repondu(n, r)),
    pret: () => { F.prets = (F.prets || 0) + 1; setTimeout(() => F.dire(), 0); },
    poste: (n, t) => { const q = JSON.parse(t); F.recus.push(q); Promise.resolve(repondre(q, (o) => pont.posteFlux(n, JSON.stringify(o)), n)).then((r) => { if (r) pont.posteRepondu(n, JSON.stringify(r)); }); },
    posteArreter: (n) => F.arrets.push(n), placerTerminal: (t) => { F.cadres.push(JSON.parse(t)); dessiner(); }, terminalFocus: () => { F.focus++; if (document.activeElement) document.activeElement.blur(); F.aLeClavier = true; }, terminalTaille: (t) => F.tailles.push(JSON.parse(t).sens) };
  document.addEventListener("focusin", (e) => { if (!e.target.classList || !e.target.classList.contains("trou")) F.aLeClavier = false; });
  if (DEPART.ancien) ["poste", "posteRepondu"].forEach((k) => delete pont[k]);
  window.qt = { webChannelTransport: {} };
  window.QWebChannel = function (t, pret) { setTimeout(() => pret({ objects: { pont } }), 0); };

  F.dire = () => { pont.posteEtat(JSON.stringify(F.absent ? { absent: F.absent } : { etat: F.etat })); dessiner(); };
  F.changer = (nom, plus) => { Object.assign(F.etat.onglets.find((o) => o.nom === nom), plus); F.dire(); };
  const actif = () => F.etat.onglets.find((o) => o.nom === F.etat.actif);
  // « Entrée » dans le terminal : la commande écrite part, et finit.
  F.entree = (code = 0, sortie = "") => { const o = actif(), c = F.saisie[o.nom] || ""; F.saisie[o.nom] = ""; (F.textes[o.nom] = F.textes[o.nom] || []).push(["i", court(o), c], ...(sortie ? sortie.split("\n").map((l) => ["t", l]) : [])); o.derniere = { rang: (o.derniere ? o.derniere.rang : 0) + 1, commande: c, code }; F.dire(); };
  const court = (o) => o.dossier === null ? "" : o.dossier.replace(/^\/home\/[^/]+/, "~");
  const RISQUE = /^(sudo )?(rm |apt (full-)?upgrade|docker compose down|docker system prune|pveupgrade)/, pause = (ms) => new Promise((r) => setTimeout(r, ms));
  async function repondre(q, flux, n) {
    if (F.absent) return { ok: false, erreur: "poste_absent" };
    if (F.refus[q.commande]) return { ok: false, erreur: F.refus[q.commande] };
    const e = F.etat, o = e.onglets.find((x) => x.nom === q.nom), m = e.machines.find((x) => x.nom === q.nom), fin = (r) => { setTimeout(F.dire, 0); return { ok: true, ...r }; };
    switch (q.commande) {
      case "ouvrir": if (!m && q.nom !== "local") return { ok: false, erreur: "machine_inconnue" }; if (!o) e.onglets.push(onglet(q.nom, F.lent ? { lien: "connexion", etat: "inconnu", dossier: null, systeme: "", releve: null } : {})); if (e.deux === q.nom) e.deux = e.actif; e.actif = q.nom; return fin();
      case "reconnecter": o.lien = "connexion"; return fin();
      case "fermer": if (o.etat === "occupe" && !q.confirme) return { ok: false, erreur: "a_confirmer" }; e.onglets = e.onglets.filter((x) => x !== o); if (e.deux === q.nom) e.deux = null; if (e.actif === q.nom) { e.actif = e.onglets.at(-1).nom; if (e.deux === e.actif) e.deux = null; } return fin();
      case "diviser": if (q.nom && !o) e.onglets.push(onglet(q.nom)); e.deux = q.nom; if (!q.nom) e.ensemble = false; return fin();
      case "ensemble": e.ensemble = q.actif; return fin();
      case "ecrire": case "supprimer": { const t = q.commande === "supprimer" ? "rm " + q.chemin.split("/").pop() : q.texte; if (o.etat === "occupe") return { ok: false, erreur: "occupe" }; if (RISQUE.test(t) && !q.confirme) return { ok: false, erreur: "a_confirmer", texte: t }; F.saisie[q.nom] = t; if (e.ensemble) F.saisie[e.deux] = t; return fin(); }
      case "editer": F.saisie[q.nom] = "nano " + q.chemin.split("/").pop(); return fin();
      case "cd": (F.textes[q.nom] = F.textes[q.nom] || []).push(["i", court(o), "cd " + q.chemin]); o.dossier = q.chemin; o.derniere = { rang: (o.derniere ? o.derniere.rang : 0) + 1, commande: "cd " + q.chemin, code: 0 }; return fin();
      case "fichiers": { const c = q.chemin || o.dossier; await pause(20); return DOSSIERS[c] ? { ok: true, chemin: c, chez: "/home/user", entrees: DOSSIERS[c], tronque: false, gestes: (GESTES[c] || [["Espace disque", "df -h", false], ["Conteneurs", "docker ps", false], ["Mettre à jour", "sudo apt upgrade", true]]).map(([nom, commande, modifie]) => ({ nom, commande, modifie })) } : { ok: true, chemin: c, chez: "/home/user", entrees: [], tronque: false, gestes: [] }; }
      case "apercu": return q.chemin.endsWith(".env") ? { ok: false, erreur: "acces_refuse" } : { ok: true, texte: /yaml$/.test(q.chemin) ? COMPOSE : /log$/.test(q.chemin) ? J : /\.(txt|sh)$/.test(q.chemin) ? "<script>window.__pirate=1</script>" : null, tronque: /log$/.test(q.chemin) };
      case "recevoir": case "envoyer": flux({ fait: 5.2e6, total: 14e6 }); F.finir = () => pont.posteRepondu(n, JSON.stringify({ ok: true, nom: q.commande === "envoyer" ? "photo.jpg" : q.chemin.split("/").pop(), dossier: "~/Téléchargements" })); F.avancer = (fait) => flux({ fait, total: 14e6 }); return null;
      case "sortie": return F.sortie || { ok: true, commande: "docker compose up -d", texte: "Conteneur démarré\nMOT=[masqué]", lignes: 2, masquees: 1, tronquee: false, confidentielle: false, inconnue: false, rang: 2 };
      case "cle": await pause(20); return { ok: true, genre: "ed25519", empreinte: "SHA256:" + "aB3".repeat(14) + "x" };
      case "cle_accepter": F.accepte = q.empreinte; if (o && o.lien === "cle_inconnue") { o.lien = "ouverte"; return fin(); } return { ok: true };
      case "cle_installer": if (!e.onglets.some((x) => x.nom === "local")) e.onglets.unshift(onglet("local")); e.actif = "local"; F.saisie.local = "ssh-copy-id -i ~/.ssh/id_ed25519.pub " + m.utilisateur + "@" + m.adresse; return fin();
      case "cles_ici": return F.cles || { ok: true, cles: [{ nom: "id_ed25519", chemin: "~/.ssh/id_ed25519", genre: "ed25519", agent: true }, { nom: "id_essai", chemin: "~/.ssh/id_essai", genre: "ed25519", agent: false }], agent: true };
      case "machine_ecrire": { const nom = q.machine.nom || q.machine.titre.toLowerCase().replace(/[^a-z0-9]+/g, "-"); if (e.machines.some((x) => x.nom === nom && x.nom !== q.ancien)) return { ok: false, erreur: "nom_pris" }; const neuve = { ...q.machine, nom, fixe: false }, i = e.machines.findIndex((x) => x.nom === q.ancien); if (i >= 0) e.machines[i] = neuve; else e.machines.push(neuve); setTimeout(F.dire, 0); await pause(5); return { ok: true, nom }; }
      case "machine_retirer": e.machines = e.machines.filter((x) => x !== m); e.onglets = e.onglets.filter((x) => x.nom !== q.nom); return fin();
      case "essayer": {
        const ordre = ["adresse", "port", "empreinte", "cle", "suivi"], x = (typeof F.essai === "function" ? F.essai(q) : F.essai) || {}, detail = { adresse: (q.machine || m).adresse, port: "SSH-2.0-OpenSSH_9.9", suivi: "bash" };
        for (const etape of ordre) {
          flux({ etape, etat: "encours" }); await pause(F.pause || 5);
          if (x.etape === etape && !(etape === "empreinte" && F.accepte)) { flux({ etape, etat: "echec", code: x.code, ...x.plus }); ordre.slice(ordre.indexOf(etape) + 1).forEach((s) => flux({ etape: s, etat: "passee" })); return { ok: true, reussi: false }; }
          flux({ etape, etat: "ok", ...(detail[etape] ? { detail: detail[etape] } : {}) });
        }
        return { ok: true, reussi: true };
      }
      case "web": return { ok: true };
    }
    return { ok: false, erreur: "requete_invalide" };
  }

  // ----- le faux terminal : un rectangle opaque, au-dessus de TOUT, comme le vrai -----
  function dessiner() {
    let t = document.getElementById("faux-terminal"); const c = F.cadres.at(-1);
    if (!t) { t = document.createElement("div"); t.id = "faux-terminal"; document.documentElement.appendChild(t); }
    t.style.cssText = c && !F.absent ? `position:fixed;left:${c.x}px;top:${c.y}px;width:${c.l}px;height:${c.h}px;z-index:2147483647;pointer-events:none;overflow:hidden;background:#1c1c1b;color:#dcd6cb;font:14.5px/1.6 "JetBrains Mono","DejaVu Sans Mono",monospace;display:flex` : "display:none";
    t.textContent = "";
    if (!c || F.absent) return;
    const gauche = F.etat.deux && F.ordre && F.ordre.includes(F.etat.actif) && F.ordre.includes(F.etat.deux) ? F.ordre : (F.ordre = F.etat.deux ? [F.etat.actif, F.etat.deux] : [F.etat.actif]);
    gauche.forEach((nom, i) => {
      const o = F.etat.onglets.find((x) => x.nom === nom), p = document.createElement("div"); if (!o) return; p.style.cssText = "flex:1;min-width:0;white-space:pre-wrap" + (i ? ";border-left:1px solid #ffffff14;padding-left:18px" : "");
      const mot = (texte, couleur) => { const s = document.createElement("span"); s.textContent = texte; if (couleur) s.style.color = couleur; p.appendChild(s); }, invite = (d) => { mot((nom === "local" ? "" : o.titre + ":") + d, "rgb(108,182,230)"); mot(" ❯ ", "rgb(226,169,74)"); };
      (F.textes[nom] || []).forEach((l) => { if (l[0] === "i") { invite(l[1]); mot(l[2] + "\n"); } else mot(l[1] + "\n", l[0] === "v" ? "rgb(127,199,154)" : ""); });
      if (o.lien === "ouverte" && o.etat !== "occupe") { invite(court(o)); mot(F.saisie[nom] || "", "#fff"); if (nom === F.etat.actif) mot("▏", "rgb(226,169,74)"); } else if (o.motDePasse) mot(`${o.nom}'s password: `);
      t.appendChild(p);
    });
  }
}
export const fauxPoste = (depart = {}) => `(${dansLaPage.toString()})(${JSON.stringify({ machines: MACHINES, ...depart })});`;

// ----- le cadre de la page, réduit au strict nécessaire, tant que la vraie page ne charge pas ces fichiers -----
function cadreDeLEssai() {
  const I = window.Igor, H = window.IgorHomelab = window.IgorHomelab || {}, el = I.el; H.vues = H.vues || {}; H.dom = H.dom || {}; H.etat = Object.assign({ onglet: "terminal", h: null, choix: null }, H.etat || {}); H.etat.onglet = "terminal";
  const ONGLETS = [["reseau", "Réseau"], ["machines", "Machines"], ["conteneurs", "Conteneurs"], ["dns", "DNS"], ["regles", "Règles"], ["terminal", "Terminal"]];
  const autre = { construire(g) { const c = el("section", "carte tab"); c.appendChild(el("div", "tt", null, [el("h3", null, "Machines virtuelles")])); g.appendChild(c); }, dessiner() {}, quitter() {}, fiche(d) { if (d.firstChild && d.firstChild.dite === "autre") return; I.vider(d); const c = el("div", "carte"); c.dite = "autre"; c.appendChild(el("h3", null, "Fiche")); const b = el("button", "b", "Terminal"); b.id = "terminal-de-fiche"; b.onclick = () => H.term.ouvrirPour(window.__cible || "h_0000000003"); c.appendChild(b); d.appendChild(c); } };
  H.vue = () => H.vues[H.etat.onglet] || autre;
  H.elementDe = (id) => ((H.etat.h || {}).elements || []).find((e) => e.id === id) || null;
  H.dessiner = () => { H.vue().dessiner(); H.vue().fiche(H.dom.droite); };
  H.ouvrir = (o) => { H.vue().quitter(); H.etat.onglet = o; H.etat.choix = null; H.construire(); };
  H.construire = () => {
    const page = I.vider(document.getElementById("page"));
    I.tete("Homelab", [I.segments(ONGLETS, H.etat.onglet, H.ouvrir)]);
    page.appendChild(H.dom.corps = el("div", "corps", null, [H.dom.gauche = el("div", "gauche"), H.dom.droite = el("div", "droite")]));
    H.dom.droite.id = "fiche"; H.vue().construire(H.dom.gauche); H.dessiner(); if (H.vue() === autre && H.term.voletOuvert) H.term.volet(H.dom.corps);
  };
  H.fermerDialogue = () => { const q = document.getElementById("q"); if (q) q.remove(); H.dom.gauche.inert = false; };
  H.dialogue = (c, o) => { H.fermerDialogue(); const q = el("div"); q.id = "q"; const d = el("div"); d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-label", (o && o.nom) || ""); d.appendChild(c); q.appendChild(d); document.body.appendChild(q); };
  H.recherche = () => { window.__recherche = (window.__recherche || 0) + 1; };
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && document.getElementById("q")) H.fermerDialogue(); });
  I.page({ charger: () => I.demander("homelab", {}).then((r) => { if (r.ok) H.etat.h = r; H.construire(); }), chercher: H.recherche, montrer: (p, o) => { if (o) H.ouvrir(o); } });
}
export const CADRE = `(${cadreDeLEssai.toString()})();`;
