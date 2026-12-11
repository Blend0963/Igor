import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mountAgenda } from "./agenda-routes.js";
import { banc, type Banc } from "./coeur-test-kit.js";
import { Agenda } from "../agenda/agenda.js";

const PROPRIO = ["camille", "admins"] as const;
const FAMILLE = ["lea", "famille"] as const;
const INVITE = ["zoe", "invites"] as const;
const TEL_CAMILLE = "aaaaaaaaaaaaaaaaaaaaaaaa";
const AUTORADIO = "cccccccccccccccccccccccc";
// Le 10 décembre 2026, 9 h à Paris.
const MAINTENANT = Date.UTC(2026, 11, 10, 8, 0);

type Occ = { id: string; titre: string; debut: number; fin: number; recurrent: boolean; calendrier: string };

describe("Agenda : les routes des deux portes", () => {
  let b: Banc;
  let agenda: Agenda;
  const journal: string[] = [];
  let tours = 0;

  beforeAll(async () => {
    agenda = new Agenda({ chemin: ":memory:", fuseau: () => "Europe/Paris", now: () => MAINTENANT });
    b = await banc((router, porte) => mountAgenda(router, {
      agenda, proprietaire: () => "camille", log: (l) => journal.push(l),
      synchro: { etat: () => ({ etat: "erreur", a: MAINTENANT, erreur: "identifiants refusés" }), tourner: async () => { tours++; }, personne: () => "camille" },
    }, porte));
  });
  afterAll(() => {
    b.close();
    agenda.close();
  });

  const site = (m: string, p: string, body?: unknown, qui: readonly [string, string] = PROPRIO) => b.site(m, p, qui[0], qui[1], body);

  it("liste les calendriers (Maison d'office) et le fuseau", async () => {
    const r = await site("GET", "/agenda/calendriers");
    expect(r.status).toBe(200);
    const j = (await r.json()) as { fuseau: string; calendriers: Array<Record<string, unknown>> };
    expect(j.fuseau).toBe("Europe/Paris");
    expect(j.calendriers).toHaveLength(1);
    expect(j.calendriers[0]).toMatchObject({ nom: "Maison", sorte: "local", defaut: true, ecriture: true, montre: true });
    expect(j.calendriers[0]).not.toHaveProperty("href");
    expect(j.calendriers[0]).not.toHaveProperty("ctag");
  });

  it("ajoute, lit sur une période, modifie, supprime", async () => {
    const r = await site("POST", "/agenda/evenements", { titre: "Dentiste", debut: "2026-12-11T15:00", lieu: "Cabinet" });
    expect(r.status).toBe(200);
    const { occurrence } = (await r.json()) as { occurrence: Occ };
    expect(occurrence.titre).toBe("Dentiste");
    expect(occurrence.fin - occurrence.debut).toBe(3_600_000);
    const lu = (await (await site("GET", "/agenda/evenements?de=2026-12-11&a=2026-12-12")).json()) as { occurrences: Occ[] };
    expect(lu.occurrences.map((o) => o.titre)).toEqual(["Dentiste"]);
    const p = await site("PATCH", `/agenda/evenements/${occurrence.id}`, { debut: "2026-12-11T16:00", fin: "2026-12-11T16:30" });
    expect(p.status).toBe(200);
    const m = ((await p.json()) as { occurrence: Occ }).occurrence;
    expect(m.fin - m.debut).toBe(1_800_000);
    expect((await site("DELETE", `/agenda/evenements/${m.id}`)).status).toBe(200);
    const vide = (await (await site("GET", "/agenda/evenements?de=2026-12-11&a=2026-12-12")).json()) as { occurrences: Occ[] };
    expect(vide.occurrences).toHaveLength(0);
  });

  it("une série : supprimer une seule occurrence garde les autres", async () => {
    const r = await site("POST", "/agenda/evenements", { titre: "Piscine", debut: "2026-12-14T18:00", repetition: { frequence: "semaine" } });
    const { occurrence } = (await r.json()) as { occurrence: Occ };
    const lu = (await (await site("GET", "/agenda/evenements?de=2026-12-14&a=2027-01-05")).json()) as { occurrences: Occ[] };
    const piscines = lu.occurrences.filter((o) => o.titre === "Piscine");
    expect(piscines).toHaveLength(4);
    expect(piscines[1].recurrent).toBe(true);
    expect((await site("DELETE", `/agenda/evenements/${piscines[1].id}?portee=celle_ci`)).status).toBe(200);
    const apres = (await (await site("GET", "/agenda/evenements?de=2026-12-14&a=2027-01-05")).json()) as { occurrences: Occ[] };
    expect(apres.occurrences.filter((o) => o.titre === "Piscine")).toHaveLength(3);
    expect((await site("DELETE", `/agenda/evenements/${occurrence.id}?portee=nimporte`)).status).toBe(400);
    expect((await site("DELETE", `/agenda/evenements/${occurrence.id}?portee=serie`)).status).toBe(200);
  });

  it("refuse les demandes mal formées : période trop longue, date illisible, clé inconnue", async () => {
    expect((await site("GET", "/agenda/evenements?de=2026-12-01&a=2027-06-01")).status).toBe(400);
    expect((await site("GET", "/agenda/evenements?de=hier&a=2027-01-01")).status).toBe(400);
    expect((await site("POST", "/agenda/evenements", { titre: "x", debut: "demain" })).status).toBe(400);
    expect((await site("POST", "/agenda/evenements", { titre: "x", debut: "2026-12-11T10:00", pirate: 1 })).status).toBe(400);
    expect((await site("POST", "/agenda/evenements", { titre: "  ", debut: "2026-12-11T10:00" })).status).toBe(400);
    // Sans l'en-tête du site, aucun geste.
    expect((await b.site("POST", "/agenda/evenements", "camille", "admins", { titre: "x", debut: "2026-12-11T10:00" }, false)).status).toBe(400);
  });

  it("chacun son agenda : l'événement d'un autre répond 404 ; l'invité sans la page : 403", async () => {
    const { occurrence } = (await (await site("POST", "/agenda/evenements", { titre: "Secret", debut: "2026-12-12T10:00" })).json()) as { occurrence: Occ };
    expect((await site("PATCH", `/agenda/evenements/${occurrence.id}`, { titre: "volé" }, FAMILLE)).status).toBe(404);
    expect((await site("DELETE", `/agenda/evenements/${occurrence.id}`, undefined, FAMILLE)).status).toBe(404);
    const lea = (await (await site("GET", "/agenda/evenements?de=2026-12-12&a=2026-12-13", undefined, FAMILLE)).json()) as { occurrences: Occ[] };
    expect(lea.occurrences).toHaveLength(0);
    expect((await site("GET", "/agenda/calendriers", undefined, INVITE)).status).toBe(403);
    // Un appareil qui n'est pas administrateur (l'autoradio) n'a pas la page.
    expect((await b.app("GET", "/agenda/calendriers", AUTORADIO)).status).toBe(403);
  });

  it("l'application (appareil administrateur) agit pour son propriétaire", async () => {
    const r = await b.app("POST", "/agenda/evenements", TEL_CAMILLE, { titre: "Garage", debut: "2026-12-15", journee: true });
    expect(r.status).toBe(200);
    const lu = (await (await b.app("GET", "/agenda/evenements?de=2026-12-15&a=2026-12-16", TEL_CAMILLE)).json()) as { occurrences: Array<Occ & { journee: boolean }> };
    expect(lu.occurrences.find((o) => o.titre === "Garage")?.journee).toBe(true);
  });

  it("règle un calendrier : couleur, montré, par défaut ; en crée un local ; refuse une couleur folle", async () => {
    const { calendrier } = (await (await site("POST", "/agenda/calendriers", { nom: "Sport", couleur: "#22AA66" })).json()) as { calendrier: { id: string } };
    expect((await site("PATCH", `/agenda/calendriers/${calendrier.id}`, { defaut: true, montre: false })).status).toBe(200);
    const j = (await (await site("GET", "/agenda/calendriers")).json()) as { calendriers: Array<{ id: string; defaut: boolean; montre: boolean }> };
    expect(j.calendriers.find((c) => c.id === calendrier.id)).toMatchObject({ defaut: true, montre: false });
    expect(j.calendriers.filter((c) => c.defaut)).toHaveLength(1);
    expect((await site("PATCH", `/agenda/calendriers/${calendrier.id}`, { couleur: "red;" })).status).toBe(400);
    expect((await site("PATCH", `/agenda/calendriers/${calendrier.id}`, { nom: "x" }, FAMILLE)).status).toBe(404);
    expect((await site("DELETE", `/agenda/calendriers/${calendrier.id}`)).status).toBe(200);
  });

  it("l'état de la synchronisation : seulement pour la personne du compte Nextcloud ; « synchroniser » une fois toutes les 10 s", async () => {
    const j = (await (await site("GET", "/agenda/calendriers")).json()) as { synchro?: unknown };
    expect(j.synchro).toEqual({ etat: "erreur", a: MAINTENANT, erreur: "identifiants refusés" });
    const lea = (await (await site("GET", "/agenda/calendriers", undefined, FAMILLE)).json()) as { synchro?: unknown };
    expect(lea.synchro).toBeUndefined();
    expect((await site("POST", "/agenda/synchro")).status).toBe(200);
    expect(tours).toBe(1);
    expect((await site("POST", "/agenda/synchro")).status).toBe(429);
    expect((await site("POST", "/agenda/synchro", undefined, FAMILLE)).status).toBe(403);
    expect(tours).toBe(1);
  });

  it("le journal ne porte jamais un titre", () => {
    expect(journal.join("\n")).not.toMatch(/Dentiste|Piscine|Secret|Garage/);
  });
});
