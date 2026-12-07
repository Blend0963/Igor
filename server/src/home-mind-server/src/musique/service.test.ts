/** Le service de la reconnaissance musicale : corps, bornes, quotas, demande en vol, journal. */
import { describe, expect, it } from "vitest";
import { Musique, lireCorps } from "./service.js";

const CLE = "CLE-DU-BANC-0123";
const SECRET = "SECRET-DU-BANC-abcdef0123456789";
const env = (plus: Record<string, string> = {}): Record<string, string | undefined> => ({ ACRCLOUD_HOST: "identify-banc-1.acrcloud.com", ACRCLOUD_ACCESS_KEY: CLE, ACRCLOUD_ACCESS_SECRET: SECRET, ...plus });

const m4a = (n = 9000) => { const b = Buffer.alloc(n, 7); b.write("ftyp", 4, "latin1"); return b; };
const wav = (n = 9000) => { const b = Buffer.alloc(n, 0); b.write("RIFF", 0, "latin1"); b.write("WAVE", 8, "latin1"); return b; };
const corps = (audio: Buffer, format = "m4a") => ({ v: 1, format, audio: audio.toString("base64") });
const TROUVE = { status: { code: 0 }, metadata: { music: [{ title: "Chanson Secrète (Remastered)", artists: [{ name: "Artiste Caché" }] }] } };

function banc(o: { e?: Record<string, string | undefined>; reponse?: unknown; attente?: Promise<void> } = {}) {
  const journal: string[] = [];
  let appels = 0;
  let t = 1_800_000_000_000;
  const e = o.e ?? env();
  const f = (async () => { appels++; if (o.attente) await o.attente; return new Response(JSON.stringify(o.reponse ?? TROUVE)); }) as unknown as typeof fetch;
  const musique = new Musique({ env: e, fetch: f, maintenant: () => t, log: (l) => journal.push(l) });
  return { musique, journal, e, appels: () => appels, avance: (ms: number) => { t += ms; } };
}

describe("lireCorps", () => {
  it("accepte m4a (ftyp) et wav (RIFF…WAVE), de 8 000 à 600 000 octets", () => {
    expect(lireCorps(corps(m4a()))).toEqual({ format: "m4a", audio: m4a() });
    expect(lireCorps(corps(wav(), "wav"))?.format).toBe("wav");
    expect(lireCorps(corps(m4a(8000)))).toBeDefined();
    expect(lireCorps(corps(m4a(600_000)))).toBeDefined();
    expect(lireCorps(corps(m4a(7999)))).toBeUndefined();
    expect(lireCorps(corps(m4a(600_001)))).toBeUndefined();
  });

  it("refuse les octets magiques faux, v ≠ 1, une clé inconnue, null, un base64 invalide", () => {
    expect(lireCorps(corps(wav(), "m4a"))).toBeUndefined();
    expect(lireCorps(corps(m4a(), "wav"))).toBeUndefined();
    expect(lireCorps({ ...corps(m4a()), v: 2 })).toBeUndefined();
    expect(lireCorps({ ...corps(m4a()), titre: "x" })).toBeUndefined();
    expect(lireCorps({ ...corps(m4a()), format: null })).toBeUndefined();
    expect(lireCorps({ ...corps(m4a()), format: "mp3" })).toBeUndefined();
    expect(lireCorps({ ...corps(m4a()), audio: "data:audio/mp4;base64," + m4a().toString("base64") })).toBeUndefined();
    expect(lireCorps({ ...corps(m4a()), audio: m4a().toString("base64").replace(/=+$/, "") + "@@" })).toBeUndefined();
    expect(lireCorps({ ...corps(m4a()), audio: m4a().toString("base64url") + "-" })).toBeUndefined();
    for (const x of [undefined, null, "texte", [corps(m4a())], 3]) expect(lireCorps(x)).toBeUndefined();
  });
});

describe("Musique.identifie", () => {
  it("200 avec la phrase ; le journal ne dit ni titre ni artiste", async () => {
    const b = banc();
    expect(await b.musique.identifie("device:abc", corps(m4a()), "abc (telephone)")).toEqual({ status: 200, body: { ok: true, phrase: "C'est Chanson Secrète, de Artiste Caché." } });
    expect(b.journal.at(-1)).toMatch(/^\[musique\] abc \(telephone\) : reconnue, \d+ ms$/);
    expect(b.journal.join("\n")).not.toMatch(/Chanson|Secrète|Artiste|Caché|SECRET|CLE-DU/);
  });

  it("rend le numéro Deezer avec la phrase ; le journal ne le dit pas", async () => {
    const reponse = { status: { code: 0 }, metadata: { music: [{ title: "Chanson", artists: [{ name: "Artiste" }], external_metadata: { deezer: { track: { id: "987654" } } } }] } };
    const b = banc({ reponse });
    expect(await b.musique.identifie("device:abc", corps(m4a()), "abc (telephone)")).toEqual({ status: 200, body: { ok: true, phrase: "C'est Chanson, de Artiste.", deezer: "987654" } });
    expect(b.journal.join("\n")).not.toMatch(/987654/);
  });

  it("chaque statut d'ACRCloud a son statut HTTP et sa phrase", async () => {
    const cas: Array<[unknown, number, string]> = [
      [{ status: { code: 1001 } }, 200, "inconnue"],
      [{ status: { code: 0, }, metadata: { music: [{ title: "   ", artists: [] }] } }, 200, "inconnue"],
      [{ status: { code: 3003 } }, 429, "limite"],
      [{ status: { code: 3001 } }, 502, "indisponible"],
    ];
    for (const [reponse, status, erreur] of cas) {
      const b = banc({ reponse });
      const r = await b.musique.identifie("device:x", corps(m4a()));
      expect([r.status, r.body.ok, (r.body as { erreur: string }).erreur], JSON.stringify(reponse)).toEqual([status, false, erreur]);
      expect(typeof r.body.phrase).toBe("string");
    }
  });

  it("corps invalide : 400 avant tout ; non réglée : 503 sans appel ; ni l'un ni l'autre ne compte au quota", async () => {
    const b = banc();
    for (let i = 0; i < 5; i++) expect((await b.musique.identifie("device:q", { v: 2 })).status).toBe(400);
    expect((await b.musique.identifie("device:q", { v: 2 })).body).toEqual({ ok: false, erreur: "invalide", phrase: "Je n'ai pas pu lire l'enregistrement." });
    const sans = banc({ e: { ACRCLOUD_HOST: "evil.com", ACRCLOUD_ACCESS_KEY: CLE, ACRCLOUD_ACCESS_SECRET: SECRET } });
    for (let i = 0; i < 5; i++) expect((await sans.musique.identifie("device:q", corps(m4a()))).body).toEqual({ ok: false, erreur: "non_reglee", phrase: "La reconnaissance musicale n'est pas réglée." });
    expect(sans.appels()).toBe(0);
    expect(sans.journal.at(-1)).toMatch(/: non réglée, \d+ ms$/);
    // Les 400 n'ont rien compté : trois passent encore dans la minute.
    for (let i = 0; i < 3; i++) expect((await b.musique.identifie("device:q", corps(m4a()))).status).toBe(200);
  });

  it("quota par clé : 3 par minute, 30 par jour ; une autre clé passe", async () => {
    const b = banc();
    for (let i = 0; i < 3; i++) expect((await b.musique.identifie("device:a", corps(m4a()))).status).toBe(200);
    const trop = await b.musique.identifie("device:a", corps(m4a()));
    expect([trop.status, trop.body]).toEqual([429, { ok: false, erreur: "limite", phrase: "J'ai assez écouté pour aujourd'hui." }]);
    expect((await b.musique.identifie("ha:b", corps(m4a()))).status).toBe(200);
    expect(b.journal.at(-2)).toMatch(/: limite, \d+ ms$/);
    let ok = 3;
    for (let i = 0; i < 40; i++) {
      b.avance(61_000);
      if ((await b.musique.identifie("device:a", corps(m4a()))).status === 200) ok++;
    }
    expect(ok).toBe(30);
    expect(b.appels()).toBe(31);
  });

  it("quota de la maison relu à chaud (ACRCLOUD_DAILY_MAX)", async () => {
    const b = banc({ e: env({ ACRCLOUD_DAILY_MAX: "2" }) });
    expect((await b.musique.identifie("device:1", corps(m4a()))).status).toBe(200);
    expect((await b.musique.identifie("device:2", corps(m4a()))).status).toBe(200);
    expect((await b.musique.identifie("device:3", corps(m4a()))).status).toBe(429);
    b.e.ACRCLOUD_DAILY_MAX = "3";
    expect((await b.musique.identifie("device:3", corps(m4a()))).status).toBe(200);
    expect((await b.musique.identifie("device:4", corps(m4a()))).status).toBe(429);
    b.avance(86_400_001);
    expect((await b.musique.identifie("device:4", corps(m4a()))).status).toBe(200);
    // Une valeur illisible : le défaut (50).
    b.e.ACRCLOUD_DAILY_MAX = "beaucoup";
    for (let i = 0; i < 6; i++) expect((await b.musique.identifie(`device:x${i}`, corps(m4a()))).status).toBe(200);
  });

  it("une seule demande en vol par clé", async () => {
    let lacher!: () => void;
    const attente = new Promise<void>((r) => { lacher = r; });
    const b = banc({ attente });
    const premiere = b.musique.identifie("device:v", corps(m4a()));
    const seconde = await b.musique.identifie("device:v", corps(m4a()));
    expect([seconde.status, (seconde.body as { erreur: string }).erreur]).toEqual([429, "limite"]);
    const autre = b.musique.identifie("device:w", corps(m4a()));
    lacher();
    expect((await premiere).status).toBe(200);
    expect((await autre).status).toBe(200);
    // Une fois finie, la clé peut redemander.
    expect((await b.musique.identifie("device:v", corps(m4a()))).status).toBe(200);
  });
});
