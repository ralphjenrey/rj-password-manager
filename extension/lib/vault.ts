import { supabase } from "./supabase"
import { hostOf, siteOf } from "./domains"
import { fromB64, fromMasterPassword, importVaultKey, isSealed, open, toB64, unwrapVaultKey } from "../../lib/vault/crypto"

/**
 * The unlocked vault key lives in browser.storage.session: held in memory by the browser, never
 * written to disk, cleared when the browser closes, and not readable by web pages or content
 * scripts. It is removed by Lock, Sign out, 15 idle minutes or locking the computer.
 */

const KEY_SLOT = "vault"
export const IDLE_LOCK_MS = 15 * 60 * 1000

type Slot = { userId: string; key: string; lastActivity: number }

export async function saveUnlockedKey(userId: string, raw: Uint8Array) {
  const slot: Slot = { userId, key: toB64(raw), lastActivity: Date.now() }
  await browser.storage.session.set({ [KEY_SLOT]: slot })
}

/** The vault key for this user, if unlocked and not idle for too long. Counts as activity. */
export async function loadUnlockedKey(userId: string): Promise<CryptoKey | null> {
  const slot = (await browser.storage.session.get(KEY_SLOT))[KEY_SLOT] as Slot | undefined
  if (!slot || slot.userId !== userId) return null
  if (Date.now() - slot.lastActivity > IDLE_LOCK_MS) {
    await lockVault()
    return null
  }
  await browser.storage.session.set({ [KEY_SLOT]: { ...slot, lastActivity: Date.now() } })
  return importVaultKey(fromB64(slot.key))
}

export async function touchActivity() {
  const slot = (await browser.storage.session.get(KEY_SLOT))[KEY_SLOT] as Slot | undefined
  if (slot) await browser.storage.session.set({ [KEY_SLOT]: { ...slot, lastActivity: Date.now() } })
}

export async function lockVault() {
  await browser.storage.session.remove(KEY_SLOT)
}

/** Called by the background alarm: drop the key after 15 idle minutes. */
export async function lockIfIdle() {
  const slot = (await browser.storage.session.get(KEY_SLOT))[KEY_SLOT] as Slot | undefined
  if (slot && Date.now() - slot.lastActivity > IDLE_LOCK_MS) await lockVault()
}

// ---------- where is the user in the unlock sequence? ----------

export type StoredKey = {
  kdf: string
  kdf_iterations: number
  kdf_salt: string
  wrapped_key_password: string
  wrapped_key_recovery: string
}

export type VaultState =
  | { step: "signed-out" }
  | { step: "pin"; userId: string; email: string }
  | { step: "no-vault"; userId: string; email: string } // master password not set up yet (web app)
  | { step: "migrate"; userId: string; email: string } // old logins not moved yet (web app)
  | { step: "locked"; userId: string; email: string; stored: StoredKey }
  | { step: "unlocked"; userId: string; email: string; key: CryptoKey }
  | { step: "error"; message: string }

export async function getVaultState(): Promise<VaultState> {
  const { data: auth, error: authError } = await supabase.auth.getUser()
  if (authError || !auth.user) return { step: "signed-out" }
  const userId = auth.user.id
  const email = auth.user.email ?? ""

  const key = await loadUnlockedKey(userId)
  if (key) return { step: "unlocked", userId, email, key }

  // the database hands out the wrapped key only within 8 hours of a correct PIN
  const { data, error } = await supabase.rpc("get_vault_key")
  if (error) {
    if (error.message.includes("pin_required")) return { step: "pin", userId, email }
    // PGRST202: the function does not exist, i.e. scripts/05-zero-knowledge-vault.sql was not run
    if (error.code === "PGRST202")
      return { step: "error", message: "Your vault's database is not updated yet. Run scripts/05-zero-knowledge-vault.sql in Supabase." }
    return { step: "error", message: "Could not reach your vault. Check your connection and try again." }
  }
  if (!data) return { step: "no-vault", userId, email }

  // logins saved before the master password are moved by the web app, once
  const { data: rows } = await supabase.from("passwords").select("title").eq("user_id", userId)
  if ((rows ?? []).some((r) => !isSealed(r.title))) return { step: "migrate", userId, email }

  return { step: "locked", userId, email, stored: data as StoredKey }
}

export type PinResult =
  | { status: "ok" }
  | { status: "wrong"; attempts_left: number }
  | { status: "locked"; locked_until: string }
  | { status: "no_pin" | "error" }

export async function verifyPin(pin: string): Promise<PinResult> {
  const { data, error } = await supabase.rpc("verify_pin", { pin })
  if (error) return { status: "error" }
  return data as PinResult
}

/** Returns false when the master password is wrong. */
export async function unlock(userId: string, stored: StoredKey, masterPassword: string): Promise<boolean> {
  const { wrapKey } = await fromMasterPassword(masterPassword, stored.kdf_salt, stored.kdf_iterations)
  const raw = await unwrapVaultKey(stored.wrapped_key_password, wrapKey, userId)
  if (!raw) return false
  await saveUnlockedKey(userId, raw)
  raw.fill(0)
  return true
}

// ---------- logins ----------

export type Login = {
  id: string
  title: string
  username: string | null
  password: string
  url: string | null
  notes: string | null
  group: string | null
}

const FIELDS = ["title", "username", "password", "url", "notes"] as const

/** All logins, decrypted here. Rows that fail to decrypt are skipped and counted. */
export async function loadLogins(userId: string, key: CryptoKey): Promise<{ logins: Login[]; unreadable: number }> {
  const { data, error } = await supabase
    .from("passwords")
    .select("id, title, username, password, url, notes, groups ( name )")
    .eq("user_id", userId)
  if (error) throw new Error("load_failed")

  let unreadable = 0
  const logins: Login[] = []
  for (const row of data ?? []) {
    try {
      const out: Record<string, string | null> = {}
      for (const f of FIELDS) {
        const v = row[f] as string | null
        out[f] = v ? await open(key, v, userId, row.id, f) : null
      }
      const group = (row.groups as unknown as { name: string } | null)?.name ?? null
      logins.push({ id: row.id, title: out.title ?? "", username: out.username ?? null, password: out.password ?? "", url: out.url ?? null, notes: out.notes ?? null, group })
    } catch {
      unreadable++
    }
  }
  logins.sort((a, b) => a.title.localeCompare(b.title))
  await rememberSaved(userId, logins).catch(() => {})
  return { logins, unreadable }
}

// ---------- which logins exist, for while the vault is locked ----------
// Locked, the extension cannot read the vault, so without this it would offer to save every
// sign-in again. It keeps short hashes of "site" and "site|username", never passwords, refreshed
// on every unlocked read and kept per user.

const savedHash = async (site: string, username?: string | null) => {
  const text = username == null ? `rj-saved-site|${site}` : `rj-saved-login|${site}|${username.toLowerCase()}`
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))
  return [...d.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("")
}

type SavedIndex = { userId: string; hashes: string[] }
const readSaved = async () => (await browser.storage.local.get("savedLogins")).savedLogins as SavedIndex | undefined

async function rememberSaved(userId: string, all: Login[]) {
  const hashes = new Set<string>()
  for (const l of all) {
    const h = hostOf(l.url)
    if (!h) continue
    hashes.add(await savedHash(siteOf(h)))
    hashes.add(await savedHash(siteOf(h), l.username ?? ""))
  }
  await browser.storage.local.set({ savedLogins: { userId, hashes: [...hashes] } satisfies SavedIndex })
}

export async function addSaved(userId: string, host: string, username: string | null) {
  const cur = await readSaved()
  const hashes = new Set(cur?.userId === userId ? cur.hashes : [])
  hashes.add(await savedHash(siteOf(host)))
  hashes.add(await savedHash(siteOf(host), username ?? ""))
  await browser.storage.local.set({ savedLogins: { userId, hashes: [...hashes] } satisfies SavedIndex })
}

/** Locked vault: is a login for this site (and username, when known) already saved? */
export async function probablySaved(userId: string | null, host: string, username: string | null): Promise<boolean> {
  const cur = await readSaved()
  if (!userId || cur?.userId !== userId) return false
  return cur.hashes.includes(await savedHash(siteOf(host), username))
}
