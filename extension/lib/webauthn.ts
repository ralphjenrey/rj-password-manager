/**
 * The passkey authenticator: everything a site's server checks, built to the WebAuthn spec.
 * Pure Web Crypto, no browser extension APIs, so it can be tested on its own.
 *
 *   create → a new ES256 (P-256) key pair, an attestation object ("none" format), clientDataJSON
 *   get    → authenticatorData + an ECDSA signature over authenticatorData ‖ SHA-256(clientDataJSON)
 *
 * The origin in clientDataJSON always comes from the browser's record of the tab (passed in by the
 * background), never from the page.
 */

import { siteOf } from "./domains"

const enc = new TextEncoder()
const subtle = () => globalThis.crypto.subtle

// ---------- encoding ----------

export function b64u(bytes: Uint8Array | ArrayBuffer): string {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let s = ""
  for (const b of u) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

export function fromB64u(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/")
  return Uint8Array.from(atob(b64 + "===".slice((b64.length + 3) % 4)), (c) => c.charCodeAt(0))
}

const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let i = 0
  for (const p of parts) {
    out.set(p, i)
    i += p.length
  }
  return out
}

const u16 = (n: number) => new Uint8Array([(n >> 8) & 0xff, n & 0xff])
const u32 = (n: number) => new Uint8Array([(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff])
const sha256 = async (data: Uint8Array) => new Uint8Array(await subtle().digest("SHA-256", data as BufferSource))

// Minimal CBOR (RFC 8949) encoder: enough for COSE keys and attestation objects.
// Map entries are written in the order given; callers pass CTAP2 canonical order.
type Cbor = number | string | Uint8Array | Cbor[] | Map<Cbor, Cbor>

function cborHead(major: number, n: number): Uint8Array {
  if (n < 24) return new Uint8Array([(major << 5) | n])
  if (n < 0x100) return new Uint8Array([(major << 5) | 24, n])
  if (n < 0x10000) return concat(new Uint8Array([(major << 5) | 25]), u16(n))
  return concat(new Uint8Array([(major << 5) | 26]), u32(n))
}

export function cbor(v: Cbor): Uint8Array {
  if (typeof v === "number") {
    if (!Number.isInteger(v)) throw new Error("cbor: integers only")
    return v >= 0 ? cborHead(0, v) : cborHead(1, -1 - v)
  }
  if (typeof v === "string") {
    const b = enc.encode(v)
    return concat(cborHead(3, b.length), b)
  }
  if (v instanceof Uint8Array) return concat(cborHead(2, v.length), v)
  if (Array.isArray(v)) return concat(cborHead(4, v.length), ...v.map(cbor))
  const parts: Uint8Array[] = [cborHead(5, v.size)]
  for (const [k, val] of v) parts.push(cbor(k), cbor(val))
  return concat(...parts)
}

/** ECDSA signature from Web Crypto (r ‖ s, 64 bytes) to the DER form WebAuthn requires. */
export function rawToDer(raw: Uint8Array): Uint8Array {
  const int = (b: Uint8Array) => {
    let i = 0
    while (i < b.length - 1 && b[i] === 0) i++
    let v = b.slice(i)
    if (v[0]! & 0x80) v = concat(new Uint8Array([0]), v)
    return concat(new Uint8Array([0x02, v.length]), v)
  }
  const body = concat(int(raw.slice(0, 32)), int(raw.slice(32, 64)))
  return concat(new Uint8Array([0x30, body.length]), body)
}

// ---------- which site may use which passkey ----------

const isLocal = (host: string) => host === "localhost" || host === "127.0.0.1"

/** WebAuthn's rule: secure origin, and the rpId is the origin's host or a parent of it (not a public suffix). */
export function rpIdAllowed(origin: string, rpId: string): boolean {
  let u: URL
  try {
    u = new URL(origin)
  } catch {
    return false
  }
  if (!(u.protocol === "https:" || (u.protocol === "http:" && isLocal(u.hostname)))) return false
  const host = u.hostname.toLowerCase()
  const rp = rpId.toLowerCase()
  if (!rp || !(host === rp || host.endsWith("." + rp))) return false
  const site = siteOf(host)
  return rp === site || rp.endsWith("." + site) // never a bare public suffix such as "co.uk"
}

// ---------- authenticator data ----------

const FLAG_UP = 0x01 // user present: they clicked in our prompt
const FLAG_UV = 0x04 // user verified: the vault was unlocked with the master password
const FLAG_BE = 0x08 // backup eligible: synced passkey
const FLAG_BS = 0x10 // backed up
const FLAG_AT = 0x40 // attested credential data follows

// No AAGUID of our own yet (all zeros), as for any "none"-attestation authenticator.
const AAGUID = new Uint8Array(16)

function clientData(type: "webauthn.create" | "webauthn.get", challenge: string, origin: string): Uint8Array {
  // the same field order browsers use
  return enc.encode(JSON.stringify({ type, challenge, origin, crossOrigin: false }))
}

// ---------- create ----------

export type StoredPasskey = {
  rpId: string
  rpName: string
  userHandle: string // base64url
  userName: string
  userDisplayName: string
  credentialId: string // base64url
  privateKey: string // PKCS#8, base64url
  alg: -7
  createdAt: string
}

export type CreateResult = {
  id: string
  rawId: string
  clientDataJSON: string
  attestationObject: string
  authenticatorData: string
  publicKey: string // SPKI, base64url
  publicKeyAlgorithm: -7
  transports: string[]
}

export async function createPasskey(input: {
  origin: string
  rpId: string
  rpName: string
  userHandle: string
  userName: string
  userDisplayName: string
  challenge: string
}): Promise<{ stored: StoredPasskey; result: CreateResult }> {
  if (!rpIdAllowed(input.origin, input.rpId)) throw new Error("SecurityError")

  const pair = (await subtle().generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair
  const rawPub = new Uint8Array(await subtle().exportKey("raw", pair.publicKey)) // 0x04 ‖ x ‖ y
  const spki = new Uint8Array(await subtle().exportKey("spki", pair.publicKey))
  const pkcs8 = new Uint8Array(await subtle().exportKey("pkcs8", pair.privateKey))
  const credentialId = globalThis.crypto.getRandomValues(new Uint8Array(16))

  // COSE_Key, canonical order: 1 (kty), 3 (alg), -1 (crv), -2 (x), -3 (y)
  const coseKey = cbor(
    new Map<Cbor, Cbor>([
      [1, 2], // EC2
      [3, -7], // ES256
      [-1, 1], // P-256
      [-2, rawPub.slice(1, 33)],
      [-3, rawPub.slice(33, 65)],
    ]),
  )

  const authData = concat(
    await sha256(enc.encode(input.rpId)),
    new Uint8Array([FLAG_UP | FLAG_UV | FLAG_BE | FLAG_BS | FLAG_AT]),
    u32(0), // signature counter: 0, as synced passkeys do
    AAGUID,
    u16(credentialId.length),
    credentialId,
    coseKey,
  )

  // canonical key order: "fmt", "attStmt", "authData"
  const attestationObject = cbor(
    new Map<Cbor, Cbor>([
      ["fmt", "none"],
      ["attStmt", new Map()],
      ["authData", authData],
    ]),
  )

  const id = b64u(credentialId)
  return {
    stored: {
      rpId: input.rpId,
      rpName: input.rpName,
      userHandle: input.userHandle,
      userName: input.userName,
      userDisplayName: input.userDisplayName,
      credentialId: id,
      privateKey: b64u(pkcs8),
      alg: -7,
      createdAt: new Date().toISOString(),
    },
    result: {
      id,
      rawId: id,
      clientDataJSON: b64u(clientData("webauthn.create", input.challenge, input.origin)),
      attestationObject: b64u(attestationObject),
      authenticatorData: b64u(authData),
      publicKey: b64u(spki),
      publicKeyAlgorithm: -7,
      transports: ["internal", "hybrid"],
    },
  }
}

// ---------- get ----------

export type GetResult = {
  id: string
  rawId: string
  clientDataJSON: string
  authenticatorData: string
  signature: string
  userHandle: string
}

export async function signInWithPasskey(input: { origin: string; challenge: string; passkey: StoredPasskey }): Promise<GetResult> {
  const { passkey } = input
  if (!rpIdAllowed(input.origin, passkey.rpId)) throw new Error("SecurityError")

  const authData = concat(await sha256(enc.encode(passkey.rpId)), new Uint8Array([FLAG_UP | FLAG_UV | FLAG_BE | FLAG_BS]), u32(0))
  const cd = clientData("webauthn.get", input.challenge, input.origin)
  const key = await subtle().importKey("pkcs8", fromB64u(passkey.privateKey) as BufferSource, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"])
  const raw = new Uint8Array(
    await subtle().sign({ name: "ECDSA", hash: "SHA-256" }, key, concat(authData, await sha256(cd)) as BufferSource),
  )
  return {
    id: passkey.credentialId,
    rawId: passkey.credentialId,
    clientDataJSON: b64u(cd),
    authenticatorData: b64u(authData),
    signature: b64u(rawToDer(raw)),
    userHandle: passkey.userHandle,
  }
}
