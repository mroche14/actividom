/**
 * Envoi Web Push RÉEL, conforme et Workers-compatible (P4.6).
 *
 * Ce module remplace l'ossature « tickle » de P4.4 par un envoi complet :
 *  - CHIFFREMENT du payload selon la RFC 8291 (Message Encryption for Web Push)
 *    au format `aes128gcm` de la RFC 8188 : ECDH P-256 (clé éphémère du serveur ×
 *    `p256dh` de l'abonné) → HKDF-SHA256 mélangeant le secret ECDH et l'`auth`
 *    secret → clé de contenu (CEK, 16 o) + nonce (12 o) → AES-128-GCM, précédé
 *    d'un en-tête `aes128gcm` (salt 16 o + rs 4 o + idlen 1 o + clé publique
 *    éphémère 65 o) ;
 *  - SIGNATURE VAPID (JWT ES256, RFC 8292) avec la clé privée P-256 de l'env,
 *    posée dans l'en-tête `Authorization: vapid t=<jwt>, k=<clé publique>`.
 *
 * Contrainte FORTE : tout passe par Web Crypto (`crypto.subtle`) + `fetch`. AUCUN
 * import Node (`web-push`, `node:crypto`) — le Worker n'a que la Web Platform.
 *
 * Testabilité : `chiffrerAes128gcm` accepte la clé éphémère + le salt en
 * paramètres (au lieu de les tirer au hasard), ce qui permet de REPRODUIRE le
 * vecteur de test officiel de la RFC 8291 §5 et de prouver la conformité octet à
 * octet (cf. webpush.test.ts). En production, `creerWebPushSender` génère ces deux
 * valeurs aléatoirement, comme l'exige la RFC.
 */
import type { Env } from "../types.js";
import type { PushSender } from "./notifications.js";

const TE = new TextEncoder();

/** Encode des octets en base64url SANS padding (alphabet `-`/`_`). */
export function octetsVersB64url(octets: Uint8Array): string {
  let bin = "";
  for (const o of octets) bin += String.fromCharCode(o);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Décode une chaîne base64url (avec ou sans padding) en octets. */
export function b64urlVersOctets(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Concatène des tableaux d'octets en un seul `Uint8Array`. */
function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

/**
 * Paramètres ECDH `deriveBits`. On passe `public` (membre standard WebCrypto,
 * accepté au runtime par workerd ET Node) ; `@cloudflare/workers-types` le nomme
 * `$public` (artefact de génération), d'où le cast — purement typage, le runtime
 * reçoit bien `public` (prouvé par les tests qui passent sous Node).
 */
function ecdhAvec(pub: CryptoKey): SubtleCryptoDeriveKeyAlgorithm {
  return { name: "ECDH", public: pub } as unknown as SubtleCryptoDeriveKeyAlgorithm;
}

/** Exporte une clé en point brut non compressé (`raw`, 65 o pour P-256). */
async function exporterRaw(cle: CryptoKey): Promise<Uint8Array> {
  return new Uint8Array((await crypto.subtle.exportKey("raw", cle)) as ArrayBuffer);
}

/** HMAC-SHA-256(clé, données) → 32 octets (brique HKDF). */
async function hmacSha256(cle: Uint8Array, donnees: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey(
    "raw",
    cle,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, donnees));
}

/** Importe un point P-256 non compressé (65 o) en clé publique Web Crypto. */
function importerPubliqueP256(
  pub65: Uint8Array,
  alg: "ECDH" | "ECDSA",
): Promise<CryptoKey> {
  // Une clé publique ECDH n'a aucun usage ; une clé publique ECDSA sert à `verify`.
  return crypto.subtle.importKey(
    "raw",
    pub65,
    { name: alg, namedCurve: "P-256" },
    true,
    alg === "ECDH" ? [] : ["verify"],
  );
}

/**
 * Importe une clé privée P-256 depuis son scalaire brut (32 o) + le point public
 * correspondant (65 o, pour les coordonnées x/y du JWK). Web Crypto n'accepte pas
 * le format « raw » pour une clé privée : on passe donc par un JWK.
 */
function importerPriveeP256(
  dBrut: Uint8Array,
  pub65: Uint8Array,
  alg: "ECDH" | "ECDSA",
  usages: string[],
): Promise<CryptoKey> {
  const jwk: JsonWebKey = {
    kty: "EC",
    crv: "P-256",
    d: octetsVersB64url(dBrut),
    x: octetsVersB64url(pub65.slice(1, 33)),
    y: octetsVersB64url(pub65.slice(33, 65)),
    ext: true,
  };
  return crypto.subtle.importKey("jwk", jwk, { name: alg, namedCurve: "P-256" }, false, usages);
}

/**
 * Dérive la clé de contenu (CEK, 16 o) et le nonce (12 o) selon RFC 8291 §3.4 :
 *  1. PRK_key = HMAC(auth_secret, ecdh_secret)
 *  2. IKM     = HMAC(PRK_key, key_info || 0x01),
 *               key_info = "WebPush: info" || 0x00 || ua_public || as_public
 *  3. PRK     = HMAC(salt, IKM)
 *  4. CEK     = HMAC(PRK, "Content-Encoding: aes128gcm" || 0x00 || 0x01)[0..15]
 *  5. NONCE   = HMAC(PRK, "Content-Encoding: nonce"     || 0x00 || 0x01)[0..11]
 *
 * Exporté pour que le test puisse refaire le chemin de DÉCHIFFREMENT (côté UA) et
 * prouver le round-trip ; c'est une primitive pure, sans état.
 */
export async function deriverCekNonce(
  ecdhSecret: Uint8Array,
  authSecret: Uint8Array,
  uaPublic: Uint8Array,
  asPublic: Uint8Array,
  salt: Uint8Array,
): Promise<{ cek: Uint8Array; nonce: Uint8Array }> {
  const prkKey = await hmacSha256(authSecret, ecdhSecret);
  const keyInfo = concat(TE.encode("WebPush: info"), Uint8Array.of(0), uaPublic, asPublic);
  const ikm = await hmacSha256(prkKey, concat(keyInfo, Uint8Array.of(1)));
  const prk = await hmacSha256(salt, ikm);
  const cek = (
    await hmacSha256(prk, concat(TE.encode("Content-Encoding: aes128gcm"), Uint8Array.of(0, 1)))
  ).slice(0, 16);
  const nonce = (
    await hmacSha256(prk, concat(TE.encode("Content-Encoding: nonce"), Uint8Array.of(0, 1)))
  ).slice(0, 12);
  return { cek, nonce };
}

/** Encode `rs` (taille de record) sur 4 octets big-endian pour l'en-tête. */
function rsOctets(rs: number): Uint8Array {
  return Uint8Array.of((rs >>> 24) & 0xff, (rs >>> 16) & 0xff, (rs >>> 8) & 0xff, rs & 0xff);
}

/**
 * Chiffre un payload en un corps `aes128gcm` complet (en-tête + record unique),
 * conforme RFC 8291/8188. La clé éphémère et le salt sont INJECTÉS (déterminisme
 * de test ; en prod, `creerWebPushSender` les tire au hasard). Un push tient en un
 * seul record (RFC 8291 §4) : le délimiteur de padding est donc `0x02`.
 */
export async function chiffrerAes128gcm(opts: {
  uaPublic: Uint8Array;
  authSecret: Uint8Array;
  plaintext: Uint8Array;
  ephemerePrivee: CryptoKey;
  ephemerePublique: Uint8Array;
  salt: Uint8Array;
  rs?: number;
}): Promise<Uint8Array> {
  const { uaPublic, authSecret, plaintext, ephemerePrivee, ephemerePublique, salt } = opts;
  const rs = opts.rs ?? 4096;

  const uaKey = await importerPubliqueP256(uaPublic, "ECDH");
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(ecdhAvec(uaKey), ephemerePrivee, 256),
  );
  const { cek, nonce } = await deriverCekNonce(
    ecdhSecret,
    authSecret,
    uaPublic,
    ephemerePublique,
    salt,
  );

  const cekKey = await crypto.subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["encrypt"]);
  const record = concat(plaintext, Uint8Array.of(0x02)); // délimiteur de padding (record final)
  const chiffre = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, tagLength: 128 }, cekKey, record),
  );

  // En-tête aes128gcm (86 o) : salt(16) | rs(4) | idlen(1) | keyid = pub. éphém.(65)
  const header = concat(
    salt,
    rsOctets(rs),
    Uint8Array.of(ephemerePublique.length),
    ephemerePublique,
  );
  return concat(header, chiffre);
}

/**
 * Déchiffre un corps `aes128gcm` côté UA (clé privée de l'abonné). N'est PAS
 * utilisé en production (le serveur ne déchiffre jamais) ; exporté pour la preuve
 * de round-trip dans le test. Suppose le padding minimal d'un record unique
 * (un seul délimiteur `0x02` en fin), ce que produit `chiffrerAes128gcm`.
 */
export async function dechiffrerAes128gcm(
  uaPrivee: CryptoKey,
  uaPublic: Uint8Array,
  authSecret: Uint8Array,
  body: Uint8Array,
): Promise<Uint8Array> {
  const salt = body.slice(0, 16);
  const idlen = body[20]!;
  const asPublic = body.slice(21, 21 + idlen);
  const chiffre = body.slice(21 + idlen);

  const asKey = await importerPubliqueP256(asPublic, "ECDH");
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(ecdhAvec(asKey), uaPrivee, 256),
  );
  const { cek, nonce } = await deriverCekNonce(ecdhSecret, authSecret, uaPublic, asPublic, salt);
  const cekKey = await crypto.subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["decrypt"]);
  const record = new Uint8Array(
    await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce, tagLength: 128 }, cekKey, chiffre),
  );
  return record.slice(0, record.length - 1); // retire le délimiteur `0x02`
}

/**
 * Signe un JWT VAPID (RFC 8292) : header `{typ:JWT, alg:ES256}`, claims
 * `{aud, exp, sub}`, signature ECDSA P-256/SHA-256. Web Crypto renvoie la
 * signature au format IEEE P-1363 (r||s, 64 o), exactement ce qu'attend JWS ES256.
 */
export async function signerVapidJwt(opts: {
  audience: string;
  subject: string;
  vapidPriveeRaw: Uint8Array;
  vapidPubliqueRaw: Uint8Array;
  expSeconds: number;
  now?: number;
}): Promise<string> {
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  const header = { typ: "JWT", alg: "ES256" };
  const claims = { aud: opts.audience, exp: now + opts.expSeconds, sub: opts.subject };
  const enc = (o: unknown) => octetsVersB64url(TE.encode(JSON.stringify(o)));
  const signingInput = `${enc(header)}.${enc(claims)}`;

  const cle = await importerPriveeP256(opts.vapidPriveeRaw, opts.vapidPubliqueRaw, "ECDSA", [
    "sign",
  ]);
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, cle, TE.encode(signingInput)),
  );
  return `${signingInput}.${octetsVersB64url(sig)}`;
}

/** Durée de vie du JWT VAPID (12 h) : largement sous la limite de 24 h des push services. */
const VAPID_EXP_SECONDS = 12 * 60 * 60;
/** TTL du push (28 jours) : le service push conserve le message tant que l'abonné est hors-ligne. */
const PUSH_TTL = "2419200";

/**
 * Factory du sender Web Push réel (résout l'accès à la clé privée signalé en P4.4 :
 * la closure capture `env`, là où la signature `PushSender(sub, payload)` ne le
 * transporte pas). Renvoie une closure conforme à `PushSender` qui, pour chaque
 * abonnement : signe un JWT VAPID, chiffre le payload (clé éphémère + salt
 * ALÉATOIRES), puis POST le tout vers `sub.endpoint`. Best-effort : l'appelant
 * (`notifierNouvelleSeance`) encapsule chaque envoi dans un try/catch.
 */
export function creerWebPushSender(env: Env): PushSender {
  const vapidPubliqueRaw = b64urlVersOctets(env.VAPID_PUBLIC_KEY);
  const vapidPriveeRaw = b64urlVersOctets(env.VAPID_PRIVATE_KEY);

  return async (sub, payload) => {
    const audience = new URL(sub.endpoint).origin;
    const jwt = await signerVapidJwt({
      audience,
      subject: env.APP_URL, // URI de contact « https: » valide pour VAPID (RFC 8292)
      vapidPriveeRaw,
      vapidPubliqueRaw,
      expSeconds: VAPID_EXP_SECONDS,
    });

    // Clé éphémère ECDH + salt ALÉATOIRES (exigé par la RFC 8291 à chaque message).
    const paire = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
      "deriveBits",
    ])) as CryptoKeyPair;
    const ephemerePublique = await exporterRaw(paire.publicKey);
    const salt = crypto.getRandomValues(new Uint8Array(16));

    const corps = await chiffrerAes128gcm({
      uaPublic: b64urlVersOctets(sub.p256dh),
      authSecret: b64urlVersOctets(sub.auth),
      plaintext: TE.encode(payload),
      ephemerePrivee: paire.privateKey,
      ephemerePublique,
      salt,
    });

    await fetch(sub.endpoint, {
      method: "POST",
      headers: {
        Authorization: `vapid t=${jwt}, k=${env.VAPID_PUBLIC_KEY}`,
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: PUSH_TTL,
      },
      body: corps,
    });
  };
}
