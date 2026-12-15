import { describe, expect, it } from "vitest";
import { cheminImageHa, extraireImages, IMAGE_DUREE_MS, IMAGE_MAX_OCTETS, ImagesNotifications, lecteurImageHa } from "./notif-images.js";

describe("cheminImageHa : seulement les chemins d'image de Home Assistant", () => {
  it("accepte les cinq débuts, avec une requête simple", () => {
    for (const c of ["/api/image_proxy/image.x?token=abc123", "/api/camera_proxy/camera.porte", "/api/image/serve/a1b2/512x512", "/local/photos/a.jpg", "/media/local/b.png"]) expect(cheminImageHa(c)).toBe(c);
  });
  it("refuse une adresse extérieure, « .. » (même encodé), un autre chemin, un caractère étrange", () => {
    for (const c of [
      "https://exemple.org/a.png", "//exemple.org/a.png", "http://192.168.1.2/api/image_proxy/x", "/config/x", "/api/states",
      "/local/../api/states", "/local/%2e%2e/api", "/local/%252e%252e/api", "/local/..%2fx", "/local/a\\b", "/local/", "/media/",
      "/local/a b", "/local/a<script>", "/local/a?x=<b>", "/local/" + "a".repeat(700), "data:image/png;base64,AAAA", "javascript:alert(1)",
    ]) expect(cheminImageHa(c), c).toBeUndefined();
  });
});

describe("extraireImages", () => {
  it("Markdown, <img>, chemin nu : les chemins de Home Assistant sont gardés, le texte n'en garde rien", () => {
    const r = extraireImages("Mouvement ![caméra](/api/camera_proxy/camera.porte) puis <img src=\"/local/a.jpg\" width=300> et /api/image_proxy/x.y?token=t fin");
    expect(r.chemins).toEqual(["/api/camera_proxy/camera.porte", "/local/a.jpg", "/api/image_proxy/x.y?token=t"]);
    expect(r.texte.replace(/\s+/g, " ").trim()).toBe("Mouvement puis et fin");
  });
  it("une adresse extérieure ou une donnée en base64 : jamais suivie, retirée du texte", () => {
    const gros = "A".repeat(50_000);
    const r = extraireImages(`avant ![x](https://exemple.org/p.png) ![y](data:image/png;base64,${gros}) <img src='http://evil/x'> data:image/gif;base64,${gros} après`);
    expect(r.chemins).toEqual([]);
    expect(r.texte.replace(/\s+/g, " ").trim()).toBe("avant après");
  });
  it("un lien Markdown vers un chemin de Home Assistant : son libellé reste, le chemin devient une image", () => {
    const r = extraireImages("[Voir](/local/rapport.png)");
    expect(r).toEqual({ texte: "Voir", chemins: ["/local/rapport.png"] });
  });
  it("4 images au plus, sans doublon ; linéaire sur un texte piégé", () => {
    const r = extraireImages(Array.from({ length: 9 }, (_, i) => `![](/local/${i % 6}.png)`).join(" "));
    expect(r.chemins).toHaveLength(4);
    const t = performance.now();
    extraireImages("![" .repeat(5000) + "<img " .repeat(5000) + "[a](".repeat(5000));
    expect(performance.now() - t).toBeLessThan(200);
  });
});

describe("ImagesNotifications : des identifiants opaques, 1 h, par mur", () => {
  it("aléatoires, stables tant qu'ils vivent, liés au mur, expirés au bout d'1 h", () => {
    let t = 0;
    const im = new ImagesNotifications(() => t);
    const a = im.pour("m1", "/local/a.png");
    expect(a).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(a).not.toContain("local");
    expect(im.pour("m1", "/local/a.png")).toBe(a);
    expect(im.pour("m2", "/local/a.png")).not.toBe(a);
    expect(im.lire(a, "m1")).toBe("/local/a.png");
    expect(im.lire(a, "m2")).toBeUndefined();
    expect(im.lire("x".repeat(22), "m1")).toBeUndefined();
    t = IMAGE_DUREE_MS;
    expect(im.lire(a, "m1")).toBeUndefined();
    expect(im.pour("m1", "/local/a.png")).not.toBe(a);
  });
  it("borné en mémoire", () => {
    const im = new ImagesNotifications(() => 0);
    const premier = im.pour("m", "/local/0.png");
    for (let i = 1; i < 2100; i++) im.pour("m", `/local/${i}.png`);
    expect(im.lire(premier, "m")).toBeUndefined();
  });
});

describe("lecteurImageHa : jeton, redirection, type, taille", () => {
  const rep = (corps: string | Uint8Array | null, h: Record<string, string>, status = 200) => async (_u: unknown, _i?: RequestInit) => new Response(corps, { status, headers: h });
  it("demande l'image à Home Assistant avec le jeton, sans suivre de redirection, et rend le type et les octets", async () => {
    let vu: { url: string; init?: RequestInit } | undefined;
    const l = lecteurImageHa({ base: "http://ha.test:8123/", jeton: () => "JETON", fetcher: (async (u: unknown, i?: RequestInit) => { vu = { url: String(u), init: i }; return new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/jpeg; charset=x" } }); }) as typeof fetch });
    const r = await l("/api/image_proxy/a.b?token=t");
    expect(r?.type).toBe("image/jpeg");
    expect([...r!.corps]).toEqual([1, 2, 3]);
    expect(vu!.url).toBe("http://ha.test:8123/api/image_proxy/a.b?token=t");
    expect(vu!.init?.redirect).toBe("manual");
    expect((vu!.init?.headers as Record<string, string>).Authorization).toBe("Bearer JETON");
  });
  it("refuse : chemin interdit, pas de jeton, pas une image, trop grosse, erreur de Home Assistant, redirection, panne", async () => {
    const cas = async (f: typeof fetch, chemin = "/local/a.png", jeton: string | null = "J") => lecteurImageHa({ base: "http://ha", jeton: () => jeton ?? undefined, fetcher: f })(chemin);
    expect(await cas(rep(new Uint8Array([1]), { "content-type": "image/png" }) as never, "/local/../x")).toBeUndefined();
    expect(await cas(rep(new Uint8Array([1]), { "content-type": "image/png" }) as never, "/local/a.png", null)).toBeUndefined();
    expect(await cas(rep("<html>", { "content-type": "text/html" }) as never)).toBeUndefined();
    const annonce = (async () => ({ ok: true, status: 200, headers: { get: (k: string) => (k === "content-type" ? "image/png" : String(IMAGE_MAX_OCTETS + 1)) }, body: { getReader: () => { throw new Error("ne doit pas être lu"); } } })) as never;
    expect(await cas(annonce)).toBeUndefined();
    expect(await cas(rep(new Uint8Array(IMAGE_MAX_OCTETS + 1), { "content-type": "image/png" }) as never)).toBeUndefined();
    expect(await cas(rep("x", { "content-type": "image/png" }, 404) as never)).toBeUndefined();
    expect(await cas(rep(null, { location: "http://evil/x" }, 302) as never)).toBeUndefined();
    expect(await cas((async () => { throw new Error("réseau"); }) as never)).toBeUndefined();
  });
});
