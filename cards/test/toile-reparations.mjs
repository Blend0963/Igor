// Essai des réparations du mur du 13 décembre 2026, sur la vraie page et le vrai paquet (1080 × 1920) :
// « Demander à Igor » (attente visible, erreurs dites, fil court), « Accueil » depuis tout état, le style
// « choisi », les cartes sans contenu, la liste Travail, la Musique au doigt, les Pages, les pannes dites,
// Maison › Réseau par machine. Le site est simulé (ni Igor, ni Music Assistant, ni Home Assistant réels).
//   node cards/test/toile-reparations.mjs     (captures dans cards/test/sortie/)
import { mkdirSync } from "node:fs";
// Les écrans se rejoignent par la barre (Maison), l'accueil (Explorer) et le glisser ; l'essai passe par l'API de l'écran.
const aller = (page, nom) => page.evaluate((n) => document.querySelector("igor-toile").veille.aller(n), nom).then(() => page.waitForTimeout(300));
import { playwright, check, bilan, ouvrirMur, mode, dansToile, toucher, attendre, capture, accueil, avancer, SORTIE, MAISON, RECENTS, PASSAGES } from "./toile-banc.mjs";

mkdirSync(SORTIE, { recursive: true });
const { chromium } = playwright();
const browser = await chromium.launch();

const PNG = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000" + "1f15c4890000000d49444154789c63f8cfc0f01f0005000201a5f1b2a30000000049454e44ae426082", "hex");
const JOUE = { lecteur: "media_player.salon", nom: "Salon", etat: "lecture", titre: "So What", artiste: "Miles Davis", album: "Kind of Blue", duree: 545, position: 120, volume: 40, pochette: "v1", source: "Deezer" };
const LECTEURS = [{ lecteur: "media_player.salon", nom: "Salon", etat: "lecture", volume: 40 }, { lecteur: "media_player.cuisine", nom: "Cuisine", etat: "arret", volume: 30 }];
const AGENDA = { date: "2026-12-13", evenements: [{ id: "e2", titre: "Revue de conception", journee: false, debut: "14:00", fin: "15:00", passe: false, enCours: false }] };
const TROUVE = { titres: [{ nom: "Blue in Green", artiste: "Miles Davis", uri: "deezer://track/3", type: "track", image: "i3" }, { nom: "All Blues", artiste: "Miles Davis", uri: "deezer://track/5", type: "track" }], albums: [{ nom: "Kind of Blue", artiste: "Miles Davis", uri: "deezer://album/1", type: "album" }], artistes: [], playlists: [], radios: [{ nom: "Radio Jazz", uri: "radio://jazz", type: "radio" }] };
const MACHINES = { ...MAISON.reseau, synthese: "2 conteneurs en marche · 1 arrêté · 1 mise à jour", machines: [
  { id: "m1", nom: "Portainer", etat: "marche", maj: false, conteneur: true, resume: "En marche · 0,4 % · 35 Mo", details: [
    { entite: "sensor.portainer_cpu", nom: "Portainer CPU", libelle: "Processeur", domaine: "sensor", etat: "0.42", valeur: "0,4 %", onglet: "reseau", jetons: {} },
    { entite: "sensor.portainer_memoire", nom: "Portainer mémoire", libelle: "Mémoire", domaine: "sensor", etat: "35.4", valeur: "35 Mo", onglet: "reseau", jetons: {} }] },
  { id: "m2", nom: "Sauvegardes", etat: "arret", maj: false, conteneur: true, resume: "Arrêté", details: [] },
  { id: "m3", nom: "Pare-feu", etat: "marche", maj: true, conteneur: false, resume: "Mise à jour disponible", details: [
    { entite: "button.parefeu_redemarrer", nom: "Redémarrer", libelle: "Redémarrer", domaine: "button", etat: "unknown", onglet: "reseau", jetons: { appuyer: "z".repeat(22) } }] },
  { id: "m4", nom: "Médias", etat: "marche", maj: false, conteneur: true, resume: "En marche", details: [] }] };
const METEO = { etat: "ok", lieu: { id: "maison", nom: "Maison" }, meteo: { maintenant: { temp: 8, code: 2 }, heures: Array.from({ length: 12 }, (_, i) => ({ t: new Date(Date.now() + i * 3600000).toISOString(), temp: 8 + (i % 4), code: 2, pluieProba: 0 })) } };
const planTexte = (phrase, texte) => ({ v: 1, phrase, niveau: 2, raison: "essai", suite: [], pieces: [{ id: "p" + Math.random().toString(36).slice(2, 12).padEnd(10, "0"), type: "texte", titre: "Note", corps: texte }] });

const nouveauSite = (plus = {}) => ({ appels: [], musique: { ...JOUE }, lecteurs: LECTEURS, musiqueStatut: 200,
  bureau: { actif: false, depuis: Date.now(), seance: null, reunion: null, retenues: 0, agenda: AGENDA, taches: { liste: null, nom: "Travail", elements: [] } },
  bureauStatut: 200, quitterStatut: 200, pagesStatut: 200, nature: "article", ...plus });
function routes(s) {
  return (p, m, corps, url) => {
    s.appels.push([m, p, corps, url.search]);
    if (p === "/toile/musique" && m === "GET") return s.musiqueStatut === 200 ? [200, { lecteur: "media_player.salon", etat: s.musique, file: { suivants: [], total: 0 }, lecteurs: s.lecteurs }] : [s.musiqueStatut, { error: "non" }];
    if (p === "/toile/musique/pochette" || p.startsWith("/toile/musique/image/")) return [200, PNG, "image/png"];
    if (p === "/toile/musique/commande" && m === "POST") {
      if (corps.commande === "basculer") s.musique = { ...s.musique, etat: s.musique.etat === "lecture" ? "pause" : "lecture" };
      return [200, { ok: true, etat: s.musique }];
    }
    if (p === "/toile/musique/chercher" && m === "GET") return [200, { ok: true, ...TROUVE }];
    if (p === "/toile/musique/bibliotheque" && m === "GET") return [200, { ok: true, elements: [{ nom: "Ma liste du matin", uri: "library://playlist/1", type: "playlist" }] }];
    if (p === "/toile/musique/jouer" && m === "POST") return [200, { ok: true }, undefined, s.lentJouer ? 8600 : 0];
    if (p === "/toile/bureau" && m === "GET") return s.bureauStatut === 200 ? [200, s.bureau] : [s.bureauStatut, { error: "non" }];
    if (p === "/toile/bureau" && m === "POST") {
      if (s.bureauStatut !== 200) return [s.bureauStatut, { error: "non" }];
      if (corps.actif === false && s.quitterStatut !== 200) return [s.quitterStatut, { error: "non" }];
      s.bureau = { ...s.bureau, actif: corps.actif }; return [200, s.bureau];
    }
    if (p === "/toile/bureau/liste" && m === "POST") { s.bureau = { ...s.bureau, taches: { liste: "n1", nom: "Travail", elements: [] } }; return [200, s.bureau]; }
    if (p === "/toile/pont" && m === "GET") return [200, { elements: [] }];
    if (p === "/toile/pages" && m === "GET") return s.pagesStatut === 200 ? [200, { epinglees: [{ id: "a1", titre: "Recettes de saison", url: "https://exemple.test/recettes", a: 1 }], favoris: [], recentes: [], admin: [] }] : [s.pagesStatut, { error: "non" }];
    if (p === "/toile/pages/ouvrir" && m === "POST") return [200, { ok: true, envoye: 1 }];
    if (p === "/toile/page/chercher" && m === "POST") return [200, { ok: true, resultats: [] }];
    if (p === "/toile/page" && m === "GET") return [200, { ok: true, page: { url: url.searchParams.get("url"), site: "exemple.test", titre: "Une page", nature: s.nature, texte: s.nature === "vide" ? "" : "Du texte.", blocs: s.nature === "vide" ? [{ g: "para", s: [{ t: "Connexion", lien: "https://exemple.test/a" }] }] : [{ g: "para", s: [{ t: "Du texte à lire." }] }] } }];
    return undefined;
  };
}
const appel = (s, m, p) => s.appels.filter((a) => a[0] === m && a[1] === p);
const ecran = (page) => dansToile(page, (r) => { const e = r.querySelector(".ecrans"); return e.hidden ? "caché" : e.dataset.tiroir || e.dataset.ecran; });
const demander = (page, q) => page.evaluate((q) => document.querySelector("igor-toile").envoyerQuestion(q), q);
const texte = (page, sel) => dansToile(page, (r, s) => { const e = r.querySelector(s); return e ? e.textContent : ""; }, sel);
const present = (page, sel) => dansToile(page, (r, s) => { const e = r.querySelector(s); return !!e && !e.hidden && !!e.offsetParent; }, sel);
// L'accueil est là et rien ne le couvre : mode veille, écran d'accueil, aucun calque, et le point du milieu est à lui.
const aLAccueil = async (page) => (await mode(page)) === "veille" && (await ecran(page)) === "accueil" && (await dansToile(page, (r) => {
  const cache = (s) => { const e = r.querySelector(s); return !e || e.hidden || !e.offsetParent; };
  const milieu = r.elementFromPoint(540, 300);
  return !r.querySelector(".ecran-b2") && !r.querySelector(".confirmer-voile") && !r.querySelector(".p-confirmer") && r.querySelector("igor-clavier").hidden && cache(".demander") && cache(".panneau-son")
    && r.querySelector(".panneau-min").hidden && !r.querySelector(".tiroir").classList.contains("ouvert") && !!milieu && !!milieu.closest(".pan.accueil");
}));
const style = (page, sel) => dansToile(page, (r, s) => { const e = r.querySelector(s); if (!e) return null; const c = getComputedStyle(e); return { fond: c.backgroundColor, bord: c.borderTopWidth, couleurBord: c.borderTopColor, texte: c.color, graisse: c.fontWeight }; }, sel);
const BLANC = /^rgba?\((2[3-5]\d), (2[3-5]\d), (2[3-5]\d)/;
// Le style commun « choisi » : jamais de fond blanc, une bordure de 2 px claire, un texte clair, graisse 600.
const choisi = (c) => !!c && !BLANC.test(c.fond) && c.bord === "2px" && c.couleurBord === c.texte && c.graisse === "600";
// « Choisi » dans la matière 175 (les écrans déjà passés au verre et relief : l'accueil, les Récents) : la puce pleine
// claire du croquis (le fond clair du texte de la toile, un texte sombre), sans bordure visible.
const choisi175 = (c) => !!c && c.fond === "rgb(236, 231, 222)" && c.texte === "rgb(20, 21, 22)";

// ========== 1. Demander à Igor : l'attente, la réponse qui reste, le fil court ==========
{
  const s = nouveauSite({ bureau: { ...nouveauSite().bureau, actif: true } });
  let lacher = null;
  const { page, site, context } = await ouvrirMur(browser, { routes: routes(s), meteo: METEO, recents: RECENTS });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  await page.waitForTimeout(800);
  // Champ vide : le dire.
  await toucher(page, (r) => r.querySelector(".barre .demande"));
  await toucher(page, (r) => r.querySelector(".demander .envoyer"));
  check("champ vide : « Écrivez votre demande », rien ne part", (await texte(page, ".demander .sur")) === "Écrivez votre demande" && site.demandes.length === 0);
  await accueil(page); await page.waitForTimeout(450);
  // Depuis le Bureau ouvert : la demande ferme le Bureau, l'attente se voit avec la question.
  await page.evaluate(() => window.IgorToileB2.ouvrirBureau ? window.IgorToileB2.ouvrirBureau() : window.IgorToileB2.ouvrir("bureau"));
  await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".ecran-b2"));
  check("le Bureau est ouvert (au-dessus de la toile)", (await page.evaluate(() => window.IgorToileB2.ouvert())) === "bureau");
  site.repondre = () => new Promise((ok) => { lacher = () => ok([200, { plan: planTexte("Il fait 8 degrés dehors.", "Huit degrés, ciel voilé.") }]); });
  await demander(page, "Quel temps fait-il ?");
  await page.waitForTimeout(400);
  check("la demande ferme le Bureau : la réponse se verra", !(await dansToile(page, (r) => !!r.querySelector(".ecran-b2"))) && (await mode(page)) === "toile");
  check("attente visible : « Igor réfléchit… »", (await texte(page, ".pile .attente")) === "Igor réfléchit…" && (await present(page, ".pile .attente")));
  check("attente visible : la question posée", (await texte(page, ".dem .q")) === "« Quel temps fait-il ? »" && (await present(page, ".dem")));
  await capture(page, "rep-attente.png");
  lacher();
  await attendre(page, () => /8 degrés/.test(document.querySelector("igor-toile").shadowRoot.querySelector(".phrase").textContent));
  check("la réponse d'Igor s'affiche", /8 degrés/.test(await texte(page, ".phrase")) && (await dansToile(page, (r) => r.querySelectorAll(".pile .piece").length)) === 1);
  check("le point du milieu de l'écran est à la réponse (rien ne la couvre)", await dansToile(page, (r) => { const e = r.querySelector(".phrase").getBoundingClientRect(); const x = r.elementFromPoint(e.left + 20, e.top + e.height / 2); return !!x && !!x.closest(".vue"); }));
  // Le site repasse en « veille » (comme le vrai, après sa garde) : la réponse reste.
  site.etat = { mode: "veille", version: site.etat.version + 1 };
  await page.waitForTimeout(9500);
  check("9 s plus tard, le site en veille : la réponse est toujours là", (await mode(page)) === "toile" && /8 degrés/.test(await texte(page, ".phrase")));
  // Une deuxième question : la première monte dans le fil court.
  site.repondre = () => [200, { plan: planTexte("Demain, de la pluie.", "Pluie le matin.") }];
  await demander(page, "Et demain ?");
  await attendre(page, () => /Demain/.test(document.querySelector("igor-toile").shadowRoot.querySelector(".phrase").textContent));
  const fil = await dansToile(page, (r) => [...r.querySelectorAll(".avant .ech")].map((e) => ({ moi: e.querySelector(".moi")?.textContent, lui: e.querySelector(".lui").textContent, droite: e.querySelector(".moi").getBoundingClientRect().right, gauche: e.querySelector(".lui").getBoundingClientRect().left, h: e.getBoundingClientRect().height })));
  check("fil court : l'échange d'avant (question et phrase d'Igor)", fil.length === 1 && fil[0].moi === "Quel temps fait-il ?" && /8 degrés/.test(fil[0].lui));
  check("fil court : la question à droite, Igor à gauche, 64 px au moins", fil.length === 1 && fil[0].droite > 900 && fil[0].gauche < 120 && fil[0].h >= 64);
  check("fil court : le plus récent en bas (le fil est au-dessus de la question en cours)", await dansToile(page, (r) => { const e = r.querySelectorAll(".avant .ech"); return e[e.length - 1].getBoundingClientRect().bottom <= r.querySelector(".dem").getBoundingClientRect().top + 1; }));
  site.repondre = () => [200, { plan: planTexte("Prenez un parapluie.", "Oui.") }];
  await demander(page, "Faut-il un parapluie ?");
  await attendre(page, () => /parapluie/.test(document.querySelector("igor-toile").shadowRoot.querySelector(".phrase").textContent));
  check("fil court : deux échanges, dans l'ordre", (await dansToile(page, (r) => [...r.querySelectorAll(".avant .moi")].map((e) => e.textContent).join("|"))) === "Quel temps fait-il ?|Et demain ?");
  await page.waitForTimeout(300);
  await capture(page, "rep-fil.png");
  const avant = site.demandes.length;
  await toucher(page, (r) => r.querySelector(".avant .ech"));
  await page.waitForTimeout(300);
  check("un échange d'avant, touché, se remontre sans rappeler Igor", /8 degrés/.test(await texte(page, ".phrase")) && site.demandes.length === avant);
  await accueil(page); await page.waitForTimeout(450);
  await page.waitForTimeout(400);
  check("Accueil : l'accueil, et le fil est remis à zéro", (await aLAccueil(page)) && (await dansToile(page, (r) => r.querySelectorAll(".avant .ech").length)) === 0);
  site.repondre = () => [200, { plan: planTexte("Bonjour.", "Bonjour.") }];
  await demander(page, "Bonjour");
  await attendre(page, () => /Bonjour/.test(document.querySelector("igor-toile").shadowRoot.querySelector(".phrase").textContent));
  check("après Accueil, une question repart d'un fil vide", (await dansToile(page, (r) => r.querySelectorAll(".avant .ech").length)) === 0);
  await accueil(page); await page.waitForTimeout(450);

  // ----- les erreurs : chacune dit sa cause, reste, et « Réessayer » renvoie la même question -----
  const cas = [
    ["403 : pas le droit", () => [403, { error: "forbidden" }], /n'a pas le droit/],
    ["429 : le plafond", () => [429, { error: "plafond" }], /plafond de demandes du jour/],
    ["429 : trop vite", () => [429, { error: "limite" }], /Trop de demandes à la suite/],
    ["502 : injoignable", () => [502, { error: "igor unavailable" }], /injoignable/],
    ["502 : réponse vide (la phrase du site)", () => [502, { error: "vide", phrase: "Igor n'a rien répondu. Réessayez dans un instant." }], /n'a rien répondu/],
    ["réseau coupé", () => "coupe", /ne joint plus la maison/],
  ];
  const vus = [];
  for (const [nom, rep, attendu] of cas) {
    site.repondre = rep;
    await demander(page, "Allume le salon");
    await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".pile .erreur"));
    const m = await texte(page, ".pile .erreur .m");
    vus.push(m);
    check("erreur " + nom + " : « " + m + " »", attendu.test(m));
    await accueil(page); await page.waitForTimeout(450);
    await page.waitForTimeout(150);
  }
  check("les causes sont distinctes (pas un seul message pour tout)", new Set(vus).size === cas.length);
  site.repondre = () => [502, { error: "igor unavailable" }];
  await demander(page, "Allume le salon");
  await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".pile .erreur"));
  site.etat = { mode: "veille", version: site.etat.version + 1 };
  await page.waitForTimeout(9000);
  check("l'erreur reste jusqu'au toucher (9 s, le site en veille)", (await present(page, ".pile .erreur")) && (await mode(page)) === "toile");
  check("l'erreur : la question reste lisible, les boutons font 64 px au moins", (await texte(page, ".dem .q")) === "« Allume le salon »" && (await dansToile(page, (r) => [...r.querySelectorAll(".erreur button")].every((b) => b.getBoundingClientRect().height >= 64))));
  await capture(page, "rep-erreur.png");
  const n = site.demandes.length;
  site.repondre = () => [200, { plan: planTexte("C'est allumé.", "Le salon est allumé.") }];
  await toucher(page, (r) => r.querySelector(".erreur .re"));
  await attendre(page, () => /allumé/.test(document.querySelector("igor-toile").shadowRoot.querySelector(".phrase").textContent));
  check("« Réessayer » renvoie la même question", site.demandes.length === n + 1 && site.demandes[n].question === "Allume le salon" && /allumé/.test(await texte(page, ".phrase")));
  await accueil(page); await page.waitForTimeout(450);

  // ----- « Accueil » pendant une demande : abandonnée, son plan ne revient pas par la sonde -----
  let lacher2 = null;
  site.repondre = () => new Promise((ok) => { lacher2 = () => ok([200, { plan: planTexte("Trop tard.", "Réponse abandonnée.") }]); });
  await demander(page, "Une longue question");
  await page.waitForTimeout(300);
  await accueil(page); await page.waitForTimeout(450);
  await page.waitForTimeout(300);
  check("Accueil pendant l'attente : l'accueil", await aLAccueil(page));
  lacher2();
  await page.waitForTimeout(5000);
  check("la réponse abandonnée, publiée par le site, ne revient pas par la sonde", (await aLAccueil(page)) && site.etat.mode === "toile");
  check("aucune erreur de la page (demander)", !site.erreurs);
  await context.close();
}

// ========== 1 bis. Les durées (horloge simulée) : 2 min sans toucher, 90 s d'attente au plus ==========
{
  const s = nouveauSite();
  const { page, site, context } = await ouvrirMur(browser, { routes: routes(s), horloge: new Date("2026-12-13T10:00:00") });
  await avancer(page, 3000);
  site.repondre = () => [200, { plan: planTexte("Voici.", "Une réponse.") }];
  await demander(page, "Une question");
  await avancer(page, 2000);
  site.etat = { mode: "veille", version: site.etat.version + 1 };
  await avancer(page, 100000, 4000);
  check("100 s sans toucher : la réponse est encore là", (await mode(page)) === "toile" && /Voici/.test(await texte(page, ".phrase")));
  await avancer(page, 30000, 4000);
  check("2 min sans toucher : retour à l'accueil", (await mode(page)) === "veille");
  // Une demande sans réponse : 90 s au plus, puis « trop de temps ».
  site.etat = { mode: "veille", version: site.etat.version + 1 };
  site.repondre = () => new Promise(() => {});
  await demander(page, "Sans réponse");
  await avancer(page, 60000, 4000);
  check("60 s : Igor réfléchit encore (le délai n'est plus de 30 s)", (await texte(page, ".pile .attente")) === "Igor réfléchit…");
  await avancer(page, 34000, 4000);
  check("90 s : « Igor met trop de temps à répondre », avec Réessayer", /trop de temps/.test(await texte(page, ".pile .erreur .m")) && (await present(page, ".erreur .re")));
  await context.close();
}

// ========== 2. « Accueil » ramène TOUJOURS l'accueil ; 3. le style « choisi » ==========
{
  const s = nouveauSite({ bureau: { ...nouveauSite().bureau, actif: true } });
  const son = { general: { volume: 40, muet: false, sortie: "enceintes" }, tele: { volume: null }, bluetooth: null };
  const OK_AGIR = (b) => (b.confirme || b.jeton !== "w".repeat(22) ? [200, { ok: true, message: "Fait." }] : [200, { ok: false, confirmer: "Déverrouiller Serrure ?" }]);
  const { page, site, context } = await ouvrirMur(browser, { routes: routes(s), meteo: METEO, recents: RECENTS, son, agir: OK_AGIR, plan: planTexte("Voici.", "Une réponse."), maison: { ...MAISON, reseau: MACHINES } });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  await page.waitForTimeout(1200);
  const b2 = (quoi) => attendre(page, (q) => window.IgorToileB2.ouvert() === q, 4000).then(() => page.evaluate(() => window.IgorToileB2.ouvert()));
  let confirmation = null;
  const etats = {
    "le Bureau": async () => { await page.evaluate(() => document.querySelector("igor-toile").veille.travailOuvrir()); await attendre(page, () => window.IgorToileB2.ouvert() === "bureau"); },
    "les Pages": async () => { await toucher(page, (r) => r.querySelector(".accueil .bas .pages")); await attendre(page, () => window.IgorToileB2.ouvert() === "pages"); },
    "la lecture d'une page": async () => { await toucher(page, (r) => r.querySelector(".accueil .bas .pages")); await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".ecran-b2 .liste-b2 button")); await toucher(page, (r) => [...r.querySelectorAll(".ecran-b2 .liste-b2 button")].find((b) => b.textContent.startsWith("Recettes"))); await attendre(page, () => window.IgorToileB2.ouvert() === "lecture"); },
    "la Musique": async () => { await toucher(page, (r) => r.querySelector(".accueil .bas .mini-acc .ouvrir")); await attendre(page, () => window.IgorToileB2.ouvert() === "musique"); },
    "la Musique, clavier ouvert": async () => { await toucher(page, (r) => r.querySelector(".accueil .bas .mini-acc .ouvrir")); await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".musique-b2 .saisie textarea")); await toucher(page, (r) => r.querySelector(".musique-b2 .saisie textarea")); },
    "la Maison": async () => { await toucher(page, (r) => [...r.querySelectorAll(".barre button")].find((b) => b.textContent.trim() === "Maison")); },
    "la Maison, une confirmation ouverte": async () => { await toucher(page, (r) => [...r.querySelectorAll(".barre button")].find((b) => b.textContent.trim() === "Maison")); await page.waitForTimeout(400); await toucher(page, (r) => r.querySelector('.pieces .piece-tuile[data-piece="entree"]')); await page.waitForTimeout(900); await toucher(page, (r) => r.querySelector('.app[data-entite="lock.entree"] .tuile')); await page.waitForTimeout(200); await toucher(page, (r) => [...r.querySelectorAll('.app[data-entite="lock.entree"] button')].find((b) => b.textContent === "Déverrouiller")); },
    "l'Explorer, une fiche ouverte": async () => { await aller(page, "explorer"); await page.waitForTimeout(400); await toucher(page, (r) => [...r.querySelectorAll(".raccourcis button")].find((b) => b.textContent === "Boulangeries")); await page.waitForTimeout(600); await toucher(page, (r) => r.querySelector(".resultats button")); },
    "les Récents": async () => { await aller(page, "recents"); },
    "la demande, clavier ouvert (sa croix d'abord)": async () => { await toucher(page, (r) => r.querySelector(".barre .demande")); await toucher(page, (r) => r.querySelector(".demander .champ")); },
    "une confirmation (/service)": async () => {
      confirmation = page.evaluate(() => window.IgorSite.hass().callService("lock", "unlock", {}, { entity_id: "lock.entree" }).then(() => "ok", (e) => "refus"));
      await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".confirmer-voile"));
      check("le voile de confirmation s'arrête au-dessus de la barre (Accueil reste touchable)", await dansToile(page, (r) => r.querySelector(".confirmer-voile").getBoundingClientRect().bottom <= r.querySelector(".barre").getBoundingClientRect().top + 1));
    },
    "une réponse affichée": async () => { await demander(page, "Une question"); await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "toile" && !!document.querySelector("igor-toile").shadowRoot.querySelector(".pile .piece")); },
    "le panneau du son": async () => { await toucher(page, (r) => r.querySelector(".barre .son")); await attendre(page, () => { const p = document.querySelector("igor-toile").shadowRoot.querySelector(".panneau-son"); return p && !p.hidden; }); },
    "le panneau Minuteur": async () => { await toucher(page, (r) => r.querySelector(".bas .minuteur")); },
  };
  for (const [nom, aller] of Object.entries(etats)) {
    let pret = true;
    try { await aller(); } catch (e) { pret = false; console.log("        (" + nom + " : " + e.message.split("\n")[0] + ")"); }
    await page.waitForTimeout(350);
    await accueil(page); await page.waitForTimeout(450);
    await page.waitForTimeout(450);
    check("Accueil depuis " + nom + " : l'accueil, d'un seul toucher, rien ne le couvre", pret && (await aLAccueil(page)));
  }
  check("Accueil sur une confirmation vaut « Annuler » (l'action ne part pas)", (await confirmation) === "refus" && site.services.every((x) => !x.confirme));
  check("Accueil ne quitte pas le mode Travail du site (aucun POST {actif: false})", !appel(s, "POST", "/toile/bureau").some((a) => a[2].actif === false) && s.bureau.actif === true);
  check("la carte « Travail » reste à l'accueil tant que le mode Travail dure", await dansToile(page, (r) => { const c = r.querySelector(".accueil .carte.travail"); return !!c && !c.hidden; }));

  // ----- 3. le style commun des boutons choisis -----
  await toucher(page, (r) => [...r.querySelectorAll(".barre button")].find((b) => b.textContent.trim() === "Maison"));
  await page.waitForTimeout(500);
  await page.evaluate(() => { const b = document.querySelector("igor-toile").shadowRoot.querySelector(".pan.maison .retour button"); if (b) b.click(); });
  await page.waitForTimeout(200);
  await toucher(page, (r) => r.querySelector('.pieces .piece-tuile[data-piece="salon"]'));
  await page.waitForTimeout(300);
  // Matière 175 : la Maison est passée au « choisi » du croquis (un segment en creux, l'onglet choisi voilé de clair, sans bordure).
  const ongletChoisi = await style(page, ".pan.maison .onglets button.on");
  check("style : l'onglet choisi de Maison (segment de la matière 175)", !!ongletChoisi && /^rgba\(255, 255, 255, 0\.1\)$/.test(ongletChoisi.fond) && ongletChoisi.bord === "0px");
  check("style : le point choisi de la rangée (la référence)", choisi(await style(page, ".ecrans button.g.on")) || choisi175(await style(page, ".ecrans button.g.on")) || (await style(page, ".ecrans button.g.on")) === null);
  await accueil(page); await page.waitForTimeout(450);
  await toucher(page, (r) => r.querySelector(".accueil .bas .pages"));
  await attendre(page, () => window.IgorToileB2.ouvert() === "pages");
  // Matière 175 : l'action d'une saisie (« Aller ») est l'action principale du croquis, pleine et ambrée, au texte sombre.
  const fort = await dansToile(page, (r) => { const e = r.querySelector(".ecran-b2 .saisie button.fort"); if (!e) return null; const c = getComputedStyle(e); return { image: c.backgroundImage, texte: c.color, graisse: c.fontWeight }; });
  check("style : un bouton « fort » des écrans B2 (action principale de la matière 175)", !!fort && /gradient/.test(fort.image) && fort.texte === "rgb(26, 20, 8)" && fort.graisse === "600");
  await accueil(page); await page.waitForTimeout(450);
  await toucher(page, (r) => r.querySelector(".accueil .bas .mini-acc .ouvrir"));
  await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".musique-b2 igor-piece-b2"));
  await page.waitForTimeout(800);
  const dansPiece = (sel) => dansToile(page, (r, s) => { for (const p of r.querySelectorAll(".musique-b2 igor-piece-b2")) { const e = p.shadowRoot.querySelector(s); if (e) { const c = getComputedStyle(e); return { fond: c.backgroundColor, bord: c.borderTopWidth, couleurBord: c.borderTopColor, texte: c.color, graisse: c.fontWeight }; } } return null; }, sel);
  // Matière 175 (lot 3, les pièces) : « lecture » est le bouton principal (ambre plein, écriture sombre) ; l'onglet
  // choisi de la bibliothèque, la puce pleine et claire du croquis.
  const lecture = await dansPiece(".cmd .lecture");
  check("style : le bouton lecture/pause de la pièce musique (principal, ambre plein)", !!lecture && lecture.texte === "rgb(26, 20, 8)" && lecture.graisse === "600");
  check("style : l'onglet choisi de la bibliothèque (choisi de la matière 175)", choisi175(await dansPiece(".onglets button.on")));
  check("style : l'enceinte choisie de l'écran Musique", choisi175(await style(page, ".musique-b2 .puces-b2 button.on")));
  await accueil(page); await page.waitForTimeout(450);
  check("aucune erreur de la page (Accueil, styles)", !site.erreurs);
  await context.close();
}

// ========== 4 et 5. L'accueil : pas de case vide, pas de carte vide ; 9. une panne se dit ==========
{
  const s = nouveauSite({ musique: { ...JOUE, etat: "arret", titre: "" } });
  const { page, site, context } = await ouvrirMur(browser, { routes: routes(s), meteo: METEO, accueil: { a: Date.now(), agenda: [], allumes: { n: 0 }, epingles: [], envoyer: true, nuit: { active: false, eteindre: false, restes: [] } }, passages: { etat: "aucun", message: "Aucun arrêt trouvé : épinglez-en un dans l'Explorer." } });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  await page.waitForTimeout(1500);
  const cartes = () => dansToile(page, (r) => [...r.querySelectorAll(".pan.accueil .carte")].filter((c) => !c.hidden && c.offsetParent).map((c) => (c.querySelector(".t") || c).textContent.trim().slice(0, 30)));
  const vides = () => dansToile(page, (r) => [...r.querySelectorAll(".pan.accueil .carte, .pan.accueil .bas > *")].filter((c) => !c.hidden && c.offsetParent && c.getBoundingClientRect().height > 30 && !c.textContent.trim() && !c.querySelector("svg, img, canvas")).length);
  check("rien ne joue : la case du mini-lecteur est cachée", await dansToile(page, (r) => r.querySelector(".accueil .bas .lecteur").hidden));
  check("rien ne joue : le raccourci « Musique » est là", await present(page, ".accueil .dessous .musique"));
  check("aucun arrêt : la carte des passages ne s'affiche pas", !(await cartes()).some((t) => /passage|arrêt/i.test(t)));
  check("rien à l'agenda, rien d'épinglé : pas de carte « Agenda » ni « Épinglé »", !(await cartes()).some((t) => /agenda|épinglé/i.test(t)));
  check("aucune case ni carte vide à l'accueil", (await vides()) === 0);
  check("les raccourcis de l'accueil : Minuteur, Rappel, Pages, Musique, 64 px au moins et sans débordement", await dansToile(page, (r) => { const b = [...r.querySelectorAll(".accueil .bas button, .accueil .dessous .musique")].filter((x) => x.offsetParent); return ["Minuteur", "Rappel", "Pages"].every((t) => b.some((x) => x.textContent === t)) && b.some((x) => x.getAttribute("aria-label") === "Musique") && b.every((x) => { const c = x.getBoundingClientRect(); return c.height >= 64 && c.left >= 0 && c.right <= 1080 && x.scrollWidth <= x.clientWidth + 1; }); }));
  await capture(page, "rep-accueil-vide.png");
  // La bascule : Travail puis Maison ne fait pas réapparaître une carte vide.
  await page.evaluate(() => document.querySelector("igor-toile").veille.travailOuvrir());
  await attendre(page, () => window.IgorToileB2.ouvert() === "bureau");
  await accueil(page); await page.waitForTimeout(450);
  await page.waitForTimeout(400);
  await page.evaluate(() => document.querySelector("igor-toile").veille.travailQuitter());
  await page.waitForTimeout(600);
  check("« Maison » de la bascule quitte le mode Travail (POST {actif: false})", appel(s, "POST", "/toile/bureau").some((a) => a[2].actif === false));
  check("retour de Travail : « Épinglé » vide ne revient pas, aucune carte vide", !(await cartes()).some((t) => /épinglé/i.test(t)) && (await vides()) === 0);
  // La musique se met à jouer : le mini-lecteur paraît, le raccourci s'efface.
  s.musique = { ...JOUE };
  await attendre(page, () => { const l = document.querySelector("igor-toile").shadowRoot.querySelector(".accueil .bas .lecteur"); return l && !l.hidden; }, 9000);
  check("quelque chose joue : le mini-lecteur montre le titre et l'artiste", /So What/.test(await texte(page, ".accueil .bas .mini-acc .ti")) && /Miles Davis/.test(await texte(page, ".accueil .bas .mini-acc .ar")));
  check("quelque chose joue : le raccourci « Musique » s'efface (le mini-lecteur le remplace)", !(await present(page, ".accueil .dessous .musique")));
  check("mini-lecteur : une icône dessinée (pas un glyphe), 64 px au moins", await dansToile(page, (r) => { const b = r.querySelector(".mini-acc .pp"); return b.dataset.icone === "pause" && !!b.querySelector("svg") && b.getBoundingClientRect().height >= 64 && r.querySelector(".mini-acc .ouvrir").getBoundingClientRect().height >= 64; }));
  await toucher(page, (r) => r.querySelector(".mini-acc .pp"));
  await page.waitForTimeout(400);
  check("mini-lecteur : pause → POST /toile/musique/commande {basculer}", appel(s, "POST", "/toile/musique/commande").some((a) => a[2].commande === "basculer" && a[2].lecteur === "media_player.salon") && (await dansToile(page, (r) => r.querySelector(".mini-acc .pp").dataset.icone)) === "lecture");
  // Une panne n'est pas « vide » : l'accueil le dit, avec « Réessayer ».
  site.muet = true;
  await page.evaluate(() => window.IgorToileEcrans && window.IgorToileEcrans.relire && window.IgorToileEcrans.relire());
  await context.close();
}
{
  // L'accueil et les passages en panne dès l'ouverture.
  const s = nouveauSite();
  let panne = true;
  const { page, site, context } = await ouvrirMur(browser, { meteo: METEO, routes: (p, m, c, u) => {
    if (panne && (p === "/toile/accueil" || p === "/toile/passages" || p === "/toile/recents" || p === "/toile/maison")) return [502, { error: "ha" }];
    return routes(s)(p, m, c, u);
  } });
  // Les routes propres à l'essai passent après celles du banc : on coupe donc au niveau du banc.
  await page.route("http://mur.test/site/app/mur/api/toile/{accueil,passages,recents,maison}", (route) => (panne ? route.fulfill({ status: 502, contentType: "application/json", body: "{}" }) : route.fallback()));
  await page.reload();
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  await page.waitForTimeout(1500);
  check("l'accueil en panne : « La maison ne répond pas » et « Réessayer »", /La maison ne répond pas/.test(await texte(page, ".pan.accueil .alerte .panne")) && (await dansToile(page, (r) => { const b = r.querySelector(".pan.accueil .alerte .panne button"); return !!b && b.textContent === "Réessayer" && b.getBoundingClientRect().height >= 64; })));
  check("les passages en panne : la carte le dit (ce n'est pas « aucun arrêt »)", /ne répondent pas/.test(await texte(page, ".pan.accueil")));
  await capture(page, "rep-accueil-panne.png");
  await aller(page, "recents");
  await page.waitForTimeout(500);
  check("les Récents en panne : le bandeau, pas « rien »", /La maison ne répond pas/.test(await texte(page, ".tiroir .panne")));
  await accueil(page); await page.waitForTimeout(450);
  await toucher(page, (r) => [...r.querySelectorAll(".barre button")].find((b) => b.textContent.trim() === "Maison"));
  await page.waitForTimeout(500);
  check("la Maison en panne : le bandeau", /ne répond pas/.test(await texte(page, ".pan.maison .panne")));
  await accueil(page); await page.waitForTimeout(450);
  panne = false;
  await toucher(page, (r) => r.querySelector(".pan.accueil .alerte .panne button"));
  await attendre(page, () => !document.querySelector("igor-toile").shadowRoot.querySelector(".pan.accueil .alerte .panne"), 5000);
  check("« Réessayer » : la maison répond, le bandeau s'en va, l'agenda revient", !(await dansToile(page, (r) => !!r.querySelector(".pan.accueil .alerte .panne"))) && /Dentiste/.test(await texte(page, ".pan.accueil")));
  check("aucune erreur de la page (pannes)", !site.erreurs);
  await context.close();
}

// ========== 6. La liste Travail ; 9. « Quitter Bureau » qui échoue le dit ==========
{
  const s = nouveauSite({ quitterStatut: 502 });
  const { page, site, context } = await ouvrirMur(browser, { routes: routes(s), meteo: METEO });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelector("igor-toile").veille.travailOuvrir());
  await attendre(page, () => window.IgorToileB2.ouvert() === "bureau");
  await page.waitForTimeout(1200);
  const piecesB2 = (f) => dansToile(page, `(r) => { for (const p of r.querySelectorAll(".ecran-b2 igor-piece-b2")) { const x = (${f})(p.shadowRoot); if (x) return x; } return null; }`);
  check("« Travail » de la bascule ouvre le Bureau (POST {actif: true})", appel(s, "POST", "/toile/bureau").some((a) => a[2].actif === true));
  check("pas de liste : plus de « introuvable », un bouton « Créer la liste Travail »", !/introuvable/.test(await texte(page, ".ecran-b2")) && (await piecesB2("(o) => { const b = o.querySelector('.creer-liste'); return b && b.textContent === 'Créer la liste Travail' && b.getBoundingClientRect().height >= 64; }")));
  await capture(page, "rep-bureau-sans-liste.png");
  const c = await piecesB2("(o) => { const b = o.querySelector('.creer-liste'); if (!b) return null; const x = b.getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2 }; }");
  await page.mouse.click(c.x, c.y);
  await page.waitForTimeout(900);
  check("« Créer la liste Travail » : POST /toile/bureau/liste, le bouton s'en va", appel(s, "POST", "/toile/bureau/liste").length === 1 && !(await piecesB2("(o) => !!o.querySelector('.creer-liste')")));
  await toucher(page, (r) => [...r.querySelectorAll(".ecran-b2 .bas button")].find((b) => b.textContent === "Quitter Bureau"));
  await page.waitForTimeout(500);
  check("« Quitter Bureau » qui échoue : c'est dit, l'écran reste", /n'a pas pu être quitté/.test(await texte(page, ".ecran-b2 .etat-b2.err")) && (await page.evaluate(() => window.IgorToileB2.ouvert())) === "bureau");
  s.quitterStatut = 200;
  await toucher(page, (r) => [...r.querySelectorAll(".ecran-b2 .bas button")].find((b) => b.textContent === "Quitter Bureau"));
  await page.waitForTimeout(500);
  check("« Quitter Bureau » qui réussit : l'écran se ferme", !(await dansToile(page, (r) => !!r.querySelector(".ecran-b2"))));
  // Le Bureau en panne : le bandeau.
  s.bureauStatut = 502;
  await page.evaluate(() => window.IgorToileB2.ouvrirBureau ? window.IgorToileB2.ouvrirBureau() : window.IgorToileB2.ouvrir("bureau"));
  await page.waitForTimeout(700);
  check("le Bureau en panne : « ne répond pas · Réessayer »", /ne répond pas/.test(await texte(page, ".ecran-b2 .panne")) && (await texte(page, ".ecran-b2 .panne button")) === "Réessayer");
  await accueil(page); await page.waitForTimeout(450);
  check("aucune erreur de la page (Bureau)", !site.erreurs);
  await context.close();
}

// ========== 7. La Musique au doigt ==========
{
  const s = nouveauSite();
  const son = { general: { volume: 40, muet: false, sortie: "enceintes" }, tele: { volume: null }, bluetooth: null };
  const plan = { v: 1, phrase: "Voici ce qui joue.", niveau: 1, raison: "essai", suite: [], pieces: [{ id: "pM000000001", type: "musique", sorte: "native", titre: "Musique", ref: {}, donnees: { lecteur: "media_player.salon", titre: "So What", artiste: "Miles Davis", etat: "lecture", detail: JOUE, suivants: [] } }] };
  const { page, site, context } = await ouvrirMur(browser, { routes: routes(s), meteo: METEO, son, plan });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  await attendre(page, () => { const l = document.querySelector("igor-toile").shadowRoot.querySelector(".accueil .bas .lecteur"); return l && !l.hidden; }, 9000);
  await page.waitForTimeout(600);
  await capture(page, "rep-accueil.png");
  // Entrée 1 : le mini-lecteur de l'accueil.
  await toucher(page, (r) => r.querySelector(".accueil .bas .mini-acc .ouvrir"));
  await attendre(page, () => window.IgorToileB2.ouvert() === "musique");
  await page.waitForTimeout(1200);
  check("le mini-lecteur de l'accueil ouvre l'écran Musique", (await page.evaluate(() => window.IgorToileB2.ouvert())) === "musique");
  const tout = () => dansToile(page, (r) => r.querySelector(".musique-b2").textContent + [...r.querySelectorAll(".musique-b2 igor-piece-b2")].map((p) => p.shadowRoot.textContent).join(" "));
  check("Musique : ce qui joue (titre, artiste), l'enceinte", /So What/.test(await tout()) && /Miles Davis/.test(await tout()) && (await dansToile(page, (r) => [...r.querySelectorAll(".musique-b2 .puces-b2 button")].map((b) => b.textContent + (b.classList.contains("on") ? "*" : "")).join("|"))) === "Salon*|Cuisine");
  check("Musique : pochette, commandes dessinées (plus de glyphes ⏮ ⏸ ⏭), « Volume » à la place de − / +", await dansToile(page, (r) => { const o = r.querySelector(".musique-b2 igor-piece-b2").shadowRoot; const cmd = [...o.querySelectorAll(".cmd button")], ic = cmd.filter((b) => b.dataset.icone); return !!o.querySelector("img") && ic.map((b) => b.dataset.icone).join() === "precedent,pause,suivant,aleatoire,repetition" && ic.every((b) => !!b.querySelector("svg")) && cmd.every((b) => !/[⏮⏸⏭▶]/.test(b.textContent) && b.getBoundingClientRect().height >= 64) && cmd.some((b) => b.getAttribute("aria-label") === "Volume" && !cmd.some((c) => c.getAttribute("aria-label") === "Plus fort")); }));
  check("Musique : la bibliothèque charge seule son premier onglet", /Ma liste du matin/.test(await tout()) && appel(s, "GET", "/toile/musique/bibliotheque").length >= 1);
  check("Musique : le champ « Chercher un titre, un artiste, une radio »", (await dansToile(page, (r) => r.querySelector(".musique-b2 .saisie textarea").placeholder)) === "Chercher un titre, un artiste, une radio");
  await toucher(page, (r) => r.querySelector(".musique-b2 .saisie textarea"));
  check("Musique : toucher le champ ouvre le clavier du mur", await dansToile(page, (r) => !r.querySelector("igor-clavier").hidden));
  await page.evaluate(() => { const c = document.querySelector("igor-toile").shadowRoot.querySelector(".musique-b2 .saisie textarea"); c.value = "miles"; c.dispatchEvent(new CustomEvent("valider")); });
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelectorAll(".musique-b2 .tuile-m").length > 0);
  check("recherche : GET /toile/musique/chercher?q=miles", appel(s, "GET", "/toile/musique/chercher").some((a) => /q=miles/.test(a[3])));
  check("recherche : des tuiles par genre (Titres, Albums, Radios)", (await dansToile(page, (r) => [...r.querySelectorAll(".musique-b2 .resultats .st")].map((e) => e.textContent).join("|"))) === "Titres|Albums|Radios" && (await dansToile(page, (r) => r.querySelectorAll(".musique-b2 .tuile-m").length)) === 4);
  await page.evaluate(() => document.querySelector("igor-toile").fermerClavier && document.querySelector("igor-toile").fermerClavier());
  await page.evaluate(() => { const r = document.querySelector("igor-toile").shadowRoot; const c = r.querySelector("igor-clavier"); if (!c.hidden && c.fermer) c.fermer(); r.querySelector(".musique-b2 .tuile-m").scrollIntoView({ block: "center" }); });
  await page.waitForTimeout(400);
  check("recherche : chaque cible fait 64 px au moins", await dansToile(page, (r) => [...r.querySelectorAll(".musique-b2 .tuile-m button")].every((b) => b.getBoundingClientRect().height >= 64)));
  await capture(page, "rep-musique-recherche.png");
  await toucher(page, (r) => r.querySelector(".musique-b2 .tuile-m .jouer"));
  await page.waitForTimeout(400);
  const j1 = appel(s, "POST", "/toile/musique/jouer");
  check("une tuile touchée joue : POST /toile/musique/jouer {uri, mode: play}", j1.length === 1 && j1[0][2].uri === "deezer://track/3" && j1[0][2].mode === "play");
  // G3 : une réponse lente (8,6 s) : l'anneau tourne sur la tuile, le message vient après 8 s, tout s'efface à la réponse.
  s.lentJouer = true;
  await toucher(page, (r) => r.querySelectorAll(".musique-b2 .tuile-m .jouer")[1]);
  await page.waitForTimeout(500);
  check("G3 : un anneau de chargement sur la tuile touchée", await dansToile(page, (r) => !!r.querySelectorAll(".musique-b2 .tuile-m")[1].querySelector(".anneau")));
  await capture(page, "musique-chargement.png");
  check("G3 : pas de message avant 8 s", !/Ça prend du temps/.test(await texte(page, ".musique-b2")));
  await page.waitForTimeout(7700);
  check("G3 : au-delà de 8 s, le message « Ça prend du temps »", /Ça prend du temps/.test(await texte(page, ".musique-b2")));
  await page.waitForTimeout(1200);
  check("G3 : la réponse arrivée, l'anneau et le message disparaissent", await dansToile(page, (r) => !r.querySelector(".musique-b2 .anneau")) && !/Ça prend du temps/.test(await texte(page, ".musique-b2")));
  s.lentJouer = false;
  check("G3 : l'anneau est une pose CSS, sans animation sous prefers-reduced-motion", await page.evaluate(() => { const css = [...document.querySelector("igor-toile").shadowRoot.querySelectorAll("style")].map((x) => x.textContent).join(""); return /prefers-reduced-motion: reduce\) \{ \.musique-b2 \.tuile-m \.anneau::after \{ animation: none/.test(css); }));
  await toucher(page, (r) => r.querySelectorAll(".musique-b2 .tuile-m .file")[1]);
  await page.waitForTimeout(400);
  const j2 = appel(s, "POST", "/toile/musique/jouer");
  check("« + File » : POST /toile/musique/jouer {mode: add}", j2.length === 3 && j2[2][2].uri === "deezer://track/5" && j2[2][2].mode === "add" && !/Ajouté à la file/.test(await texte(page, ".musique-b2")));
  // Un appui long ajoute à la file, sans jouer.
  const t = await dansToile(page, (r) => { const x = r.querySelectorAll(".musique-b2 .tuile-m .jouer")[2].getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2 }; });
  await page.mouse.move(t.x, t.y); await page.mouse.down(); await page.waitForTimeout(900); await page.mouse.up();
  await page.waitForTimeout(400);
  const j3 = appel(s, "POST", "/toile/musique/jouer");
  check("appui long sur une tuile : ajoutée à la file, pas jouée", j3.length === 4 && j3[3][2].uri === "deezer://album/1" && j3[3][2].mode === "add");
  await page.evaluate(() => document.querySelector("igor-toile").shadowRoot.querySelector(".musique-b2 .puces-b2").scrollIntoView({ block: "center" }));
  await page.waitForTimeout(300);
  await toucher(page, (r) => [...r.querySelectorAll(".musique-b2 .puces-b2 button")].find((b) => b.textContent === "Cuisine"));
  await page.waitForTimeout(500);
  check("choisir une enceinte : l'état est relu pour elle", appel(s, "GET", "/toile/musique").some((a) => /lecteur=media_player\.cuisine/.test(a[3])));
  await page.evaluate(() => { document.querySelector("igor-toile").shadowRoot.querySelector(".musique-b2 .corps, .musique-b2").scrollTop = 0; const c = document.querySelector("igor-toile").shadowRoot.querySelector(".ecran-b2"); [...c.querySelectorAll("*")].forEach((e) => { if (e.scrollTop) e.scrollTop = 0; }); });
  await page.waitForTimeout(500);
  await capture(page, "rep-musique.png");
  await toucher(page, (r) => [...r.querySelectorAll(".ecran-b2 .bas button")].find((b) => b.textContent === "Fermer"));
  check("« Fermer » : l'écran Musique se ferme", !(await dansToile(page, (r) => !!r.querySelector(".ecran-b2"))));
  // Entrée 2 : le panneau du son.
  await toucher(page, (r) => r.querySelector(".barre .son"));
  await attendre(page, () => { const p = document.querySelector("igor-toile").shadowRoot.querySelector(".panneau-son"); return p && !p.hidden; }); await page.waitForTimeout(500);
  check("le panneau du son a un bouton « Musique » (64 px au moins)", await dansToile(page, (r) => { const b = r.querySelector(".panneau-son .bas .musique"); return !!b && b.getBoundingClientRect().height >= 64; }));
  await toucher(page, (r) => r.querySelector(".panneau-son .bas .musique"));
  await attendre(page, () => window.IgorToileB2.ouvert() === "musique");
  check("le panneau du son ouvre l'écran Musique", (await page.evaluate(() => window.IgorToileB2.ouvert())) === "musique");
  await accueil(page); await page.waitForTimeout(450);
  // Entrée 3 : la pièce musique d'une réponse.
  await demander(page, "Qu'est-ce qui joue ?");
  await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".piece[data-type=musique] .contenu > *"));
  await page.waitForTimeout(800);
  const c = await dansToile(page, (r) => { const b = [...r.querySelector(".piece[data-type=musique] .contenu > *").shadowRoot.querySelectorAll("button")].find((x) => x.textContent === "Ouvrir la musique"); if (!b) return null; const x = b.getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2, h: x.height }; });
  check("la pièce musique a « Ouvrir la musique » (64 px au moins)", !!c && c.h >= 64);
  if (c) await page.mouse.click(c.x, c.y);
  await attendre(page, () => window.IgorToileB2.ouvert() === "musique");
  check("la pièce musique ouvre l'écran Musique", (await page.evaluate(() => window.IgorToileB2.ouvert())) === "musique");
  check("dans l'écran Musique, la pièce ne propose pas de s'ouvrir elle-même", !(await dansToile(page, (r) => [...r.querySelector(".musique-b2 igor-piece-b2").shadowRoot.querySelectorAll("button")].some((x) => x.textContent === "Ouvrir la musique"))));
  // La musique en panne : dit dans l'écran.
  s.musiqueStatut = 502;
  await toucher(page, (r) => [...r.querySelectorAll(".musique-b2 .puces-b2 button")].find((b) => b.textContent === "Salon"));
  await page.waitForTimeout(600);
  check("la musique en panne : « La musique ne répond pas · Réessayer »", /La musique ne répond pas/.test(await texte(page, ".musique-b2 .panne")));
  await accueil(page); await page.waitForTimeout(450);
  check("aucune erreur de la page (Musique)", !site.erreurs);
  await context.close();
}

// ========== 8. Les Pages ==========
{
  const s = nouveauSite({ nature: "vide" });
  const { page, site, context } = await ouvrirMur(browser, { routes: routes(s), meteo: METEO });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  await page.waitForTimeout(800);
  await page.evaluate(() => { try { Object.defineProperty(window, "speechSynthesis", { value: undefined, configurable: true }); } catch (e) { /* rien */ } });
  check("accueil : le raccourci « Pages », à côté de Minuteur et Rappel", await dansToile(page, (r) => { const b = r.querySelector(".accueil .bas .pages"), m = r.querySelector(".accueil .bas .minuteur"); return !!b && b.offsetParent && Math.abs(b.getBoundingClientRect().top - m.getBoundingClientRect().top) < 2 && b.getBoundingClientRect().height >= 64; }));
  await toucher(page, (r) => r.querySelector(".accueil .bas .pages"));
  await attendre(page, () => window.IgorToileB2.ouvert() === "pages");
  // La liste arrive par le réseau, après l'ouverture de l'écran : on l'attend avant de la lire.
  await attendre(page, () => /Recettes de saison/.test((document.querySelector("igor-toile").shadowRoot.querySelector(".ecran-b2") || {}).textContent || ""), 3000);
  check("« Pages » ouvre l'écran des Pages", /Recettes de saison/.test(await texte(page, ".ecran-b2")));
  const saisir = async (v) => { await page.evaluate((v) => { const c = document.querySelector("igor-toile").shadowRoot.querySelector(".ecran-b2 .saisie textarea"); c.value = v; c.dispatchEvent(new CustomEvent("valider")); }, v); await page.waitForTimeout(500); };
  await saisir("http://exemple.test/page");
  check("une adresse en http : c'est dit (plus de silence)", /https/.test(await texte(page, ".ecran-b2 .etat-b2.err")) && (await page.evaluate(() => window.IgorToileB2.ouvert())) === "pages");
  await saisir("exemple.test/page");
  await attendre(page, () => !document.querySelector("igor-toile").shadowRoot.querySelector(".ecran-b2"));
  check("un domaine sans « https:// » : ouvert en https, sur l'ordinateur du mur", appel(s, "POST", "/toile/pages/ouvrir").some((a) => a[2].url === "https://exemple.test/page"));
  check("plus de lecteur : aucun écran de lecture ni bouton « Lire »", !(await dansToile(page, (r) => !!r.querySelector(".lecture-b2, .non-lisible, .ouvrir-ordi"))));
  await capture(page, "rep-page-ordinateur.png");
  await accueil(page); await page.waitForTimeout(450);
  // Les Pages en panne.
  s.pagesStatut = 502;
  await toucher(page, (r) => r.querySelector(".accueil .bas .pages"));
  await page.waitForTimeout(700);
  check("les Pages en panne : le bandeau, pas une liste vide", /ne répond/.test(await texte(page, ".ecran-b2 .panne")));
  await accueil(page); await page.waitForTimeout(450);
  check("aucune erreur de la page (Pages)", !site.erreurs);
  await context.close();
}

// ========== 10. Maison › Réseau et home lab : une tuile par machine ==========
{
  const s = nouveauSite();
  const { page, site, context } = await ouvrirMur(browser, { routes: routes(s), meteo: METEO, maison: { ...MAISON, reseau: MACHINES }, agir: () => [200, { ok: true, message: "Fait." }] });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  await page.waitForTimeout(800);
  await toucher(page, (r) => [...r.querySelectorAll(".barre button")].find((b) => b.textContent.trim() === "Maison"));
  await page.waitForTimeout(500);
  await toucher(page, (r) => r.querySelector('.pieces .piece-tuile[data-piece="reseau"]'));
  await page.waitForTimeout(500);
  check("Réseau : la ligne de synthèse en tête", (await texte(page, ".pan.maison .synthese")) === "2 conteneurs en marche · 1 arrêté · 1 mise à jour");
  const tuiles = await dansToile(page, (r) => [...r.querySelectorAll(".pan.maison .machine")].map((t) => ({ n: t.querySelector(".n").textContent, r: t.querySelector(".r").textContent, c: t.className, h: t.getBoundingClientRect().height, w: t.getBoundingClientRect().width })));
  check("Réseau : UNE tuile par machine (4), pas une ligne par entité", tuiles.length === 4 && tuiles.map((t) => t.n).join("|") === "Portainer|Sauvegardes|Pare-feu|Médias" && !(await dansToile(page, (r) => !!r.querySelector(".pan.maison .liste > .app"))));
  check("Réseau : l'état résumé (en marche, arrêté, mise à jour disponible)", /En marche/.test(tuiles[0].r) && tuiles[1].r === "Arrêté" && /arret/.test(tuiles[1].c) && /Mise à jour disponible/.test(tuiles[2].r) && /maj/.test(tuiles[2].c));
  check("Réseau : des tuiles larges, 64 px au moins", tuiles.every((t) => t.h >= 64 && t.w > 400));
  await capture(page, "rep-reseau.png");
  await toucher(page, (r) => r.querySelector('.pan.maison .machine[data-machine="m1"]'));
  await page.waitForTimeout(300);
  const det = await texte(page, ".pan.maison .machines .detail");
  check("Réseau : le détail au toucher, des nombres lisibles (« 0,4 % », « 35 Mo »)", /Processeur/.test(det) && /0,4 %/.test(det) && /35 Mo/.test(det) && !/0\.42|35\.4/.test(det));
  check("Réseau : le détail est sous la rangée de sa tuile, sur toute la largeur", await dansToile(page, (r) => { const d = r.querySelector(".pan.maison .detail").getBoundingClientRect(), t = r.querySelector('.machine[data-machine="m1"]').getBoundingClientRect(), t3 = r.querySelector('.machine[data-machine="m3"]').getBoundingClientRect(); return d.top >= t.bottom - 1 && d.bottom <= t3.top + 1 && d.width > 800; }));
  await capture(page, "rep-reseau-detail.png");
  await toucher(page, (r) => r.querySelector('.pan.maison .machine[data-machine="m3"]'));
  await page.waitForTimeout(300);
  check("Réseau : une autre tuile touchée remplace le détail (un seul ouvert)", (await dansToile(page, (r) => r.querySelectorAll(".pan.maison .detail").length)) === 1 && /Redémarrer/.test(await texte(page, ".pan.maison .detail")));
  await toucher(page, (r) => r.querySelector('.pan.maison .machine[data-machine="m3"]'));
  await page.waitForTimeout(300);
  check("Réseau : retoucher la tuile referme le détail", (await dansToile(page, (r) => r.querySelectorAll(".pan.maison .detail").length)) === 0);
  await accueil(page); await page.waitForTimeout(450);
  check("aucune erreur de la page (Réseau)", !site.erreurs);
  await context.close();
}

await browser.close();
process.exit(bilan() ? 1 : 0);
