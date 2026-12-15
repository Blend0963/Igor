import { describe, expect, it } from "vitest";
import { MusicAssistant } from "./ma.js";
import { haSimule, salon } from "./ma-test-kit.js";

const nouveau = { ...salon({}, "idle"), entity_id: "media_player.salon_2" };

describe("Les lecteurs de Music Assistant", () => {
  it("laisse de côté une enceinte disparue (non disponible), même si le réglage la vise encore", async () => {
    const ha = haSimule({ etats: [salon({}, "unavailable"), nouveau] });
    const ma = new MusicAssistant(ha, { MUSIQUE_LECTEUR: "media_player.salon" } as NodeJS.ProcessEnv);
    expect((await ma.lecteurs()).map((e) => e.entity_id)).toEqual(["media_player.salon_2"]);
  });

  it("garde le lecteur réglé en premier quand il est là", async () => {
    const ha = haSimule({ etats: [nouveau, salon({}, "idle")] });
    const ma = new MusicAssistant(ha, { MUSIQUE_LECTEUR: "media_player.salon_2" } as NodeJS.ProcessEnv);
    expect((await ma.lecteurs()).map((e) => e.entity_id)).toEqual(["media_player.salon_2", "media_player.salon"]);
  });
});
