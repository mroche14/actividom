import { Hono } from "hono";
import { cors } from "hono/cors";
import { createAuth } from "./auth.js";
import { getDb } from "./db/index.js";
import { creerWebPushSender } from "./lib/webpush.js";
import { terrains } from "./routes/terrains.js";
import { seances } from "./routes/seances.js";
import { notes } from "./routes/notes.js";
import { joueurs } from "./routes/joueurs.js";
import { alertes } from "./routes/alertes.js";
import { push } from "./routes/push.js";
import { tiles } from "./routes/tiles.js";
import type { Env, Variables } from "./types.js";

const app = new Hono<{ Bindings: Env; Variables: Variables }>();

app.use("*", async (c, next) => {
  return cors({
    origin: c.env.APP_URL,
    credentials: true,
    // Tuiles pmtiles lues PAR PLAGES D'OCTETS depuis le front (autre origine que le
    // Worker en prod, cf. P9.4) : sans `exposeHeaders`, le navigateur RÉCEPTIONNE
    // bien le corps 206 mais MASQUE ces en-têtes au JS (pmtiles.js en a besoin pour
    // connaître l'octet de fin / la taille totale). On les expose donc explicitement.
    // `set-auth-token` : le plugin Bearer y renvoie le jeton de session à la
    // connexion/inscription ; sans l'exposer, le JS du front (autre origine en
    // prod) ne pourrait pas le lire.
    exposeHeaders: ["Content-Range", "Content-Length", "Accept-Ranges", "set-auth-token"],
  })(c, next);
});

// Pose, dans le contexte, les frontières partagées par les routes :
//  - l'instance Better Auth (réutilisée par /api/auth/* et requireJoueur) ;
//  - le handle Drizzle (getDb(env), D1).
// Source unique côté prod ; côté test, on injecte des stubs/équivalents avant
// que les handlers ne les lisent (cf. middleware.test.ts, routes/terrains.test.ts).
app.use("*", async (c, next) => {
  c.set("auth", createAuth(c.env));
  c.set("db", getDb(c.env));
  c.set("pushSender", creerWebPushSender(c.env));
  await next();
});

app.get("/health", (c) => c.json({ ok: true, service: "swe-api" }));

// Better Auth gère toutes les routes /api/auth/* (login social, callback, session).
app.on(["GET", "POST"], "/api/auth/*", (c) =>
  (c.get("auth") ?? createAuth(c.env)).handler(c.req.raw),
);

app.route("/api/terrains", terrains);
app.route("/api/seances", seances);
app.route("/api/notes", notes);
app.route("/api/joueurs", joueurs);
app.route("/api/alertes", alertes);
app.route("/api/push", push);
// Service des tuiles carto depuis R2 (PUBLIC, support Range). Pas de préfixe /api :
// c'est une URL d'asset lue par MapLibre/pmtiles, pas un endpoint de l'API métier.
app.route("/tiles", tiles);

export default app;
