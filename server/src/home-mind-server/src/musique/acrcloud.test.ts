/** L'appel à ACRCloud : signature, multipart, hôte validé à chaque appel, codes, délais, secret jamais dit. */
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { estReglee, HOTE_ACR, identifier, signatureAcr } from "./acrcloud.js";

// Des valeurs de banc, jamais de vraies clés ni de vrai hôte.
const CLE = "CLE-DU-BANC-0123";
const SECRET = "SECRET-DU-BANC-abcdef0123456789";
const HOTE = "identify-banc-1.acrcloud.com";
const ENV = { ACRCLOUD_HOST: HOTE, ACRCLOUD_ACCESS_KEY: CLE, ACRCLOUD_ACCESS_SECRET: SECRET };
const AUDIO = Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from("ftypM4A "), Buffer.alloc(9000, 1)]);

type Vu = { url: string; init: RequestInit };
function faux(reponse: () => Response | Promise<Response>) {
  const vus: Vu[] = [];
  const f = (async (url: string | URL, init?: RequestInit) => { vus.push({ url: String(url), init: init ?? {} }); return reponse(); }) as typeof fetch;
  return { f, vus };
}
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const trouve = { status: { code: 0, msg: "Success" }, metadata: { music: [{ title: "Titre", artists: [{ name: "A" }, { name: "B" }] }] } };

describe("signatureAcr", () => {
  it("HMAC-SHA1 en base64 de la chaîne du contrat", () => {
    const attendu = createHmac("sha1", SECRET).update(`POST\n/v1/identify\n${CLE}\naudio\n1\n1700000000`).digest("base64");
    expect(signatureAcr(CLE, SECRET, 1700000000)).toBe(attendu);
  });
});

describe("l'hôte", () => {
  it("n'accepte que identify-<région>.acrcloud.com|cn", () => {
    for (const bon of ["identify-banc-ouest-1.acrcloud.com", "identify-banc-nord-1.acrcloud.cn", HOTE]) expect(HOTE_ACR.test(bon), bon).toBe(true);
    for (const mauvais of ["evil.com", "identify-x.acrcloud.com.evil.com", "192.0.2.1", "https://identify-banc-ouest-1.acrcloud.com", "identify-banc-ouest-1.acrcloud.com/v1", "identify-banc-ouest-1.acrcloud.com:8443", "IDENTIFY-BANC.acrcloud.com", "identify-x.acrcloud.com", "xidentify-banc.acrcloud.com", "identify-banc.acrcloud.org"]) {
      expect(HOTE_ACR.test(mauvais), mauvais).toBe(false);
    }
  });

  it("un hôte refusé, une clé ou un secret absent : non réglée, aucun appel", async () => {
    for (const env of [
      { ...ENV, ACRCLOUD_HOST: "evil.com" }, { ...ENV, ACRCLOUD_HOST: "identify-x.acrcloud.com.evil.com" }, { ...ENV, ACRCLOUD_HOST: "192.0.2.1" },
      { ...ENV, ACRCLOUD_HOST: "https://identify-banc.acrcloud.com" }, { ...ENV, ACRCLOUD_HOST: undefined },
      { ...ENV, ACRCLOUD_ACCESS_KEY: "" }, { ...ENV, ACRCLOUD_ACCESS_SECRET: "  " }, {},
    ]) {
      const { f, vus } = faux(() => json(trouve));
      expect(estReglee(env)).toBe(false);
      expect(await identifier(AUDIO, "m4a", { env, fetch: f })).toEqual({ statut: "non_reglee" });
      expect(vus).toHaveLength(0);
    }
    expect(estReglee(ENV)).toBe(true);
  });
});

describe("identifier", () => {
  it("envoie le multipart exact à https://<hôte>/v1/identify", async () => {
    const { f, vus } = faux(() => json(trouve));
    const r = await identifier(AUDIO, "m4a", { env: ENV, fetch: f, maintenant: () => 1_700_000_000_500 });
    expect(r).toEqual({ statut: "trouvee", titre: "Titre", artistes: ["A", "B"] });
    expect(vus).toHaveLength(1);
    expect(vus[0].url).toBe(`https://${HOTE}/v1/identify`);
    expect(vus[0].init.method).toBe("POST");
    expect(vus[0].init.redirect).toBe("error");
    const corps = vus[0].init.body as FormData;
    expect([...corps.keys()].sort()).toEqual(["access_key", "data_type", "sample", "sample_bytes", "signature", "signature_version", "timestamp"]);
    expect(corps.get("access_key")).toBe(CLE);
    expect(corps.get("data_type")).toBe("audio");
    expect(corps.get("signature_version")).toBe("1");
    expect(corps.get("timestamp")).toBe("1700000000");
    expect(corps.get("sample_bytes")).toBe(String(AUDIO.length));
    expect(corps.get("signature")).toBe(signatureAcr(CLE, SECRET, 1700000000));
    const sample = corps.get("sample") as Blob;
    expect(Buffer.from(await sample.arrayBuffer()).equals(AUDIO)).toBe(true);
    // Le secret ne part jamais en clair.
    expect([...corps.values()].filter((v) => typeof v === "string").join("|")).not.toContain(SECRET);
  });

  it("le wav part comme audio/wav", async () => {
    const { f, vus } = faux(() => json(trouve));
    await identifier(AUDIO, "wav", { env: ENV, fetch: f });
    expect(((vus[0].init.body as FormData).get("sample") as Blob).type).toBe("audio/wav");
  });

  it("fait correspondre chaque code d'ACRCloud", async () => {
    const cas: Array<[unknown, string]> = [
      [{ status: { code: 1001 } }, "inconnue"], [{ status: { code: 2004 } }, "inconnue"],
      [{ status: { code: 3003 } }, "limite"], [{ status: { code: 3015 } }, "limite"],
      [{ status: { code: 3001 } }, "indisponible"], [{ status: { code: 3014 } }, "indisponible"],
      [{ status: { code: 3000 } }, "indisponible"], [{ status: { code: "0" } }, "indisponible"], [{}, "indisponible"], [[], "indisponible"],
      [{ status: { code: 0 }, metadata: { music: [] } }, "inconnue"], [{ status: { code: 0 } }, "inconnue"],
      [{ status: { code: 0 }, metadata: { music: [{ title: 42 }] } }, "inconnue"],
    ];
    for (const [corps, statut] of cas) {
      const { f } = faux(() => json(corps));
      expect((await identifier(AUDIO, "m4a", { env: ENV, fetch: f })).statut, JSON.stringify(corps)).toBe(statut);
    }
    // Des artistes mal formés sont ignorés, pas le titre.
    const { f } = faux(() => json({ status: { code: 0 }, metadata: { music: [{ title: "T", artists: [{ name: 3 }, null, { name: "Z" }] }] } }));
    expect(await identifier(AUDIO, "m4a", { env: ENV, fetch: f })).toEqual({ statut: "trouvee", titre: "T", artistes: ["Z"] });
  });

  it("le numéro Deezer du morceau, quand ACRCloud le donne, et seulement des chiffres", async () => {
    const avec = (deezer: unknown) => json({ status: { code: 0 }, metadata: { music: [{ title: "T", artists: [{ name: "A" }], external_metadata: { deezer } }] } });
    const lit = async (deezer: unknown) => identifier(AUDIO, "m4a", { env: ENV, fetch: faux(() => avec(deezer)).f });
    expect(await lit({ track: { id: "3135556" } })).toEqual({ statut: "trouvee", titre: "T", artistes: ["A"], deezer: "3135556" });
    expect(await lit({ track: { id: 3135556 } })).toEqual({ statut: "trouvee", titre: "T", artistes: ["A"], deezer: "3135556" });
    for (const mauvais of [{ track: { id: "../x" } }, { track: { id: "12 34" } }, { track: { id: -5 } }, { track: { id: 1.5 } }, { track: { id: "1".repeat(21) } }, { track: {} }, "3135556", null]) {
      expect(await lit(mauvais), JSON.stringify(mauvais)).toEqual({ statut: "trouvee", titre: "T", artistes: ["A"] });
    }
  });

  it("une réponse trop grosse est coupée en route : indisponible, sans tout lire", async () => {
    // Annoncée trop grosse : refusée sur l'en-tête.
    const annoncee = faux(() => new Response("{}", { status: 200, headers: { "content-length": String(10 * 1024 * 1024) } }));
    expect(await identifier(AUDIO, "m4a", { env: ENV, fetch: annoncee.f })).toEqual({ statut: "indisponible" });
    // Sans en-tête : le flux est arrêté passé 256 Ko, la suite n'est jamais demandée.
    let tires = 0;
    const flux = new ReadableStream<Uint8Array>({ pull(c) { tires++; c.enqueue(new Uint8Array(64 * 1024).fill(32)); } });
    const sansFin = faux(() => new Response(flux, { status: 200 }));
    expect(await identifier(AUDIO, "m4a", { env: ENV, fetch: sansFin.f })).toEqual({ statut: "indisponible" });
    expect(tires).toBeLessThan(10);
  });

  it("JSON illisible, statut HTTP d'erreur, réseau coupé, délai dépassé : indisponible", async () => {
    const illisible = faux(() => new Response("<html>pas du json", { status: 200 }));
    expect(await identifier(AUDIO, "m4a", { env: ENV, fetch: illisible.f })).toEqual({ statut: "indisponible" });
    const http = faux(() => json(trouve, 500));
    expect(await identifier(AUDIO, "m4a", { env: ENV, fetch: http.f })).toEqual({ statut: "indisponible" });
    const coupe = faux(() => { throw new TypeError("fetch failed"); });
    expect(await identifier(AUDIO, "m4a", { env: ENV, fetch: coupe.f })).toEqual({ statut: "indisponible" });
    const lent = (async (_u: string | URL, init?: RequestInit) => new Promise<Response>((_r, rej) => {
      init?.signal?.addEventListener("abort", () => rej(init.signal!.reason));
    })) as typeof fetch;
    const t0 = Date.now();
    expect(await identifier(AUDIO, "m4a", { env: ENV, fetch: lent, delaiMs: 50 })).toEqual({ statut: "indisponible" });
    expect(Date.now() - t0).toBeLessThan(2000);
  });

  it("le secret et la clé n'apparaissent ni dans le journal ni dans un résultat", async () => {
    const journal: string[] = [];
    const log = (l: string) => journal.push(l);
    const resultats: unknown[] = [];
    for (const rep of [() => json({ status: { code: 3001, msg: `bad key ${CLE}` } }), () => json({ status: { code: 3014 } }), () => { throw new Error(`boom ${SECRET}`); }, () => new Response(`x${SECRET}`)]) {
      const { f } = faux(rep);
      resultats.push(await identifier(AUDIO, "m4a", { env: ENV, fetch: f, log }));
    }
    expect(journal.some((l) => l.includes("clé refusée"))).toBe(true);
    const tout = JSON.stringify(resultats) + journal.join("\n");
    expect(tout).not.toContain(SECRET);
    expect(tout).not.toContain(CLE);
  });
});
