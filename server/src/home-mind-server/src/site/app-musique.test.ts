/** La reconnaissance musicale sur la porte des applications : droit, limite du corps, contrat. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import { Musique } from "../musique/service.js";
import { MUSIQUE_CORPS_MAX } from "./app-musique.js";
import { ReconnuesStore, rangeurReconnues } from "../musique/reconnues.js";
import type { Outgoing } from "./device-messages.js";

const ENV = { ACRCLOUD_HOST: "identify-banc-1.acrcloud.com", ACRCLOUD_ACCESS_KEY: "CLE-DU-BANC-0123", ACRCLOUD_ACCESS_SECRET: "SECRET-DU-BANC-abcdef" };
const m4a = (n = 9000) => { const b = Buffer.alloc(n, 7); b.write("ftyp", 4, "latin1"); return b; };
const corps = (audio: Buffer) => ({ v: 1, format: "m4a", audio: audio.toString("base64") });
const TROUVE = { status: { code: 0 }, metadata: { music: [{ title: "Chanson Secrète", artists: [{ name: "Artiste Caché" }] }] } };
const COMPLET = { status: { code: 0 }, metadata: { music: [{ title: "Morceau (Remastered 2011)", artists: [{ name: "Groupe" }, { name: "Invité" }], album: { name: "Le Disque" }, duration_ms: 215_400, external_metadata: { deezer: { track: { id: 987654 } } } }] } };

describe("POST /site/app/igor/musique", () => {
  const ROLES = parseRoles({ roles: [
    { name: "telephone", device: true, admin: true, talk: true, phone: "tout", read: ["*"] },
    { name: "autoradio", device: true, vehicle: true, talk: true, read: ["sensor.*"] },
    { name: "muet", device: true, views: ["commandes"] },
  ] });
  const journal: string[] = [];
  let b: Bench, sans: Bench, reponse: unknown = TROUVE;
  const store = new ReconnuesStore();
  beforeAll(async () => {
    const fauxFetch = (async () => new Response(JSON.stringify(reponse))) as unknown as typeof fetch;
    const musique = new Musique({ env: ENV, fetch: fauxFetch, log: (l) => journal.push(l), ranger: rangeurReconnues({ store: () => store, annoncer: (p, a) => b.messages.reconnues(p, a), log: (l) => journal.push(l) }) });
    b = await bench(ROLES, { musique, log: (l) => journal.push(l) });
    sans = await bench(ROLES, {});
  });
  afterAll(() => { b.close(); sans.close(); });

  it("200 {ok, phrase} pour un rôle qui parle et un appareil dont quelqu'un répond", async () => {
    const tel = await b.device("telephone");
    const res = await tel("POST", "/igor/musique", corps(m4a()));
    const corpsRendu = await res.json() as Record<string, unknown>;
    expect([res.status, corpsRendu, res.headers.get("cache-control")]).toEqual([200, { ok: true, phrase: "C'est Chanson Secrète, de Artiste Caché.", reconnue: { id: expect.any(String) } }, "no-store"]);
    const car = await b.device("autoradio");
    expect((await car("POST", "/igor/musique", corps(m4a()))).status).toBe(200);
  });

  it("403 refuse sans `talk` ou sans propriétaire", async () => {
    const muet = await b.device("muet");
    const res = await muet("POST", "/igor/musique", corps(m4a()));
    expect([res.status, await res.json()]).toEqual([403, { ok: false, erreur: "refuse", phrase: "Cet appareil ne peut pas le demander." }]);
    expect(store.lister("proprietaire").reconnues.every((r) => r.titre === "Chanson Secrète")).toBe(true);
    const orphelin = await b.device("telephone", "Personne", null);
    expect((await orphelin("POST", "/igor/musique", corps(m4a()))).status).toBe(403);
  });

  it("un corps de 800 Ko passe (la limite commune est de 16 Ko) ; au-delà de la limite : 413", async () => {
    const tel = await b.device("telephone", "Gros");
    const gros = corps(m4a(600_000));
    expect(JSON.stringify(gros).length).toBeGreaterThan(780 * 1024);
    expect((await tel("POST", "/igor/musique", gros)).status).toBe(200);
    const trop = await tel("POST", "/igor/musique", { v: 1, format: "m4a", audio: "A".repeat(MUSIQUE_CORPS_MAX + 10) });
    expect(trop.status).toBe(413);
  });

  it("400 invalide, 429 limite, 503 sans service", async () => {
    const tel = await b.device("telephone", "Contrat");
    for (const x of [{}, { ...corps(m4a()), v: 2 }, { ...corps(m4a()), autre: 1 }, "texte"]) {
      const res = await tel("POST", "/igor/musique", x);
      expect([res.status, ((await res.json()) as { erreur: string }).erreur]).toEqual([400, "invalide"]);
    }
    for (let i = 0; i < 3; i++) expect((await tel("POST", "/igor/musique", corps(m4a()))).status).toBe(200);
    const trop = await tel("POST", "/igor/musique", corps(m4a()));
    expect([trop.status, ((await trop.json()) as { erreur: string }).erreur]).toEqual([429, "limite"]);
    const seul = await sans.device("telephone");
    const res = await seul("POST", "/igor/musique", corps(m4a()));
    expect([res.status, await res.json()]).toEqual([503, { ok: false, erreur: "non_reglee", phrase: "La reconnaissance musicale n'est pas réglée." }]);
  });

  it("le journal ne dit ni titre ni artiste", () => {
    expect(journal.some((l) => /^\[musique\] [0-9a-f]{24} \([a-z]+\) : reconnue, \d+ ms$/.test(l))).toBe(true);
    expect(journal.join("\n")).not.toMatch(/Chanson|Secrète|Artiste|Caché|SECRET-DU|CLE-DU/);
  });

  it("une reconnaissance trouvée est rangée chez le propriétaire, avec l'appareil, l'album et la durée ; l'événement `reconnues` {a} part à ses téléphones `phone: \"tout\"`", async () => {
    reponse = COMPLET;
    try {
      const tel = await b.device("telephone", "Range", "lea");
      const autreTel = await b.device("telephone", "Autre", "zoe");
      const vus: Outgoing[] = [], autres: Outgoing[] = [];
      const fin = [b.messages.subscribe(tel.id, (o) => vus.push(o)), b.messages.subscribe(autreTel.id, (o) => autres.push(o))];
      const res = await tel("POST", "/igor/musique", corps(m4a()));
      const rendu = (await res.json()) as { ok: boolean; phrase: string; deezer: string; reconnue: { id: string } };
      expect(rendu).toEqual({ ok: true, phrase: "C'est Morceau, de Groupe et Invité.", deezer: "987654", reconnue: { id: expect.stringMatching(/^[0-9a-f-]{36}$/) } });
      const [r] = store.lister("lea").reconnues;
      expect(r).toMatchObject({ id: rendu.reconnue.id, titre: "Morceau", artiste: "Groupe et Invité", album: "Le Disque", dureeS: 215, deezer: "987654", appareil: "telephone", fois: 1 });
      expect(vus.filter((o) => o.event === "reconnues")).toEqual([{ event: "reconnues", data: { a: r.a } }]);
      expect(autres.filter((o) => o.event === "reconnues")).toEqual([]);
      // La même chanson redemandée : même ligne, `fois` 2.
      const bis = (await (await tel("POST", "/igor/musique", corps(m4a()))).json()) as { reconnue: { id: string } };
      expect(bis.reconnue.id).toBe(r.id);
      expect(store.lister("lea").reconnues[0].fois).toBe(2);
      // L'autoradio : rangé « voiture », chez son propriétaire.
      const car = await b.device("autoradio", "Voiture", "zoe");
      await car("POST", "/igor/musique", corps(m4a()));
      expect(store.lister("zoe").reconnues[0].appareil).toBe("voiture");
      fin.forEach((f) => f());
    } finally {
      reponse = TROUVE;
    }
  });

  it("rien n'est rangé quand la musique est inconnue ni pour un appareil refusé ; pas de `reconnue` alors", async () => {
    reponse = { status: { code: 1001 } };
    try {
      const tel = await b.device("telephone", "Inconnue", "max");
      const res = await tel("POST", "/igor/musique", corps(m4a()));
      expect(await res.json()).toEqual({ ok: false, erreur: "inconnue", phrase: "Je ne reconnais pas cette musique." });
      expect(store.lister("max").reconnues).toEqual([]);
    } finally {
      reponse = TROUVE;
    }
  });

  it("le journal ne dit jamais l'album ni le numéro Deezer", () => {
    expect(journal.join("\n")).not.toMatch(/Morceau|Groupe|Invité|Disque|987654/);
  });
});
