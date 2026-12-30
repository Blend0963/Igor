import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import type { Device } from "./devices.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], phone: "tout" },
  { name: "autoradio", device: true, read: ["sensor.*"], phone: "telecommande" },
  { name: "tablette", device: true, read: ["light.*"] },
] });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Reads what a stream says for a while. */
async function listen(res: Response, ms: number): Promise<string> {
  const reader = res.body!.getReader();
  let text = "";
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const part = await Promise.race([reader.read(), wait(end - Date.now()).then(() => null)]);
    if (!part) break;
    if (part.done) { text += "<fin>"; break; }
    text += new TextDecoder().decode(part.value);
  }
  reader.cancel().catch(() => {});
  return text;
}
const events = (text: string) =>
  [...text.matchAll(/event: (\w+)\ndata: (.*)\n\n/g)].map((m) => ({ event: m[1], data: JSON.parse(m[2]) as Record<string, unknown> }));

describe("the phone's routes", () => {
  let b: Bench;
  const triggered: string[] = [];
  let explode = false;
  beforeAll(async () => {
    b = await bench(ROLES, { events: { subscribe: () => () => {} }, streamCheckMs: 1000, heartbeatMs: 1000 }, {
      onTrigger: (d: Device, nom: string, actif: boolean) => {
        if (explode) throw new Error("boum");
        triggered.push(`${d.role}:${nom}:${actif}`);
      },
    });
  });
  afterAll(() => b.close());

  it("/etat takes the capabilities and the triggers announced, of the closed lists", async () => {
    const phone = await b.device("telephone");
    const res = await phone("POST", "/etat", { battery: 70, capacites: ["sms", "inconnue"], declencheurs: ["voiture"] });
    expect(res.status).toBe(200);
    expect(b.messages.reported(phone.id)).toMatchObject({ battery: 70, capacites: ["sms"], declencheurs: ["voiture"] });
    b.advance(3000);
    expect((await phone("POST", "/etat", { battery: 70, autre: 1 })).status).toBe(400);
  });

  it("/reponse: only the device asked, only once; 413 past 64 KB", async () => {
    const phone = await b.device("telephone");
    const other = await b.device("telephone");
    const stream = await phone("GET", "/evenements");
    const reading = listen(stream, 200);
    await wait(30);
    const asked = b.phone.ask(phone.id, "etat", {});
    const got = events(await reading).filter((e) => e.event === "action");
    expect(got).toHaveLength(1);
    const id = got[0].data.id;
    const reponse = { id, ok: true, resultat: { capacites: [], batterie: 55 } };
    const strange = await other("POST", "/reponse", reponse);
    expect(strange.status).toBe(404);
    expect(await strange.json()).toEqual({ error: "inconnu" });
    expect((await phone("POST", "/reponse", reponse)).status).toBe(200);
    expect((await phone("POST", "/reponse", reponse)).status).toBe(404);
    expect(await asked).toEqual({ ok: true, resultat: { capacites: [], batterie: 55 } });
    // Its own limit, 64 KB (the other routes keep 16 KB): 17 KB is read (and refused as already answered), 65 KB is not.
    expect((await phone("POST", "/reponse", { id, ok: true, resultat: { x: "a".repeat(17 * 1024) } })).status).toBe(404);
    expect((await phone("POST", "/reponse", { id, ok: true, resultat: { x: "a".repeat(65 * 1024) } })).status).toBe(413);
    expect((await phone("POST", "/etat", { battery: 1, x: "a".repeat(17 * 1024) })).status).toBe(413);
    expect((await phone("POST", "/reponse", { ok: true })).status).toBe(400);
  });

  it("/declencheur: a phone of Igor only, once every 2 s per name; the hook may fail without harm", async () => {
    const phone = await b.device("telephone");
    const tab = await b.device("tablette");
    expect((await tab("POST", "/declencheur", { nom: "voiture", actif: true, at: 1 })).status).toBe(403);
    expect((await phone("POST", "/declencheur", { nom: "voiture", actif: true, at: 1 })).status).toBe(200);
    expect((await phone("POST", "/declencheur", { nom: "voiture", actif: false, at: 2 })).status).toBe(429);
    expect((await phone("POST", "/declencheur", { nom: "chargeur", actif: true, at: 2 })).status).toBe(200);
    expect((await phone("POST", "/declencheur", { nom: "lune", actif: true, at: 2 })).status).toBe(400);
    expect(triggered).toEqual(["telephone:voiture:true", "telephone:chargeur:true"]);
    expect(b.phone.triggers(phone.id)).toMatchObject({ voiture: { actif: true }, chargeur: { actif: true } });
    b.advance(2500);
    explode = true;
    expect((await phone("POST", "/declencheur", { nom: "voiture", actif: false, at: 3 })).status).toBe(200);
    explode = false;
    expect(b.phone.triggers(phone.id)).toMatchObject({ voiture: { actif: false } });
  });

  it("/telephone: to the head units only when the phone lets itself be driven; the last one at the opening (< 10 min)", async () => {
    const r = await bench(ROLES, { events: { subscribe: () => () => {} }, streamCheckMs: 1000, heartbeatMs: 1000 });
    try {
      const phone = await r.device("telephone");
      const car = await r.device("autoradio");
      const tab = await r.device("tablette");
      const body = { appel: { etat: "sonne", numero: "+33612345678", nom: "Paul" }, media: { titre: "Titre", lecture: true } };
      expect((await tab("POST", "/telephone", body)).status).toBe(403);
      const stream = await car("GET", "/evenements");
      const reading = listen(stream, 250);
      await wait(30);
      // Not announced: kept; the owner's head unit only learns that the phone is there.
      expect((await phone("POST", "/telephone", body)).status).toBe(200);
      expect((await phone("POST", "/telephone", body)).status).toBe(429);
      r.advance(1500);
      await phone("POST", "/etat", { capacites: ["telecommande", "appels"] });
      expect((await phone("POST", "/telephone", { ...body, appel: { etat: "en_cours" } })).status).toBe(200);
      r.advance(1500);
      expect((await phone("POST", "/telephone", { appel: { etat: "joue" } })).status).toBe(400);
      const got = events(await reading).filter((e) => e.event === "telephone");
      expect(got.map((e) => e.data)).toEqual([{ appel: { etat: "aucun" }, media: { lecture: false } }, { appel: { etat: "en_cours" }, media: { titre: "Titre", lecture: true } }]);
      // At the opening: the last one.
      const again = listen(await car("GET", "/evenements"), 120);
      expect(events(await again).filter((e) => e.event === "telephone")).toHaveLength(1);
      // Not to the phone itself, nor after ten minutes.
      const own = listen(await phone("GET", "/evenements"), 120);
      expect(events(await own).filter((e) => e.event === "telephone")).toHaveLength(0);
      r.advance(10 * 60_000);
      const late = listen(await car("GET", "/evenements"), 120);
      expect(events(await late).filter((e) => e.event === "telephone")).toHaveLength(0);
    } finally {
      r.close();
    }
  });

  it("/telecommande: the short list, through the phone that lets itself be driven", async () => {
    const r = await bench(ROLES, { events: { subscribe: () => () => {} }, streamCheckMs: 1000, heartbeatMs: 1000 });
    try {
      const phone = await r.device("telephone");
      const car = await r.device("autoradio");
      const tab = await r.device("tablette");
      expect((await tab("POST", "/telecommande", { nom: "medias_etat", arguments: {} })).status).toBe(403);
      // Outside the short list: refused whatever the phone says.
      expect((await car("POST", "/telecommande", { nom: "sms_envoyer", arguments: { numero: "0612345678", texte: "x" } })).status).toBe(403);
      expect((await car("POST", "/telecommande", { nom: "etat", arguments: {} })).status).toBe(403);
      // The phone does not announce « telecommande »: refused.
      await phone("POST", "/etat", { capacites: ["medias"] });
      let res = await car("POST", "/telecommande", { nom: "medias_etat", arguments: {} });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: false, erreur: "refuse" });
      r.advance(3000);
      await phone("POST", "/etat", { capacites: ["medias", "telecommande"] });
      // The phone is not in the car (trigger « voiture » off or never told): refused, nothing sent.
      res = await car("POST", "/telecommande", { nom: "medias_etat", arguments: {} });
      expect(await res.json()).toEqual({ ok: false, erreur: "refuse", message: "Le téléphone n'est pas dans la voiture (déclencheur « voiture » éteint)." });
      expect((await phone("POST", "/declencheur", { nom: "voiture", actif: false, at: Date.now() })).status).toBe(200);
      res = await car("POST", "/telecommande", { nom: "appeler", arguments: { numero: "0612345678" } });
      expect(await res.json()).toMatchObject({ ok: false, erreur: "refuse", message: expect.stringMatching(/voiture/) });
      r.advance(3000);
      expect((await phone("POST", "/declencheur", { nom: "voiture", actif: true, at: Date.now() })).status).toBe(200);
      // No stream: offline.
      res = await car("POST", "/telecommande", { nom: "medias_etat", arguments: {} });
      expect(await res.json()).toEqual({ ok: false, erreur: "hors_ligne" });
      // With its stream, the phone answers.
      const stream = await phone("GET", "/evenements");
      const reader = stream.body!.getReader();
      await wait(30);
      const pending = car("POST", "/telecommande", { nom: "medias_etat", arguments: {} });
      let text = "";
      while (!/event: action/.test(text)) text += new TextDecoder().decode((await reader.read()).value);
      const action = events(text).find((e) => e.event === "action")!;
      expect(action.data.nom).toBe("medias_etat");
      expect((await phone("POST", "/reponse", { id: action.data.id, ok: true, resultat: { titre: "Titre", lecture: false } })).status).toBe(200);
      res = await pending;
      expect(await res.json()).toEqual({ ok: true, resultat: { titre: "Titre", lecture: false } });
      // A capability not announced: refused by the bridge.
      res = await car("POST", "/telecommande", { nom: "appeler", arguments: { numero: "0612345678" } });
      expect(await res.json()).toMatchObject({ ok: false, erreur: "refuse" });
      reader.cancel().catch(() => {});
    } finally {
      r.close();
    }
  });
});
