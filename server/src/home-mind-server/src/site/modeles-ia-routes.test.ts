import { afterEach, describe, expect, it } from "vitest";
import { banc, type Banc } from "./coeur-test-kit.js";
import { mountModelesIa } from "./modeles-ia-routes.js";
import { BRIQUES_PILOTE, ErreurPilote, type EtatBrique, type NomBrique } from "../ia/pilote.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Vue = any;
const TELEPHONE_CAMILLE = "aaaaaaaaaaaaaaaaaaaaaaaa";
const TELEPHONE_LEA = "bbbbbbbbbbbbbbbbbbbbbbbb";
const AUTORADIO = "cccccccccccccccccccccccc";

function fauxPilote(repond = true) {
  const etat: Partial<Record<NomBrique, EtatBrique>> = { parole: { installee: true, actif: true, repond: true, ms: 498, carte_mo: 5120 } };
  const gestes: Array<[string, boolean]> = [];
  return {
    gestes,
    client: {
      etat: async () => {
        if (!repond) throw new ErreurPilote();
        return Object.fromEntries(BRIQUES_PILOTE.map((n) => [n, etat[n] ?? { installee: false, actif: false, repond: false, ms: null, carte_mo: null }])) as Record<NomBrique, EtatBrique>;
      },
      brique: async (nom: NomBrique, actif: boolean) => {
        if (!repond) throw new ErreurPilote();
        gestes.push([nom, actif]);
        if (etat[nom]) etat[nom]!.actif = actif;
      },
    },
  };
}

describe("routes Modèles d'IA (site et applications)", () => {
  let b: Banc | undefined;
  afterEach(() => b?.close());

  async function monter(o: { pilote?: ReturnType<typeof fauxPilote> | null; valeurs?: Record<string, unknown> } = {}) {
    const valeurs: Record<string, unknown> = { ...(o.valeurs ?? {}) };
    const ecrits: Array<Record<string, unknown>> = [];
    const pilote = o.pilote === undefined ? fauxPilote() : o.pilote;
    b = await banc((router, porte) => mountModelesIa(router, {
      lire: (cle) => valeurs[cle],
      ecrire: async (changes) => { ecrits.push(changes); Object.assign(valeurs, changes); },
      pilote: () => pilote?.client,
      proprietaire: () => "camille",
      log: () => {},
    }, porte));
    return { valeurs, ecrits, pilote };
  }

  it("GET : la forme du contrat, briques lues sur le pilote", async () => {
    await monter();
    const r = await b!.app("GET", "/modeles-ia", TELEPHONE_CAMILLE);
    expect(r.status).toBe(200);
    const j = (await r.json()) as Vue;
    expect(j.mode).toBe("sur_mesure");
    expect(j.roles).toEqual({ voix: "local", fils: "en_ligne", code: "en_ligne", recherche: "local" });
    expect(j.pilote).toBe(true);
    expect(j.briques.map((x: { nom: string }) => x.nom)).toEqual([...BRIQUES_PILOTE]);
    expect(j.briques.find((x: { nom: string }) => x.nom === "parole")).toMatchObject({ nom: "parole", libelle: "Parole locale", installee: true, actif: true, repond: true, ms: 498, carte_mo: 5120 });
    expect((await b!.site("GET", "/modeles-ia", "camille", "admins")).status).toBe(200);
  });

  it("GET : pilote muet ou absent → pilote:false, briques:[]", async () => {
    await monter({ pilote: fauxPilote(false) });
    const j = (await (await b!.app("GET", "/modeles-ia", TELEPHONE_CAMILLE)).json()) as Vue;
    expect(j).toMatchObject({ pilote: false, briques: [] });
    b!.close();
    await monter({ pilote: null });
    expect(await (await b!.app("GET", "/modeles-ia", TELEPHONE_CAMILLE)).json()).toMatchObject({ pilote: false, briques: [] });
  });

  it("PUT : propriétaire seulement ; écrit le mode et les rôles", async () => {
    const { ecrits, valeurs } = await monter();
    expect((await b!.app("PUT", "/modeles-ia", TELEPHONE_LEA, { mode: "local" })).status).toBe(403);
    expect((await b!.app("PUT", "/modeles-ia", AUTORADIO, { mode: "local" })).status).toBe(403);
    expect((await b!.site("PUT", "/modeles-ia", "lea", "famille", { mode: "local" })).status).toBe(403);
    expect(ecrits).toHaveLength(0);
    const r = await b!.app("PUT", "/modeles-ia", TELEPHONE_CAMILLE, { mode: "local", roles: { voix: "en_ligne" } });
    expect(r.status).toBe(200);
    expect(ecrits).toEqual([{ ia_mode: "local", ia_role_voix: "en_ligne" }]);
    expect(valeurs.ia_mode).toBe("local");
    const j = (await r.json()) as Vue;
    expect(j.mode).toBe("local");
    expect(j.roles.voix).toBe("en_ligne");
    // Sur le site : l'en-tête X-Igor-Site est exigé.
    expect((await b!.site("PUT", "/modeles-ia", "camille", "admins", { mode: "en_ligne" }, false)).status).toBe(400);
    expect((await b!.site("PUT", "/modeles-ia", "camille", "admins", { mode: "en_ligne" })).status).toBe(200);
  });

  it("PUT : 400 sur une valeur inconnue, un rôle inconnu, le code en local ou un champ de trop", async () => {
    const { ecrits } = await monter();
    for (const corps of [{ mode: "tout" }, { roles: { voix: "ailleurs" } }, { roles: { image: "local" } }, { roles: { code: "local" } }, { mode: "local", autre: 1 }, "pas du json"]) {
      expect((await b!.app("PUT", "/modeles-ia", TELEPHONE_CAMILLE, corps)).status, JSON.stringify(corps)).toBe(400);
    }
    expect(ecrits).toHaveLength(0);
  });

  it("POST /brique/<nom> : liste blanche, propriétaire, corps strict ; renvoie l'état", async () => {
    const { pilote } = await monter();
    expect((await b!.app("POST", "/modeles-ia/brique/parole", TELEPHONE_LEA, { actif: false })).status).toBe(403);
    expect((await b!.app("POST", "/modeles-ia/brique/shell", TELEPHONE_CAMILLE, { actif: false })).status).toBe(400);
    expect((await b!.app("POST", "/modeles-ia/brique/parole", TELEPHONE_CAMILLE, { actif: "non" })).status).toBe(400);
    expect((await b!.app("POST", "/modeles-ia/brique/parole", TELEPHONE_CAMILLE, { actif: false, x: 1 })).status).toBe(400);
    expect(pilote!.gestes).toHaveLength(0);
    const r = await b!.app("POST", "/modeles-ia/brique/parole", TELEPHONE_CAMILLE, { actif: false });
    expect(r.status).toBe(200);
    expect(pilote!.gestes).toEqual([["parole", false]]);
    const j = (await r.json()) as Vue;
    expect(j.briques.find((x: { nom: string }) => x.nom === "parole").actif).toBe(false);
  });

  it("POST /brique : pilote non réglé → 503, muet → 502", async () => {
    await monter({ pilote: null });
    expect((await b!.app("POST", "/modeles-ia/brique/parole", TELEPHONE_CAMILLE, { actif: true })).status).toBe(503);
    b!.close();
    await monter({ pilote: fauxPilote(false) });
    expect((await b!.app("POST", "/modeles-ia/brique/parole", TELEPHONE_CAMILLE, { actif: true })).status).toBe(502);
  });
});
