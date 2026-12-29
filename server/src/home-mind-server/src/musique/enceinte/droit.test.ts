import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { MusicAssistant } from "../ma.js";
import { Lecteur } from "../lecteur.js";
import { mountMusique } from "../routes.js";
import { parseRoles } from "../../site/roles.js";

/** Le droit de l'autoradio sur la page « Musique » : son lecteur, et lui seul. */
const e = (entity_id: string, nom: string) => ({ entity_id, state: "playing", attributes: { friendly_name: nom, mass_player_type: "player", volume_level: 0.4 } });
let etats = [e("media_player.salon", "Salon"), e("media_player.autoradio", "Autoradio")];
const appels: unknown[][] = [];
const ha = { states: async () => etats, call: async (...a: unknown[]) => { appels.push(a); return {}; } };
let s: Server, base: string;
beforeAll(() => {
  const ma = new MusicAssistant(ha as never, { MUSIQUE_LECTEUR: "media_player.salon" });
  const app = express();
  mountMusique(app, "/m", { ma, lecteur: new Lecteur(ma), images: { garderPochette: () => undefined, preparer: () => {} } as never, ha: ha as never, connusSeulement: true, seul: (q) => (q.headers.x ? (l) => l.find((x) => x.attributes?.friendly_name === "Autoradio") : undefined) }, () => "qui");
  s = app.listen(0);
  base = `http://127.0.0.1:${(s.address() as AddressInfo).port}/m`;
});
afterAll(() => { s.close(); });
const poste = (c: string, b: unknown, x = true) => fetch(base + c, { method: "POST", headers: { "content-type": "application/json", ...(x ? { x: "1" } : {}) }, body: JSON.stringify(b) });

describe("L'autoradio et la page Musique", () => {
  it("ne voit et ne commande que son lecteur, même sans le nommer", async () => {
    const r = (await (await fetch(base, { headers: { x: "1" } })).json()) as { lecteur: string; lecteurs: { lecteur: string }[] };
    expect([r.lecteur, r.lecteurs.map((l) => l.lecteur)]).toEqual(["media_player.autoradio", ["media_player.autoradio"]]);
    expect((await poste("/commande", { commande: "pause" })).status).toBe(200);
    expect(appels.at(-1)!.slice(0, 3)).toEqual(["media_player", "media_pause", ["media_player.autoradio"]]);
    const avant = appels.length;
    expect((await poste("/commande", { commande: "pause", lecteur: "media_player.salon" })).status).toBe(404);
    expect((await poste("/jouer", { recherche: "x", lecteur: "media_player.salon" })).status).toBe(404);
    expect((await poste("/favori", { lecteur: "media_player.salon" })).status).toBe(404);
    expect((await poste("/groupe", { lecteur: "media_player.autoradio", avec: ["media_player.salon"], action: "joindre" })).status).toBe(403);
    expect((await fetch(`${base}/pochette?lecteur=media_player.salon`, { headers: { x: "1" } })).status).toBe(404);
    expect(appels.length).toBe(avant);
  });
  it("dit l'enceinte absente, sans se rabattre sur la maison", async () => {
    const garde = etats;
    etats = [garde[0]];
    const r = await poste("/commande", { commande: "lecture" });
    etats = garde;
    expect([r.status, await r.json()]).toEqual([409, { ok: false, error: "absente" }]);
  });
  it("ne change rien pour les autres appareils", async () => {
    expect((await poste("/commande", { commande: "pause" }, false)).status).toBe(200);
    expect(appels.at(-1)![2]).toEqual(["media_player.salon"]);
  });
  it("la maison laisse la voiture tranquille", async () => {
    const l = new Lecteur(new MusicAssistant(ha as never, {}));
    expect((await l.quiJoue()).map((x) => x.lecteur)).toEqual(["media_player.salon"]);
    expect((await l.quiJoue(true)).length).toBe(2);
  });
  it("le rôle est celui d'un appareil, ni mur ni PC", () => {
    const role = (x: object) => () => parseRoles({ roles: [{ name: "r", ...x }] });
    expect(role({ device: true, enceinte: true })()[0].enceinte).toBe(true);
    expect(role({ users: ["a"], enceinte: true })).toThrow(/enceinte/);
    expect(role({ device: true, bureau: true, enceinte: true })).toThrow(/enceinte/);
  });
});
