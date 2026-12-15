import { describe, expect, it } from "vitest";
import { SessionsMur } from "./mur-session.js";

const A = "a".repeat(24), B = "b".repeat(24);
const BASE64URL_32 = /^[A-Za-z0-9_-]{43}$/;

function horloge() {
  let t = 1_000_000;
  return { now: () => t, avance: (ms: number) => { t += ms; } };
}

describe("SessionsMur", () => {
  it("le jeton : 32 octets en base64url, un seul usage", () => {
    const s = new SessionsMur();
    const j = s.lien(A);
    expect(j).toMatch(BASE64URL_32);
    const o = s.ouvrir(j)!;
    expect(o.deviceId).toBe(A);
    expect(o.cookie).toMatch(BASE64URL_32);
    expect(o.cookie).not.toBe(j);
    expect(s.ouvrir(j)).toBeUndefined();
  });

  it("le jeton expire à 60 s", () => {
    const h = horloge();
    const s = new SessionsMur({ now: h.now });
    const j1 = s.lien(A), j2 = s.lien(A);
    h.avance(59_999);
    expect(s.ouvrir(j1)?.deviceId).toBe(A);
    h.avance(1);
    expect(s.ouvrir(j2)).toBeUndefined();
  });

  it("le cookie dit l'appareil, et expire à 15 min", () => {
    const h = horloge();
    const s = new SessionsMur({ now: h.now });
    const { cookie } = s.ouvrir(s.lien(A))!;
    expect(s.qui(cookie)).toBe(A);
    h.avance(15 * 60_000 - 1);
    expect(s.qui(cookie)).toBe(A);
    h.avance(1);
    expect(s.qui(cookie)).toBeUndefined();
  });

  it("renouveler donne un nouveau cookie de 15 min ; l'ancien vaut encore une minute, sans se renouveler", () => {
    const h = horloge();
    const s = new SessionsMur({ now: h.now });
    const { cookie } = s.ouvrir(s.lien(A))!;
    h.avance(10 * 60_000);
    const neuf = s.renouveler(cookie)!;
    expect(neuf).toMatch(BASE64URL_32);
    expect(neuf).not.toBe(cookie);
    expect(s.qui(cookie)).toBe(A);
    expect(s.renouveler(cookie)).toBeUndefined();
    h.avance(60_001);
    expect(s.qui(cookie)).toBeUndefined();
    h.avance(13 * 60_000);
    expect(s.qui(neuf)).toBe(A);
  });

  it("un cookie expiré ne se renouvelle pas", () => {
    const h = horloge();
    const s = new SessionsMur({ now: h.now });
    const { cookie } = s.ouvrir(s.lien(A))!;
    h.avance(15 * 60_000);
    expect(s.renouveler(cookie)).toBeUndefined();
  });

  it("oublier retire les jetons et les cookies d'un appareil, pas ceux d'un autre", () => {
    const s = new SessionsMur();
    const ca = s.ouvrir(s.lien(A))!.cookie, ja = s.lien(A);
    const cb = s.ouvrir(s.lien(B))!.cookie;
    s.oublier(A);
    expect(s.qui(ca)).toBeUndefined();
    expect(s.ouvrir(ja)).toBeUndefined();
    expect(s.qui(cb)).toBe(B);
  });

  it("un jeton ne sert pas de cookie, ni l'inverse", () => {
    const s = new SessionsMur();
    const j = s.lien(A);
    expect(s.qui(j)).toBeUndefined();
    const { cookie } = s.ouvrir(j)!;
    expect(s.ouvrir(cookie)).toBeUndefined();
  });

  it("refuse ce qui n'a pas la forme, sans lever", () => {
    const s = new SessionsMur();
    for (const x of ["", "x", "a".repeat(500), "../..", undefined as unknown as string, 42 as unknown as string]) {
      expect(s.qui(x)).toBeUndefined();
      expect(s.ouvrir(x)).toBeUndefined();
      expect(s.renouveler(x)).toBeUndefined();
    }
  });

  it("borne la mémoire : peu de jetons et de sessions par appareil", () => {
    const s = new SessionsMur();
    const jetons = Array.from({ length: 20 }, () => s.lien(A));
    // Les plus anciens sont tombés, le dernier sert.
    expect(s.ouvrir(jetons[0])).toBeUndefined();
    expect(s.ouvrir(jetons[19])?.deviceId).toBe(A);
    const cookies = Array.from({ length: 20 }, () => s.ouvrir(s.lien(A))!.cookie);
    expect(s.qui(cookies[0])).toBeUndefined();
    expect(s.qui(cookies[19])).toBe(A);
  });

  it("ne garde que des empreintes, jamais le jeton ni le cookie en clair", () => {
    const s = new SessionsMur();
    const j = s.lien(A);
    const { cookie } = s.ouvrir(s.lien(A))!;
    const dedans = JSON.stringify([...((s as unknown as { jetons: Map<string, unknown> }).jetons.keys())]) + JSON.stringify([...((s as unknown as { cookies: Map<string, unknown> }).cookies.keys())]);
    expect(dedans).not.toContain(j);
    expect(dedans).not.toContain(cookie);
  });
});
