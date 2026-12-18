/**
 * Le client du son de la maison (contrat du 12 décembre 2026, § 2) : l'adresse (`son_url`, http seulement
 * vers une adresse privée), le jeton, 3 s au plus, la réponse relue champ par champ. Le service de la machine du son
 * est simulé par un petit serveur local ; tout est inventé.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { adresseSonValide, ClientSon, clientDepuisEnv, ErreurSon, JETON_SON, lireEtat } from "./client.js";

const JETON = "j".repeat(40);
// Les adresses de bord (hors des plages privées) sont fabriquées : le dépôt public ne nomme aucune adresse routable.
const ip = (...n: number[]) => n.join(".");
const ETAT = { v: 1, general: { volume: 40, muet: false, sortie: "enceintes" }, tele: { volume: 25 }, bluetooth: { actif: true, appareil: "Casque" } };

interface Recu { methode: string; chemin: string; auth: string; corps: string; type: string }

async function faux(repondre: (r: Recu, res: ServerResponse) => void): Promise<{ base: string; recus: Recu[]; server: Server }> {
  const recus: Recu[] = [];
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    let corps = "";
    req.on("data", (c) => { corps += c; });
    req.on("end", () => {
      const r = { methode: req.method ?? "", chemin: req.url ?? "", auth: String(req.headers.authorization ?? ""), corps, type: String(req.headers["content-type"] ?? "") };
      recus.push(r);
      repondre(r, res);
    });
  });
  server.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, recus, server };
}

const json = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
};

describe("l'adresse du son", () => {
  it("http seulement vers une adresse privée (10/8, 172.16/12, 192.168/16) ; https vers une adresse privée ou un nom local", () => {
    expect(adresseSonValide("http://10.0.0.5:8790")).toBe(true);
    expect(adresseSonValide("http://172.16.0.1:8790")).toBe(true);
    expect(adresseSonValide("http://172.31.255.254")).toBe(true);
    expect(adresseSonValide("http://192.168.1.20:8790/")).toBe(true);
    // https aussi, mais seulement vers le réseau local : le jeton ne part jamais vers un serveur public.
    expect(adresseSonValide("https://10.0.0.5:8443")).toBe(true);
    expect(adresseSonValide("https://son.lan")).toBe(true);
    expect(adresseSonValide("https://son.maison.home.arpa:8443/")).toBe(true);
    expect(adresseSonValide("https://son.local")).toBe(true);
    expect(adresseSonValide("https://son.internal")).toBe(true);
    expect(adresseSonValide("https://son")).toBe(true);
    for (const non of [
      `http://${ip(172, 32, 0, 1)}`, `http://${ip(172, 15, 0, 1)}`, "http://203.0.113.5", "http://127.0.0.1:8790", "http://son.local",
      "http://10.0.0.1.exemple.org", `http://${ip(192, 169, 0, 1)}`, "ftp://10.0.0.1", "http://user:mdp@10.0.0.1", "http://10.0.0.1/?x=1",
      "http://10.0.0.1/#a", "", "10.0.0.1:8790", "http://10.0.0.256", "http://[::1]",
      "https://son.exemple.org", "https://son.exemple.org:8443/", "https://203.0.113.5", "https://son.lan.exemple.org",
      "https://127.0.0.1", "https://localhost.", "https://.lan", "https://son..lan",
    ]) expect(adresseSonValide(non), non).toBe(false);
  });

  it("le client vient de l'environnement, relu à chaque appel ; rien sans adresse valide ni jeton bien formé", () => {
    expect(clientDepuisEnv({})).toBeUndefined();
    expect(clientDepuisEnv({ SON_URL: "http://10.0.0.5:8790" })).toBeUndefined();
    expect(clientDepuisEnv({ SON_URL: "http://203.0.113.5", SON_API_TOKEN: JETON })).toBeUndefined();
    expect(clientDepuisEnv({ SON_URL: "http://10.0.0.5:8790", SON_API_TOKEN: "court" })).toBeUndefined();
    expect(clientDepuisEnv({ SON_URL: "http://10.0.0.5:8790", SON_API_TOKEN: `${"a".repeat(20)} ${"b".repeat(20)}` })).toBeUndefined();
    expect(clientDepuisEnv({ SON_URL: " http://10.0.0.5:8790/ ", SON_API_TOKEN: ` ${JETON}\n` })).toBeInstanceOf(ClientSon);
    expect(JETON_SON.test(JETON)).toBe(true);
    expect(JETON_SON.test("x".repeat(129))).toBe(false);
  });
});

describe("la réponse relue champ par champ", () => {
  it("garde les champs du contrat, arrondit, nettoie le nom de l'appareil, oublie le reste", () => {
    const e = lireEtat({ ...ETAT, general: { volume: 40.4, muet: true, sortie: "casque", autre: 1 }, bluetooth: { actif: true, appareil: "Cas‮que\n" }, secret: "x" });
    expect(e).toEqual({ v: 1, general: { volume: 40, muet: true, sortie: "casque" }, tele: { volume: 25 }, bluetooth: { actif: true, appareil: "Casque" } });
    expect(lireEtat({ ...ETAT, tele: { volume: null }, bluetooth: { actif: false, appareil: null } })?.tele.volume).toBeNull();
  });

  it("refuse ce qui n'est pas le contrat", () => {
    for (const faux of [
      null, [], { ...ETAT, v: 2 }, { ...ETAT, general: { ...ETAT.general, volume: 101 } }, { ...ETAT, general: { ...ETAT.general, sortie: "hdmi" } },
      { ...ETAT, tele: {} }, { ...ETAT, bluetooth: { actif: "oui", appareil: null } }, { ...ETAT, bluetooth: { actif: true, appareil: "x".repeat(61) } },
      { ...ETAT, general: { ...ETAT.general, muet: 1 } },
    ]) expect(lireEtat(faux), JSON.stringify(faux)).toBeUndefined();
  });
});

describe("le client", () => {
  let s: Server | undefined;
  afterEach(() => { s?.close(); s = undefined; });

  it("GET /son et les trois gestes, avec le jeton en Bearer et du JSON", async () => {
    const f = await faux((_r, res) => json(res, 200, ETAT));
    s = f.server;
    const c = new ClientSon({ base: `${f.base}/`, jeton: JETON });
    expect(await c.etat()).toEqual(ETAT);
    await c.volume("tele", 30);
    await c.muet(true);
    await c.bluetooth("appairer");
    expect(f.recus.map((r) => `${r.methode} ${r.chemin} ${r.corps}`)).toEqual([
      "GET /son ",
      'POST /son/volume {"cible":"tele","volume":30}',
      'POST /son/muet {"muet":true}',
      'POST /son/bluetooth {"action":"appairer"}',
    ]);
    expect(f.recus.every((r) => r.auth === `Bearer ${JETON}`)).toBe(true);
    expect(f.recus[1].type).toContain("application/json");
  });

  it("une erreur, une réponse illisible, trop grande ou une redirection : ErreurSon, jamais le jeton dans le message", async () => {
    for (const repondre of [
      (_r: Recu, res: ServerResponse) => json(res, 502, { error: "son indisponible" }),
      (_r: Recu, res: ServerResponse) => json(res, 200, "pas du json"),
      (_r: Recu, res: ServerResponse) => json(res, 200, { ...ETAT, v: 3 }),
      (_r: Recu, res: ServerResponse) => json(res, 200, { ...ETAT, bourrage: "x".repeat(20_000) }),
      (_r: Recu, res: ServerResponse) => { res.writeHead(302, { location: "http://10.9.9.9/" }); res.end(); },
    ]) {
      const f = await faux(repondre);
      const c = new ClientSon({ base: f.base, jeton: JETON });
      const e = await c.etat().catch((x: unknown) => x);
      f.server.close();
      expect(e).toBeInstanceOf(ErreurSon);
      expect(String((e as Error).message)).not.toContain(JETON);
    }
  });

  it("3 s au plus (ici raccourci)", async () => {
    const f = await faux(() => { /* ne répond jamais */ });
    s = f.server;
    const c = new ClientSon({ base: f.base, jeton: JETON, delaiMs: 100 });
    const t = Date.now();
    await expect(c.etat()).rejects.toBeInstanceOf(ErreurSon);
    expect(Date.now() - t).toBeLessThan(2000);
    s.closeAllConnections?.();
  });
});

describe("le casque (chantier Bluetooth du mur)", () => {
  it("la liste des casques est relue champ par champ, 8 au plus, adresses bien formées seulement", () => {
    const appareils = [
      { mac: "00:11:22:33:44:55", nom: "Cas\u202eque", connecte: true, autre: 1 },
      { mac: "pas une adresse", nom: "X", connecte: false },
    ];
    const e = lireEtat({ ...ETAT, bluetooth: { actif: true, appareil: "Casque", appareils } });
    expect(e?.bluetooth.appareils).toEqual([{ mac: "00:11:22:33:44:55", nom: "Casque", connecte: true }]);
    const neuf = Array.from({ length: 12 }, (_, i) => ({ mac: `00:11:22:33:44:${String(i).padStart(2, "0")}`, nom: "C", connecte: false }));
    expect(lireEtat({ ...ETAT, bluetooth: { actif: true, appareil: null, appareils: neuf } })?.bluetooth.appareils).toHaveLength(8);
    expect(lireEtat(ETAT)?.bluetooth.appareils).toBeUndefined();
  });

  it("connecter envoie l'adresse ; casque et enceintes sont des actions", async () => {
    const f = await faux((_r, res) => json(res, 200, ETAT));
    const c = new ClientSon({ base: f.base, jeton: JETON });
    await c.bluetooth("connecter", "00:11:22:33:44:55");
    await c.bluetooth("casque");
    f.server.close();
    expect(f.recus.map((r) => r.corps)).toEqual(['{"action":"connecter","appareil":"00:11:22:33:44:55"}', '{"action":"casque"}']);
  });
});

describe("l'appli Bluetooth (18 déc. 2026)", () => {
  it("trouvés, recherche, adaptateur, qualité et batterie sont relus champ par champ", () => {
    const e = lireEtat({
      ...ETAT,
      bluetooth: {
        actif: true, appareil: null, adaptateur: true, recherche: true,
        appareils: [{ mac: "00:11:22:33:44:55", nom: "Casque", connecte: true, batterie: 80 }, { mac: "00:11:22:33:44:56", nom: "B", connecte: false, batterie: 300 }],
        trouves: [{ mac: "aa:bb:cc:dd:ee:ff", nom: "Ence\u202einte", signal: -60, x: 1 }, { mac: "x", nom: "y", signal: 0 }],
        qualite: { profil: "telephone", codec: "mSBC" },
      },
    });
    expect(e?.bluetooth).toEqual({
      actif: true, appareil: null, adaptateur: true, recherche: true,
      appareils: [{ mac: "00:11:22:33:44:55", nom: "Casque", connecte: true, batterie: 80 }],
      trouves: [{ mac: "AA:BB:CC:DD:EE:FF", nom: "Enceinte", signal: -60 }],
      qualite: { profil: "telephone", codec: "mSBC" },
    });
    expect(lireEtat({ ...ETAT, bluetooth: { actif: true, appareil: null, qualite: { profil: "x", codec: "<b>" } } })?.bluetooth.qualite).toBeNull();
    expect(lireEtat({ ...ETAT, bluetooth: { actif: true, appareil: null, qualite: null } })?.bluetooth.qualite).toBeNull();
  });

  it("les gestes sur un appareil envoient l'adresse ; rechercher et musique n'en ont pas", async () => {
    const f = await faux((_r, res) => json(res, 200, ETAT));
    const c = new ClientSon({ base: f.base, jeton: JETON });
    await c.bluetooth("appairer", "00:11:22:33:44:55");
    await c.bluetooth("oublier", "00:11:22:33:44:55");
    await c.bluetooth("rechercher");
    await c.bluetooth("musique", "00:11:22:33:44:55");
    f.server.close();
    expect(f.recus.map((r) => r.corps)).toEqual([
      '{"action":"appairer","appareil":"00:11:22:33:44:55"}', '{"action":"oublier","appareil":"00:11:22:33:44:55"}',
      '{"action":"rechercher"}', '{"action":"musique"}',
    ]);
  });
});
