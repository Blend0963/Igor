// Essai des onglets « Sécurité » (la caméra, l'alarme, les détecteurs) et « Son » (la musique, les volumes, les enceintes, le
// Bluetooth) de la fenêtre « Maison ». Une caméra et une musique inventées (maison-fictive.mjs), jamais le vrai matériel.
//   NODE_PATH=$(npm root -g) node bureau/fenetre/test/salon.mjs      captures dans bureau/fenetre/banc/captures/
import { navigateur, capture, calme, pastille, relire, deborde, onglet, piece, tuile, ouvrir, fauxService, check, finir } from "./outils.mjs";

// ===== 5 bis. l'onglet « Sécurité » =====
console.log("Sécurité");
let S = fauxService(), n = 0;
let { page, dehors, erreurs } = await ouvrir(S);
await page.waitForSelector("#pastilles .pa"); await page.waitForTimeout(300);
const vues = (S, c, n = 0) => S.appels.slice(n).filter((d) => d.commande === c);
const peinte = (page, quoi) => page.evaluate((q) => { const c = document.querySelector(q); if (!c) return false; const d = c.getContext("2d").getImageData(c.width / 2 | 0, c.height / 2 | 0, 1, 1).data; return d[3] === 255; }, quoi);
check("onglet fermé : ni la caméra ni la musique ne sont demandées", !vues(S, "maison_camera").length && !vues(S, "maison_musique").length);
await onglet(page, "Sécurité"); await page.waitForTimeout(500);
check("la caméra est dessinée, « Direct », et ni plan, ni pièces, ni rangée du bas", await peinte(page, ".film") && (await page.locator(".direct").innerText()) === "Direct" && await page.locator("#scene").isHidden() && await page.locator("#pieces").isHidden() && await page.locator("#gestes").isHidden());
check("l'alarme, les détecteurs, la porte et les événements du jour, sans rien interpréter", await page.locator("#salon").innerText().then((x) => ["Alarme désarmée", "Entrée", "Aucun mouvement", "Porte", "Alarme armée", "<img src=x onerror=alert(1)>"].every((m) => x.includes(m))) && await page.locator("#salon img").count() === 0, await page.locator("#salon").innerText());
await capture(page, "20-securite.png");
let vuesAvant = vues(S, "maison_camera").length; await page.waitForTimeout(2300);
check("l'image se renouvelle, une par seconde environ", vues(S, "maison_camera").length - vuesAvant >= 1 && vues(S, "maison_camera").length - vuesAvant <= 3, vues(S, "maison_camera").length - vuesAvant);
n = S.appels.length;
await page.locator(".rang .seg button", { hasText: "Studio" }).click(); await page.waitForTimeout(250);
check("la position : un clic", JSON.stringify(vues(S, "maison_camera_regler", n)) === JSON.stringify([{ position: "Studio", commande: "maison_camera_regler" }]) && (await page.locator(".rang .seg .on").innerText()) === "Studio");
await page.locator(".rang .b", { hasText: "Prendre une photo" }).click(); await page.waitForTimeout(250);
check("« Prendre une photo » : le service seul, sans image ni nom", JSON.stringify(vues(S, "maison_photo", n)) === JSON.stringify([{ commande: "maison_photo" }]) && (await page.locator("#mot").innerText()) === "Photo enregistrée");
n = S.appels.length;
await page.locator(".ala + .modes .b, .sous + .modes .b", { hasText: "Absence" }).click(); await page.waitForTimeout(400);
check("armer depuis l'onglet : un clic", S.vue.securite.alarme.etat === "armee" && vues(S, "maison_alarme", n).length === 1 && await page.locator("#question").isHidden());
const avantSerrure = n; n = S.appels.length; S.refuseSerrure = true;
await page.locator(".reste .b", { hasText: "Déverrouiller" }).click(); await page.waitForTimeout(300);
check("la serrure : la question est celle du service, refusée rien ne change et la page ne montre rien", JSON.stringify(vues(S, "maison_serrure", n)) === JSON.stringify([{ commande: "maison_serrure", id: "s_0123456789ab", action: "deverrouiller" }]) && S.vue.securite.serrures[0].etat === "verrouillee" && await page.locator("#question").isHidden() && await page.locator("#mot").isHidden());
S.refuseSerrure = false; await page.locator(".reste .b", { hasText: "Déverrouiller" }).click(); await page.waitForTimeout(2200);
check("acceptée : le bouton devient « Verrouiller », qui part d'un clic", await page.locator(".reste .b", { hasText: "Verrouiller" }).count() === 1);
await page.locator(".reste .b", { hasText: "Verrouiller" }).click(); await page.waitForTimeout(2200);
check("verrouillée de nouveau", S.vue.securite.serrures[0].etat === "verrouillee");
n = avantSerrure; S.vue.securite.alarme.etat = "declenchee"; await page.waitForTimeout(5300);
check("l'alarme sonne : la carte devient rouge", await page.locator(".sonne").count() === 1 && (await page.locator(".sonne").innerText()).includes("Alarme déclenchée"));
await capture(page, "21-securite-sonne.png");
await page.locator(".sonne .b", { hasText: "Désarmer" }).click();
check("« Désarmer » demande le code, rien n'est encore parti", await page.locator("#alarme input").isVisible() && vues(S, "maison_alarme", n).length === 1 && (await deborde(page)).length === 0, await deborde(page));
await capture(page, "22-securite-code.png");
await page.locator("#alarme input").fill("4821"); await page.locator("#alarme input").press("Enter"); await page.waitForTimeout(400);
check("le bon code désarme", S.vue.securite.alarme.etat === "desarmee"); await page.keyboard.press("Escape");
await page.locator(".rang .b", { hasText: "Masquer la caméra" }).click(); await page.waitForTimeout(300);
vuesAvant = vues(S, "maison_camera").length; await page.waitForTimeout(1500);
check("caméra masquée : l'image est effacée et n'est plus demandée", vues(S, "maison_camera").length === vuesAvant && !await peinte(page, ".film") && (await page.locator(".vue").innerText()).includes("Caméra masquée"));
await page.locator(".rang .b", { hasText: "Afficher la caméra" }).click(); await page.waitForTimeout(250);
check("la remontrer passe par la question du site", await page.locator("#question").isVisible());
await page.locator("#question .b", { hasText: "Confirmer" }).click(); await page.waitForTimeout(700);
check("confirmée : l'image revient", await peinte(page, ".film"));
await onglet(page, "Maison"); vuesAvant = vues(S, "maison_camera").length; await page.waitForTimeout(1500);
check("onglet quitté : la caméra n'est plus demandée, son image n'est plus dans la page", vues(S, "maison_camera").length === vuesAvant && !await peinte(page, ".film") && await page.locator("#scene").isVisible());
await onglet(page, "Sécurité"); await page.waitForTimeout(500);
S.erreur = "verrouille"; await page.evaluate("window.__pont.session(true)"); await page.waitForTimeout(300); vuesAvant = vues(S, "maison_camera").length; await page.waitForTimeout(1300);
check("écran verrouillé : la page est vide, la caméra n'est plus demandée", await page.locator(".film").count() === 0 && vues(S, "maison_camera").length === vuesAvant);
S.erreur = null; await page.evaluate("window.__pont.session(false)"); await page.waitForTimeout(600);
await onglet(page, "Sécurité");
S.salon.securite.camera = null; S.salon.securite.detecteurs = []; S.salon.securite.journal = []; S.vue.securite.alarme = null; S.vue.securite.serrures = [];
await relire(page); await page.waitForTimeout(5300);
check("sans caméra, ni alarme, ni détecteur : c'est dit, sans bouton", await page.locator("#salon").innerText().then((x) => ["Aucune caméra", "Aucune alarme", "Aucun détecteur", "Aucun événement"].every((m) => x.includes(m))) && await page.locator("#salon .b").count() === 0, await page.locator("#salon").innerText());
check("aucune requête n'est sortie, aucune erreur", dehors.length === 0 && erreurs.length === 0, { dehors, erreurs });
await page.context().close();

// ===== ce qui traîne, ce qui échoue =====
console.log("Sécurité : lenteurs et pannes");
S = fauxService();
({ page, dehors, erreurs } = await ouvrir(S));
await page.waitForSelector("#pastilles .pa"); await onglet(page, "Sécurité"); await page.waitForTimeout(500);
S.occupes = 2; await page.locator(".ala + .modes .b, .sous + .modes .b", { hasText: "Absence" }).click(); await page.waitForTimeout(1200);
check("pont occupé : le geste repasse, aucune erreur n'est dite", S.vue.securite.alarme.etat === "armee" && await page.locator("#mot.al").isHidden() && (await page.locator(".ala").innerText()).includes("Alarme armée"));
S.lent = { maison_camera: 6000 }; await page.waitForTimeout(5200);
check("l'image tarde : « Direct » disparaît", (await page.locator(".direct").innerText()) === "Image figée" && (await page.locator(".quand").innerText()).startsWith("Dernière image"), await page.locator(".direct").innerText());
S.lent = {}; S.pannes = { maison_securite: "igor_indisponible" }; await page.evaluate(() => 0); await page.waitForTimeout(16500);
check("les détecteurs illisibles depuis trop longtemps ne sont plus montrés ; l'alarme, si", (await page.locator("#salon").innerText()).includes("Détecteurs hors ligne") && (await page.locator(".ala").innerText()).includes("Alarme armée"), await page.locator("#salon").innerText());
check("aucune requête n'est sortie, aucune erreur", dehors.length === 0 && erreurs.length === 0, { dehors, erreurs });
await page.context().close();

// ===== 5 ter. l'onglet « Son » =====
console.log("Son");
S = fauxService();
({ page, dehors, erreurs } = await ouvrir(S));
await page.waitForSelector("#pastilles .pa");
await onglet(page, "Son"); await page.waitForTimeout(700);
check("ce qui joue : titre, artiste, pochette dessinée", (await page.locator(".joue").innerText()).includes("Matin clair") && await peinte(page, ".poc canvas"));
check("trois volumes, Musique, Télé, Igor, et aucun volume général", (await page.locator(".vol b").allInnerTexts()).join("|") === "Musique|Télé|Igor");
check("les playlists, et leurs images", await page.locator(".alb").count() === 6 && await peinte(page, ".alb canvas"));
check("deux images demandées à la fois au plus, une seule fois chacune", new Set(vues(S, "maison_musique_image").map((d) => JSON.stringify(d))).size === vues(S, "maison_musique_image").length);
await capture(page, "23-son.png");
const mAgir = (n) => vues(S, "maison_musique_agir", n).map(({ commande, ...d }) => d), LE = "media_player.essai_salon";
n = S.appels.length;
await page.locator('.cmd .b[aria-label="Pause"]').click(); await page.waitForTimeout(200);
check("pause : le bouton change tout de suite, un seul ordre", JSON.stringify(mAgir(n)) === JSON.stringify([{ geste: "pause", lecteur: LE }]) && await page.locator('.cmd .b[aria-label="Lire"]').count() === 1, mAgir(n));
n = S.appels.length;
for (const nom of ["Précédent", "Suivant", "Ajouter aux favoris"]) { await page.locator('.cmd .b[aria-label="' + nom + '"]').click(); await page.waitForTimeout(150); }
check("précédent, suivant, favori", mAgir(n).map((d) => d.geste).join() === "precedent,suivant,favori", mAgir(n));
n = S.appels.length;
const viser = async (nom, part) => { const b = await page.locator('.vol .cur[aria-label="' + nom + '"]').boundingBox(); await page.mouse.click(b.x + b.width * part, b.y + b.height / 2); await page.waitForTimeout(250); };
await viser("Musique", .5); await viser("Télé", .25); await viser("Igor", .75);
check("chaque volume part seul vers le sien", mAgir(n).length === 1 && mAgir(n)[0].geste === "volume" && Math.abs(mAgir(n)[0].valeur - 50) <= 1 && vues(S, "maison_son_agir", n).map((d) => d.geste + d.cible).join() === "volumetele,volumeigor" && Math.abs(S.salon.son.igor - 75) <= 1, S.appels.slice(n));
n = S.appels.length;
await page.locator(".lien", { hasText: "Couper le son" }).click(); await page.waitForTimeout(250);
check("« Couper le son », puis « Rétablir le son »", vues(S, "maison_son_agir", n)[0].muet === true && await page.locator(".lien", { hasText: "Rétablir le son" }).count() === 1);
n = S.appels.length;
await page.locator('.inter[aria-label="Grouper Cuisine"]').click(); await page.waitForTimeout(1200);
check("grouper une enceinte", JSON.stringify(mAgir(n)) === JSON.stringify([{ geste: "joindre", lecteur: LE, avec: "media_player.essai_cuisine" }]) && await page.locator('.inter[aria-label="Grouper Cuisine"][aria-checked="true"]').count() === 1, mAgir(n));
await page.locator(".cher input").fill("matin"); await page.waitForTimeout(800);
check("la recherche : ses résultats, le texte reste dans le champ pendant les relectures", vues(S, "maison_musique_liste", n).at(-1).q === "matin" && await page.locator(".alb").count() === 2 && await page.locator(".cher input").inputValue() === "matin");
n = S.appels.length; await page.locator(".alb").first().click(); await page.waitForTimeout(250);
check("un résultat se joue, par son adresse Music Assistant", mAgir(n).length === 1 && mAgir(n)[0].geste === "jouer" && mAgir(n)[0].uri === "library://track/1" && mAgir(n)[0].type === "track", mAgir(n));
await page.locator(".rang .seg button", { hasText: "Radios" }).click(); await page.waitForTimeout(300);
check("Radios : la liste change, la recherche est vidée", vues(S, "maison_musique_liste").at(-1).type === "radio" && await page.locator(".cher input").inputValue() === "");
n = S.appels.length; await page.locator(".li", { hasText: "Casque" }).locator(".b").click(); await page.waitForTimeout(300);
check("Bluetooth : connecter un appareil", vues(S, "maison_son_agir", n)[0].action === "connecter" && await page.locator(".li", { hasText: "Casque" }).innerText().then((x) => x.includes("Connecté")));
n = S.appels.length; await page.locator(".li button", { hasText: "Cuisine" }).first().click(); await page.waitForTimeout(500);
check("choisir une autre enceinte : c'est elle qu'on lit", vues(S, "maison_musique", n)[0].lecteur === "media_player.essai_cuisine" && await page.locator(".li.choisi").innerText().then((x) => x.includes("Cuisine")));
S.salon.panne = "non_regle"; await page.waitForTimeout(4500);
check("sans Music Assistant : c'est dit, le reste du son demeure", (await page.locator("#salon").innerText()).includes("Music Assistant absent") && (await page.locator(".vol b").allInnerTexts()).join("|") === "Télé|Igor");
S.salon.panne = null; await page.waitForTimeout(4600);
check("Music Assistant revient : la musique aussi, sans rien faire", (await page.locator(".joue").innerText()).includes("Matin clair"));
S.lent = { maison_musique: 900 }; await page.waitForTimeout(4200); n = S.appels.length;
await page.locator('.cmd .b.gros').click(); await page.waitForTimeout(950);
const bouton = await page.locator('.cmd .b.gros').getAttribute("aria-label");
check("une lecture partie avant le geste n'écrase pas son résultat", bouton === (mAgir(n)[0].geste === "pause" ? "Lire" : "Pause"), [bouton, mAgir(n)]);
S.lent = {};
await onglet(page, "Maison"); vuesAvant = S.appels.filter((d) => /^maison_(musique|son)/.test(d.commande)).length; await page.waitForTimeout(4500);
check("onglet quitté : la musique n'est plus relue", S.appels.filter((d) => /^maison_(musique|son)/.test(d.commande)).length === vuesAvant);
check("aucune requête n'est sortie, aucune erreur", dehors.length === 0 && erreurs.length === 0, { dehors, erreurs });
await page.context().close();
// ===== les tailles de fenêtre =====
console.log("Les tailles");
for (const [largeur, hauteur] of [[1024, 700], [720, 900], [480, 800]]) {
  S = fauxService();
  ({ page, dehors, erreurs } = await ouvrir(S, { width: largeur, height: hauteur }));
  await page.waitForSelector("#pastilles .pa");
  for (const nom of ["Sécurité", "Son"]) {
    await onglet(page, nom); await page.waitForTimeout(600);
    check(largeur + "×" + hauteur + " : « " + nom + " » tient, sa grande carte visible", (await deborde(page)).length === 0 && (await page.locator(".grand").boundingBox()).height > 200, await deborde(page));
    if (nom === "Son") check(largeur + "×" + hauteur + " : les boutons de lecture tiennent dans la carte, la pochette est carrée", await page.evaluate(() => { const c = document.querySelector(".grand").getBoundingClientRect(), b = [...document.querySelectorAll(".cmd .b")].at(-1).getBoundingClientRect(), p = document.querySelector(".poc").getBoundingClientRect(); return b.right <= c.right - 10 && Math.abs(p.width - p.height) < 1; }));
    await capture(page, "24-" + (nom === "Son" ? "son" : "securite") + "-" + largeur + ".png");
  }
  check("aucune requête n'est sortie, aucune erreur", dehors.length === 0 && erreurs.length === 0, { dehors, erreurs });
  await page.context().close();
}
await finir();
