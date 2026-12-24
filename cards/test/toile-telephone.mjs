// Essai du téléphone sur le mur (0.90.6, la maison en kit mains-libres) sur la vraie page (1080 × 1920) : le bouton
// « Téléphone » apparaît dans la barre quand le site sert /telephone, la barre tient toujours sur la largeur ; sa page
// entière (croquis 193) porte le clavier, « Appeler », les contacts et les récents ; le clavier compose et « Appeler » envoie le numéro ; un contact
// et un appel récent appellent d'un toucher ; le bandeau d'appel montre la sonnerie (Décrocher, Refuser) puis
// l'appel en cours (durée, Raccrocher) ; dans la cloche, « Répondre » et « Marquer lu » partent avec l'id du message ;
// clé retirée (403), tout disparaît. Le site est simulé ; tout est inventé.
//   node cards/test/toile-telephone.mjs   (captures dans cards/test/sortie/)
import { mkdirSync } from "node:fs";
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, avancer, capture, SORTIE } from "./toile-banc.mjs";

mkdirSync(SORTIE, { recursive: true });
const { chromium } = playwright();
const browser = await chromium.launch();

const T0 = Date.UTC(2026, 11, 14, 18, 30, 0);
const MSG = "7d0e8c1a-1b2c-4d3e-8f90-123456789abc";
const s = {
  verrouille: false, gestes: [], lectures: 0,
  appel: { etat: "aucun" }, igor: { attend: false, muet: false },
};
function routes(p, m, corps, url) {
  if (s.verrouille && (p.startsWith("/telephone") || p.startsWith("/notifications"))) return [403, { error: "not allowed" }];
  if (p === "/telephone" && m === "GET") {
    s.lectures++;
    return [200, { telephone: { joignable: true, capacites: { appels: true, contacts: true, journal: true, messages: true }, appel: s.appel, igor: s.igor } }];
  }
  if (p === "/telephone/contacts" && m === "GET") {
    s.gestes.push(["contacts", new URL(url).searchParams.get("q")]);
    return [200, { ok: true, contacts: [{ nom: "Personne d'essai", numeros: [{ numero: "06 00 00 00 01", type: "mobile" }, { numero: "01 00 00 00 02", type: "maison" }] }] }];
  }
  if (p === "/telephone/journal" && m === "GET") {
    s.gestes.push(["journal"]);
    return [200, { ok: true, appels: [{ numero: "06 00 00 00 03", nom: "Autre essai", type: "manque", at: T0 - 3600000, duree_s: 0 }, { numero: "06 00 00 00 04", type: "sortant", at: T0 - 7200000, duree_s: 125 }, { numero: "06 00 00 00 03", nom: "Autre essai", type: "entrant", at: T0 - 90000000, duree_s: 30 }] }];
  }
  if (p.startsWith("/telephone/") && m === "POST") { s.gestes.push([p.slice("/telephone/".length), corps]); return [200, { ok: true }]; }
  if (p === "/notifications" && m === "GET") {
    return [200, { notifications: [], maison: "ok", telephone: { nonLus: 2, liste: [
      { id: MSG, app: "Messagerie", de: "Personne d'essai", texte: "On mange à 20 h ?", a: T0 - 60000, repondre: true },
      { id: "0f8fad5b-d9cb-469f-a165-70867728950e", app: "SMS", de: "Banque d'essai", texte: "Votre code", a: T0 - 120000, repondre: false },
    ] } }];
  }
  return undefined;
}

const { page, site, context } = await ouvrirMur(browser, { routes, son: { general: { volume: 40, muet: false, sortie: "enceintes" }, tele: { volume: null }, bluetooth: null }, horloge: T0 });
await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
await avancer(page, 6000);
const vu = await attendre(page, () => { const b = document.querySelector("igor-toile").shadowRoot.querySelector(".barre > .gauche > .telephone"); return b && !b.hidden; }, 4000);
check("le bouton « Téléphone » apparaît dans la barre", vu);
const barre = await dansToile(page, (r) => {
  const b = r.querySelector(".barre").getBoundingClientRect();
  const boutons = [...r.querySelectorAll(".barre button")].filter((x) => !x.hidden && x.offsetParent).map((x) => { const q = x.getBoundingClientRect(); return { g: q.left, d: q.right, h: q.height, w: q.width }; });
  return { g: b.left, d: b.right, boutons, label: r.querySelector(".barre > .gauche > .telephone").getAttribute("aria-label") };
});
check("aucun bouton de la barre ne dépasse ni ne se chevauche", barre.boutons.every((b) => b.g >= barre.g - 0.5 && b.d <= barre.d + 0.5) && barre.boutons.every((a, i) => barre.boutons.every((b, k) => i === k || a.d <= b.g + 0.5 || b.d <= a.g + 0.5)));
check("chaque bouton de la barre fait au moins 56 px", barre.boutons.every((b) => b.h >= 56 && b.w >= 56));
check("le bouton est nommé pour l'accessibilité", barre.label === "Téléphone");
const n0 = s.lectures;
await avancer(page, 4000);
check("l'état du téléphone est relu toutes les 2 s", s.lectures - n0 >= 2);
await capture(page, "telephone-barre.png");

// La page : Composer.
await toucher(page, (r) => r.querySelector(".barre > .gauche > .telephone"));
const pageTel = await dansToile(page, (r) => {
  const p = r.querySelector(".panneau-tel");
  if (!p || p.hidden) return null;
  const q = p.getBoundingClientRect(), b = r.querySelector(".barre").getBoundingClientRect();
  return { bas: q.bottom, haut: q.top, dessus: !!(r.elementFromPoint(b.left + 40, (b.top + b.bottom) / 2) || p).closest(".barre"), cartes: [...p.querySelectorAll(".ob-bas .ca")].map((x) => x.firstElementChild.textContent), joint: p.querySelector(".t-joint").textContent, touches: [...p.querySelectorAll(".t-clavier button")].map((x) => x.textContent), autres: [".plus", ".effacer", ".appeler"].every((c) => p.querySelector(c)), cibles: [...p.querySelectorAll("button")].map((x) => { const z = x.getBoundingClientRect(); return [z.width, z.height]; }) };
});
check("la page couvre tout, la barre par-dessus ; Contacts et Récents sur la même page", pageTel && pageTel.haut === 0 && pageTel.bas === 1920 && pageTel.dessus && pageTel.cartes.join(",") === "Contacts,Récents" && pageTel.joint === "joignable", JSON.stringify(pageTel));
check("le clavier : douze touches 0-9, * et #, puis « + », effacer, Appeler", pageTel && pageTel.touches.join("") === "123456789✱0#" && pageTel.autres, JSON.stringify(pageTel && pageTel.touches));
check("chaque bouton de la page fait au moins 64 px", pageTel && pageTel.cibles.every(([w, h]) => w >= 64 && h >= 64));
for (const t of ["0", "6", "1", "2", "9"]) await toucher(page, (r, a) => [...r.querySelectorAll(".panneau-tel .t-clavier button")].find((x) => x.textContent === a), t);
await toucher(page, (r) => r.querySelector(".panneau-tel .effacer"));
const num = await dansToile(page, (r) => r.querySelector(".panneau-tel .t-num").textContent);
check("le numéro composé s'affiche, « Effacer » ôte le dernier chiffre", num === "0612");
{ const v = await dansToile(page, (r) => { const c = getComputedStyle(r.querySelector(".panneau-tel")); return { flou: c.backdropFilter, fond: c.backgroundColor }; }); check("la page du téléphone est opaque, sans flou", /^rgb\(/.test(v.fond) && v.flou === "none", JSON.stringify(v)); }
await capture(page, "telephone-composer.png");
await toucher(page, (r) => r.querySelector(".panneau-tel .appeler"));
check("« Appeler » envoie le numéro composé", await attendre(page, () => true, 300) && JSON.stringify(s.gestes.at(-1)) === JSON.stringify(["appeler", { numero: "0612" }]));

// Contacts.
check("sans recherche, le contact que l'on a deux fois au journal (une seule ligne)", await dansToile(page, (r) => [...r.querySelectorAll(".t-contacts .t-ligne b")].map((x) => x.textContent).join() === "Autre essai"));
await dansToile(page, (r) => { const c = r.querySelector(".panneau-tel .t-cherche textarea"); c.value = "Pers"; c.dispatchEvent(new Event("valider")); return true; });
check("la recherche part avec les mots tapés", await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelectorAll(".t-contacts .t-ligne").length === 2, 2000) && JSON.stringify(s.gestes.at(-1)) === JSON.stringify(["contacts", "Pers"]));
await capture(page, "telephone-contacts.png");
await toucher(page, (r) => r.querySelector(".t-contacts .t-ligne .t-appeler"));
check("un toucher sur un numéro appelle", await attendre(page, () => true, 300) && JSON.stringify(s.gestes.at(-1)) === JSON.stringify(["appeler", { numero: "06 00 00 00 01" }]));

// Récents.
const rec = await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelectorAll(".t-recents .t-ligne").length === 3, 2000);
const recTx = await dansToile(page, (r) => [...r.querySelectorAll(".t-recents .t-ligne")].map((x) => x.textContent));
check("les récents : nom ou numéro, le type, la durée", rec && /Appel manqué.*Autre essai/.test(recTx[0]) && /Appel passé.*06 00 00 00 04.*2:05/.test(recTx[1]), JSON.stringify(recTx));
await capture(page, "telephone-recents.png");
await toucher(page, (r) => r.querySelector(".t-recents .t-ligne .t-appeler"));
check("« Rappeler » appelle le numéro du journal", await attendre(page, () => true, 300) && JSON.stringify(s.gestes.at(-1)) === JSON.stringify(["appeler", { numero: "06 00 00 00 03" }]));

// Le bandeau : la sonnerie.
s.appel = { etat: "sonne", nom: "Personne <b>d'essai</b>", numero: "06 00 00 00 01", depuis: T0 };
s.igor = { attend: true, muet: false };
await avancer(page, 2500);
const ban = await attendre(page, () => { const b = document.querySelector("igor-toile").shadowRoot.querySelector(".bandeau-appel"); return b && !b.hidden; }, 3000);
const banTx = await dansToile(page, (r) => { const b = r.querySelector(".bandeau-appel"); const q = b.getBoundingClientRect(); return { qui: b.querySelector(".b-qui").textContent, sous: b.querySelector(".b-sous").textContent, gras: !!b.querySelector(".b-qui b"), boutons: [...b.querySelectorAll("button")].filter((x) => !x.hidden).map((x) => x.textContent), haut: q.top, droite: q.right }; });
check("le téléphone sonne : le bandeau en haut, qui appelle, Décrocher et Refuser", ban && banTx.qui === "Appel de Personne <b>d'essai</b>" && !banTx.gras && banTx.boutons.join(",") === "Décrocher,Refuser" && banTx.haut < 200 && banTx.droite <= 1080);
check("le bandeau dit qu'Igor attend une réponse à la voix", /oui/.test(banTx.sous));
{ const v = await dansToile(page, (r) => { const c = getComputedStyle(r.querySelector(".bandeau-appel")); return { flou: c.backdropFilter, fond: c.background }; }); check("le bandeau d'appel aussi", /rgba\(24, 24, 24, 0\.(6|76)\)/.test(v.fond) && /blur\(18px\)/.test(v.flou), JSON.stringify(v)); }
check("l'appel reste devant la page du téléphone", await dansToile(page, (r) => { const q = r.querySelector(".bandeau-appel .decrocher").getBoundingClientRect(), e = r.elementFromPoint(q.left + 20, q.top + 20); return !r.querySelector(".panneau-tel").hidden && !!e && !!e.closest(".bandeau-appel"); }));
await capture(page, "telephone-sonne.png");
await toucher(page, (r) => r.querySelector(".bandeau-appel .decrocher"));
check("« Décrocher » envoie la réponse", await attendre(page, () => true, 300) && s.gestes.at(-1)[0] === "repondre");

// L'appel en cours : la durée avance, Raccrocher.
s.appel = { etat: "en_cours", nom: "Personne d'essai", depuis: Date.now() > T0 ? T0 : T0 };
s.igor = { attend: false, muet: true };
await avancer(page, 2500);
await avancer(page, 63000);
const cours = await dansToile(page, (r) => { const b = r.querySelector(".bandeau-appel"); return { cache: b.hidden, duree: b.querySelector(".b-duree").textContent, boutons: [...b.querySelectorAll("button")].filter((x) => !x.hidden).map((x) => x.textContent), sous: b.querySelector(".b-sous").textContent }; });
check("en cours : le nom, la durée qui avance, Raccrocher", !cours.cache && /^1:\d\d$/.test(cours.duree) && cours.boutons.join(",") === "Raccrocher" && /se tait/.test(cours.sous));
await capture(page, "telephone-en-cours.png");
await toucher(page, (r) => r.querySelector(".bandeau-appel .raccrocher"));
check("« Raccrocher » part", await attendre(page, () => true, 300) && s.gestes.at(-1)[0] === "raccrocher");
s.appel = { etat: "aucun" };
await avancer(page, 2500);
check("l'appel fini : plus de bandeau", await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".bandeau-appel").hidden, 2000));

// La cloche : Répondre et Marquer lu.
await avancer(page, 31000);
await toucher(page, (r) => r.querySelector(".barre .accueil"));
await toucher(page, (r) => r.querySelector(".barre .cloche"));
await attendre(page, () => document.querySelectorAll && document.querySelector("igor-toile").shadowRoot.querySelectorAll(".panneau-notifs .n-tel").length === 2, 2000);
const gestesCloche = await dansToile(page, (r) => [...r.querySelectorAll(".panneau-notifs .n-tel")].map((n) => [...n.querySelectorAll(".n-gestes button")].map((b) => b.textContent).join(",")));
check("les messages du téléphone : « Répondre » seulement quand c'est permis, « Marquer lu » partout", gestesCloche.join("|") === "Répondre,Marquer lu|Marquer lu");
await toucher(page, (r) => r.querySelector(".panneau-notifs .n-tel .repondre"));
await dansToile(page, (r) => { const c = r.querySelector(".panneau-notifs .n-rep textarea"); c.value = "Oui, à 20 h"; return true; });
await capture(page, "telephone-cloche-repondre.png");
const geo = await dansToile(page, (r) => {
  const k = r.querySelector("igor-clavier"); const kr = k && !k.hidden ? k.getBoundingClientRect() : null;
  const rect = (e) => { const q = e.getBoundingClientRect(); return { h: q.top, b: q.bottom, g: q.left, d: q.right }; };
  const rec = (a, b) => !(a.b <= b.h || b.b <= a.h || a.d <= b.g || b.d <= a.g);
  const cibles = [".n-rep .envoyer", ".n-tel .marquer-lu", ".n-rep textarea"].map((c) => r.querySelector(".panneau-notifs " + c)).filter(Boolean).map(rect);
  return { clavier: !!kr, masque: kr ? cibles.map((c) => rec(c, rect(k))) : [] };
});
console.log("GEO", JSON.stringify(geo));
check("le clavier du mur est ouvert et ne masque ni « Envoyer » ni « Marquer lu » ni le champ", geo.clavier && geo.masque.length === 3 && geo.masque.every((x) => !x));
await avancer(page, 6000);
check("le panneau ne se redessine pas pendant la saisie", await dansToile(page, (r) => !!r.querySelector(".panneau-notifs .n-rep textarea") && r.querySelector(".panneau-notifs .n-rep textarea").value === "Oui, à 20 h"));
await dansToile(page, (r) => { r.querySelector(".panneau-notifs .n-rep .envoyer").click(); return true; });
await new Promise((r) => setTimeout(r, 800));
check("« Envoyer » part avec l'id du message et le texte", await attendre(page, () => true, 300) && JSON.stringify(s.gestes.at(-1)) === JSON.stringify(["message/repondre", { id: MSG, texte: "Oui, à 20 h" }]));
check("« Réponse envoyée »", await attendre(page, () => /Réponse envoyée/.test(document.querySelector("igor-toile").shadowRoot.querySelector(".panneau-notifs").textContent), 2000));
await dansToile(page, (r) => { r.querySelector(".panneau-notifs .n-tel .marquer-lu").click(); return true; });
await new Promise((r) => setTimeout(r, 800));
check("« Marquer lu » part avec l'id", await attendre(page, () => true, 300) && JSON.stringify(s.gestes.at(-1)) === JSON.stringify(["message/lu", { id: MSG }]));
await toucher(page, (r) => r.querySelector(".barre .cloche"));

// Clé retirée.
s.appel = { etat: "sonne", nom: "Personne d'essai", depuis: T0 };
await avancer(page, 2500);
s.verrouille = true;
await avancer(page, 2500);
check("clé retirée (403) : plus de bouton, plus de bandeau", await attendre(page, () => { const r = document.querySelector("igor-toile").shadowRoot; return r.querySelector(".barre > .gauche > .telephone").hidden && r.querySelector(".bandeau-appel").hidden && r.querySelector(".panneau-tel").hidden; }, 3000));
check("aucune erreur de la page", !site.erreurs);
check("aucune adresse refusée par la porte Nginx du mur", !site.refusNginx.length);
await context.close();
await browser.close();
process.exit(bilan() ? 1 : 0);
