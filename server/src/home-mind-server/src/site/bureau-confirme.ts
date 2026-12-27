/**
 * Les jetons de confirmation du PC (fenêtre « Maison ») : une action lourde, une ambiance qui peut tout lancer ou
 * l'armement de l'alarme ne partent pas au premier appel. Le site répond 409 avec la question à poser et un jeton ;
 * le second appel, identique, porte ce jeton.
 *
 * Un jeton est opaque (24 octets tirés au hasard), vit 60 secondes, ne sert qu'une fois, et n'est bon que pour
 * l'appareil qui l'a reçu et pour l'action exacte qui l'a fait naître. Un jeton présenté à tort (autre appareil,
 * autre action, périmé) est brûlé. En mémoire seulement ; huit en attente par appareil, 400 en tout.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";

export const CONFIRME_MS = 60_000;
export const JETON = /^[A-Za-z0-9_-]{32}$/;
const PAR_APPAREIL = 8;
const EN_TOUT = 400;

interface Attente { appareil: string; action: string; fin: number; ne: number }

export class Confirmations {
  private readonly attentes = new Map<string, Attente>();
  constructor(private readonly now: () => number) {}

  get taille(): number { return this.attentes.size; }

  /** Un jeton neuf pour cette action de cet appareil. */
  demander(appareil: string, action: string): string {
    const t = this.now();
    for (const [j, a] of this.attentes) if (t >= a.fin || t < a.ne) this.attentes.delete(j);
    const siens = [...this.attentes].filter(([, a]) => a.appareil === appareil);
    for (const [j] of siens.slice(0, Math.max(0, siens.length - (PAR_APPAREIL - 1)))) this.attentes.delete(j);
    while (this.attentes.size >= EN_TOUT) this.attentes.delete(this.attentes.keys().next().value as string);
    const jeton = randomBytes(24).toString("base64url");
    this.attentes.set(jeton, { appareil, action, fin: t + CONFIRME_MS, ne: t });
    return jeton;
  }

  /** Vrai une seule fois : ce jeton est celui de cet appareil pour cette action, et il vit encore. */
  consommer(appareil: string, action: string, jeton: unknown): boolean {
    if (typeof jeton !== "string" || !JETON.test(jeton)) return false;
    const a = this.attentes.get(jeton);
    if (!a) return false;
    this.attentes.delete(jeton);
    const t = this.now();
    const pareil = (x: string, y: string): boolean => { const bx = Buffer.from(x), by = Buffer.from(y); return bx.length === by.length && timingSafeEqual(bx, by); };
    return t < a.fin && t >= a.ne && pareil(a.appareil, appareil) && pareil(a.action, action);
  }
}
