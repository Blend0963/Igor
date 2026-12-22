import { afterEach, describe, expect, it, vi } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";

// Tout est inventé.
const ROLES = parseRoles({ roles: [
  { name: "oreille", device: true, talk: true, oreille: true, read: ["light.*"] },
  { name: "telephone", device: true, admin: true, talk: true, phone: "tout", read: ["*"] },
  { name: "muette", device: true, oreille: false, read: ["light.*"] },
] });

let ouvert: Bench | undefined;
afterEach(() => { ouvert?.close(); vi.unstubAllEnvs(); });

function monter(opts: { echec?: boolean; sans?: boolean } = {}) {
  const trace: string[] = [];
  const vocal = {
    ecoute: () => { trace.push("ecoute"); },
    demande: async (t: string) => { trace.push(`demande:${t}`); return undefined; },
    fin: async (q: string, r: string) => { trace.push(`fin:${q}|${r}`); },
    echec: () => { trace.push("echec"); },
    taire: () => { trace.push("taire"); },
    voix: (v: { entend?: boolean; dit?: boolean }) => { trace.push(`voix:${JSON.stringify(v)}`); },
  };
  const askFromDevice = async (_o: string, _d: string, _r: unknown, _t: string, _i: unknown, spoken?: boolean) => {
    trace.push(`ask:spoken=${spoken}`);
    if (opts.echec) throw new Error("panne");
    return { answer: "Il est midi." };
  };
  return { trace, options: { log: () => {}, askFromDevice, ...(opts.sans ? {} : { vocal }) } as never };
}

describe("l'oreille d'Igor : /igor/ecoute et /igor/ask rattachés au mur", () => {
  it("sans signature : refusé, rien n'arrive au mur", async () => {
    const m = monter();
    ouvert = await bench(ROLES, m.options);
    const r = await fetch(`${ouvert.origin}/site/app/igor/ecoute`, { method: "POST", body: "{}" });
    expect(r.status).toBe(401);
    expect((await fetch(`${ouvert.origin}/site/app/igor/ask`, { method: "POST", body: JSON.stringify({ text: "x" }) })).status).toBe(401);
    expect(m.trace).toEqual([]);
  });

  it("le rôle oreille : l'écoute passe au mur, le tour est dit et rattaché (demande puis fin)", async () => {
    const m = monter();
    ouvert = await bench(ROLES, m.options);
    const o = await ouvert.device("oreille");
    expect((await o("POST", "/igor/ecoute", {})).status).toBe(200);
    const r = await o("POST", "/igor/ask", { text: "quelle heure est-il" });
    expect(r.status).toBe(200);
    expect(((await r.json()) as { answer: string }).answer).toBe("Il est midi.");
    expect(m.trace).toEqual(["ecoute", "demande:quelle heure est-il", "ask:spoken=true", "fin:quelle heure est-il|Il est midi."]);
  });

  it("« Igor, tais-toi » à l'oreille : le mur ferme sa réponse, aucun tour d'Igor, aucune page ouverte (0.96.0)", async () => {
    const m = monter();
    ouvert = await bench(ROLES, m.options);
    const o = await ouvert.device("oreille");
    const r = await o("POST", "/igor/ask", { text: "Igor, tais-toi" });
    expect(r.status).toBe(200);
    expect(((await r.json()) as { answer: string }).answer).toBe("");
    expect(m.trace).toEqual(["taire"]);
    const f = await o("POST", "/igor/ask", { text: "chut", flux: true });
    expect(JSON.parse((await f.text()).trim())).toMatchObject({ fin: { answer: "" } });
  });

  it("la réponse en flux dit à l'oreille si l'on peut couper la parole à Igor (réglage couper_parole, lu à chaud)", async () => {
    const m = monter();
    ouvert = await bench(ROLES, m.options);
    const o = await ouvert.device("oreille");
    vi.stubEnv("IGOR_COUPER_PAROLE", "false");
    expect((await o("POST", "/igor/ask", { text: "quelle heure", flux: true })).headers.get("x-igor-couper-parole")).toBe("0");
    vi.stubEnv("IGOR_COUPER_PAROLE", "true");
    const r = await o("POST", "/igor/ask", { text: "quelle heure", flux: true });
    expect(r.headers.get("x-igor-couper-parole")).toBe("1");
    await r.text();
    expect((await o("POST", "/igor/ask", { text: "chut", flux: true })).headers.get("x-igor-couper-parole")).toBe("1");
  });

  it("un autre rôle (téléphone, ou rôle sans le drapeau) ne fait pas passer le mur en écoute ; son tour n'est pas rattaché", async () => {
    const m = monter();
    ouvert = await bench(ROLES, m.options);
    expect((await (await ouvert.device("telephone"))("POST", "/igor/ecoute", {})).status).toBe(403);
    expect((await (await ouvert.device("muette"))("POST", "/igor/ecoute", {})).status).toBe(403);
    expect((await (await ouvert.device("telephone"))("POST", "/igor/ask", { text: "x" })).status).toBe(200);
    expect(m.trace).toEqual(["ask:spoken=false"]);
  });

  it("/igor/voix : l'oreille dit ce qu'elle entend et ce qu'elle dit ; des booléens seulement, rôle oreille seulement", async () => {
    const m = monter();
    ouvert = await bench(ROLES, m.options);
    const o = await ouvert.device("oreille");
    expect((await o("POST", "/igor/voix", { entend: true })).status).toBe(200);
    expect((await o("POST", "/igor/voix", { entend: false, dit: true })).status).toBe(200);
    expect(m.trace).toEqual(['voix:{"entend":true}', 'voix:{"entend":false,"dit":true}']);
    expect((await o("POST", "/igor/voix", {})).status).toBe(400);
    expect((await o("POST", "/igor/voix", { entend: "oui" })).status).toBe(400);
    expect((await o("POST", "/igor/voix", { entend: true, niveau: 0.4 })).status).toBe(400);
    expect((await (await ouvert.device("telephone"))("POST", "/igor/voix", { entend: true })).status).toBe(403);
    expect(m.trace).toHaveLength(2);
  });

  it("/igor/voix pendant un appel : un « vrai » ne passe pas, un « faux » passe toujours (sinon « Igor répond » resterait)", async () => {
    const m = monter();
    ouvert = await bench(ROLES, { ...(m.options as object), appel: { muet: () => true } } as never);
    const o = await ouvert.device("oreille");
    expect((await o("POST", "/igor/voix", { entend: true, dit: false })).status).toBe(200);
    expect((await o("POST", "/igor/voix", { dit: true })).status).toBe(200);
    expect(m.trace).toEqual(['voix:{"dit":false}']);
  });

  it("/igor/voix : 503 sans le branchement du mur", async () => {
    const m = monter({ sans: true });
    ouvert = await bench(ROLES, m.options);
    expect((await (await ouvert.device("oreille"))("POST", "/igor/voix", { entend: true })).status).toBe(503);
  });

  it("un tour qui échoue : 502 et le mur est prévenu", async () => {
    const m = monter({ echec: true });
    ouvert = await bench(ROLES, m.options);
    const o = await ouvert.device("oreille");
    expect((await o("POST", "/igor/ask", { text: "x" })).status).toBe(502);
    expect(m.trace).toEqual(["demande:x", "ask:spoken=true", "echec"]);
  });

  it("sans le branchement du mur : /igor/ecoute répond 503 et /igor/ask marche comme avant", async () => {
    const m = monter({ sans: true });
    ouvert = await bench(ROLES, m.options);
    const o = await ouvert.device("oreille");
    expect((await o("POST", "/igor/ecoute", {})).status).toBe(503);
    expect((await o("POST", "/igor/ask", { text: "x" })).status).toBe(200);
  });

  it("un rôle oreille administrateur ou mur est refusé à la lecture du fichier", () => {
    expect(() => parseRoles({ roles: [{ name: "o", device: true, talk: true, oreille: true, admin: true }] })).toThrow(/oreille/);
    expect(() => parseRoles({ roles: [{ name: "o", device: true, oreille: true }] })).toThrow(/oreille/);
  });
});

describe("l'oreille pendant un appel (site/appel/)", () => {
  it("la réponse de l'appel, sans tour d'Igor ni mur ; pendant l'appel, le mur ne passe pas en écoute", async () => {
    const m = monter();
    const vus: string[] = [];
    const appel = { entendre: (t: string) => { vus.push(t); return t === "oui" ? "" : undefined; }, muet: () => true };
    ouvert = await bench(ROLES, { ...(m.options as object), appel } as never);
    const o = await ouvert.device("oreille");
    expect((await o("POST", "/igor/ecoute", {})).status).toBe(200);
    const r = await o("POST", "/igor/ask", { text: "oui" });
    expect(((await r.json()) as { answer: string }).answer).toBe("");
    expect(m.trace).toEqual([]);
    // Une autre phrase : le tour habituel.
    await o("POST", "/igor/ask", { text: "quelle heure est-il" });
    expect(m.trace).toContain("ask:spoken=true");
    // Le téléphone n'est pas l'oreille : l'appel n'est pas consulté.
    await (await ouvert.device("telephone"))("POST", "/igor/ask", { text: "oui" });
    expect(vus).toEqual(["oui", "quelle heure est-il"]);
  });
});
