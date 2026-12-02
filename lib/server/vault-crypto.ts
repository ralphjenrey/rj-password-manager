import "server-only"
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto"

/**
 * Field encryption for the vault, run on the server only.
 *
 * AES-256-GCM with a key derived from ENCRYPTION_KEY, a random 12-byte IV per value, and the
 * owner's user id as associated data, so a value copied into another user's row will not decrypt.
 * Stored form: `rjv1:<iv base64>:<ciphertext+tag base64>`.
 *
 * IMPORTANT: if ENCRYPTION_KEY is lost or changed, every stored password becomes unreadable.
 */

const PREFIX = "rjv1:"

// The old browser-side scheme: XOR with this hard-coded key, prefixed "enc:". Kept only to
// read rows saved before this change; they are re-encrypted the first time the vault loads.
const LEGACY_PREFIX = "enc:"
const LEGACY_KEY = "your-32-character-secret-key!!"

let cachedKey: Buffer | null = null
function key(): Buffer {
  if (cachedKey) return cachedKey
  const secret = process.env.ENCRYPTION_KEY
  if (!secret || secret.length < 32) {
    throw new Error("ENCRYPTION_KEY must be set on the server (32+ characters)")
  }
  cachedKey = Buffer.from(hkdfSync("sha256", secret, "rj-passwords", "vault-aes-256-gcm", 32))
  return cachedKey
}

export function encryptField(plain: string, userId: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", key(), iv)
  cipher.setAAD(Buffer.from(userId, "utf8"))
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final(), cipher.getAuthTag()])
  return `${PREFIX}${iv.toString("base64")}:${ct.toString("base64")}`
}

/** `legacy` is true when the stored value was not in the current format and should be re-saved. */
export function decryptField(stored: string, userId: string): { value: string; legacy: boolean } {
  if (stored.startsWith(PREFIX)) {
    const [ivB64, ctB64] = stored.slice(PREFIX.length).split(":")
    const iv = Buffer.from(ivB64 ?? "", "base64")
    const data = Buffer.from(ctB64 ?? "", "base64")
    if (iv.length !== 12 || data.length < 16) throw new Error("Malformed encrypted value")
    const decipher = createDecipheriv("aes-256-gcm", key(), iv)
    decipher.setAAD(Buffer.from(userId, "utf8"))
    decipher.setAuthTag(data.subarray(data.length - 16))
    // throws if the key is wrong or the value was tampered with
    const plain = Buffer.concat([decipher.update(data.subarray(0, data.length - 16)), decipher.final()])
    return { value: plain.toString("utf8"), legacy: false }
  }

  if (stored.startsWith(LEGACY_PREFIX)) {
    const bytes = Buffer.from(stored.slice(LEGACY_PREFIX.length), "base64")
    let out = ""
    for (let i = 0; i < bytes.length; i++) {
      out += String.fromCharCode(bytes[i] ^ LEGACY_KEY.charCodeAt(i % LEGACY_KEY.length))
    }
    return { value: out, legacy: true }
  }

  // saved as plain text, before encryption was added
  return { value: stored, legacy: true }
}
