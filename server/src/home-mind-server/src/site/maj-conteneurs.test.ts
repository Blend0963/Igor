import { describe, expect, it } from "vitest";
import { createMajConteneurs } from "./maj-conteneurs.js";

const ENV = { PORTAINER_URL: "http://192.168.1.20:9000", PORTAINER_API_KEY: "ptr_abcdefghijklmnop1234" } as NodeJS.ProcessEnv;
const ID = (n: number) => String(n).repeat(12).slice(0, 12).replace(/./g, (_c, i) => "abcdef0123456789"[(n + i) % 16]);

interface Appel { methode: string; chemin: string; cle: string | null; corps?: unknown; redirect?: string }

function faux(o: { statuts?: Record<string, string>; panne?: string[]; refuserRecreation?: boolean } = {}) {
  const appels: Appel[] = [];
  const conts = [
    { Id: ID(1), Names: ["/nextcloud"], Image: "nextcloud:latest", State: "running", Labels: {} },
    { Id: ID(2), Names: ["/vaultwarden"], Image: "vw:1", State: "running", Labels: {} },
    { Id: ID(3), Names: ["/igor"], Image: "igor:0.93", State: "running", Labels: {} },
    { Id: ID(4), Names: ["/igor-geo"], Image: "geo:1", State: "running", Labels: {} },
    { Id: ID(5), Names: ["/portainer"], Image: "portainer/portainer-ce", State: "running", Labels: {} },
    { Id: ID(6), Names: ["/projet-geo-1"], Image: "g", State: "running", Labels: { "com.docker.compose.service": "igor-geo" } },
    { Id: ID(7), Names: ["/arrete"], Image: "x", State: "exited", Labels: {} },
  ];
  const statuts = o.statuts ?? { [ID(1)]: "outdated", [ID(2)]: "updated", [ID(3)]: "outdated", [ID(4)]: "outdated", [ID(6)]: "outdated" };
  const fetcher = (async (u: string, init?: RequestInit) => {
    const chemin = new URL(u).pathname;
    appels.push({ methode: init?.method ?? "GET", chemin, cle: (init?.headers as Record<string, string>)["X-API-Key"] ?? null, redirect: init?.redirect, ...(init?.body ? { corps: JSON.parse(String(init.body)) } : {}) });
    const rep = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { "content-type": "application/json" } });
    if (o.panne?.includes(chemin)) return rep({}, 500);
    if (chemin === "/api/endpoints") return rep([{ Id: 1, Name: "local", Status: 1 }, { Id: 2, Name: "eteint", Status: 2 }]);
    if (chemin === "/api/endpoints/1/docker/containers/json") return rep(conts);
    const st = /^\/api\/docker\/1\/containers\/([0-9a-f]{12})\/image_status$/.exec(chemin);
    if (st) return rep({ Status: statuts[st[1]] ?? "updated", Message: "" });
    if (/^\/api\/docker\/1\/containers\/[0-9a-f]{12}\/recreate$/.test(chemin)) return o.refuserRecreation ? rep({ message: "non" }, 500) : rep({ Id: "nouveau" });
    return rep({}, 404);
  }) as unknown as typeof fetch;
  return { appels, fetcher };
}

describe("les conteneurs à mettre à jour, par Portainer", () => {
  it("non réglé : rien, et aucune demande", async () => {
    const f = faux();
    for (const env of [{}, { PORTAINER_URL: "http://192.168.1.20:9000" }, { PORTAINER_API_KEY: ENV.PORTAINER_API_KEY }, { ...ENV, PORTAINER_URL: "http://portainer.exemple.org" }, { ...ENV, PORTAINER_URL: "https://203.0.113.9:9443" }, { ...ENV, PORTAINER_API_KEY: "court" }] as NodeJS.ProcessEnv[]) {
      const m = createMajConteneurs({ env, fetcher: f.fetcher });
      expect(m.configure()).toBe(false);
      expect(await m.liste()).toEqual([]);
      expect(await m.installer("ct:1:nextcloud")).toMatchObject({ ok: false, status: 503 });
    }
    expect(f.appels).toEqual([]);
  });

  it("liste ceux dont l'image est en retard, jamais igor, igor-geo (même composé) ni Portainer ; la clé part dans X-API-Key, sans redirection", async () => {
    const f = faux();
    const m = createMajConteneurs({ env: ENV, fetcher: f.fetcher });
    expect(m.configure()).toBe(true);
    expect(await m.liste()).toEqual([{ id: "ct:1:nextcloud", nom: "nextcloud", de: "nextcloud:latest", a: "nouvelle image", etat: "dispo" }]);
    const statuts = f.appels.filter((a) => a.chemin.endsWith("image_status")).map((a) => a.chemin);
    expect(statuts.sort()).toEqual([ID(1), ID(2)].sort().map((i) => `/api/docker/1/containers/${i}/image_status`));
    expect(f.appels.every((a) => a.cle === ENV.PORTAINER_API_KEY && a.redirect === "manual")).toBe(true);
    // Un environnement éteint n'est pas lu.
    expect(f.appels.some((a) => a.chemin.includes("/endpoints/2/"))).toBe(false);
  });

  it("la lecture est gardée 30 min ; une panne de Portainer donne une liste vide sans rien casser", async () => {
    let t = 0;
    const f = faux();
    const m = createMajConteneurs({ env: ENV, fetcher: f.fetcher, now: () => t });
    await m.liste();
    const n = f.appels.length;
    await m.liste();
    expect(f.appels).toHaveLength(n);
    t = 30 * 60_000;
    await m.liste();
    expect(f.appels.length).toBeGreaterThan(n);
    const p = createMajConteneurs({ env: ENV, fetcher: faux({ panne: ["/api/endpoints"] }).fetcher });
    expect(await p.liste()).toEqual([]);
  });

  it("installer : seulement un conteneur listé ; recrée avec tirage de l'image, retrouvé par son nom ; puis « fait »", async () => {
    const f = faux();
    const m = createMajConteneurs({ env: ENV, fetcher: f.fetcher });
    await m.liste();
    expect(await m.installer("ct:1:vaultwarden")).toMatchObject({ ok: false, status: 409 });
    expect(await m.installer("ct:1:igor")).toMatchObject({ ok: false });
    expect(await m.installer("pas un id")).toMatchObject({ ok: false, status: 400 });
    expect(await m.installer("ct:1:../x")).toMatchObject({ ok: false, status: 400 });
    expect(await m.installer("ct:1:nextcloud")).toEqual({ ok: true });
    const rec = f.appels.filter((a) => a.methode === "POST");
    expect(rec).toEqual([expect.objectContaining({ chemin: `/api/docker/1/containers/${ID(1)}/recreate`, corps: { PullImage: true } })]);
    expect((await m.liste())).toEqual([{ id: "ct:1:nextcloud", nom: "nextcloud", de: "nextcloud:latest", a: "nouvelle image", etat: "fait" }]);
  });

  it("une recréation refusée par Portainer : 502, la ligne reste avec « erreur »", async () => {
    const m = createMajConteneurs({ env: ENV, fetcher: faux({ refuserRecreation: true }).fetcher });
    await m.liste();
    expect(await m.installer("ct:1:nextcloud")).toMatchObject({ ok: false, status: 502 });
    expect((await m.liste())[0]).toMatchObject({ id: "ct:1:nextcloud", etat: "erreur" });
  });

  it("le journal ne dit jamais la clé ni l'adresse", async () => {
    const lignes: string[] = [];
    const m = createMajConteneurs({ env: ENV, fetcher: faux({ refuserRecreation: true }).fetcher, log: (l) => lignes.push(l) });
    await m.liste();
    await m.installer("ct:1:nextcloud");
    const tout = lignes.join("\n");
    expect(tout).toContain("nextcloud");
    expect(tout).not.toContain(ENV.PORTAINER_API_KEY!);
    expect(tout).not.toContain("192.168");
  });
});
