// Essai des quatre formes partagées du mur autonome : schéma, mosaïque, chronologie, fiche.
// La vraie page du mur et le vrai paquet de cartes (1080 × 1920) ; les pièces sont posées une à une dans la page
// (comme le fait la toile), avec un contexte simulé ; le site est simulé (noms génériques).
//   node cards/test/toile-formes.mjs     (captures formes-*.png dans cards/test/sortie/)
import { mkdirSync } from "node:fs";
import { playwright, check, bilan, ouvrirMur, attendre, avancer, SORTIE } from "./toile-banc.mjs";
import path from "node:path";

mkdirSync(SORTIE, { recursive: true });
const { chromium } = playwright();
const browser = await chromium.launch();

const J = (c) => c.repeat(22);
const FICHE_LIGNES = Array.from({ length: 12 }, (_, i) => ({ libelle: "Mesure " + (i + 1), valeur: (i * 7 + 3) + " unités" }));
const ficheDe = (jeton, extra = {}) => ({
  id: "pFiche00001", type: "fiche", sorte: "native", titre: "Machine A", ref: { jeton },
  donnees: { titre: "Machine A", etat: "Allumé", lignes: FICHE_LIGNES, boutons: [{ libelle: "Redémarrer", jeton: J("r") }, { libelle: "Arrêter", jeton: J("s"), lourd: true }] },
  vit_jusqua: Date.now() + 120000, ...extra,
});
const SCHEMA = {
  id: "pSchema0001", type: "schema", sorte: "native", titre: "Réseau", ref: { source: "homelab.schema" },
  donnees: {
    groupes: [{ id: "v10", nom: "Maison" }, { id: "v20", nom: "Invités" }, { id: "v30", nom: "Serveurs" }, { id: "nc", nom: "Non classé" }],
    boites: [
      { id: "m1", nom: "Passerelle", groupe: "v10", etat: "allume" }, { id: "m2", nom: "Borne salon", groupe: "v10", etat: "allume" },
      { id: "m3", nom: "Télé", groupe: "v20", etat: "eteint" }, { id: "m4", nom: "Hyperviseur", groupe: "v30", etat: "allume" },
      { id: "m5", nom: "Sauvegarde", groupe: "v30", etat: "muet" }],
    liens: [["m1", "m2"], ["m1", "m4"], ["m3", "m1"], ["m4", "m5"], ["m1", "inconnu"]],
  },
};
const TUILES = Array.from({ length: 40 }, (_, i) => ({
  id: "t" + i, nom: i % 7 === 0 ? "MachineAuNomVraimentTresLongSansEspaceNiTiret" + i : "Machine " + (i + 1),
  etat: ["allume", "eteint", "muet"][i % 3], ...(i % 2 ? { mesure: { libelle: "Processeur", valeur: (i % 10) / 10 } } : {}), ...(i % 4 !== 3 ? { jeton: J(String.fromCharCode(97 + (i % 26))) } : {}),
}));
const MOSAIQUE = { id: "pMosaique01", type: "mosaique", sorte: "native", titre: "Home lab", ref: { source: "homelab.machines" }, donnees: { tuiles: TUILES } };
const T0 = Date.UTC(2026, 11, 13, 9, 0);
const CHRONO = { id: "pChrono0001", type: "chronologie", sorte: "native", titre: "Agenda", ref: { source: "agenda" }, donnees: { evenements: [
  { a: T0 + 3600000, titre: "Point d'équipe", detail: "Salle bleue" }, { a: T0 + 5 * 3600000, titre: "Garage" }, { a: T0 + 26 * 3600000, titre: "Dentiste", detail: "Cabinet du centre" }] } };

let fichesLues = [];
const ordre = [];
const routes = (p, m) => {
  if (p === "/toile/fiche" && m === "GET") { fichesLues.push(Date.now()); ordre.push("lire"); return [200, { piece: ficheDe(J("f"), { donnees: { titre: "Machine A", etat: "Éteint", lignes: FICHE_LIGNES.slice(0, 3), boutons: [{ libelle: "Redémarrer", jeton: J("n") }, { libelle: "Arrêter", jeton: J("s"), lourd: true }] } }) }]; }
  return undefined;
};
// Un agir simulé : une action lourde (jeton « s ») demande d'abord confirmation.
const AGIR = (b) => (ordre.push("agir"), b.jeton === J("s") && !b.confirme ? [200, { ok: false, confirmer: "Arrêter la machine A ?", nonce: "n".repeat(8) }] : [200, { ok: true, message: "Fait." }]);

const { page, site } = await ouvrirMur(browser, { horloge: new Date(T0), agir: AGIR, routes });
await attendre(page, () => !!window.IgorPieces && !!customElements.get("igor-toile"));

// Pose une pièce dans un cadre de 1000 px (le zoom de l'écran du mur), contexte simulé.
await page.evaluate(() => {
  window.__tuiles = [];
  const c = document.createElement("div");
  c.id = "banc"; c.style.cssText = "position:fixed;left:0;top:0;width:1080px;height:1900px;overflow:auto;background:#131211;z-index:99999;--igor-zoom:2;padding:0 40px;box-sizing:border-box;";
  document.body.appendChild(c);
  window.__poser = (piece) => {
    c.replaceChildren();
    const ctx = { agir: "/site/app/mur/api/pieces/agir", ouvrirFiche: (j) => window.__tuiles.push(j), etats() {} };
    const n = window.IgorPieces.fabriquer(piece, null, ctx);
    c.appendChild(n);
    return n.localName;
  };
});
const poser = (piece) => page.evaluate((p) => window.__poser(p), piece);
const dans = (fn, arg) => page.evaluate(([f, a]) => { const h = document.querySelector("#banc > *"); return new Function("h", "s", "a", "return (" + f + ")(h, h.shadowRoot, a)")(h, h.shadowRoot, a); }, [fn.toString(), arg]);
const capturer = (nom) => page.screenshot({ path: path.join(SORTIE, nom) });

check("les quatre types sont annoncés dans l'en-tête X-Igor-Pieces", await page.evaluate(() => ["schema", "mosaique", "chronologie", "fiche"].every((t) => window.IgorPieces.types().includes(t))));

// ----- le schéma -----
check("schéma : un élément propre (pas « Cette pièce n'existe pas encore »)", (await poser(SCHEMA)) === "igor-piece-schema");
check("schéma de 3 VLAN : 3 colonnes (« Non classé » sans boîte n'apparaît pas)", (await dans((h, s) => s.querySelectorAll("[data-groupe]").length)) === 3);
check("schéma : les boîtes sont dessinées (5) et les liens connus seulement (4)", (await dans((h, s) => s.querySelectorAll("rect.boite").length)) === 5 && (await dans((h, s) => s.querySelectorAll("path.lien").length)) === 4);
check("schéma : une boîte de plus hors de tout groupe fait apparaître « Non classé »", await (async () => {
  await poser({ ...SCHEMA, donnees: { ...SCHEMA.donnees, boites: [...SCHEMA.donnees.boites, { id: "m9", nom: "Inconnue", groupe: "nc", etat: "inconnu" }] } });
  const n = await dans((h, s) => [...s.querySelectorAll("[data-groupe]")].map((g) => g.dataset.groupe).join(","));
  return n.split(",").length === 4 && n.includes("nc");
})());
await poser(SCHEMA);
check("schéma : sans boîte, une phrase et non une carte vide", await (async () => {
  await poser({ ...SCHEMA, donnees: { groupes: [], boites: [], liens: [] } });
  return /Rien à montrer/.test(await dans((h, s) => s.textContent)) && (await dans((h, s) => s.querySelectorAll("svg").length)) === 0;
})());
await poser(SCHEMA);
const largeur = () => dans((h, s) => Math.round(s.querySelector("svg").getBoundingClientRect().width));
const pincer = (ecart0, ecart1) => page.evaluate(([a, b]) => {
  const cible = document.querySelector("#banc > *").shadowRoot.querySelector(".zone");
  const pe = (type, id, x) => cible.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: "touch", clientX: x, clientY: 600, bubbles: true, cancelable: true, composed: true }));
  pe("pointerdown", 1, 500 - a / 2); pe("pointerdown", 2, 500 + a / 2);
  for (let i = 1; i <= 5; i++) { const e = a + (b - a) * i / 5; pe("pointermove", 1, 500 - e / 2); pe("pointermove", 2, 500 + e / 2); }
  pe("pointerup", 1, 0); pe("pointerup", 2, 0);
}, [ecart0, ecart1]);
const l1 = await largeur();
await pincer(200, 400);
const l2 = await largeur();
check("schéma : un pincement à deux doigts zoome (2 fois)", Math.abs(l2 / l1 - 2) < 0.15);
await pincer(100, 900);
const l3 = await largeur();
check("schéma : le zoom s'arrête à 3 fois", Math.abs(l3 / l1 - 3) < 0.15);
await pincer(900, 100);
await pincer(900, 100);
check("schéma : et ne descend pas sous 1 fois", Math.abs((await largeur()) / l1 - 1) < 0.05);
await capturer("formes-schema.png");

// ----- la mosaïque -----
check("mosaïque : un élément propre", (await poser(MOSAIQUE)) === "igor-piece-mosaique");
check("mosaïque de 40 tuiles : 40 tuiles", (await dans((h, s) => s.querySelectorAll(".tuile").length)) === 40);
check("mosaïque de 40 tuiles : aucun débordement horizontal à 1080 px", await dans((h, s) => {
  const c = document.querySelector("#banc"), max = c.getBoundingClientRect().right;
  return c.scrollWidth <= c.clientWidth && h.scrollWidth <= h.clientWidth + 1 && [...s.querySelectorAll(".tuile")].every((t) => t.getBoundingClientRect().right <= max + 0.5);
}));
check("mosaïque : couleurs d'état distinctes (allumé, éteint, muet)", await dans((h, s) => {
  const c = (etat) => getComputedStyle(s.querySelector(`.tuile[data-etat=${etat}] .pastille`)).backgroundColor;
  return new Set([c("allume"), c("eteint"), c("muet")]).size === 3;
}));
check("mosaïque : la mesure est une barre fine, à la bonne longueur", await dans((h, s) => {
  const t = s.querySelector(".tuile .mesure"), barre = t.querySelector("i");
  return !!barre && barre.getBoundingClientRect().height <= 12 && Math.abs(barre.getBoundingClientRect().width / barre.parentElement.getBoundingClientRect().width - 0.1) < 0.02;
}));
check("mosaïque : chaque tuile fait 56 px au moins", await dans((h, s) => [...s.querySelectorAll(".tuile")].every((t) => t.getBoundingClientRect().height >= 56 && t.getBoundingClientRect().width >= 56)));
await page.evaluate(() => { window.__tuiles.length = 0; });
await page.evaluate(() => document.querySelector("#banc > *").shadowRoot.querySelector("button.tuile").click());
check("mosaïque : une tuile touchée appelle ctx.ouvrirFiche(jeton)", await page.evaluate(() => window.__tuiles.length === 1 && /^[A-Za-z0-9_-]{22}$/.test(window.__tuiles[0])));
check("mosaïque : une tuile sans jeton n'est pas un bouton", await dans((h, s) => { const n = s.querySelector(".tuile:not(button)"); return !!n; }));
await capturer("formes-mosaique.png");

// ----- la chronologie -----
check("chronologie : un élément propre", (await poser(CHRONO)) === "igor-piece-chronologie");
check("chronologie : 3 événements, dans l'ordre du temps, avec leur détail", await dans((h, s) => {
  const l = [...s.querySelectorAll(".ev")];
  return l.length === 3 && /Point d'équipe/.test(l[0].textContent) && /Salle bleue/.test(l[0].textContent) && /Dentiste/.test(l[2].textContent);
}));
check("chronologie : les jours sont dits (aujourd'hui, demain)", await dans((h, s) => /aujourd'hui/i.test(s.textContent) && /demain/i.test(s.textContent)));
await capturer("formes-chronologie.png");

// ----- la fiche -----
check("fiche : un élément propre", (await poser(ficheDe(J("f")))) === "igor-piece-fiche");
check("fiche de 12 lignes : 12 lignes", (await dans((h, s) => s.querySelectorAll(".ligne").length)) === 12);
check("fiche : le titre et l'état", await dans((h, s) => /Machine A/.test(s.textContent) && /Allumé/.test(s.querySelector(".etat").textContent)));
check("fiche : au plus 3 boutons (4 reçus, 3 gardés)", await (async () => {
  await poser(ficheDe(J("f"), { donnees: { titre: "X", lignes: [], boutons: ["a", "b", "c", "d"].map((c) => ({ libelle: "Bouton " + c, jeton: J(c) })) } }));
  return (await dans((h, s) => s.querySelectorAll("button.action").length)) === 3;
})());
await poser(ficheDe(J("f")));
await capturer("formes-fiche.png");
site.agirs.length = 0;
await page.evaluate(() => [...document.querySelector("#banc > *").shadowRoot.querySelectorAll("button.action")].find((b) => b.textContent === "Redémarrer").click());
await page.waitForTimeout(300);
check("fiche : un bouton léger part tout de suite (un seul POST, jeton opaque, sans confirmation)", site.agirs.length === 1 && site.agirs[0][0].jeton === J("r") && !site.agirs[0][0].confirme && site.agirs[0][1] === "1");
site.agirs.length = 0;
await page.evaluate(() => [...document.querySelector("#banc > *").shadowRoot.querySelectorAll("button.action")].find((b) => b.textContent === "Arrêter").click());
await page.waitForTimeout(300);
check("fiche : un bouton lourd demande un second toucher (rien n'est fait au premier)", site.agirs.length === 1 && !site.agirs[0][0].confirme && await dans((h, s) => !!s.querySelector(".p-confirmer") && /Arrêter la machine A \?/.test(s.querySelector(".p-confirmer").textContent)));
await capturer("formes-fiche-confirmer.png");
await page.evaluate(() => document.querySelector("#banc > *").shadowRoot.querySelector(".p-confirmer button.oui").click());
await page.waitForTimeout(300);
check("fiche : le second toucher rejoue le même jeton avec confirme et le nonce", site.agirs.length === 2 && site.agirs[1][0].jeton === J("s") && site.agirs[1][0].confirme === true && site.agirs[1][0].nonce === "n".repeat(8));
check("fiche : une action réussie relit la fiche (état à jour)", await attendre(page, () => /Éteint/.test(document.querySelector("#banc > *").shadowRoot.querySelector(".etat").textContent)));

// Un jeton de plus de 2 minutes : la fiche est relue avant d'agir, avec le jeton frais.
await poser(ficheDe(J("f")));
await avancer(page, 130000, 10000);
ordre.length = 0; fichesLues = []; site.agirs.length = 0;
await page.evaluate(() => [...document.querySelector("#banc > *").shadowRoot.querySelectorAll("button.action")].find((b) => b.textContent === "Redémarrer").click());
await page.waitForTimeout(500);
check("fiche : un jeton de plus de 2 min : la fiche est relue avant d'agir", ordre[0] === "lire" && ordre[1] === "agir");
check("fiche : l'action part ensuite avec le jeton frais, pas le périmé", site.agirs.length === 1 && site.agirs[0][0].jeton === J("n"));
await poser(ficheDe(J("f")));
ordre.length = 0; site.agirs.length = 0;
await page.evaluate(() => [...document.querySelector("#banc > *").shadowRoot.querySelectorAll("button.action")].find((b) => b.textContent === "Redémarrer").click());
await page.waitForTimeout(400);
check("fiche : un jeton récent n'est pas relu avant d'agir", site.agirs.length === 1 && site.agirs[0][0].jeton === J("r") && ordre[0] === "agir");

// ----- aucun bouton sans texte, aucune erreur -----
const vides = [];
for (const p of [SCHEMA, MOSAIQUE, CHRONO, ficheDe(J("f"))]) {
  await poser(p);
  vides.push(await dans((h, s) => [...s.querySelectorAll("button")].filter((b) => !b.textContent.trim() && !b.getAttribute("aria-label")).length));
}
check("aucun bouton n'a un texte vide (ni libellé accessible)", vides.every((n) => n === 0));
check("aucune erreur de la page", !site.erreurs);

await browser.close();
process.exit(bilan() ? 1 : 0);
