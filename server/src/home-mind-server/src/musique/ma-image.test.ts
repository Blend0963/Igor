import { describe, expect, it } from "vitest";
import { lireElement } from "./ma.js";

describe("lireElement : l'image", () => {
  it("garde l'image propre d'une playlist (metadata.images)", () => {
    const e = lireElement({ uri: "deezer://playlist/1", name: "Jazz", media_type: "playlist", metadata: { images: [{ path: "https://exemple.test/p.jpg" }] } });
    expect(e?.image).toBe("https://exemple.test/p.jpg");
  });
  it("un titre sans image à lui prend celle de son album", () => {
    const e = lireElement({ uri: "deezer://track/3", name: "So What", media_type: "track", album: { name: "Kind of Blue", image: { path: "https://exemple.test/a.jpg" } } });
    expect(e?.image).toBe("https://exemple.test/a.jpg");
    const f = lireElement({ uri: "deezer://track/4", name: "Blue", media_type: "track", album: { name: "K", metadata: { images: [{ path: "https://exemple.test/b.jpg" }] } } });
    expect(f?.image).toBe("https://exemple.test/b.jpg");
  });
  it("l'image propre l'emporte sur celle de l'album", () => {
    const e = lireElement({ uri: "deezer://track/5", name: "X", media_type: "track", image: "https://exemple.test/t.jpg", album: { name: "K", image: "https://exemple.test/a.jpg" } });
    expect(e?.image).toBe("https://exemple.test/t.jpg");
  });
});
