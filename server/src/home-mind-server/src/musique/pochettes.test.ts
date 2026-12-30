/** Les pochettes de la recherche : leurs adresses telles que l'intégration de Home Assistant les écrit, et ce qui se passe quand l'une manque. */
import { describe, expect, it } from "vitest";
import { RelaisImages } from "../site/lecture/images.js";
import { imagePublique, lireElement, lireRecherche } from "./ma.js";
import { pourEcran } from "./routes.js";

const couverture = "https://cdn-images.dzcdn.net/images/cover/abc/500x500-000000-80-0-0.jpg";
const enrobee = (a: string) => `http://192.0.2.5:8095/imageproxy?path=${encodeURIComponent(encodeURIComponent(a))}&provider=deezer--x1&size=0`;
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(40)]);
type Rep = { status: number; type?: string; vers?: string } | "coupe";
/** Un web simulé ; [vues] : les adresses demandées. */
function web(rep: (a: string, n: number) => Rep) {
  const vues: string[] = [];
  return {
    vues, resoudre: async () => ["203.0.113.10"],
    transport: async (u: URL) => {
      vues.push(u.toString());
      const r = rep(u.toString(), vues.length);
      if (r === "coupe") throw new Error("coupé");
      return { status: r.status, headers: new Headers({ ...(r.type ? { "content-type": r.type } : {}), ...(r.vers ? { location: r.vers } : {}) }), body: (async function* () { yield jpeg; })() };
    },
  };
}
const bonne: Rep = { status: 200, type: "image/jpeg" };

describe("l'adresse publique d'une image", () => {
  it("sort celle que Music Assistant enrobe dans la sienne", () => {
    expect(imagePublique(enrobee(couverture))).toBe(couverture);
    expect(imagePublique(couverture)).toBe(couverture);
    expect(imagePublique("http://radio.exemple/logo.png")).toBe("https://radio.exemple/logo.png");
  });
  it("jamais une adresse de la maison, ni un fichier", () => {
    for (const x of ["http://192.0.2.5:8095/imageproxy/abc?size=0", enrobee("http://10.0.0.4/x.jpg"), enrobee("/media/x.jpg"), "http://10.0.0.4/x.jpg", "http://nas.lan/x.jpg", "file:///x", "", "http://"])
      expect(imagePublique(x)).toBeUndefined();
  });
  it("un titre et un album de la recherche ont la leur", () => {
    const r = lireRecherche({
      tracks: [{ uri: "deezer--x1://track/1", name: "So What", media_type: "track", image: enrobee(couverture), album: { uri: "deezer--x1://album/7", name: "Kind of Blue", media_type: "album", image: null } }],
      albums: [{ uri: "deezer--x1://album/7", name: "Kind of Blue", media_type: "album", image: null }],
      podcasts: [{ uri: "deezer--x1://podcast/3", name: "Le jazz", media_type: "podcast", image: couverture }],
    });
    expect(r.titres[0].image).toBe(couverture);
    expect(r.albums[0].secours).toBe("https://api.deezer.com/album/7/image?size=big");
    expect(r.podcasts).toEqual([{ uri: "deezer--x1://podcast/3", type: "podcast", nom: "Le jazz", image: couverture }]);
  });
  it("un titre sans image prend l'album pour secours ; un identifiant étrange, rien", () => {
    expect(lireElement({ uri: "deezer://track/1", name: "X", media_type: "track", album: { uri: "deezer://album/7", name: "K" } })?.secours).toBe("https://api.deezer.com/album/7/image?size=big");
    expect(lireElement({ uri: "deezer://album/7/../x", name: "X", media_type: "album" })?.secours).toBeUndefined();
    expect(lireElement({ uri: "library://album/7", name: "X", media_type: "album" })?.secours).toBeUndefined();
  });
  it("l'écran ne reçoit qu'un numéro, jamais une adresse", () => {
    const e = pourEcran(lireElement({ uri: "deezer://album/7", name: "X", media_type: "album", image: enrobee(couverture) })!, new RelaisImages());
    expect(Object.keys(e).sort()).toEqual(["image", "nom", "type", "uri"]);
    expect(JSON.stringify(e)).not.toContain("http");
  });
});

describe("une pochette qui manque", () => {
  const secours = "https://api.deezer.com/album/7/image?size=big";
  it("vient du secours quand la première adresse ne donne rien", async () => {
    const w = web((a) => (a === secours ? { status: 302, vers: couverture } : a === couverture ? bonne : { status: 404 }));
    const r = new RelaisImages(w);
    const id = r.garderPochette("https://cdn-images.dzcdn.net/images/cover/zzz/500x500.jpg", secours)!;
    expect((await r.servir(id))?.type).toBe("image/jpeg");
    const seul = r.garderPochette(undefined, secours)!;
    expect((await r.servir(seul))?.type).toBe("image/jpeg");
  });
  it("le délai part de l'échec, pas de la demande", async () => {
    let t = 1_000_000;
    const w = web(() => { t += 10_000; return "coupe"; });
    const r = new RelaisImages({ ...w, now: () => t });
    const id = r.garderPochette(couverture)!;
    await r.servir(id);
    const n = w.vues.length;
    await r.servir(id);
    expect(w.vues.length).toBe(n);
  });
  it("une coupure passagère se redemande vite ; une absence, deux minutes plus tard", async () => {
    let t = 1_000_000;
    let etat: Rep = "coupe";
    const w = web(() => etat);
    const r = new RelaisImages({ ...w, now: () => t });
    const id = r.garderPochette(couverture)!;
    expect(await r.servir(id)).toBeUndefined();
    etat = bonne; t += 1_000;
    expect(await r.servir(id)).toBeUndefined();
    t += 2_000;
    expect(await r.servir(id)).toBeDefined();
    const autre = r.garderPochette(couverture.replace("abc", "def"))!;
    etat = { status: 404 };
    expect(await r.servir(autre)).toBeUndefined();
    etat = bonne; t += 60_000;
    expect(await r.servir(autre)).toBeUndefined();
    t += 61_000;
    expect(await r.servir(autre)).toBeDefined();
  });
  it("le journal dit l'hôte et la raison, une fois, jamais l'adresse", async () => {
    const lignes: string[] = [];
    const r = new RelaisImages({ ...web(() => ({ status: 404 })), log: (l) => lignes.push(l) });
    for (const n of ["a", "b", "c"]) await r.servir(r.garderPochette(`https://cdn-images.dzcdn.net/images/cover/${n}/x.jpg`)!);
    expect(lignes).toEqual(["[images] cdn-images.dzcdn.net : statut"]);
  });
});
