/** La musique à la porte des appareils : un rôle qui a `son`, les routes du mur, un corps lu après la signature. Home Assistant et Music Assistant simulés. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bench, type Bench } from "./app-test-kit.js";
import { parseRoles } from "./roles.js";
import { brancherB2 } from "./b2-branchement.js";
import { haSimule, salon } from "../musique/ma-test-kit.js";
import { IMAGES_PAR_MINUTE, MUSIQUE_PAR_MINUTE } from "../musique/routes.js";

const ROLES = parseRoles({ roles: [
  { name: "proprietaire", groups: ["admins"], talk: true },
  { name: "pc", device: true, bureau: true, admin: true, son: true, read: ["*"], call: [{ services: ["media_player.media_pause"], entities: ["media_player.*"] }] },
  { name: "tablette_sans_son", device: true, admin: true, read: ["*"], call: [{ services: ["media_player.media_pause"], entities: ["media_player.*"] }] },
] });

describe("la musique par un appareil signé", () => {
  let b: Bench, ha: ReturnType<typeof haSimule>;
  const avant = { ...process.env };
  beforeEach(async () => {
    process.env.MUSIQUE_ENTREE = "01ABCDEFGH"; process.env.MUSIQUE_LECTEUR = "media_player.salon";
    ha = haSimule({ etats: [salon()] });
    const b2 = brancherB2({ ha, readState: () => undefined, devices: { list: () => [] } as never, roles: ROLES, messages: {} as never, proprietaire: () => "alice", fuseau: () => "Europe/Paris" } as never);
    b = await bench(ROLES, { coeur: (router) => b2!.monterApp(router) });
  });
  afterEach(() => { b.close(); process.env = { ...avant }; });

  it("le PC qui a `son` lit et commande ; sans `son`, rien ne passe et rien n'est commandé", async () => {
    const pc = await b.device("pc", "PC", "alice"), sans = await b.device("tablette_sans_son", "Tablette", "alice");
    const r = await (await pc("GET", "/musique/lecteur")).json() as { etat: { titre: string } };
    expect(r.etat.titre).toBe("So What"); expect(JSON.stringify(r)).not.toMatch(/token|entity_picture|media_player_proxy/);
    const p = await pc("POST", "/musique/lecteur/commande", { commande: "pause" });
    expect(p.status).toBe(200); expect(ha.appels.map((a) => a.service)).toContain("media_pause");
    ha.appels.length = 0;
    for (const chemin of ["/musique/lecteur", "/musique/lecteur/pochette", "/musique/lecteur/chercher?q=jazz", "/musique/lecteur/bibliotheque?type=album"]) expect((await sans("GET", chemin)).status, chemin).toBe(403);
    for (const chemin of ["commande", "jouer", "groupe", "favori"]) expect((await sans("POST", `/musique/lecteur/${chemin}`, { commande: "pause", uri: "deezer://track/5" })).status, chemin).toBe(403);
    expect(ha.appels).toEqual([]);
  });

  it("un corps faux, trop gros ou qui n'est pas du JSON : refusé ; un lecteur hors liste aussi", async () => {
    const pc = await b.device("pc", "PC", "alice");
    expect((await pc("POST", "/musique/lecteur/commande", { commande: "exploser" })).status).toBe(400);
    expect((await pc("POST", "/musique/lecteur/commande", Buffer.from("{"), "application/json")).status).toBe(400);
    expect((await pc("POST", "/musique/lecteur/commande", { commande: "pause", x: "y".repeat(5000) })).status).toBe(413);
    expect((await pc("POST", "/musique/lecteur/commande", { commande: "pause", lecteur: "media_player.inconnu" })).status).toBe(404);
    expect((await pc("GET", "/musique/lecteur?lecteur=media_player.inconnu")).status).toBe(404);
    expect(ha.appels.filter((a) => a.service === "media_pause")).toEqual([]);
  });

  it("les images ont leur compte : elles n'épuisent pas celui des gestes", async () => {
    const pc = await b.device("pc", "PC", "alice");
    for (let i = 0; i < IMAGES_PAR_MINUTE; i++) expect((await pc("GET", "/musique/lecteur/pochette?lecteur=media_player.salon")).status).toBe(200);
    expect((await pc("GET", "/musique/lecteur/pochette?lecteur=media_player.salon")).status).toBe(429);
    for (let i = 0; i < MUSIQUE_PAR_MINUTE; i++) expect((await pc("GET", "/musique/lecteur")).status).toBe(200);
    expect((await pc("GET", "/musique/lecteur")).status).toBe(429);
  });
});
