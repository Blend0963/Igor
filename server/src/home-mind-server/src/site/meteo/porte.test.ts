/**
 * La météo et le moment par la vraie porte des applications (`createAppRouter` : garde d'adresse,
 * signature, corps bruts, `X-HTTP-Method-Override`), comme `coeur.monter` les branche. igor-geo et
 * Home Assistant simulés ; tout est inventé.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createHash, createSign, generateKeyPairSync, randomBytes } from "node:crypto";
import { parseRoles } from "../roles.js";
import { DeviceRegistry, signingString } from "../devices.js";
import { createAppRouter } from "../app-router.js";
import { mountMeteo } from "./routes.js";
import { LieuxMeteo } from "./lieux.js";
import { ServiceMeteo } from "./service.js";
import { reponseComplete } from "./banc-meteo.js";
import { mountMoment } from "../moments/route.js";

const HOST = "igor.example";
const ROLES = parseRoles({ roles: [{ name: "telephone", device: true, admin: true, phone: "tout", read: ["light.*"] }] });

function pair() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  return {
    spki: publicKey.export({ format: "der", type: "spki" }).toString("base64"),
    sign: (text: string) => createSign("sha256").update(text).sign(privateKey).toString("base64"),
  };
}

describe("la météo par la porte des applications", () => {
  let server: Server, origin = "";
  const now = 2_000_000_000_000;
  const registry = new DeviceRegistry({ now: () => now, startedAt: now - 3_600_000, isDeviceRole: (r) => ROLES.some((x) => x.name === r && x.device) });
  const appels: string[] = [];
  const resumes: Array<[string, number]> = [];
  let dev: { id: string; key: ReturnType<typeof pair> };

  const requete = (signe: string, envoie: string, chemin: string, body?: unknown, en: Record<string, string> = {}) => {
    const text = body === undefined ? "" : JSON.stringify(body);
    const nonce = randomBytes(12).toString("hex");
    const bodyHash = createHash("sha256").update(text).digest("hex");
    const signature = dev.key.sign(signingString({ deviceId: dev.id, method: signe, host: HOST, url: `/site/app${chemin}`, time: now, nonce, bodyHash }));
    return fetch(origin + "/site/app" + chemin, {
      method: envoie,
      headers: { "x-igor-device": dev.id, "x-igor-time": String(now), "x-igor-nonce": nonce, "x-igor-signature": signature, ...(body === undefined ? {} : { "content-type": "application/json" }), ...en },
      body: body === undefined ? undefined : text,
    });
  };

  beforeAll(async () => {
    const etats = async () => [{ entity_id: "zone.home", state: "0", attributes: { latitude: 45, longitude: 5 }, last_changed: "", last_updated: "" }];
    const service = new ServiceMeteo({
      geo: { enabled: true, internal: async (_m: "GET" | "POST", chemin: string) => {
        appels.push(chemin);
        return chemin.startsWith("/geo/weather/lieux") ? { status: 200, body: { ok: true, lieux: [{ nom: "Annecy", detail: "France", lat: 45.9, lon: 6.13 }] } } : { status: 200, body: reponseComplete() };
      } },
      etats,
    });
    const lieux = new LieuxMeteo({});
    const app = express();
    app.use("/site/app", createAppRouter({
      roles: ROLES, trustedProxies: ["127.0.0.1"], devices: registry, ha: { states: etats, call: async () => undefined }, host: HOST, now: () => now, log: () => undefined,
      coeur: (router) => {
        mountMeteo(router, { service: () => service, lieux, proprietaire: () => "proprietaire", log: () => {} }, "app");
        mountMoment(router, {
          moments: () => ({ pour: async () => ({ v: 2 as const, a: now, liste: [], meteo: null, cases: [] }), recevoirResume: (d, r) => { resumes.push([d.owner ?? "", r.batterie]); } }),
          proprietaire: () => "proprietaire", log: () => {},
        }, "app");
      },
    }));
    server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const key = pair();
    const { code } = registry.createCode("telephone", "Téléphone");
    const made = (await (await fetch(origin + "/site/app/pair", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, publicKey: key.spki }) })).json()) as { deviceId: string };
    dev = { id: made.deviceId, key };
    registry.confirm(dev.id, "proprietaire");
  });
  afterAll(() => server.close());

  it("Ici, Maison, un lieu enregistré, la recherche et le moment passent la garde et la signature", async () => {
    const ici = await requete("GET", "GET", "/meteo?lieu=ici&lat=45.0018&lon=5");
    expect(ici.status).toBe(200);
    expect(await ici.json()).toMatchObject({ v: 1, lieu: { id: "ici", nom: "Ici" }, procheMaison: true });
    expect((await requete("GET", "GET", "/meteo?lieu=maison")).status).toBe(200);
    const ajout = await requete("POST", "POST", "/meteo/lieux", { nom: "Chalet", lat: 45.92, lon: 6.87 });
    expect(ajout.status).toBe(200);
    const { id } = (await ajout.json()) as { id: string };
    expect((await requete("GET", "GET", `/meteo?lieu=${id}`)).status).toBe(200);
    expect(await (await requete("GET", "GET", "/meteo/lieux")).json()).toEqual({ lieux: [{ id, nom: "Chalet" }] });
    // Une application sans DELETE l'envoie en POST avec X-HTTP-Method-Override, la méthode voulue signée.
    expect((await requete("DELETE", "POST", `/meteo/lieux/${id}`, undefined, { "x-http-method-override": "DELETE" })).status).toBe(200);
    expect(await (await requete("GET", "GET", "/meteo/lieux")).json()).toEqual({ lieux: [] });
    expect((await requete("GET", "GET", "/meteo/chercher?q=Anne%20cy")).status).toBe(200);
    expect(await (await requete("GET", "GET", "/moment")).json()).toEqual({ v: 2, a: now, liste: [], meteo: null, cases: [] });
    // Le résumé du téléphone, signé, lu sous sa propre limite (4 Ko : 413 au-delà).
    const resume = { v: 1, batterie: 40, enCharge: true, casque: false, agendaPose: true, messages: [], position: { lat: 45.0018, lon: 5 } };
    expect(await (await requete("POST", "POST", "/resume", resume)).json()).toEqual({ ok: true });
    expect(resumes).toEqual([["proprietaire", 40]]);
    expect((await requete("POST", "POST", "/resume", { ...resume, bourrage: "x".repeat(5000) })).status).toBe(413);
    expect(appels).toContain("/geo/weather/complete?lat=45&lon=5");
    // Sans signature : refusé avant tout.
    expect((await fetch(origin + "/site/app/meteo?lieu=maison")).status).toBe(401);
  });

  // L'application signe le chemin tel qu'elle l'envoie, encodé (OkHttp encode aussi l'apostrophe en %27 ;
  // une apostrophe laissée telle quelle serait ré-encodée en route et la signature ne correspondrait plus).
  it("la recherche avec un q encodé tel que l'application le signe (accents, %20, apostrophe) arrive décodée à igor-geo", async () => {
    for (const [encode, attendu] of [
      ["Saint-%C3%89tienne", "Saint-Étienne"],
      ["L%27Isle-sur-la-Sorgue", "L'Isle-sur-la-Sorgue"],
      ["Villeneuve%20d%27Ascq", "Villeneuve d'Ascq"],
      ["Ch%C3%A2teau%20d%E2%80%99Oex", "Château d’Oex"],
    ] as const) {
      appels.length = 0;
      const r = await requete("GET", "GET", `/meteo/chercher?q=${encode}`);
      expect([encode, r.status]).toEqual([encode, 200]);
      expect(await r.json()).toMatchObject({ ok: true, lieux: [{ nom: "Annecy" }] });
      expect(appels).toHaveLength(1);
      const vers = new URL(appels[0]!, "http://geo.invalid");
      expect(vers.pathname).toBe("/geo/weather/lieux");
      expect(vers.searchParams.get("q")).toBe(attendu);
    }
    // Le même chemin signé autrement (non encodé) ne passe pas : la signature porte le chemin exact.
    const nonce = randomBytes(12).toString("hex");
    const bodyHash = createHash("sha256").update("").digest("hex");
    const signature = dev.key.sign(signingString({ deviceId: dev.id, method: "GET", host: HOST, url: "/site/app/meteo/chercher?q=Saint-Étienne", time: now, nonce, bodyHash }));
    const faux = await fetch(origin + "/site/app/meteo/chercher?q=Saint-%C3%89tienne", { headers: { "x-igor-device": dev.id, "x-igor-time": String(now), "x-igor-nonce": nonce, "x-igor-signature": signature } });
    expect(faux.status).toBe(401);
  });
});
