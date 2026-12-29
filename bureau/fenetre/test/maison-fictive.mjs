// Une maison INVENTÉE pour les essais de la fenêtre « Maison » : rien ici ne décrit un vrai logement.
// Dessinée en large ci-dessous, puis tournée d'un quart : le plan rendu est plus haut que large, comme celui d'un mur.
const LARGE = {
  v: 1, cadre: [100, 100, 1300, 900], hauteur: 118,
  murs: [[100, 100, 1300, 140], [100, 860, 1300, 900], [100, 140, 140, 860], [1260, 140, 1300, 860], [680, 140, 712, 420], [680, 560, 712, 860], [140, 520, 420, 550], [560, 520, 680, 550], [712, 480, 980, 510], [1100, 480, 1260, 510]],
  fenetre: [300, 100, 560, 140], plante: [1200, 200],
  meubles: [
    { nom: "Canapé", boites: [[200, 200, 440, 290, 0, 74, 1], [200, 290, 440, 360, 0, 42, 1.1]] },
    { nom: "Table", boites: [[820, 220, 1040, 360, 62, 72, 1.3], [830, 230, 842, 242, 0, 62, .9], [1018, 338, 1030, 350, 0, 62, .9]] },
    { nom: "Lit", boites: [[180, 620, 420, 820, 0, 46, 1.05]] },
    { nom: "Plan de travail", fixe: true, boites: [[1160, 540, 1256, 840, 0, 86, .8]] },
    { nom: "Établi", boites: [[760, 600, 980, 690, 0, 80, .9]] }
  ],
  pieces: [{ nom: "Salon", boite: [140, 140, 680, 520] }, { nom: "Séjour", boite: [712, 140, 1260, 480] }, { nom: "Chambre", boite: [140, 550, 680, 860] }, { nom: "Atelier", boite: [712, 510, 1260, 860] }],
  emplacements: {
    "light.essai_plafond": { x: 400, y: 330, z: 190 }, "light.essai_lampadaire": { x: 600, y: 200, z: 150 }, "cover.essai_volet": { x: 430, y: 150, z: 120 }, "media_player.essai_enceinte": { x: 180, y: 470, z: 80 },
    "light.essai_table": { x: 930, y: 290, z: 190 }, "switch.essai_prise": { x: 1220, y: 440, z: 40 },
    "light.essai_chevet": { x: 460, y: 640, z: 70 }, "climate.essai_chauffage": { x: 160, y: 700, z: 60 },
    "light.essai_etabli": { x: 870, y: 640, z: 180 }, "fan.essai_ventilateur": { x: 1050, y: 780, z: 90 }
  }
};
const q = (r) => [r[1], r[0], r[3], r[2], ...r.slice(4)];
export const PLAN = { ...LARGE, cadre: q(LARGE.cadre), murs: LARGE.murs.map(q), fenetre: q(LARGE.fenetre), plante: [LARGE.plante[1], LARGE.plante[0]],
  meubles: LARGE.meubles.map((m) => ({ ...m, boites: m.boites.map(q) })), pieces: LARGE.pieces.map((p) => ({ nom: p.nom, boite: q(p.boite) })),
  emplacements: Object.fromEntries(Object.entries(LARGE.emplacements).map(([k, p]) => [k, { x: p.y, y: p.x, z: p.z }])) };
const t = (id, type, nom, piece, actif, valeur, texte, plus) => ({ id, type, nom, piece, actif, valeur, texte, commandable: true, couleur: null, blanc: null, sait: [], depuis: null, ...plus });
export function vue() {
  return {
    pieces: [
      { nom: "Salon", temperature: 21.4, tuiles: [
        t("light.essai_plafond", "lampe", "Plafonnier", "Salon", true, 70, "70 %", { sait: ["niveau", "blanc", "couleur"], blanc: { k: 2700, min: 2200, max: 6500 }, couleur: [255, 196, 130] }),
        t("light.essai_lampadaire", "lampe", "Lampadaire", "Salon", true, 40, "40 %", { sait: ["niveau"] }),
        t("cover.essai_volet", "volet", "Volet", "Salon", true, 100, "ouvert"),
        t("media_player.essai_enceinte", "son", "Enceinte", "Salon", false, null, "éteinte")] },
      { nom: "Séjour", temperature: 20.9, tuiles: [
        t("light.essai_table", "lampe", "Suspension", "Séjour", false, null, "éteinte", { sait: ["niveau"] }),
        t("switch.essai_prise", "prise", "<img src=x onerror=alert(1)>", "Séjour", false, null, "éteinte")] },
      { nom: "Chambre", temperature: 19.2, tuiles: [
        t("light.essai_chevet", "lampe", "Chevet", "Chambre", true, 25, "25 %", { sait: ["niveau", "blanc"], blanc: { k: null, min: 2200, max: 4000 }, couleur: [255, 140, 30] }),
        t("climate.essai_chauffage", "thermo", "Radiateur", "Chambre", true, 19, "19°")] },
      { nom: "Atelier", temperature: null, tuiles: [
        t("light.essai_etabli", "lampe", "Établi", "Atelier", false, null, "indisponible", { commandable: false, depuis: Date.parse("2026-12-27T08:12:00") }),
        t("fan.essai_ventilateur", "ventilateur", "Ventilateur", "Atelier", false, null, "éteint")] }
    ],
    ailleurs: [],
    securite: { alarme: { etat: "desarmee", mode: null, modes: ["absence", "nuit"], desarmable: true }, serrures: [{ id: "s_0123456789ab", nom: "Porte", etat: "verrouillee", commandable: true }] },
    ambiances: [{ id: "scene.essai_soiree", nom: "Soirée", piece: null }, { id: "scene.essai_lecture", nom: "Lecture", piece: "Salon" }, { id: "script.essai_cinema", nom: "Cinéma", piece: null }],
    dehors: 6.5, jour: false
  };
}
export const APPAREILS = [...Object.keys(LARGE.emplacements).map((id) => ({ id, nom: id.split(".")[1].replace("essai_", ""), type: "lampe" })), { id: "light.essai_neuve", nom: "Lampe neuve", type: "lampe" }, { id: "igor.voix", nom: "Voix d'Igor", type: "voix" }];

// Les onglets « Sécurité » et « Son » : une caméra, des détecteurs et une musique inventés, et ce que le service en répond.
export function salon() {
  const h = (hh, mm) => new Date(new Date().setHours(hh, mm, 0, 0)).getTime(), e = (id, nom, etat, plus) => ({ lecteur: "media_player.essai_" + id, nom, etat, titre: "", artiste: "", album: "", duree: null, position: null, volume: 40, pochette: null, groupe: [], ...plus });
  const el = (type, i, nom, artiste) => ({ uri: "library://" + type + "/" + i, type, nom, artiste: artiste || "", image: "abcdefghijklmno" + i });
  return {
    securite: { depuis: h(0, 5), camera: { nom: "Caméra", positions: ["Entrée", "Studio"], position: "Entrée", masquee: false },
      detecteurs: [{ genre: "mouvement", nom: "Entrée", etat: "calme", depuis: h(0, 9) }, { genre: "ouverture", nom: "Fenêtre", etat: "detecte", depuis: h(0, 8) }, { genre: "fumee", nom: "<img src=x onerror=alert(1)>", etat: "calme", depuis: null }],
      journal: [{ quoi: "detecte", genre: "mouvement", nom: "Entrée", a: h(0, 9) }, { quoi: "desarmee", a: h(0, 5) }, { quoi: "armee", a: h(0, 1) }] },
    lecteurs: [e("salon", "Salon", "lecture", { titre: "Matin clair", artiste: "Les Essais", album: "Banc d'essai", duree: 240, position: 65, volume: 35, pochette: "v1" }), e("cuisine", "Cuisine", "arret"), e("bain", "Salle de bain", "indisponible")],
    listes: { playlist: ["Réveil", "Cuisine du dimanche", "Travail calme", "Route", "Soirée", "Un nom de playlist beaucoup trop long pour sa case"].map((n, i) => el("playlist", i, n)), album: ["Banc d'essai", "Deuxième prise"].map((n, i) => el("album", i, n, "Les Essais")), radio: ["Radio Fictive"].map((n, i) => el("radio", i, n)) },
    son: { muet: false, tele: 20, igor: 60, bluetooth: { actif: true, appareils: [{ mac: "AA:BB:CC:DD:EE:01", nom: "Casque", connecte: false, batterie: null }] } }, panne: null
  };
}
export function repondreSalon(S, d, images) {
  const M = S.salon, trouver = (id) => M.lecteurs.find((x) => x.lecteur === id);
  const jpeg = (b) => ({ ok: true, type: "image/jpeg", image: b });
  if (d.commande === "maison_securite") return { ok: true, securite: JSON.parse(JSON.stringify({ ...M.securite, alarme: S.vue.securite.alarme })) };
  if (d.commande === "maison_camera") return !M.securite.camera ? { ok: false, erreur: "aucune_camera" } : M.securite.camera.masquee ? { ok: false, erreur: "masquee" } : jpeg(images.camera);
  if (d.commande === "maison_photo") return { ok: true };
  if (d.commande === "maison_camera_regler") {
    if (d.masquee === false && d.confirme !== "jeton-" + S.jetons) return { ok: false, erreur: "a_confirmer", question: "Afficher la caméra ?", confirme: "jeton-" + ++S.jetons };
    if (d.masquee === true && S.vue.securite.alarme && S.vue.securite.alarme.etat !== "desarmee" && d.confirme !== "jeton-" + S.jetons) return { ok: false, erreur: "a_confirmer", question: "L'alarme est armée. Masquer la caméra ?", confirme: "jeton-" + ++S.jetons };
    if (d.position) M.securite.camera.position = d.position; else M.securite.camera.masquee = d.masquee;
    return { ok: true };
  }
  if (/^maison_musique/.test(d.commande) && M.panne) return { ok: false, erreur: M.panne };
  if (d.commande === "maison_musique") return { ok: true, musique: JSON.parse(JSON.stringify({ etat: trouver(d.lecteur || M.lecteurs[0].lecteur), lecteurs: M.lecteurs })) };
  if (d.commande === "maison_musique_image") return jpeg(images.pochettes[d.image ? +d.image.at(-1) % 6 : 5]);
  if (d.commande === "maison_musique_liste") return d.q ? { ok: true, trouve: { titres: [{ uri: "library://track/1", type: "track", nom: "Matin clair", artiste: "Les Essais", image: null }], albums: M.listes.album.slice(0, 1) } } : { ok: true, elements: M.listes[d.type] };
  if (d.commande === "maison_musique_agir") {
    const x = trouver(d.lecteur);
    if (d.geste === "pause" || d.geste === "lecture") x.etat = d.geste; if (d.geste === "volume") x.volume = d.valeur; if (d.geste === "joindre") x.groupe = [d.lecteur, d.avec]; if (d.geste === "quitter") x.groupe = [];
    return { ok: true };
  }
  if (d.commande === "maison_son") return { ok: true, son: JSON.parse(JSON.stringify(M.son)) };
  if (d.commande === "maison_son_agir") {
    if (d.geste === "volume") M.son[d.cible] = d.valeur; if (d.geste === "muet") M.son.muet = d.muet;
    if (d.geste === "bluetooth" && d.appareil) M.son.bluetooth.appareils.find((x) => x.mac === d.appareil).connecte = d.action === "connecter";
    return { ok: true, son: JSON.parse(JSON.stringify(M.son)) };
  }
  return null;
}
