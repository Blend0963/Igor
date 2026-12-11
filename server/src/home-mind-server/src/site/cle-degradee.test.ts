/**
 * La clé Mistral du mode dégradé (site/cle-degradee.ts), par la vraie porte signée des applications :
 * qui la lit, qui la change, laquelle part, ce que le journal et les événements en disent.
 * Clés inventées pour le banc ; aucune vraie clé.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { bench, type Bench } from "./app-test-kit.js";
import { parseRoles } from "./roles.js";
import { ReglagesStore } from "../settings/store.js";
import { changerSecret, modifierReglages, type ReglagesCoeurDeps } from "./reglages-coeur-routes.js";
import { AnnonceCleDegradee, ECRITURES_PAR_MINUTE, mountCleDegradee, REGLAGE_CLE_SITE, SECRET_CLE_DEGRADEE, versionCle, type CleDegradeeDeps } from "./cle-degradee.js";
import { secretsPublics } from "../settings/schema.js";
import type { Outgoing } from "./device-messages.js";

const DEDIEE = "BANC-cle-dediee-0123456789abcdef";
const AUTRE = "BANC-autre-cle-fedcba9876543210";
const PRINCIPALE = "BANC-cle-principale-du-site-42";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, phone: "tout", read: ["*"] },
  { name: "autoradio", device: true, vehicle: true, phone: "telecommande" },
  { name: "tablette", device: true, read: ["light.*"] },
  { name: "mur", device: true, admin: true, read: ["*"] },
  { name: "telecommande", device: true, phone: "telecommande" },
  // Un rôle de tablette (vues) qui porterait aussi « vehicle » par erreur : jamais la clé.
  { name: "tablette-voiture", device: true, vehicle: true, views: ["maison"], read: ["light.*"] },
] });

let dir = "";
let store: ReglagesStore;
let principale: string | undefined;
let b: Bench;
const lines: string[] = [];
let annonce: AnnonceCleDegradee;
let horloge = 0;
let reglages: ReglagesCoeurDeps;

beforeEach(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "cle-degradee-"));
  store = new ReglagesStore({ dir, log: () => {}, env: {} });
  principale = PRINCIPALE;
  horloge = 1_000_000;
  lines.length = 0;
  const log = (l: string) => lines.push(l);
  // Le banc crée ses appareils et ses messages : les dépendances les lisent par des fonctions.
  let bancPret: Bench | undefined;
  const deps: CleDegradeeDeps = {
    store,
    clePrincipale: () => principale,
    roles: () => ROLES,
    devices: () => bancPret?.registry,
    messages: () => bancPret?.messages,
    log,
    now: () => horloge,
  };
  annonce = new AnnonceCleDegradee(deps);
  reglages = { store, log, apresChangement: () => { annonce.annoncer(); } };
  b = await bench(ROLES, {
    log,
    coeur: (router, bodyOf) => mountCleDegradee(router, { ...deps, reglages, annonce, bodyOf }),
  });
  bancPret = b;
});
afterEach(() => {
  b.close();
  rmSync(dir, { recursive: true, force: true });
});

const lire = async (send: Awaited<ReturnType<Bench["device"]>>) => {
  const r = await send("GET", "/cle-degradee");
  return { status: r.status, cache: r.headers.get("cache-control"), body: (await r.json()) as { cle?: string | null; version?: string | null; error?: string } };
};

describe("GET /site/app/cle-degradee : qui la lit, laquelle part", () => {
  it("le téléphone et l'autoradio la lisent ; la tablette, le mur et la télécommande sont refusés (403)", async () => {
    store.ecrireSecret(SECRET_CLE_DEGRADEE, DEDIEE, "banc");
    const tel = await b.device("telephone"), auto = await b.device("autoradio");
    for (const send of [tel, auto]) {
      const r = await lire(send);
      expect(r.status).toBe(200);
      expect(r.cache).toBe("no-store");
      expect(r.body).toEqual({ cle: DEDIEE, version: createHash("sha256").update(DEDIEE).digest("hex").slice(0, 8) });
    }
    for (const role of ["tablette", "mur", "telecommande"]) {
      const r = await lire(await b.device(role));
      expect(r.status, role).toBe(403);
      expect(JSON.stringify(r.body)).not.toContain(DEDIEE);
    }
  });

  it("clé dédiée vide et interrupteur éteint : null ; la clé principale ne part jamais", async () => {
    const r = await lire(await b.device("telephone"));
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ cle: null, version: null });
    expect(JSON.stringify(r.body)).not.toContain(PRINCIPALE);
  });

  it("interrupteur vrai : la clé principale si la dédiée est vide, la dédiée sinon ; la tablette toujours refusée", async () => {
    expect(store.modifier({ [REGLAGE_CLE_SITE]: true }, "banc").ok).toBe(true);
    const tel = await b.device("telephone"), tab = await b.device("tablette");
    expect((await lire(tel)).body).toEqual({ cle: PRINCIPALE, version: versionCle(PRINCIPALE) });
    expect((await lire(tab)).status).toBe(403);
    store.ecrireSecret(SECRET_CLE_DEGRADEE, DEDIEE, "banc");
    expect((await lire(tel)).body).toEqual({ cle: DEDIEE, version: versionCle(DEDIEE) });
    expect((await lire(tab)).status).toBe(403);
    // Sans clé principale nulle part : null.
    store.effacerSecret(SECRET_CLE_DEGRADEE, "banc");
    principale = undefined;
    expect((await lire(tel)).body).toEqual({ cle: null, version: null });
  });

  it("le journal dit le rôle, jamais la clé ni sa version", async () => {
    store.ecrireSecret(SECRET_CLE_DEGRADEE, DEDIEE, "banc");
    await lire(await b.device("autoradio"));
    await lire(await b.device("tablette"));
    const journal = lines.join("\n");
    expect(journal).toContain("clé des appareils lue (autoradio)");
    expect(journal).toContain("REFUSED la clé des appareils");
    expect(journal).not.toContain(DEDIEE);
    expect(journal).not.toContain(versionCle(DEDIEE)!);
  });

  it("limitée à 10 lectures par minute et par appareil (429)", async () => {
    const tel = await b.device("telephone");
    for (let i = 0; i < 10; i++) expect((await tel("GET", "/cle-degradee")).status).toBe(200);
    expect((await tel("GET", "/cle-degradee")).status).toBe(429);
    horloge += 61_000;
    expect((await tel("GET", "/cle-degradee")).status).toBe(200);
  });

  it("un rôle de tablette (vues) n'a jamais la clé, même avec `vehicle` (403, aucun événement)", async () => {
    store.ecrireSecret(SECRET_CLE_DEGRADEE, DEDIEE, "banc");
    const tab = await b.device("tablette-voiture");
    const recu: Outgoing[] = [];
    b.messages.subscribe(tab.id, (o) => { if (o.event === "cle_degradee") recu.push(o); });
    const r = await lire(tab);
    expect(r.status).toBe(403);
    expect(JSON.stringify(r.body)).not.toContain(DEDIEE);
    store.ecrireSecret(SECRET_CLE_DEGRADEE, AUTRE, "banc");
    annonce.annoncer();
    expect(recu).toEqual([]);
  });

  it("la réponse ne porte pas d'ETag (une empreinte de la clé), ni en GET ni en HEAD", async () => {
    store.ecrireSecret(SECRET_CLE_DEGRADEE, DEDIEE, "banc");
    const tel = await b.device("telephone");
    const r = await tel("GET", "/cle-degradee");
    expect(r.status).toBe(200);
    expect(r.headers.get("etag")).toBeNull();
    expect(r.headers.get("content-type")).toMatch(/^application\/json/);
    expect(await r.json()).toEqual({ cle: DEDIEE, version: versionCle(DEDIEE) });
    const h = await tel("HEAD", "/cle-degradee");
    expect(h.headers.get("etag")).toBeNull();
  });

  it("un appareil révoqué n'a plus rien (401)", async () => {
    store.ecrireSecret(SECRET_CLE_DEGRADEE, DEDIEE, "banc");
    const tel = await b.device("telephone");
    expect(b.registry.revoke(tel.id)).toBe(true);
    const r = await tel("GET", "/cle-degradee");
    expect(r.status).toBe(401);
    expect(await r.text()).not.toContain(DEDIEE);
  });

  it("une demande non signée n'a rien (401)", async () => {
    const r = await fetch(`${b.origin}/site/app/cle-degradee`);
    expect(r.status).toBe(401);
  });
});

describe("PUT / DELETE /site/app/cle-degradee : depuis le téléphone", () => {
  it("le téléphone l'écrit, comme la page des réglages ; la réponse ne la redonne pas", async () => {
    const tel = await b.device("telephone");
    const r = await tel("PUT", "/cle-degradee", { cle: DEDIEE });
    expect(r.status).toBe(200);
    const text = await r.text();
    expect(JSON.parse(text)).toEqual({ ok: true, version: versionCle(DEDIEE) });
    expect(text).not.toContain(DEDIEE);
    expect(readFileSync(path.join(dir, "secrets", SECRET_CLE_DEGRADEE), "utf8")).toBe(DEDIEE);
    expect(store.secrets()[SECRET_CLE_DEGRADEE]).toBe("reglee");
    // Lue à chaud : aucun redémarrage demandé.
    expect(store.redemarrageAttendu()).toBe(false);
    const d = await tel("DELETE", "/cle-degradee");
    expect(d.status).toBe(200);
    expect(await d.json()).toEqual({ ok: true, version: null });
    expect(store.secrets()[SECRET_CLE_DEGRADEE]).toBe("vide");
    expect(lines.join("\n")).not.toContain(DEDIEE);
  });

  it("refusé (403) à l'autoradio, à la tablette, au mur administrateur et à la télécommande", async () => {
    for (const role of ["autoradio", "tablette", "mur", "telecommande"]) {
      const send = await b.device(role);
      expect((await send("PUT", "/cle-degradee", { cle: DEDIEE })).status, role).toBe(403);
      expect((await send("DELETE", "/cle-degradee")).status, role).toBe(403);
    }
    expect(store.secrets()[SECRET_CLE_DEGRADEE]).toBe("vide");
  });

  it("une fois le propriétaire réglé, seul son téléphone l'écrit", async () => {
    store.modifier({ proprietaire: "camille" }, "banc");
    const autre = await b.device("telephone", "Autre", "lea");
    expect((await autre("PUT", "/cle-degradee", { cle: DEDIEE })).status).toBe(403);
    const sien = await b.device("telephone", "Sien", "camille");
    expect((await sien("PUT", "/cle-degradee", { cle: DEDIEE })).status).toBe(200);
  });

  it("validation : 16 à 128 caractères imprimables, sans espace ; rien n'est écrit sinon", async () => {
    const tel = await b.device("telephone");
    for (const mauvais of [undefined, 42, "", "trop-courte", "x".repeat(129), "avec une espace-0123456789", "tab\tulation-0123456789", "accentuée-0123456789abc", ` ${DEDIEE}`]) {
      const r = await tel("PUT", "/cle-degradee", mauvais === undefined ? {} : { cle: mauvais });
      expect(r.status, String(mauvais)).toBe(400);
    }
    expect(store.secrets()[SECRET_CLE_DEGRADEE]).toBe("vide");
    expect((await tel("PUT", "/cle-degradee", { cle: "x".repeat(16) })).status).toBe(200);
    expect((await tel("PUT", "/cle-degradee", { cle: "y".repeat(128) })).status).toBe(200);
  });

  it("limitée à 5 changements par minute et par appareil (429)", async () => {
    const tel = await b.device("telephone");
    for (let i = 0; i < 5; i++) expect((await tel("PUT", "/cle-degradee", { cle: `${DEDIEE}${i}` })).status).toBe(200);
    expect((await tel("DELETE", "/cle-degradee")).status).toBe(429);
    expect(store.secrets()[SECRET_CLE_DEGRADEE]).toBe("reglee");
  });

  it("`si_version` : la version que l'appareil croyait en place ; différente → 409 `conflit`, rien ne change", async () => {
    const tel = await b.device("telephone");
    // Aucune clé : null est la bonne version, une autre est en conflit.
    const c0 = await tel("PUT", "/cle-degradee", { cle: DEDIEE, si_version: "0badc0de" });
    expect(c0.status).toBe(409);
    expect(await c0.json()).toEqual({ ok: false, error: "conflit", version: null });
    expect(store.secrets()[SECRET_CLE_DEGRADEE]).toBe("vide");
    expect((await tel("PUT", "/cle-degradee", { cle: DEDIEE, si_version: null })).status).toBe(200);
    // Une clé plus récente posée depuis la page : l'envoi resté en attente ne l'écrase pas.
    store.ecrireSecret(SECRET_CLE_DEGRADEE, AUTRE, "banc");
    const c1 = await tel("PUT", "/cle-degradee", { cle: `${DEDIEE}x`, si_version: versionCle(DEDIEE) });
    expect(c1.status).toBe(409);
    const t1 = await c1.text();
    expect(JSON.parse(t1)).toEqual({ ok: false, error: "conflit", version: versionCle(AUTRE) });
    expect(t1).not.toContain(AUTRE);
    expect(store.lireSecret(SECRET_CLE_DEGRADEE)).toBe(AUTRE);
    // La bonne version : écrit (une minute plus tard : les 409 comptent dans le quota des gestes).
    horloge += 61_000;
    const ok = await tel("PUT", "/cle-degradee", { cle: `${DEDIEE}x`, si_version: versionCle(AUTRE) });
    expect(ok.status).toBe(200);
    expect(store.lireSecret(SECRET_CLE_DEGRADEE)).toBe(`${DEDIEE}x`);
    // DELETE : corps `{}` (comme aujourd'hui) ou `{si_version}` ; en conflit, rien n'est effacé.
    const d0 = await tel("DELETE", "/cle-degradee", { si_version: versionCle(AUTRE) });
    expect(d0.status).toBe(409);
    expect(await d0.json()).toEqual({ ok: false, error: "conflit", version: versionCle(`${DEDIEE}x`) });
    expect(store.secrets()[SECRET_CLE_DEGRADEE]).toBe("reglee");
    expect((await tel("DELETE", "/cle-degradee", { si_version: versionCle(`${DEDIEE}x`) })).status).toBe(200);
    expect(store.secrets()[SECRET_CLE_DEGRADEE]).toBe("vide");
    store.ecrireSecret(SECRET_CLE_DEGRADEE, AUTRE, "banc");
    expect((await tel("DELETE", "/cle-degradee", {})).status).toBe(200);
    expect(store.secrets()[SECRET_CLE_DEGRADEE]).toBe("vide");
    expect(lines.join("\n")).not.toContain(AUTRE);
  });

  it("un 409 `conflit` compte dans le quota des gestes : il ne sert pas à sonder la version sans limite", async () => {
    const tel = await b.device("telephone");
    for (let i = 0; i < ECRITURES_PAR_MINUTE; i++) expect((await tel("PUT", "/cle-degradee", { cle: DEDIEE, si_version: "0badc0de" })).status).toBe(409);
    expect((await tel("PUT", "/cle-degradee", { cle: DEDIEE, si_version: "0badc0de" })).status).toBe(429);
    expect((await tel("PUT", "/cle-degradee", { cle: DEDIEE })).status).toBe(429);
  });

  it("`si_version` suit la clé qui part : la clé principale quand l'interrupteur est vrai", async () => {
    expect(store.modifier({ [REGLAGE_CLE_SITE]: true }, "banc").ok).toBe(true);
    const tel = await b.device("telephone");
    expect((await tel("PUT", "/cle-degradee", { cle: DEDIEE, si_version: null })).status).toBe(409);
    expect((await tel("PUT", "/cle-degradee", { cle: DEDIEE, si_version: versionCle(PRINCIPALE) })).status).toBe(200);
  });

  it("`si_version` mal formé : 400, rien n'est écrit ni effacé", async () => {
    const tel = await b.device("telephone");
    for (const mauvais of ["ABCDEF12", "abc", "0123456789", 12345678, true, {}, ""]) {
      expect((await tel("PUT", "/cle-degradee", { cle: DEDIEE, si_version: mauvais })).status, String(mauvais)).toBe(400);
    }
    expect(store.secrets()[SECRET_CLE_DEGRADEE]).toBe("vide");
    store.ecrireSecret(SECRET_CLE_DEGRADEE, DEDIEE, "banc");
    expect((await tel("DELETE", "/cle-degradee", { si_version: "zz" })).status).toBe(400);
    expect(store.secrets()[SECRET_CLE_DEGRADEE]).toBe("reglee");
  });

  it("la page des réglages applique la même forme", () => {
    expect(store.ecrireSecret(SECRET_CLE_DEGRADEE, "courte", "banc").ok).toBe(false);
    expect(store.ecrireSecret(SECRET_CLE_DEGRADEE, "avec espace 0123456789", "banc").ok).toBe(false);
    expect(store.ecrireSecret(SECRET_CLE_DEGRADEE, DEDIEE, "banc").ok).toBe(true);
    expect(secretsPublics().map((s) => s.cle)).toContain(SECRET_CLE_DEGRADEE);
    expect(JSON.stringify(secretsPublics())).not.toMatch(/motif|\\x21/);
    // La page sait qu'elle se lit à chaud (le texte de « Effacer » ne parle pas de redémarrage).
    expect(secretsPublics().find((s) => s.cle === SECRET_CLE_DEGRADEE)).toMatchObject({ aChaud: true });
    expect(secretsPublics().find((s) => s.cle === "mistral")).not.toHaveProperty("aChaud");
  });
});

describe("l'événement `cle_degradee` aux appareils qui y ont droit", () => {
  const ecouter = async () => {
    const recu: Record<string, Outgoing[]> = {};
    const ids: Record<string, string> = {};
    for (const role of ["telephone", "autoradio", "tablette", "mur"]) {
      const d = await b.device(role);
      ids[role] = d.id;
      recu[role] = [];
      b.messages.subscribe(d.id, (o) => { if (o.event === "cle_degradee") recu[role].push(o); });
    }
    return { recu, ids };
  };

  it("un PUT du téléphone prévient le téléphone et l'autoradio, sans la clé ; jamais la tablette ni le mur", async () => {
    const { recu } = await ecouter();
    const tel = await b.device("telephone");
    await tel("PUT", "/cle-degradee", { cle: DEDIEE });
    expect(recu.telephone).toEqual([{ event: "cle_degradee", data: { version: versionCle(DEDIEE) } }]);
    expect(recu.autoradio).toEqual([{ event: "cle_degradee", data: { version: versionCle(DEDIEE) } }]);
    expect(recu.tablette).toEqual([]);
    expect(recu.mur).toEqual([]);
    expect(JSON.stringify(recu)).not.toContain(DEDIEE);
    // La même clé remise : rien ne part.
    await tel("PUT", "/cle-degradee", { cle: DEDIEE });
    expect(recu.telephone).toHaveLength(1);
    await tel("DELETE", "/cle-degradee");
    expect(recu.autoradio.at(-1)).toEqual({ event: "cle_degradee", data: { version: null } });
  });

  it("la page des réglages, l'interrupteur et la clé principale changent aussi la version et préviennent", async () => {
    const { recu } = await ecouter();
    const qui = { par: "camille depuis le site", prefix: "[site]", moi: "camille" };
    expect(changerSecret(reglages, SECRET_CLE_DEGRADEE, AUTRE, false, qui).status).toBe(200);
    expect(recu.telephone.at(-1)).toEqual({ event: "cle_degradee", data: { version: versionCle(AUTRE) } });
    expect(changerSecret(reglages, SECRET_CLE_DEGRADEE, undefined, true, qui).status).toBe(200);
    expect(recu.telephone.at(-1)).toEqual({ event: "cle_degradee", data: { version: null } });
    // L'interrupteur : la clé principale part, la version change.
    expect(modifierReglages(reglages, { [REGLAGE_CLE_SITE]: true }, qui).status).toBe(200);
    expect(recu.autoradio.at(-1)).toEqual({ event: "cle_degradee", data: { version: versionCle(PRINCIPALE) } });
    // La clé principale change (le magasin la pose dans l'environnement) : la version suit.
    principale = AUTRE;
    expect(changerSecret(reglages, "mistral", AUTRE, false, qui).status).toBe(200);
    expect(recu.telephone.at(-1)).toEqual({ event: "cle_degradee", data: { version: versionCle(AUTRE) } });
    // Un réglage sans rapport : rien de plus.
    const avant = recu.telephone.length;
    modifierReglages(reglages, { voix: "Paul" }, qui);
    expect(recu.telephone).toHaveLength(avant);
    expect(recu.tablette).toEqual([]);
    expect(recu.mur).toEqual([]);
    const tout = JSON.stringify(recu) + lines.join("\n");
    for (const cle of [PRINCIPALE, AUTRE, DEDIEE]) expect(tout).not.toContain(cle);
  });
});
