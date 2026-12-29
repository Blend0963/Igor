/**
 * La mise à jour de conteneurs, avec un instantané de leur hôte d'abord quand Home Assistant sait le faire (le bouton
 * « instantané » de Proxmox, sur la VM ou le conteneur LXC qui porte Docker).
 *
 * Un instantané possible qui échoue : aucun conteneur de cet hôte n'est mis à jour. Home Assistant ne dit pas quand
 * Proxmox a fini : après l'ordre, Igor attend PAUSE_MS, puis tant que la machine se dit verrouillée (si l'intégration
 * le dit), ATTENTE_MS au plus ; une tâche en échec de plus sur le serveur vaut un échec. Les installations sont ensuite
 * lancées, sans en attendre la fin : `faites` compte celles que Home Assistant a acceptées ou n'a pas encore refusées.
 */
import type { HaGate } from "../router.js";
import { empreinteId, type EntiteHa } from "../mur/machines-modele.js";
import { chiffre, cite, trouver } from "./commandes.js";
import type { Lu } from "./lecture.js";
import { appareilsPve } from "./proxmox.js";

export const MAJ_MAX = 60, PAUSE_MS = 15_000, PAS_MS = 5000, ATTENTE_MS = 120_000, QUESTION_MAX = 200, REFUS_VITE_MS = 1500;
export interface Lot { hote: string | null; nom: string; bouton?: string; verrou?: string; echecs?: string; conteneurs: { id: string; nom: string; entite: string }[] }

/** Ce qui sera fait, par hôte ; undefined si un des conteneurs n'a pas de mise à jour que ce rôle puisse installer. */
export function preparer(l: Lu, ids: readonly string[]): Lot[] | undefined {
  const lots = new Map<string, Lot>(), pve = appareilsPve(l.s);
  for (const id of ids) {
    const c = l.docker.conteneurs.find((x) => x.id === id), maj = l.docker.majs.get(id);
    if (!c || !maj || l.interdites.has(maj.entite) || !l.reach.mayCall("update.install", [maj.entite])) return undefined;
    let lot = lots.get(c.hote ?? "");
    if (!lot) {
      const hote = c.hote ? l.elementDe(c.hote) : undefined;
      lot = { hote: c.hote, nom: hote ? cite(hote.origine?.nom ?? hote.nom) : "", conteneurs: [] };
      const siennes: EntiteHa[] = hote ? [...pve].filter(([a]) => l.elementDe(empreinteId("h", `ha:${a}`)) === hote).flatMap(([, x]) => x) : [];
      const bouton = trouver(siennes.filter((e) => e.id.startsWith("button.")), ["snapshot_create", "create_snapshot", "snapshot"], /^button\..*_(create_snapshot|snapshot|creer_un_instantane|instantane)(_\d+)?$/);
      const st = bouton && l.s.etat(bouton.id);
      if (bouton && st && st.state !== "unavailable" && !l.interdites.has(bouton.id) && l.reach.mayRead(bouton.id) && l.reach.mayCall("button.press", [bouton.id])) {
        lot.bouton = bouton.id;
        const verrou = trouver(siennes.filter((e) => e.id.startsWith("binary_sensor.")), ["locked", "is_locked"], /^binary_sensor\..*_(locked|verrouille|verrouillee)(_\d+)?$/);
        const noeud = hote!.hote, echecs = noeud ? trouver([...pve].filter(([a]) => l.elementDe(empreinteId("h", `ha:${a}`))?.id === noeud).flatMap(([, x]) => x), ["failed_tasks"], /^sensor\..*_(failed_tasks|taches_echouees)(_\d+)?$/) : undefined;
        if (verrou) lot.verrou = verrou.id;
        if (echecs) lot.echecs = echecs.id;
      }
      lots.set(c.hote ?? "", lot);
    }
    lot.conteneurs.push({ id, nom: c.nom, entite: maj.entite });
  }
  return [...lots.values()];
}

const enumerer = (l: string[], n: number): string => (l.length <= n ? l : [...l.slice(0, n), `${l.length - n} autre${l.length - n > 1 ? "s" : ""}`]).join(", ").replace(/, ([^,]*)$/, " et $1");
/** Exactement ce qui sera fait, en 200 caractères au plus (la fenêtre du PC n'en montre pas davantage). */
export function questionMaj(lots: readonly Lot[]): string {
  const noms = lots.flatMap((x) => x.conteneurs.map((c) => `« ${cite(c.nom)} »`)), avec = lots.filter((x) => x.bouton).map((x) => `« ${x.nom} »`), sans = lots.filter((x) => !x.bouton);
  const instantane = !sans.length ? (n: number) => `Un instantané de ${enumerer(avec, n)} sera créé avant.`
    : !avec.length ? () => "Aucun instantané n'est possible : pas de retour en arrière."
    : (n: number) => `Instantané avant pour ${enumerer(avec, n)} seulement ; aucun n'est possible pour le reste.`;
  for (let n = 6; n > 0; n--) { const q = `Mettre à jour ${enumerer(noms, n)} ? ${instantane(n)}`; if (q.length <= QUESTION_MAX) return q; }
  return `Mettre à jour ${noms.length} conteneur${noms.length > 1 ? "s" : ""} ? ${!sans.length ? "Un instantané de chaque hôte sera créé avant." : !avec.length ? "Aucun instantané n'est possible : pas de retour en arrière." : "Aucun instantané n'est possible pour une partie d'entre eux."}`;
}

export interface Resultat { faites: number; instantanes: string[]; refusees: string[] }
export async function mettreAJour(lots: readonly Lot[], o: { ha: Pick<HaGate, "call" | "states">; dormir: (ms: number) => Promise<void>; log: (l: string) => void }): Promise<Resultat> {
  const r: Resultat = { faites: 0, instantanes: [], refusees: [] };
  const etats = async (): Promise<Map<string, { state: string }>> => new Map((await o.ha.states()).map((x) => [x.entity_id, x]));
  const instantane = async (lot: Lot): Promise<boolean> => {
    try {
      const avant = lot.echecs ? chiffre((await etats()).get(lot.echecs)) : undefined;
      await o.ha.call("button", "press", [lot.bouton!], {});
      await o.dormir(PAUSE_MS);
      for (let reste = ATTENTE_MS; ; reste -= PAS_MS) {
        const e = await etats(), apres = lot.echecs ? chiffre(e.get(lot.echecs)) : undefined;
        if (avant !== undefined && apres !== undefined && apres > avant) return false;
        if (!lot.verrou || e.get(lot.verrou)?.state !== "on") return true;
        if (reste <= 0) return false;
        await o.dormir(PAS_MS);
      }
    } catch { return false; }
  };
  for (const lot of lots) {
    if (lot.bouton && !(await instantane(lot))) {
      o.log(`[homelab] instantané en échec : ${lot.conteneurs.length} mise(s) à jour abandonnée(s)`);
      r.refusees.push(...lot.conteneurs.map((c) => c.nom));
      continue;
    }
    if (lot.bouton) r.instantanes.push(lot.nom);
    for (const c of lot.conteneurs) {
      // La porte de Home Assistant n'attend que 8 s, et une installation dure davantage : seul un refus immédiat est un refus.
      const refus = o.ha.call("update", "install", [c.entite], {}).then(() => false, (e: unknown) => { o.log(`[homelab] mise à jour : ${e instanceof Error ? e.name : "erreur"}`); return true; });
      if (await Promise.race([refus, o.dormir(REFUS_VITE_MS).then(() => false)])) r.refusees.push(c.nom); else r.faites++;
    }
  }
  return r;
}
