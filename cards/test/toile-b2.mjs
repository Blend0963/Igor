// Essai de B2 sur la vraie page du mur et le vrai paquet (1080 × 1920) : les pièces de la musique, de
// l'agenda et des listes, l'écran Bureau, les Pages et la lecture, le mini-lecteur du panneau du son.
// Le site est simulé (aucun Music Assistant, aucun Deezer, aucune page du web réelle).
//   node cards/test/toile-b2.mjs     (captures dans cards/test/sortie/)
import { mkdirSync } from "node:fs";
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, capture, SORTIE } from "./toile-banc.mjs";

mkdirSync(SORTIE, { recursive: true });
const { chromium } = playwright();
const browser = await chromium.launch();

const ETAT_MUSIQUE = { aleatoire: false, repetition: "off", lecteur: "media_player.salon", nom: "Salon", etat: "lecture", titre: "So What", artiste: "Miles Davis", album: "Kind of Blue", duree: 545, position: 120, volume: 40, pochette: "v1", source: "Deezer" };
const SUIVANTS = [{ nom: "Freddie Freeloader", artiste: "Miles Davis", uri: "deezer://track/2", type: "track" }, { nom: "Blue in Green", artiste: "Miles Davis", uri: "deezer://track/3", type: "track" }];
const PNG = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000" + "1f15c4890000000d49444154789c63f8cfc0f01f0005000201a5f1b2a30000000049454e44ae426082", "hex");
const AGENDA = { date: "2026-12-13", evenements: [
  { id: "e1", titre: "Point d'équipe", journee: false, debut: "09:30", fin: "10:00", passe: true, enCours: false },
  { id: "e2", titre: "Revue de conception", journee: false, debut: "14:00", fin: "15:00", passe: false, enCours: false, lien: "https://visio.example/abc" },
  { id: "e3", titre: "Appeler le garage", journee: false, debut: "17:15", fin: "17:30", passe: false, enCours: false }] };
const TACHES = { liste: "n1", nom: "Travail", elements: [{ ligne: 2, texte: "Relire la conception B2", coche: true }, { ligne: 3, texte: "Préparer la démo du mur", coche: false }, { ligne: 4, texte: "Répondre au devis", coche: false }] };

function routes(site) {
  return (p, m, corps, url) => {
    site.appels.push([m, p, corps]);
    if (p === "/toile/musique" && m === "GET") return [200, { lecteur: "media_player.salon", etat: site.musique, file: { suivants: SUIVANTS, total: 12 }, lecteurs: [] }];
    if (p === "/toile/musique/pochette" || p.startsWith("/toile/musique/image/") || p.startsWith("/toile/page/image/")) return [200, PNG, "image/png"];
    if (p === "/toile/musique/commande" && m === "POST") {
      if (corps.commande === "basculer") site.musique = { ...site.musique, etat: site.musique.etat === "lecture" ? "pause" : "lecture" };
      return [200, { ok: true, etat: site.musique }];
    }
    if (p === "/toile/musique/jouer" && m === "POST") return [200, { ok: true }];
    if (p === "/toile/musique/favori" && m === "POST") return [409, { ok: false, error: "favori impossible" }];
    if (p === "/toile/bureau" && m === "GET") return [200, site.bureau];
    if (p === "/toile/bureau" && m === "POST") { site.bureau = { ...site.bureau, actif: corps.actif }; return [200, site.bureau]; }
    if (p === "/toile/bureau/seance" && m === "POST") {
      site.bureau = { ...site.bureau, seance: corps.action === "debut" ? { debut: Date.now(), travail: corps.travail, pause: corps.pause, phase: "travail", resteS: corps.travail * 60, numero: 1 } : null };
      return [200, site.bureau];
    }
    if (p === "/toile/bureau/tache" && m === "POST") return [200, { ok: true }];
    if (p === "/toile/bureau/note" && m === "POST") return [200, { ok: true, note: "n9" }];
    if (p === "/toile/pont" && m === "GET") return [200, { elements: [{ id: "p1", a: Date.now(), sorte: "lien", de: "site", texte: "https://exemple.test/article" }, { id: "p2", a: Date.now(), sorte: "texte", de: "site", texte: "Code de la salle : 4417" }] }];
    if (p === "/toile/pont" && m === "POST") return [200, { ok: true, id: "p3" }];
    if (p === "/toile/pages" && m === "GET") return [200, { epinglees: [{ id: "a1", titre: "Recettes de saison", url: "https://exemple.test/recettes", a: 1 }], favoris: [], recentes: [{ id: "a2", titre: "Un article", url: "https://exemple.test/article", a: 2 }], admin: [{ id: "x1", nom: "Supervision" }] }];
    if (p === "/toile/pages/ouvrir" && m === "POST") return [200, { ok: true, envoye: 1 }];
    if (p === "/toile/pages" && m === "POST") return [200, { ok: true }];
    if (p === "/toile/page" && m === "GET") return [200, { ok: true, page: { url: url.searchParams.get("url"), site: "exemple.test", titre: "Un article bien long sur les pains d'hiver", nature: "article", texte: "Le pain d'hiver…", blocs: [
      { g: "titre", n: 1, t: "Les pains d'hiver" },
      { g: "para", s: [{ t: "Le pain de seigle se garde une semaine. " }, { t: "Voir la recette", lien: "https://exemple.test/seigle" }, { t: " pour les détails." }] },
      { g: "image", src: "img1", alt: "Une miche" },
      { g: "para", s: [{ t: "Farine, eau, sel, levain." }], puce: true },
      { g: "para", s: [{ t: "« Le pain est la base. »" }], citation: true }] } }];
    if (p === "/toile/page/resumer" && m === "POST") return [200, { ok: true, resume: "Un pain de seigle au levain, qui se garde une semaine." }];
    if (p === "/toile/page/telephone" && m === "POST") return [200, { ok: true, envoye: 1 }];
    if (p === "/toile/page/chercher" && m === "POST") return [200, { ok: true, resultats: [{ titre: "Pain de seigle maison", url: "https://exemple.test/seigle", site: "exemple.test", video: false }] }];
    return undefined;
  };
}
const nouveauSite = () => ({ appels: [], musique: { ...ETAT_MUSIQUE },
  bureau: { actif: true, depuis: Date.now(), seance: null, reunion: null, retenues: 2, agenda: AGENDA, taches: TACHES } });
const appel = (site, m, p) => site.appels.filter((a) => a[0] === m && a[1] === p);

// ---------- la musique seule, grande pochette (A) ----------
{
  const s = nouveauSite();
  const plan = { v: 1, phrase: "Voici ce qui joue.", niveau: 1, raison: "essai", suite: [], pieces: [
    { id: "pM000000001", type: "musique", sorte: "native", titre: "Musique", ref: {}, donnees: { lecteur: "media_player.salon", titre: "So What", artiste: "Miles Davis", album: "Kind of Blue", etat: "lecture", detail: ETAT_MUSIQUE, suivants: SUIVANTS } }] };
  const { page, site, context } = await ouvrirMur(browser, { etat: { mode: "toile", version: 1, plan }, routes: routes(s) });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "toile");
  await page.waitForTimeout(1500);
  const dans = (f) => dansToile(page, `(r) => { const c = r.querySelector(".piece[data-type=musique] .contenu > *"); return (${f})(c, c.shadowRoot); }`);
  check("musique : la pièce B2 est dessinée", (await dans("(c) => c.localName")) === "igor-piece-b2");
  check("musique : seule et haute, elle prend la grande pochette (A)", await dans("(c) => c.hasAttribute('grand')"));
  check("musique : titre, artiste et « Deezer » en texte simple", /So What/.test(await dans("(c, s) => s.textContent")) && /Miles Davis · Kind of Blue/.test(await dans("(c, s) => s.textContent")) && /Salon · Deezer/.test(await dans("(c, s) => s.textContent")));
  check("musique : la pochette vient de la porte du mur (jamais une adresse extérieure)", (await dans("(c, s) => s.querySelector('.poch img').getAttribute('src')")).startsWith("/site/app/mur/api/toile/musique/pochette?lecteur=media_player.salon&v=v1"));
  check("musique : « À suivre » montre la file", /Freddie Freeloader/.test(await dans("(c, s) => s.querySelector('.suivants').textContent")));
  await capture(page, "toile-b2-musique.png");
  await toucher(page, (r) => r.querySelector(".piece[data-type=musique] .contenu > *").shadowRoot.querySelector(".cmd .lecture"));
  await page.waitForTimeout(400);
  const c = appel(s, "POST", "/toile/musique/commande");
  check("⏸ : POST /toile/musique/commande {commande: basculer, lecteur}", c.length === 1 && c[0][2].commande === "basculer" && c[0][2].lecteur === "media_player.salon");
  check("pause : la pièce passe en pause (le bouton montre « lecture »)", (await dans("(c, s) => s.querySelector('.cmd .lecture').dataset.icone")) === "lecture");
  // 0.97.0 : aléatoire, boucle et volume de la musique elle-même.
  await toucher(page, (r) => r.querySelector(".piece[data-type=musique] .contenu > *").shadowRoot.querySelector(".cmd [data-icone=aleatoire]"));
  await page.waitForTimeout(300);
  await toucher(page, (r) => r.querySelector(".piece[data-type=musique] .contenu > *").shadowRoot.querySelector(".cmd [data-icone=repetition]"));
  await page.waitForTimeout(300);
  const cs = appel(s, "POST", "/toile/musique/commande").map((x) => x[2].commande);
  check("aléatoire et boucle : POST commande aleatoire puis repetition", cs.includes("aleatoire") && cs.includes("repetition"));
  check("volume : un curseur à 40 %", (await dans("(c, s) => s.querySelector('.vol-m input').value")) === "40");
  await dans("(c, s) => { const i = s.querySelector('.vol-m input'); i.value = '70'; i.dispatchEvent(new Event('change')); return 1; }");
  await page.waitForTimeout(300);
  const vols = appel(s, "POST", "/toile/musique/commande").filter((x) => x[2].commande === "volume");
  check("volume : POST commande volume, valeur 70", vols.length === 1 && vols[0][2].valeur === 70);
  check("aucune erreur de la page", !site.erreurs);
  await context.close();
}

// ---------- morceau, agenda et tâches (compacts) ----------
{
  const s = nouveauSite();
  const plan = { v: 1, phrase: "Votre journée, et le morceau reconnu ce matin.", niveau: 2, raison: "essai", suite: [], pieces: [
    { id: "pM000000002", type: "morceau", sorte: "native", titre: "Morceau", ref: {}, donnees: { titre: "Hey", artiste: "Pixies", album: "Doolittle", dureeS: 211, deezer: "77", media: "deezer://track/77", source: "Deezer" } },
    { id: "pA000000003", type: "agenda", sorte: "native", titre: "Agenda", ref: {}, donnees: AGENDA },
    { id: "pT000000004", type: "taches", sorte: "native", titre: "Travail", ref: {}, donnees: TACHES }] };
  const { page, site, context } = await ouvrirMur(browser, { etat: { mode: "toile", version: 1, plan }, routes: routes(s) });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "toile");
  await page.waitForTimeout(1500);
  const txt = (t) => dansToile(page, `(r) => r.querySelector(".piece[data-type=${t}] .contenu > *").shadowRoot.textContent`);
  check("morceau : titre, artiste, durée, « Deezer »", /Hey/.test(await txt("morceau")) && /Pixies · Doolittle/.test(await txt("morceau")) && /3:31 · Deezer/.test(await txt("morceau")));
  check("agenda : trois rendez-vous, le passé estompé", (await dansToile(page, (r) => r.querySelector(".piece[data-type=agenda] .contenu > *").shadowRoot.querySelectorAll(".ligne.passe").length)) === 1 && /Revue de conception/.test(await txt("agenda")));
  check("tâches : une cochée, deux à faire", (await dansToile(page, (r) => r.querySelector(".piece[data-type=taches] .contenu > *").shadowRoot.querySelectorAll(".case.on").length)) === 1);
  await capture(page, "toile-b2-journee.png");
  await toucher(page, (r) => [...r.querySelector(".piece[data-type=morceau] .contenu > *").shadowRoot.querySelectorAll("button")].find((b) => b.textContent === "Jouer à la maison"));
  await page.waitForTimeout(300);
  const j = appel(s, "POST", "/toile/musique/jouer");
  check("« Jouer à la maison » : POST /toile/musique/jouer {uri: deezer://track/77}", j.length === 1 && j[0][2].uri === "deezer://track/77");
  await toucher(page, (r) => [...r.querySelector(".piece[data-type=morceau] .contenu > *").shadowRoot.querySelectorAll("button")].find((b) => b.textContent === "Ajouter à mes favoris"));
  await page.waitForTimeout(300);
  check("favori refusé (409) : le message honnête s'affiche", /Seulement pour le morceau qui joue/.test(await txt("morceau")));
  check("aucune erreur de la page", !site.erreurs);
  await context.close();
}

// ---------- le Bureau (plan.ecran = « bureau »), puis Pages et lecture ----------
{
  const s = nouveauSite();
  const plan = { v: 1, phrase: "Mode Bureau. Je garde les annonces pour la pause.", niveau: 1, raison: "essai", suite: [], pieces: [], ecran: "bureau" };
  const { page, site, context } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 }, plan, routes: routes(s) });
  await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelector("igor-toile").envoyerQuestion("Igor, je travaille"));
  const ouvert = await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".ecran-b2"));
  check("« Igor, je travaille » : l'écran Bureau s'ouvre", ouvert && (await page.evaluate(() => window.IgorToileB2.ouvert())) === "bureau");
  await page.waitForTimeout(1000);
  const ecr = () => dansToile(page, (r) => r.querySelector(".ecran-b2").textContent);
  check("Bureau : prochain rendez-vous et son lien", /14:00 · Revue de conception/.test(await ecr()) && /Ouvrir le lien sur l'ordinateur/.test(await ecr()));
  check("Bureau : « Ne pas déranger · 2 annonces gardées »", /Ne pas déranger · 2 annonces gardées/.test(await dansToile(page, (r) => r.querySelector(".ecran-b2 .entete").textContent)));
  check("Bureau : venu de l'ordinateur", /Code de la salle : 4417/.test(await ecr()));
  check("Bureau : quatre gestes en bas", (await dansToile(page, (r) => [...r.querySelectorAll(".ecran-b2 .bas button")].map((b) => b.textContent).join("|"))) === "Dicter une note|Vers l'ordinateur|Séance|Quitter Bureau");
  check("Bureau : chaque bouton fait au moins 64 px", (await dansToile(page, (r) => [...r.querySelectorAll(".ecran-b2 button")].filter((b) => b.offsetParent).every((b) => b.getBoundingClientRect().height >= 64))));
  await toucher(page, (r) => [...r.querySelectorAll(".ecran-b2 button")].find((b) => b.textContent === "Ouvrir le lien sur l'ordinateur"));
  await page.waitForTimeout(300);
  check("« Ouvrir le lien sur l'ordinateur » : POST /toile/pages/ouvrir {url}", appel(s, "POST", "/toile/pages/ouvrir").some((a) => a[2].url === "https://visio.example/abc"));
  await toucher(page, (r) => [...r.querySelectorAll(".ecran-b2 button")].find((b) => b.textContent === "25 / 5"));
  await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".ecran-b2 [data-chrono]"));
  await page.waitForTimeout(1200);
  check("Séance 25/5 : POST seance, le compte à rebours tourne", appel(s, "POST", "/toile/bureau/seance")[0]?.[2].travail === 25 && /^2[45]:\d\d$/.test(await dansToile(page, (r) => r.querySelector(".ecran-b2 [data-chrono]").textContent)));
  await capture(page, "toile-b2-bureau.png");
  await dansToile(page, (r) => { const b = [...r.querySelectorAll(".ecran-b2 .bas button")].find((x) => x.textContent === "Quitter Bureau"); if (b) b.scrollIntoView({ block: "end" }); });
  await page.waitForTimeout(200);
  await toucher(page, (r) => [...r.querySelectorAll(".ecran-b2 .bas button")].find((b) => b.textContent === "Quitter Bureau"));
  await page.waitForTimeout(400);
  check("Quitter Bureau : POST {actif: false}, l'écran se ferme", appel(s, "POST", "/toile/bureau").some((a) => a[2].actif === false) && !(await dansToile(page, (r) => !!r.querySelector(".ecran-b2"))));

  await page.evaluate(() => window.IgorToileB2.ouvrirPages());
  await page.waitForTimeout(600);
  check("Pages : épinglées, récentes, pages de la maison", /Recettes de saison/.test(await ecr()) && /Un article/.test(await ecr()) && /Supervision/.test(await ecr()));
  await toucher(page, (r) => [...r.querySelectorAll(".ecran-b2 .liste-b2 button")].find((b) => b.textContent.startsWith("Supervision")));
  await page.waitForTimeout(300);
  check("page de la maison : POST /toile/pages/ouvrir {id}, jamais son adresse", appel(s, "POST", "/toile/pages/ouvrir").some((a) => a[2].id === "x1" && !a[2].url));
  await page.waitForTimeout(400);
  await capture(page, "toile-b2-pages.png");
  // 0.94.0 : plus de lecteur dans le mur. Une page touchée part à l'ordinateur ; le lecteur et ses boutons n'existent plus.
  await toucher(page, (r) => [...r.querySelectorAll(".ecran-b2 .liste-b2 button")].find((b) => b.textContent.startsWith("Un article")));
  await page.waitForTimeout(500);
  check("une page touchée : POST /toile/pages/ouvrir {url}, elle part à l'ordinateur", appel(s, "POST", "/toile/pages/ouvrir").some((a) => a[2].url === "https://exemple.test/article"));
  check("plus de lecteur : ni écran de lecture, ni Lire, ni Résumer dans le mur", !(await dansToile(page, (r) => !!r.querySelector(".lecture-b2")))
    && appel(s, "GET", "/toile/page").length === 0 && !(await dansToile(page, (r) => [...r.querySelectorAll("button")].some((b) => /^(Lire|Résumer)$/.test(b.textContent) && b.offsetParent && !b.closest(".page-pastille")))));
  site.etat = { mode: "verrou", version: 2 };
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "verrou", 5000);
  check("verrou : rien de B2 ne reste à l'écran", !(await dansToile(page, (r) => !!r.querySelector(".ecran-b2"))));
  check("aucune erreur de la page", !site.erreurs);
  await context.close();
}

// ---------- la musique dans le panneau du son (croquis 175) : une rangée, et le bouton « Musique » ----------
{
  const s = nouveauSite();
  const son = { general: { volume: 40, muet: false, sortie: "enceintes" }, tele: { volume: null }, bluetooth: null };
  const { page, site, context } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 }, son, routes: routes(s) });
  await attendre(page, () => { const b = document.querySelector("igor-toile").shadowRoot.querySelector(".barre .son"); return b && !b.hidden; }, 8000);
  await toucher(page, (r) => r.querySelector(".barre .son"));
  const joue = await attendre(page, () => { const c = [...document.querySelector("igor-toile").shadowRoot.querySelectorAll(".panneau-son .col")].find((x) => x.querySelector(".nom").textContent === "Musique"); return c && !c.classList.contains("eteinte") && /^\d+$/.test(c.querySelector(".val").textContent); }, 4000);
  check("Son : la rangée « Musique » porte le volume de ce qui joue", joue);
  await capture(page, "toile-b2-son.png");
  await toucher(page, (r) => r.querySelector(".panneau-son .bas .musique"));
  check("Son : « Musique » ouvre le lecteur, avec le titre et toutes ses commandes", await attendre(page, () => { const e = document.querySelector("igor-toile").shadowRoot.querySelector(".ecran-b2 igor-piece-b2"); return !!e && /So What/.test(e.shadowRoot.textContent) && [...e.shadowRoot.querySelectorAll("button")].some((b) => /Précédent/i.test(b.getAttribute("aria-label") || b.textContent)); }, 5000));
  check("aucune erreur de la page", !site.erreurs);
  await context.close();
}

await browser.close();
process.exit(bilan() ? 1 : 0);
