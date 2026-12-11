import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Agenda } from "./agenda.js";
import { CalDav, CalDavErreur, lireMultistatus, texteXml } from "./caldav.js";
import { Synchro } from "./synchro.js";
import { fauxNextcloud, vevent, type FauxNextcloud } from "./caldav-test-kit.js";
import { versUtc } from "./temps.js";

const P = "camille";
const MDP = "VOTRE_MOT_DE_PASSE_D_ESSAI";
const TZ = "Europe/Paris";
const DEC = (j: number, h = 0) => versUtc({ a: 2026, m: 12, j, h, mi: 0 }, TZ);

describe("CalDAV : le lecteur et les adresses", () => {
  it("lit un multistatus quels que soient les préfixes, ignore les propriétés en 404", () => {
    const xml = `<?xml version="1.0"?><D:multistatus xmlns:D="DAV:"><D:response><D:href>/a/b%20c/</D:href>
      <D:propstat><D:prop><D:displayname>Perso &amp; co</D:displayname></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat>
      <D:propstat><D:prop><D:getctag/></D:prop><D:status>HTTP/1.1 404 Not Found</D:status></D:propstat></D:response></D:multistatus>`;
    const r = lireMultistatus(xml);
    expect(r).toHaveLength(1);
    expect(r[0].href).toBe("/a/b%20c/");
    expect(r[0].props).toContain("Perso &amp; co");
    expect(r[0].props).not.toContain("getctag");
    expect(texteXml("<![CDATA[a<b]]>")).toBe("a<b");
    expect(texteXml("&#233;t&#xE9;")).toBe("été");
  });

  it("n'appelle jamais une adresse d'ailleurs ni hors du dossier de l'utilisateur", () => {
    const dav = new CalDav({ base: "https://nuage.example", utilisateur: "camille", motDePasse: () => MDP });
    expect(dav.chemin("/remote.php/dav/calendars/camille/personal/x.ics")).toBe("/remote.php/dav/calendars/camille/personal/x.ics");
    expect(() => dav.chemin("https://ailleurs.example/remote.php/dav/calendars/camille/")).toThrow(CalDavErreur);
    expect(() => dav.chemin("/remote.php/dav/calendars/lea/personal/")).toThrow(CalDavErreur);
    expect(() => dav.chemin("/remote.php/dav/calendars/camille/../lea/")).toThrow(CalDavErreur);
    expect(() => dav.chemin("/remote.php/dav/calendars/camille/%2e%2e/lea/")).toThrow(CalDavErreur);
    expect(() => new CalDav({ base: "https://moi:secret@nuage.example", utilisateur: "camille", motDePasse: () => MDP })).toThrow(CalDavErreur);
  });
});

describe("Synchronisation avec Nextcloud (faux serveur)", () => {
  let nc: FauxNextcloud;
  let agenda: Agenda;
  let synchro: Synchro;
  let maintenant: number;
  let mdp: string | undefined;
  const journal: string[] = [];
  let perso: string, anniv: string;

  beforeEach(async () => {
    nc = await fauxNextcloud("camille", MDP);
    perso = `${nc.dossier}personal/`;
    anniv = `${nc.dossier}contact_birthdays/`;
    nc.calendriers.set(perso, { nom: "Personnel", couleur: "#0082C9", ecriture: true, ctag: 1, objets: new Map() });
    nc.calendriers.set(anniv, { nom: "Anniversaires", ecriture: false, ctag: 1, objets: new Map() });
    nc.calendriers.set(`${nc.dossier}taches/`, { nom: "Tâches", ecriture: true, composant: "VTODO", ctag: 1, objets: new Map() });
    nc.ajouter(perso, "dentiste", vevent("u-dentiste", "Dentiste", "2026-12-14T15:00", "2026-12-14T16:00"));
    nc.ajouter(anniv, "lea", vevent("u-lea", "Anniversaire de Léa", "2026-12-16T00:00", "2026-12-17T00:00"));
    maintenant = DEC(10, 9);
    mdp = MDP;
    agenda = new Agenda({ chemin: ":memory:", fuseau: () => TZ, now: () => maintenant });
    journal.length = 0;
    synchro = new Synchro({
      agenda,
      reglage: () => ({ dav: new CalDav({ base: nc.base, utilisateur: "camille", motDePasse: () => mdp }), personne: P }),
      log: (l) => journal.push(l),
      now: () => maintenant,
    });
  });
  afterEach(async () => {
    synchro.arreter();
    agenda.close();
    await nc.close();
  });

  const titres = () => agenda.occurrences(P, DEC(1), DEC(31)).map((o) => o.titre).sort();
  const calDe = (nom: string) => agenda.calendriers(P).find((c) => c.nom === nom)!;

  it("au premier tour : les calendriers d'événements de Nextcloud et leurs événements ; Personnel modifiable, Anniversaires non", async () => {
    await synchro.tourner();
    expect(synchro.etat()).toMatchObject({ etat: "ok" });
    const cals = agenda.calendriers(P);
    expect(cals.map((c) => c.nom).sort()).toEqual(["Anniversaires", "Maison", "Personnel"]);
    expect(calDe("Personnel")).toMatchObject({ sorte: "nextcloud", ecriture: true, couleur: "#0082C9" });
    expect(calDe("Anniversaires")).toMatchObject({ sorte: "nextcloud", ecriture: false });
    expect(titres()).toEqual(["Anniversaire de Léa", "Dentiste"]);
    // Le mot de passe n'est parti que vers le serveur réglé, et jamais dans le journal.
    expect(nc.requetes.every((r) => r.auth === "Basic " + Buffer.from(`camille:${MDP}`).toString("base64"))).toBe(true);
    expect(journal.join("\n")).not.toContain(MDP);
    expect(journal.join("\n")).not.toMatch(/Dentiste|Léa/);
  });

  it("envoie un ajout d'Igor (If-None-Match), puis une modification (If-Match) ; Nextcloud a le même événement", async () => {
    await synchro.tourner();
    const o = agenda.ajouter(P, { titre: "Garage", debut: "2026-12-15T08:00", calendrier: calDe("Personnel").id });
    expect(o.enAttente).toBe(true);
    await synchro.tourner();
    const put = nc.requetes.find((r) => r.methode === "PUT")!;
    expect(put.ifNoneMatch).toBe("*");
    const ev = agenda.evenement(P, o.evenement)!;
    expect(ev.etat).toBe("ok");
    expect(nc.calendriers.get(perso)!.objets.get(decodeURIComponent(ev.href!))?.etag).toBe(ev.etag);
    expect(nc.calendriers.get(perso)!.objets.get(decodeURIComponent(ev.href!))?.ics).toContain("SUMMARY:Garage");
    agenda.modifier(P, o.id, { titre: "Garage : vidange" });
    await synchro.tourner();
    const puts = nc.requetes.filter((r) => r.methode === "PUT");
    expect(puts[1].ifMatch).toBe(ev.etag);
    expect(nc.calendriers.get(perso)!.objets.get(decodeURIComponent(ev.href!))?.ics).toContain("SUMMARY:Garage : vidange");
    expect(titres()).toContain("Garage : vidange");
  });

  it("suit Nextcloud : un événement changé ou supprimé là-bas l'est ici", async () => {
    await synchro.tourner();
    const c = nc.calendriers.get(perso)!;
    const h = `${perso}dentiste.ics`;
    c.objets.set(h, { etag: '"autre"', ics: vevent("u-dentiste", "Dentiste (déplacé)", "2026-12-14T17:00", "2026-12-14T18:00") });
    c.ctag++;
    nc.ajouter(perso, "cine", vevent("u-cine", "Cinéma", "2026-12-18T20:00", "2026-12-18T22:00"));
    await synchro.tourner();
    expect(titres()).toEqual(["Anniversaire de Léa", "Cinéma", "Dentiste (déplacé)"]);
    c.objets.delete(h);
    c.ctag++;
    await synchro.tourner();
    expect(titres()).toEqual(["Anniversaire de Léa", "Cinéma"]);
  });

  it("ne relit rien quand l'étiquette du calendrier n'a pas changé", async () => {
    await synchro.tourner();
    const avant = nc.requetes.length;
    await synchro.tourner();
    const nouvelles = nc.requetes.slice(avant);
    expect(nouvelles.map((r) => r.methode)).toEqual(["PROPFIND"]);
  });

  it("supprime chez Nextcloud ce qu'Igor supprime (If-Match)", async () => {
    await synchro.tourner();
    const o = agenda.occurrences(P, DEC(1), DEC(31)).find((x) => x.titre === "Dentiste")!;
    agenda.supprimer(P, o.id);
    expect(titres()).toEqual(["Anniversaire de Léa"]);
    await synchro.tourner();
    const del = nc.requetes.find((r) => r.methode === "DELETE")!;
    expect(del.ifMatch).toBeTruthy();
    expect(nc.calendriers.get(perso)!.objets.size).toBe(0);
    expect(agenda.evenementsDe(calDe("Personnel").id)).toHaveLength(0);
  });

  it("un conflit : Nextcloud gagne, la version d'Igor est gardée", async () => {
    await synchro.tourner();
    const o = agenda.occurrences(P, DEC(1), DEC(31)).find((x) => x.titre === "Dentiste")!;
    agenda.modifier(P, o.id, { titre: "Dentiste (Igor)" });
    const c = nc.calendriers.get(perso)!;
    c.objets.set(`${perso}dentiste.ics`, { etag: '"nc"', ics: vevent("u-dentiste", "Dentiste (Nextcloud)", "2026-12-14T15:00", "2026-12-14T16:00") });
    c.ctag++;
    await synchro.tourner();
    expect(titres()).toContain("Dentiste (Nextcloud)");
    expect(titres()).not.toContain("Dentiste (Igor)");
    expect(agenda.conflits(P).map((x) => x.titre)).toEqual(["Dentiste (Igor)"]);
    expect(c.objets.get(`${perso}dentiste.ics`)?.ics).toContain("Dentiste (Nextcloud)");
  });

  it("hors ligne : rien n'est perdu, tout part au tour suivant", async () => {
    await synchro.tourner();
    const o = agenda.ajouter(P, { titre: "Piscine", debut: "2026-12-17T18:00", calendrier: calDe("Personnel").id });
    nc.enPanne = true;
    await synchro.tourner();
    expect(synchro.etat()).toMatchObject({ etat: "erreur", erreur: "Nextcloud injoignable" });
    expect(agenda.evenement(P, o.evenement)?.etat).toBe("a_envoyer");
    expect(titres()).toContain("Piscine");
    nc.enPanne = false;
    await synchro.tourner();
    expect(synchro.etat().etat).toBe("ok");
    expect(agenda.evenement(P, o.evenement)?.etat).toBe("ok");
  });

  it("identifiants refusés ou mot de passe absent : une erreur claire, rien d'effacé", async () => {
    await synchro.tourner();
    mdp = "mauvais";
    await synchro.tourner();
    expect(synchro.etat()).toMatchObject({ etat: "erreur", erreur: "identifiants refusés" });
    expect(titres()).toEqual(["Anniversaire de Léa", "Dentiste"]);
    mdp = undefined;
    await synchro.tourner();
    expect(synchro.etat()).toMatchObject({ etat: "erreur", erreur: "mot de passe d'application non réglé" });
    expect(titres()).toEqual(["Anniversaire de Léa", "Dentiste"]);
  });

  it("un calendrier en lecture seule chez Nextcloud le reste ici ; un calendrier retiré de Nextcloud part", async () => {
    await synchro.tourner();
    agenda.reglerCalendrier(P, calDe("Anniversaires").id, { ecriture: true });
    await synchro.tourner();
    expect(calDe("Anniversaires").ecriture).toBe(false);
    nc.calendriers.delete(anniv);
    await synchro.tourner();
    expect(agenda.calendriers(P).map((c) => c.nom).sort()).toEqual(["Maison", "Personnel"]);
  });

  it("sans réglage : « non réglée », aucun appel", async () => {
    const s = new Synchro({ agenda, reglage: () => undefined, log: () => {} });
    await s.tourner();
    expect(s.etat()).toEqual({ etat: "non_reglee" });
    expect(nc.requetes).toHaveLength(0);
  });

  it("deux tours demandés en même temps n'en font qu'un", async () => {
    await Promise.all([synchro.tourner(), synchro.tourner()]);
    expect(nc.requetes.filter((r) => r.methode === "PROPFIND" && r.chemin === nc.dossier)).toHaveLength(1);
  });
});
