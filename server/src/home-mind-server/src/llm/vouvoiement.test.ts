/**
 * Le vouvoiement partout : chaque consigne qui produit un texte dit ou montré à la personne
 * (Assist voix et texte, fil, voix en ligne des tours locaux, phrase d'Igor, phrase d'un lieu,
 * phrase du moment, phrase de l'écran au repos, veille de la maison) porte la même règle, et
 * aucun exemple de réponse n'y tutoie la personne.
 */
import { describe, expect, it } from "vitest";
import { VOUVOIEMENT } from "./vouvoiement.js";
import { buildSystemPromptText } from "./prompts.js";
import { ONLINE_BRIEF_INSTRUCTIONS } from "./local-protocol.js";
import { PHRASE_SYSTEM } from "./phrase.js";
import { LIEU_SYSTEM } from "./phrase-lieu.js";
import { CONSIGNE_MOMENT } from "../site/moments/phrase.js";
import { PHRASE_SYSTEM as ECRAN_REPOS } from "../jobs/standby-phrase.js";
import { JUDGE_SYSTEM, LIVELY_SYSTEM } from "../jobs/house-watch.js";

const PERSONA = "Tu es Igor, le majordome de la maison.";

const CONSIGNES: Record<string, string> = {
  voix: buildSystemPromptText([], "voice"),
  "voix avec persona": buildSystemPromptText([], "voice", PERSONA),
  "Assist texte": buildSystemPromptText([], "text"),
  "Assist texte avec persona": buildSystemPromptText([], "text", PERSONA),
  fil: buildSystemPromptText([], "thread"),
  "fil avec persona": buildSystemPromptText([], "thread", PERSONA),
  "voix en ligne des tours locaux": ONLINE_BRIEF_INSTRUCTIONS,
  "phrase d'Igor": PHRASE_SYSTEM,
  "phrase d'un lieu": LIEU_SYSTEM,
  "phrase du moment": CONSIGNE_MOMENT,
  "écran au repos": ECRAN_REPOS,
  "veille : alerte": JUDGE_SYSTEM("fr"),
  "veille : conseil": LIVELY_SYSTEM("fr"),
};

/**
 * Les exemples entre guillemets qui tutoient sont des mots de la personne (adressés à Igor),
 * jamais des réponses d'Igor : chacun est listé ici, exprès.
 */
const MOTS_DE_LA_PERSONNE = new Set([
  "tu sais ce que c'est, ce son ?",
]);

const TUTOIEMENT = /(^|[^\p{L}])(tu|toi|ton|ta|tes|te|t['’])(?=$|[^\p{L}])/iu;

function exemples(texte: string): string[] {
  const out: string[] = [];
  for (const re of [/«\s*([^»]*?)\s*»/g, /"([^"\n]*)"/g, /“([^”\n]*)”/g]) {
    for (const m of texte.matchAll(re)) out.push(m[1].trim());
  }
  return out;
}

describe("le vouvoiement, partout", () => {
  it("la règle dit : toujours « vous », même si la personne tutoie, même si un souvenir dit « tu »", () => {
    expect(VOUVOIEMENT).toMatch(/« vous »/);
    expect(VOUVOIEMENT).toMatch(/jamais en « tu »/);
    expect(VOUVOIEMENT).toMatch(/même si elle tutoie/);
    expect(VOUVOIEMENT).toMatch(/souvenir/);
    expect(VOUVOIEMENT).toMatch(/message plus ancien/);
  });

  it("le repérage du tutoiement trouve bien un exemple fautif (l'essai n'est pas vide)", () => {
    const fautifs = exemples("Réponds « Je n'ai pas accès à ta PlayStation » ou \"Tu veux que j'allume ?\" mais « Voulez-vous ? ».");
    expect(fautifs.filter((e) => TUTOIEMENT.test(e))).toEqual(["Je n'ai pas accès à ta PlayStation", "Tu veux que j'allume ?"]);
    expect(exemples(CONSIGNES.voix).some((e) => MOTS_DE_LA_PERSONNE.has(e))).toBe(true);
  });

  for (const [nom, texte] of Object.entries(CONSIGNES)) {
    it(`${nom} : contient la règle`, () => {
      expect(texte).toContain(VOUVOIEMENT);
    });

    it(`${nom} : aucun exemple de réponse en « tu »`, () => {
      // La règle elle-même cite « tu » : elle est retirée avant de chercher.
      const fautifs = exemples(texte.split(VOUVOIEMENT).join(" ")).filter((e) => TUTOIEMENT.test(e) && !MOTS_DE_LA_PERSONNE.has(e));
      expect(fautifs).toEqual([]);
    });
  }

  it("la voix en ligne garde le « tu » pour parler au modèle, mais dit que la personne est vouvoyée", () => {
    expect(ONLINE_BRIEF_INSTRUCTIONS).toMatch(/^Tu es la voix d'Igor/);
    expect(ONLINE_BRIEF_INSTRUCTIONS).toContain(VOUVOIEMENT);
  });
});
