import { describe, it, expect, vi, afterEach } from "vitest";
import {
  b64urlVersOctets,
  octetsVersB64url,
  chiffrerAes128gcm,
  dechiffrerAes128gcm,
  deriverCekNonce,
  signerVapidJwt,
  creerWebPushSender,
} from "./webpush.js";
import type { Env } from "../types.js";

/**
 * VÉRIFICATION crypto de l'envoi Web Push réel (P4.6). Le cœur est DÉTERMINISTE :
 * on reproduit le vecteur de test officiel de la RFC 8291 §5 (« Push Message
 * Encryption Example ») et on assert l'égalité OCTET À OCTET avec le corps
 * `aes128gcm` attendu — c'est la preuve formelle que notre chiffrement est
 * conforme. On ajoute un round-trip (chiffre puis déchiffre côté UA) sur des clés
 * ALÉATOIRES pour couvrir le chemin de production, puis une vérification de
 * signature VAPID (ES256) et un test d'intégration de la factory avec `fetch` mocké.
 *
 * Tout passe par Web Crypto (`crypto.subtle`) ; AUCUN import Node. Les valeurs
 * littérales ci-dessous sont copiées telles quelles depuis la RFC 8291 (§5 + annexe A).
 */

// --- Vecteur officiel RFC 8291 §5 + Annexe A (base64url, sans padding) ---------
const RFC = {
  plaintext: "When I grow up, I want to be a watermelon",
  authSecret: "BTBZMqHH6r4Tts7J_aSIgg",
  uaPrivee: "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94",
  uaPublic: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  asPrivee: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  asPublic: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  // Valeurs intermédiaires (Annexe A) — points de contrôle de la dérivation.
  ecdhSecret: "kyrL1jIIOHEzg3sM2ZWRHDRB62YACZhhSlknJ672kSs",
  cek: "oIhVW04MRdy2XN9CiKLxTg",
  nonce: "4h_95klXJ5E_qnoN",
  // En-tête (86 o) puis ciphertext AES-GCM (Annexe A), puis le corps complet (§5).
  header:
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  ciphertext: "8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ",
  corps:
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};

/** Exporte une clé en point brut (`raw`). Cast : workers-types renvoie `ArrayBuffer | JsonWebKey`. */
async function exportRaw(cle: CryptoKey): Promise<Uint8Array> {
  return new Uint8Array((await crypto.subtle.exportKey("raw", cle)) as ArrayBuffer);
}

/** Importe la clé privée ECDH P-256 du serveur depuis le scalaire brut + son point public. */
function importerAsPrivee(): Promise<CryptoKey> {
  const d = b64urlVersOctets(RFC.asPrivee);
  const pub = b64urlVersOctets(RFC.asPublic);
  const jwk: JsonWebKey = {
    kty: "EC",
    crv: "P-256",
    d: octetsVersB64url(d),
    x: octetsVersB64url(pub.slice(1, 33)),
    y: octetsVersB64url(pub.slice(33, 65)),
    ext: true,
  };
  return crypto.subtle.importKey("jwk", jwk, { name: "ECDH", namedCurve: "P-256" }, false, [
    "deriveBits",
  ]);
}

describe("chiffrement RFC 8291 (aes128gcm)", () => {
  it("dérive CEK + NONCE exactement comme l'Annexe A (à partir du secret ECDH du vecteur)", async () => {
    const { cek, nonce } = await deriverCekNonce(
      b64urlVersOctets(RFC.ecdhSecret),
      b64urlVersOctets(RFC.authSecret),
      b64urlVersOctets(RFC.uaPublic),
      b64urlVersOctets(RFC.asPublic),
      b64urlVersOctets(RFC.salt),
    );
    expect(octetsVersB64url(cek)).toBe(RFC.cek);
    expect(octetsVersB64url(nonce)).toBe(RFC.nonce);
  });

  it("reproduit le corps chiffré du vecteur RFC 8291 §5 OCTET À OCTET", async () => {
    const corps = await chiffrerAes128gcm({
      uaPublic: b64urlVersOctets(RFC.uaPublic),
      authSecret: b64urlVersOctets(RFC.authSecret),
      plaintext: new TextEncoder().encode(RFC.plaintext),
      ephemerePrivee: await importerAsPrivee(),
      ephemerePublique: b64urlVersOctets(RFC.asPublic),
      salt: b64urlVersOctets(RFC.salt),
      rs: 4096,
    });

    // Diagnostic ciblé : en-tête (86 o) et ciphertext GCM séparés, puis le tout.
    expect(octetsVersB64url(corps.slice(0, 86))).toBe(RFC.header);
    expect(octetsVersB64url(corps.slice(86))).toBe(RFC.ciphertext);
    expect(octetsVersB64url(corps)).toBe(RFC.corps);
  });

  it("round-trip sur clés ALÉATOIRES : chiffre puis déchiffre côté UA ⇒ payload retrouvé", async () => {
    // Abonné (UA) : paire ECDH + auth secret, comme un vrai pushSubscription.
    const uaPaire = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
      "deriveBits",
    ])) as CryptoKeyPair;
    const uaPublic = await exportRaw(uaPaire.publicKey);
    const authSecret = crypto.getRandomValues(new Uint8Array(16));

    // Serveur : clé éphémère + salt aléatoires (chemin de production).
    const asPaire = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
      "deriveBits",
    ])) as CryptoKeyPair;
    const asPublic = await exportRaw(asPaire.publicKey);
    const salt = crypto.getRandomValues(new Uint8Array(16));

    const message = JSON.stringify({ title: "Nouvelle séance ⚽", body: "Stade des Abymes" });
    const corps = await chiffrerAes128gcm({
      uaPublic,
      authSecret,
      plaintext: new TextEncoder().encode(message),
      ephemerePrivee: asPaire.privateKey,
      ephemerePublique: asPublic,
      salt,
    });

    const clair = await dechiffrerAes128gcm(uaPaire.privateKey, uaPublic, authSecret, corps);
    expect(new TextDecoder().decode(clair)).toBe(message);
  });
});

describe("JWT VAPID (RFC 8292, ES256)", () => {
  it("signe un JWT vérifiable par la clé publique, avec header/claims attendus", async () => {
    const paire = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
      "sign",
      "verify",
    ])) as CryptoKeyPair;
    const jwkPrivee = (await crypto.subtle.exportKey("jwk", paire.privateKey)) as JsonWebKey;
    const publiqueRaw = await exportRaw(paire.publicKey);

    const now = 1_700_000_000;
    const jwt = await signerVapidJwt({
      audience: "https://push.example.net",
      subject: "https://app.example",
      vapidPriveeRaw: b64urlVersOctets(jwkPrivee.d!),
      vapidPubliqueRaw: publiqueRaw,
      expSeconds: 12 * 60 * 60,
      now,
    });

    const [h, p, s] = jwt.split(".") as [string, string, string];
    const header = JSON.parse(new TextDecoder().decode(b64urlVersOctets(h)));
    const claims = JSON.parse(new TextDecoder().decode(b64urlVersOctets(p)));
    expect(header).toEqual({ typ: "JWT", alg: "ES256" });
    expect(claims.aud).toBe("https://push.example.net");
    expect(claims.sub).toBe("https://app.example");
    expect(claims.exp).toBe(now + 12 * 60 * 60);

    // Vérification cryptographique de la signature ES256 (r||s, 64 o).
    const ok = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      paire.publicKey,
      b64urlVersOctets(s),
      new TextEncoder().encode(`${h}.${p}`),
    );
    expect(ok).toBe(true);
  });
});

describe("creerWebPushSender (intégration, fetch mocké)", () => {
  afterEach(() => vi.restoreAllMocks());

  async function envDeTest(): Promise<Env> {
    const paire = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
      "sign",
      "verify",
    ])) as CryptoKeyPair;
    const jwkPrivee = (await crypto.subtle.exportKey("jwk", paire.privateKey)) as JsonWebKey;
    const publiqueRaw = await exportRaw(paire.publicKey);
    return {
      APP_URL: "https://app.example",
      VAPID_PUBLIC_KEY: octetsVersB64url(publiqueRaw),
      VAPID_PRIVATE_KEY: jwkPrivee.d!,
    } as Env;
  }

  it("POST vers l'endpoint avec en-têtes VAPID + aes128gcm et un corps chiffré", async () => {
    const env = await envDeTest();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 201 }));

    const sender = creerWebPushSender(env);
    await sender(
      {
        endpoint: "https://push.example.net/push/JzLQ3raZJfFBR0aqvOMsLrt54w4rJUsV",
        p256dh: RFC.uaPublic, // point P-256 valide (clé du vecteur)
        auth: RFC.authSecret, // secret 16 o valide
      },
      JSON.stringify({ title: "Nouvelle séance près de toi" }),
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://push.example.net/push/JzLQ3raZJfFBR0aqvOMsLrt54w4rJUsV");
    expect(init.method).toBe("POST");

    const headers = init.headers as {
      Authorization: string;
      "Content-Encoding": string;
      "Content-Type": string;
      TTL: string;
    };
    expect(headers.Authorization).toMatch(/^vapid t=[^,]+, k=/);
    expect(headers.Authorization.endsWith(env.VAPID_PUBLIC_KEY)).toBe(true);
    expect(headers["Content-Encoding"]).toBe("aes128gcm");
    expect(headers["Content-Type"]).toBe("application/octet-stream");
    expect(headers.TTL).toBe("2419200");

    // Le corps est un en-tête aes128gcm (>86 o) : idlen=65 en position 20.
    const corps = init.body as Uint8Array;
    expect(corps.length).toBeGreaterThan(86);
    expect(corps[20]).toBe(65);

    // Le JWT VAPID porté par l'en-tête est bien vérifiable par la clé publique de l'env.
    const jwt = headers.Authorization.slice("vapid t=".length).split(", k=")[0]!;
    const [h, p, s] = jwt.split(".") as [string, string, string];
    const claims = JSON.parse(new TextDecoder().decode(b64urlVersOctets(p)));
    expect(claims.aud).toBe("https://push.example.net"); // origine de l'endpoint
    const pub = await crypto.subtle.importKey(
      "raw",
      b64urlVersOctets(env.VAPID_PUBLIC_KEY),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const ok = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      pub,
      b64urlVersOctets(s),
      new TextEncoder().encode(`${h}.${p}`),
    );
    expect(ok).toBe(true);
  });
});
