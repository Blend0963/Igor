import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  brancherCoteMur, brancherCoteProprietaire, commanderMur, murDistantOffert, presenceDuProprietaire, LIMITE_PAR_MINUTE,
  type CoteMur,
} from "./commande-distante.js";

type Appel = { publier: Array<{ type: string; ref: Record<string, unknown> }>; vider: number; ecran: string[]; admis: number };

function faux(tout: Partial<Omit<CoteMur, "cle">> & { etats?: Record<string, string>; cle?: "on" | "off" | "inconnu" } = {}): { cote: CoteMur; appels: Appel } {
  const { cle: etatCle, etats: autres, ...over } = tout;
  const appels: Appel = { publier: [], vider: 0, ecran: [], admis: 0 };
  const etats = { "binary_sensor.igor_cle": etatCle ?? "on", "person.proprio": "home", ...(autres ?? {}) } as Record<string, string>;
  const cote: CoteMur = {
    cle: () => etatCle ?? "on",
    lire: (id) => (id in etats ? { state: etats[id] } : undefined),
    publier: async (p) => { appels.publier.push(p); return { ok: true, resume: p.type }; },
    vider: () => { appels.vider++; return true; },
    ecran: (v) => { appels.ecran.push(v); return true; },
    admettre: () => { appels.admis++; return undefined; },
    rendre: () => {},
    ...over,
  };
  return { cote, appels };
}

const ENV = "MUR_PRESENCE";
let ancien: string | undefined;
beforeEach(() => { ancien = process.env[ENV]; process.env[ENV] = "person.proprio"; });
afterEach(() => {
  if (ancien === undefined) delete process.env[ENV]; else process.env[ENV] = ancien;
  brancherCoteMur(undefined);
  brancherCoteProprietaire(undefined);
});

describe("murDistantOffert : à qui l'outil mur_afficher est offert", () => {
  beforeEach(() => {
    brancherCoteMur(faux().cote);
    brancherCoteProprietaire({ proprietaire: () => "proprio" });
  });

  it("au propriétaire : un fil, la voix de la maison, son téléphone (phone: tout)", () => {
    expect(murDistantOffert({ userId: "proprio" })).toBe(true);
    expect(murDistantOffert({ userId: "proprio", deviceId: "tel1", murDistant: true })).toBe(true);
    expect(murDistantOffert({ userId: "proprio", deviceId: "tel1", fromDevice: {} as never, murDistant: true })).toBe(true);
  });

  it("jamais à un autre, à une tâche, à un autre appareil (le mur lui-même, l'autoradio, la tablette)", () => {
    expect(murDistantOffert({ userId: "invite" })).toBe(false);
    expect(murDistantOffert({ userId: "proprio", unattended: true })).toBe(false);
    expect(murDistantOffert({ userId: "proprio", deviceId: "mur1" })).toBe(false);
    expect(murDistantOffert({ userId: "proprio", fromDevice: {} as never })).toBe(false);
    expect(murDistantOffert({ userId: "invite", deviceId: "tel2", murDistant: true })).toBe(false);
  });

  it("rien sans mur branché ni propriétaire réglé", () => {
    brancherCoteMur(undefined);
    expect(murDistantOffert({ userId: "proprio" })).toBe(false);
    brancherCoteMur(faux().cote);
    brancherCoteProprietaire({ proprietaire: () => undefined });
    expect(murDistantOffert({ userId: "proprio" })).toBe(false);
    expect(murDistantOffert({ userId: "" })).toBe(false);
  });
});

describe("presenceDuProprietaire", () => {
  const lire = (etats: Record<string, string>) => (id: string) => (id in etats ? { state: etats[id] } : undefined);
  it("l'entité réglée : home / on → maison, ailleurs → absent, illisible → inconnue", async () => {
    expect(await presenceDuProprietaire({ lire: lire({ "person.p": "home" }), entite: "person.p" })).toBe("maison");
    expect(await presenceDuProprietaire({ lire: lire({ "person.p": "not_home" }), entite: "person.p" })).toBe("absent");
    expect(await presenceDuProprietaire({ lire: lire({ "person.p": "Travail" }), entite: "person.p" })).toBe("absent");
    expect(await presenceDuProprietaire({ lire: lire({ "binary_sensor.p": "on" }), entite: "binary_sensor.p" })).toBe("maison");
    expect(await presenceDuProprietaire({ lire: lire({ "binary_sensor.p": "off" }), entite: "binary_sensor.p" })).toBe("absent");
    for (const s of ["unavailable", "unknown", ""]) expect(await presenceDuProprietaire({ lire: lire({ "person.p": s }), entite: "person.p" })).toBe("inconnue");
    expect(await presenceDuProprietaire({ lire: lire({}), entite: "person.p" })).toBe("inconnue");
  });

  it("une entité mal formée n'est jamais lue", async () => {
    let lu = false;
    expect(await presenceDuProprietaire({ lire: () => { lu = true; return { state: "home" }; }, entite: "light.salon" })).toBe("inconnue");
    expect(await presenceDuProprietaire({ lire: () => { lu = true; return { state: "home" }; }, entite: "person.x/../y" })).toBe("inconnue");
    expect(lu).toBe(false);
  });

  it("sans réglage : la clé de présence de la maison (jobs/presence.ts) fait foi si elle est vérifiée", async () => {
    expect(await presenceDuProprietaire({ lire: () => undefined, presenceCle: async () => "verifiee" })).toBe("maison");
    expect(await presenceDuProprietaire({ lire: () => undefined, presenceCle: async () => "absente" })).toBe("inconnue");
    expect(await presenceDuProprietaire({ lire: () => undefined, presenceCle: async () => { throw new Error("x"); } })).toBe("inconnue");
    expect(await presenceDuProprietaire({ lire: () => undefined })).toBe("inconnue");
  });
});

describe("commanderMur", () => {
  let cote: CoteMur;
  let appels: Appel;
  beforeEach(() => {
    ({ cote, appels } = faux());
    brancherCoteMur(cote);
    brancherCoteProprietaire({ proprietaire: () => "proprio" });
  });

  it("ouvre un onglet : une pièce onglet publiée sur le mur", async () => {
    const r = await commanderMur({ quoi: "onglet", onglet: "meteo" }, "proprio");
    expect(r).toEqual({ ok: true, phrase: "J'ouvre Météo sur le mur." });
    expect(appels.publier).toEqual([{ type: "onglet", ref: { onglet: "meteo" } }]);
  });

  it("la calculatrice, avec ou sans expression ; une pièce passe par les quotas du mur", async () => {
    expect(await commanderMur({ quoi: "piece", type: "calculatrice" }, "proprio")).toEqual({ ok: true, phrase: "Voici la calculatrice sur le mur." });
    expect(await commanderMur({ quoi: "piece", type: "calculatrice", ref: { expression: "12 x 3" } }, "proprio")).toMatchObject({ ok: true });
    expect(appels.publier.map((p) => [p.type, p.ref])).toEqual([["calculatrice", {}], ["calculatrice", { expression: "12 x 3" }]]);
    expect(appels.admis).toBe(2);
  });

  it("vide le mur, éteint et rallume l'écran (ordre ecran existant)", async () => {
    expect(await commanderMur({ quoi: "vider" }, "proprio")).toEqual({ ok: true, phrase: "Le mur est vidé : il revient à l'accueil." });
    expect(await commanderMur({ quoi: "eteindre_ecran" }, "proprio")).toEqual({ ok: true, phrase: "J'éteins l'écran du mur." });
    expect(await commanderMur({ quoi: "rallumer_ecran" }, "proprio")).toEqual({ ok: true, phrase: "Je rallume l'écran du mur." });
    expect(appels.vider).toBe(1);
    expect(appels.ecran).toEqual(["veille", "on"]);
    expect(appels.publier).toEqual([]);
  });

  it("refuse un autre que le propriétaire, sans rien toucher", async () => {
    for (const p of ["invite", undefined, ""]) {
      const r = await commanderMur({ quoi: "onglet", onglet: "meteo" }, p as never);
      expect(r).toMatchObject({ ok: false });
      expect((r as { raison: string }).raison).toContain("propriétaire");
    }
    expect(appels.publier.length + appels.vider + appels.ecran.length).toBe(0);
  });

  it("refuse clé retirée ou inconnue, et le dit", async () => {
    for (const cle of ["off", "inconnu"] as const) {
      brancherCoteMur(faux({ cle }).cote);
      const r = await commanderMur({ quoi: "rallumer_ecran" }, "proprio");
      expect(r).toMatchObject({ ok: false });
      expect((r as { raison: string }).raison).toContain("clé");
    }
  });

  it("relit la clé après l'attente de la présence : retirée entre-temps, rien n'est publié", async () => {
    let cle = "on";
    const f = faux({ cle: "on" });
    f.cote.cle = () => cle as never;
    const lire = f.cote.lire;
    f.cote.lire = (id) => { const v = lire(id); cle = "off"; return v; };
    brancherCoteMur(f.cote);
    const r = await commanderMur({ quoi: "onglet", onglet: "meteo" }, "proprio");
    expect(r).toMatchObject({ ok: false });
    expect((r as { raison: string }).raison).toContain("clé");
    expect(f.appels.publier.length + f.appels.vider + f.appels.ecran.length).toBe(0);
  });

  it("refuse quand le propriétaire n'est pas à la maison, ou qu'on ne le sait pas", async () => {
    let f = faux({ etats: { "person.proprio": "not_home" } });
    brancherCoteMur(f.cote);
    let r = await commanderMur({ quoi: "onglet", onglet: "meteo" }, "proprio");
    expect((r as { raison: string }).raison).toContain("pas à la maison");
    f = faux({ etats: { "person.proprio": "unavailable" } });
    brancherCoteMur(f.cote);
    r = await commanderMur({ quoi: "onglet", onglet: "meteo" }, "proprio");
    expect((r as { raison: string }).raison).toContain("Je ne sais pas si vous êtes à la maison");
    expect(f.appels.publier).toEqual([]);
  });

  it("refuse sans mur branché", async () => {
    brancherCoteMur(undefined);
    expect(await commanderMur({ quoi: "vider" }, "proprio")).toMatchObject({ ok: false });
  });

  it("refuse des arguments faux, inconnus ou d'un type que le mur n'ouvre pas à distance", async () => {
    for (const a of [
      {}, null, "calculatrice", { quoi: "rien" }, { quoi: "onglet", onglet: "bureau" }, { quoi: "onglet", onglet: "meteo", plus: 1 },
      { quoi: "piece", type: "question", ref: { question: "x", choix: [{ texte: "a" }, { texte: "b" }] } },
      { quoi: "piece", type: "fiche", ref: { jeton: "A".repeat(22) } }, { quoi: "piece", type: "formulaire" }, { quoi: "piece", type: "commandes" },
      { quoi: "vider", tout: true },
    ]) {
      expect(await commanderMur(a, "proprio")).toMatchObject({ ok: false });
    }
    expect(appels.publier).toEqual([]);
  });

  it("au plus quelques commandes par minute", async () => {
    let t = 0;
    for (let i = 0; i < LIMITE_PAR_MINUTE; i++) expect(await commanderMur({ quoi: "rallumer_ecran" }, "proprio", { now: () => t })).toMatchObject({ ok: true });
    expect(await commanderMur({ quoi: "rallumer_ecran" }, "proprio", { now: () => t })).toMatchObject({ ok: false });
    t += 61_000;
    expect(await commanderMur({ quoi: "rallumer_ecran" }, "proprio", { now: () => t })).toMatchObject({ ok: true });
  });

  it("le plafond du mur refuse une pièce et la publication ratée est rendue", async () => {
    let rendu = 0;
    brancherCoteMur(faux({ admettre: () => "Le plafond du jour du mur est atteint." }).cote);
    expect(await commanderMur({ quoi: "piece", type: "calculatrice" }, "proprio")).toEqual({ ok: false, raison: "Le plafond du jour du mur est atteint." });
    brancherCoteMur(faux({ publier: async () => ({ ok: false, erreur: "x" }), rendre: () => { rendu++; } }).cote);
    expect(await commanderMur({ quoi: "piece", type: "passages" }, "proprio")).toMatchObject({ ok: false });
    expect(rendu).toBe(1);
  });

  it("dans un tour de la voix qui compose déjà pour le mur : la pièce va dans ce tour, rien n'est publié à part", async () => {
    const montres: unknown[] = [];
    const compositeurMur = { montrer: async (i: unknown) => { montres.push(i); return { ok: true as const, message: "fait" }; } };
    expect(await commanderMur({ quoi: "onglet", onglet: "agenda" }, "proprio", { compositeurMur })).toMatchObject({ ok: true });
    expect(montres).toEqual([{ type: "onglet", ref: { onglet: "agenda" } }]);
    expect(appels.publier).toEqual([]);
  });
});
