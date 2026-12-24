// Essais unitaires de l'aide à la frappe du clavier du mur (zones de toucher, correction, suggestions) :
//   node cards/test/clavier-correction.mjs
import fs from "node:fs";
import { check, bilan } from "./toile-banc.mjs";

const dir = new URL("../src/wall/toile/", import.meta.url);
const src = fs.readFileSync(new URL("clavier-mots.js", dir), "utf8") + "\n" + fs.readFileSync(new URL("clavier-correction.js", dir), "utf8");
const mots = fs.readFileSync(new URL("../../server/src/home-mind-server/public/site/mur-mots-fr.txt", import.meta.url), "utf8");
const K = new Function("window", "localStorage", src + "\nreturn { clavierDicoCharger, clavierCorriger, clavierChoisir, clavierDistance, clavierSuggestionsListe };")(
  { IgorMotsMaison: ["Lumière du salon", "Zigbee"] }, { getItem: () => null, setItem: () => {} });

check("sans liste chargée : aucune correction", K.clavierCorriger("commenr") === null);
K.clavierDicoCharger(mots);
check("« commenr » devient « comment »", K.clavierCorriger("commenr") === "comment");
check("« bonjoue » devient « bonjour »", K.clavierCorriger("bonjoue") === "bonjour");
check("lettres permutées : « bonjuor » devient « bonjour »", K.clavierCorriger("bonjuor") === "bonjour");
check("la majuscule initiale est gardée : « Bonjoue » devient « Bonjour »", K.clavierCorriger("Bonjoue") === "Bonjour");
check("un mot connu n'est jamais corrigé", K.clavierCorriger("comment") === null && K.clavierCorriger("maison") === null);
check("un mot de la maison (page) n'est jamais corrigé", K.clavierCorriger("zigbee") === null);
check("un nombre n'est jamais corrigé", K.clavierCorriger("12345") === null && K.clavierCorriger("a12") === null);
check("un mot en majuscules n'est jamais corrigé", K.clavierCorriger("COMMENR") === null && K.clavierCorriger("SNCF") === null);
check("un mot court ou trop éloigné n'est pas corrigé", K.clavierCorriger("zq") === null && K.clavierCorriger("xqzwvk") === null);
check("une touche voisine coûte moins qu'une autre", K.clavierDistance("bonjoue", "bonjour", 2) < K.clavierDistance("bonjoux", "bonjour", 2) + 1e-9 && K.clavierDistance("commenr", "comment", 2) === 0.5);
// Les zones de toucher : le doigt entre « e » et « r », après « comm » → « e » (comme « comme ») ; après « ent » → « r » (entr-).
check("frontière e/r après « comm » : « e »", K.clavierChoisir([{ k: "e", d: 3 }, { k: "r", d: 0 }], "comm") === "e");
check("frontière u/i après « q » : « u »", K.clavierChoisir([{ k: "u", d: 3 }, { k: "i", d: 3 }], "q") === "u");
check("frontière j/k après « bon » : « j » (bonjour)", K.clavierChoisir([{ k: "k", d: 1 }, { k: "j", d: 2 }], "bon") === "j");
check("le doigt bien dedans, l'autre loin : la touche touchée", K.clavierChoisir([{ k: "q", d: 0 }, { k: "s", d: 9 }], "") === "q");
check("trois suggestions au plus, la correction d'abord", (() => { const s = K.clavierSuggestionsListe("commenr", []); return s.length >= 1 && s.length <= 3 && s[0] === "comment"; })());
check("suggestions d'un début de mot : « bonj » → « bonjour »", K.clavierSuggestionsListe("bonj", []).indexOf("bonjour") >= 0);
process.exit(bilan() ? 1 : 0);
