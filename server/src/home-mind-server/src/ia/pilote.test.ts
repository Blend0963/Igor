import { describe, expect, it } from "vitest";
import { BRIQUES_PILOTE, ClientPilote, clientPiloteDepuisEnv, ErreurPilote, lireEtatPilote, PILOTE_DELAI_MS } from "./pilote.js";

type Appel = { url: string; init: RequestInit };
function fauxFetch(reponse: () => Response | Promise<Response>): { f: typeof fetch; appels: Appel[] } {
  const appels: Appel[] = [];
  const f = (async (url: string | URL, init?: RequestInit) => {
    appels.push({ url: String(url), init: init ?? {} });
    return reponse();
  }) as typeof fetch;
  return { f, appels };
}
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });

describe("igor-pilote : le client", () => {
  it("la liste blanche du contrat", () => {
    expect([...BRIQUES_PILOTE]).toEqual(["oreille", "mains", "parole", "recherche", "aec", "empreinte", "detection"]);
    expect(PILOTE_DELAI_MS).toBeLessThanOrEqual(3000);
  });

  it("GET /etat avec la clé en Bearer, sans redirection ; les briques absentes sont « non installée »", async () => {
    const { f, appels } = fauxFetch(() => json({ briques: { parole: { installee: true, actif: true, repond: true, ms: 498, carte_mo: 5120 }, inconnue: { installee: true } } }));
    const c = new ClientPilote({ base: "http://10.0.0.9:8190/", cle: "XXX", fetch: f });
    const e = await c.etat();
    expect(appels[0].url).toBe("http://10.0.0.9:8190/etat");
    expect(appels[0].init.method).toBe("GET");
    expect(appels[0].init.redirect).toBe("error");
    expect((appels[0].init.headers as Record<string, string>).Authorization).toBe("Bearer XXX");
    expect(e.parole).toEqual({ installee: true, actif: true, repond: true, ms: 498, carte_mo: 5120 });
    expect(e.mains).toEqual({ installee: false, actif: false, repond: false, ms: null, carte_mo: null });
    expect(Object.keys(e)).toEqual([...BRIQUES_PILOTE]);
  });

  it("sans clé : aucun en-tête Authorization", async () => {
    const { f, appels } = fauxFetch(() => json({ briques: {} }));
    await new ClientPilote({ base: "http://10.0.0.9:8190", fetch: f }).etat();
    expect((appels[0].init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("POST /brique/<nom> {actif} ; un nom hors liste est refusé sans appel", async () => {
    const { f, appels } = fauxFetch(() => json({ ok: true }));
    const c = new ClientPilote({ base: "http://10.0.0.9:8190", cle: "XXX", fetch: f });
    await c.brique("parole", false);
    expect(appels[0].url).toBe("http://10.0.0.9:8190/brique/parole");
    expect(appels[0].init.method).toBe("POST");
    expect(JSON.parse(String(appels[0].init.body))).toEqual({ actif: false });
    await expect(c.brique("../etat" as never, true)).rejects.toBeInstanceOf(ErreurPilote);
    expect(appels).toHaveLength(1);
  });

  it("un refus, une réponse illisible ou trop grosse, un délai dépassé : ErreurPilote", async () => {
    await expect(new ClientPilote({ base: "http://10.0.0.9:8190", fetch: fauxFetch(() => json({}, 401)).f }).etat()).rejects.toBeInstanceOf(ErreurPilote);
    await expect(new ClientPilote({ base: "http://10.0.0.9:8190", fetch: fauxFetch(() => new Response("pas du json")).f }).etat()).rejects.toBeInstanceOf(ErreurPilote);
    await expect(new ClientPilote({ base: "http://10.0.0.9:8190", fetch: fauxFetch(() => new Response("x".repeat(70_000))).f }).etat()).rejects.toBeInstanceOf(ErreurPilote);
    const lent = ((_u: unknown, init?: RequestInit) => new Promise<Response>((_r, rej) => init?.signal?.addEventListener("abort", () => rej(new Error("abort"))))) as typeof fetch;
    await expect(new ClientPilote({ base: "http://10.0.0.9:8190", fetch: lent, delaiMs: 20 }).etat()).rejects.toBeInstanceOf(ErreurPilote);
  });

  it("lireEtatPilote garde les types attendus seulement", () => {
    const e = lireEtatPilote({ briques: { mains: { installee: "oui", actif: true, repond: 1, ms: -3, carte_mo: "x" } } })!;
    expect(e.mains).toEqual({ installee: false, actif: true, repond: false, ms: null, carte_mo: null });
    expect(lireEtatPilote(null)).toBeUndefined();
    expect(lireEtatPilote({ briques: [] })).toBeUndefined();
  });

  it("depuis l'environnement : adresse privée seulement, clé du modèle local", () => {
    expect(clientPiloteDepuisEnv({})).toBeUndefined();
    expect(clientPiloteDepuisEnv({ IGOR_PILOTE_URL: "http://pilote.example.org:8190" })).toBeUndefined();
    const c = clientPiloteDepuisEnv({ IGOR_PILOTE_URL: "http://192.168.1.40:8190", LOCAL_LLM_KEY: "XXX" });
    expect(c).toBeInstanceOf(ClientPilote);
  });
});
