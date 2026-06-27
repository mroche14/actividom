import { describe, it, expect } from "vitest";
import { Hono } from "hono";
import { tiles } from "./tiles.js";
import type { Env, Variables } from "../types.js";

/**
 * Test d'intégration de la route de SERVICE des tuiles (P5.1) :
 * `GET /tiles/:key` lit l'objet depuis le binding R2 `env.TILES`.
 *
 * POURQUOI (pour la prochaine itération, sans mon contexte) :
 * Sous Vitest il n'y a PAS de runtime Workers → pas de vrai bucket R2. On injecte
 * donc un **faux binding R2** via le 3ᵉ argument de `app.request(path, init, env)`
 * (même patron que `push.test.ts` pour `VAPID_PUBLIC_KEY`, sauf qu'ici l'env porte
 * `TILES`). Le faux R2 simule un `R2ObjectBody` : `get(key, opts?)` renvoie un objet
 * avec `body` (ReadableStream), `size` (taille TOTALE de l'objet) et, pour une requête
 * `range`, `range = { offset, length }` + un corps tronqué ; il renvoie `null` pour une
 * clé inconnue (⇒ 404). C'est exactement ce que la route lit en prod.
 *
 * Couverture (= « Fait quand » de P5.1, au niveau vérifiable : la route sert depuis R2) :
 *   - GET sans `Range`        ⇒ 200 + octets COMPLETS + `Accept-Ranges: bytes` ;
 *   - GET `Range: bytes=0-3`  ⇒ 206 + `Content-Range: bytes 0-3/<size>` + sous-ensemble ;
 *   - clé inconnue            ⇒ 404.
 *
 * NOTE D'HONNÊTETÉ : ce test prouve la route CONTRE UN MOCK R2. Le vrai bucket R2 est
 * VIDE tant que le pipeline d'upload (P5.5, `scripts/tiles/README.md`) n'a pas tourné —
 * celui-ci est BLOQUÉ sur `CLOUDFLARE_API_TOKEN` (cf. OPEN-QUESTIONS Q2). La route est
 * prête à servir `guadeloupe.pmtiles` dès que l'objet existera dans R2.
 */

/** Octets témoins : 0..15, pour que `bytes=0-3` renvoie sans ambiguïté `[0,1,2,3]`. */
const CONTENU = Uint8Array.from({ length: 16 }, (_, i) => i);
const CLE = "guadeloupe.pmtiles";

/** Construit un ReadableStream à partir d'octets (comme le `body` d'un R2ObjectBody). */
function streamDe(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

/**
 * Faux binding R2 minimal : `get(key, opts?)` simule `R2Bucket.get`.
 * Renvoie un `R2ObjectBody`-like pour une clé connue de `objets`, `null` sinon.
 * Pour une requête `range`, sert le sous-ensemble d'octets et expose
 * `range = { offset, length }` + `size` = taille TOTALE (sémantique R2 réelle).
 */
function fakeR2(objets: Record<string, Uint8Array>) {
  return {
    async get(
      key: string,
      opts?: { range?: { offset?: number; length?: number; suffix?: number } },
    ) {
      const full = objets[key];
      if (!full) return null;
      const size = full.byteLength;
      if (opts?.range) {
        const r = opts.range;
        let offset = r.offset ?? 0;
        let length = r.length ?? size - offset;
        if (r.suffix != null) {
          offset = size - r.suffix;
          length = r.suffix;
        }
        const slice = full.subarray(offset, offset + length);
        return {
          size,
          range: { offset, length },
          body: streamDe(slice),
          async arrayBuffer() {
            return slice.slice().buffer;
          },
        };
      }
      return {
        size,
        range: undefined,
        body: streamDe(full),
        async arrayBuffer() {
          return full.slice().buffer;
        },
      };
    },
  };
}

/** Monte un mini-app Hono avec la route `tiles` montée sur `/tiles` (comme index.ts). */
function appAvec(env: Pick<Env, "TILES">) {
  const app = new Hono<{ Bindings: Env; Variables: Variables }>();
  app.route("/tiles", tiles);
  // L'env (donc le binding R2) est injecté par requête via le 3ᵉ arg d'app.request.
  return { app, env };
}

describe("route tiles (service des tuiles pmtiles depuis R2)", () => {
  it("GET sans Range ⇒ 200 + octets complets + Accept-Ranges", async () => {
    const { app, env } = appAvec({ TILES: fakeR2({ [CLE]: CONTENU }) } as unknown as Env);

    const res = await app.request(`/tiles/${CLE}`, {}, env as unknown as Env);

    expect(res.status).toBe(200);
    expect(res.headers.get("Accept-Ranges")).toBe("bytes");
    const recu = new Uint8Array(await res.arrayBuffer());
    expect(Array.from(recu)).toEqual(Array.from(CONTENU));
  });

  it("GET Range: bytes=0-3 ⇒ 206 + Content-Range + sous-ensemble d'octets", async () => {
    const { app, env } = appAvec({ TILES: fakeR2({ [CLE]: CONTENU }) } as unknown as Env);

    const res = await app.request(
      `/tiles/${CLE}`,
      { headers: { Range: "bytes=0-3" } },
      env as unknown as Env,
    );

    expect(res.status).toBe(206);
    expect(res.headers.get("Content-Range")).toBe(`bytes 0-3/${CONTENU.byteLength}`);
    expect(res.headers.get("Content-Length")).toBe("4");
    expect(res.headers.get("Accept-Ranges")).toBe("bytes");
    const recu = new Uint8Array(await res.arrayBuffer());
    expect(Array.from(recu)).toEqual([0, 1, 2, 3]);
  });

  it("clé inconnue ⇒ 404", async () => {
    const { app, env } = appAvec({ TILES: fakeR2({ [CLE]: CONTENU }) } as unknown as Env);

    const res = await app.request("/tiles/inexistante.pmtiles", {}, env as unknown as Env);

    expect(res.status).toBe(404);
  });
});
