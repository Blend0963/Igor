import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mountRappels } from "./rappels-routes.js";
import { banc, APPAREILS_BANC, ROLES_BANC, type Banc } from "./coeur-test-kit.js";
import { livraisonRappels, versRappel, type RappelsDeps } from "./rappels.js";
import { Scheduler, type ScheduledTask } from "../jobs/scheduler.js";
import type { IChatEngine } from "../llm/interface.js";

const TZ = "Europe/Paris";
const JOUR = 86_400_000;
const PROPRIO = ["camille", "admins"] as const;
const FAMILLE = ["lea", "famille"] as const;
const INVITE = ["zoe", "invites"] as const;
const TEL_CAMILLE = "aaaaaaaaaaaaaaaaaaaaaaaa";
const TEL_LEA = "bbbbbbbbbbbbbbbbbbbbbbbb";

describe("Rappels (K5) : chacun les siens, les communs, où ils sonnent", () => {
  let b: Banc;
  let scheduler: Scheduler;
  const notifies: Array<{ to: string; title: string; text: string }> = [];
  const pousses: Array<{ owner: string; titre?: string }> = [];
  const ha: Array<{ domain: string; service: string; ids: string[]; data: Record<string, unknown> }> = [];
  const repli = vi.fn().mockResolvedValue(undefined);
  let deps: RappelsDeps;

  beforeAll(async () => {
    scheduler = new Scheduler({ llm: { chat: vi.fn() } as unknown as IChatEngine, notify: vi.fn().mockResolvedValue(undefined), timeZone: async () => TZ });
    deps = {
      scheduler,
      proprietaire: () => "camille",
      appareils: { list: () => APPAREILS_BANC },
      roles: ROLES_BANC,
      messages: { notify: (to, title, text) => { notifies.push({ to, title, text }); return 1; } },
      autoradio: { pousser: (owner, d) => { pousses.push({ owner: owner!, titre: d.titre }); return 1; } },
      ha: { call: async (domain, service, ids, data) => { ha.push({ domain, service, ids, data }); return {}; } },
      maisonVoix: () => "media_player.salon",
      ttsEntite: () => "tts.igor",
      repli,
      log: () => {},
    };
    scheduler.setTaskDelivery(livraisonRappels(deps));
    b = await banc((router, porte) => mountRappels(router, deps, porte));
  });
  afterAll(() => b.close());
  beforeEach(() => {
    notifies.length = 0;
    pousses.length = 0;
    ha.length = 0;
    repli.mockClear();
  });

  const site = (m: string, p: string, body?: unknown, qui: readonly [string, string] = PROPRIO) => b.site(m, p, qui[0], qui[1], body);
  const demain = () => Date.now() + JOUR;

  it("crée un rappel (téléphone par défaut), le liste au format K5", async () => {
    const quand = demain();
    const r = await site("POST", "/rappels", { texte: "Sortir les poubelles jaunes", quand });
    expect(r.status).toBe(200);
    const { id } = (await r.json()) as { id: string };
    const liste = (await (await site("GET", "/rappels")).json()) as { rappels: Array<Record<string, unknown>> };
    const rappel = liste.rappels.find((x) => x.id === id)!;
    expect(rappel).toMatchObject({ texte: "Sortir les poubelles jaunes", ou: ["telephone"], etat: "actif", commun: false, sorte: "rappel" });
    expect(Math.abs((rappel.quand as number) - quand)).toBeLessThan(60_000);
    expect(rappel.repete).toBeUndefined();
  });

  it("répète chaque semaine (jours 1..7, lundi = 1) et chaque mois", async () => {
    const r = await site("POST", "/rappels", { texte: "Arroser", quand: demain(), repete: { tous: "semaine", jours: [3, 6] }, ou: ["maison"] });
    const { id } = (await r.json()) as { id: string };
    expect(scheduler.get(id)?.schedule).toMatchObject({ type: "weekly", days: [3, 6] });
    const r2 = await site("POST", "/rappels", { texte: "Dimanche", quand: demain(), repete: { tous: "semaine", jours: [7] } });
    expect(scheduler.get(((await r2.json()) as { id: string }).id)?.schedule).toMatchObject({ type: "weekly", days: [0] });
    const liste = (await (await site("GET", "/rappels")).json()) as { rappels: Array<Record<string, unknown>> };
    expect(liste.rappels.find((x) => x.id === id)).toMatchObject({ repete: { tous: "semaine", jours: [3, 6] }, ou: ["maison"] });
    const m = await site("POST", "/rappels", { texte: "Loyer", quand: demain(), repete: { tous: "mois" } });
    expect(scheduler.get(((await m.json()) as { id: string }).id)?.schedule.type).toBe("monthly");
  });

  it("refuse une heure passée, un lieu inconnu, un texte vide", async () => {
    expect((await site("POST", "/rappels", { texte: "x", quand: Date.now() - 60_000 })).status).toBe(400);
    expect((await site("POST", "/rappels", { texte: "x", quand: demain(), ou: ["ailleurs"] })).status).toBe(400);
    expect((await site("POST", "/rappels", { texte: "  ", quand: demain() })).status).toBe(400);
  });

  it("chacun ne voit que les siens et les communs ; ceux d'un autre : 404", async () => {
    const r = await site("POST", "/rappels", { texte: "Rappel de Camille", quand: demain() });
    const { id } = (await r.json()) as { id: string };
    const c = await site("POST", "/rappels", { texte: "Rappel commun", quand: demain(), commun: true });
    const { id: commun } = (await c.json()) as { id: string };
    const lea = (await (await site("GET", "/rappels", undefined, FAMILLE)).json()) as { rappels: Array<{ id: string; commun: boolean }> };
    expect(lea.rappels.map((x) => x.id)).toContain(commun);
    expect(lea.rappels.map((x) => x.id)).not.toContain(id);
    expect((await site("PATCH", `/rappels/${id}`, { texte: "volé" }, FAMILLE)).status).toBe(404);
    expect((await site("DELETE", `/rappels/${id}`, undefined, FAMILLE)).status).toBe(404);
    expect((await site("POST", `/rappels/${id}/essai`, undefined, FAMILLE)).status).toBe(404);
    // Un commun ne se change que par le propriétaire.
    expect((await site("DELETE", `/rappels/${commun}`, undefined, FAMILLE)).status).toBe(404);
    expect((await b.app("PATCH", `/rappels/${id}`, TEL_LEA, { texte: "volé" })).status).toBe(404);
    // Léa crée les siens, sans commun ni tâche.
    expect((await site("POST", "/rappels", { texte: "Piano", quand: demain() }, FAMILLE)).status).toBe(200);
    expect((await site("POST", "/rappels", { texte: "Piano", quand: demain(), commun: true }, FAMILLE)).status).toBe(403);
    expect((await site("POST", "/rappels", { texte: "Piano", quand: demain(), sorte: "tache" }, FAMILLE)).status).toBe(403);
    // Un invité sans la page n'a rien.
    expect((await site("GET", "/rappels", undefined, INVITE)).status).toBe(403);
  });

  it("suspend, reprend, modifie et supprime ; l'application en appareil administrateur aussi", async () => {
    const { id } = (await (await b.app("POST", "/rappels", TEL_CAMILLE, { texte: "Plombier", quand: demain() })).json()) as { id: string };
    expect((await b.app("PATCH", `/rappels/${id}`, TEL_CAMILLE, { etat: "suspendu" })).status).toBe(200);
    expect(scheduler.get(id)?.paused).toBe(true);
    const lu = (await (await b.app("GET", "/rappels", TEL_CAMILLE)).json()) as { rappels: Array<{ id: string; etat: string }> };
    expect(lu.rappels.find((x) => x.id === id)?.etat).toBe("suspendu");
    expect((await b.app("PATCH", `/rappels/${id}`, TEL_CAMILLE, { etat: "actif", texte: "Appeler le plombier", ou: ["telephone", "autoradio"] })).status).toBe(200);
    expect(scheduler.get(id)).toMatchObject({ paused: false, text: "Appeler le plombier", where: ["telephone", "autoradio"] });
    expect((await b.app("PATCH", `/rappels/${id}`, TEL_CAMILLE, { etat: "passe" })).status).toBe(400);
    expect((await b.app("DELETE", `/rappels/${id}`, TEL_CAMILLE)).status).toBe(200);
    expect(scheduler.get(id)).toBeUndefined();
  });

  it("l'essai sonne tout de suite là où il est réglé : téléphones de la personne, autoradio, maison", async () => {
    const { id } = (await (await site("POST", "/rappels", { texte: "Essai", quand: demain(), ou: ["telephone", "autoradio", "maison"] })).json()) as { id: string };
    const r = await site("POST", `/rappels/${id}/essai`);
    expect(r.status).toBe(200);
    // Seulement le téléphone de Camille (rôle notify), pas celui de Léa ni l'autoradio par ce chemin.
    expect(notifies).toEqual([{ to: TEL_CAMILLE, title: "⏰ Rappel (essai)", text: "Essai" }]);
    expect(pousses).toEqual([{ owner: "camille", titre: "⏰ Rappel (essai)" }]);
    expect(ha.find((c) => c.domain === "tts")).toMatchObject({ service: "speak", ids: ["tts.igor"], data: { media_player_entity_id: "media_player.salon", message: "Essai" } });
    expect(ha.find((c) => c.domain === "persistent_notification")).toMatchObject({ service: "create" });
    expect(repli).not.toHaveBeenCalled();
  });

  it("un rappel commun va aux téléphones de chacun", async () => {
    const { id } = (await (await site("POST", "/rappels", { texte: "Commun", quand: demain(), commun: true })).json()) as { id: string };
    await site("POST", `/rappels/${id}/essai`);
    expect(notifies.map((n) => n.to).sort()).toEqual([TEL_CAMILLE, TEL_LEA]);
  });

  it("personne pour le recevoir : le canal de secours de Home Assistant", async () => {
    const livrer = livraisonRappels({ ...deps, appareils: { list: () => [] } });
    await livrer({ id: "x", userId: "camille", kind: "reminder", text: "Seul", schedule: { type: "once", at: "" }, nextRunAt: "", createdAt: "" } as ScheduledTask, "⏰ Rappel", "Seul");
    expect(repli).toHaveBeenCalledWith("⏰ Rappel", "Seul");
  });

  it("le rappel d'une autre personne ne part jamais par le canal de secours du propriétaire", async () => {
    const livrer = livraisonRappels({ ...deps, appareils: { list: () => [] } });
    await livrer({ id: "y", userId: "lea", kind: "reminder", text: "Privé", schedule: { type: "once", at: "" }, nextRunAt: "", createdAt: "" } as ScheduledTask, "⏰ Rappel", "Privé");
    expect(repli).not.toHaveBeenCalled();
  });

  it("« maison » est réservé au propriétaire : refusé à la création et à la modification, ignoré à la livraison", async () => {
    const cree = await site("POST", "/rappels", { texte: "Chez tout le monde", quand: demain(), ou: ["maison"] }, FAMILLE);
    expect(cree.status).toBe(403);
    expect(await cree.json()).toEqual({ error: "« Maison » est réservé au propriétaire d'Igor" });
    const { id } = (await (await site("POST", "/rappels", { texte: "Piano", quand: demain() }, FAMILLE)).json()) as { id: string };
    const modifie = await site("PATCH", `/rappels/${id}`, { ou: ["telephone", "maison"] }, FAMILLE);
    expect(modifie.status).toBe(403);
    expect(scheduler.get(id)?.where).toEqual(["telephone"]);
    // Un rappel de Léa réglé « maison » par un autre chemin (dit à Igor) : la maison n'est pas utilisée.
    const livrer = livraisonRappels(deps);
    const fait = await livrer({ id: "z", userId: "lea", kind: "reminder", text: "Maison", where: ["telephone", "maison"], schedule: { type: "once", at: "" }, nextRunAt: "", createdAt: "" } as ScheduledTask, "⏰ Rappel", "Maison");
    expect(fait.maison).toBe(false);
    expect(ha).toEqual([]);
    expect(notifies.map((n) => n.to)).toEqual([TEL_LEA]);
  });

  it("« Essayer » : trois par minute et par personne, puis 429", async () => {
    const { id } = (await (await site("POST", "/rappels", { texte: "Essai répété", quand: demain() }, FAMILLE)).json()) as { id: string };
    for (let i = 0; i < 3; i++) expect((await site("POST", `/rappels/${id}/essai`, undefined, FAMILLE)).status).toBe(200);
    const trop = await site("POST", `/rappels/${id}/essai`, undefined, FAMILLE);
    expect(trop.status).toBe(429);
    expect(await trop.json()).toEqual({ error: "trois essais par minute au plus : réessayez dans un instant" });
    // Les autres personnes ne sont pas gênées.
    const { id: autre } = (await (await site("POST", "/rappels", { texte: "Le mien", quand: demain() })).json()) as { id: string };
    expect((await site("POST", `/rappels/${autre}/essai`)).status).toBe(200);
  });

  it("les passés restent 30 jours, avec leur heure", async () => {
    const t0 = Date.now();
    const t = await scheduler.add({ userId: "camille", kind: "reminder", text: "Passé", schedule: { type: "once", at: new Date(t0 + 60_000).toISOString() } });
    await scheduler.tick(new Date(t0 + 120_000));
    const v = versRappel(scheduler.get(t.id)!, "camille");
    expect(v).toMatchObject({ etat: "passe", passeA: t0 + 120_000, quand: t0 + 120_000 });
  });

  it("le résumé du matin se montre, se règle ailleurs, ne se supprime pas", async () => {
    await scheduler.configureBriefing({ userId: "camille", time: "07:15" });
    const liste = (await (await site("GET", "/rappels")).json()) as { rappels: Array<Record<string, unknown>> };
    expect(liste.rappels.find((x) => x.id === "morning-briefing")).toMatchObject({ resume: true, sorte: "tache", repete: { tous: "jour" } });
    expect((await site("DELETE", "/rappels/morning-briefing")).status).toBe(403);
    expect((await site("PATCH", "/rappels/morning-briefing", { texte: "autre chose" })).status).toBe(403);
    expect((await site("PATCH", "/rappels/morning-briefing", { ou: ["maison"] })).status).toBe(200);
  });
});
