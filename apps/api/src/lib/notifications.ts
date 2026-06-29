/**
 * Matching des Alertes et notifications Web Push à la création de séance (P4.4).
 *
 * Une Alerte est l'abonnement géographique d'un joueur (rayon en km autour d'un
 * centre, ET/OU une liste de communes — cf. CONTEXT.md › Alerte). À la création
 * d'une séance, on cherche les alertes COUVRANT son terrain et on pousse une
 * notification à chaque abonné concerné. Le calcul est pur (haversine + commune),
 * donc isolable et testable sans réseau ; l'ENVOI réel est une frontière externe
 * qu'on injecte (`PushSender`) pour pouvoir la mocker en test.
 */
import { inArray } from "drizzle-orm";
import { haversineKm } from "@actividom/shared";
import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import { schema } from "../db/index.js";

/**
 * Type de `db` aligné sur le seam d'injection (`Variables.db`) et la convention
 * de `lib/carte.ts`/`lib/profil.ts` : générique sur le « kind »/résultat, seul le
 * `schema` est contraint. Accepte le Drizzle/D1 de prod ET le libsql in-memory
 * des tests.
 */
type DbSqlite = BaseSQLiteDatabase<any, any, typeof schema>;

/**
 * Frontière d'envoi Web Push : prend une subscription (endpoint + clés) et un
 * payload (chaîne JSON) et l'envoie. Injecté dans le contexte Hono (`pushSender`)
 * pour être mocké en test, comme `auth`/`db`. L'implémentation réelle est fournie
 * par la factory `creerWebPushSender(env)` (lib/webpush.ts) : VAPID ES256 +
 * chiffrement RFC 8291 `aes128gcm`, vérifiés par vecteur de test (webpush.test.ts).
 */
export type PushSender = (
  sub: { endpoint: string; p256dh: string; auth: string },
  payload: string,
) => Promise<void>;

/** Sous-ensemble d'une `alerte` lu par le matching (cf. db/schema.ts › alerte). */
export interface AlerteZone {
  joueurId: string;
  centreLat: number | null;
  centreLng: number | null;
  rayonKm: number | null;
  communes: string | null; // JSON array de communes, ou null
}

/** Sous-ensemble d'un `terrain` (coordonnées + commune) ciblé par le matching. */
export interface TerrainCible {
  id: string;
  nom: string;
  lat: number;
  lng: number;
  commune: string | null;
}

/** Sous-ensemble d'une `seance` nécessaire à la notification (cf. `row` du POST). */
export interface SeanceNotifiee {
  id: string;
  organisateurJoueurId: string;
}

/**
 * Vrai si l'`alerte` couvre le `terrain`, par rayon OU par commune (le « et/ou »
 * du backlog = OR) :
 *  - rayon  : `centreLat`/`centreLng`/`rayonKm` renseignés ET le terrain est dans
 *             le rayon (distance haversine ≤ rayonKm) ;
 *  - commune : la commune du terrain figure dans la liste JSON `communes`.
 * Une alerte « rayon seul » (communes null) ou « commune seule » (centre/rayon
 * null) reste valide : l'autre branche est simplement fausse.
 */
export function alerteCouvre(alerte: AlerteZone, terrain: TerrainCible): boolean {
  const matchRayon =
    alerte.centreLat != null &&
    alerte.centreLng != null &&
    alerte.rayonKm != null &&
    haversineKm(
      { lat: alerte.centreLat, lng: alerte.centreLng },
      { lat: terrain.lat, lng: terrain.lng },
    ) <= alerte.rayonKm;

  const communes = JSON.parse(alerte.communes ?? "[]") as string[];
  const matchCommune =
    terrain.commune != null && communes.includes(terrain.commune);

  return matchRayon || matchCommune;
}

/**
 * Notifie les abonnés dont une Alerte couvre `terrain`, pour la séance `seance`.
 *
 *  1. Charge toutes les alertes, garde celles qui couvrent le terrain
 *     (`alerteCouvre`) en EXCLUANT l'organisateur (`alerte.joueurId ===
 *     seance.organisateurJoueurId` ⇒ on ne se notifie pas sa propre séance).
 *  2. Récupère les `pushSubscription` des joueurs concernés (un joueur peut avoir
 *     plusieurs appareils ⇒ plusieurs subscriptions, toutes notifiées).
 *  3. Appelle `sender(sub, payload)` pour chacune, en BEST-EFFORT : chaque envoi
 *     est encapsulé dans un try/catch pour qu'un échec n'interrompe ni les autres
 *     envois ni la création de séance.
 *
 * Retourne le nombre d'envois réussis.
 */
export async function notifierNouvelleSeance(
  db: DbSqlite,
  seance: SeanceNotifiee,
  terrain: TerrainCible,
  sender: PushSender,
): Promise<number> {
  const alertes = await db.select().from(schema.alerte);
  const joueurIds = [
    ...new Set(
      alertes
        .filter(
          (a) =>
            a.joueurId !== seance.organisateurJoueurId && alerteCouvre(a, terrain),
        )
        .map((a) => a.joueurId),
    ),
  ];
  if (joueurIds.length === 0) return 0;

  const subs = await db
    .select()
    .from(schema.pushSubscription)
    .where(inArray(schema.pushSubscription.joueurId, joueurIds));

  const payload = JSON.stringify({
    title: "Nouvelle séance près de toi",
    body: terrain.nom,
    seanceId: seance.id,
    terrainId: terrain.id,
  });

  let envois = 0;
  for (const sub of subs) {
    try {
      await sender(
        { endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth },
        payload,
      );
      envois++;
    } catch {
      // Best-effort : un échec d'envoi n'interrompt pas les autres.
    }
  }
  return envois;
}

// L'implémentation RÉELLE du sender vit dans lib/webpush.ts (`creerWebPushSender`,
// factory capturant `env` pour la clé privée VAPID). P4.6 a remplacé l'ossature
// « tickle » de P4.4 par un envoi conforme (VAPID ES256 + chiffrement RFC 8291),
// prouvé par le vecteur de test officiel (webpush.test.ts).
