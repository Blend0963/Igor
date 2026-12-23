// Essai de la matière du mur (croquis 175, « verre et relief ») : les variables de la toile, les pièces communes
// (`.m-*`, MATIERE), leur injection dans une racine d'ombre, et les règles de performance du kiosque (aucun
// `backdrop-filter` dans les pièces communes, pas d'ombre animée). Le site est simulé.
//   node cards/test/toile-matiere.mjs     (capture matiere-pieces.png dans cards/test/sortie/, ou dans $CAPTURES)
import path from "node:path";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { playwright, check, bilan, ouvrirMur, dansToile, attendre, SORTIE } from "./toile-banc.mjs";

const { chromium } = playwright();
const browser = await chromium.launch();
const DOSSIER = process.env.CAPTURES || SORTIE;
const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src");
const lire = (f) => readFileSync(path.join(SRC, f), "utf8");

// ----- sans navigateur : les sources -----
const matiere = lire("wall/toile/toile-matiere.js"), style = lire("wall/toile/toile-style.js"), pieces = lire("shared/pieces/pieces-style.js");
// Les commentaires parlent du flou : on ne lit que le code.
const code = (s) => s.split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
check("un seul flou derrière, `MATIERE.flou` : pour la barre et la zone d'Igor (toile-verre.mjs), aucune autre pièce", (code(matiere).match(/backdrop-filter/g) || []).length === 1 && /m\.flou = "backdrop-filter/.test(code(matiere)) && !/backdrop-filter/.test(code(style)) && !/backdrop-filter/.test(code(pieces)));
check("les pièces communes n'animent que transform", (code(matiere).match(/transition: [a-z-]+/g) || []).every((t) => t === "transition: transform" || t === "transition: none") && !/@keyframes/.test(code(matiere)));
const toutes = ["wall/toile", "shared/pieces"].flatMap((d) => ["toile-style.js", "igor-toile.js", "pieces-style.js", "igor-composition.js", "piece-graphique-valeurs.js", "pieces-b2.js", "piece-formulaire.js", "piece-recette.js"].map((f) => { try { return lire(d + "/" + f); } catch (e) { return ""; } })).join("\n");
check("aucun trait clair en haut : pas d'ombre « inset 0 1px » (reflet) dans la matière", !/inset 0 1px/.test(code(matiere)) && !/inset 0 1px/.test(code(style)) && !/reflet/.test(code(style)));
check("le fondu commun ne peint aucune couleur unie (masque, ou bande du vrai fond)", !/transparent, var\(--t-bg\)/.test(code(matiere) + code(style)) && /function toileFondu/.test(matiere) && /TOILE_FONDU_BANDE/.test(matiere));
check("une seule sarcelle : plus de #4cc4b4 ni de --t-turq", !/4cc4b4/i.test(toutes) && !/--t-turq/.test(toutes));

// Les feuilles d'une pièce partagée, calculées depuis les sources (elles ne sont pas visibles hors du paquet).
const BANC = new Function(matiere + "\n" + pieces + "\nreturn { vars: PIECES_VARS, css: PIECES_MATIERE_CSS, noms: Object.keys(MATIERE) };")();
check("MATIERE donne les pièces attendues", ["carte", "panneau", "tuile", "verre", "rond", "pilule", "principal", "danger", "creux", "champ", "piste", "segment", "feuille", "lisere", "choisi", "segmentChoisi", "flottant", "intertitre", "debord"].every((n) => BANC.noms.includes(n)));
check("MATIERE donne les pièces ajoutées par le lot 3", ["flottantDense", "flottantCouleur", "compteur", "panne", "titre", "vide", "debordCotes"].every((n) => BANC.noms.includes(n)));
check("le bandeau de panne commun prend sa matière dans le socle (plus de fond dans toile-style.js)", /\.m-panne, \.panne \{/.test(matiere) && !/\.panne \{[^}]*background/.test(style));

// ----- dans la toile -----
const { page } = await ouvrirMur(browser, {});
await attendre(page, () => !!document.querySelector("igor-toile") && !!document.querySelector("igor-toile").shadowRoot.querySelector("style"));
await page.waitForTimeout(600);

const vars = await page.evaluate(() => {
  const cs = getComputedStyle(document.querySelector("igor-toile"));
  const o = {};
  for (const n of ["matiere", "bg", "card", "card2", "line", "teal", "bosse", "creux", "relief", "relief-doux", "gorge", "gorge-fine", "verre", "ombre-verre", "c-ventilateur", "c-sarcelle", "c-lumiere", "or", "rouge-plein", "feuille", "r-carte", "r-tuile", "r-feuille", "fond"]) o[n] = cs.getPropertyValue("--t-" + n).trim();
  return o;
});
const sans = (s) => s.replace(/\s+/g, "");
check("la matière : #202020 (gris B), la bosse à 145°, le creux", vars.matiere === "#202020" && sans(vars.bosse) === "linear-gradient(145deg,#343434,#292929)" && vars.creux === "#171717");
// Le gris B (croquis 182) : la matière ne tire jamais sur le bleu, ni ici, ni dans les pages du site montrées par le mur.
{
  const teintes = (css) => [...css.matchAll(/#([0-9a-f]{6})\b|rgba?\((\d+), ?(\d+), ?(\d+)/gi)].map((m) => m[1] ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : [2, 3, 4].map((i) => Number(m[i])));
  const bleute = ([r, v, b]) => Math.max(r, v, b) < 120 && b > r + 1 && b >= v;
  const NOMS = ["matiere", "bg", "card", "card2", "bosse", "creux", "barre", "feuille", "fond"];
  const site = readFileSync(path.join(SRC, "../../server/src/home-mind-server/public/site/mur-onglets.css"), "utf8"), page0 = readFileSync(path.join(SRC, "../../server/src/home-mind-server/public/site/mur-toile.html"), "utf8");
  const valeur = (css, n, p) => (css.match(new RegExp("--" + p + n + ": ([^;]+);")) || [])[1] || "";
  check("aucun gris bleuté dans la matière du mur", bleute([34, 38, 45]) && NOMS.every((n) => { const v = valeur(style, n, "t-"); return v && !teintes(v).some(bleute); }));
  check("aucun gris bleuté dans la matière des pages du site sur le mur, ni dans le fond de la page", ["fond", "carte", "carte2", "m-bosse", "m-creux", "m-flottant"].every((n) => { const v = valeur(site, n, ""); return v && !teintes(v).some(bleute); })
    && !teintes(page0.match(/theme-color[^>]*>/)[0] + page0.match(/html, body \{[^}]*\}/)[0]).some(bleute));
  const lum = (c) => c.map((x) => x / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((t, x, i) => t + x * [0.2126, 0.7152, 0.0722][i], 0);
  const contraste = (a, b) => (lum(a) + 0.05) / (lum(b) + 0.05), hex = (h) => teintes(h)[0];
  check("les textes secondaires se lisent sur la face la plus claire (4,5:1 au moins)", contraste(hex(valeur(style, "dim", "t-")), hex(vars.card2)) >= 4.5 && contraste(hex(valeur(site, "pale", "")), hex(vars.card2)) >= 4.5);
}
check("le relief : deux ombres, sombre et claire, à l'échelle du mur", sans(vars.relief) === "12px12px28pxrgba(0,0,0,.52),-10px-10px24pxrgba(255,255,255,.055)" && sans(vars["relief-doux"]) === "8px8px18pxrgba(0,0,0,.52),-6px-6px16pxrgba(255,255,255,.055)");
check("le creux : deux ombres vers l'intérieur", sans(vars.gorge) === "inset8px8px18pxrgba(0,0,0,.52),inset-6px-6px14pxrgba(255,255,255,.055)" && /^inset/.test(vars["gorge-fine"]));
check("le verre : voile à 160°, ombre portée, sans reflet clair", sans(vars.verre) === "linear-gradient(160deg,rgba(255,255,255,.15),rgba(255,255,255,.04))" && sans(vars["ombre-verre"]) === "016px30px-14pxrgba(0,0,0,.7)");
check("le ventilateur allumé est sarcelle (#4fc8bd), la lumière ambre", sans(vars["c-ventilateur"]) === "79,200,189" && vars.teal === "#4fc8bd" && sans(vars["c-lumiere"]) === "226,169,74");
check("les rayons : carte 36, tuile 30, feuille 44", vars["r-carte"] === "36px" && vars["r-tuile"] === "30px" && vars["r-feuille"] === "44px");
// Croquis 177 : plus de halo fixe dans le fond ; les lueurs sont des calques à part (toile-lueurs.js, essai toile-lueurs.mjs).
check("le fond : la matière unie, sans halo fixe", !/radial-gradient/.test(vars.fond));
check("le fond de la toile est la matière unie", await page.evaluate(() => { const cs = getComputedStyle(document.querySelector("igor-toile")); return cs.backgroundImage === "none" && cs.backgroundColor === "rgb(32, 32, 32)"; }));

// Un écran moins haut que la toile, posé depuis le coin haut gauche avec `--t-fond`, peint le même fond qu'elle ;
// la bande du fondu (TOILE_FONDU_BANDE), où qu'elle soit, aussi : aucune arête.
{
  const { PNG } = await import("/opt/node-tools/node_modules/playwright-core/lib/utilsBundle.js").catch(() => ({}));
  if (!PNG) check("le fond sans arête (lecture des images indisponible ici)", false);
  else {
    const photo = async () => PNG.sync.read(await page.screenshot());
    const ecart = (a, b) => { let m = 0; for (let i = 0; i < a.data.length; i++) m = Math.max(m, Math.abs(a.data[i] - b.data[i])); return m; };
    await dansToile(page, (r) => { for (const x of r.children) if (x.tagName !== "STYLE") x.style.visibility = "hidden"; });
    const nu = await photo();
    await dansToile(page, (r) => { const d = document.createElement("div"); d.id = "sonde"; d.style.cssText = "position:absolute;left:0;right:0;top:0;height:1300px;z-index:9999;background:var(--t-fond)"; r.appendChild(d); });
    const ecran = await photo();
    check("un écran moins haut que la toile peint le même fond qu'elle (aucune arête)", ecart(nu, ecran) <= 1);
    await dansToile(page, (r) => { const d = r.getElementById("sonde"); d.style.cssText = "position:absolute;left:40px;right:40px;top:900px;height:48px;z-index:9999;background:var(--t-fond);background-attachment:fixed"; });
    const bande = await photo();
    check("la bande du fondu, calée sur l'écran, ne se voit pas sur le fond", ecart(nu, bande) <= 1);
    await dansToile(page, (r) => { r.getElementById("sonde").remove(); for (const x of r.children) x.style.visibility = ""; });
  }
}

// Une planche des pièces communes, posée par-dessus la toile (dans sa racine : les classes `.m-*` y sont déjà).
await dansToile(page, (r) => {
  const p = document.createElement("div");
  p.id = "planche";
  p.style.cssText = "position:absolute;inset:0;z-index:9999;background:var(--t-fond);padding:48px;display:flex;flex-direction:column;gap:28px;font-size:26px;overflow:hidden";
  const h = (html) => { const d = document.createElement("div"); d.innerHTML = html; p.appendChild(d); return d; };
  h('<div class="m-flottant" id="flottant" style="position:absolute;left:24px;right:24px;top:150px;z-index:2;border-radius:44px;padding:26px 34px"><b>Verre flottant</b> : un bandeau posé par-dessus un contenu, lisible sans flou</div>');
  h('<div class="m-etiquette">Carte en relief</div>');
  h('<div class="m-carte" id="carte"><div class="m-etiquette">Météo à la maison</div><div class="m-num" style="font-size:132px;line-height:.9">7°</div><div class="m-filet" style="margin-top:18px;padding-top:14px;color:var(--t-dim)">un filet, puis le détail en gris</div></div>');
  p.insertAdjacentHTML("beforeend", '<div class="m-intertitre" id="inter1">Intertitre · tuiles : éteinte, allumées (ambre, sarcelle, violet, couleur vraie)</div>');
  h('<div style="display:grid;grid-template-columns:repeat(5,1fr);gap:16px">'
    + '<button class="m-tuile" id="eteinte"><b>Lampe</b><br><span style="color:var(--t-dim)">éteinte</span></button>'
    + '<button class="m-tuile m-verre" id="ambre"><b>Plafonnier</b><br><span class="m-teinte">62 %</span></button>'
    + '<button class="m-tuile m-verre" id="vent" style="--c:var(--t-c-ventilateur)"><b>Ventilateur</b><br><span class="m-teinte">vitesse 50 %</span></button>'
    + '<button class="m-tuile m-verre" style="--c:var(--t-c-media)"><b>Enceinte</b><br><span class="m-teinte">en lecture</span></button>'
    + '<button class="m-tuile m-verre" style="--c:120,160,255"><b>Bandeau</b><br><span class="m-teinte">78 % · bleu</span></button></div>');
  h('<div class="m-etiquette">Boutons : rond, pilule, principal, à risque, Igor, contour rouge, actif, bloc</div>');
  h('<div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap">'
    + '<button class="m-rond" id="rond">+</button><button class="m-pilule" id="pilule">Modifier</button><button class="m-pilule m-principal" id="principal">Éteindre</button>'
    + '<button class="m-pilule m-danger" id="danger">Déverrouiller</button><button class="m-pilule m-igor">Demander à Igor</button><button class="m-rond m-contour-rouge">⏻</button>'
    + '<button class="m-pilule m-actif">Actif</button><button class="m-bloc">Tout ouvrir</button></div>');
  h('<div class="m-etiquette">Creux : champ, piste (neutre et en couleur), jauge, segment, interrupteur</div>');
  h('<input class="m-champ" id="champ" placeholder="Chercher un lieu" style="width:100%">');
  h('<div class="m-piste" id="piste" style="--p:62%"><i class="m-plein"></i></div>');
  h('<div class="m-piste" style="--p:40%;--c:var(--t-c-ambre)"><i class="m-plein m-couleur"></i></div>');
  h('<div class="m-jauge" style="border-radius:3px"></div>');
  h('<div style="display:flex;gap:24px;align-items:center"><div class="m-segment" id="segment"><button class="m-choisi" id="segchoisi">Lumières</button><button>Télé et son</button></div>'
    + '<button class="m-inter" id="inter"></button><button class="m-inter m-on" id="interon"></button></div>');
  h('<div class="m-etiquette">Puces et « choisi »</div>');
  h('<div style="display:flex;gap:12px"><button class="m-puce m-choisi" id="choisi">Salon</button><button class="m-puce" id="puce">Cuisine</button><button class="m-puce">Chambre</button></div>');
  h('<div class="m-etiquette">Feuille du bas</div>');
  h('<div style="position:relative;height:300px;margin:0 -48px -48px" class="m-voile"><div class="m-feuille" id="feuille" style="position:absolute;left:0;right:0;bottom:0;height:240px;padding:14px 40px"><i class="m-poignee"></i><div style="font:300 52px Barlow;margin-top:22px">Plafonnier</div><div style="color:var(--t-dim)">Salon · allumé</div></div></div>');
  r.appendChild(p);
});
await page.waitForTimeout(300);
const st = (id, props) => dansToile(page, (r, [i, pr]) => { const cs = getComputedStyle(r.getElementById(i)); const o = {}; for (const k of pr) o[k] = cs[k]; return o; }, [id, props]);
const P = ["backgroundImage", "backgroundColor", "boxShadow", "borderTopColor", "borderTopLeftRadius", "color", "backdropFilter", "height", "minHeight"];
const carte = await st("carte", P), eteinte = await st("eteinte", P), ambre = await st("ambre", P), vent = await st("vent", P);
check("carte : une bosse à 145°, deux ombres (sombre et claire), rayon 36", /linear-gradient\(145deg/.test(carte.backgroundImage) && /rgba\(0, 0, 0, 0\.52\) 12px 12px 28px/.test(carte.boxShadow) && /rgba\(255, 255, 255, 0\.055\) -10px -10px 24px/.test(carte.boxShadow) && carte.borderTopLeftRadius === "36px");
check("tuile éteinte : la même bosse, rayon 30", /linear-gradient\(145deg/.test(eteinte.backgroundImage) && eteinte.borderTopLeftRadius === "30px" && /12px 12px 28px/.test(eteinte.boxShadow));
check("tuile allumée : halo, voile et matière ; liseré, ombre et lueur ambre par défaut", /radial-gradient\(140% 120% at 0% 0%, rgba\(226, 169, 74, 0\.3\)/.test(ambre.backgroundImage) && /linear-gradient\(160deg/.test(ambre.backgroundImage) && ambre.backgroundColor === "rgb(32, 32, 32)" && ambre.borderTopColor === "rgba(226, 169, 74, 0.42)" && /rgba\(226, 169, 74, 0\.55\) 0px 0px 26px -8px/.test(ambre.boxShadow));
check("tuile allumée du ventilateur : sarcelle (79, 200, 189)", /rgba\(79, 200, 189, 0\.3\)/.test(vent.backgroundImage) && vent.borderTopColor === "rgba(79, 200, 189, 0.42)" && /rgba\(79, 200, 189, 0\.55\)/.test(vent.boxShadow));
check("le verre est dessiné : aucun flou derrière", [carte, eteinte, ambre, vent].every((x) => x.backdropFilter === "none"));
check("aucun trait clair en haut d'une tuile allumée : pas d'ombre vers l'intérieur", !/inset/.test(ambre.boxShadow) && !/inset/.test(vent.boxShadow) && !/inset/.test(eteinte.boxShadow) && !/inset/.test(carte.boxShadow));
const flottant = await st("flottant", P);
// Le fond du verre flottant : presque opaque (0,96), il se lit sans flou.
check("verre flottant : dense (fond à 96 %), liseré, ombre portée, sans flou", flottant.backgroundColor === "rgba(32, 32, 32, 0.96)" && /linear-gradient\(160deg/.test(flottant.backgroundImage) && flottant.backdropFilter === "none" && flottant.borderTopColor === "rgba(255, 255, 255, 0.075)" && /0px 16px 30px -14px/.test(flottant.boxShadow) && !/inset/.test(flottant.boxShadow));
const ecarts = await dansToile(page, (r) => { const i = r.getElementById("inter1").getBoundingClientRect(), c = r.getElementById("carte").getBoundingClientRect(), t = r.getElementById("eteinte").getBoundingClientRect(); return { haut: i.top - c.bottom, bas: t.top - i.bottom }; });
check("intertitre : jamais collé (44 px au moins sous la carte du dessus, 20 px au moins avant celle du dessous)", ecarts.haut >= 44 && ecarts.bas >= 20);
const debord = await dansToile(page, (r) => { const d = document.createElement("div"); d.className = "m-debord"; d.style.overflow = "auto"; r.getElementById("planche").appendChild(d); const cs = getComputedStyle(d); const o = { p: cs.paddingTop, pl: cs.paddingLeft, m: cs.marginTop }; d.remove(); return o; });
check("un conteneur qui défile garde la place des ombres (40 px, sans bouger de place)", debord.p === "40px" && debord.pl === "40px" && debord.m === "-40px");
const feuilleCss = await page.evaluate(() => [...document.querySelector("igor-toile").shadowRoot.querySelectorAll("style")].map((x) => x.textContent).join("\n"));
check("les fondus de la toile : plus de dégradé vers une couleur unie", !/transparent, var\(--t-bg\)/.test(feuilleCss) && /\.ecrans \.pan:not\(\.explorer\) \{ -webkit-mask-image/.test(feuilleCss));
const rond = await st("rond", P), pilule = await st("pilule", P), principal = await st("principal", P), danger = await st("danger", P);
check("boutons pleins : pas de trait clair en haut", !/inset/.test(principal.boxShadow) && !/inset/.test(danger.boxShadow));
check("bouton rond et pilule : en relief doux, 64 px au moins", /8px 8px 18px/.test(rond.boxShadow) && /8px 8px 18px/.test(pilule.boxShadow) && parseFloat(rond.height) >= 64 && parseFloat(pilule.height) >= 64);
check("bouton principal : ambre plein, écriture sombre, sa lueur", /linear-gradient\(145deg, rgb\(240, 189, 98\), rgb\(201, 143, 51\)\)/.test(principal.backgroundImage) && principal.color === "rgb(26, 20, 8)" && /rgba\(226, 169, 74, 0\.45\)/.test(principal.boxShadow));
check("bouton à risque : rouge plein, écriture blanche", /linear-gradient\(rgb\(239, 64, 73\), rgb\(212, 38, 48\)\)/.test(danger.backgroundImage) && danger.color === "rgb(255, 255, 255)");
const champ = await st("champ", P), piste = await st("piste", P), segment = await st("segment", P), segchoisi = await st("segchoisi", P);
check("creux (champ, piste, segment) : fond creusé, ombres vers l'intérieur", [champ, piste, segment].every((x) => x.backgroundColor === "rgb(23, 23, 23)" && /8px 8px 18px 0px inset/.test(x.boxShadow)));
check("segment : le choisi est voilé de clair", segchoisi.backgroundColor === "rgba(255, 255, 255, 0.1)" && segchoisi.color === "rgb(236, 231, 222)");
const choisi = await st("choisi", P), puce = await st("puce", P), feuille = await st("feuille", P);
check("puce choisie : pleine et claire ; les autres au liseré", choisi.backgroundColor === "rgb(236, 231, 222)" && choisi.color === "rgb(20, 21, 22)" && puce.borderTopColor === "rgba(255, 255, 255, 0.075)");
check("feuille : son dégradé, son liseré du haut, rayon 44", /linear-gradient\(rgb\(42, 42, 42\), rgb\(24, 24, 24\)\)/.test(feuille.backgroundImage) && feuille.borderTopColor === "rgba(255, 255, 255, 0.12)" && feuille.borderTopLeftRadius === "44px");
check("l'interrupteur glisse par transform", await dansToile(page, (r) => getComputedStyle(r.getElementById("interon"), "::after").transform !== "none" && getComputedStyle(r.getElementById("inter"), "::after").transitionProperty === "transform"));
await page.screenshot({ path: path.join(DOSSIER, "matiere-pieces.png") });

// ----- dans une racine d'ombre : la fonction rend la feuille, les variables traversent -----
const ombre = await dansToile(page, (r, banc) => {
  r.getElementById("planche").remove();
  const h = document.createElement("div");
  h.id = "hote"; h.style.cssText = "position:absolute;left:40px;top:40px;z-index:9999;--igor-zoom:2";
  r.appendChild(h);
  const s = h.attachShadow({ mode: "open" });
  // Comme une pièce partagée : ses variables (--p-*), puis les pièces communes sur ces variables.
  const st = document.createElement("style");
  st.textContent = banc.vars + "\n" + banc.css;
  s.appendChild(st);
  const t = document.createElement("button"); t.className = "m-tuile m-verre"; t.style.setProperty("--c", "var(--p-c-sarcelle)"); t.textContent = "Ventilateur"; s.appendChild(t);
  const c = document.createElement("div"); c.className = "m-carte"; c.textContent = "Carte"; s.appendChild(c);
  const a = getComputedStyle(t), b = getComputedStyle(c);
  return { fond: a.backgroundImage, bord: a.borderTopColor, rayon: b.borderTopLeftRadius, ombre: b.boxShadow, bosse: b.backgroundImage };
}, BANC).catch((e) => ({ erreur: String(e) }));
check("racine d'ombre : la tuile en verre sarcelle et la carte en relief, aux cotes du mur", !ombre.erreur && /rgba\(79, 200, 189, 0\.3\)/.test(ombre.fond) && ombre.bord === "rgba(79, 200, 189, 0.42)" && ombre.rayon === "36px" && /12px 12px 28px/.test(ombre.ombre) && /linear-gradient\(145deg/.test(ombre.bosse));

// ----- hors du mur (un fil du site) : les pièces partagées restent plates, sans erreur -----
const site = await browser.newPage();
await site.setContent("<!doctype html><html><body style='margin:0;background:#131211'><div id=h></div></body></html>");
const plat = await site.evaluate((banc) => {
  const s = document.getElementById("h").attachShadow({ mode: "open" });
  const st = document.createElement("style"); st.textContent = banc.vars + "\n" + banc.css; s.appendChild(st);
  const c = document.createElement("div"); c.className = "m-carte"; c.textContent = "Carte"; s.appendChild(c);
  const p = document.createElement("button"); p.className = "m-pilule m-principal"; p.textContent = "Oui"; s.appendChild(p);
  const a = getComputedStyle(c), b = getComputedStyle(p);
  return { fond: a.backgroundColor, image: a.backgroundImage, ombre: a.boxShadow, rayon: a.borderTopLeftRadius, bouton: b.backgroundColor };
}, BANC);
check("hors du mur : la carte garde la palette d'avant, plate (pas d'ombre visible), rayon au zoom 1", plat.fond === "rgb(27, 26, 24)" && plat.image === "none" && /rgba\(0, 0, 0, 0\) 0px 0px 0px 0px/.test(plat.ombre) && plat.rayon === "18px" && plat.bouton === "rgb(226, 169, 74)");

await browser.close();
process.exit(bilan() ? 1 : 0);
