import { afterEach, describe, expect, it } from "vitest";
import express from "express";
import { createServer, type Server, type Socket } from "node:net";
import { createServer as http, type Server as Http, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { Enceinte, macDe, macTexte, serveurSlim, type OrdreEnceinte } from "./enceinte.js";
import { Morceau } from "./morceau.js";
import { cheminDe, lireOrdre } from "./slim.js";
import { appareilEnceinte, enceinteParmi, mountEnceinte } from "./routes.js";

const defaire: (() => void)[] = [];
afterEach(() => { for (const f of defaire.splice(0)) f(); });
const jusqua = async (f: () => boolean) => { for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 10)); expect(f()).toBe(true); };

/** Un serveur Slimproto de théâtre : garde ce que dit le lecteur, et sert des sons. */
async function maison(sons: Record<string, (r: ServerResponse) => void> = {}) {
  const recu: { nom: string; corps: Buffer }[] = [];
  let prise: Socket | undefined;
  const slim: Server = createServer((s) => {
    prise = s;
    let t = Buffer.alloc(0);
    s.on("error", () => {});
    s.on("data", (d) => {
      t = Buffer.concat([t, d]);
      while (t.length >= 8 && t.length >= 8 + t.readUInt32BE(4)) {
        const n = 8 + t.readUInt32BE(4);
        recu.push({ nom: t.toString("latin1", 0, 4), corps: Buffer.from(t.subarray(8, n)) });
        t = t.subarray(n);
      }
    });
  });
  const web: Http = http((q, r) => (sons[q.url!] ?? ((x: ServerResponse) => { x.statusCode = 404; x.end(); }))(r));
  await Promise.all([new Promise<void>((r) => slim.listen(0, "127.0.0.1", r)), new Promise<void>((r) => web.listen(0, "127.0.0.1", r))]);
  defaire.push(() => { prise?.destroy(); slim.close(); web.closeAllConnections(); web.close(); });
  const envoie = (nom: string, d: Buffer) => { const t = Buffer.alloc(2); t.writeUInt16BE(d.length + 4); prise!.write(Buffer.concat([t, Buffer.from(nom), d])); };
  const strm = (c: string, auto = "0", requete = "", intervalle = 0) => {
    const d = Buffer.alloc(24);
    d.write(c, 0); d.write(auto, 1);
    d.writeUInt32BE(intervalle, 14);
    d.writeUInt16BE((web.address() as AddressInfo).port, 18);
    envoie("strm", Buffer.concat([d, Buffer.from(requete)]));
  };
  return {
    recu, strm, envoie, coupe: () => prise!.destroy(),
    stats: () => recu.filter((x) => x.nom === "STAT").map((x) => x.corps.toString("latin1", 0, 4)).filter((x) => x !== "STMt"),
    e: (d = {}) => { const e = new Enceinte({ serveur: () => ({ hote: "127.0.0.1", port: (slim.address() as AddressInfo).port }), log: () => {}, ...d }); defaire.push(() => e.coupe()); return e; },
    webPort: () => (web.address() as AddressInfo).port,
  };
}
const son = (octets: Buffer) => (r: ServerResponse) => { r.setHeader("Content-Type", "audio/mpeg"); r.end(octets); };
const GET = (c: string) => `GET ${c} HTTP/1.0\r\nHost: x\r\n\r\n`;

describe("Écouter ensemble", () => {
  it("reçoit du son brut, donne du MP3, part à l'heure dite et ne laisse passer que les gestes", async () => {
    const seconde = Buffer.alloc(44_100 * 4);
    const m = await maison({ "/slimproto/bridge": (r) => { r.setHeader("Content-Type", "audio/pcm;rate=44100;bitrate=16;channels=2"); r.write(seconde); } });
    const e = m.e(); const ordres: OrdreEnceinte[] = [];
    e.branche("tel", (o) => ordres.push(o));
    await jusqua(() => m.recu.some((x) => x.nom === "HELO"));
    m.strm("s", "0p", GET("/slimproto/bridge"));
    await jusqua(() => ordres.some((o) => o.t === "jouer"));
    const j = ordres.find((o) => o.t === "jouer") as Extract<OrdreEnceinte, { t: "jouer" }>;
    expect(j).toMatchObject({ auto: true, suite: false });
    const morceau = e.morceau("tel", j.id)!;
    await jusqua(() => morceau.total > 20_000);
    expect(morceau.type).toBe("audio/mpeg");
    expect(morceau.depuis(0)!.readUInt16BE(0) & 0xffe0).toBe(0xffe0);
    e.dit("tel", j.id, "pret"); e.dit("tel", j.id, "charge");
    expect(m.stats()).not.toContain("STMd");
    e.dit("tel", j.id, "joue", 0);
    await jusqua(() => m.stats().includes("STMl"));
    expect(m.stats()).not.toContain("STMs");
    m.strm("u", "0", "", 1);
    await jusqua(() => m.stats().includes("STMs"));
    // Le départ est tenu ici : aucun ordre de plus à l'appareil.
    expect(ordres.some((o) => o.t === "lecture")).toBe(false);
    e.dit("tel", j.id, "pause", 900);
    await jusqua(() => m.stats().at(-1) === "STMp");
  });
});

describe("Le protocole", () => {
  it("lit les ordres, et laisse la pause de calage des groupes", () => {
    const d = Buffer.alloc(24); d.write("p", 0);
    expect(lireOrdre("strm", d)).toEqual({ t: "pause" });
    d.writeUInt32BE(200, 14);
    expect(lireOrdre("strm", d)).toBeUndefined();
    expect(lireOrdre("strm", Buffer.alloc(3))).toBeUndefined();
    const g = Buffer.alloc(18); g.writeUInt32BE(32768, 10);
    expect(lireOrdre("audg", g)).toEqual({ t: "volume", v: 0.88 });
  });
  it("lit l'heure de départ et le son brut d'un groupe", () => {
    const u = Buffer.alloc(24); u.write("u", 0);
    expect(lireOrdre("strm", u)).toEqual({ t: "lecture" });
    u.writeUInt32BE(5_000, 14);
    expect(lireOrdre("strm", u)).toEqual({ t: "lecture", a: 5_000 });
    const p = Buffer.alloc(24); p.write("s0p", 0);
    expect(lireOrdre("strm", p)).toMatchObject({ t: "morceau", auto: false, brut: true });
  });
  it("ne prend qu'un GET d'un chemin", () => {
    expect(cheminDe(GET("/flow/a.mp3?x=1"))).toBe("/flow/a.mp3?x=1");
    expect(cheminDe("POST / HTTP/1.0\r\n")).toBeUndefined();
    expect(cheminDe("GET http://ailleurs/ HTTP/1.0\r\n")).toBeUndefined();
  });
  it("trouve le serveur : le réglage, sinon la machine de Home Assistant", () => {
    expect(serveurSlim("", "http://192.0.2.1:8123")).toEqual({ hote: "192.0.2.1", port: 3483 });
    expect(serveurSlim("ma.exemple:4000", "http://192.0.2.1:8123")).toEqual({ hote: "ma.exemple", port: 4000 });
    expect(serveurSlim("ma.exemple:99999", undefined)).toBeUndefined();
    expect(serveurSlim("http://x", "http://192.0.2.1")).toBeUndefined();
    expect(serveurSlim(undefined, undefined)).toBeUndefined();
  });
  it("se donne une adresse stable, inventée", () => {
    expect(macTexte(macDe("a"))).toBe(macTexte(macDe("a")));
    expect(macTexte(macDe("a"))).not.toBe(macTexte(macDe("b")));
    expect(macDe("a")[0] & 3).toBe(2);
  });
});

describe("Un morceau", () => {
  it("se relit à partir de n'importe quel octet, et dit une coupure", async () => {
    const m0 = await maison({ "/a": son(Buffer.from("0123456789")), "/b": (r) => { r.setHeader("Content-Length", "100"); r.write("abc"); setTimeout(() => r.destroy(), 20); } });
    const m = new Morceau("1", "127.0.0.1", m0.webPort(), "/a", true, () => {});
    await jusqua(() => m.fini);
    expect([m.echec, m.type, m.depuis(4)!.toString(), m.depuis(10)!.length, m.depuis(11)]).toEqual([false, "audio/mpeg", "456789", 0, undefined]);
    const b = new Morceau("2", "127.0.0.1", m0.webPort(), "/b", true, () => {});
    await jusqua(() => b.fini);
    expect(b.echec).toBe(true);
  });
  it("attend quand la réserve est pleine, puis oublie ce qui est loin derrière", async () => {
    const m0 = await maison({ "/radio": (r) => { r.setHeader("Content-Type", "audio/mpeg"); const f = () => { while (!r.destroyed && r.write(Buffer.alloc(64 * 1024))); r.once("drain", f); }; f(); } });
    const reserve = 6 * 1024 * 1024;
    const m = new Morceau("1", "127.0.0.1", m0.webPort(), "/radio", true, () => {}, reserve);
    await jusqua(() => m.total >= reserve);
    const la = m.total;
    await new Promise((r) => setTimeout(r, 60));
    expect(m.total - la).toBeLessThan(1024 * 1024);
    m.avance(m.total);
    await jusqua(() => m.total > la + 2 * 1024 * 1024);
    m.avance(m.total);
    expect(m.depuis(0)).toBeUndefined();
    expect(m.depuis(m.total)!.length).toBe(0);
    m.libere();
  });
});

describe("L'enceinte", () => {
  it("joue à plein volume, celui de la voiture faisant le reste ; zéro reste le silence", async () => {
    const m = await maison({});
    const e = m.e(), o: OrdreEnceinte[] = [];
    e.branche("auto", (x) => o.push(x));
    await jusqua(() => m.recu.some((x) => x.nom === "HELO"));
    const gain = (g: number) => { const b = Buffer.alloc(18); b.writeUInt32BE(g, 10); return b; };
    m.envoie("audg", gain(655));
    await jusqua(() => o.some((x) => x.t === "volume"));
    m.envoie("audg", gain(0));
    await jusqua(() => o.filter((x) => x.t === "volume").length === 2);
    expect(o.filter((x) => x.t === "volume")).toEqual([{ t: "volume", v: 1 }, { t: "volume", v: 0 }]);
  });

  it("se présente, reçoit un morceau, dit ce que joue l'autoradio, enchaîne", async () => {
    const m = await maison({ "/1": son(Buffer.from("un")), "/2": son(Buffer.from("deux")) });
    const e = m.e(), o: OrdreEnceinte[] = [];
    e.branche("auto", (x) => o.push(x));
    await jusqua(() => m.recu.some((x) => x.nom === "HELO"));
    const h = m.recu[0].corps;
    expect([h[0], macTexte(h.subarray(2, 8)), h.toString("latin1", 36)]).toEqual([4, e.mac, expect.stringMatching(/,mp3$/)]);
    m.envoie("setd", Buffer.from([0xfe]));
    m.envoie("setd", Buffer.from([0]));
    await jusqua(() => m.recu.filter((x) => x.nom === "SETD").length === 2);
    expect(m.recu.filter((x) => x.nom === "SETD")[1]!.corps.toString()).toBe("\0Autoradio\0");
    m.strm("s", "3", GET("/1"));
    await jusqua(() => o.some((x) => x.t === "jouer") && m.recu.some((x) => x.nom === "RESP"));
    expect(o.map((x) => x.t)).toEqual(["reprise", "relie", "jouer"]);
    const un = o[2] as Extract<OrdreEnceinte, { t: "jouer" }>;
    expect([un.auto, un.suite]).toEqual([true, false]);
    expect(e.dit("auto", un.id, "joue", 0)).toBe(true);
    e.dit("auto", un.id, "charge");
    e.dit("auto", un.id, "charge");
    m.strm("s", "3", GET("/2"));
    await jusqua(() => o.length === 4);
    const deux = o[3] as typeof un;
    expect(deux.suite).toBe(true);
    expect(e.dit("auto", un.id, "fin")).toBe(true); // le suivant attend : ce n'est pas la fin de la musique
    e.dit("auto", deux.id, "joue", 0);
    expect(e.dit("auto", un.id, "position", 5)).toBe(false);
    e.dit("auto", deux.id, "fin");
    await jusqua(() => m.stats().includes("STMu"));
    expect(m.stats()).toEqual(["STMc", "STMs", "STMd", "STMc", "STMs", "STMu"]);
  });

  it("garde la musique le temps d'une coupure de réseau, puis quitte Music Assistant", async () => {
    const m = await maison({ "/1": son(Buffer.from("un")) });
    const e = m.e({ graceMs: 80 });
    let o: OrdreEnceinte[] = [];
    const part = e.branche("auto", (x) => o.push(x));
    await jusqua(() => m.recu.length > 0);
    m.strm("s", "3", GET("/1"));
    await jusqua(() => o.some((x) => x.t === "jouer"));
    const id = (o.at(-1) as { id: string }).id;
    part();
    o = [];
    const repart = e.branche("auto", (x) => o.push(x));
    expect(o[0]).toMatchObject({ t: "reprise", ids: [id], relie: true, lecture: true });
    part(); // la fin tardive de l'ancien flux ne coupe pas le nouveau
    await new Promise((r) => setTimeout(r, 120));
    expect(e.mac).toBeDefined();
    repart();
    await jusqua(() => m.recu.some((x) => x.nom === "BYE!"));
    expect(e.mac).toBeUndefined();
  });

  it("dit que Music Assistant est tombé", async () => {
    const m = await maison();
    const o: OrdreEnceinte[] = [];
    m.e().branche("auto", (x) => o.push(x));
    await jusqua(() => m.recu.length > 0);
    m.strm("q");
    await jusqua(() => o.some((x) => x.t === "relie"));
    m.coupe();
    await jusqua(() => o.some((x) => x.t === "relie" && !x.oui));
  });
});

describe("La porte", () => {
  const role = { name: "autoradio", device: true, enceinte: true } as never;
  it("n'ouvre qu'à l'appareil du propriétaire, au rôle `enceinte`", () => {
    expect(appareilEnceinte(role, { id: "a", owner: "moi" } as never, "moi")).toBe(true);
    expect(appareilEnceinte(role, { id: "a", owner: "autre" } as never, "moi")).toBe(false);
    expect(appareilEnceinte(role, { id: "a" } as never, undefined)).toBe(false);
    expect(appareilEnceinte({ device: true } as never, { id: "a", owner: "moi" } as never, "moi")).toBe(false);
  });

  it("reconnaît son lecteur chez Home Assistant, et lui seul", async () => {
    const m = await maison(), e = m.e();
    e.branche("auto", () => {});
    const cherche = enceinteParmi(e), mac = e.mac!;
    const ha = (id: string, attributes: object) => ({ entity_id: `media_player.${id}`, state: "idle", attributes }) as never;
    const moi = (...l: never[]) => (cherche(l) as { entity_id: string } | undefined)?.entity_id;
    expect(moi(ha("salon", { friendly_name: "Salon", active_queue: mac }), ha("a", { friendly_name: "Autoradio", active_queue: mac }))).toBe("media_player.a");
    expect(moi(ha("salon", { friendly_name: "Salon", active_queue: `up${mac.replaceAll(":", "")}` }))).toBeUndefined();
    expect(moi(ha("a", { friendly_name: "Voiture", mass_player_id: mac }), ha("b", { friendly_name: "Autoradio" }))).toBe("media_player.a");
    expect(moi(ha("a", { friendly_name: "Autoradio" }), ha("b", { friendly_name: "Autoradio" }))).toBeUndefined();
    expect(moi(ha("a", { friendly_name: "Autoradio" }), ha("b", { friendly_name: "Autoradio", active_queue: mac }))).toBe("media_player.b");
  });
  it("une seule liaison, même si l'autoradio revient pendant l'attente d'une relance", async () => {
    const m = await maison(), e = m.e();
    e.branche("auto", () => {});
    await jusqua(() => m.recu.length > 0);
    m.coupe();
    await jusqua(() => !(e as any).slim);
    e.branche("auto", () => {});
    await new Promise((r) => setTimeout(r, 2_300));
    expect(m.recu.filter((x) => x.nom === "HELO").length).toBe(2);
  });
  it("après l'adieu, plus rien n'est gardé et la ligne se ferme", async () => {
    const m = await maison(), e = m.e();
    e.branche("auto", () => {});
    await jusqua(() => m.recu.length > 0);
    const slim = (e as any).slim;
    e.coupe();
    m.envoie("cont", Buffer.alloc(60_000));
    await new Promise((r) => setTimeout(r, 2_200));
    expect([slim.tampon.length, slim.prise.destroyed]).toEqual([0, true]);
  });
  it("une reprise du même morceau ferme le son d'avant, autant de fois qu'il faut", async () => {
    const m = await maison({ "/1": (r) => { r.setHeader("Content-Type", "audio/mpeg"); r.write(Buffer.alloc(12 * 1024 * 1024)); } }), e = m.e();
    const recus: OrdreEnceinte[] = [];
    e.branche("a", (o) => recus.push(o));
    const app = express();
    app.use((q, _r, n) => { Object.assign(q, { role, device: { id: "a", owner: "moi" } }); n(); });
    mountEnceinte(app, { enceinte: () => e, proprietaire: () => "moi", encoreAdmis: () => true, log: () => {} });
    const s = app.listen(0);
    defaire.push(() => { s.closeAllConnections(); s.close(); });
    await jusqua(() => m.recu.length > 0);
    m.strm("s", "3", GET("/1"));
    await jusqua(() => recus.some((o) => o.t === "jouer"));
    const id = (recus.find((o) => o.t === "jouer") as { id: string }).id;
    // Le corps n'est jamais lu : chaque flux reste suspendu, comme celui d'une voiture sortie du réseau.
    const flux: Response[] = [];
    for (let i = 0; i < 7; i++) { const r = await fetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}/musique/enceinte/flux/${id}/0`); expect(r.status).toBe(200); flux.push(r); }
    await expect(flux[0].arrayBuffer()).rejects.toThrow();
  });
  it("deux appareils du même genre ne s'arrachent pas l'enceinte ; les genres ne se croisent pas", async () => {
    const tel = new Enceinte({ serveur: () => undefined, log: () => {}, nom: "Téléphone" }), auto = new Enceinte({ serveur: () => undefined, log: () => {} });
    const app = express();
    app.use((q, _r, n) => { const x = String(q.headers.x); Object.assign(q, { role: x === "auto" ? role : { device: true, phone: "tout", admin: true }, device: { id: x, owner: "moi" } }); n(); });
    mountEnceinte(app, { enceinte: (g) => (g === "voiture" ? auto : tel), proprietaire: () => "moi", encoreAdmis: () => true, log: () => {} });
    const s = app.listen(0);
    defaire.push(() => { s.closeAllConnections(); s.close(); tel.coupe(); auto.coupe(); });
    const o = (x: string, q = "") => fetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}/musique/enceinte/ordres${q}`, { headers: { x } }).then((r) => r.status);
    expect([await o("tel1"), await o("auto"), await o("tel2"), await o("tel1")]).toEqual([200, 200, 409, 200]);
    expect([tel.tenuePar, auto.tenuePar]).toEqual(["tel1", "auto"]);
    expect([await o("tel2", "?prendre=1"), tel.tenuePar, await o("tel1")]).toEqual([200, "tel2", 409]);
  });
  it("sert les ordres et le son, repris à l'octet près, et refuse le reste", async () => {
    const m = await maison({ "/1": son(Buffer.from("0123456789")) }), e = m.e();
    let dedans = true;
    const app = express();
    app.use((q, _r, n) => { Object.assign(q, { role: q.headers.x === "1" ? role : { device: true }, device: { id: "a", owner: "moi" } }); n(); });
    app.use(express.raw({ type: () => true }));
    mountEnceinte(app, { enceinte: () => e, proprietaire: () => "moi", encoreAdmis: () => dedans, log: () => {}, battementMs: 30 });
    const s = app.listen(0);
    defaire.push(() => { s.closeAllConnections(); s.close(); });
    const base = `http://127.0.0.1:${(s.address() as AddressInfo).port}/musique/enceinte`, h = { x: "1" };
    expect((await fetch(`${base}/ordres`)).status).toBe(403);
    expect((await fetch(`${base}/flux/a-1/0`)).status).toBe(403);
    const ordres = await fetch(`${base}/ordres`, { headers: h });
    const lecteur = ordres.body!.getReader();
    let texte = "", fermee = false;
    void (async () => { for (;;) { const x = await lecteur.read(); if (x.done) { fermee = true; return; } texte += new TextDecoder().decode(x.value); } })();
    await jusqua(() => m.recu.length > 0);
    m.strm("s", "3", GET("/1"));
    await jusqua(() => texte.includes('"jouer"'));
    const id = /"jouer","id":"([^"]+)"/.exec(texte)![1];
    const r = await fetch(`${base}/flux/${id}/6`, { headers: h });
    expect([r.headers.get("content-type"), await r.text()]).toEqual(["audio/mpeg", "6789"]);
    expect((await fetch(`${base}/flux/${id}/99`, { headers: h })).status).toBe(416);
    expect((await fetch(`${base}/flux/zz-9/0`, { headers: h })).status).toBe(404);
    const dit = (b: unknown) => fetch(`${base}/etat`, { method: "POST", headers: h, body: JSON.stringify(b) }).then((x) => x.status);
    expect(await dit({ id, quoi: "joue", ms: 0 })).toBe(200);
    expect(await dit({ id, quoi: "danser" })).toBe(400);
    expect(await dit({ id: "zz-9", quoi: "joue" })).toBe(409);
    dedans = false; // l'appareil est révoqué : le flux et l'enceinte s'arrêtent
    await jusqua(() => fermee);
    expect(e.mac).toBeUndefined();
  });
});
