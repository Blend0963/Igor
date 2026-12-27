import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { mountMemoire } from "./memoire-routes.js";
import { banc, fausseMemoire, type Banc } from "./coeur-test-kit.js";
import { OrigineFaits } from "../memory/origine.js";
import { InMemoryConversationStore } from "../memory/conversation-memory.js";
import { EFFACEMENT_MS } from "./memoire.js";

const PROPRIO = ["camille", "admins"] as const;
const FAMILLE = ["lea", "famille"] as const;
const TEL_CAMILLE = "aaaaaaaaaaaaaaaaaaaaaaaa";
const TEL_LEA = "bbbbbbbbbbbbbbbbbbbbbbbb";
const AUTORADIO = "cccccccccccccccccccccccc";

describe("Mémoire (K4) : la page du propriétaire", () => {
  let b: Banc;
  let now = 1_000_000;
  const lignes: string[] = [];
  const memoire = fausseMemoire();
  const origines = new OrigineFaits(":memory:", () => now);
  const conversations = new InMemoryConversationStore();
  let proprietaire: string | undefined = "camille";

  beforeAll(async () => {
    b = await banc((router, porte) =>
      mountMemoire(router, {
        memoire, origines, conversations, proprietaire: () => proprietaire, apprentissage: () => "explicit",
        log: (l) => lignes.push(l), now: () => now,
      }, porte)
    );
  });
  afterAll(() => b.close());
  beforeEach(() => {
    memoire.faits.clear();
    proprietaire = "camille";
    lignes.length = 0;
  });

  const site = (m: string, p: string, body?: unknown, qui: readonly [string, string] = PROPRIO, enTete = true) => b.site(m, p, qui[0], qui[1], body, enTete);

  it("liste les faits, avec leur origine, et cherche sans accents", async () => {
    const id = await memoire.addFact("camille", "Vous préférez 19 °C dans la chambre la nuit.", "preference", 0.9);
    origines.noter("camille", id, { porte: "site", filId: "abc", a: 123, phrase: "retiens 19 degrés", messageId: "m1", conversationId: "mado-thread:abc", demande: true });
    await memoire.addFact("camille", "Vous vous appelez Camille.", "identity", 1);
    await memoire.addFact("lea", "Léa aime le chocolat.", "preference", 1);
    const r = await site("GET", "/memoire");
    expect(r.status).toBe(200);
    const j = (await r.json()) as { faits: Array<Record<string, unknown>>; filsSeuls: number; oublies: unknown[]; apprentissage: string };
    expect(j.faits).toHaveLength(2);
    const f = j.faits.find((x) => x.id === id)!;
    expect(f).toMatchObject({ texte: "Vous préférez 19 °C dans la chambre la nuit.", categorie: "preference", confiance: 0.9, origine: { porte: "site", filId: "abc", a: 123, phrase: "retiens 19 degrés" } });
    expect(typeof f.cree).toBe("number");
    expect(typeof f.vu).toBe("number");
    expect((f.origine as Record<string, unknown>).messageId).toBeUndefined();
    expect(j.filsSeuls).toBe(0);
    expect(j.apprentissage).toBe("explicit");
    const q = (await (await site("GET", "/memoire?q=prefere")).json()) as { faits: unknown[] };
    expect(q.faits).toHaveLength(1);
    const c = (await (await site("GET", "/memoire?categorie=identity")).json()) as { faits: unknown[] };
    expect(c.faits).toHaveLength(1);
  });

  it("le PC administrateur du propriétaire lit la mémoire et peut « tout effacer », comme le téléphone administrateur", async () => {
    const PC = "999999999999999999999999";
    await memoire.addFact("camille", "Vous vous appelez Camille.", "identity", 1);
    expect((await b.app("GET", "/memoire", PC)).status).toBe(200);
    // Le même geste en deux temps que partout : un jeton, puis le mot « EFFACER ».
    const demande = await b.app("POST", "/memoire/effacement", PC);
    expect(demande.status).toBe(200);
    const { jeton } = (await demande.json()) as { jeton: string };
    expect((await b.app("POST", "/memoire/effacement/confirmer", PC, { jeton, mot: "effacer" })).status).not.toBe(200);
    expect(memoire.faits.get("camille")?.length).toBe(1);
    expect((await b.app("POST", "/memoire/effacement/confirmer", PC, { jeton, mot: "EFFACER" })).status).toBe(200);
    expect(memoire.faits.get("camille")?.length ?? 0).toBe(0);
  });

  it("est au propriétaire seul : 403 pour une autre personne, un appareil d'une autre personne, 503 sans propriétaire", async () => {
    expect((await site("GET", "/memoire", undefined, FAMILLE)).status).toBe(403);
    expect((await b.app("GET", "/memoire", TEL_LEA)).status).toBe(403);
    expect((await b.app("GET", "/memoire", AUTORADIO)).status).toBe(403);
    expect((await b.app("GET", "/memoire", TEL_CAMILLE)).status).toBe(200);
    proprietaire = undefined;
    expect((await site("GET", "/memoire")).status).toBe(503);
  });

  it("refuse un geste sans X-Igor-Site", async () => {
    expect((await site("POST", "/memoire", { texte: "Un fait assez long.", categorie: "preference" }, PROPRIO, false)).status).toBe(400);
  });

  it("ajoute à la main (doublon refusé), corrige sur place en gardant l'origine", async () => {
    const r = await site("POST", "/memoire", { texte: "Vous aimez le thé vert.", categorie: "preference" });
    expect(r.status).toBe(200);
    const { id } = (await r.json()) as { id: string };
    expect(origines.lire(id)).toMatchObject({ porte: "site", main: true, a: now });
    expect((await site("POST", "/memoire", { texte: "Vous aimez le thé vert.", categorie: "preference" })).status).toBe(409);
    expect((await site("POST", "/memoire", { texte: "x", categorie: "nimporte" })).status).toBe(400);

    const p = await site("PATCH", `/memoire/${id}`, { texte: "Vous aimez le thé vert sans sucre." });
    expect(p.status).toBe(200);
    const { id: nouvel } = (await p.json()) as { id: string };
    expect(nouvel).not.toBe(id);
    const faits = await memoire.getFacts("camille");
    expect(faits.map((f) => f.content)).toEqual(["Vous aimez le thé vert sans sucre."]);
    expect(faits[0].category).toBe("preference");
    expect(origines.lire(nouvel)).toMatchObject({ porte: "site", main: true, corrige: true });
    expect((await site("PATCH", "/memoire/inconnu", { texte: "abc def" })).status).toBe(404);
  });

  it("DELETE ?message=1 efface le fait et son message d'origine ; le fait se rend 30 jours, sans la phrase", async () => {
    const msg = conversations.storeMessage("mado-thread:abc", "camille", "user", "retiens que j'aime le thé");
    conversations.storeMessage("mado-thread:abc", "camille", "assistant", "Noté.");
    const id = await memoire.addFact("camille", "Vous aimez le thé.", "preference", 0.9);
    origines.noter("camille", id, { porte: "site", filId: "abc", a: 5, phrase: "retiens que j'aime le thé", messageId: msg, conversationId: "mado-thread:abc" });
    const d = await site("DELETE", `/memoire/${id}?message=1`);
    expect(d.status).toBe(200);
    expect(await d.json()).toEqual({ ok: true, messageEfface: true });
    expect(await memoire.getFacts("camille")).toEqual([]);
    expect((await conversations.getConversationHistory("mado-thread:abc")).map((m) => m.content)).toEqual(["Noté."]);
    expect(lignes.join("\n")).not.toContain("thé");

    const liste = (await (await site("GET", "/memoire")).json()) as { oublies: Array<{ id: string; raison: string }> };
    expect(liste.oublies).toHaveLength(1);
    expect(liste.oublies[0].raison).toBe("vous");
    const rendu = await site("POST", `/memoire/oublies/${liste.oublies[0].id}/rendre`);
    expect(rendu.status).toBe(200);
    const { id: back } = (await rendu.json()) as { id: string };
    expect((await memoire.getFacts("camille")).map((f) => f.content)).toEqual(["Vous aimez le thé."]);
    expect(origines.lire(back)).toMatchObject({ porte: "site", filId: "abc" });
    expect(origines.lire(back)?.phrase).toBeUndefined();
    expect((await site("POST", `/memoire/oublies/${liste.oublies[0].id}/rendre`)).status).toBe(404);
  });

  it("DELETE sans message garde le message d'origine", async () => {
    const msg = conversations.storeMessage("mado-thread:x", "camille", "user", "retiens ceci");
    const id = await memoire.addFact("camille", "Un fait gardé.", "pattern", 0.9);
    origines.noter("camille", id, { porte: "site", a: 5, messageId: msg, conversationId: "mado-thread:x" });
    const d = await site("DELETE", `/memoire/${id}`);
    expect(await d.json()).toEqual({ ok: true, messageEfface: false });
    expect(await conversations.getConversationHistory("mado-thread:x")).toHaveLength(1);
    expect((await site("DELETE", `/memoire/${id}`)).status).toBe(404);
  });

  it("tout effacer en deux temps : jeton expiré ou mot faux, rien n'est effacé", async () => {
    await memoire.addFact("camille", "Fait un.", "identity", 1);
    await memoire.addFact("camille", "Fait deux.", "identity", 1);
    const e1 = await site("POST", "/memoire/effacement");
    const { jeton, nombre } = (await e1.json()) as { jeton: string; nombre: number };
    expect(nombre).toBe(2);
    expect((await site("POST", "/memoire/effacement/confirmer", { jeton, mot: "effacer" })).status).toBe(400);
    expect((await site("POST", "/memoire/effacement/confirmer", { jeton: "0".repeat(48), mot: "EFFACER" })).status).toBe(400);
    expect((await b.app("POST", "/memoire/effacement/confirmer", TEL_LEA, { jeton, mot: "EFFACER" })).status).toBe(403);
    expect(await memoire.getFactCount("camille")).toBe(2);
    now += EFFACEMENT_MS + 1;
    expect((await site("POST", "/memoire/effacement/confirmer", { jeton, mot: "EFFACER" })).status).toBe(400);
    expect(await memoire.getFactCount("camille")).toBe(2);

    const { jeton: j2 } = (await (await b.app("POST", "/memoire/effacement", TEL_CAMILLE)).json()) as { jeton: string };
    const ok = await b.app("POST", "/memoire/effacement/confirmer", TEL_CAMILLE, { jeton: j2, mot: "EFFACER" });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ efface: 2 });
    expect(await memoire.getFactCount("camille")).toBe(0);
    expect(lignes.some((l) => l.includes("2 faits"))).toBe(true);
    // Un jeton ne sert qu'une fois.
    expect((await b.app("POST", "/memoire/effacement/confirmer", TEL_CAMILLE, { jeton: j2, mot: "EFFACER" })).status).toBe(400);
  });

  it("exporte les faits en JSON, avec la phrase d'origine", async () => {
    const id = await memoire.addFact("camille", "Vous aimez le jazz.", "preference", 0.7);
    origines.noter("camille", id, { porte: "voix", a: 9, phrase: "j'aime le jazz", messageId: "m9" });
    const r = await site("GET", "/memoire/export");
    expect(r.headers.get("content-disposition")).toContain("attachment");
    const j = (await r.json()) as { faits: Array<Record<string, unknown>> };
    expect(j.faits).toEqual([{ texte: "Vous aimez le jazz.", categorie: "preference", confiance: 0.7, cree: 9, origine: { porte: "voix", a: 9, phrase: "j'aime le jazz" } }]);
  });

  it("compte les souvenirs des fils seuls", async () => {
    conversations.storeMessage("mado-thread:t1", "camille", "user", "bonjour");
    await memoire.addFact("camille@mado-thread.t1", "Un souvenir du fil.", "pattern", 1);
    const j = (await (await site("GET", "/memoire")).json()) as { filsSeuls: number };
    expect(j.filsSeuls).toBe(1);
  });
});
