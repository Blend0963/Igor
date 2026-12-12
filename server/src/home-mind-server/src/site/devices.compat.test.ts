import { createHash, createPublicKey, createVerify } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { signingString } from "./devices.js";

// Essai croisé : la signature fabriquée par l'agent du mur (Python, ear/igor_mur/signature.py)
// doit être acceptée par la vérification du site. La fixture se régénère avec REGENERER=1
// (python3 -m pytest -q ear/tests/test_mur_signature.py), jamais à la main.
const FIXTURE = fileURLToPath(new URL("../../../../../ear/tests/fixtures/mur-signature.json", import.meta.url));

interface Fixture { publicKey: string; deviceId: string; method: string; host: string; url: string; time: number; nonce: string; body: string; signature: string }
const f = JSON.parse(readFileSync(FIXTURE, "utf8")) as Fixture;

function bodyHash(body: string): string {
  return createHash("sha256").update(body).digest("hex");
}

function accepte(over: Partial<Fixture> = {}): boolean {
  const r = { ...f, ...over };
  const key = createPublicKey({ key: Buffer.from(r.publicKey, "base64"), format: "der", type: "spki" });
  const text = signingString({ deviceId: r.deviceId, method: r.method, host: r.host, url: r.url, time: r.time, nonce: r.nonce, bodyHash: bodyHash(r.body) });
  return createVerify("sha256").update(text).verify(key, Buffer.from(r.signature, "base64"));
}

describe("signature de l'agent du mur (Python) lue par le site", () => {
  it("la clé est une P-256 en SPKI", () => {
    const key = createPublicKey({ key: Buffer.from(f.publicKey, "base64"), format: "der", type: "spki" });
    expect(key.asymmetricKeyType).toBe("ec");
    expect(key.asymmetricKeyDetails?.namedCurve).toBe("prime256v1");
  });

  it("le nonce et l'identifiant ont la forme que le site exige", () => {
    expect(f.nonce).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(f.deviceId).toMatch(/^[0-9a-f]{24}$/);
  });

  it("la signature est acceptée par la vérification du site", () => {
    expect(accepte()).toBe(true);
  });

  it("l'hôte est comparé en minuscules, comme côté Python", () => {
    expect(accepte({ host: f.host.toUpperCase() })).toBe(true);
  });

  it("un champ changé la rend fausse", () => {
    expect(accepte({ url: "/site/app/autre" })).toBe(false);
    expect(accepte({ time: f.time + 1 })).toBe(false);
    expect(accepte({ body: "{}" })).toBe(false);
    expect(accepte({ method: "GET" })).toBe(false);
  });
});
