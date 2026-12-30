/**
 * La mise à jour de conteneurs, avec un instantané de leur hôte d'abord quand Home Assistant sait le faire (le bouton
 * « instantané » de Proxmox, sur la VM ou le conteneur LXC qui porte Docker).
 *
 * Un instantané possible qui échoue : aucun conteneur de cet hôte n'est mis à jour. Le bouton ne fait que lancer la tâche :
 *  - l'intégration compte les instantanés de la machine : il en faut un de plus avant ATTENTE_MS, sinon c'est un échec ;
 *  - elle ne les compte pas : « demandé », jamais « créé », sauf si la machine a été vue verrouillée puis libérée ; la
 *    question et la réponse le disent.
 * Une tâche en échec de plus sur le serveur vaut toujours un échec. Les installations sont ensuite lancées, sans en attendre la fin : `faites` compte celles que Home Assistant a acceptées ou n'a pas encore refusées.
 */
import type { HaGate } from "../router.js";
import { empreinteId, type EntiteHa } from "../mur/machines-modele.js";
import { chiffre, cite, trouver } from "./commandes.js";
import type { Lu } from "./lecture.js";
import { appareilsPve } from "./proxmox.js";

export const MAJ_MAX = 60, PAUSE_MS = 15_000, PAS_MS = 5000, ATTENTE_MS = 120_000, QUESTION_MAX = 200, REFUS_VITE_MS = 1500;
export interface Lot { hote: string | null; nom: string; bouton?: string; compte?: string; verrou?: string; echecs?: string; conteneurs: { id: string; nom: string; entite: string }[] }

/** Un bouton qui crée un instantané, jamais un qui en supprime ou en restaure un. */
const AUTRE_GESTE = /delete|remove|supprim|efface|prune|rollback|roll_back|restor|restaur|revert|annul|retablir/;
/** Ce qui sera fait, par hôte, et ce qui ne s'installe pas maintenant ; undefined si rien ne peut l'être, ou si un identifiant est inconnu. */
export function preparer(l: Lu, ids: readonly string[]): { lots: Lot[]; ecartes: string[] } | undefined {
  const lots = new Map<string, Lot>(), pve = appareilsPve(l.s), ecartes: string[] = [];
  for (const id of ids) {
    const c = l.docker.conteneurs.find((x) => x.id === id), maj = l.docker.majs.get(id);
    if (!c) return undefined;
    if (!maj || l.interdites.has(maj.entite) || !l.reach.mayCall("update.install", [maj.entite])) { ecartes.push(c.nom); continue; }
    let lot = lots.get(c.hote ?? "");
    if (!lot) {
      const hote = c.hote ? l.elementDe(c.hote) : undefined;
      lot = { hote: c.hote, nom: hote ? cite(hote.origine?.nom ?? hote.nom) : "", conteneurs: [] };
      const siennes: EntiteHa[] = hote ? [...pve].filter(([a]) => l.elementDe(empreinteId("h", `ha:${a}`)) === hote).flatMap(([, x]) => x) : [];
      const bouton = trouver(siennes.filter((e) => e.id.startsWith("button.") && !AUTRE_GESTE.test(`${e.id} ${e.cle ?? ""}`)), ["snapshot_create", "create_snapshot", "snapshot"], /^button\..*_(create_snapshot|snapshot|creer_un_instantane|instantane)(_\d+)?$/);
      const st = bouton && l.s.etat(bouton.id);
      if (bouton && st && st.state !== "unavailable" && !l.interdites.has(bouton.id) && l.reach.mayRead(bouton.id) && l.reach.mayCall("button.press", [bouton.id])) {
        lot.bouton = bouton.id;
        const compte = trouver(siennes.filter((e) => e.id.startsWith("sensor.")), ["snapshots", "snapshot_count"], /^sensor\..*_(snapshots|snapshot_count|instantanes|nombre_d_instantanes)(_\d+)?$/);
        if (compte && chiffre(l.s.etat(compte.id)) !== undefined) lot.compte = compte.id;
        const verrou = trouver(siennes.filter((e) => e.id.startsWith("binary_sensor.")), ["locked", "is_locked"], /^binary_sensor\..*_(locked|verrouille|verrouillee)(_\d+)?$/);
        const noeud = hote!.hote, echecs = noeud ? trouver([...pve].filter(([a]) => l.elementDe(empreinteId("h", `ha:${a}`))?.id === noeud).flatMap(([, x]) => x), ["failed_tasks"], /^sensor\..*_(failed_tasks|taches_echouees)(_\d+)?$/) : undefined;
        if (verrou) lot.verrou = verrou.id;
        if (echecs) lot.echecs = echecs.id;
      }
      lots.set(c.hote ?? "", lot);
    }
    lot.conteneurs.push({ id, nom: c.nom, entite: maj.entite });
  }
  return lots.size ? { lots: [...lots.values()], ecartes } : undefined;
}

const enumerer = (l: string[], n: number): string => (l.length <= n ? l : [...l.slice(0, n), `${l.length - n} autre${l.length - n > 1 ? "s" : ""}`]).join(", ").replace(/, ([^,]*)$/, " et $1");
/** Exactement ce qui sera fait, en 200 caractères au plus (la fenêtre du PC n'en montre pas davantage). */
export function questionMaj(lots: readonly Lot[]): string {
  const noms = lots.flatMap((x) => x.conteneurs.map((c) => `« ${cite(c.nom)} »`)), avec = lots.filter((x) => x.bouton).map((x) => `« ${x.nom} »`), sans = lots.filter((x) => !x.bouton), sur = lots.every((x) => !x.bouton || x.compte);
  const instantane = !sans.length ? (n: number) => `Un instantané de ${enumerer(avec, n)} ${sur ? "sera créé avant." : "sera demandé avant, sans vérification possible."}`
    : !avec.length ? () => "Aucun instantané n'est possible : pas de retour en arrière."
    : (n: number) => `Instantané ${sur ? "" : "demandé, non vérifié, "}avant pour ${enumerer(avec, n)} seulement ; aucun n'est possible pour le reste.`;
  for (let n = 6; n > 0; n--) { const q = `Mettre à jour ${enumerer(noms, n)} ? ${instantane(n)}`; if (q.length <= QUESTION_MAX) return q; }
  return `Mettre à jour ${noms.length} conteneur${noms.length > 1 ? "s" : ""} ? ${!sans.length ? `Un instantané de chaque hôte sera ${sur ? "créé avant." : "demandé avant, sans vérification possible."}` : !avec.length ? "Aucun instantané n'est possible : pas de retour en arrière." : "Aucun instantané n'est possible pour une partie d'entre eux."}`;
}

/** `instantanes` : créés, preuve à l'appui ; `nonVerifies` : demandés, sans que Home Assistant dise s'ils ont réussi. */
export interface Resultat { faites: number; instantanes: string[]; nonVerifies: string[]; refusees: string[] }
export async function mettreAJour(lots: readonly Lot[], o: { ha: Pick<HaGate, "call" | "states">; dormir: (ms: number) => Promise<void>; log: (l: string) => void }): Promise<Resultat> {
  const r: Resultat = { faites: 0, instantanes: [], nonVerifies: [], refusees: [] };
  const etats = async (): Promise<Map<string, { state: string }>> => new Map((await o.ha.states()).map((x) => [x.entity_id, x]));
  const instantane = async (lot: Lot): Promise<"cree" | "demande" | "echec"> => {
    const suivis = [lot.compte, lot.verrou, lot.echecs].filter((x): x is string => !!x);
    try {
      const e0 = await etats(), avant = lot.echecs ? chiffre(e0.get(lot.echecs)) : undefined, combien = lot.compte ? chiffre(e0.get(lot.compte)) : undefined;
      let verrouille = false;
      await o.ha.call("button", "press", [lot.bouton!], {});
      await o.dormir(PAUSE_MS);
      for (let reste = ATTENTE_MS; ; reste -= PAS_MS) {
        // Home Assistant ne relit Proxmox que toutes les minutes : une relecture lui est demandée, sans en dépendre.
        if (suivis.length) await o.ha.call("homeassistant", "update_entity", suivis, {}).catch(() => undefined);
        const e = await etats(), apres = lot.echecs ? chiffre(e.get(lot.echecs)) : undefined;
        if (avant !== undefined && apres !== undefined && apres > avant) return "echec";
        const pris = !!lot.verrou && e.get(lot.verrou)?.state === "on", n = lot.compte ? chiffre(e.get(lot.compte)) : undefined;
        verrouille ||= pris;
        if (!pris && (lot.compte ? combien !== undefined && n !== undefined && n > combien : true)) return lot.compte || verrouille ? "cree" : "demande";
        if (reste <= 0) return "echec";
        await o.dormir(PAS_MS);
      }
    } catch { return "echec"; }
  };
  for (const lot of lots) {
    const fait = lot.bouton ? await instantane(lot) : undefined;
    if (fait === "echec") {
      o.log(`[homelab] instantané en échec : ${lot.conteneurs.length} mise(s) à jour abandonnée(s)`);
      r.refusees.push(...lot.conteneurs.map((c) => c.nom));
      continue;
    }
    if (fait) (fait === "cree" ? r.instantanes : r.nonVerifies).push(lot.nom);
    for (const c of lot.conteneurs) {
      // La porte de Home Assistant n'attend que 8 s, et une installation dure davantage : seul un refus immédiat est un refus.
      const refus = o.ha.call("update", "install", [c.entite], {}).then(() => false, (e: unknown) => { o.log(`[homelab] mise à jour : ${e instanceof Error ? e.name : "erreur"}`); return true; });
      if (await Promise.race([refus, o.dormir(REFUS_VITE_MS).then(() => false)])) r.refusees.push(c.nom); else r.faites++;
    }
  }
  return r;
}
