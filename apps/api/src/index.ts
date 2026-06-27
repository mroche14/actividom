import { Hono } from "hono";
import { cors } from "hono/cors";
import { createAuth } from "./auth.js";
import { terrains } from "./routes/terrains.js";
import { seances } from "./routes/seances.js";
import { notes } from "./routes/notes.js";
import { alertes } from "./routes/alertes.js";
import type { Env, Variables } from "./types.js";

const app = new Hono<{ Bindings: Env; Variables: Variables }>();

app.use("*", async (c, next) => {
  return cors({
    origin: c.env.APP_URL,
    credentials: true,
  })(c, next);
});

app.get("/health", (c) => c.json({ ok: true, service: "swe-api" }));

// Better Auth gère toutes les routes /api/auth/* (login social, callback, session).
app.on(["GET", "POST"], "/api/auth/*", (c) => createAuth(c.env).handler(c.req.raw));

app.route("/api/terrains", terrains);
app.route("/api/seances", seances);
app.route("/api/notes", notes);
app.route("/api/alertes", alertes);

export default app;
