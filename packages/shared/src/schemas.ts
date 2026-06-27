/**
 * Schémas de validation (zod) des charges utiles de l'API.
 * Partagés front/back : le front valide avant d'envoyer, le Worker revalide à la réception.
 */
import { z } from "zod";
import { AXE_KEYS, NATURE_ACCES, ECLAIRAGE, RATING_MIN, RATING_MAX } from "./domain.js";
import { COMMUNES_GUADELOUPE } from "./communes.js";

export const coordSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const createTerrainSchema = z.object({
  nom: z.string().min(2).max(120),
  coord: coordSchema,
  commune: z.enum(COMMUNES_GUADELOUPE).optional(),
  natureAcces: z.enum(NATURE_ACCES).default("libre"),
  eclairage: z.enum(ECLAIRAGE).default("sans"),
  notes: z.string().max(2000).optional(),
});
export type CreateTerrain = z.infer<typeof createTerrainSchema>;

export const createSeanceSchema = z.object({
  terrainId: z.string(),
  // Début de la séance, ISO 8601 (UTC). Une séance est datée (CONTEXT.md › Séance).
  debut: z.string().datetime(),
  // Nombre idéal de joueurs (jauge indicative, jamais bloquante — CONTEXT.md › Jauge).
  joueurIdeal: z.number().int().min(2).max(40).optional(),
  description: z.string().max(1000).optional(),
});
export type CreateSeance = z.infer<typeof createSeanceSchema>;

const noteAxe = z.number().int().min(RATING_MIN).max(RATING_MAX);

export const createNoteSchema = z.object({
  seanceId: z.string(),
  // Le joueur noté. On ne peut pas se noter soi-même (vérifié côté Worker).
  cibleJoueurId: z.string(),
  axes: z.object(Object.fromEntries(AXE_KEYS.map((k) => [k, noteAxe])) as Record<
    (typeof AXE_KEYS)[number],
    typeof noteAxe
  >),
  fairPlay: noteAxe,
});
export type CreateNote = z.infer<typeof createNoteSchema>;

/**
 * Abonnement Web Push : forme standard d'une `PushSubscription` du navigateur
 * (`subscription.toJSON()` → `{ endpoint, keys: { p256dh, auth } }`). Le front
 * valide avant d'envoyer, le Worker revalide à la réception (POST /api/push/subscribe).
 */
export const createPushSubscriptionSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
});
export type CreatePushSubscription = z.infer<typeof createPushSubscriptionSchema>;

export const createAlerteSchema = z
  .object({
    libelle: z.string().max(80).optional(),
    centre: coordSchema.optional(),
    // Rayon exprimé soit en minutes de trajet (converti en km via vitesse moyenne), soit en km.
    rayonMinutes: z.number().int().min(1).max(180).optional(),
    rayonKm: z.number().min(0.5).max(200).optional(),
    communes: z.array(z.enum(COMMUNES_GUADELOUPE)).optional(),
  })
  .refine(
    (a) => (a.centre && (a.rayonMinutes || a.rayonKm)) || (a.communes && a.communes.length > 0),
    { message: "Une alerte doit définir un rayon autour d'un point, et/ou des communes." },
  );
export type CreateAlerte = z.infer<typeof createAlerteSchema>;
