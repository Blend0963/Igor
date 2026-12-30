/** Le contenu d'une playlist, d'un album ou d'un artiste : la réponse de `media_player.browse_media`, simulée d'après la source de Home Assistant. */
import { describe, expect, it } from "vitest";
import { CONTENU_MAX, lireContenu, MusicAssistant } from "./ma.js";
import { haSimule, salon } from "./ma-test-kit.js";

const enfant = (o: Record<string, unknown> = {}) => ({ title: "Miles Davis - So What", media_class: "track", media_content_type: "music", media_content_id: "deezer://track/1", can_play: true, can_expand: false, thumbnail: "https://images.exemple/1.jpg", ...o });

describe("le contenu d'une playlist", () => {
  it("coupe « Artiste - Titre » au premier tiret, garde un titre seul entier", () => {
    const c = lireContenu({ "media_player.salon": { title: "Soir", children: [enfant(), enfant({ title: "Air - La femme d'argent - Live", media_content_id: "deezer://track/2" }), enfant({ title: "Prélude", media_content_id: "deezer://track/3", thumbnail: null })] } }, "media_player.salon");
    expect(c).toEqual({ titre: "Soir", elements: [
      { uri: "deezer://track/1", type: "track", nom: "So What", artiste: "Miles Davis", image: "https://images.exemple/1.jpg" },
      { uri: "deezer://track/2", type: "track", nom: "La femme d'argent - Live", artiste: "Air", image: "https://images.exemple/1.jpg" },
      { uri: "deezer://track/3", type: "track", nom: "Prélude" },
    ] });
  });

  it("les albums d'un artiste ; un enfant sans adresse ni genre connu est laissé ; jamais plus de la limite", () => {
    const album = enfant({ title: "Miles Davis - Kind of Blue", media_class: "album", media_content_id: "deezer://album/9" });
    expect(lireContenu({ title: "Miles Davis", children: [album, null, "x", enfant({ media_content_id: "sans adresse" }), enfant({ media_content_id: "library://audiobook/3" })] }, "media_player.salon")?.elements).toEqual([{ uri: "deezer://album/9", type: "album", nom: "Kind of Blue", artiste: "Miles Davis", image: "https://images.exemple/1.jpg", secours: "https://api.deezer.com/album/9/image?size=big" }]);
    expect(lireContenu({ title: "Longue", children: Array.from({ length: CONTENU_MAX + 3 }, () => enfant()) }, "media_player.salon")?.elements).toHaveLength(CONTENU_MAX);
  });

  it("une forme inattendue : rien, jamais une panne", () => { for (const x of [undefined, null, "x", [], {}, { "media_player.salon": null }, { children: "x" }]) expect(lireContenu(x, "media_player.salon")).toBeUndefined(); });

  it("demande à Home Assistant avec le genre et l'adresse, sur le lecteur donné", async () => {
    const ha = haSimule({ etats: [salon()], reponses: { "media_player.browse_media": { "media_player.salon": { title: "Soir", children: [enfant()] } } } });
    expect((await new MusicAssistant(ha, {}).contenu("media_player.salon", "library://playlist/4", "playlist"))?.elements).toHaveLength(1);
    expect(ha.appels).toEqual([{ domain: "media_player", service: "browse_media", ids: ["media_player.salon"], data: { media_content_type: "playlist", media_content_id: "library://playlist/4" } }]);
    await expect(new MusicAssistant(ha, {}).contenu("light.salon", "library://playlist/4", "playlist")).rejects.toThrow();
  });
});
