/**
 * Bout en bout de la fenêtre « Maison » : le VRAI service du PC (Python, `bureau/igor_bureau`) devant les VRAIES routes
 * du site, avec le faux Home Assistant du banc. Lancé seulement avec IGOR_BOUT_EN_BOUT=1 (il lui faut python3 et le
 * dossier `bureau/` du dépôt) : `IGOR_BOUT_EN_BOUT=1 npx vitest run src/site/bout-en-bout-pc.test.ts`.
 */
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { maison, type Maison } from "./app-bureau-maison-test-kit.js";

const SCRIPT = fileURLToPath(new URL("../../../../../bureau/tests/bout_en_bout_site.py", import.meta.url));

describe.skipIf(process.env.IGOR_BOUT_EN_BOUT !== "1")("le service du PC devant les vraies routes du site", () => {
  let m: Maison;
  afterAll(() => m?.b.close());

  it("la prise de la fenêtre commande la maison par le site, et rien d'autre", async () => {
    m = await maison();
    const code = m.b.registry.createCode("pc", "PC d'essai").code;
    const enfant = spawn("python3", [SCRIPT, m.b.origin, code, m.code], { stdio: ["pipe", "pipe", "inherit"] });
    const lignes = createInterface({ input: enfant.stdout })[Symbol.asyncIterator]();
    const premiere = String((await lignes.next()).value);
    expect(premiere).toMatch(/^APPAIRE [0-9a-f]{24}$/);
    m.b.registry.confirm(premiere.slice(8), "proprietaire");
    enfant.stdin.write("ok\n");
    const { rendu, journal } = JSON.parse(String((await lignes.next()).value)) as { rendu: [string, Record<string, any>][]; journal: string[] };
    const r = Object.fromEntries(rendu);
    if (process.env.IGOR_BOUT_EN_BOUT_VOIR) console.log(JSON.stringify({ rendu, appels: m.appels, journal }, null, 1));

    // Lire : la vue et le plan passent les formes du service.
    expect(r.vue).toMatchObject({ ok: true, fraiche: true });
    expect(r.vue.vue.pieces.length).toBeGreaterThan(0);
    expect(r.plan.ok).toBe(true);
    // Commander : le faux Home Assistant a reçu les appels, dans l'ordre.
    expect(r["basculer une lampe"]).toMatchObject({ ok: true });
    expect(r["régler une lampe"]).toMatchObject({ ok: true });
    const services = m.appels.map((a) => `${a.service} ${a.ids.join(",")}`);
    expect(services).toContain("light.toggle light.atelier");
    expect(services.some((s) => s.startsWith("light.turn_on light.atelier"))).toBe(true);
    // Une action lourde : question, puis jeton.
    expect(r["le garage"]).toMatchObject({ ok: false, erreur: "a_confirmer" });
    expect(r["le garage (confirmé)"]).toMatchObject({ ok: true });
    expect(services.some((s) => s.endsWith(" cover.garage"))).toBe(true);
    // La serrure : jamais par une tuile ; par sa référence, verrouiller agit, déverrouiller attend la réponse donnée au service.
    expect(r["la serrure"].ok).toBe(false);
    expect(r["verrouiller"]).toEqual({ ok: true });
    expect(r["déverrouiller, sans fenêtre de confirmation"]).toMatchObject({ ok: false, erreur: "sans_confirmation" });
    expect(services.filter((s) => s.includes("lock"))).toEqual(["lock.lock lock.entree"]);
    // L'alarme : armer agit d'un clic, désarmer demande le code, que le site vérifie.
    expect(r["armer"]).toMatchObject({ ok: true });
    expect(r["désarmer, code faux"].ok).toBe(false);
    expect(r["désarmer, bon code"]).toMatchObject({ ok: true });
    expect(r["tout éteindre"]).toMatchObject({ ok: true });
    // La prise de la fenêtre ne connaît que la maison.
    expect(r["parler (refusé par la prise de la fenêtre)"]).toEqual({ ok: false, erreur: "commande_inconnue" });
    expect(r["la position du téléphone (refusée)"]).toEqual({ ok: false, erreur: "commande_inconnue" });
    // Le code de l'alarme n'est dans aucun journal, ni du service ni du site.
    expect(journal.join("\n") + m.b.journal.join("\n")).not.toContain(m.code);
    enfant.stdin.end();
  }, 60_000);
});
