import { afterEach, describe, expect, it } from "vitest";
import { API_CATALOGUE, ApisIgor, detailSur, mountApisIgor, presencesCarte, presencesCoeur, vueApi } from "./api-catalogue.js";
import { banc, type Banc } from "./coeur-test-kit.js";

const TEL = "aaaaaaaaaaaaaaaaaaaaaaaa";
const TEL_LEA = "bbbbbbbbbbbbbbbbbbbbbbbb";
const AUTORADIO = "cccccccccccccccccccccccc";
const SANS_PROPRIO = "eeeeeeeeeeeeeeeeeeeeeeee";
const CLE = "k".repeat(40);

const geoFaux = (keys: Array<{ name: string; set: boolean }>, test?: Record<string, unknown>) => {
  const appels: string[] = [];
  return {
    appels,
    enabled: true,
    internal: async (_m: string, path: string) => {
      appels.push(path);
      if (path === "/geo/internal/keys") return { status: 200, body: { ok: true, keys } };
      return { status: 200, body: { ok: true, apis: test ?? {} } };
    },
  };
};

describe("le catalogue des API", () => {
  it("chaque API a un id unique, un lieu connu et au moins une fonction", () => {
    const ids = API_CATALOGUE.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const a of API_CATALOGUE) {
      expect(["reglages", "carte", "maison"]).toContain(a.ou);
      expect(a.fonctions.length).toBeGreaterThan(0);
    }
  });

  it("présences : réglée veut dire non vide ; Mapbox avec l'un des deux jetons ; Nextcloud avec les trois", () => {
    expect(presencesCoeur({ MISTRAL_API_KEY: "  ", HA_URL: "http://x", HA_TOKEN: "t" })).toMatchObject({ mistral: false, homeassistant: true, son: false });
    const c = presencesCarte([{ name: "mapbox_public_token", set: true }, { name: "nextcloud_url", set: true }, { name: "nextcloud_user", set: true }]);
    expect(c).toMatchObject({ mapbox: true, nextcloud: false, here: false });
  });

  it("une fonction est active si l'API est présente et que son dernier essai n'a pas échoué", () => {
    const d = API_CATALOGUE.find((a) => a.id === "here")!;
    expect(vueApi(d, true, null).fonctions.every((f) => f.active)).toBe(true);
    expect(vueApi(d, true, { ok: false, ms: null, detail: "injoignable", a: 1 }).fonctions.every((f) => !f.active)).toBe(true);
    expect(vueApi(d, false, { ok: true, ms: 5, detail: "OK", a: 1 })).toMatchObject({ present: false, essai: null });
  });

  it("detail : seulement les phrases fermées, jamais le texte d'un fournisseur", () => {
    expect(detailSur("OK")).toBe("OK");
    expect(detailSur("HTTP 500")).toBe("HTTP 500");
    expect(detailSur("invalid key sk-123 at https://x")).toBe("réponse illisible");
    expect(detailSur(42)).toBe("réponse illisible");
  });
});

describe("état et essais", () => {
  it("l'état n'appelle rien dehors ; les clés de la carte viennent d'igor-geo", async () => {
    const geo = geoFaux([{ name: "here_key", set: true }]);
    let fetches = 0;
    const apis = new ApisIgor({ geo, env: { MISTRAL_API_KEY: CLE }, fetch: (async () => { fetches++; return new Response(""); }) as typeof fetch, log: () => {} });
    const r = await apis.etat("device:x|t");
    expect(fetches).toBe(0);
    expect(geo.appels).toEqual(["/geo/internal/keys"]);
    expect(r.v).toBe(1);
    expect(r.apis.find((a) => a.id === "here")).toMatchObject({ present: true, essai: null });
    expect(r.apis.find((a) => a.id === "mistral")).toMatchObject({ present: true });
    expect(r.apis.find((a) => a.id === "tomtom")).toMatchObject({ present: false });
  });

  it("l'essai : Mistral 401 → clé refusée, la maison lue, la carte d'igor-geo nettoyée, la clé jamais rendue", async () => {
    const geo = geoFaux([{ name: "here_key", set: true }, { name: "traffic_key", set: true }], {
      here: { present: true, ok: true, ms: 120, detail: "OK" },
      tomtom: { present: true, ok: false, ms: null, detail: "Forbidden: key " + CLE },
    });
    const vus: Array<{ url: string; auth: string | null }> = [];
    const f = (async (url: string, init: RequestInit) => {
      vus.push({ url, auth: new Headers(init.headers).get("authorization") });
      return new Response("{\"message\":\"Unauthorized\"}", { status: 401 });
    }) as unknown as typeof fetch;
    const apis = new ApisIgor({ geo, ha: { states: async () => [] }, env: { MISTRAL_API_KEY: CLE, HA_URL: "http://ha", HA_TOKEN: "t", SEARXNG_URL: "http://s" }, fetch: f, log: () => {} });
    const r = await apis.essayer("device:x|t");
    expect(vus).toEqual([{ url: "https://api.mistral.ai/v1/models", auth: `Bearer ${CLE}` }]);
    const par = (id: string) => r.apis.find((a) => a.id === id)!;
    expect(par("mistral").essai).toMatchObject({ ok: false, detail: "clé refusée (401)" });
    expect(par("mistral").fonctions.every((x) => !x.active)).toBe(true);
    expect(par("homeassistant").essai).toMatchObject({ ok: true, detail: "OK" });
    expect(par("here").essai).toMatchObject({ ok: true, ms: 120, detail: "OK" });
    expect(par("tomtom").essai).toMatchObject({ ok: false, detail: "réponse illisible" });
    expect(par("searxng").essai).toMatchObject({ ok: null, detail: "non essayé" });
    expect(JSON.stringify(r)).not.toContain(CLE);
    expect(JSON.stringify(r)).not.toContain("http://");
  });

  it("une panne réseau dit « injoignable »", async () => {
    const apis = new ApisIgor({ env: { MISTRAL_API_KEY: CLE }, fetch: (async () => { throw new TypeError("fetch failed 10.0.0.1"); }) as typeof fetch, log: () => {} });
    const r = await apis.essayer("x");
    expect(r.apis.find((a) => a.id === "mistral")!.essai).toMatchObject({ ok: false, ms: null, detail: "injoignable" });
  });
});

describe("les routes", () => {
  let b: Banc | undefined;
  afterEach(() => b?.close());
  const monter = (proprio?: string, lignes: string[] = []) => banc((router, porte) => {
    if (porte !== "app") return;
    const apis = new ApisIgor({ geo: geoFaux([]), env: {}, fetch: (async () => new Response("")) as typeof fetch, log: () => {} });
    mountApisIgor(router, apis, { proprietaire: () => proprio, log: (l) => lignes.push(l) });
  });

  it("le téléphone administrateur de son propriétaire lit et essaie ; 6 essais par heure", async () => {
    b = await monter("camille");
    const g = await b.app("GET", "/api", TEL);
    expect(g.status).toBe(200);
    expect(g.headers.get("cache-control")).toBe("no-store");
    expect(((await g.json()) as { apis: unknown[] }).apis.length).toBe(API_CATALOGUE.length);
    for (let i = 0; i < 6; i++) expect((await b.app("POST", "/api/essai", TEL)).status).toBe(200);
    expect((await b.app("POST", "/api/essai", TEL)).status).toBe(429);
  });

  it("refusé : l'autoradio, un téléphone sans propriétaire, le téléphone d'une autre personne que le propriétaire d'Igor", async () => {
    const lignes: string[] = [];
    b = await monter("camille", lignes);
    expect((await b.app("GET", "/api", AUTORADIO)).status).toBe(403);
    expect((await b.app("GET", "/api", SANS_PROPRIO)).status).toBe(403);
    expect((await b.app("GET", "/api", TEL_LEA)).status).toBe(403);
    expect((await b.app("POST", "/api/essai", TEL_LEA)).status).toBe(403);
    expect(lignes.filter((l) => l.includes("REFUSÉ")).length).toBe(4);
  });
});
