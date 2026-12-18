import { beforeEach, describe, expect, it, vi } from "vitest";
import { choisirParole, demandeEnLigne, raisonDeRepli, outilsParole, PAROLE_HISTORIQUE, PAROLE_OUTILS_RETIRES, clientParole, consigneParole, delaiDepasse, ligneTemps, modeleEnLigne, oublierRechauffage, PAROLE_DELAI_MS, paroleUrl, RECHAUFFAGE_DELAI_MS, rechaufferParole, retenirParole, entretenirParole } from "./parole-locale.js";

const URL = { LOCAL_SPEECH_URL: "http://192.0.2.10:8182" };

describe("la parole locale", () => {
  it("sans adresse réglée : jamais", () => {
    expect(paroleUrl({})).toBeUndefined();
    expect(choisirParole({ dit: true, images: false, env: {} })).toBeUndefined();
    expect(choisirParole({ modeleDemande: "igor-local", dit: false, images: false, env: {} })).toBeUndefined();
  });
  it("un tour dit, rôle voix local (défaut) : la parole", () => {
    expect(choisirParole({ dit: true, images: false, env: URL })).toBe("voix");
  });
  it("rôle voix en ligne, ou tout en ligne : comme avant", () => {
    expect(choisirParole({ dit: true, images: false, env: { ...URL, IA_ROLE_VOIX: "en_ligne" } })).toBeUndefined();
    expect(choisirParole({ dit: true, images: false, env: { ...URL, IA_MODE: "en_ligne" } })).toBeUndefined();
  });
  it("un fil écrit ne change pas ; un fil réglé sur Igor local, si", () => {
    expect(choisirParole({ dit: false, images: false, env: URL })).toBeUndefined();
    expect(choisirParole({ modeleDemande: "igor-local", dit: false, images: false, env: URL })).toBe("fil");
    expect(choisirParole({ modeleDemande: "mistral-large-latest", dit: true, images: false, env: URL })).toBeUndefined();
  });
  it("une image, ou la préchauffe : jamais la parole", () => {
    expect(choisirParole({ dit: true, images: true, env: URL })).toBeUndefined();
    expect(choisirParole({ dit: true, images: false, prewarm: true, env: URL })).toBeUndefined();
  });
  it("« igor-local » n'est jamais envoyé au modèle en ligne", () => {
    expect(modeleEnLigne("igor-local")).toBeUndefined();
    expect(modeleEnLigne("mistral-large-latest")).toBe("mistral-large-latest");
  });
  it("la consigne : vouvoiement, phrases courtes, jamais « Monsieur » ni « Madame »", () => {
    const c = consigneParole(true);
    expect(c).toMatch(/vouvoy/);
    expect(c).toMatch(/« Monsieur », « Madame »/);
    expect(c).toMatch(/majordome/);
    expect(c).toMatch(/phrases courtes/);
    expect(consigneParole(false)).not.toMatch(/voix haute/);
  });
  it("le client : délai court, aucun nouvel essai, /v1 ajouté", () => {
    const c = clientParole("http://192.0.2.10:8182", undefined);
    expect(c.baseURL).toBe("http://192.0.2.10:8182/v1");
    expect(c.timeout).toBe(PAROLE_DELAI_MS);
    expect(c.maxRetries).toBe(0);
    expect(clientParole("http://192.0.2.10:8182", undefined)).toBe(c);
  });
  it("la ligne du journal des temps", () => {
    expect(ligneTemps("local", 812.4)).toBe("[temps] voix modele=local ms=812");
    expect(ligneTemps("en_ligne", 2000, true)).toBe("[temps] voix modele=en_ligne ms=2000 repli=en_ligne");
    expect(ligneTemps("en_ligne", 2000, true, "delai")).toBe("[temps] voix modele=en_ligne ms=2000 repli=en_ligne raison=delai");
    expect(ligneTemps("en_ligne", 900, false, "demande_lourde")).toBe("[temps] voix modele=en_ligne ms=900 raison=demande_lourde");
    expect(ligneTemps("local", 900, false, undefined)).toBe("[temps] voix modele=local ms=900");
  });
});

describe("réchauffage de la parole", () => {
  beforeEach(() => oublierRechauffage());

  it("relit la même demande avec un long délai et un seul jeton", async () => {
    const create = vi.fn().mockResolvedValue({});
    const lignes: string[] = [];
    const ok = await rechaufferParole(
      { client: { chat: { completions: { create } } } as never, modele: "igor-parole", messages: [{ role: "system", content: "consigne" }], tools: [{ type: "function", function: { name: "x", parameters: {} } }] },
      (l) => lignes.push(l)
    );
    expect(ok).toBe(true);
    const [corps, options] = create.mock.calls[0];
    expect(corps).toMatchObject({ model: "igor-parole", max_tokens: 1, stream: false, messages: [{ role: "system", content: "consigne" }] });
    expect(corps.tools).toHaveLength(1);
    expect(options).toEqual({ timeout: RECHAUFFAGE_DELAI_MS, maxRetries: 0 });
    expect(lignes.join()).not.toMatch(/consigne/);
  });

  it("un seul à la fois, et ne jette jamais", async () => {
    let finir!: () => void;
    const create = vi.fn().mockReturnValueOnce(new Promise<void>((r) => (finir = r))).mockRejectedValue(new Error("boom"));
    const client = { chat: { completions: { create } } } as never;
    const premier = rechaufferParole({ client, modele: "m", messages: [] }, () => {});
    expect(await rechaufferParole({ client, modele: "m", messages: [] }, () => {})).toBe(false);
    finir();
    expect(await premier).toBe(true);
    expect(await rechaufferParole({ client, modele: "m", messages: [] }, () => {})).toBe(false);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("ne réchauffe que pour un délai dépassé", () => {
    expect(delaiDepasse(new Error("Request timed out."))).toBe(true);
    expect(delaiDepasse(new Error("400 request (20155 tokens) exceeds the available context size"))).toBe(false);
  });
});

describe("entretien de la parole", () => {
  beforeEach(() => oublierRechauffage());

  it("garde la dernière demande par conversation, 3 au plus, et les relit une à une", async () => {
    const create = vi.fn().mockResolvedValue({});
    const client = { chat: { completions: { create } } } as never;
    for (const c of ["a", "b", "a", "c", "d"]) retenirParole(c, { client, modele: c, messages: [] });
    expect(await entretenirParole(() => {})).toBe(3);
    expect(create.mock.calls.map((c) => c[0].model)).toEqual(["a", "c", "d"]);
  });

  it("rien de gardé : rien à relire", async () => {
    expect(await entretenirParole(() => {})).toBe(0);
  });
});

describe("la parole légère", () => {
  const outil = (name: string) => ({ type: "function" as const, function: { name, parameters: {} } });
  it("retire les outils rares et lourds, garde ceux du quotidien", () => {
    const noms = outilsParole(["call_service", "get_state", "search_entities", "web_search", "actualites", "schedule_task", "create_automation", "car_navigate", "get_history", "get_statistics", "forget_memory", "notify_when"].map(outil)).map((t) => t.function.name);
    expect(noms).toEqual(["call_service", "get_state", "search_entities", "web_search", "actualites", "schedule_task"]);
    for (const n of ["update_automation", "delete_automation", "list_automations", "car_add_stop", "car_find_nearby", "car_trip_status"]) expect(PAROLE_OUTILS_RETIRES.has(n)).toBe(true);
  });
  it("la consigne dit ce qui se fait dans un fil écrit", () => {
    expect(consigneParole(true)).toMatch(/fil écrit/);
  });
  it("6 messages d'historique", () => {
    expect(PAROLE_HISTORIQUE).toBe(6);
  });
});

describe("l'aiguillage vers le modèle en ligne", () => {
  const enLigne = [
    "Crée une automatisation qui allume le couloir à 19 h",
    "modifie la routine du matin",
    "Emmène-moi au bureau",
    "guide moi jusqu'à la gare",
    "ajoute une étape à la boulangerie",
    "trouve une station-service sur la route",
    "un parking près d'ici",
    "quelle était la température du salon cette nuit ?",
    "combien d'électricité cette semaine",
    "montre-moi l'historique de la porte",
    "oublie que j'aime le café",
    "préviens-moi quand la machine à laver est finie",
    "dis-moi quand la porte s'ouvre",
    // 0.96.1 : trajets, distances et horaires, en ligne tant que la parole n'est pas entraînée sur `trajet` et `horaires`.
    "quelle est la distance jusqu'à Orléans ?",
    "c'est à combien de kilomètres, Orléans ?",
    "combien de temps pour aller à Orléans",
    "il faut combien de temps jusqu'à Tours en voiture",
    "Orléans, c'est à quelle distance ?",
    "la ligne J, c'est dans combien de temps ?",
    "le prochain train pour Saint-Lazare",
    "les horaires du RER A",
    "quand passe le prochain bus ?",
  ];
  const enLocal = ["allume la lumière du salon", "combien de temps reste-t-il sur le minuteur ?", "mets la ligne de lumière en bleu", "le prochain épisode", "quelle température dans la chambre ?", "quelles sont les infos ?", "rappelle-moi d'appeler le garage demain à 10 h", "où en est le CAC 40", "appelle maman"];
  it.each(enLigne)("en ligne : %s", (m) => expect(demandeEnLigne(m)).toBe(true));
  it.each(enLocal)("en local : %s", (m) => expect(demandeEnLigne(m)).toBe(false));
  it("choisirParole : une demande lourde ne va pas à la parole", () => {
    expect(choisirParole({ dit: true, images: false, message: "emmène-moi au bureau", env: URL })).toBeUndefined();
    expect(choisirParole({ dit: true, images: false, message: "allume le salon", env: URL })).toBe("voix");
    expect(choisirParole({ modeleDemande: "igor-local", dit: false, images: false, message: "crée une automatisation", env: URL })).toBeUndefined();
  });
});

describe("mesure de la consigne de la parole", () => {
  it("dit la taille de chaque partie, la personnalité, la maison et les lumières ôtées des consignes", async () => {
    const { ligneConsigne } = await import("./parole-locale.js");
    const l = ligneConsigne({ stable: "x".repeat(3500), personnalite: "p".repeat(350), maison: "m".repeat(700), outils: [{ a: 1 }], historique: ["bonjour", "salut"], contexte: "c".repeat(35) });
    expect(l).toContain("consignes 700,");
    expect(l).toContain("personnalité 100,");
    expect(l).toContain("maison 200,");
    expect(l).toContain("lumières 0,");
    expect(l).toContain("(1)");
    expect(l).toContain("(2 messages)");
    expect(l).toContain("contexte 10");
  });

  it("lit les temps de llama.cpp, et rien quand ils manquent", async () => {
    const { ligneLecture } = await import("./parole-locale.js");
    expect(ligneLecture({ prompt_n: 1200, prompt_ms: 5400, cache_n: 19000, predicted_n: 40, predicted_ms: 1050 })).toBe("[parole] lu 1200 jetons en 5.4 s (19000 en cache), écrit 40 en 1.1 s");
    expect(ligneLecture(undefined)).toBeNull();
    expect(ligneLecture({ prompt_n: "beaucoup" })).toBeNull();
  });
});

describe("les questions qui se lisent dans une source d'Igor", () => {
  it("reconnaît l'actualité, la bourse et la recherche sur internet", async () => {
    const { sourceDemandee } = await import("./parole-locale.js");
    for (const q of ["Quelles sont les actus du jour ?", "les infos", "Donne-moi les actualités", "Les infos du jour", "c'est quoi les gros titres", "Quoi de neuf dans le monde ?", "Les nouvelles de ce matin"]) expect(sourceDemandee(q), q).toBe("actualites");
    for (const q of ["Comment va la Bourse ?", "Le CAC 40 aujourd'hui", "le cours de l'or", "combien vaut le bitcoin"]) expect(sourceDemandee(q), q).toBe("bourse");
    expect(sourceDemandee("Cherche sur internet la recette du far breton")).toBe("web_search");
  });

  it("laisse le reste à la parole", async () => {
    const { sourceDemandee } = await import("./parole-locale.js");
    for (const q of ["Allume la lampe du salon", "donne-moi des infos sur la lampe", "j'ai un cours de piano demain", "mets les titres de Daft Punk", "des nouvelles de Paul ?", "quelle heure est-il", undefined]) expect(sourceDemandee(q), String(q)).toBeUndefined();
  });
});

describe("la raison d'un passage en ligne", () => {
  it("délai dépassé, serveur injoignable, autre panne", () => {
    const t = new Error("Request timed out."); t.name = "APIConnectionTimeoutError";
    expect(raisonDeRepli(t)).toBe("delai");
    const c = new Error("Connection error."); c.name = "APIConnectionError";
    expect(raisonDeRepli(c)).toBe("injoignable");
    expect(raisonDeRepli(new Error("400 bad request"))).toBe("erreur");
  });
});
