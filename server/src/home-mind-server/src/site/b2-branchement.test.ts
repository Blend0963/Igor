/**
 * B2 de bout en bout sur un faux mur et un faux site : la musique (Home Assistant et Music Assistant simulés), le
 * navigateur (pages, ordre `lien`), le Bureau, le pont, et les gardes (clé, rôle `wall`, droit `son`).
 * Rien de réel : ni Music Assistant, ni Deezer, ni le navigateur du mur.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express, { type NextFunction, type Request, type Response } from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { parseRoles } from "./roles.js";
import { brancherB2, type B2 } from "./b2-branchement.js";
import { haSimule, salon } from "../musique/ma-test-kit.js";
import { NotesStore } from "../notes/store.js";
import { ReconnuesStore } from "../musique/reconnues.js";
import { direAnnonce } from "./annonces-maison.js";

const ROLES = parseRoles({ roles: [
  { name: "proprietaire", groups: ["admins"], talk: true },
  { name: "invite", groups: ["invites"] },
  { name: "telephone", device: true, admin: true, phone: "tout" },
  { name: "mur", device: true, wall: true, key_locked: "mur-verrouille", son: true, talk: true },
  { name: "mur-sans-son", device: true, wall: true, key_locked: "mur-verrouille" },
  { name: "mur-verrouille", device: true },
] });
const MUR = "m".repeat(24), TEL = "t".repeat(24);
const devices = { list: () => [
  { id: MUR, name: "Mur", role: "mur", publicKey: "x", fingerprint: "x", state: "active" as const, createdAt: 0, owner: "camille" },
  { id: TEL, name: "Tel", role: "telephone", publicKey: "x", fingerprint: "x", state: "active" as const, createdAt: 0, owner: "camille" },
] };

type Json = Record<string, any>;

describe("B2 : la musique, les pages, le Bureau et le pont", () => {
  let server: Server | undefined;
  let base = "";
  let b2: B2 | undefined;
  let cle = "on";
  let role = "mur";
  let qui: { user: string; role: string } | undefined;
  const ordres: Array<{ to: string; order: unknown }> = [];
  let ha: ReturnType<typeof haSimule>;
  let notes: NotesStore;
  let reconnues: ReconnuesStore;

  beforeEach(async () => {
    cle = "on"; role = "mur"; qui = undefined; ordres.length = 0;
    process.env.MUSIQUE_ENTREE = "01ABCDEFGH";
    process.env.MUSIQUE_LECTEUR = "media_player.salon";
    process.env.MUR_PAGES_ADMIN = "Pare-feu|https://pare-feu.exemple";
    ha = haSimule({ etats: [salon(), { entity_id: "button.salon_favorite_current_song", state: "unknown", attributes: {} }], reponses: { "music_assistant.search": { playlists: [{ uri: "deezer://playlist/1", name: "Jazz du soir", media_type: "playlist" }, { uri: "deezer://playlist/2", name: "Jazz club", media_type: "playlist" }] } } });
    notes = new NotesStore();
    notes.creer("camille", { corps: "# Travail\n- [ ] Écrire le rapport\n- [x] Appeler Léa", sorte: "liste", igor: "lecture" }, "site");
    reconnues = new ReconnuesStore();
    b2 = brancherB2({
      ha, readState: (id) => (id === "binary_sensor.igor_cle" ? { state: cle } : undefined), devices: devices as never, roles: ROLES,
      messages: { order: (to: string, order: unknown) => { ordres.push({ to, order }); return 1; } } as never,
      notes, reconnues, proprietaire: () => "camille", fuseau: () => "Europe/Paris",
      oneShot: async () => "Un résumé.",
      resoudre: async (h: string) => (h.startsWith("nas.") ? ["192.168.1.5"] : ["203.0.113.10"]),
    });
    const app = express();
    app.use("/mur", (req: Request, res: Response, next: NextFunction) => {
      (req as Request & { role?: unknown }).role = ROLES.find((r) => r.name === role);
      res.locals.murDevice = MUR;
      next();
    }, b2.routeurMur({ prendre: () => true }));
    const site = express.Router();
    site.use((req: Request, _res: Response, next: NextFunction) => {
      if (qui) Object.assign(req, { who: { user: qui.user }, role: ROLES.find((r) => r.name === qui!.role) });
      next();
    });
    b2.monterSite(site);
    app.use("/site", site);
    await new Promise<void>((ok) => { server = app.listen(0, "127.0.0.1", () => ok()); });
    base = `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
  });
  afterEach(() => { server?.close(); b2?.arreter(); });

  const get = async (p: string) => { const r = await fetch(base + p); return { s: r.status, j: (await r.json().catch(() => ({}))) as Json }; };
  const post = async (p: string, corps: unknown, entetes: Record<string, string> = {}) => {
    const r = await fetch(base + p, { method: "POST", headers: { "Content-Type": "application/json", ...entetes }, body: JSON.stringify(corps) });
    return { s: r.status, j: (await r.json().catch(() => ({}))) as Json };
  };

  it("le mur lit ce qui joue, sans adresse de pochette", async () => {
    const r = await get("/mur/toile/musique");
    expect(r.s).toBe(200);
    expect(r.j.etat).toMatchObject({ titre: "So What", source: "Deezer" });
    expect(JSON.stringify(r.j)).not.toContain("token=");
  });

  it("la clé absente ferme tout", async () => {
    cle = "off";
    for (const p of ["/mur/toile/musique", "/mur/toile/pages", "/mur/toile/bureau", "/mur/toile/pont"]) expect((await get(p)).s).toBe(403);
  });

  it("un mur sans `son` lit mais ne joue pas", async () => {
    role = "mur-sans-son";
    expect((await get("/mur/toile/musique")).s).toBe(200);
    expect((await post("/mur/toile/musique/commande", { commande: "pause" })).s).toBe(403);
  });

  it("commande, joue, favori", async () => {
    expect((await post("/mur/toile/musique/commande", { commande: "pause" })).j.etat.etat).toBe("pause");
    expect((await post("/mur/toile/musique/jouer", { uri: "deezer://track/5", type: "track", mode: "add" })).s).toBe(200);
    expect(ha.appels.find((a) => a.service === "play_media")?.data).toMatchObject({ media_id: "deezer://track/5", enqueue: "add" });
    expect((await post("/mur/toile/musique/jouer", { uri: "deezer://track/5", recherche: "x" })).s).toBe(400);
    expect((await post("/mur/toile/musique/favori", {})).s).toBe(200);
    expect(ha.appels.some((a) => a.domain === "button" && a.ids[0] === "button.salon_favorite_current_song")).toBe(true);
  });

  it("les reconnues du propriétaire du mur, et les jouer", async () => {
    const r = reconnues.ranger("camille", { titre: "Hey", artiste: "Pixies", album: null, dureeS: null, deezer: "77" }, "telephone");
    expect((await get("/mur/toile/musique/reconnues")).j.reconnues).toHaveLength(1);
    expect((await post(`/mur/toile/musique/reconnues/${r.id}/jouer`, {})).s).toBe(200);
    expect(ha.appels.find((a) => a.service === "play_media")?.data.media_id).toBe("deezer://track/77");
  });

  it("le niveau 1 : « Lequel ? » puis « le deuxième »", async () => {
    const n1 = b2!.niveau1[1];
    const p = await n1("Igor, mets mon jazz", { appareil: MUR, role: ROLES[3] });
    expect(p?.phrase).toBe("Lequel ?");
    expect(p?.question).toBeTruthy();
    const q = await n1("le deuxième", { appareil: MUR, role: ROLES[3] });
    expect(q?.phrase).toBe("Je mets Jazz club.");
    expect(ha.appels.find((a) => a.service === "play_media")?.data.media_id).toBe("deezer://playlist/2");
    expect((await n1("c'est quoi ce morceau ?", { role: ROLES[3] }))?.phrase).toContain("Miles Davis");
    expect((await n1("pause", { role: ROLES[3] }))?.phrase).toBe("Pause.");
    expect(await n1("allume la lumière", { role: ROLES[3] })).toBeUndefined();
  });

  it("« je travaille » ouvre le Bureau et retient les annonces ; « j'ai fini » les dit", async () => {
    const n1 = b2!.niveau1[0];
    expect((await n1("Igor, je travaille", { role: ROLES[3] }))?.ecran).toBe("bureau");
    const dire = vi.fn(async () => {});
    expect(await direAnnonce("maison", "Rappel", dire)).toBe("retenue");
    expect(await direAnnonce("sonnette", "On sonne", dire)).toBe("dite");
    expect(dire).toHaveBeenCalledTimes(1);
    const etat = await get("/mur/toile/bureau");
    expect(etat.j.actif).toBe(true);
    expect(etat.j.taches.elements).toHaveLength(2);
    expect((await n1("j'ai fini", { role: ROLES[3] }))?.ecran).toBe("maison");
    await new Promise((r) => setTimeout(r, 10));
    expect(dire).toHaveBeenCalledTimes(2);
  });

  it("réunion : notes Action/Décision, compte rendu rangé en note fermée", async () => {
    await post("/mur/toile/bureau/reunion", { action: "debut" });
    await post("/mur/toile/bureau/note", { texte: "Action : envoyer le devis" });
    await post("/mur/toile/bureau/note", { texte: "Décision : on garde mardi" });
    const fin = await post("/mur/toile/bureau/reunion", { action: "fin" });
    expect(fin.j.actions).toHaveLength(1);
    expect(fin.j.decisions).toHaveLength(1);
    const note = notes.lire("camille", fin.j.note);
    expect(note?.igor).toBe("fermee");
    expect(note?.corps).toContain("- [ ] envoyer le devis");
  });

  it("coche une tâche de la liste Travail", async () => {
    const e = await get("/mur/toile/bureau");
    const ligne = e.j.taches.elements.find((x: Json) => !x.coche).ligne;
    expect((await post("/mur/toile/bureau/tache", { ligne, coche: true })).s).toBe(200);
    expect((await get("/mur/toile/bureau")).j.taches.elements.every((x: Json) => x.coche)).toBe(true);
  });

  it("réparation du mur : sans liste « Travail », un bouton la crée (liste, ouverte à Igor en ajout), une seule fois", async () => {
    for (const n of notes.lister("camille")) notes.supprimer("camille", n.id);
    expect((await get("/mur/toile/bureau")).j.taches).toBeNull();
    const r = await post("/mur/toile/bureau/liste", {});
    expect(r.s).toBe(200);
    expect(r.j.taches).toMatchObject({ nom: "Travail", elements: [] });
    const n = notes.lire("camille", r.j.taches.liste);
    expect(n).toMatchObject({ sorte: "liste", igor: "ajout", titre: "Travail" });
    // Un second toucher ne crée pas une seconde liste.
    expect((await post("/mur/toile/bureau/liste", {})).j.taches.liste).toBe(r.j.taches.liste);
    expect(notes.lister("camille").filter((x) => !x.supprimee)).toHaveLength(1);
    expect((await post("/mur/toile/bureau/liste", { nom: "Autre" })).s).toBe(400);
    cle = "off";
    expect((await post("/mur/toile/bureau/liste", {})).s).toBe(403);
  });

  it("les pages : admin sans adresse, ouverture par l'ordre `lien` au mur, au téléphone", async () => {
    const p = await get("/mur/toile/pages");
    expect(p.j.admin).toEqual([{ id: expect.any(String), nom: "Pare-feu" }]);
    expect(JSON.stringify(p.j)).not.toContain("pare-feu.exemple");
    expect((await post("/mur/toile/pages/ouvrir", { id: p.j.admin[0].id })).j.envoye).toBe(1);
    expect(ordres[0]).toEqual({ to: MUR, order: { kind: "lien", value: "https://pare-feu.exemple/" } });
    expect((await post("/mur/toile/pages/ouvrir", { url: "http://pas-https.exemple" })).s).toBe(400);
    expect((await post("/mur/toile/page/telephone", { url: "https://exemple.fr/a" })).j.envoye).toBe(1);
    expect(ordres[1].to).toBe(TEL);
    // Une adresse privée ne part ni au navigateur du mur ni au téléphone (I-2).
    expect((await post("/mur/toile/pages/ouvrir", { url: "https://nas.exemple.fr/" })).s).toBe(422);
    expect((await post("/mur/toile/page/telephone", { url: "https://192.168.1.5/" })).s).toBe(422);
    expect(ordres).toHaveLength(2);
  });

  it("le pont : du mur vers l'ordinateur, la boîte de la personne", async () => {
    expect((await post("/mur/toile/pont", { texte: "https://exemple.fr/devis" })).s).toBe(200);
    qui = { user: "camille", role: "proprietaire" };
    const b = await get("/site/pont");
    expect(b.j.elements[0]).toMatchObject({ sorte: "lien", de: "mur" });
    expect((await post("/site/pont", { texte: "x" })).s).toBe(400); // sans X-Igor-Site
    expect((await post("/site/pont", { texte: "Pour le mur" }, { "X-Igor-Site": "1" })).s).toBe(200);
    expect((await get("/mur/toile/pont")).j.elements.map((e: Json) => e.texte)).toEqual(["Pour le mur"]);
    qui = { user: "lea", role: "invite" };
    expect((await get("/site/pont")).j.elements).toEqual([]);
  });

  it("la musique sur le site suit le droit du son", async () => {
    qui = { user: "lea", role: "invite" };
    expect((await get("/site/musique/lecteur")).s).toBe(403);
    qui = { user: "camille", role: "proprietaire" };
    expect((await get("/site/musique/lecteur")).s).toBe(200);
    expect((await post("/site/musique/lecteur/commande", { commande: "suivant" })).s).toBe(400);
    expect((await post("/site/musique/lecteur/commande", { commande: "suivant" }, { "X-Igor-Site": "1" })).s).toBe(200);
  });
});
