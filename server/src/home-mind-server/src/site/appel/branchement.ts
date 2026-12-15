/**
 * Le branchement de l'appel entrant (appel.ts) sur le pont du téléphone, la clé, la musique, le son et la voix de la
 * maison ; appelé une fois par index.ts, pour ne pas le grossir.
 */
import type { Device } from "../devices.js";
import type { AppelTelephone, PhoneAnswer } from "../phone-bridge.js";
import { etatCle, type LireEtat } from "../mur-types.js";
import { verrouAnnonces } from "../annonces-maison.js";
import { AppelMaison } from "./appel.js";
import { annonceAppel, pauseMaison, type PauseDeps, type AnnonceDeps } from "./maison.js";

export function brancherAppel(o: {
  pont: { surAppel(f: (device: Device, appel: AppelTelephone) => void): void; ask(deviceId: string, nom: string, args: Record<string, unknown>): Promise<PhoneAnswer> };
  proprietaire: () => string | undefined;
  readState: LireEtat;
  ha: AnnonceDeps["ha"];
  lecteur: AnnonceDeps["lecteur"];
  tts: AnnonceDeps["tts"];
  musique?: () => PauseDeps["musique"];
  son?: PauseDeps["son"];
  log?: (l: string) => void;
}): AppelMaison {
  const log = o.log ?? (() => {});
  const m = new AppelMaison({
    proprietaire: o.proprietaire,
    clePosee: () => etatCle(o.readState) === "on",
    demander: (id, nom, args) => o.pont.ask(id, nom, args),
    pauser: () => pauseMaison({ ...(o.musique?.() ? { musique: o.musique()! } : {}), ...(o.son ? { son: o.son } : {}), log })(),
    annoncer: annonceAppel({ ha: o.ha, lecteur: o.lecteur, tts: o.tts }),
    verrou: verrouAnnonces,
    log,
  });
  o.pont.surAppel((device, appel) => m.recevoir(device, appel));
  return m;
}
