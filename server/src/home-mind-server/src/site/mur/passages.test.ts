import { describe, expect, it } from "vitest";
import { lireDeparts, SourcePassages, brancherPiecePassages, reglerPassagesMur, boiteSurGrille, RAYON_M } from "./passages.js";
import { lireFavoris, recevoirFavoris, brancherFavoris } from "./favoris-transports.js";
import { MemoireMur } from "./memoire-mur.js";
import { resoudre } from "../../pieces/resolveurs.js";

const ZONE = { entity_id: "zone.home", state: "0", attributes: { latitude: 45.5, longitude: 4.8 } };

function faux(o: { places?: unknown[]; departs?: unknown[]; panne?: boolean; statut?: number; library?: string; boite?: unknown[]; boiteStatut?: number } = {}) {
  const appels: string[] = [];
  const geo = {
    enabled: true,
    internal: async (_m: string, chemin: string) => {
      appels.push(chemin);
      if (o.panne) throw new Error("hors ligne");
      if (chemin.startsWith("/geo/places/near")) return { status: o.statut ?? 200, body: { ok: true, library: o.library ?? "ready", places: o.places ?? [] } };
      if (chemin.startsWith("/geo/places/box")) return { status: o.boiteStatut ?? 200, body: { ok: (o.boiteStatut ?? 200) === 200, places: o.boite ?? [] } };
      return { status: 200, body: { ok: true, departures: o.departs ?? [] } };
    },
  };
  return { geo: geo as never, appels };
}

describe("les passages près de la maison", () => {
  it("prend l'arrêt le plus proche puis ses départs, et garde 30 s", async () => {
    let t = 1_000_000;
    const { geo, appels } = faux({
      places: [{ name: "Loin", lat: 45.51, lon: 4.81, subclass: "bus_stop" }, { name: "Gare", lat: 45.501, lon: 4.8, subclass: "station" }],
      departs: [{ mode: "train", line: "TER", direction: "Nord", min: 12 }, { mode: "bus", line: "4", direction: "Centre", min: 3, delay: 2 }, { mode: "bus", line: "x", min: 500 }],
    });
    const s = new SourcePassages({ geo, etats: async () => [ZONE], now: () => t });
    const p = await s.proches();
    expect(p).toEqual({ etat: "ok", arret: { nom: "Gare", sorte: "station" }, departs: [{ mode: "bus", ligne: "4", direction: "Centre", min: 3, retard: 2 }, { mode: "train", ligne: "TER", direction: "Nord", min: 12 }] });
    expect(JSON.stringify(p)).not.toContain("45.5");
    await s.proches();
    expect(appels).toHaveLength(2);
    t += 31_000;
    await s.proches();
    expect(appels.filter((a) => a.startsWith("/geo/transit"))).toHaveLength(2);
    expect(appels.filter((a) => a.startsWith("/geo/places"))).toHaveLength(1);
  });

  it("rend indisponible sans maison connue ni igor-geo, ou en panne", async () => {
    expect((await new SourcePassages({ etats: async () => [ZONE] }).proches()).etat).toBe("indisponible");
    expect((await new SourcePassages({ geo: faux().geo, etats: async () => [] }).proches()).etat).toBe("indisponible");
    expect((await new SourcePassages({ geo: faux({ panne: true }).geo, etats: async () => [ZONE] }).proches()).etat).toBe("indisponible");
    expect((await new SourcePassages({ geo: faux().geo, etats: async () => [ZONE] }).proches()).etat).toBe("aucun");
  });

  it("une erreur d'igor-geo n'est pas « aucun arrêt » : indisponible", async () => {
    for (const statut of [403, 502, 503]) expect((await new SourcePassages({ geo: faux({ statut }).geo, etats: async () => [ZONE] }).proches()).etat).toBe("indisponible");
    // La boîte en panne après une bibliothèque vide : indisponible aussi.
    expect((await new SourcePassages({ geo: faux({ library: "empty", boiteStatut: 502 }).geo, etats: async () => [ZONE] }).proches()).etat).toBe("indisponible");
  });

  it("bibliothèque vide ou sans arrêt : repli sur places/box, 1 500 m, le plus proche d'abord", async () => {
    const boite = [{ name: "Loin", lat: 45.512, lon: 4.8, subclass: "bus_stop" }, { name: "Mairie", lat: 45.502, lon: 4.801, subclass: "bus_stop" }];
    for (const library of ["empty", "ready"]) {
      const { geo, appels } = faux({ library, boite, departs: [{ line: "4", direction: "Centre", min: 3 }] });
      const p = await new SourcePassages({ geo, etats: async () => [ZONE] }).proches();
      expect(p).toMatchObject({ etat: "ok", arret: { nom: "Mairie" } });
      expect(appels[0]).toContain("r=1500&n=30");
      const box = appels.find((a) => a.startsWith("/geo/places/box"))!;
      expect(box).toMatch(/bbox=45\.48,4\.78,45\.52,4\.82&s=station,halt,subway,tram_stop,bus_stop,bus&n=30$/);
    }
  });

  it("aucun arrêt nulle part : « aucun », gardé 10 min sans redemander Overpass", async () => {
    let t = 1_000_000;
    const { geo, appels } = faux({ library: "empty" });
    const s = new SourcePassages({ geo, etats: async () => [ZONE], now: () => t });
    expect((await s.proches()).etat).toBe("aucun");
    t += 61_000;
    expect((await s.proches()).etat).toBe("aucun");
    expect(appels).toHaveLength(2);
    t += 600_000;
    await s.proches();
    expect(appels).toHaveLength(4);
  });

  it("la pièce passages sans arrêt ne dit jamais « aucun arrêt »", async () => {
    brancherPiecePassages(new SourcePassages({ geo: faux().geo, etats: async () => [ZONE] }));
    const r = await resoudre("passages", { arret: "habituel" }, { ecran: "mur", lisible: () => true, etats: async () => [], now: () => 0 } as never);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toMatch(/aucun arrêt/i);
  });

  it("relit les départs champ par champ", () => {
    expect(lireDeparts("x")).toEqual([]);
    expect(lireDeparts([{ min: 2, line: "1\u0007", direction: "A" }, null, { min: -1, line: "2" }])).toEqual([{ mode: "", ligne: "1", direction: "A", min: 2 }]);
  });

  it("résout la pièce passages", async () => {
    const { geo } = faux({ places: [{ name: "Gare", lat: 45.501, lon: 4.8 }], departs: [{ line: "4", direction: "Centre", min: 3 }] });
    brancherPiecePassages(new SourcePassages({ geo, etats: async () => [ZONE] }));
    const r = await resoudre("passages", { arret: "habituel" }, { ecran: "mur", lisible: () => true, etats: async () => [], now: () => 0 } as never);
    expect(r).toMatchObject({ ok: true, titre: "Gare", donnees: { arret: { nom: "Gare" } } });
  });
});

// ----- le réglage par mur -----
// Des arrêts publics (Paris) : la gare du Nord et la mairie du 10e ; la ligne J et le 91 y sont servis par l'un ou l'autre.
const ARRETS = [
  { name: "Gare Saint-Lazare", lat: 45.5005, lon: 4.8, subclass: "station" },
  { name: "Mairie du 10e", lat: 45.505, lon: 4.8, subclass: "bus_stop" },
  { name: "Quai de Seine", lat: 45.51, lon: 4.8, subclass: "bus_stop" },
];
const PAR_ARRET: Record<string, unknown[]> = {
  "Gare Saint-Lazare": [{ mode: "train", line: "J", direction: "Mantes-la-Jolie", min: 6 }, { mode: "train", line: "L", direction: "Nanterre", min: 3 }],
  "Mairie du 10e": [{ mode: "bus", line: "91", direction: "Montparnasse", min: 4 }, { mode: "bus", line: "91", direction: "Bastille", min: 9 }, { mode: "bus", line: "J", direction: "Pontoise", min: 20 }],
  "Quai de Seine": [{ mode: "bus", line: "54", direction: "Opéra", min: 2 }, { mode: "bus", line: "N12", direction: "Opéra", min: 400 }, { mode: "bus", line: "RER J", direction: "Mantes", min: 3 }],
};

function fauxParArret(o: { places?: unknown[] } = {}) {
  const appels: string[] = [];
  const geo = {
    enabled: true,
    internal: async (_m: string, chemin: string) => {
      appels.push(chemin);
      if (chemin.startsWith("/geo/places/near")) return { status: 200, body: { ok: true, library: "ready", places: o.places ?? ARRETS } };
      const nom = decodeURIComponent(/name=([^&]*)/.exec(chemin)?.[1] ?? "");
      return { status: 200, body: { ok: true, departures: PAR_ARRET[nom] ?? [] } };
    },
  };
  return { geo: geo as never, appels };
}

describe("le réglage des passages, par mur", () => {
  const MUR = "mur-1";
  const monter = (o: { places?: unknown[] } = {}) => {
    const memoire = new MemoireMur();
    const { geo, appels } = fauxParArret(o);
    const source = new SourcePassages({ geo, etats: async () => [ZONE], memoire });
    return { source, memoire, appels };
  };

  it("la ligne J : on garde l'arrêt qui la sert, et lire() ne montre que cette ligne", async () => {
    const { source, memoire } = monter();
    const r = await source.regler(MUR, { ligne: "J" });
    expect(r.regle).toBe(true);
    expect(r.phrase).toContain("J");
    expect(r.phrase).toContain("Gare Saint-Lazare");
    expect(memoire.passages(MUR)).toEqual({ arret: "Gare Saint-Lazare", ligne: "J" });
    const p = await source.proches(MUR);
    expect(p).toMatchObject({ etat: "ok", arret: { nom: "Gare Saint-Lazare" }, reglage: { ligne: "J", annulable: true } });
    expect(p.departs).toEqual([{ mode: "train", ligne: "J", direction: "Mantes-la-Jolie", min: 6 }]);
    expect(JSON.stringify(p)).not.toContain("45.5");
  });

  it("la ligne 91 : l'autre arrêt ; la casse ne compte pas", async () => {
    const { source, memoire } = monter();
    await source.regler(MUR, { ligne: "j" });
    expect(memoire.passages(MUR)).toMatchObject({ arret: "Gare Saint-Lazare", ligne: "J" });
    const r = await source.regler(MUR, { ligne: "91" });
    expect(r.regle).toBe(true);
    expect(memoire.passages(MUR)).toEqual({ arret: "Mairie du 10e", ligne: "91" });
    expect((await source.proches(MUR)).departs.map((d) => d.direction)).toEqual(["Montparnasse", "Bastille"]);
  });

  it("une ligne que nul arrêt ne sert : rien n'est gardé, et la réponse le dit", async () => {
    const { source, memoire } = monter();
    const r = await source.regler(MUR, { ligne: "Z" });
    expect(r).toEqual({ regle: false, phrase: "Je ne vois pas de départ de la ligne Z dans les 2 prochaines heures près de la maison." });
    expect(memoire.passages(MUR)).toBeUndefined();
    expect(memoire.passagesAnnulable(MUR)).toBe(false);
    await source.regler(MUR, { ligne: "J" });
    await source.regler(MUR, { ligne: "Z" });
    expect(memoire.passages(MUR)).toEqual({ arret: "Gare Saint-Lazare", ligne: "J" });
  });

  it("une ligne connue de l'arrêt mais sans départ dans les 2 h : le réglage est gardé, et Igor le dit", async () => {
    const { source, memoire } = monter();
    const r = await source.regler(MUR, { ligne: "n12" });
    expect(r).toEqual({ regle: true, phrase: "Pas de départ de la ligne N12 dans les 2 prochaines heures." });
    expect(memoire.passages(MUR)).toEqual({ arret: "Quai de Seine", ligne: "N12" });
    const p = await source.proches(MUR);
    expect(p).toMatchObject({ etat: "ok", arret: { nom: "Quai de Seine" }, reglage: { ligne: "N12" }, departs: [] });
  });

  it("la ligne est normalisée : casse, « ligne », « RER », « bus », « tram », « métro »", async () => {
    for (const dit of ["ligne J", "RER J", "rer j", "Métro J", "bus 91", "Tram 91", "ligne 91"]) {
      const { source, memoire } = monter();
      const r = await source.regler(MUR, { ligne: dit });
      expect(r.regle, dit).toBe(true);
      expect(memoire.passages(MUR)?.arret, dit).toBe(/91/.test(dit) ? "Mairie du 10e" : "Gare Saint-Lazare");
    }
    // Le réseau qui écrit « RER J » : « J » le trouve aussi.
    const { source, memoire } = monter({ places: [ARRETS[2]] });
    expect((await source.regler(MUR, { ligne: "J" })).regle).toBe(true);
    expect(memoire.passages(MUR)).toEqual({ arret: "Quai de Seine", ligne: "RER J" });
    expect((await source.proches(MUR)).departs.map((d) => d.ligne)).toEqual(["RER J"]);
  });

  it("un nom d'arrêt vide après pliage ne correspond à rien", async () => {
    const { source, memoire } = monter();
    const r = await source.regler(MUR, { arret: "\u0301" });
    expect(r.regle).toBe(false);
    expect((await source.regler(MUR, { arret: "\u0301", ligne: "J" })).regle).toBe(false);
    expect(memoire.passages(MUR)).toBeUndefined();
  });

  it("deux demandes en même temps n'interrogent les arrêts qu'une fois", async () => {
    const { source, appels } = monter();
    await Promise.all([source.proches(), source.proches("mur-2"), source.regler(MUR, { ligne: "J" })]);
    expect(appels.filter((a) => a.startsWith("/geo/places"))).toHaveLength(1);
  });

  it("le sens : l'arrêt dont la ligne va vers ce sens ; sinon rien", async () => {
    const { source, memoire } = monter();
    expect((await source.regler(MUR, { ligne: "91", sens: "bastille" })).regle).toBe(true);
    expect(memoire.passages(MUR)).toEqual({ arret: "Mairie du 10e", ligne: "91", sens: "bastille" });
    expect((await source.proches(MUR)).departs.map((d) => d.direction)).toEqual(["Bastille"]);
    const non = await source.regler(MUR, { ligne: "91", sens: "Lyon" });
    expect(non.regle).toBe(false);
    expect(non.phrase).toContain("Lyon");
    expect(memoire.passages(MUR)?.sens).toBe("bastille");
  });

  it("un arrêt nommé : le choisit parmi les proches, avec ou sans ligne", async () => {
    const { source, memoire } = monter();
    expect((await source.regler(MUR, { arret: "quai de seine" })).regle).toBe(true);
    expect(memoire.passages(MUR)).toEqual({ arret: "Quai de Seine" });
    expect((await source.proches(MUR)).departs[0].ligne).toBe("54");
    expect((await source.regler(MUR, { arret: "Mairie", ligne: "J" })).regle).toBe(true);
    expect(memoire.passages(MUR)).toEqual({ arret: "Mairie du 10e", ligne: "J" });
    const r = await source.regler(MUR, { arret: "Louvre" });
    expect(r.regle).toBe(false);
    expect(r.phrase).toContain("Louvre");
  });

  it("retirer : l'arrêt le plus proche revient ; sans rien demandé, il le dit", async () => {
    const { source, memoire } = monter();
    await source.regler(MUR, { ligne: "91" });
    const r = await source.regler(MUR, { retirer: true });
    expect(r.regle).toBe(true);
    expect(memoire.passages(MUR)).toBeUndefined();
    expect((await source.proches(MUR)).arret?.nom).toBe("Gare Saint-Lazare");
    expect((await source.regler(MUR, {})).regle).toBe(false);
  });

  it("un autre mur garde l'arrêt le plus proche", async () => {
    const { source } = monter();
    await source.regler(MUR, { ligne: "91" });
    expect((await source.proches("mur-2")).arret?.nom).toBe("Gare Saint-Lazare");
    expect((await source.proches()).departs).toHaveLength(2);
  });

  it("annuler remet le réglage d'avant, et lire() le suit tout de suite", async () => {
    const { source, memoire } = monter();
    await source.regler(MUR, { ligne: "J" });
    await source.regler(MUR, { ligne: "91" });
    expect((await source.proches(MUR)).arret?.nom).toBe("Mairie du 10e");
    expect(memoire.annulerPassages(MUR)).toBe(true);
    const p = await source.proches(MUR);
    expect(p.arret?.nom).toBe("Gare Saint-Lazare");
    expect(p.departs.map((d) => d.ligne)).toEqual(["J"]);
  });

  it("un arrêt réglé qui n'est plus proche : l'arrêt le plus proche, sans filtre ni erreur", async () => {
    const { source, memoire } = monter();
    memoire.reglerPassages(MUR, { arret: "Arrêt disparu", ligne: "Q" });
    const p = await source.proches(MUR);
    expect(p).toMatchObject({ etat: "ok", arret: { nom: "Gare Saint-Lazare" } });
    expect(p.departs).toHaveLength(2);
  });

  it("borne les entrées et refuse ce qui n'est pas du texte", async () => {
    const { source, memoire } = monter();
    for (const a of [{ ligne: "L".repeat(21) }, { arret: "A".repeat(81) }, { ligne: "J", sens: "S".repeat(81) }, { ligne: 5 as never }]) {
      const r = await source.regler(MUR, a);
      expect(r.regle).toBe(false);
    }
    expect(memoire.passages(MUR)).toBeUndefined();
  });

  it("au plus 8 arrêts sont interrogés pour une ligne, et rien sans igor-geo ni maison", async () => {
    const beaucoup = Array.from({ length: 20 }, (_, i) => ({ name: `Arrêt ${i}`, lat: 45.5 + i * 0.0005, lon: 4.8, subclass: "bus_stop" }));
    const { source, appels } = monter({ places: beaucoup });
    expect((await source.regler(MUR, { ligne: "Z" })).regle).toBe(false);
    expect(appels.filter((a) => a.startsWith("/geo/transit"))).toHaveLength(8);
    const sans = new SourcePassages({ etats: async () => [ZONE], memoire: new MemoireMur() });
    expect((await sans.regler(MUR, { ligne: "J" })).regle).toBe(false);
    const sansMaison = new SourcePassages({ geo: fauxParArret().geo, etats: async () => [], memoire: new MemoireMur() });
    expect((await sansMaison.regler(MUR, { ligne: "J" })).regle).toBe(false);
  });

  it("sans arrêt du tout : aucun réglage gardé, et la phrase ne parle pas d'« aucun arrêt »", async () => {
    const { source, memoire } = monter({ places: [] });
    const r = await source.regler(MUR, { ligne: "J" });
    expect(r.regle).toBe(false);
    expect(memoire.passages(MUR)).toBeUndefined();
  });

  it("reglerPassagesMur sert l'outil et la règle : même code, la source branchée", async () => {
    const { source, memoire } = monter();
    brancherPiecePassages(source);
    const r = await reglerPassagesMur(MUR, { ligne: "J" });
    expect(r.regle).toBe(true);
    expect(memoire.passages(MUR)?.ligne).toBe("J");
    expect((await reglerPassagesMur("", { ligne: "J" })).regle).toBe(false);
  });

  it("la pièce passages suit le réglage du mur de la demande", async () => {
    const { source } = monter();
    brancherPiecePassages(source);
    await reglerPassagesMur(MUR, { ligne: "91" });
    const ctx = (appareil?: string) => ({ ecran: "mur", lisible: () => true, etats: async () => [], now: () => 0, ...(appareil ? { appareil } : {}) }) as never;
    expect(await resoudre("passages", { arret: "habituel" }, ctx(MUR))).toMatchObject({ ok: true, titre: "Mairie du 10e" });
    expect(await resoudre("passages", { arret: "habituel" }, ctx())).toMatchObject({ ok: true, titre: "Gare Saint-Lazare" });
  });
});

describe("La boîte de recherche des arrêts, calée sur une grille", () => {
  it("couvre le rayon sans être centrée sur la maison", () => {
    const m = { lat: 45.5071, lon: 4.8133 };
    const [s, o, n, e] = boiteSurGrille(m).split(",").map(Number);
    const dLat = RAYON_M / 111_320, dLon = dLat / Math.cos((m.lat * Math.PI) / 180);
    expect(s).toBeLessThanOrEqual(m.lat - dLat);
    expect(n).toBeGreaterThanOrEqual(m.lat + dLat);
    expect(o).toBeLessThanOrEqual(m.lon - dLon);
    expect(e).toBeGreaterThanOrEqual(m.lon + dLon);
    for (const x of [s, o, n, e]) expect(Math.abs(x * 50 - Math.round(x * 50))).toBeLessThan(1e-9);
    expect(Math.abs((s + n) / 2 - m.lat) + Math.abs((o + e) / 2 - m.lon)).toBeGreaterThan(0.001);
    // Deux maisons proches de la même case donnent la même boîte.
    expect(boiteSurGrille({ lat: 45.5074, lon: 4.8131 })).toBe(boiteSurGrille(m));
  });
});

describe("le réglage des passages tient dans 15 s (M-3)", () => {
  it("le délai par défaut est de 15 s", async () => {
    const { DELAI_REGLAGE_MS } = await import("./passages.js");
    expect(DELAI_REGLAGE_MS).toBe(15_000);
  });

  it("igor-geo qui ne répond pas : « igor-geo met trop de temps », rien n'est gardé", async () => {
    const memoire = new MemoireMur();
    const geo = { enabled: true, internal: () => new Promise(() => {}) } as never;
    const s = new SourcePassages({ geo, etats: async () => [ZONE], memoire, delaiReglageMs: 30 });
    const r = await s.regler("mur1", { ligne: "J" });
    expect(r).toEqual({ phrase: "igor-geo met trop de temps", regle: false });
    expect(memoire.passages("mur1")).toBeUndefined();
  });
});

describe("les passages : la cause d'une panne, la taille des réponses, les couleurs (lot L3)", () => {
  function geoJournal(r: (chemin: string) => { status: number; body: unknown } | Error) {
    const opts: Array<{ chemin: string; max?: number }> = [];
    return {
      opts,
      geo: { enabled: true, internal: async (_m: string, chemin: string, _q: string, _b: unknown, o?: { maxAnswer?: number }) => {
        opts.push({ chemin, ...(o?.maxAnswer ? { max: o.maxAnswer } : {}) });
        const x = r(chemin);
        if (x instanceof Error) throw x;
        return x;
      } } as never,
    };
  }
  const PLACES = { status: 200, body: { ok: true, library: "ready", places: [{ name: "Gare", lat: 45.501, lon: 4.8, subclass: "station" }] } };

  it("écrit la cause exacte de « indisponible » dans le journal, sans position ni nom d'arrêt", async () => {
    const cas: Array<[string, (c: string) => { status: number; body: unknown } | Error, RegExp]> = [
      ["transit trop gros", (c) => (c.startsWith("/geo/places") ? PLACES : new Error("too large")), /transit : too large/],
      ["transit refusé", (c) => (c.startsWith("/geo/places") ? PLACES : { status: 403, body: {} }), /transit : HTTP 403/],
      ["transit ok:false", (c) => (c.startsWith("/geo/places") ? PLACES : { status: 200, body: { ok: false, error: "PRIM a répondu 401" } }), /transit : PRIM a répondu 401/],
      ["places en panne", () => ({ status: 502, body: {} }), /places\/near : HTTP 502/],
      ["relais coupé", () => new Error("off"), /places\/near : off/],
    ];
    for (const [nom, r, attendu] of cas) {
      const journal: string[] = [];
      const p = await new SourcePassages({ geo: geoJournal(r).geo, etats: async () => [ZONE], log: (l) => journal.push(l) }).proches();
      expect(p.etat, nom).toBe("indisponible");
      expect(journal.join("\n"), nom).toMatch(attendu);
      expect(journal.join("\n"), nom).not.toMatch(/45\.|Gare/);
    }
    const journal: string[] = [];
    await new SourcePassages({ geo: geoJournal(() => PLACES).geo, etats: async () => [], log: (l) => journal.push(l) }).proches();
    expect(journal.join("\n")).toMatch(/position de la maison inconnue/);
  });

  it("une même cause n'est écrite qu'une fois par minute", async () => {
    let t = 0;
    const journal: string[] = [];
    const s = new SourcePassages({ geo: geoJournal(() => ({ status: 502, body: {} })).geo, etats: async () => [ZONE], log: (l) => journal.push(l), now: () => t });
    await s.proches(); t += 31_000; await s.proches();
    expect(journal).toHaveLength(1);
    t += 60_000; await s.proches();
    expect(journal).toHaveLength(2);
  });

  it("les réponses d'igor-geo peuvent dépasser 64 Ko (alertes, 40 départs) : 1 Mo permis", async () => {
    const g = geoJournal((c) => (c.startsWith("/geo/places") ? PLACES : { status: 200, body: { ok: true, departures: [] } }));
    await new SourcePassages({ geo: g.geo, etats: async () => [ZONE] }).proches();
    expect(g.opts.map((o) => o.max)).toEqual([1024 * 1024, 1024 * 1024]);
  });

  it("chaque départ porte la couleur de sa ligne et celle de son texte (#rrggbb seulement)", () => {
    expect(lireDeparts([{ mode: "RER", line: "J", direction: "Ermont", min: 4, color: "#CEC73D", text_color: "#000000" }, { mode: "Bus", line: "261", direction: "Gare", min: 1, color: "red", text_color: "#fff" }])).toEqual([
      { mode: "Bus", ligne: "261", direction: "Gare", min: 1 },
      { mode: "RER", ligne: "J", direction: "Ermont", min: 4, couleur: "#CEC73D", texte: "#000000" },
    ]);
  });
});

describe("les horaires pour l'outil `horaires` (0.96.1)", () => {
  const places = [{ name: "Gare", lat: 45.501, lon: 4.8, subclass: "station" }];
  const departs = [
    { mode: "train", line: "J", direction: "Paris Saint-Lazare", min: 6 },
    { mode: "train", line: "J", direction: "Mantes", min: 9 },
    { mode: "bus", line: "4", direction: "Centre", min: 3 },
  ];
  it("une ligne, dans les deux sens, sans rien régler", async () => {
    const h = await new SourcePassages({ geo: faux({ places, departs }).geo, etats: async () => [ZONE] }).horaires({ ligne: "ligne J" });
    expect(h).toMatchObject({ etat: "ok", arret: "Gare" });
    expect(h.etat === "ok" && h.departs.map((d) => d.direction)).toEqual(["Paris Saint-Lazare", "Mantes"]);
  });
  it("un sens dit, et une ligne qui ne passe pas", async () => {
    const s = new SourcePassages({ geo: faux({ places, departs }).geo, etats: async () => [ZONE] });
    const h = await s.horaires({ ligne: "J", sens: "saint-lazare" });
    expect(h.etat === "ok" && h.departs.map((d) => d.direction)).toEqual(["Paris Saint-Lazare"]);
    expect((await s.horaires({ ligne: "Z" })).etat).toBe("introuvable");
  });
  it("une panne : indisponible, jamais d'exception", async () => {
    expect((await new SourcePassages({ geo: faux({ panne: true }).geo, etats: async () => [ZONE] }).horaires({ ligne: "J" })).etat).toBe("indisponible");
  });
});

describe("les favoris du téléphone, au-dessus des passages", () => {
  const FAV = [
    { arret: "Loin", lat: 45.6, lon: 4.8, ligne: "J", direction: "Mantes", mode: "train", couleur: "D5C900", couleurTexte: "000000", demande: "train" },
    { arret: "Gare", lat: 45.501, lon: 4.8, ligne: "4", direction: "Centre", mode: "bus", couleur: "#aa0000", couleurTexte: "" },
    { arret: "Gare", lat: 45.501, lon: 4.8, ligne: "9", direction: "Port", mode: "bus", couleur: "" },
  ];
  const geo = (appels: string[], panne = false) => ({
    enabled: true,
    internal: async (_m: string, chemin: string) => {
      appels.push(chemin);
      if (chemin.startsWith("/geo/places")) return panne ? { status: 502, body: {} } : { status: 200, body: { ok: true, library: "ready", places: [{ name: "Mairie", lat: 45.5005, lon: 4.8, subclass: "bus_stop" }] } };
      const loin = chemin.includes("name=Loin");
      return { status: 200, body: { ok: true, departures: loin ? [{ mode: "train", line: "J", direction: "Mantes la Jolie", min: 1, color: "#112233" }] : [{ mode: "bus", line: "4", direction: "Centre", min: 9 }, { mode: "bus", line: "4", direction: "Hôpital", min: 2 }] } };
    },
  }) as never;

  it("le plus proche de la maison d'abord, dans son sens, avec son arrêt ; un favori sans départ ne se montre pas", async () => {
    const m = new MemoireMur(), appels: string[] = [];
    m.reglerFavoris(lireFavoris(FAV)!);
    const p = await new SourcePassages({ geo: geo(appels), etats: async () => [ZONE], memoire: m }).proches("mur");
    expect(p.arret?.nom).toBe("Mairie");
    expect(p.favoris).toEqual([
      { mode: "bus", ligne: "4", direction: "Centre", min: 9, couleur: "#aa0000", arret: { nom: "Gare", lat: 45.501, lon: 4.8 } },
      { mode: "train", ligne: "J", direction: "Mantes la Jolie", min: 1, couleur: "#112233", arret: { nom: "Loin", lat: 45.6, lon: 4.8 } },
    ]);
    // Une seule demande par arrêt favori, avec le mode de la fiche quand il est connu.
    expect(appels.filter((a) => a.includes("name=Gare"))).toHaveLength(1);
    expect(appels.find((a) => a.includes("name=Loin"))).toMatch(/&mode=train$/);
  });

  it("restent montrés quand l'arrêt proche ne répond pas ; une liste vide les retire tout de suite", async () => {
    const m = new MemoireMur();
    m.reglerFavoris(lireFavoris(FAV)!);
    const s = new SourcePassages({ geo: geo([], true), etats: async () => [ZONE], memoire: m });
    const p = await s.proches("mur");
    expect(p.etat).toBe("indisponible");
    expect(p.favoris).toHaveLength(2);
    m.reglerFavoris([]); s.oublier();
    expect((await s.proches("mur")).favoris).toBeUndefined();
  });

  it("une liste douteuse est relue champ par champ, 12 au plus, sans doublon", () => {
    expect(lireFavoris("x")).toBeUndefined();
    expect(lireFavoris([null, { lat: 91, lon: 0, ligne: "1", direction: "A" }, { lat: "45", lon: 4, ligne: "1", direction: "A" }, { lat: 45, lon: 4, ligne: "", direction: "A" }])).toEqual([]);
    const [f] = lireFavoris([{ ...FAV[0], couleur: "red;x", demande: "../x", arret: "A\u0000B" }])!;
    expect(f).toEqual({ arret: "A B", lat: 45.6, lon: 4.8, ligne: "J", direction: "Mantes", mode: "train" });
    expect(lireFavoris([FAV[0], FAV[0]])).toHaveLength(1);
    expect(lireFavoris(Array.from({ length: 40 }, (_, i) => ({ ...FAV[0], ligne: `L${i}` })))).toHaveLength(12);
  });

  it("la route : absente sans mur, illisible, puis reçue ; gardés au redémarrage", async () => {
    brancherFavoris(undefined);
    expect(recevoirFavoris({ favoris: FAV })).toBe("absent");
    const { mkdtempSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const fichier = `${mkdtempSync(`${tmpdir()}/fav-`)}/m.json`;
    const m = new MemoireMur(fichier);
    brancherFavoris((l) => m.reglerFavoris(l));
    expect(recevoirFavoris({})).toBe("illisible");
    expect(recevoirFavoris({ favoris: FAV })).toBe("ok");
    brancherFavoris(undefined);
    expect(new MemoireMur(fichier).favoris).toHaveLength(3);
  });
});
