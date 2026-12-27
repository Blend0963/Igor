/**
 * Le PC administrateur (décision du 26 décembre 2026 : « le PC devient administrateur comme le téléphone » ; du
 * téléphone, du PC et du mur, « ce doit être pareil »). Par la vraie porte des applications (requêtes signées) :
 * un rôle `bureau` ET `admin` lit, parle et commande la maison comme le téléphone administrateur du même
 * propriétaire, Igor Code compris. Ce qui ne change pas : les ordres que le site envoie au PC, les droits propres
 * aux autres machines, et le rôle `bureau` sans `admin`, borné comme avant.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { appareilPersonnel, parseRoles } from "./roles.js";
import { bench, type Bench, type Send } from "./app-test-kit.js";
import { deviceReach } from "./app-router.js";
import { mountFils } from "./fils-routes.js";
import { Fils, FilsRegistre } from "./fils.js";
import { mountNotes } from "../notes/routes.js";
import { mountMemoire } from "./memoire-routes.js";
import { fausseMemoire } from "./coeur-test-kit.js";
import { OrigineFaits } from "../memory/origine.js";
import { NotesStore } from "../notes/store.js";
import { ORDRES_BUREAU } from "./device-messages.js";
import { InMemoryConversationStore } from "../memory/conversation-memory.js";
import { RunningTurns } from "../api/running-turns.js";
import { deviceAskRequest, tourDuRole } from "../llm/device-ask.js";
import { sceneRefusal } from "../llm/device-turn.js";
import { filterTools } from "../llm/tool-policy.js";
import { porteDeConversation } from "../memory/origine.js";
import { PORTES_COUTS } from "../llm/depenses.js";
import type { ChatRequest, ChatStreamEvents, IChatEngine } from "../llm/interface.js";

const TOUT = [{ services: ["*"], entities: ["*"], bare: true }];
const PC_ADMIN = { name: "pc", device: true, bureau: true, admin: true, talk: true, notify: true, read: ["*"], call: TOUT };
const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, talk: true, notify: true, read: ["*"], call: TOUT, phone: "tout", sendPosition: true },
  PC_ADMIN,
  {
    name: "bureau", device: true, bureau: true, talk: true, notify: true,
    read: ["light.*"],
    call: [{ services: ["light.toggle", "light.turn_on", "light.turn_off"], entities: ["light.bureau"] }],
  },
] });
const role = (nom: string) => ROLES.find((r) => r.name === nom)!;

/** Un faux modèle qui tient la mémoire comme le vrai client : il n'apprend que hors d'un tour d'appareil, ou dans la mémoire commune. */
class FauxModele implements IChatEngine {
  demandes: ChatRequest[] = [];
  souvenirs = new Map<string, string[]>();
  constructor(private readonly magasin: InMemoryConversationStore) {}
  async chat(request: ChatRequest, events?: ChatStreamEvents | ((c: string) => void)) {
    this.demandes.push(request);
    const ev = typeof events === "function" ? { onChunk: events } : events ?? {};
    const conversation = request.conversationId!;
    const sus = this.souvenirs.get(conversation) ?? [];
    this.magasin.storeMessage(conversation, request.userId, "user", request.message);
    const reponse = sus.length ? `Je sais : ${sus.join(" ; ")}` : "Bien reçu.";
    if (!request.fromDevice || request.memoireCommune === true) this.souvenirs.set(conversation, [...sus, request.message]);
    ev.onChunk?.(reponse);
    this.magasin.storeMessage(conversation, request.userId, "assistant", reponse);
    return { response: reponse, toolsUsed: [], factsLearned: 0 };
  }
}

const json = async <T = Record<string, any>>(r: Response) => (await r.json()) as T;
const evenements = async (r: Response) => (await r.text()).split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)) as Record<string, unknown>);

describe("le rôle d'un PC administrateur", () => {
  const avec = (plus: Record<string, unknown>, autres: unknown[] = []) => () => parseRoles({ roles: [{ ...PC_ADMIN, ...plus }, ...autres] });

  it("« bureau » et « admin » vont ensemble ; ce qu'un administrateur lit et commande n'est plus borné", () => {
    expect(role("pc")).toMatchObject({ bureau: true, admin: true });
    expect(avec({ read: ["*", "lock.*", "camera.*"], son: true, geo: "tout", disarm: true, edit: ["igor-maison"], dashboards: ["igor-maison"] })).not.toThrow();
  });

  it("jamais les droits propres à une autre machine : téléphone, voiture, mur, oreille, position, vues", () => {
    expect(avec({ phone: "tout" })).toThrow(/bureau cannot go with/);
    expect(avec({ phone: "telecommande" })).toThrow(/bureau cannot go with/);
    expect(avec({ vehicle: true })).toThrow(/bureau cannot go with/);
    expect(avec({ wall: true, key_locked: "ferme" }, [{ name: "ferme", device: true }])).toThrow(/bureau cannot go with/);
    expect(avec({ oreille: true })).toThrow(/bureau cannot go with/);
    expect(avec({ sendPosition: true })).toThrow(/bureau cannot go with/);
    expect(avec({ positions: ["telephone"] }, [{ name: "telephone", device: true, admin: true, phone: "tout" }])).toThrow(/bureau cannot go with/);
    expect(avec({ views: ["salon"] })).toThrow(/bureau cannot go with/);
    // Ni pour une personne du portail.
    expect(avec({ device: false, admin: false, users: ["alex"] })).toThrow(/bureau/);
  });

  it("sans « admin », le rôle « bureau » reste borné comme avant", () => {
    const borne = (plus: Record<string, unknown>) => () => parseRoles({ roles: [{ name: "bureau", device: true, bureau: true, talk: true, ...plus }] });
    for (const plus of [{ read: ["*"] }, { read: ["lock.*"] }, { read: ["camera.entree"] }, { son: true }, { geo: "carte" }, { disarm: true }, { call: TOUT }]) expect(borne(plus)).toThrow(/bureau cannot go with/);
    expect(appareilPersonnel(role("bureau"))).toBe(false);
    expect(appareilPersonnel(role("pc"))).toBe(true);
    expect(appareilPersonnel(role("telephone"))).toBe(true);
  });

  it("la même portée que le téléphone, sauf la serrure : lue, jamais commandée depuis un PC", () => {
    const tel = deviceReach(role("telephone"), undefined), pc = deviceReach(role("pc"), undefined);
    for (const id of ["light.salon", "lock.entree", "camera.jardin", "person.alex", "alarm_control_panel.maison"]) expect(pc.mayRead(id)).toBe(tel.mayRead(id));
    expect(pc.mayRead("lock.entree")).toBe(true);
    for (const [service, id] of [["light.toggle", "light.salon"], ["cover.open_cover", "cover.salon"], ["homeassistant.restart", "light.salon"], ["shell_command.x", "light.salon"]]) {
      expect(pc.mayCall(service, [id])).toBe(tel.mayCall(service, [id]));
    }
  });

  it("la serrure depuis un PC, même administrateur : ni ouvrir, ni verrouiller, ni par un service général, ni mêlée à d'autres", () => {
    const tel = deviceReach(role("telephone"), undefined), pc = deviceReach(role("pc"), undefined);
    const essais: Array<[string, string[]]> = [
      ["lock.unlock", ["lock.entree"]], ["lock.open", ["lock.entree"]], ["lock.lock", ["lock.entree"]],
      ["lock.unlock", []],                                    // le domaine seul, sans entité nommée
      ["homeassistant.turn_off", ["lock.entree"]], ["homeassistant.toggle", ["lock.entree"]],
      ["light.turn_on", ["light.salon", "lock.entree"]],      // une serrure glissée parmi des lampes
    ];
    for (const [service, ids] of essais) expect(pc.mayCall(service, ids), `${service} ${ids.join(",")}`).toBe(false);
    // Le téléphone administrateur ne change pas.
    for (const [service, ids] of essais.filter(([, ids]) => ids.length === 1)) expect(tel.mayCall(service, ids), `${service} ${ids.join(",")}`).toBe(true);
    // Et le PC garde le reste.
    expect(pc.mayCall("light.turn_on", ["light.salon"])).toBe(true);
  });
});

describe("un PC administrateur et le téléphone administrateur du même propriétaire", () => {
  let b: Bench;
  let modele: FauxModele;
  let notes: NotesStore;
  let souvenirs: ReturnType<typeof fausseMemoire>;
  let tours: Array<{ owner: string; deviceId: string; reach: unknown; text: string; spoken?: boolean; sante?: boolean; son?: boolean; commune?: boolean }>;
  let appels: Array<{ service: string; ids: string[] }>;
  let tel: Send, pc: Send, borne: Send;

  beforeEach(async () => {
    const magasin = new InMemoryConversationStore();
    modele = new FauxModele(magasin);
    notes = new NotesStore();
    souvenirs = fausseMemoire();
    tours = [];
    appels = [];
    const fils = new Fils({
      conversations: magasin, llm: modele, running: new RunningTurns(), registre: new FilsRegistre({}),
      memory: { clearUserFacts: async () => 1 },
      proprietaire: () => "alex", log: () => {},
    });
    b = await bench(ROLES, {
      coeur: (router) => {
        mountFils(router, fils, "app", () => {}, () => "alex");
        mountNotes(router, { store: () => notes, proprietaire: () => "alex", log: () => {} }, "app");
        mountMemoire(router, { memoire: souvenirs, origines: new OrigineFaits(":memory:"), conversations: magasin, proprietaire: () => "alex", log: () => {} }, "app");
      },
      ha: {
        states: async () => [{ entity_id: "light.salon", state: "on", attributes: {} }, { entity_id: "lock.entree", state: "locked", attributes: {} }],
        call: async (domain: string, service: string, ids: string[]) => { appels.push({ service: `${domain}.${service}`, ids }); return undefined; },
      } as never,
      // Le tour « parler » tel qu'index.ts le fabrique : la demande au modèle (tourDuRole, deviceAskRequest), puis le modèle.
      askFromDevice: async (owner, deviceId, reach, text, images, spoken, sante, son, pieces, _auFil, extra) => {
        tours.push({ owner, deviceId, reach, text, spoken, sante, son, commune: extra?.commune });
        const leRole = ROLES.find((r) => r.name === b.registry.list().find((d) => d.id === deviceId)?.role);
        const r = await modele.chat(deviceAskRequest({ owner, deviceId, text, reach, images, spoken, sante, son, pieces, ...tourDuRole(leRole).demande, ...(extra?.commune ? { commune: true } : {}), prompts: {} }));
        return { answer: r.response };
      },
    });
    tel = await b.device("telephone", "Téléphone", "alex");
    pc = await b.device("pc", "PC", "alex");
    borne = await b.device("bureau", "PC borné", "alex");
  });
  afterEach(() => b.close());

  it("/me : administrateur des deux côtés", async () => {
    const duTel = await json(await tel("GET", "/me")), duPc = await json(await pc("GET", "/me"));
    for (const champ of ["admin", "talk", "disarm", "updates", "vehicle", "views", "edit"]) expect(duPc[champ]).toEqual(duTel[champ]);
    expect(duPc.admin).toBe(true);
    expect((await json(await borne("GET", "/me"))).admin).toBe(false);
  });

  it("les mêmes états lus et les mêmes services commandés", async () => {
    const duTel = await json<unknown[]>(await tel("GET", "/states")), duPc = await json<unknown[]>(await pc("GET", "/states"));
    expect(duPc).toEqual(duTel);
    expect(duPc).toHaveLength(2);
    expect(await json<unknown[]>(await borne("GET", "/states"))).toHaveLength(1);
    for (const corps of [{ service: "light.toggle", entity_id: "light.salon" }, { service: "homeassistant.restart" }, { service: "update.install", entity_id: "update.coeur" }]) {
      expect((await pc("POST", "/service", corps)).status).toBe((await tel("POST", "/service", corps)).status);
    }
    expect(appels.filter((a) => a.service === "light.toggle")).toHaveLength(2);
    expect((await borne("POST", "/service", { service: "lock.lock", entity_id: "lock.entree" })).status).toBe(403);
  });

  it("la serrure : le téléphone la commande, le PC administrateur la lit seulement (par /service et par un tour d'Igor)", async () => {
    for (const service of ["lock.unlock", "lock.open", "lock.lock"]) {
      expect((await pc("POST", "/service", { service, entity_id: "lock.entree" })).status, service).toBe(403);
      expect((await tel("POST", "/service", { service, entity_id: "lock.entree" })).status, service).toBe(200);
    }
    expect((await pc("POST", "/service", { service: "homeassistant.turn_off", entity_id: "lock.entree" })).status).toBe(403);
    expect(appels.filter((a) => a.ids.includes("lock.entree"))).toHaveLength(3);          // les trois du téléphone, aucun du PC
    expect((await json<Array<{ entity_id: string }>>(await pc("GET", "/states"))).map((e) => e.entity_id)).toContain("lock.entree");
    // Un tour d'Igor demandé par le PC est un tour entier (comme celui du téléphone), mais marqué « sans serrure » :
    // l'outil call_service y refuse la serrure (llm/serrure-pc.test.ts). Celui du téléphone ne porte pas la marque.
    expect((await pc("POST", "/igor/ask", { text: "ouvre la porte" })).status).toBe(200);
    expect((await tel("POST", "/igor/ask", { text: "ouvre la porte" })).status).toBe(200);
    const [duPc, duTel] = modele.demandes.slice(-2);
    expect(duPc.sansSerrure).toBe(true);
    expect(duTel.sansSerrure).toBeUndefined();
    // Une scène qui contient la serrure : refusée à la portée du PC elle aussi (ses membres passent par la même règle).
    expect(sceneRefusal(["scene.depart"], [["light.salon", "lock.entree"]], deviceReach(role("pc"), undefined), new Set())).toMatch(/NOTHING was done/);
  });

  it("la page des appareils et les notes s'ouvrent au PC administrateur comme au téléphone", async () => {
    expect((await tel("GET", "/appareils")).status).toBe(200);
    expect((await pc("GET", "/appareils")).status).toBe(200);
    expect((await borne("GET", "/appareils")).status).toBe(403);
    const cree = await pc("POST", "/notes", { corps: "Écrite du PC" });
    expect(cree.status).toBe((await tel("POST", "/notes", { corps: "Écrite du téléphone" })).status);
    expect(cree.status).toBeLessThan(300);
    const duTel = await tel("GET", "/notes"), duPc = await pc("GET", "/notes");
    expect(duPc.status).toBe(200);
    const liste = await json(duPc);
    expect(JSON.stringify(liste)).toContain("Écrite du téléphone");
    expect(liste.notes).toEqual((await json(duTel)).notes);
    // Le PC borné reste dehors.
    expect((await borne("GET", "/notes")).status).toBe(403);
  });

  it("le carnet de la montre : le PC administrateur le lit, mais n'envoie, ne modifie ni n'efface rien ; le PC borné n'y entre pas", async () => {
    // La porte franchie, la route répond (503 sans carnet réglé) ; refusée, 403.
    expect((await tel("GET", "/montre/resume")).status).not.toBe(403);
    expect((await pc("GET", "/montre/resume")).status).toBe((await tel("GET", "/montre/resume")).status);
    expect((await pc("GET", "/montre/seances")).status).not.toBe(403);
    expect((await borne("GET", "/montre/resume")).status).toBe(403);
    // Tout ce qui n'est pas une lecture reste au téléphone : les envois de la montre, les réglages, et surtout les
    // effacements (une séance, une photo, tout le carnet).
    const ecritures: Array<[string, string, unknown]> = [
      ["POST", "/montre/jour", {}], ["POST", "/montre/nuit", {}], ["POST", "/montre/seance", {}], ["POST", "/montre/etat", {}],
      ["PUT", "/montre/fit/abc", {}], ["PUT", "/montre/brut/abc", {}], ["PUT", "/montre/seance/abc/photo/p1", {}],
      ["POST", "/montre/effacer-tout", { confirmer: true }], ["DELETE", "/montre/seance/abc", undefined], ["DELETE", "/montre/seance/abc/photo/p1", undefined],
      ["POST", "/montre/reglages", {}], ["POST", "/montre/seance/abc/nom", { nom: "Pris" }], ["POST", "/montre/seance/abc/materiel", { materiel: null }],
      ["POST", "/montre/fantome", {}], ["POST", "/montre/set-prevu", {}], ["POST", "/montre/seance/abc/equipement", {}],
    ];
    for (const [methode, chemin, corps] of ecritures) {
      expect((await tel(methode, chemin, corps)).status, `téléphone ${methode} ${chemin}`).not.toBe(403);
      expect((await pc(methode, chemin, corps)).status, `PC ${methode} ${chemin}`).toBe(403);
      expect((await borne(methode, chemin, corps)).status, `PC borné ${methode} ${chemin}`).toBe(403);
    }
  });

  it("« tout effacer la mémoire » : rouvert au PC administrateur comme au téléphone administrateur, fermé au PC borné", async () => {
    // Décision du propriétaire (27 décembre 2026) : parité avec le téléphone administrateur, pour la mémoire seulement.
    for (const [nom, appareil] of [["téléphone", tel], ["PC", pc]] as const) {
      await souvenirs.addFact("alex", "Vous buvez du thé.", "preference", 1);
      const demande = await appareil("POST", "/memoire/effacement");
      expect(demande.status, nom).toBe(200);
      const { jeton, nombre } = await json(demande);
      expect(nombre, nom).toBe(1);
      // Sans le mot exact, rien ne part.
      expect((await appareil("POST", "/memoire/effacement/confirmer", { jeton, mot: "oui" })).status, nom).not.toBe(200);
      expect(souvenirs.faits.get("alex")?.length, nom).toBe(1);
      expect((await appareil("POST", "/memoire/effacement/confirmer", { jeton, mot: "EFFACER" })).status, nom).toBe(200);
      expect(souvenirs.faits.get("alex")?.length ?? 0, nom).toBe(0);
    }
    // Le PC borné : ni la demande, ni la confirmation d'un jeton obtenu ailleurs, ni même la lecture.
    await souvenirs.addFact("alex", "Vous buvez du thé.", "preference", 1);
    const { jeton } = await json(await tel("POST", "/memoire/effacement"));
    expect((await borne("GET", "/memoire")).status).toBe(403);
    expect((await borne("POST", "/memoire/effacement")).status).toBe(403);
    expect((await borne("POST", "/memoire/effacement/confirmer", { jeton, mot: "EFFACER" })).status).toBe(403);
    expect(souvenirs.faits.get("alex")?.length).toBe(1);
  });

  it("les autres « tout effacer » de données personnelles restent fermés au PC : montre, trajets, moments, musique reconnue", async () => {
    const gestes: Array<[string, string, unknown]> = [
      ["POST", "/montre/effacer-tout", { confirmer: true }], ["DELETE", "/voiture/trajets/t-1", undefined], ["POST", "/voiture/trajets", {}],
      ["POST", "/musique/reconnues/effacer-tout", { confirmer: true }], ["POST", "/moment", {}], ["DELETE", "/guidage/trace", undefined],
    ];
    for (const [methode, chemin, corps] of gestes) {
      for (const [nom, appareil] of [["PC", pc], ["PC borné", borne]] as const) {
        expect([403, 404], `${nom} ${methode} ${chemin}`).toContain((await appareil(methode, chemin, corps)).status);
      }
    }
  });

  it("le tour « parler » : la même demande au modèle, donc les mêmes outils", async () => {
    expect((await tel("POST", "/igor/ask", { text: "Bonjour" })).status).toBe(200);
    expect((await pc("POST", "/igor/ask", { text: "Bonjour" })).status).toBe(200);
    const [tourTel, tourPc] = tours;
    expect({ ...tourPc, deviceId: "" }).toEqual({ ...tourTel, deviceId: "" });
    expect(tourPc).toMatchObject({ owner: "alex", reach: undefined, sante: true, commune: true });
    const [duTel, duPc] = modele.demandes;
    // Tout est pareil, sauf l'appareil qui demande et la porte (l'origine des faits appris).
    // Deux différences seulement : la porte, et la serrure que le tour du PC ne commande pas (llm/serrure-pc.ts).
    expect({ ...duPc, deviceId: "", porte: "", sansSerrure: undefined }).toEqual({ ...duTel, deviceId: "", porte: "", sansSerrure: undefined });
    expect(duPc.sansSerrure).toBe(true);
    expect(duPc).toMatchObject({ conversationId: "mado-user:alex", memoireCommune: true, santePour: "alex", notesPour: "alex", voiturePour: "alex", murDistant: true, porte: "pc" });
    expect(duPc.fromDevice).toBeUndefined();
    expect(duTel.porte).toBe("telephone");
    expect(tourDuRole(role("pc")).couts).toBe("pc");
    expect(PORTES_COUTS).toContain("pc");
    expect(porteDeConversation("mado-user:alex", false, "pc")).toEqual({ porte: "pc" });
    expect(tourDuRole(role("telephone")).couts).toBe("telephone");
    expect(tourDuRole(role("bureau"))).toEqual({ demande: { voiture: false, discussion: false }, couts: "telephone" });
    // La politique des outils, telle que le client la tire de la demande : rien n'est retiré au PC.
    const politique = (d: ChatRequest) => ({ fromDevice: !!d.fromDevice, sante: !!d.santePour && !d.fromDevice, notes: !!d.notesPour && !d.fromDevice, agenda: !!d.notesPour && !d.fromDevice, rentrer: !!d.notesPour && !d.fromDevice, son: d.son === true, voiture: !!d.voiturePour, ecouteMusique: d.ecouteMusique === true });
    const outils = ["lire_sante", "lire_activites", "pc_etat", "pc_verrouiller", "montre_rentrer", "control_device", "call_service", "remember", "forget_memory", "create_automation", "regler_son"].map((name) => ({ name }));
    expect(filterTools(outils, politique(duPc))).toEqual(filterTools(outils, politique(duTel)));
    expect(filterTools(outils, politique(duPc)).map((o) => o.name)).toEqual(expect.arrayContaining(["pc_etat", "pc_verrouiller", "montre_rentrer"]));
  });

  it("un souvenir appris depuis le PC est relu depuis le téléphone (la mémoire commune)", async () => {
    await pc("POST", "/igor/ask", { text: "retiens que je bois du thé" });
    const lu = await json(await tel("POST", "/igor/ask", { text: "que sais-tu de moi ?" }));
    expect(lu.answer).toContain("je bois du thé");
    // Le PC borné, lui, parle dans son propre fil et n'apprend rien.
    await borne("POST", "/igor/ask", { text: "retiens que je bois du café" });
    const apres = await json(await tel("POST", "/igor/ask", { text: "et encore ?" }));
    expect(apres.answer).not.toContain("café");
    const duBorne = modele.demandes[2];
    expect(duBorne.conversationId).toBe(`mado-thread:app-${borne.id}`);
    expect(duBorne.fromDevice).toBeDefined();
    expect(duBorne.memoireCommune).toBeUndefined();
    expect(duBorne.notesPour).toBeUndefined();
  });

  it("les fils : le même tour entier que le téléphone, sans portée d'appareil (seule la serrure y est refusée au PC)", async () => {
    const id = (await json(await tel("POST", "/fils", { memoire: "partagee" }))).id as string;
    await evenements(await tel("POST", `/fils/${id}/message`, { texte: "Du téléphone" }));
    await evenements(await pc("POST", `/fils/${id}/message`, { texte: "Du PC" }));
    // Le PC borné n'entre pas dans les fils (site/fils-bureau.test.ts).
    expect((await borne("POST", `/fils/${id}/message`, { texte: "Du PC borné" })).status).toBe(403);
    expect(modele.demandes).toHaveLength(2);
    const [duTel, duPc] = modele.demandes;
    const sans = ({ message: _m, signal: _s, situation: _c, sansSerrure: _v, ...reste }: ChatRequest) => reste;
    expect(sans(duPc)).toEqual(sans(duTel));
    // La seule différence : depuis le PC, le tour ne commande pas la serrure (llm/serrure-pc.ts).
    expect(duPc.sansSerrure).toBe(true);
    expect(duTel.sansSerrure).toBeUndefined();
    expect(duPc.fromDevice).toBeUndefined();
    expect(duPc.notesPour).toBe("alex");
    expect(duPc.santePour).toBe("alex");
  });

  it("Igor Code s'ouvre et se continue depuis le PC administrateur comme depuis le téléphone ; jamais depuis le PC borné", async () => {
    const cree = await pc("POST", "/fils", { mode: "code" });
    expect(cree.status).toBe(200);
    const id = (await json(cree)).id as string;
    expect((await evenements(await pc("POST", `/fils/${id}/message`, { texte: "ls" }))).at(-1)).toMatchObject({ type: "fin" });
    expect((await evenements(await tel("POST", `/fils/${id}/message`, { texte: "ls" }))).at(-1)).toMatchObject({ type: "fin" });
    const [duPc, duTel] = modele.demandes;
    expect(duPc.codeMode).toBe(true);
    // La même demande que celle du téléphone. Elle ne nomme aucun appareil : rien dans le tour ne désigne le PC, les
    // outils d'Igor Code visent la machine que le serveur a dans ses réglages (utils/vmSsh.ts), jamais celle qui demande.
    const sans = ({ signal: _s, sansSerrure: _v, ...reste }: ChatRequest) => reste;
    expect(sans(duPc)).toEqual(sans(duTel));
    expect(duPc.sansSerrure).toBe(true);
    expect(duPc.deviceId).toBeUndefined();
    expect(JSON.stringify(sans(duPc))).not.toContain(pc.id);
    // Le PC borné : ni création, ni envoi, ni lecture.
    expect((await borne("POST", "/fils", { mode: "code" })).status).toBe(403);
    expect((await borne("GET", `/fils/${id}`)).status).toBe(403);
    expect((await borne("POST", `/fils/${id}/message`, { texte: "ls" })).status).toBe(403);
    expect(modele.demandes).toHaveLength(2);
  });

  it("ce que le site peut envoyer au PC ne change pas : verrouiller, concentration, notification ; jamais un déverrouillage", async () => {
    expect([...ORDRES_BUREAU].sort()).toEqual(["concentration", "verrouiller"]);
    // Un ordre du PC part au PC administrateur comme au PC borné, jamais au téléphone.
    expect(b.messages.order(pc.id, { kind: "verrouiller", value: null } as never)).toBe(1);
    expect(b.messages.order(borne.id, { kind: "verrouiller", value: null } as never)).toBe(1);
    expect(b.messages.order(tel.id, { kind: "verrouiller", value: null } as never)).toBe(0);
    expect(b.messages.order(pc.id, { kind: "deverrouiller", value: null } as never)).toBeUndefined();
    // Les ordres personnels du téléphone (rentrer, destination) ne vont jamais à un PC, administrateur ou non.
    expect(b.messages.order(pc.id, { kind: "rentrer", value: "pied" } as never) ?? 0).toBe(0);
    b.messages.rentrer("alex", "pied" as never);
    const sortes = (id: string) => b.messages.pending(id).map((o) => `${o.event}:${String(o.data.kind ?? "")}`).sort();
    expect(sortes(pc.id)).toEqual(sortes(borne.id));
    expect(sortes(pc.id)).toEqual(["ordre:verrouiller"]);
    // Le pont du téléphone ne tient pas le PC pour un téléphone : aucune action, aucune capacité.
    expect(b.phone.capacites(pc.id)).toEqual([]);
    expect(b.phone.target(pc.id)?.id).toBe(tel.id);
    expect(b.phone.order(pc.id, { kind: "texte", value: "x" })).toBe(false);
  });

  it("les routes du PC gardent leurs bornes pour un PC administrateur", async () => {
    // Les gestes du PC lui sont ouverts, et toujours fermés au téléphone.
    expect((await pc("GET", "/bureau/concentration")).status).toBe(200);
    expect((await tel("GET", "/bureau/concentration")).status).toBe(403);
    // La recherche dans la maison ne rend jamais une serrure, même à un PC qui la lit ailleurs.
    const r = await pc("GET", "/bureau/maison/chercher?q=entree");
    expect(r.status).toBe(200);
    expect(JSON.stringify(await json(r))).not.toContain("lock.entree");
    expect((await pc("POST", "/bureau/maison/action", { id: "lock.entree", action: "basculer" })).status).toBeGreaterThanOrEqual(400);
    expect(appels.some((a) => a.ids.includes("lock.entree"))).toBe(false);
    // Le plafond de « silence » : 10 par minute et par propriétaire.
    const statuts: number[] = [];
    for (let i = 0; i < 12; i++) statuts.push((await pc("POST", "/bureau/telephone/silence", {})).status);
    expect(statuts.filter((s) => s === 429).length).toBeGreaterThanOrEqual(2);
    // La position n'est jamais envoyée par un PC, et il n'annonce rien comme un téléphone.
    expect((await pc("POST", "/position", { lat: 1, lon: 1 })).status).toBe(403);
    expect((await pc("POST", "/telephone", {})).status).toBe(403);
  });
});
