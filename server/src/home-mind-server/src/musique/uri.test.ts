import { describe, expect, it } from "vitest";
import { uriMusique } from "./ma.js";
import { rechercheMusique } from "./routes.js";
import { RelaisImages } from "../site/lecture/images.js";

describe("ce que Music Assistant peut jouer d'ici", () => {
  it("la forme de ses éléments, jamais une adresse du réseau ni un fichier", () => {
    for (const u of ["library://playlist/12", "deezer://track/5", "filesystem_local--Ab12://track/Artiste/Album/01.flac", "ytmusic--x://album/MPREb_1", "builtin://playlist/all_favorite_tracks"]) expect(uriMusique(u), u).toBe(true);
    for (const u of ["http://track/5", "file://track/etc/passwd", "http://192.0.2.1/x", "builtin://radio/http://192.0.2.1/x", "builtin://track/http%3A%2F%2F192.0.2.1", "builtin://radio/http%253A%252F%252Fx", "builtin://track//etc/passwd", "filesystem_local://track/../../x", "deezer://autre/5", "deezer://track/a b"]) expect(uriMusique(u), u).toBe(false);
    for (const q of ["AC/DC", "jazz", ".38 Special", "Igor: le bal"]) expect(rechercheMusique(q), q).toBe(true);
    for (const q of ["http://192.0.2.1/", " FILE:///etc/passwd", "/media/x.mp3", "\u0001/etc/x"]) expect(rechercheMusique(q), q).toBe(false);
  });
  it("le relais d'images ne garde de Home Assistant que les pochettes", () => {
    const r = new RelaisImages();
    expect(r.garder("/api/media_player_proxy/media_player.x?cache=1")).toBeDefined();
    for (const a of ["/api/states", "/api/camera_proxy/camera.x", "/api/image_proxy/../states"]) expect(r.garder(a), a).toBeUndefined();
  });
});
