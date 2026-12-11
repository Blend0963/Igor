/**
 * `GET /site/app/moment` (contrat § 4.3) : même droit que la météo, le paquet de la personne.
 */
import { afterEach, describe, expect, it } from "vitest";
import { banc, type Banc } from "../coeur-test-kit.js";
import { mountMoment } from "./route.js";
import type { Paquet } from "./moteur.js";

const TEL = "aaaaaaaaaaaaaaaaaaaaaaaa", AUTORADIO = "cccccccccccccccccccccccc", SANS_PROPRIO = "eeeeeeeeeeeeeeeeeeeeeeee";

describe("GET /site/app/moment", () => {
  let b: Banc | undefined;
  afterEach(() => { b?.close(); b = undefined; });

  it("le paquet du propriétaire de l'appareil ; refus aux autres rôles ; rien au navigateur", async () => {
    const demandes: string[] = [];
    b = await banc((router, porte) => mountMoment(router, {
      moments: () => ({ pour: async (p: string) => { demandes.push(p); return { v: 1, a: 5, liste: [] } as Paquet; } }),
      proprietaire: () => "camille", log: () => {},
    }, porte));
    const r = await b.app("GET", "/moment", TEL);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ v: 1, a: 5, liste: [] });
    expect(demandes).toEqual(["camille"]);
    expect((await b.app("GET", "/moment", AUTORADIO)).status).toBe(403);
    expect((await b.app("GET", "/moment", SANS_PROPRIO)).status).toBe(403);
    expect((await b.site("GET", "/moment", "camille", "admins")).status).toBe(404);
  });

  it("sans moteur → 503 ; quota → 429", async () => {
    b = await banc((router, porte) => mountMoment(router, { moments: () => undefined, proprietaire: () => "camille", log: () => {}, parMinute: 1 }, porte));
    const r = await b.app("GET", "/moment", TEL);
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ ok: false, error: "non réglé" });
    expect((await b.app("GET", "/moment", TEL)).status).toBe(429);
  });
});
