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
    securite: { alarme: { etat: "desarmee", mode: null, modes: ["absence", "nuit"], desarmable: true }, serrures: [{ nom: "Porte", etat: "verrouillee" }] },
    ambiances: [{ id: "scene.essai_soiree", nom: "Soirée", piece: null }, { id: "scene.essai_lecture", nom: "Lecture", piece: "Salon" }, { id: "script.essai_cinema", nom: "Cinéma", piece: null }],
    dehors: 6.5, jour: false
  };
}
export const APPAREILS = [...Object.keys(LARGE.emplacements).map((id) => ({ id, nom: id.split(".")[1].replace("essai_", ""), type: "lampe" })), { id: "light.essai_neuve", nom: "Lampe neuve", type: "lampe" }, { id: "igor.voix", nom: "Voix d'Igor", type: "voix" }];
