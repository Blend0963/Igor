/**
 * Répondre à un message depuis l'autoradio : les actions `message_repondre` et `message_lu` de la
 * télécommande. Elles ne vont qu'au téléphone du MÊME propriétaire que l'autoradio (comme les gestes
 * du trajet), et le texte de la réponse n'est jamais journalisé. Tout est inventé.
 */
import { describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Send } from "./app-test-kit.js";
import { ACTIONS, ERREURS, MESSAGE_ACTIONS, REMOTE_ACTIONS } from "./phone-actions.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], phone: "tout" },
  { name: "autoradio", device: true, read: ["sensor.*"], phone: "telecommande" },
] });
const T0 = 2_000_000_000_000;
const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("les actions des messages", () => {
  it("sont dans la liste de l'autoradio, demandent la capacité « notifications »", () => {
    expect([...MESSAGE_ACTIONS].sort()).toEqual(["message_lu", "message_repondre"]);
    for (const nom of MESSAGE_ACTIONS) {
      expect(REMOTE_ACTIONS).toContain(nom);
      expect(ACTIONS[nom].capacite).toBe("notifications");
    }
    expect(ERREURS).toContain("pas_de_reponse");
  });

  it("vérifient leurs arguments strictement ; le texte est nettoyé, de 1 à 500 caractères", () => {
    const r = ACTIONS.message_repondre.arguments;
    expect(r.safeParse({ id: ID, texte: "D'accord, à ce soir" })).toMatchObject({ success: true, data: { id: ID, texte: "D'accord, à ce soir" } });
    expect(r.safeParse({ id: ID, texte: " D'accord\u0007\n à‮ ce soir " })).toMatchObject({ success: true, data: { texte: "D'accord  à ce soir" } });
    expect(r.safeParse({ id: ID, texte: "a".repeat(500) }).success).toBe(true);
    expect(r.safeParse({ id: ID, texte: "a".repeat(501) }).success).toBe(false);
    expect(r.safeParse({ id: ID, texte: " ​\n" }).success).toBe(false);
    expect(r.safeParse({ id: ID, texte: "" }).success).toBe(false);
    expect(r.safeParse({ id: "0|paquet|1|x|10", texte: "oui" }).success).toBe(false);
    expect(r.safeParse({ id: ID.toUpperCase(), texte: "oui" }).success).toBe(false);
    expect(r.safeParse({ id: ID, texte: "oui", cle: "x" }).success).toBe(false);
    expect(r.safeParse({ id: ID }).success).toBe(false);
    const l = ACTIONS.message_lu.arguments;
    expect(l.safeParse({ id: ID }).success).toBe(true);
    expect(l.safeParse({ id: ID, texte: "x" }).success).toBe(false);
    expect(l.safeParse({}).success).toBe(false);
  });
});

/** Un téléphone posé dans la voiture, qui se laisse piloter et lit ses notifications. */
async function dansLaVoiture(advance: (ms: number) => void, tel: Send): Promise<void> {
  expect((await tel("POST", "/etat", { capacites: ["telecommande", "notifications"] })).status).toBe(200);
  expect((await tel("POST", "/declencheur", { nom: "voiture", actif: true, at: T0 })).status).toBe(200);
  advance(2500);
}

describe("répondre depuis l'autoradio", () => {
  it("va au téléphone du MÊME propriétaire ; jamais à un autre ; le journal ne porte pas le texte", async () => {
    const logs: string[] = [];
    const b = await bench(ROLES, { events: { subscribe: () => () => {} }, streamCheckMs: 1000, heartbeatMs: 1000, log: (l: string) => logs.push(l) }, { log: (l) => logs.push(l) });
    try {
      const tel = await b.device("telephone", "Téléphone"), car = await b.device("autoradio", "Voiture");
      const etranger = await b.device("telephone", "Étranger", "quelqu-un-d-autre"), carOrpheline = await b.device("autoradio", "Sans personne", null);
      await dansLaVoiture(b.advance, tel);
      // L'étranger est vu en dernier, dans une voiture lui aussi : il ne reçoit rien.
      await dansLaVoiture(b.advance, etranger);
      const chezLui = etranger("GET", "/evenements");
      const flux = await tel("GET", "/evenements");
      const reader = flux.body!.getReader();
      await wait(40);
      const texte = "Réponse d'essai très personnelle";
      const demande = car("POST", "/telecommande", { nom: "message_repondre", arguments: { id: ID, texte } });
      let text = "";
      while (!/event: action/.test(text)) text += new TextDecoder().decode((await reader.read()).value);
      const action = JSON.parse(/event: action\ndata: (.*)\n/.exec(text)![1]) as { id: string; nom: string; arguments: unknown };
      expect([action.nom, action.arguments]).toEqual(["message_repondre", { id: ID, texte }]);
      expect((await tel("POST", "/reponse", { id: action.id, ok: false, erreur: "pas_de_reponse", message: "Cette application ne propose pas de réponse." })).status).toBe(200);
      expect(await (await demande).json()).toMatchObject({ ok: false, erreur: "pas_de_reponse" });

      // message_lu, de même.
      const lu = car("POST", "/telecommande", { nom: "message_lu", arguments: { id: ID } });
      while (!/"nom":"message_lu"/.test(text)) text += new TextDecoder().decode((await reader.read()).value);
      const a2 = JSON.parse([...text.matchAll(/event: action\ndata: (.*)\n/g)].at(-1)![1]) as { id: string };
      expect((await tel("POST", "/reponse", { id: a2.id, ok: true, resultat: {} })).status).toBe(200);
      expect(await (await lu).json()).toEqual({ ok: true, resultat: {} });
      reader.cancel().catch(() => {});

      const lui = await chezLui;
      const r2 = lui.body!.getReader();
      const vu = await Promise.race([r2.read().then((p) => new TextDecoder().decode(p.value)), wait(200).then(() => "")]);
      r2.cancel().catch(() => {});
      expect(vu).not.toMatch(/event: action/);
      // Un autoradio dont personne ne répond : aucun téléphone n'est « le sien ».
      expect(await (await carOrpheline("POST", "/telecommande", { nom: "message_repondre", arguments: { id: ID, texte } })).json()).toEqual({ ok: false, erreur: "hors_ligne" });
      expect(logs.join("\n")).not.toContain("essai");
      expect(logs.join("\n")).not.toContain(ID);
    } finally { b.close(); }
  });

  it("un téléphone hors de la voiture refuse", async () => {
    const b = await bench(ROLES, { events: { subscribe: () => () => {} }, streamCheckMs: 1000, heartbeatMs: 1000 });
    try {
      const tel = await b.device("telephone", "Téléphone"), car = await b.device("autoradio", "Voiture");
      expect((await tel("POST", "/etat", { capacites: ["telecommande", "notifications"] })).status).toBe(200);
      expect(await (await car("POST", "/telecommande", { nom: "message_lu", arguments: { id: ID } })).json()).toMatchObject({ ok: false, erreur: "refuse" });
    } finally { b.close(); }
  });
});
