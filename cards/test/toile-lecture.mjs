// Essai des pages à lire du mur (croquis 193, toile-lecture*.js) sur la vraie toile : Agenda, Notes, Rappels,
// Conversations, Mémoire, Santé, Coûts, Réglages, Pages, Récents, et la grille « Tout ». Chaque page montre ce que dit le
// site, rien d'autre ; ses gestes partent à la bonne adresse ; « Tout … » ouvre la page complète du site et « Fermer » en
// revient ; une panne se dit ; clé retirée, rien ne reste. Aucune animation au repos.
//   node cards/test/toile-lecture.mjs
import { readFileSync } from "node:fs";
import { playwright, check, bilan, ouvrirMur, PLAN_ESSAI, dansToile, toucher, attendre, capture } from "./toile-banc.mjs";
import { T0, NOTES, FILS, PAGES, RECENTS, routes } from "./toile-lecture-donnees.mjs";

// ----- la logique, sans navigateur -----
const src = readFileSync(new URL("../src/wall/toile/toile-lecture.js", import.meta.url), "utf8");
const L = new Function("hhmm", "MATIERE", "OBJET_VERT", "OBJET_BLEU", "OBJET_AMBRE", "TOILE_FONDU_BANDE", "mouvementEntree", src + "\nreturn { lectureQuand, lectureMoment, lectureCases, lectureCocher, lectureRangs, lectureRvb, lectureAttente, lectureDuree, lectureLien };")((d) => String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"), {}, "", "", "", "", () => "");
const H = (j, h, m = 0) => +new Date(2026, 11, 23 + j, h, m), egal = (nom, a, b) => check(nom + (JSON.stringify(a) === JSON.stringify(b) ? "" : ` (${JSON.stringify(a)})`), JSON.stringify(a) === JSON.stringify(b));
egal("une date se dit court : l'heure, hier, demain, le jour, la date", [H(0, 9, 20), H(-1, 9), H(1, 9), H(-2, 9), H(-11, 9), H(22, 9)].map((t) => L.lectureQuand(t, T0)), ["09:20", "hier", "demain", "lundi", "12 déc.", "14 janv."]);
egal("un moment à venir se dit en toutes lettres", [H(0, 21), H(0, 21, 30), H(1, 10), H(3, 9), H(22, 9)].map((t) => L.lectureMoment(t, T0)), ["Ce soir à 21 h", "Ce soir à 21 h 30", "Demain à 10 h", "Samedi à 9 h", "Le 14 janvier à 9 h"]);
egal("les cases d'une note : leur texte, cochées ou non, leur ligne", L.lectureCases("# A\n- [x] Pain\ntexte\n  * [ ] Lait"), [{ ligne: 1, fait: true, texte: "Pain" }, { ligne: 3, fait: false, texte: "Lait" }]);
egal("cocher ne change que sa ligne", L.lectureCocher("# A\n- [x] Pain\n  * [ ] Lait", 2), "# A\n- [x] Pain\n  * [x] Lait");
egal("les blocs de la journée ne se recouvrent jamais (titre compris)", L.lectureRangs([[0, 200], [100, 150], [120, 300], [130, 160], [400, 500]]), [0, 1, 2, 3, 1]);
egal("une couleur d'agenda", [L.lectureRvb("#62B6EA"), L.lectureRvb("rouge")], ["98,182,234", null]);
egal("l'attente d'un rappel", [L.lectureAttente(88 * 60000), L.lectureAttente(3 * 86400000), L.lectureAttente(30000), L.lectureAttente(-5)], [["1:28", "avant l'heure"], ["3 j", "avant l'heure"], ["0:01", "avant l'heure"], ["0:00", "c'est l'heure"]]);
egal("une durée de sommeil", [L.lectureDuree(444), L.lectureDuree(480), L.lectureDuree(45)], ["7 h 24", "8 h", "45 min"]);
egal("les liens vers la page du site : seulement ce qui a la bonne forme", [
  L.lectureLien("fils", { fil: FILS[0].id }), L.lectureLien("fils", { fil: "../x" }), L.lectureLien("notes", { note: NOTES[0].id }), L.lectureLien("notes", { note: "a\"b" }), L.lectureLien("agenda", { nouveau: true }), L.lectureLien("rappels", { nouveau: "Dire « a&b »" }), L.lectureLien("couts", { nouveau: true }), L.lectureLien("fils", null),
], ["?fil=" + FILS[0].id, "", "#" + NOTES[0].id, "", "#nouveau", "#nouveau=" + encodeURIComponent("Dire « a&b »"), "", ""]);

// ----- les pages, sur la vraie toile -----
const { chromium } = playwright(), browser = await chromium.launch();
const SON = { general: { volume: 40, muet: false, sortie: "enceintes" }, tele: { volume: null }, bluetooth: null };
const ecrits = [], pannes = {};
const { page, site, context } = await ouvrirMur(browser, { routes: routes(ecrits, pannes), son: SON, horloge: T0, planMaison: PLAN_ESSAI, recents: RECENTS });
await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
const ouvrir = async (id, choix) => { await page.evaluate(([i, c]) => window.igorMur.ouvrirOnglet(i, c || undefined), [id, choix]); await page.waitForTimeout(700); };
const texte = () => dansToile(page, (r) => r.querySelector(".onglet-mur").innerText.replace(/[\u00a0\u202f]/g, " "));
const bouton = (t, sel = ".onglet-mur") => toucher(page, (r, a) => [...r.querySelectorAll(a[1] + " button, " + a[1] + " [role=button]")].find((b) => b.offsetWidth && b.textContent.includes(a[0])), [t, sel]);
const contient = async (nom, ...mots) => { const t = await texte(), l = t.toLowerCase(), m = mots.filter((x) => !l.includes(x.toLowerCase())); check(nom + (m.length ? " (manque : " + m.join(" ; ") + ")" : ""), !m.length); return t; };
const cadre = () => dansToile(page, (r) => { const f = r.querySelector(".onglet-mur iframe"); return f && new URL(f.src).pathname.split("/").pop() + new URL(f.src).search + new URL(f.src).hash; });
const allerRetour = async (id, t, attendu) => {
  await bouton(t); await page.waitForTimeout(200);
  const c = await cadre(); check(`${id} : « ${t} » ouvre la page du site (${c})`, c === attendu);
  await bouton("Fermer"); await page.waitForTimeout(500);
  check(`${id} : « Fermer » ramène à la page du mur`, await dansToile(page, (r, a) => !!r.querySelector(".onglet-mur .lecture-" + a), id));
};
// Rien ne sort du cadre, tout se touche du doigt (56 px au moins), la page a son titre et sa barre, rien ne bouge au repos.
async function tenue(id) {
  // L'arrivée de la page (un glissement) est finie quand plus rien ne court ; une animation sans fin échoue plus bas.
  await attendre(page, () => { const r = document.querySelector("igor-toile").shadowRoot, o = r.querySelector(".onglet-mur"); return !r.getAnimations({ subtree: true }).some((a) => a.playState === "running" && a.effect.target && o.contains(a.effect.target)); }, 5000);
  const m = await dansToile(page, (r) => {
    const o = r.querySelector(".onglet-mur"), c = o.querySelector(".o-corps"), vu = (e) => e.getClientRects().length;
    return { deborde: c.scrollWidth > c.clientWidth + 1, petits: [...o.querySelectorAll("button, [role=button]")].filter(vu).filter((e) => e.offsetHeight < 56).map((e) => e.className + " " + e.offsetHeight), sort: [...o.querySelectorAll(".lecture *")].filter(vu).filter((e) => { const b = e.getBoundingClientRect(); return b.width && (b.left < -1 || b.right > 1081); }).map((e) => e.className.baseVal ?? e.className).slice(0, 3),
      bouge: r.getAnimations({ subtree: true }).filter((a) => a.playState === "running" && a.effect.target && o.contains(a.effect.target)).length, son: !!r.querySelector(".barre button.son")?.offsetWidth };
  });
  check(`${id} : rien ne déborde${m.sort.length ? " (" + m.sort + ")" : ""}`, !m.deborde && !m.sort.length);
  check(`${id} : tout se touche du doigt${m.petits.length ? " (" + m.petits + ")" : ""}`, !m.petits.length);
  check(`${id} : aucune animation au repos`, !m.bouge);
  check(`${id} : le bouton du son est dans la barre`, m.son);
  await capture(page, "lecture-" + id + ".png");
}

await ouvrir("agenda");
await contient("agenda : le jour, la semaine, les rendez-vous, demain, à faire", "Agenda", "Ajouter", "23", "mercredi · décembre", "Point d'équipe", "Garage", "Dîner entre amis", "Demain", "Dentiste", "12 rue des Essais", "09:15", "Anniversaire", "toute la journée", "À faire", "Sortir les poubelles");
check("agenda : les blocs sont à leur heure (60 px par heure)", await dansToile(page, (r) => { const b = [...r.querySelectorAll(".ag-ev")]; return b.length === 4 && b[0].offsetLeft === 170 && Math.round(b[0].querySelector("i").getBoundingClientRect().width) === 90; }));
check("agenda : le trait rouge de maintenant (19 h 32)", await dansToile(page, (r) => Math.abs(r.querySelector(".ag-la").offsetLeft - (110 + 11.533 * 60)) < 2));
await tenue("agenda");
await toucher(page, (r) => r.querySelectorAll(".onglet-mur .jo")[3]); await page.waitForTimeout(200);
await contient("agenda : toucher jeudi montre jeudi", "24", "jeudi · décembre", "Toute la journée", "Anniversaire", "Dentiste");
check("agenda : un autre jour n'a pas le trait de maintenant", await dansToile(page, (r) => !r.querySelector(".ag-la")));
await allerRetour("agenda", "Ajouter", "agenda#nouveau"); await allerRetour("agenda", "Tout l'agenda", "agenda");

await ouvrir("notes");
const tn = await contient("notes : la note épinglée et les récentes", "Notes", "Écrire", "Épinglée · modifiée ce matin", "Courses", "Pain", "Café", "Récentes", "Idées pour le balcon", "Tailler avant l'hiver", "hier", "9 choses sur 14", "9/14", "12 déc.");
check("notes : une note jetée ne se montre pas, la note du haut n'est pas répétée", !tn.includes("Jetée") && tn.split("Courses").length === 2);
await tenue("notes");
await bouton("Piles"); await page.waitForTimeout(400);
check("notes : cocher « Piles » l'écrit, avec la version que l'on a lue", JSON.stringify(ecrits.at(-1)) === JSON.stringify(["PUT", "/moi/notes/" + NOTES[0].id, { corps: NOTES[0].corps.replace("[ ] Piles", "[x] Piles"), base: 3 }]) && await dansToile(page, (r) => r.querySelectorAll(".co.fait").length === 3));
await bouton("Citrons"); await page.waitForTimeout(400);
check("notes : la case suivante part de la nouvelle version", ecrits.at(-1)[2].base === 4 && ecrits.at(-1)[2].corps.includes("[x] Piles"));
pannes["/moi/notes/" + NOTES[0].id] = 500; await bouton("Café"); await page.waitForTimeout(400);
check("notes : une case qui ne s'écrit pas se décoche et le dit", await dansToile(page, (r) => r.querySelectorAll(".co.fait").length === 4 && /pas pu/.test(r.querySelector(".le-dit").textContent))); delete pannes["/moi/notes/" + NOTES[0].id];
await allerRetour("notes", "Écrire", "notes#nouveau"); await allerRetour("notes", "Idées pour le balcon", "notes#" + NOTES[1].id); await allerRetour("notes", "Toutes les notes", "notes");

await ouvrir("rappels");
const tr = await contient("rappels : le prochain, son attente, la suite, les conditions", "Rappels", "1:28", "avant l'heure", "Ce soir à 21 h", "Sortir les poubelles", "à voix haute", "C'est fait", "Plus tard", "Ensuite", "Appeler le garage", "10:00", "tous les samedis", "14 janv.", "Lancer la lessive");
check("rappels : un rappel passé ne se montre pas", !tr.includes("Déjà sonné"));
await tenue("rappels");
await bouton("Plus tard"); await page.waitForTimeout(300);
check("rappels : « Plus tard » le repousse d'une heure", JSON.stringify(ecrits.at(-1)) === JSON.stringify(["PATCH", "/moi/rappels/r1", { quand: H(0, 22) }]));
await bouton("C'est fait"); await page.waitForTimeout(300);
check("rappels : « C'est fait » retire un rappel unique", ecrits.at(-1)[0] === "DELETE" && ecrits.at(-1)[1] === "/moi/rappels/r1");
await allerRetour("rappels", "Ajouter", "rappels#nouveau");

await ouvrir("fils");
await contient("conversations : la dernière, puis aujourd'hui et avant", "Conversations", "Compare mes abonnements", "56 € par mois", "Reprendre", "Me le rappeler", "Oublier", "Aujourd'hui", "Recette du soir", "18:40", "Avant", "Idées de sorties", "lundi");
check("conversations : le gras d'Igor est rendu, jamais ses étoiles", await dansToile(page, (r) => r.querySelector(".bul strong")?.textContent === "56 € par mois"));
await tenue("fils");
await allerRetour("fils", "Reprendre", "fils?fil=" + FILS[0].id); await allerRetour("fils", "Recette du soir", "fils?fil=" + FILS[1].id);
await bouton("Me le rappeler"); await page.waitForTimeout(200);
check("conversations : « Me le rappeler » prépare un rappel", (await cadre()) === "rappels#nouveau=" + encodeURIComponent("Reprendre « Mes abonnements » avec Igor"));
await ouvrir("fils"); const avantOubli = ecrits.length;
await bouton("Oublier"); await page.waitForTimeout(200);
check("conversations : « Oublier » demande d'abord", ecrits.length === avantOubli && await dansToile(page, (r) => !!r.querySelector(".confirmer")));
await bouton("Confirmer", ".confirmer"); await page.waitForTimeout(400);
check("conversations : confirmé, le fil est effacé", ecrits.at(-1)[0] === "DELETE" && ecrits.at(-1)[1] === "/moi/fils/" + FILS[0].id);

await ouvrir("memoire");
await contient("mémoire : le dernier fait appris et les comptes", "Mémoire", "Appris cette semaine", "« Vous préférez une lumière chaude après 21 h. »", "C'est vrai", "Corriger", "Oublier", "Ce qu'Igor sait de vous", "Préférences", "24", "Habitudes", "11", "Appareils", "32", "Vous", "6");
await tenue("memoire");
await allerRetour("memoire", "Corriger", "memoire");
await bouton("Oublier"); await page.waitForTimeout(200); await bouton("Confirmer", ".confirmer"); await page.waitForTimeout(300);
check("mémoire : « Oublier », confirmé, efface le fait", ecrits.at(-1)[0] === "DELETE" && ecrits.at(-1)[1] === "/moi/memoire/f-neuf");
const nb = ecrits.length; await bouton("C'est vrai"); await page.waitForTimeout(300);
check("mémoire : « C'est vrai » le garde et ne le propose plus", ecrits.length === nb && !(await texte()).includes("Vous préférez une lumière"));

await ouvrir("sante");
const ts = await contient("santé : la nuit, ses phases, le jour, la semaine", "Santé", "Cette nuit", "7 h 24", "Bonne nuit", "23:41 → 07:05", "58", "au repos", "6 240", "pas", "72 %", "énergie", "Sept jours");
check("santé : 18 phases dessinées, 7 nuits, aucun « mot d'Igor » inventé", await dansToile(page, (r) => r.querySelectorAll(".sa-nuit rect").length === 18 && r.querySelectorAll(".sa-jours i").length === 7) && !/mot d'igor/i.test(ts));
await tenue("sante"); await allerRetour("sante", "Toute la santé", "sante");

await ouvrir("couts");
await contient("coûts : le mois, les jours, les usages, les mois passés", "Coûts d'Igor", "Décembre, jusqu'ici", "1,30 €", "Par usage", "Voix de la maison", "0,80 €", "Modèle de la maison", "1 120 demandes", "0 €", "Mois passés", "Novembre", "4,20 €", "Octobre");
check("coûts : 23 jours passés, 8 à venir", await dansToile(page, (r) => r.querySelectorAll(".co-jours i").length === 31 && r.querySelectorAll(".co-jours i.vide").length === 8));
await tenue("couts"); await allerRetour("couts", "Tous les coûts", "couts");

await ouvrir("reglages");
await contient("réglages : Igor, le mur, ses réglages", "Réglages", "Igor", "Tout va bien", "modèle de la maison", "Le mur", "La maquette", "Placer lampes et appareils", "La nuit", "Sa voix et son écoute", "Clés des services", "11 réglées, jamais affichées", "Mode invité");
await tenue("reglages"); await allerRetour("reglages", "Clés des services", "reglages"); await allerRetour("reglages", "Tous les réglages", "reglages");
await bouton("Mode invité"); await page.waitForTimeout(300);
check("réglages : « Mode invité » demande avant de passer", await dansToile(page, (r) => /Passer en mode invité/.test(r.querySelector(".presence-boite")?.textContent || "")));
await toucher(page, (r) => [...r.querySelectorAll(".presence-boite button")][0]);
await ouvrir("reglages"); await bouton("Sa voix et son écoute"); await page.waitForTimeout(500);
check("réglages : « Sa voix et son écoute » ouvre la page Son", await dansToile(page, (r) => r.querySelector(".onglet-mur").hidden && r.querySelector(".ecrans").dataset.ecran === "son"));

// ----- Journaux -----
await ouvrir("journaux"); await page.waitForTimeout(400);
await contient("journaux : ce qui a alerté, les catégories, la page complète", "1 ligne à lire", "85 lignes gardées", "Connexion refusée", "Site", "60 lignes", "Tous les journaux");
check("journaux : 48 demi-heures, celle de l'alerte en ambre, le soir vide", await dansToile(page, (r) => { const b = [...r.querySelectorAll(".jx i")]; return b.length === 48 && b[33].className === "on" && b[47].className === "vide" && b.filter((x) => x.className === "on").length === 1; }));

// ----- Pages, Récents, « Tout » -----
await page.evaluate(() => window.igorMur.ouvrirOnglet("pages")); await page.waitForTimeout(700);
const pg = await dansToile(page, (r) => { const e = r.querySelector(".pages-b2"); return e && { tuiles: [...e.querySelectorAll(".pg b")].map((b) => b.textContent), rec: [...e.querySelectorAll(".li b")].map((b) => b.textContent), quand: e.querySelector(".li .va").textContent, invite: e.querySelector("textarea").placeholder, image: !!e.querySelector("img") }; });
egal("pages : les gardées en vignettes, les récentes en liste, le champ", pg, { tuiles: ["Recettes", "Un article", "Supervision"], rec: PAGES.recentes.map((x) => x.titre), quand: "hier", invite: "Une adresse, ou ce que vous cherchez", image: false });
await page.evaluate(() => { const t = document.querySelector("igor-toile"); t.accueil(); t.veille.aller("recents"); }); await page.waitForTimeout(700);
const re = () => dansToile(page, (r) => { const t = r.querySelector(".tiroir"); return { grand: t.querySelector(".le-titre").textContent, sur: t.querySelector(".le-sur").textContent, pils: [...t.querySelectorAll(".le-pils button")].map((b) => b.textContent), cartes: [...t.querySelectorAll(".ca h3")].map((x) => x.textContent), n: t.querySelectorAll(".rec").length }; });
egal("récents : le dernier en grand, les autres par jour", await re(), { grand: "La météo de la semaine", sur: "Il y a une heure", pils: ["Rouvrir", "Épingler", "Refaire", "Oublier"], cartes: ["Aujourd'hui", "Hier"], n: 4 });
await toucher(page, (r) => [...r.querySelectorAll(".tiroir .li")].find((l) => l.textContent.includes("Courses"))); await page.waitForTimeout(200);
{ const x = await re(); check("récents : toucher une ligne la met en grand, avec ses gestes", x.grand === "Courses" && x.pils[1] === "Désépingler" && x.n === 4); }
await toucher(page, (r) => r.querySelector(".barre button.tout")); await page.waitForTimeout(500);
const tout = await dansToile(page, (r) => { const g = r.querySelector(".grille-tout"); return { t: [...g.querySelectorAll(".tuile")].filter((b) => b.offsetParent).map((b) => b.textContent), h: g.querySelector(".tuile").offsetHeight }; });
egal("« Tout » : l'ordre du croquis (le téléphone seulement quand il est là)", tout, { t: ["Maison", "Son", "Musique", "Météo", "Explorer", "Bourse", "Agenda", "Réveil", "Minuteur", "Sport", "Santé", "Machines", "Notes", "Rappels", "Conversations", "Mémoire", "Coûts", "Journaux", "Pages", "Réglages"], h: 178 });

// ----- une page vide, une panne, la clé retirée -----
pannes["/moi/rappels"] = 500; await ouvrir("rappels");
await contient("une panne se dit, avec « Réessayer »", "Rappels", "Réessayer");
delete pannes["/moi/rappels"]; await bouton("Réessayer"); await page.waitForTimeout(500);
await contient("« Réessayer » relit la page", "Sortir les poubelles");
pannes["/moi/memoire"] = 403; await ouvrir("memoire"); await contient("clé retirée entre-temps : la page le dit", "clé présente"); delete pannes["/moi/memoire"];
await ouvrir("notes"); site.etat = { mode: "verrou" };
await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "verrou", 9000);
check("clé retirée : rien de la page ne reste", await dansToile(page, (r) => r.querySelector(".onglet-mur").hidden && !r.querySelector(".onglet-mur .lecture, .ecran-b2, .le-titre, .tiroir .li")));
check("aucune erreur de la page", !site.erreurs);
await context.close();
await browser.close();
process.exit(bilan() ? 1 : 0);
