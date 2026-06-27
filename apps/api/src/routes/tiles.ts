import { Hono } from "hono";
import type { Env, Variables } from "../types.js";

export const tiles = new Hono<{ Bindings: Env; Variables: Variables }>();

/**
 * Sert les tuiles `.pmtiles` depuis le bucket R2 `env.TILES` (P5.1).
 *
 * PUBLIC à dessein : une carte est lue par n'importe quel client (MapLibre + le
 * protocole `pmtiles://`) — pas de `requireJoueur`. Le format PMTiles est un
 * fichier UNIQUE lu par **plages d'octets** (l'index puis les tuiles voulues) :
 * le client envoie donc des requêtes `Range`. On les honore en passant la plage
 * à `R2Bucket.get(key, { range })`, ce qui évite de charger tout le fichier.
 *
 * - `GET /tiles/:key` sans `Range`     ⇒ 200, corps COMPLET, `Accept-Ranges: bytes` ;
 * - `GET /tiles/:key` avec `Range`     ⇒ 206, `Content-Range: bytes START-END/<size>`,
 *   `Content-Length` = longueur servie, `Accept-Ranges: bytes` ;
 * - objet absent (`get` ⇒ `null`)      ⇒ 404.
 *
 * Cas limites (documentés) :
 *  - Range MALFORMÉ (non `bytes=…`, ou `start > end`) ⇒ on l'IGNORE et on sert le
 *    corps complet en 200. RFC 7233 autorise explicitement un serveur à ignorer un
 *    en-tête `Range` qu'il ne peut/veut satisfaire — comportement tolérant et sûr.
 *  - Range dont l'offset DÉPASSE la taille de l'objet ⇒ R2 renvoie `null` (la plage
 *    n'est pas satisfiable) ⇒ on répond 404. On ne fait PAS de `head` séparé pour
 *    distinguer « clé absente » de « plage hors borne » : un seul accès R2, et un
 *    client conforme (pmtiles.js) ne demande jamais au-delà de la taille connue.
 *
 * ÉTAT : la route est livrée et testée contre un mock R2 (`tiles.test.ts`). Le bucket
 * R2 réel est VIDE tant que le pipeline d'upload (`scripts/tiles/README.md`, tâche P5.5)
 * n'a pas tourné — BLOQUÉ sur `CLOUDFLARE_API_TOKEN` (OPEN-QUESTIONS Q2).
 */
tiles.get("/:key", async (c) => {
  const key = c.req.param("key");

  const rangeHeader = c.req.header("Range");
  const range = rangeHeader ? parseRange(rangeHeader) : null;

  // `get` sans `onlyIf` renvoie toujours un `R2ObjectBody | null` (corps présent).
  const obj = range
    ? await c.env.TILES.get(key, { range })
    : await c.env.TILES.get(key);
  if (!obj) return c.json({ error: "Tuile introuvable" }, 404);

  const contentType = obj.httpMetadata?.contentType ?? "application/octet-stream";

  if (range) {
    const total = obj.size;
    // `obj.range` est la plage RÉELLEMENT servie par R2 (offset + length résolus,
    // y compris pour une demande ouverte `bytes=START-` ou un suffixe `bytes=-N`).
    // Le type statique `R2Range` est une union (dont `{ suffix }`), mais après un
    // `get` avec range R2 renvoie toujours la forme résolue `{ offset, length }`.
    const served = (obj.range ?? {}) as { offset?: number; length?: number };
    const start = served.offset ?? 0;
    const length = served.length ?? total - start;
    const end = start + length - 1;
    return c.newResponse(obj.body, 206, {
      "Content-Type": contentType,
      "Content-Length": String(length),
      "Content-Range": `bytes ${start}-${end}/${total}`,
      "Accept-Ranges": "bytes",
    });
  }

  return c.newResponse(obj.body, 200, {
    "Content-Type": contentType,
    "Content-Length": String(obj.size),
    "Accept-Ranges": "bytes",
  });
});

/**
 * Parse un en-tête `Range` HTTP en `R2Range` pour `R2Bucket.get`.
 * Formes acceptées : `bytes=START-END`, `bytes=START-` (jusqu'à la fin),
 * `bytes=-SUFFIX` (les SUFFIX derniers octets). Renvoie `null` si l'en-tête est
 * absent/malformé ou incohérent (`start > end`) ⇒ l'appelant sert le corps complet.
 */
function parseRange(header: string): R2Range | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m) return null;
  const startStr = m[1]!;
  const endStr = m[2]!;
  if (startStr === "" && endStr === "") return null;
  if (startStr === "") {
    const suffix = Number(endStr);
    return suffix > 0 ? { suffix } : null;
  }
  const offset = Number(startStr);
  if (endStr === "") return { offset };
  const end = Number(endStr);
  if (end < offset) return null;
  return { offset, length: end - offset + 1 };
}
