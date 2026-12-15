/**
 * La dictée en direct, porte des applications (demande 13 ; module `stt/direct.ts`). Même droit que `/igor/stt` :
 * un rôle qui parle (`talk`) et un appareil dont quelqu'un répond. Réponses à mots fermés :
 *
 * - `POST /igor/stt/direct` `{v: 1, format: "pcm_s16le", hz: 16000}` → `{id}` ; 503 `non_reglee` (pas de temps
 *   réel : l'appareil envoie l'enregistrement entier à `/igor/stt`), 429 `limite`, 502 `indisponible`.
 * - `POST /igor/stt/direct/<id>/<n>` (PCM brut, 64 Ko au plus, `n` = 0, 1, 2…) → `{texte, sur}` ; 400 `ordre` |
 *   `invalide`, 404 `introuvable`, 413 `trop`, 502 `indisponible`.
 * - `POST /igor/stt/direct/<id>/fin` → `{texte}` ; `DELETE /igor/stt/direct/<id>` → `{ok: true}`.
 *
 * Le journal ne dit qu'un refus ; jamais le texte ni l'audio.
 */
import type { Request, Response, Router } from "express";
import { z } from "zod";
import { whisperAdresse } from "../stt/whisper-locale.js";
import { DicteesDirectes, ErreurDirecte, MORCEAU_MAX, type CodeDirect } from "../stt/direct.js";
import type { Device } from "./devices.js";
import type { Role } from "./roles.js";

type Signed = Request & { device?: Device; role?: Role };

export interface OptionsSttDirect {
  direct?: DicteesDirectes;
  bodyOf: (req: Request) => Record<string, unknown> | undefined;
  bytesOf: (req: Request) => Buffer;
}

/** Le corps d'un morceau, lu avant la limite de `/igor/stt` (8 Mo) : un peu plus qu'un morceau, 413 au-delà. */
export const STT_DIRECT_MAX_BODY = MORCEAU_MAX + 1024;

const ouverture = z.object({ v: z.literal(1), format: z.literal("pcm_s16le"), hz: z.literal(16000) }).strict();
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const STATUT: Record<CodeDirect, number> = { introuvable: 404, ordre: 400, invalide: 400, trop: 413, limite: 429, indisponible: 502 };

export function appSttDirectRoutes(router: Router, o: OptionsSttDirect): void {
  const permis = (req: Signed, res: Response): boolean => {
    if (!req.role!.talk || !req.device!.owner) {
      res.status(403).json({ error: "not allowed" });
      return false;
    }
    // Le Whisper de la maison réglé : pas de dictée en direct chez Mistral, l'application envoie l'enregistrement entier.
    if (!o.direct || whisperAdresse()) {
      res.status(503).json({ error: "non_reglee" });
      return false;
    }
    return true;
  };
  const echec = (res: Response, e: unknown) => {
    const code: CodeDirect = e instanceof ErreurDirecte ? e.code : "indisponible";
    res.status(STATUT[code]).json({ error: code });
  };

  router.post("/igor/stt/direct", async (req: Signed, res: Response) => {
    if (!permis(req, res)) return;
    if (!ouverture.safeParse(o.bodyOf(req)).success) {
      res.status(400).json({ error: "invalide" });
      return;
    }
    try {
      res.json(await o.direct!.ouvre(req.device!.id));
    } catch (e) {
      echec(res, e);
    }
  });

  router.post("/igor/stt/direct/:id/fin", async (req: Signed, res: Response) => {
    if (!permis(req, res)) return;
    const id = String(req.params.id);
    if (!ID.test(id)) { res.status(404).json({ error: "introuvable" }); return; }
    try {
      res.json(await o.direct!.fin(req.device!.id, id));
    } catch (e) {
      echec(res, e);
    }
  });

  router.post("/igor/stt/direct/:id/:n", async (req: Signed, res: Response) => {
    if (!permis(req, res)) return;
    const id = String(req.params.id);
    const n = String(req.params.n);
    if (!ID.test(id)) { res.status(404).json({ error: "introuvable" }); return; }
    if (!/^\d{1,6}$/.test(n)) { res.status(400).json({ error: "invalide" }); return; }
    try {
      res.json(await o.direct!.morceau(req.device!.id, id, Number(n), o.bytesOf(req)));
    } catch (e) {
      echec(res, e);
    }
  });

  router.delete("/igor/stt/direct/:id", (req: Signed, res: Response) => {
    if (!permis(req, res)) return;
    const id = String(req.params.id);
    if (ID.test(id)) o.direct!.annule(req.device!.id, id);
    res.json({ ok: true });
  });
}
