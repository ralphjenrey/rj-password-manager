/**
 * The "PIN entered" cookie. Set by the server after a correct PIN, checked by middleware
 * (for /dashboard) and by the vault API (before anything is decrypted).
 *
 * Value: `<userId>.<expiresAtSeconds>.<signature>`, signed with HMAC-SHA256 using a key
 * derived from ENCRYPTION_KEY. Web Crypto only, so it runs in middleware and in route handlers.
 * Server-only: ENCRYPTION_KEY has no NEXT_PUBLIC_ prefix and never reaches the browser.
 */

export const PIN_COOKIE = "vault_pin"
export const PIN_SESSION_SECONDS = 60 * 60 * 8 // 8 hours

const enc = new TextEncoder()

async function hmacKey(): Promise<CryptoKey> {
  const secret = process.env.ENCRYPTION_KEY
  if (!secret || secret.length < 32) {
    throw new Error("ENCRYPTION_KEY must be set on the server (32+ characters)")
  }
  const base = await crypto.subtle.importKey("raw", enc.encode(secret), "HKDF", false, ["deriveKey"])
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: enc.encode("rj-passwords"), info: enc.encode("pin-session-hmac") },
    base,
    { name: "HMAC", hash: "SHA-256", length: 256 },
    false,
    ["sign", "verify"],
  )
}

const toB64url = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")

const fromB64url = (s: string) => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

export async function signPinSession(userId: string): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + PIN_SESSION_SECONDS
  const payload = `${userId}.${exp}`
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(), enc.encode(payload))
  return `${payload}.${toB64url(sig)}`
}

/** Returns the user id the cookie was issued to, or null if it is missing, forged or expired. */
export async function readPinSession(value: string | undefined): Promise<string | null> {
  if (!value) return null
  const parts = value.split(".")
  if (parts.length !== 3) return null
  const [userId, expStr, sig] = parts
  const exp = Number(expStr)
  if (!userId || !Number.isFinite(exp) || exp < Date.now() / 1000) return null
  try {
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(), fromB64url(sig), enc.encode(`${userId}.${expStr}`))
    return ok ? userId : null
  } catch {
    return null
  }
}

export const pinCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/",
  maxAge: PIN_SESSION_SECONDS,
}
