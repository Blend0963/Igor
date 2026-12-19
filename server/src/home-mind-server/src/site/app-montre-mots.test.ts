import { afterEach, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import { Carnets } from "./montre-carnet.js";
import { MotsIgor } from "./montre-mots.js";
import { seance } from "./montre-test-kit.js";

// Le mot d'Igor (croquis 145) par la vraie porte signée. Tout est inventé.
const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, phone: "tout", read: ["*"] },
  { name: "tablette", device: true, read: ["light.*"] },
] });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Lu = any;
let ouvert: Bench | undefined;
afterEach(() => { ouvert?.close(); ouvert = undefined; });

async function banc(avecModele = true) {
  const lignes: string[] = [];
  let appels = 0;
  const carnets = new Carnets({ fuseau: () => "Europe/Paris" });
  const mots = new MotsIgor({ ...(avecModele ? { oneShot: async () => { appels++; return "Séance solide, reposez-vous ce soir."; } } : {}), now: () => 2_000_000_000_000, fuseau: () => "Europe/Paris" });
  const b = await bench(ROLES, { log: (l) => lignes.push(l), montre: { carnets, fuseau: () => "Europe/Paris", mots } });
  ouvert = b;
  return { b, lignes, appels: () => appels };
}

describe("GET /site/app/montre/mot", () => {
  it("le mot d'une séance, gardé ; le journal ne dit pas le mot", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone", "Tél", "camille");
    expect((await tel("POST", "/montre/seance", seance({ id: "s-1" }))).status).toBe(200);
    const r = await tel("GET", "/montre/mot?sujet=seance&id=s-1");
    expect(r.status).toBe(200);
    expect((await r.json() as Lu).texte).toBe("Séance solide, reposez-vous ce soir.");
    await tel("GET", "/montre/mot?sujet=seance&id=s-1");
    expect(x.appels()).toBe(1);
    expect(x.lignes.join("\n")).not.toContain("reposez-vous");
  });
  it("un autre propriétaire reçoit 404 pour la séance d'un autre", async () => {
    const x = await banc();
    const a = await x.b.device("telephone", "A", "camille");
    const b = await x.b.device("telephone", "B", "lea");
    await a("POST", "/montre/seance", seance({ id: "s-1" }));
    expect((await b("GET", "/montre/mot?sujet=seance&id=s-1")).status).toBe(404);
  });
  it("sujet inconnu : 400 ; rôle sans téléphone : 403", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone", "Tél", "camille");
    expect((await tel("GET", "/montre/mot?sujet=autre")).status).toBe(400);
    expect((await tel("GET", "/montre/mot?sujet=seance&id=../x")).status).toBe(400);
    const tab = await x.b.device("tablette", "T", "camille");
    expect((await tab("GET", "/montre/mot?sujet=matin")).status).toBe(403);
  });
  it("sans modèle : texte null", async () => {
    const x = await banc(false);
    const tel = await x.b.device("telephone", "Tél", "camille");
    await tel("POST", "/montre/seance", seance({ id: "s-1" }));
    expect((await (await tel("GET", "/montre/mot?sujet=seance&id=s-1")).json() as Lu).texte).toBeNull();
  });
  it("le réglage du mot du matin lu à voix haute est éteint par défaut", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone", "Tél", "camille");
    expect((await (await tel("GET", "/montre/reglages")).json() as Lu).motMatinVoix).toBe(false);
    expect((await tel("POST", "/montre/reglages", { motMatinVoix: true })).status).toBe(200);
    expect((await (await tel("GET", "/montre/reglages")).json() as Lu).motMatinVoix).toBe(true);
  });
});

describe("GET /site/app/montre/bilan et le matériel", () => {
  it("matériel réglé, choisi pour une séance, compté dans le bilan ; effacé avec la séance", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone", "Tél", "camille");
    await tel("POST", "/montre/seance", seance({ id: "s-1" }));
    const m = { id: "m1", nom: "Chaussures\u202e A", sport: "course", depuis: 0, kmMax: 800, retire: false };
    const r = await tel("POST", "/montre/reglages", { materiel: [m], defis: [{ sport: "tout", kmAn: 1000 }] });
    expect(r.status).toBe(200);
    expect((await r.json() as Lu).materiel[0].nom).toBe("Chaussures A");
    expect((await tel("POST", "/montre/seance/s-1/materiel", { materiel: "zz" })).status).toBe(400);
    expect((await tel("POST", "/montre/seance/s-9/materiel", { materiel: "m1" })).status).toBe(404);
    expect((await tel("POST", "/montre/seance/s-1/materiel", { materiel: "m1" })).status).toBe(200);
    const annee = new Date(2_000_000_000_000).getUTCFullYear();
    const b = await (await tel("GET", `/montre/bilan?annee=${annee}`)).json() as Lu;
    expect(b.materiel[0].id).toBe("m1");
    expect(b.defis[0].sport).toBe("tout");
    expect((await tel("GET", "/montre/bilan?annee=deux")).status).toBe(400);
    expect((await tel("POST", "/montre/reglages", { materiel: [m, m] })).status).toBe(400);
    expect(x.lignes.join("\n")).not.toContain("Chaussures");
  });
});
