/** Un Home Assistant simulé avec Music Assistant, pour les essais de la musique (aucun vrai service). */
import type { EtatHa } from "../pieces/resolveurs.js";
import type { PorteHaMusique } from "./ma.js";

export interface Appel { domain: string; service: string; ids: string[]; data: Record<string, unknown> }

export function haSimule(o: { etats?: EtatHa[]; reponses?: Record<string, unknown>; panne?: string[] } = {}): PorteHaMusique & { appels: Appel[]; etats: EtatHa[]; reponses: Record<string, unknown> } {
  const etats = o.etats ?? [];
  const appels: Appel[] = [];
  const reponses = o.reponses ?? {};
  return {
    appels,
    etats,
    reponses,
    async call(domain, service, ids, data) {
      appels.push({ domain, service, ids, data });
      if (o.panne?.includes(`${domain}.${service}`)) throw new Error("HA en panne");
      const e = etats.find((x) => x.entity_id === ids[0]);
      if (e && domain === "media_player") {
        if (service === "media_pause") e.state = "paused";
        if (service === "media_play") e.state = "playing";
        if (service === "media_stop") e.state = "idle";
        if (service === "volume_set") e.attributes = { ...e.attributes, volume_level: data.volume_level };
      }
      return reponses[`${domain}.${service}`];
    },
    async states() {
      return etats;
    },
    async picture(path) {
      return { type: "image/jpeg", body: Buffer.from(`image:${path}`) };
    },
  };
}

export const salon = (attrs: Record<string, unknown> = {}, state = "playing"): EtatHa => ({
  entity_id: "media_player.salon",
  state,
  attributes: {
    friendly_name: "Salon", mass_player_type: "player", volume_level: 0.4, media_title: "So What", media_artist: "Miles Davis",
    media_album_name: "Kind of Blue", media_duration: 545, media_position: 10, media_content_id: "deezer://track/123456",
    entity_picture: "/api/media_player_proxy/media_player.salon?token=x", shuffle: false, repeat: "off", ...attrs,
  },
});
