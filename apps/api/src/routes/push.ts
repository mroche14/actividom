import { Hono } from "hono";
import type { Env, Variables } from "../types.js";

export const push = new Hono<{ Bindings: Env; Variables: Variables }>();

// PUBLIC à dessein : la clé publique VAPID est l'`applicationServerKey` que le
// front passe à `pushManager.subscribe`. Elle n'est pas un secret (≠ la clé
// privée, gardée en secret Worker) — pas de `requireJoueur` ici.
push.get("/public-key", (c) => c.json({ publicKey: c.env.VAPID_PUBLIC_KEY }));
