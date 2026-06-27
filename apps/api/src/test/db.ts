/**
 * Helper de test : base SQLite **in-memory réelle**, fidèle au schéma de prod.
 *
 * POURQUOI (convention pour les futurs tests DB de l'API, P2.x) :
 * On veut tester la logique qui touche la base SANS dépendre d'une vraie D1
 * Cloudflare ni d'un service payant. On construit une base SQLite **en mémoire**
 * via `@libsql/client` (driver SQLite **asynchrone**, comme D1 ; binaires napi
 * prébuilts → s'installe sans script de build natif, donc OK ici ET en CI
 * GitHub Actions). On applique ensuite le **DDL réel** des fichiers
 * `migrations/*.sql` (exactement ceux qui partent en prod), puis on instancie
 * Drizzle par-dessus avec le `schema` métier+auth : les requêtes exercées sont
 * identiques à la prod (même ORM, même schéma), seul le moteur d'exécution
 * change.
 *
 * Comme D1, libsql est asynchrone : le même code applicatif (`await db…`) marche
 * en test et en prod, sans branche conditionnelle.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { schema } from "../db/index.js";

// Dossier `apps/api/migrations/` résolu relativement à CE fichier
// (cwd-agnostique). On passe par `fileURLToPath(import.meta.url)` → chaîne :
// `import.meta.url` est défini sous Vitest, et rester sur des chemins-chaînes
// évite le conflit entre le `URL` global (workers-types) et le `URL` de Node.
const dossierMigrations = join(dirname(fileURLToPath(import.meta.url)), "../../migrations");

/**
 * Crée une base in-memory neuve avec toutes les migrations appliquées dans
 * l'ordre (préfixes `0000`, `0001`, … → tri lexicographique = ordre d'exécution).
 * Chaque appel est isolé (nouvelle base), donc les tests ne se polluent pas.
 */
export async function creerDbDeTest() {
  const client = createClient({ url: ":memory:" });
  const fichiers = readdirSync(dossierMigrations)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const fichier of fichiers) {
    const sql = readFileSync(join(dossierMigrations, fichier), "utf8");
    // `executeMultiple` exécute tout le fichier ; les lignes `--> statement-breakpoint`
    // de drizzle-kit commencent par `--` → ce sont des commentaires SQL, ignorés.
    await client.executeMultiple(sql);
  }
  return drizzle(client, { schema });
}
