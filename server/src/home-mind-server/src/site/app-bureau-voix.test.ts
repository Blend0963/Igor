import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import { VOIX_MAX_OCTETS, VOIX_PAR_HEURE, VOIX_PAR_MINUTE, wavValide } from "./app-bureau-voix.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], phone: "tout", talk: true },
  { name: "bureau", device: true, bureau: true, talk: true },
  { name: "bureau_muet", device: true, bureau: true },
] });

/** Un WAV PCM : 16 bits mono 16 kHz par défaut. */
function wav(octets: number, o: { format?: number; canaux?: number; frequence?: number; bits?: number; riff?: string; wave?: string; data?: string } = {}): Buffer {
  const canaux = o.canaux ?? 1, frequence = o.frequence ?? 16000, bits = o.bits ?? 16;
  const b = Buffer.alloc(44 + octets);
  b.write(o.riff ?? "RIFF", 0, "ascii");
  b.writeUInt32LE(36 + octets, 4);
  b.write(o.wave ?? "WAVE", 8, "ascii");
  b.write("fmt ", 12, "ascii");
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(o.format ?? 1, 20);
  b.writeUInt16LE(canaux, 22);
  b.writeUInt32LE(frequence, 24);
  b.writeUInt32LE((frequence * canaux * bits) / 8, 28);
  b.writeUInt16LE((canaux * bits) / 8, 32);
  b.writeUInt16LE(bits, 34);
  b.write(o.data ?? "data", 36, "ascii");
  b.writeUInt32LE(octets, 40);
  return b;
}
const json = async (r: Response) => ({ status: r.status, body: (await r.json()) as Record<string, unknown> });

describe("le PC : la voix (transcription seulement)", () => {
  let b: Bench;
  let rendu: string | Error = "allume la lampe";
  const recus: { octets: number; mime: string }[] = [];
  beforeAll(async () => {
    b = await bench(ROLES, {
      transcribe: async (audio: Buffer, mime: string) => {
        recus.push({ octets: audio.length, mime });
        if (rendu instanceof Error) throw rendu;
        return rendu;
      },
    });
  });
  afterAll(() => b.close());
  beforeEach(() => { rendu = "allume la lampe"; recus.length = 0; b.advance(3_700_000); });

  it("un WAV PCM 16 bits mono 16 kHz est transcrit : { texte }", async () => {
    const pc = await b.device("bureau", "PC", "alice");
    const son = wav(32_000);
    expect(await json(await pc("POST", "/bureau/voix", son, "audio/wav"))).toEqual({ status: 200, body: { texte: "allume la lampe" } });
    expect(recus).toEqual([{ octets: son.length, mime: "audio/wav" }]);
  });

  it("rien compris : texte vide", async () => {
    rendu = "   ";
    const pc = await b.device("bureau", "PC", "alice");
    expect(await json(await pc("POST", "/bureau/voix", wav(3200), "audio/wav"))).toEqual({ status: 200, body: { texte: "" } });
  });

  it("le texte rendu est nettoyé (ni contrôle, ni sens d'écriture, une ligne) et borné à 500 caractères", async () => {
    const pc = await b.device("bureau", "PC", "alice");
    rendu = "  éteins\n\u202Ele\u0000 salon\u2066  ";
    expect((await json(await pc("POST", "/bureau/voix", wav(3200), "audio/wav"))).body).toEqual({ texte: "éteins le salon" });
    rendu = "é".repeat(2000);
    const long = (await json(await pc("POST", "/bureau/voix", wav(3200), "audio/wav"))).body.texte as string;
    expect(Array.from(long).length).toBe(500);
  });

  it("refusé (403) : rôle sans « bureau », rôle qui ne parle pas à Igor, PC dont personne ne répond", async () => {
    const tel = await b.device("telephone", "Tel", "alice");
    const muet = await b.device("bureau_muet", "PC muet", "alice");
    const seul = await b.device("bureau", "PC seul", null);
    for (const send of [tel, muet, seul]) expect((await send("POST", "/bureau/voix", wav(3200), "audio/wav")).status).toBe(403);
    expect(recus).toEqual([]);
  });

  it("type vérifié : tout autre content-type est refusé (400)", async () => {
    const pc = await b.device("bureau", "PC", "alice");
    for (const type of ["audio/webm", "audio/x-wav", "application/octet-stream", "application/json", "audio/wavx", "text/plain"]) {
      expect((await pc("POST", "/bureau/voix", wav(3200), type)).status, type).toBe(400);
    }
    expect((await pc("POST", "/bureau/voix", wav(3200), "audio/wav; codecs=1")).status).toBe(200);
    expect(recus).toHaveLength(1);
  });

  it("en-tête WAV validé : ni autre format, ni stéréo, ni autre fréquence, ni 8 bits, ni fichier tronqué ou vide (400)", async () => {
    const pc = await b.device("bureau", "PC", "alice");
    const tronque = wav(3200).subarray(0, 30);
    const menteur = wav(3200); menteur.writeUInt32LE(999_999, 40);
    const impair = wav(3201);
    for (const [nom, corps] of Object.entries({
      vide: Buffer.alloc(0), texte: Buffer.from("bonjour, ceci n'est pas un son, mais c'est assez long pour un en-tête"), tronque, menteur, impair,
      sansDonnees: wav(0), riff: wav(3200, { riff: "RIFX" }), wave: wav(3200, { wave: "AVI " }), flottant: wav(3200, { format: 3 }),
      stereo: wav(3200, { canaux: 2 }), frequence: wav(3200, { frequence: 44100 }), huitBits: wav(3200, { bits: 8 }), sansData: wav(3200, { data: "LIST" }),
    })) expect((await pc("POST", "/bureau/voix", corps, "audio/wav")).status, nom).toBe(400);
    expect(recus).toEqual([]);
  });

  it("2 Mo au plus : un corps plus gros est refusé avant d'être lu, sans transcription", async () => {
    const pc = await b.device("bureau", "PC", "alice");
    expect((await pc("POST", "/bureau/voix", wav(VOIX_MAX_OCTETS - 44), "audio/wav")).status).toBe(200);
    const r = await pc("POST", "/bureau/voix", wav(VOIX_MAX_OCTETS - 42), "audio/wav");
    expect(r.status).toBe(413);
    expect(recus).toHaveLength(1);
    // Sans les en-têtes de signature, rien n'est lu du tout : refusé avant le corps.
    const brut = await fetch(`${b.origin}/site/app/bureau/voix`, { method: "POST", headers: { "content-type": "audio/wav" }, body: wav(3200) as never });
    expect(brut.status).toBe(401);
    expect(recus).toHaveLength(1);
  });

  it("20 par minute (429 au-delà), par PC", async () => {
    const pc = await b.device("bureau", "PC", "alice");
    for (let i = 0; i < VOIX_PAR_MINUTE; i++) expect((await pc("POST", "/bureau/voix", wav(320), "audio/wav")).status).toBe(200);
    expect((await pc("POST", "/bureau/voix", wav(320), "audio/wav")).status).toBe(429);
    expect(recus).toHaveLength(VOIX_PAR_MINUTE);
    b.advance(61_000);
    expect((await pc("POST", "/bureau/voix", wav(320), "audio/wav")).status).toBe(200);
  });

  it("un vrai plafond à l'heure (429 au-delà) : une clé volée ne fait pas transcrire sans fin", async () => {
    const pc = await b.device("bureau", "PC", "alice");
    expect(VOIX_PAR_HEURE).toBeLessThanOrEqual(VOIX_PAR_MINUTE * 6);
    let passes = 0;
    // Sous le plafond par minute, pendant un peu moins d'une heure.
    for (let minute = 0; minute < 50 && passes <= VOIX_PAR_HEURE; minute++) {
      for (let i = 0; i < VOIX_PAR_MINUTE - 1; i++) if ((await pc("POST", "/bureau/voix", wav(320), "audio/wav")).status === 200) passes++;
      b.advance(61_000);
    }
    expect(passes).toBe(VOIX_PAR_HEURE);
    expect((await pc("POST", "/bureau/voix", wav(320), "audio/wav")).status).toBe(429);
    expect(recus).toHaveLength(VOIX_PAR_HEURE);
  });

  it("le service de transcription en panne : 503, sans détail ; le journal ne porte jamais le texte", async () => {
    const pc = await b.device("bureau", "PC", "alice");
    rendu = new Error("clé refusée par le fournisseur");
    expect(await json(await pc("POST", "/bureau/voix", wav(3200), "audio/wav"))).toEqual({ status: 503, body: { error: "unavailable" } });
    rendu = "un secret dit tout haut";
    await pc("POST", "/bureau/voix", wav(3200), "audio/wav");
    expect(b.journal.join("\n")).not.toContain("secret");
    expect(b.journal.join("\n")).not.toContain("fournisseur");
  });

  it("wavValide : les morceaux sont parcourus (un « LIST » avant « data » passe)", () => {
    const simple = wav(3200);
    const liste = Buffer.concat([simple.subarray(0, 36), Buffer.from("LIST"), Buffer.from([4, 0, 0, 0]), Buffer.from("INFO"), simple.subarray(36)]);
    liste.writeUInt32LE(liste.length - 8, 4);
    expect(wavValide(liste)).toBe(true);
    expect(wavValide(simple)).toBe(true);
    expect(wavValide(simple.subarray(0, 44))).toBe(false);
  });
});

describe("le PC : la voix sans service de transcription", () => {
  it("503 quand aucun service de transcription n'est configuré", async () => {
    const b = await bench(ROLES, {});
    try {
      const pc = await b.device("bureau", "PC", "alice");
      const r = await pc("POST", "/bureau/voix", Buffer.concat([Buffer.from("RIFF")]), "audio/wav");
      expect(r.status).toBe(503);
      expect(await r.json()).toEqual({ error: "unavailable" });
    } finally {
      b.close();
    }
  });
});
