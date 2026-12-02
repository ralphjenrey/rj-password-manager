/**
 * Zero-knowledge vault crypto. Runs in the browser (and later the extension), Web Crypto only.
 *
 *   master password ──PBKDF2-SHA256, 600k──▶ master bits ──HKDF──▶ wrap key  (unwraps the vault key)
 *                                                          └─HKDF──▶ proof    (bcrypt-ed by the server)
 *   recovery key (160 random bits) ─────────────────────HKDF──▶ wrap key / proof, same idea
 *
 *   vault key (256 random bits) ──AES-256-GCM──▶ every field of every login
 *
 * The server stores the vault key only wrapped, plus bcrypt hashes of the two proofs. It never
 * sees the master password, the recovery key or the vault key, so it cannot decrypt anything.
 */

export const KDF = "pbkdf2-sha256"
export const KDF_ITERATIONS = 600_000
export const MIN_MASTER_PASSWORD = 12

const ITEM_PREFIX = "zk1:"
const enc = new TextEncoder()
const dec = new TextDecoder()
const subtle = () => globalThis.crypto.subtle

// ---------- encoding ----------

export const toB64 = (bytes: Uint8Array) => {
  let s = ""
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}
export const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const random = (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n))

const BASE32 = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // no I, O, 0, 1: easier to copy by hand

/** 160 random bits shown as 8 groups of 4: ABCD-EFGH-…  */
export function newRecoveryKey(): string {
  const bytes = random(20)
  let bits = 0
  let value = 0
  let out = ""
  for (const b of bytes) {
    value = (value << 8) | b
    bits += 8
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  return out.match(/.{4}/g)!.join("-")
}

/** Normalises what the user typed: case, spaces and dashes do not matter. */
export function normaliseRecoveryKey(input: string): string | null {
  const clean = input.toUpperCase().replace(/[^A-Z0-9]/g, "")
  if (clean.length !== 32 || [...clean].some((c) => !BASE32.includes(c))) return null
  return clean
}

// ---------- key derivation ----------

type Derived = { wrapKey: CryptoKey; proof: string }

async function split(material: ArrayBuffer | Uint8Array, salt: Uint8Array, label: string): Promise<Derived> {
  const base = await subtle().importKey("raw", material as BufferSource, "HKDF", false, ["deriveKey", "deriveBits"])
  const wrapKey = await subtle().deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: salt as BufferSource, info: enc.encode(`rj-${label}-wrap`) },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  )
  const proofBits = await subtle().deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: salt as BufferSource, info: enc.encode(`rj-${label}-proof`) },
    base,
    256,
  )
  return { wrapKey, proof: toB64(new Uint8Array(proofBits)) }
}

export async function fromMasterPassword(password: string, saltB64: string, iterations: number): Promise<Derived> {
  const salt = fromB64(saltB64)
  const pw = await subtle().importKey("raw", enc.encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"])
  const bits = await subtle().deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, pw, 256)
  return split(bits, salt, "master")
}

// The recovery key is 160 random bits, so it needs no slow PBKDF2 and no per-user salt. Its wrap
// never depends on the master password, so changing the master password leaves it valid.
export async function fromRecoveryKey(recoveryKey: string): Promise<Derived> {
  const clean = normaliseRecoveryKey(recoveryKey)
  if (!clean) throw new Error("bad_recovery_key")
  return split(enc.encode(clean), enc.encode("rj-recovery-v1"), "recovery")
}

// ---------- wrapping the vault key ----------

const keyAad = (userId: string) => enc.encode(`rj-vault-key|${userId}`)

async function wrap(raw: Uint8Array, by: CryptoKey, userId: string) {
  const iv = random(12)
  const ct = await subtle().encrypt({ name: "AES-GCM", iv: iv as BufferSource, additionalData: keyAad(userId) }, by, raw as BufferSource)
  return `${toB64(iv)}:${toB64(new Uint8Array(ct))}`
}

/** Raw vault key bytes, or null when the master password / recovery key is wrong. */
export async function unwrapVaultKey(wrapped: string, by: CryptoKey, userId: string): Promise<Uint8Array | null> {
  const [iv = "", ct = ""] = wrapped.split(":")
  try {
    const raw = await subtle().decrypt(
      { name: "AES-GCM", iv: fromB64(iv) as BufferSource, additionalData: keyAad(userId) },
      by,
      fromB64(ct) as BufferSource,
    )
    return new Uint8Array(raw)
  } catch {
    return null
  }
}

/** The usable item key. Not extractable: page scripts cannot read its bytes back out. */
export const importVaultKey = (raw: Uint8Array) =>
  subtle().importKey("raw", raw as BufferSource, "AES-GCM", false, ["encrypt", "decrypt"])

export type NewVaultKey = {
  kdf: string
  kdf_iterations: number
  kdf_salt: string
  wrapped_key_password: string
  wrapped_key_recovery: string
  password_proof: string
  recovery_proof: string
}

/** A brand-new vault: what to send to create_vault_key, the recovery key to show once, the key to use. */
export async function createVault(userId: string, masterPassword: string) {
  const raw = random(32)
  const recoveryKey = newRecoveryKey()
  const salt = toB64(random(16))
  const [master, recovery] = await Promise.all([
    fromMasterPassword(masterPassword, salt, KDF_ITERATIONS),
    fromRecoveryKey(recoveryKey),
  ])
  const record: NewVaultKey = {
    kdf: KDF,
    kdf_iterations: KDF_ITERATIONS,
    kdf_salt: salt,
    wrapped_key_password: await wrap(raw, master.wrapKey, userId),
    wrapped_key_recovery: await wrap(raw, recovery.wrapKey, userId),
    password_proof: master.proof,
    recovery_proof: recovery.proof,
  }
  const key = await importVaultKey(raw)
  raw.fill(0)
  return { record, recoveryKey, key }
}

/**
 * A new master password for an existing vault key (after unlocking with the recovery key).
 * The recovery wrap does not change; the server keeps it.
 */
export async function rewrapForNewPassword(raw: Uint8Array, userId: string, newPassword: string) {
  const salt = toB64(random(16))
  const master = await fromMasterPassword(newPassword, salt, KDF_ITERATIONS)
  return {
    kdf: KDF,
    kdf_iterations: KDF_ITERATIONS,
    kdf_salt: salt,
    wrapped_key_password: await wrap(raw, master.wrapKey, userId),
    password_proof: master.proof,
  }
}

// ---------- items ----------

export const isSealed = (value: string | null | undefined) => !!value && value.startsWith(ITEM_PREFIX)

// Each value is bound to its owner, its row and its field: a value moved anywhere else fails.
const itemAad = (userId: string, rowId: string, field: string) => enc.encode(`${userId}|${rowId}|${field}`)

export async function seal(key: CryptoKey, value: string, userId: string, rowId: string, field: string) {
  const iv = random(12)
  const ct = await subtle().encrypt(
    { name: "AES-GCM", iv: iv as BufferSource, additionalData: itemAad(userId, rowId, field) },
    key,
    enc.encode(value),
  )
  return `${ITEM_PREFIX}${toB64(iv)}:${toB64(new Uint8Array(ct))}`
}

/** Decrypts a sealed value. A value that is not sealed (from before this change) comes back as is. */
export async function open(key: CryptoKey, value: string, userId: string, rowId: string, field: string) {
  if (!isSealed(value)) return value
  const [iv = "", ct = ""] = value.slice(ITEM_PREFIX.length).split(":")
  const plain = await subtle().decrypt(
    { name: "AES-GCM", iv: fromB64(iv) as BufferSource, additionalData: itemAad(userId, rowId, field) },
    key,
    fromB64(ct) as BufferSource,
  )
  return dec.decode(plain)
}
